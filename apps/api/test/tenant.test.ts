import assert from 'node:assert/strict';
import test from 'node:test';
import { ROLES_KEY, scope, type AuthUser } from '../src/common/auth';
import { TenantsController } from '../src/tenants/tenants.controller';
import { TenantsService } from '../src/tenants/tenants.service';
import { createPinnedSocket, isAllowedSmtpPort, resolvePublicSmtpHost, validateSmtpAddresses } from '../src/common/services/email.service';
import { JwtAuthGuard } from '../src/common/guards';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';
import { InternalServerErrorException } from '@nestjs/common';

test('scope refuses a query without tenant_id', () => {
  assert.throws(() => scope(''), /TENANT_ID_REQUIRED/);
  assert.deepEqual(scope('tenant-1', { status: 'lead' }), {
    status: 'lead',
    tenantId: 'tenant-1',
  });
});

const tenantFixture = {
  id: 'tenant-1',
  name: 'Example',
  slug: 'example',
  smtpUser: 'mail@example.invalid',
  smtpPass: 'test-only-secret',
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
  return { service: new TenantsService(prisma, emailService), getUpdateArgs: () => updateArgs };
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
  const { service, getUpdateArgs } = makeTenantsService();
  const profile = await service.updateProfile(userWithRole('admin'), { smtpPass: '   ' });

  assert.equal('smtpPass' in profile, false);
  assert.equal(profile.smtpPassSet, true);
  assert.equal('smtpPass' in getUpdateArgs().data, false);
  assert.equal(getUpdateArgs().where.id, 'tenant-1');
  assert.equal(getUpdateArgs().select.smtpPass, true);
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

  assert.equal(await guard.canActivate(context), false);
  role = 'admin';
  assert.equal(await guard.canActivate(context), true);
});
