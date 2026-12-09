import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { ROLES_KEY, scope, type AuthUser } from '../src/common/auth';
import { TenantsController } from '../src/tenants/tenants.controller';
import { TenantsService } from '../src/tenants/tenants.service';
import { createPinnedSocket, isAllowedSmtpPort, resolvePublicSmtpHost, validateSmtpAddresses } from '../src/common/services/email.service';
import { JwtAuthGuard } from '../src/common/guards';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';
import { InternalServerErrorException } from '@nestjs/common';
import { SmtpSecretService } from '../src/common/services/smtp-secret.service';

test('scope refuses a query without tenant_id', () => {
  assert.throws(() => scope(''), /TENANT_ID_REQUIRED/);
  assert.deepEqual(scope('tenant-1', { status: 'lead' }), {
    status: 'lead',
    tenantId: 'tenant-1',
  });
});

const smtpPassFixture = randomBytes(24).toString('base64url');
const tenantFixture = {
  id: 'tenant-1',
  name: 'Example',
  slug: 'example',
  smtpUser: 'mail@example.invalid',
  smtpPass: smtpPassFixture,
  smtpHost: null,
  smtpPort: null,
  smtpFromName: null,
};

function makeTenantsService() {
  let updateArgs: any;
  const prisma: any = {
    tenant: {
      findUniqueOrThrow: async () => tenantFixture,
      update: async (args: any) => {
        updateArgs = args;
        return { ...tenantFixture, ...args.data };
      },
    },
  };
  const emailService: any = { testConnection: async () => ({ success: true }) };
  const smtpSecrets: any = {
    encrypt: (value: string) => `test-encrypted:${Buffer.from(value).toString('base64')}`,
    encryptIfNeeded: (value: string | null) => value?.startsWith('test-encrypted:')
      ? value
      : value ? `test-encrypted:${Buffer.from(value).toString('base64')}` : value,
    decrypt: (value: string | null) => value?.startsWith('test-encrypted:')
      ? Buffer.from(value.slice('test-encrypted:'.length), 'base64').toString('utf8')
      : value,
  };
  return {
    service: new TenantsService(prisma, emailService, smtpSecrets),
    getUpdateArgs: () => updateArgs,
    smtpSecrets,
  };
}

function userWithRole(role: AuthUser['role']): AuthUser {
  return { sub: 'user-1', tenantId: 'tenant-1', role, email: 'user@example.invalid', name: 'User' };
}

test('GET tenant profile never returns smtpPass for any role', async () => {
  const { service } = makeTenantsService();
  for (const role of ['admin', 'manager', 'sales'] as const) {
    const profile = await service.getProfile(userWithRole(role));
    assert.equal('smtpPass' in profile, false);
    assert.equal(profile.smtpPassSet, true);
  }
});

test('PATCH tenant profile does not return smtpPass and blank password preserves it', async () => {
  const { service, getUpdateArgs, smtpSecrets } = makeTenantsService();
  const profile = await service.updateProfile(userWithRole('admin'), { smtpPass: '   ' });

  assert.equal('smtpPass' in profile, false);
  assert.equal(profile.smtpPassSet, true);
  assert.equal(getUpdateArgs().data.smtpPass.startsWith('test-encrypted:'), true);
  assert.equal(smtpSecrets.decrypt(getUpdateArgs().data.smtpPass), smtpPassFixture);
  assert.equal(getUpdateArgs().where.id, 'tenant-1');
  assert.equal(getUpdateArgs().select.smtpPass, true);
});

test('PATCH tenant profile encrypts a new SMTP password before persistence', async () => {
  const { service, getUpdateArgs, smtpSecrets } = makeTenantsService();
  const newPassword = randomBytes(24).toString('base64url');
  const profile = await service.updateProfile(userWithRole('admin'), { smtpPass: newPassword });

  assert.equal('smtpPass' in profile, false);
  assert.notEqual(getUpdateArgs().data.smtpPass, newPassword);
  assert.equal(smtpSecrets.decrypt(getUpdateArgs().data.smtpPass), newPassword);
});

test('SMTP encryption uses AES-GCM, random IVs, and reads legacy plaintext', () => {
  const previousKey = process.env.SMTP_ENCRYPTION_KEY;
  process.env.SMTP_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  try {
    const secrets = new SmtpSecretService();
    const legacyPassword = randomBytes(24).toString('base64url');
    const encryptedA = secrets.encrypt(legacyPassword);
    const encryptedB = secrets.encrypt(legacyPassword);

    assert.notEqual(encryptedA, encryptedB);
    assert.equal(encryptedA.startsWith('bace-smtp:v1:'), true);
    assert.equal(secrets.decrypt(encryptedA), legacyPassword);
    assert.equal(secrets.decrypt(legacyPassword), legacyPassword);
    assert.equal(secrets.decrypt(secrets.encryptIfNeeded(legacyPassword)), legacyPassword);
    assert.throws(() => secrets.decrypt(`${encryptedA.slice(0, -2)}xx`), /SMTP credential decryption failed/);
  } finally {
    if (previousKey === undefined) delete process.env.SMTP_ENCRYPTION_KEY;
    else process.env.SMTP_ENCRYPTION_KEY = previousKey;
  }
});

