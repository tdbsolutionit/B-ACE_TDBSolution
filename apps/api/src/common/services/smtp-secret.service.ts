import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';

const CIPHERTEXT_PREFIX = 'bace-smtp:v1:';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

@Injectable()
export class SmtpSecretService {
  private readonly key: Buffer;

  constructor() {
    const configuredKey = process.env.SMTP_ENCRYPTION_KEY;
    if (!configuredKey) {
      throw new Error('SMTP_ENCRYPTION_KEY is required');
    }

    let key: Buffer;
    if (/^[0-9a-f]{64}$/i.test(configuredKey)) {
      key = Buffer.from(configuredKey, 'hex');
    } else {
      key = Buffer.from(configuredKey, 'base64');
      if (key.toString('base64') !== configuredKey && key.toString('base64url') !== configuredKey) {
        throw new Error('SMTP_ENCRYPTION_KEY must encode exactly 32 bytes');
      }
    }

    if (key.length !== 32) {
      throw new Error('SMTP_ENCRYPTION_KEY must encode exactly 32 bytes');
    }
    this.key = key;
  }

  encrypt(plaintext: string): string {
    if (!plaintext) return plaintext;

    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${CIPHERTEXT_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
  }

  decrypt(value: string | null | undefined): string | null | undefined {
    if (!value || !value.startsWith(CIPHERTEXT_PREFIX)) return value;

    try {
      const [ivEncoded, tagEncoded, ciphertextEncoded, extra] = value
        .slice(CIPHERTEXT_PREFIX.length)
        .split(':');
      if (!ivEncoded || !tagEncoded || ciphertextEncoded === undefined || extra !== undefined) {
        throw new Error('invalid format');
      }

      const iv = Buffer.from(ivEncoded, 'base64');
      const authTag = Buffer.from(tagEncoded, 'base64');
      const ciphertext = Buffer.from(ciphertextEncoded, 'base64');
      if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
        throw new Error('invalid format');
      }

      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
      throw new Error('SMTP credential decryption failed');
    }
  }

  encryptIfNeeded(value: string | null | undefined): string | null | undefined {
    if (!value || value.startsWith(CIPHERTEXT_PREFIX)) {
      if (value) this.decrypt(value);
      return value;
    }
    return this.encrypt(value);
  }
}
