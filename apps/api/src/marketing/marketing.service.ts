import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { EmailService } from '../common/services/email.service';
import { AuthUser, owned, scope } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentDto, SaveCampaignDto, StartPlaybookDto } from './marketing.dto';

const MAX_CAMPAIGN_RECIPIENTS = 100;

const CARE_PLAYBOOKS = {
  'new-lead': [
    { day: 0, title: 'Liên hệ lead mới', note: 'Xác nhận nhu cầu, vai trò người liên hệ và thời điểm phù hợp để trao đổi.' },
    { day: 2, title: 'Gửi thông tin phù hợp cho lead', note: 'Chỉ gửi email nếu consent còn hiệu lực; ghi lại câu hỏi và phản hồi của khách.' },
    { day: 5, title: 'Chốt bước tiếp theo với lead', note: 'Thống nhất lịch tư vấn hoặc cập nhật lý do chưa sẵn sàng.' },
  ],
  'quote-follow-up': [
    { day: 1, title: 'Xác nhận khách đã nhận báo giá', note: 'Hỏi khách đã xem báo giá chưa và có cần giải thích hạng mục nào không.' },
    { day: 3, title: 'Giải đáp vướng mắc về báo giá', note: 'Ghi nhận phản hồi về giá, phạm vi và thời hạn; không tự sửa báo giá khi chưa thống nhất.' },
    { day: 7, title: 'Cập nhật kết quả báo giá', note: 'Chốt bước tiếp theo hoặc cập nhật lý do chưa quyết định.' },
  ],
  'customer-onboarding': [
    { day: 2, title: 'Kiểm tra khởi động khách hàng', note: 'Xác nhận khách đã bắt đầu sử dụng và biết kênh nhận hỗ trợ.' },
    { day: 7, title: 'Đánh giá trải nghiệm ban đầu', note: 'Hỏi điểm còn vướng và chuyển yêu cầu hỗ trợ thành ticket nếu cần.' },
    { day: 30, title: 'Rà soát giá trị khách hàng', note: 'Tổng kết kết quả sử dụng, nhu cầu mới và cơ hội gia hạn/mở rộng.' },
  ],
} as const;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function extractTrackableLinks(body: string) {
  const links = new Map<string, string>();
  for (const match of body.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    let visibleUrl = match[0];
    while (/[.,!?;:)\]}]$/.test(visibleUrl)) visibleUrl = visibleUrl.slice(0, -1);
    try {
      const parsed = new URL(visibleUrl);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
        links.set(visibleUrl, parsed.toString());
      }
    } catch {
      // Leave malformed URLs as plain text instead of generating a tracking redirect.
    }
  }
  return [...links].map(([visibleUrl, targetUrl]) => ({ visibleUrl, targetUrl }));
}