test('SMTP encryption fails fast when its key is missing or not 32 bytes', () => {
  const previousKey = process.env.SMTP_ENCRYPTION_KEY;
  try {
    delete process.env.SMTP_ENCRYPTION_KEY;
    assert.throws(() => new SmtpSecretService(), /SMTP_ENCRYPTION_KEY is required/);
    process.env.SMTP_ENCRYPTION_KEY = randomBytes(31).toString('base64');
    assert.throws(() => new SmtpSecretService(), /SMTP_ENCRYPTION_KEY must encode exactly 32 bytes/);
  } finally {
    if (previousKey === undefined) delete process.env.SMTP_ENCRYPTION_KEY;
    else process.env.SMTP_ENCRYPTION_KEY = previousKey;
  }
});

test('SMTP connection check is restricted to admins', async () => {
  const { service } = makeTenantsService();
  const controllerMethod = TenantsController.prototype.testEmail;

  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, controllerMethod), ['admin']);
  await assert.rejects(
    () => service.testEmail(userWithRole('manager'), {}),
    (error: any) => error.getStatus() === 403,
  );
});

test('SMTP resolver rejects private, loopback, link-local, ULA, and mapped addresses', () => {
  const blocked = [
    { address: '127.0.0.1', family: 4 },
    { address: '10.0.0.4', family: 4 },
    { address: '172.16.0.1', family: 4 },
    { address: '172.31.255.254', family: 4 },
    { address: '192.168.1.1', family: 4 },
    { address: '169.254.1.1', family: 4 },
    { address: '0.0.0.0', family: 4 },
    { address: '::1', family: 6 },
    { address: 'fc00::1', family: 6 },
    { address: 'fd12::1', family: 6 },
    { address: 'fe80::1', family: 6 },
    { address: '::ffff:127.0.0.1', family: 6 },
    { address: '::ffff:7f00:1', family: 6 },
  ];

  for (const address of blocked) {
    assert.throws(() => validateSmtpAddresses([address]));
  }
  assert.throws(() => validateSmtpAddresses([
    { address: '8.8.8.8', family: 4 },
    { address: '192.168.1.1', family: 4 },
  ]));
  assert.deepEqual(validateSmtpAddresses([{ address: '8.8.8.8', family: 4 }]), [
    { address: '8.8.8.8', family: 4 },
  ]);
});

test('SMTP host is resolved once and every returned address is retained after validation', async () => {
  let calls = 0;
  const resolver = async () => {
    calls += 1;
    return [
      { address: '8.8.8.8', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ];
  };
  const target = await resolvePublicSmtpHost('smtp.example.test', resolver as any);

  assert.equal(calls, 1);
  assert.equal(target.hostname, 'smtp.example.test');
  assert.equal(target.addresses.length, 2);
});

test('SMTP socket connects to a validated IP and restricts ports', () => {
  let socketOptions: any;
  createPinnedSocket({
    hostname: 'smtp.example.test',
    addresses: [{ address: '8.8.8.8', family: 4 }],
  }, 587, (options) => { socketOptions = options; return {}; });
  assert.deepEqual(socketOptions, { host: '8.8.8.8', family: 4, port: 587 });
  assert.equal(isAllowedSmtpPort(25), true);
  assert.equal(isAllowedSmtpPort(465), true);
  assert.equal(isAllowedSmtpPort(587), true);
  assert.equal(isAllowedSmtpPort(2525), true);
  assert.equal(isAllowedSmtpPort(22), false);
  assert.equal(isAllowedSmtpPort(0), false);
  assert.equal(isAllowedSmtpPort(Number.NaN), false);
  assert.equal(isAllowedSmtpPort(undefined), true);
});

test('500 responses hide internal exception messages and stack traces', () => {
  for (const exception of [new Error('internal-config-secret'), new InternalServerErrorException('internal-config-secret')]) {
    let statusCode = 0;
    let responseBody: any;
    const response: any = {
      status(code: number) { statusCode = code; return this; },
      json(body: any) { responseBody = body; return this; },
    };
    const host: any = { switchToHttp: () => ({ getResponse: () => response }) };

    new GlobalExceptionFilter().catch(exception, host);

    assert.equal(statusCode, 500);
    assert.equal(responseBody.message, 'Đã có lỗi xảy ra trên hệ thống');
    assert.equal(JSON.stringify(responseBody).includes('internal-config-secret'), false);
    assert.equal('stack' in responseBody, false);
  }
});

test('JWT guard enforces the SMTP route role for manager and admin', async () => {
  const handler = TenantsController.prototype.testEmail;
  const request: any = {
    headers: { authorization: 'Bearer test-token' },
    cookies: {},
  };
  const context = new ExecutionContextHost([request], TenantsController, handler);
  let role: AuthUser['role'] = 'manager';
  const jwt: any = { verify: () => ({ ...userWithRole(role), tokenVersion: 1 }) };
  const prisma: any = { user: { findFirst: async () => ({ id: 'user-1', tokenVersion: 1 }) } };
  const guard = new JwtAuthGuard(jwt, new Reflector(), prisma);

  await assert.rejects(
    () => guard.canActivate(context),
    (error: any) => error.getStatus() === 403,
  );
  role = 'admin';
  assert.equal(await guard.canActivate(context), true);
});
