import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { lookup as dnsLookup } from 'node:dns/promises';
import { connect as netConnect, isIP } from 'node:net';
import { SmtpSecretService } from './smtp-secret.service';

type SmtpAddress = { address: string; family: number };
type SmtpTarget = { hostname: string; addresses: SmtpAddress[] };

function isPublicIp(address: string, family: number) {
  if (family === 4) {
    const octets = address.split('.').map(Number);
    const [a, b] = octets;
    return !(
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }

  const normalized = address.toLowerCase();
  return !normalized.startsWith('::ffff:') &&
    /^[23][0-9a-f]{3}:/.test(normalized) &&
    !normalized.startsWith('2001:db8:');
}

export function validateSmtpAddresses(addresses: SmtpAddress[]) {
  if (!addresses.length || addresses.some(({ address, family }) => !isPublicIp(address, family))) {
    throw new Error('SMTP_HOST_NOT_PUBLIC');
  }
  return addresses;
}

export function isAllowedSmtpPort(value: unknown) {
  if (value === undefined || value === null || value === '') return true;
  return [25, 465, 587, 2525].includes(Number(value));
}

export async function resolvePublicSmtpHost(host: string, resolver = dnsLookup): Promise<SmtpTarget> {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!normalized || normalized === 'localhost' || normalized.endsWith('.localhost') ||
      normalized.endsWith('.local') || normalized.endsWith('.internal') ||
      normalized.endsWith('.intranet')) {
    throw new Error('SMTP_HOST_NOT_PUBLIC');
  }

  const family = isIP(normalized);
  const addresses = family
    ? [{ address: normalized, family }]
    : await resolver(normalized, { all: true, verbatim: true });
  return { hostname: normalized, addresses: validateSmtpAddresses(addresses) };
}

export function createPinnedSocket(
  target: SmtpTarget,
  port: number,
  connector: (options: any) => any = netConnect,
) {
  const address = target.addresses[0];
  return connector({ host: address.address, family: address.family, port });
}

function safeErrorCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_-]{1,40}$/i.test(code)
    ? code
    : 'SMTP_ERROR';
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly smtpSecrets: SmtpSecretService) {}

  private createTransporter(config: any, target: SmtpTarget) {
    const port = config.smtpPort === undefined || config.smtpPort === null || config.smtpPort === ''
      ? 587
      : Number(config.smtpPort);
    if (!isAllowedSmtpPort(port)) {
      throw new Error('SMTP_PORT_NOT_ALLOWED');
    }

    return nodemailer.createTransport({
      host: target.hostname,
      port,
      secure: port === 465,
      tls: { servername: isIP(target.hostname) ? undefined : target.hostname },
      getSocket: (_options: any, callback: (error: Error | null, socketOptions: any) => void) => {
        let settled = false;
        try {
          const socket = createPinnedSocket(target, port);
          const onError = (error: Error) => {
            if (settled) return;
            settled = true;
            callback(error, {});
          };
          socket.once('error', onError);
          socket.once('connect', () => {
            if (settled) return;
            settled = true;
            socket.removeListener('error', onError);
            callback(null, { connection: socket });
          });
        } catch (error) {
          callback(error as Error, {});
        }
      },
      auth: {
        user: config.smtpUser,
        pass: this.smtpSecrets.decrypt(config.smtpPass) ?? undefined,
      },
    });
  }

  async sendMail(
    config: any,
    to: string,
    subject: string,
    html: string,
    headers?: Record<string, string>,
  ) {
    if (!config.smtpUser || !config.smtpPass) {
      throw new Error('Chưa cấu hình tài khoản gửi email');
    }

    try {
      const target = await resolvePublicSmtpHost(config.smtpHost || 'smtp.gmail.com');
      const transporter = this.createTransporter(config, target);
      const info = await transporter.sendMail({
        from: `"${config.smtpFromName || 'B-ACE CRM'}" <${config.smtpUser}>`,
        to,
        subject,
        html,
        headers,
      });
      this.logger.log(`Email sent: ${info.messageId}`);
      return true;
    } catch (error: any) {
      this.logger.error(`Lỗi gửi email [${safeErrorCode(error)}]`);
      throw new Error('Không thể gửi email. Vui lòng kiểm tra lại cấu hình SMTP.');
    }
  }

  async sendMarketingMail(
    config: any,
    to: string,
    subject: string,
    html: string,
    unsubscribeUrl: string,
  ) {
    const parsed = new URL(unsubscribeUrl);
    if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new Error('MARKETING_UNSUBSCRIBE_URL_MUST_USE_HTTPS');
    }
    return this.sendMail(config, to, subject, html, {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  }

  async sendMarketingBatch(
    config: any,
    messages: Array<{ to: string; subject: string; html: string; unsubscribeUrl: string }>,
    beforeSend?: (index: number) => Promise<boolean>,
  ) {
    if (!config.smtpUser || !config.smtpPass) {
      throw new Error('SMTP_NOT_CONFIGURED');
    }
    const targets = messages.map((message) => {
      const parsed = new URL(message.unsubscribeUrl);
      if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
        throw new Error('MARKETING_UNSUBSCRIBE_URL_MUST_USE_HTTPS');
      }
      return message;
    });
    if (!targets.length) return [];

    const port = config.smtpPort ? Number(config.smtpPort) : 587;
    if (!isAllowedSmtpPort(port)) throw new Error('SMTP_PORT_NOT_ALLOWED');
    const target = await resolvePublicSmtpHost(config.smtpHost || 'smtp.gmail.com');
    const transporter = this.createTransporter(config, target);
    const results: Array<{ sent: boolean; code?: string }> = [];
    for (let index = 0; index < targets.length; index += 1) {
      const message = targets[index];
      if (beforeSend && !(await beforeSend(index))) {
        results.push({ sent: false, code: 'CONSENT_REVOKED' });
        continue;
      }
      try {
        await transporter.sendMail({
          from: `"${config.smtpFromName || 'B-ACE CRM'}" <${config.smtpUser}>`,
          to: message.to,
          subject: message.subject,
          html: message.html,
          headers: {
            'List-Unsubscribe': `<${message.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        });
        results.push({ sent: true });
      } catch (error) {
        results.push({ sent: false, code: safeErrorCode(error) });
      }
    }
    this.logger.log(`Marketing email batch completed: sent=${results.filter((result) => result.sent).length} failed=${results.filter((result) => !result.sent).length}`);
    return results;
  }

  async testConnection(config: any) {
    try {
      const target = await resolvePublicSmtpHost(config.smtpHost || 'smtp.gmail.com');
      const transporter = this.createTransporter(config, target);
      await transporter.verify();
      return { success: true, message: 'Kết nối SMTP thành công!' };
    } catch (error: any) {
      return { success: false, message: 'Sai tài khoản hoặc mật khẩu ứng dụng.' };
    }
  }

  async sendNotification(config: any, toEmail: string, subject: string, htmlContent: string) {
    return this.sendMail(config, toEmail, subject, htmlContent);
  }
}