@Injectable()
export class MarketingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  private getWebOrigin() {
    const origin = process.env.WEB_ORIGIN?.split(',')[0]?.trim();
    if (!origin) throw new ServiceUnavailableException('Chưa cấu hình địa chỉ trang Marketing');
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
        throw new Error();
      }
      return parsed.origin;
    } catch {
      throw new ServiceUnavailableException('Địa chỉ trang Marketing chưa hợp lệ');
    }
  }

  async overview(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const [campaigns, audienceCount, consentedCount, leadCount, sourceGroups] = await Promise.all([
        tx.marketingCampaign.findMany({
          where: { tenantId: user.tenantId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.customer.count({ where: scope(user.tenantId, { status: { in: ['lead', 'active'] }, OR: [{ contactEmail: { not: null } }, { email: { not: null } }] }) }),
        tx.customer.count({ where: scope(user.tenantId, { status: { in: ['lead', 'active'] }, OR: [{ contactEmail: { not: null } }, { email: { not: null } }], marketingConsent: true }) }),
        tx.customer.count({ where: scope(user.tenantId, { status: 'lead' }) }),
        tx.customer.groupBy({
          by: ['sourceName'],
          where: scope(user.tenantId, { status: { in: ['lead', 'active'] } }),
          _count: { _all: true },
          orderBy: { _count: { sourceName: 'desc' } },
          take: 8,
        }),
      ]);
      return {
        campaigns,
        stats: { audienceCount, consentedCount, leadCount },
        sources: sourceGroups.map((group) => ({ source: group.sourceName || 'Chưa xác định', count: group._count._all })),
      };
    });
  }

  async campaignReport(user: AuthUser, campaignId: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const campaign = await tx.marketingCampaign.findFirst({
        where: { id: campaignId, tenantId: user.tenantId },
        select: {
          id: true, name: true, subject: true, status: true, recipientCount: true,
          sentCount: true, failedCount: true, unsubscribedCount: true, openedCount: true,
          clickedCount: true, sentAt: true,
        },
      });
      if (!campaign) throw new NotFoundException('Không tìm thấy chiến dịch');
      const recipients = await tx.marketingRecipient.findMany({
        where: { campaignId, tenantId: user.tenantId },
        select: {
          id: true, email: true, status: true, sentAt: true, openedAt: true,
          openCount: true, clickedAt: true, clickCount: true,
          customer: { select: { name: true, company: true } },
          trackedLinks: {
            select: { targetUrl: true, clickCount: true, firstClickedAt: true, lastClickedAt: true },
            orderBy: { clickCount: 'desc' },
          },
        },
        orderBy: [{ clickedAt: 'desc' }, { openedAt: 'desc' }, { sentAt: 'desc' }],
      });
      return { campaign, recipients };
    });
  }

  async engagement(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const events = await tx.marketingRecipient.findMany({
        where: { tenantId: user.tenantId, OR: [{ openedAt: { not: null } }, { clickedAt: { not: null } }] },
        select: {
          customerId: true,
          openedAt: true,
          openCount: true,
          clickedAt: true,
          clickCount: true,
          customer: { select: { id: true, name: true, company: true, status: true } },
          campaign: { select: { id: true, name: true, sentAt: true } },
        },
        orderBy: [{ clickedAt: 'desc' }, { openedAt: 'desc' }],
        take: 300,
      });

      const byCustomer = new Map<string, {
        customer: typeof events[number]['customer'];
        openCount: number;
        clickCount: number;
        latestActivityAt: Date;
        latestCampaign: { id: string; name: string };
        campaignIds: Set<string>;
      }>();
      for (const event of events) {
        const activityAt = event.clickedAt ?? event.openedAt ?? event.campaign.sentAt ?? new Date(0);
        const current = byCustomer.get(event.customerId);
        if (!current) {
          byCustomer.set(event.customerId, {
            customer: event.customer,
            openCount: event.openCount,
            clickCount: event.clickCount,
            latestActivityAt: activityAt,
            latestCampaign: { id: event.campaign.id, name: event.campaign.name },
            campaignIds: new Set([event.campaign.id]),
          });
          continue;
        }
        current.openCount += event.openCount;
        current.clickCount += event.clickCount;
        current.campaignIds.add(event.campaign.id);
        if (activityAt > current.latestActivityAt) {
          current.latestActivityAt = activityAt;
          current.latestCampaign = { id: event.campaign.id, name: event.campaign.name };
        }
      }
      return [...byCustomer.values()]
        .map(({ campaignIds, ...contact }) => ({ ...contact, campaignCount: campaignIds.size }))
        .sort((a, b) => (b.clickCount * 3 + b.openCount) - (a.clickCount * 3 + a.openCount)
          || b.latestActivityAt.getTime() - a.latestActivityAt.getTime())
        .slice(0, 10);
    });
  }

  async contacts(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, (tx) =>
      tx.customer.findMany({
        where: scope(user.tenantId, { status: { in: ['lead', 'active'] }, OR: [{ contactEmail: { not: null } }, { email: { not: null } }] }),
        select: {
          id: true,
          name: true,
          company: true,
          email: true,
          contactEmail: true,
          status: true,
          sourceName: true,
          marketingConsent: true,
          marketingConsentAt: true,
          marketingConsentRevokedAt: true,
          marketingConsentSource: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }).then((contacts) => contacts.map(({ contactEmail, ...contact }) => ({ ...contact, email: contactEmail?.trim() || contact.email }))),
    );
  }

  async setConsent(user: AuthUser, customerId: string, dto: ConsentDto) {
    if (dto.consented && !dto.confirmed) {
      throw new BadRequestException('Cần xác nhận khách hàng đã đồng ý nhận email Marketing');
    }
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: scope(user.tenantId, { id: customerId, status: { in: ['lead', 'active'] }, OR: [{ contactEmail: { not: null } }, { email: { not: null } }] }),
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Không tìm thấy liên hệ có email');

      const updated = await tx.customer.update({
        where: { id: customerId, tenantId: user.tenantId },
        data: dto.consented
          ? { marketingConsent: true, marketingConsentAt: new Date(), marketingConsentRevokedAt: null, marketingConsentSource: 'operator-confirmed' }
          : { marketingConsent: false, marketingConsentRevokedAt: new Date(), marketingConsentSource: 'operator-revoked' },
        select: { id: true, marketingConsent: true, marketingConsentAt: true, marketingConsentRevokedAt: true, marketingConsentSource: true },
      });
      return updated;
    });
  }

  async startCarePlaybook(user: AuthUser, dto: StartPlaybookDto) {
    if (!user.permissions?.includes('marketing:create') || !user.permissions.includes('task:create')) {
      throw new ForbiddenException('Cần quyền tạo Marketing và công việc để lập lộ trình chăm sóc');
    }
    const steps = CARE_PLAYBOOKS[dto.playbookKey];
    const startDate = new Date(dto.startAt);
    if (Number.isNaN(startDate.getTime())) throw new BadRequestException('Ngày bắt đầu không hợp lệ');
    const startDay = new Date(startDate);
    startDay.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (startDay < today) throw new BadRequestException('Ngày bắt đầu không được ở quá khứ');

    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: owned(user, {
          id: dto.customerId,
          status: { in: ['lead', 'active'] },
          marketingConsent: true,
          OR: [{ contactEmail: { not: '' } }, { email: { not: '' } }],
        }),
        select: { id: true, name: true },
      });
      if (!customer) throw new NotFoundException('Không tìm thấy liên hệ đủ điều kiện trong tenant của bạn');

      const created = [];
      for (const [index, step] of steps.entries()) {
        const dueDate = new Date(startDate);
        dueDate.setHours(9, 0, 0, 0);
        dueDate.setDate(dueDate.getDate() + step.day);
        const task = await tx.task.create({
          data: {
            tenantId: user.tenantId,
            title: `${step.title}: ${customer.name}`,
            description: step.note,
            dueDate,
            priority: index === 0 ? 'high' : 'medium',
            status: 'pending',
            relatedType: 'customer',
            relatedId: customer.id,
            assignedTo: user.sub,
            createdBy: user.sub,
          },
          select: { id: true, title: true, dueDate: true },
        });
        await tx.activity.create({
          data: {
            tenantId: user.tenantId,
            type: 'task',
            subject: 'Tạo lộ trình chăm sóc Marketing',
            content: task.title,
            relatedType: 'customer',
            relatedId: customer.id,
            userId: user.sub,
          },
        });
        created.push(task);
      }
      return { customer: { id: customer.id, name: customer.name }, tasks: created };
    });
  }

  async createCampaign(user: AuthUser, dto: SaveCampaignDto) {
    return this.prisma.withTenant(user.tenantId, (tx) =>
      tx.marketingCampaign.create({
        data: {
          tenantId: user.tenantId,
          createdBy: user.sub,
          name: dto.name.trim(),
          subject: dto.subject.trim(),
          body: dto.body.trim(),
          audienceStatus: dto.audienceStatus,
        },
      }),
    );
  }

  async updateCampaign(user: AuthUser, campaignId: string, dto: SaveCampaignDto) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const campaign = await tx.marketingCampaign.findFirst({
        where: { id: campaignId, tenantId: user.tenantId },
        select: { id: true, status: true },
      });
      if (!campaign) throw new NotFoundException('Không tìm thấy chiến dịch');
      if (campaign.status !== 'draft') throw new ConflictException('Chỉ sửa được chiến dịch nháp');
      return tx.marketingCampaign.update({
        where: { id: campaignId, tenantId: user.tenantId },
        data: { name: dto.name.trim(), subject: dto.subject.trim(), body: dto.body.trim(), audienceStatus: dto.audienceStatus },
      });
    });
  }

  async preflight(user: AuthUser, campaignId: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const campaign = await tx.marketingCampaign.findFirst({
        where: { id: campaignId, tenantId: user.tenantId },
        select: { id: true, status: true, audienceStatus: true },
      });
      if (!campaign) throw new NotFoundException('Không tìm thấy chiến dịch');
      if (campaign.status !== 'draft') {
        throw new ConflictException('Chỉ có thể kiểm tra chiến dịch nháp');
      }

      const audienceFilter = campaign.audienceStatus === 'all'
        ? Prisma.sql`"status"::text IN ('lead', 'active')`
        : Prisma.sql`"status"::text = ${campaign.audienceStatus}`;
      const [recipientRows, smtpRows] = await Promise.all([
        tx.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
          SELECT COUNT(*)::bigint AS count
          FROM "customers"
          WHERE "tenant_id"::text = ${user.tenantId}
            AND ${audienceFilter}
            AND "marketing_consent" = true
            AND (
              NULLIF(BTRIM("contact_email"), '') IS NOT NULL
              OR NULLIF(BTRIM("email"), '') IS NOT NULL
            )
        `),
        tx.$queryRaw<Array<{ configured: boolean }>>(Prisma.sql`
          SELECT EXISTS (
            SELECT 1 FROM "tenants"
            WHERE "id"::text = ${user.tenantId}
              AND NULLIF(BTRIM("smtp_user"), '') IS NOT NULL
              AND NULLIF(BTRIM("smtp_pass"), '') IS NOT NULL
          ) AS configured
        `),
      ]);

      const recipientCount = Number(recipientRows[0]?.count ?? 0n);
      const smtpConfigured = smtpRows[0]?.configured === true;
      return {
        recipientCount,
        recipientLimit: MAX_CAMPAIGN_RECIPIENTS,
        smtpConfigured,
        canSend: smtpConfigured && recipientCount > 0 && recipientCount <= MAX_CAMPAIGN_RECIPIENTS,
      };
    });
  }

  async sendCampaign(user: AuthUser, campaignId: string) {
    const webOrigin = this.getWebOrigin();
    const prepared = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const campaign = await tx.marketingCampaign.findFirst({
        where: { id: campaignId, tenantId: user.tenantId },
      });
      if (!campaign) throw new NotFoundException('Không tìm thấy chiến dịch');
      if (campaign.status !== 'draft') throw new ConflictException('Chiến dịch này đã được gửi hoặc đang gửi');

      const tenant = await tx.tenant.findUnique({
        where: { id: user.tenantId },
        select: { smtpHost: true, smtpPort: true, smtpUser: true, smtpPass: true, smtpFromName: true },
      });
      if (!tenant?.smtpUser || !tenant.smtpPass) {
        throw new ServiceUnavailableException('Chưa cấu hình email gửi cho công ty');
      }

      const statuses = campaign.audienceStatus === 'all' ? ['lead', 'active'] : [campaign.audienceStatus];
      const customers = await tx.customer.findMany({
        where: scope(user.tenantId, { status: { in: statuses }, marketingConsent: true, OR: [{ contactEmail: { not: null } }, { email: { not: null } }] }),
        select: { id: true, name: true, email: true, contactEmail: true },
        orderBy: { createdAt: 'asc' },
        take: MAX_CAMPAIGN_RECIPIENTS + 1,
      });
      const eligible = customers
        .map((customer) => ({ ...customer, email: customer.contactEmail?.trim() || customer.email?.trim() || null }))
        .filter((customer) => customer.email);
      if (eligible.length > MAX_CAMPAIGN_RECIPIENTS) {
        throw new BadRequestException(`Một lượt gửi tối đa ${MAX_CAMPAIGN_RECIPIENTS} người nhận`);
      }
      if (!eligible.length) throw new BadRequestException('Chưa có liên hệ nào vừa đồng ý nhận email vừa có email hợp lệ');

      const trackedLinks = extractTrackableLinks(campaign.body);
      const recipients = eligible.map((customer) => {
        const token = randomBytes(32).toString('hex');
        const openToken = randomBytes(32).toString('hex');
        const links = trackedLinks.map(({ visibleUrl, targetUrl }) => ({
          visibleUrl,
          targetUrl,
          token: randomBytes(32).toString('hex'),
        }));
        return {
          customerId: customer.id,
          name: customer.name,
          email: customer.email!.trim(),
          token,
          tokenHash: tokenHash(token),
          openToken,
          openTokenHash: tokenHash(openToken),
          openUrl: `${webOrigin}/api/marketing/open/${encodeURIComponent(user.tenantId)}/${openToken}`,
          links: links.map((link) => ({
            ...link,
            url: `${webOrigin}/api/marketing/click/${encodeURIComponent(user.tenantId)}/${link.token}`,
            tokenHash: tokenHash(link.token),
          })),
          unsubscribeUrl: `${webOrigin}/api/marketing/unsubscribe/${encodeURIComponent(user.tenantId)}/${token}`,
          pageUrl: `${webOrigin}/unsubscribe?tenantId=${encodeURIComponent(user.tenantId)}&token=${token}`,
        };
      });

      await tx.marketingCampaign.update({
        where: { id: campaignId, tenantId: user.tenantId },
        data: { status: 'sending', recipientCount: recipients.length, sentCount: 0, failedCount: 0, unsubscribedCount: 0 },
      });
      for (const recipient of recipients) {
        const savedRecipient = await tx.marketingRecipient.create({
          data: {
            tenantId: user.tenantId,
            campaignId,
            customerId: recipient.customerId,
            email: recipient.email,
            unsubscribeTokenHash: recipient.tokenHash,
            openTokenHash: recipient.openTokenHash,
          },
          select: { id: true },
        });
        if (recipient.links.length) {
          await tx.marketingTrackedLink.createMany({
            data: recipient.links.map((link) => ({
              tenantId: user.tenantId,
              campaignId,
              recipientId: savedRecipient.id,
              tokenHash: link.tokenHash,
              targetUrl: link.targetUrl,
            })),
          });
        }
      }
      return { campaign, tenant, recipients };
    });

    let results: Array<{ sent: boolean; code?: string }>;
    try {
      results = await this.email.sendMarketingBatch(
        prepared.tenant,
        prepared.recipients.map((recipient) => ({
          to: recipient.email,
          subject: prepared.campaign.subject,
          html: this.renderEmail(
            prepared.campaign.body,
            recipient.name,
            recipient.pageUrl,
            new Map(recipient.links.map((link) => [link.visibleUrl, link.url])),
            recipient.openUrl,
          ),
          unsubscribeUrl: recipient.unsubscribeUrl,
        })),
        async (index) => this.prisma.withTenant(user.tenantId, async (tx) => {
          const customer = await tx.customer.findFirst({
            where: scope(user.tenantId, { id: prepared.recipients[index].customerId }),
            select: { marketingConsent: true, email: true, contactEmail: true },
          });
          const currentEmail = customer?.contactEmail?.trim() || customer?.email?.trim();
          return customer?.marketingConsent === true && currentEmail?.toLowerCase() === prepared.recipients[index].email.toLowerCase();
        }),
      );
    } catch {
      await this.prisma.withTenant(user.tenantId, async (tx) => {
        await tx.marketingRecipient.updateMany({
          where: { tenantId: user.tenantId, campaignId, status: 'queued' },
          data: { status: 'failed', errorCode: 'BATCH_ABORTED' },
        });
        await tx.marketingCampaign.update({
          where: { id: campaignId, tenantId: user.tenantId },
          data: { status: 'failed', failedCount: prepared.recipients.length, sentAt: new Date() },
        });
      });
      throw new ServiceUnavailableException('Không thể khởi chạy gửi email Marketing. Kiểm tra cấu hình email và thử tạo chiến dịch mới.');
    }

    const sentCount = results.filter((result) => result.sent).length;
    const unsubscribedCount = results.filter((result) => result.code === 'CONSENT_REVOKED').length;
    const failedCount = results.length - sentCount - unsubscribedCount;
    const status = failedCount === 0 ? 'sent' : sentCount > 0 ? 'partial' : 'failed';
    await this.prisma.withTenant(user.tenantId, async (tx) => {
      for (let index = 0; index < prepared.recipients.length; index += 1) {
        const result = results[index];
        await tx.marketingRecipient.updateMany({
          where: { tenantId: user.tenantId, campaignId, customerId: prepared.recipients[index].customerId },
          data: result.sent
            ? { status: 'sent', sentAt: new Date(), errorCode: null }
            : { status: result.code === 'CONSENT_REVOKED' ? 'unsubscribed' : 'failed', errorCode: result.code || 'SMTP_ERROR' },
        });
      }
      await tx.marketingCampaign.update({
        where: { id: campaignId, tenantId: user.tenantId },
        data: { status, sentCount, failedCount, unsubscribedCount, sentAt: new Date() },
      });
    });

    return { status, recipientCount: results.length, sentCount, failedCount, unsubscribedCount };
  }

  private renderEmail(body: string, name: string, unsubscribePage: string, trackedUrls: Map<string, string>, openUrl: string) {
    let content = escapeHtml(body);
    for (const [visibleUrl, trackingUrl] of [...trackedUrls.entries()].sort(([a], [b]) => b.length - a.length)) {
      const escapedVisibleUrl = escapeHtml(visibleUrl);
      const escapedTrackingUrl = escapeHtml(trackingUrl);
      const escapedRegex = escapedVisibleUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      content = content.replace(new RegExp(escapedRegex, 'g'), `<a href="${escapedTrackingUrl}" rel="nofollow">${escapedVisibleUrl}</a>`);
    }
    content = content.replace(/\r?\n/g, '<br>');
    return `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172536"><p>Xin chào ${escapeHtml(name)},</p><p>${content}</p><hr><p style="font-size:12px;color:#667085">Bạn nhận được email này vì đã đồng ý nhận thông tin Marketing. Email này có thể ghi nhận lượt mở và nhấp liên kết để thống kê chiến dịch. <a href="${escapeHtml(unsubscribePage)}">Hủy đăng ký nhận email</a>.</p><img src="${escapeHtml(openUrl)}" width="1" height="1" alt="" style="display:none" /></div>`;
  }

  async recordOpen(tenantId: string, token: string) {
    if (!/^[a-f0-9]{64}$/i.test(token)) return;
    await this.prisma.withTenant(tenantId, async (tx) => {
      const hash = tokenHash(token.toLowerCase());
      const recipient = await tx.marketingRecipient.findFirst({
        where: { tenantId, openTokenHash: hash }, select: { id: true, campaignId: true, openedAt: true },
      });
      if (!recipient) return;
      const now = new Date();
      const firstOpen = await tx.marketingRecipient.updateMany({
        where: { id: recipient.id, tenantId, openedAt: null }, data: { openedAt: now },
      });
      await tx.marketingRecipient.updateMany({ where: { id: recipient.id, tenantId }, data: { openCount: { increment: 1 } } });
      if (firstOpen.count) {
        await tx.marketingCampaign.updateMany({ where: { id: recipient.campaignId, tenantId }, data: { openedCount: { increment: 1 } } });
      }
    });
  }

  async recordClick(tenantId: string, token: string) {
    if (!/^[a-f0-9]{64}$/i.test(token)) throw new NotFoundException('Không tìm thấy liên kết');
    return this.prisma.withTenant(tenantId, async (tx) => {
      const link = await tx.marketingTrackedLink.findFirst({
        where: { tenantId, tokenHash: tokenHash(token.toLowerCase()) },
        select: { id: true, recipientId: true, campaignId: true, targetUrl: true, clickCount: true },
      });
      if (!link) throw new NotFoundException('Không tìm thấy liên kết');
      let target: URL;
      try {
        target = new URL(link.targetUrl);
      } catch {
        throw new NotFoundException('Không tìm thấy liên kết');
      }
      if (target.protocol !== 'https:' && target.protocol !== 'http:') {
        throw new NotFoundException('Không tìm thấy liên kết');
      }
      const now = new Date();
      const firstClickForRecipient = await tx.marketingRecipient.updateMany({
        where: { id: link.recipientId, tenantId, clickedAt: null }, data: { clickedAt: now },
      });
      await tx.marketingTrackedLink.updateMany({
        where: { id: link.id, tenantId },
        data: { clickCount: { increment: 1 }, lastClickedAt: now, ...(link.clickCount === 0 ? { firstClickedAt: now } : {}) },
      });
      await tx.marketingRecipient.updateMany({ where: { id: link.recipientId, tenantId }, data: { clickCount: { increment: 1 } } });
      if (firstClickForRecipient.count) {
        await tx.marketingCampaign.updateMany({ where: { id: link.campaignId, tenantId }, data: { clickedCount: { increment: 1 } } });
      }
      return target.toString();
    });
  }

  async unsubscribe(tenantId: string, token: string) {
    if (!/^[a-f0-9]{64}$/i.test(token)) return { success: true };
    const hash = tokenHash(token);
    await this.prisma.withTenant(tenantId, async (tx) => {
      const recipient = await tx.marketingRecipient.findFirst({
        where: { tenantId, unsubscribeTokenHash: hash },
        select: { customerId: true, campaignId: true },
      });
      if (!recipient) return;
      await tx.customer.updateMany({
        where: { id: recipient.customerId, tenantId },
        data: { marketingConsent: false, marketingConsentRevokedAt: new Date(), marketingConsentSource: 'unsubscribe-link' },
      });
      await tx.marketingRecipient.updateMany({
        where: { tenantId, customerId: recipient.customerId, status: 'queued' },
        data: { status: 'unsubscribed', errorCode: 'CONSENT_REVOKED' },
      });
    });
    return { success: true };
  }
}
