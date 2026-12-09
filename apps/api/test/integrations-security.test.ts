import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { ROLES_KEY, type AuthUser } from '../src/common/auth';
import { IntegrationsController } from '../src/integrations/integrations.controller';
import { IntegrationsService } from '../src/integrations/integrations.service';
import { IntegrationListener } from '../src/integrations/integration.listener';
import { SmtpSecretService } from '../src/common/services/smtp-secret.service';

function makeUser(role: AuthUser['role']): AuthUser {
  return { sub: 'user-a', tenantId: 'tenant-a', role, email: 'user@example.invalid', name: 'User' };
}

function makeIntegrationService(initialConfig: any = null) {
  let storedConfig = initialConfig;
  let authenticatedConfig: any;
  const prisma: any = {
    withTenant: (_tenantId: string, operation: (tx: any) => unknown) => operation({
      integration: {
        findUnique: async () => initialConfig ? { config: storedConfig, isActive: true, lastSyncedAt: null, syncStatus: 'idle', errorMessage: null } : null,
        upsert: async ({ create, update }: any) => {
          storedConfig = create?.config ?? update.config;
          return { config: storedConfig };
        },
      },
    }),
  };
  const odooService: any = {
    authenticate: async (config: any) => { authenticatedConfig = config; return 1; },
  };
  const secrets: any = {
    encrypt: (value: string) => `encrypted:${Buffer.from(value).toString('base64')}`,
    decrypt: (value?: string | null) => value?.startsWith('encrypted:')
      ? Buffer.from(value.slice('encrypted:'.length), 'base64').toString('utf8')
      : value,
    encryptIfNeeded: (value?: string | null) => value?.startsWith('encrypted:')
      ? value
      : value ? `encrypted:${Buffer.from(value).toString('base64')}` : value,
  };
  return {
    service: new IntegrationsService(prisma, odooService, secrets),
    getStoredConfig: () => storedConfig,
    getAuthenticatedConfig: () => authenticatedConfig,
  };
}

test('GET Odoo config never returns stored password and exposes only passwordSet', async () => {
  const password = randomBytes(24).toString('base64url');
  const { service } = makeIntegrationService({
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service', password,
  });

  for (const role of ['admin', 'manager', 'sales'] as const) {
    const response = await service.getOdooConfig(makeUser(role));
    assert.equal('password' in (response as object), false);
    assert.equal((response as any).passwordSet, true);
    assert.equal(JSON.stringify(response).includes(password), false);
  }
});

test('saving Odoo config encrypts a new password and does not return it', async () => {
  const password = randomBytes(24).toString('base64url');
  const { service, getStoredConfig } = makeIntegrationService();
  const response = await service.saveOdooConfig(makeUser('admin'), {
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service', password,
  });

  assert.notEqual(getStoredConfig().password, password);
  assert.equal(getStoredConfig().password.startsWith('encrypted:'), true);
  assert.deepEqual(response, { success: true, passwordSet: true });
  assert.equal(JSON.stringify(response).includes(password), false);
});

test('Odoo password is persisted as authenticated AES-GCM ciphertext', async () => {
  const previousKey = process.env.SMTP_ENCRYPTION_KEY;
  const password = randomBytes(24).toString('base64url');
  process.env.SMTP_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  let storedConfig: any;
  const prisma: any = {
    withTenant: (_tenantId: string, operation: (tx: any) => unknown) => operation({
      integration: {
        findUnique: async () => null,
        upsert: async ({ create }: any) => { storedConfig = create.config; },
      },
    }),
  };
  try {
    const secrets = new SmtpSecretService();
    const service = new IntegrationsService(prisma, {} as any, secrets);
    await service.saveOdooConfig(makeUser('admin'), {
      url: 'https://odoo.example.invalid', db: 'crm', username: 'service', password,
    });
    assert.notEqual(storedConfig.password, password);
    assert.equal(storedConfig.password.startsWith('bace-smtp:v1:'), true);
    assert.equal(secrets.decrypt(storedConfig.password), password);
  } finally {
    if (previousKey === undefined) delete process.env.SMTP_ENCRYPTION_KEY;
    else process.env.SMTP_ENCRYPTION_KEY = previousKey;
  }
});

test('saving Odoo config without a new password encrypts legacy plaintext and preserves encrypted values', async () => {
  const legacyPassword = randomBytes(24).toString('base64url');
  const { service, getStoredConfig } = makeIntegrationService({
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service', password: legacyPassword,
  });
  await service.saveOdooConfig(makeUser('admin'), {
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service', password: '   ',
  });

  assert.notEqual(getStoredConfig().password, legacyPassword);
  assert.equal(getStoredConfig().password.startsWith('encrypted:'), true);
});

test('Odoo connection check uses the saved secret when password is omitted', async () => {
  const password = randomBytes(24).toString('base64url');
  const { service, getAuthenticatedConfig } = makeIntegrationService({
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service',
    password: `encrypted:${Buffer.from(password).toString('base64')}`,
  });
  await service.testOdooConnection(makeUser('admin'), {
    url: 'https://odoo.example.invalid', db: 'crm', username: 'service',
  });
  assert.equal(getAuthenticatedConfig().password, password);
});

test('non-admin cannot save or test Odoo config at service layer', async () => {
  const { service } = makeIntegrationService();
  for (const action of [
    () => service.saveOdooConfig(makeUser('manager'), { url: 'https://odoo.example.invalid', db: 'crm', username: 'user' }),
    () => service.testOdooConnection(makeUser('sales'), { url: 'https://odoo.example.invalid', db: 'crm', username: 'user' }),
  ]) {
    await assert.rejects(action, (error: any) => error.getStatus() === 403);
  }
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, IntegrationsController.prototype.testOdooConnection), ['admin']);
});

test('Odoo queue jobs contain tenant and integration references, never connection credentials', async () => {
  const password = randomBytes(24).toString('base64url');
  let queuedJob: any;
  const prisma: any = {
    integration: {
      findFirst: async () => ({
        id: 'integration-1',
        config: { url: 'https://odoo.example.invalid', username: 'service', password },
      }),
    },
  };
  const queue: any = { add: async (_name: string, payload: any) => { queuedJob = payload; } };
  const listener = new IntegrationListener(prisma, queue);
  await listener.handleCustomerSync({
    customer: { id: 'customer-1', name: 'Test' },
    user: { tenantId: 'tenant-a' },
  });

  assert.equal(queuedJob.tenantId, 'tenant-a');
  assert.equal(queuedJob.integrationId, 'integration-1');
  assert.equal('config' in queuedJob, false);
  assert.equal(JSON.stringify(queuedJob).includes(password), false);
});
