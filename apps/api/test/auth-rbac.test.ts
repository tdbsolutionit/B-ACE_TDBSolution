import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as bcrypt from 'bcryptjs';
import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../src/auth/auth.service';
import { ROLES_KEY, type AuthUser } from '../src/common/auth';
import { JwtAuthGuard } from '../src/common/guards';
import { RolesController } from '../src/roles/roles.controller';
import { RolesService } from '../src/roles/roles.service';
import { UsersService } from '../src/users/users.service';

function userWithRole(role: AuthUser['role']): AuthUser {
  return {
    sub: 'actor-1',
    tenantId: 'tenant-1',
    role,
    email: 'actor@example.invalid',
    name: 'Actor',
    tokenVersion: 1,
  };
}

async function canCallRoleEndpoint(role: AuthUser['role'], handler: Function) {
  const request = { headers: { authorization: 'Bearer test-token' }, cookies: {} };
  const context = new ExecutionContextHost([request], RolesController, handler);
  const jwt: any = { verify: () => userWithRole(role) };
  const prisma: any = {
    user: { findFirst: async () => ({ id: 'actor-1', tokenVersion: 1 }) },
  };
  return new JwtAuthGuard(jwt, new Reflector(), prisma).canActivate(context);
}

test('role mutation endpoints are admin-only in controller metadata and JWT guard', async () => {
  const handlers = [
    RolesController.prototype.updatePermissions,
    RolesController.prototype.create,
    RolesController.prototype.remove,
  ];

  for (const handler of handlers) {
    assert.deepEqual(Reflect.getMetadata(ROLES_KEY, handler), ['admin']);
    await assert.rejects(
      () => canCallRoleEndpoint('manager', handler),
      (error: any) => error instanceof ForbiddenException && error.getStatus() === 403,
    );
    assert.equal(await canCallRoleEndpoint('admin', handler), true);
  }
});

test('role service rejects non-admin callers before accessing persistence', async () => {
  const service = new RolesService({} as any);
  const user = userWithRole('sales');
  const calls = [
    () => service.updatePermissions(user, 'role-1', { permissions: [] }),
    () => service.create(user, { name: 'Custom role' }),
    () => service.remove(user, 'role-1'),
  ];

  for (const call of calls) {
    await assert.rejects(call, (error: any) => error instanceof ForbiddenException && error.getStatus() === 403);
  }
});

test('role deletion scopes assigned-user count to the current tenant', async () => {
  let countWhere: unknown;
  const tx: any = {
    role: {
      findFirst: async () => ({ id: 'role-1', isSystem: false }),
      delete: async () => undefined,
    },
    user: {
      count: async ({ where }: any) => {
        countWhere = where;
        return 0;
      },
    },
    rolePermission: { deleteMany: async () => undefined },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
  };

  await new RolesService(prisma).remove(userWithRole('admin'), 'role-1');

  assert.deepEqual(countWhere, { roleId: 'role-1', tenantId: 'tenant-1' });
});

function makeAdminGuardService(
  otherActiveAdmins = 0,
  targetRole = 'admin',
  targetStatus = 'active',
  activeAdminsInOtherTenants = 0,
) {
  const record: any = {
    id: 'admin-1',
    tenantId: 'tenant-1',
    role: targetRole,
    roleId: 'role-admin',
    status: targetStatus,
  };
  const additionalAdmins = [
    ...Array.from({ length: otherActiveAdmins }, (_, index) => ({
      id: `other-admin-${index}`,
      tenantId: 'tenant-1',
      role: 'admin',
      status: 'active',
    })),
    ...Array.from({ length: activeAdminsInOtherTenants }, (_, index) => ({
      id: `foreign-admin-${index}`,
      tenantId: 'tenant-2',
      role: 'admin',
      status: 'active',
    })),
  ];
  let countWhere: any;
  let lockedTenant: string | undefined;
  let deleted = false;
  const tx: any = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      if (strings.join('?').includes('FOR UPDATE')) lockedTenant = String(values[0]);
    },
    user: {
      findFirstOrThrow: async () => ({ role: record.role, roleId: record.roleId, status: record.status }),
      findFirst: async () => null,
      count: async ({ where }: any) => {
        countWhere = where;
        return additionalAdmins.filter((candidate) =>
          candidate.tenantId === where.tenantId &&
          candidate.role === where.role &&
          candidate.status === where.status &&
          candidate.id !== where.id?.not,
        ).length;
      },
      update: async ({ data }: any) => Object.assign(record, data),
      delete: async () => { deleted = true; },
    },
    role: {
      findFirst: async () => ({ id: 'role-sales', name: 'Nhân viên Sales' }),
    },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
  };
  return {
    service: new UsersService(prisma),
    record,
    getCountWhere: () => countWhere,
    getLockedTenant: () => lockedTenant,
    wasDeleted: () => deleted,
  };
}

test('demoting the last active tenant admin is blocked inside a tenant-locked transaction', async () => {
  const fixture = makeAdminGuardService();
  await assert.rejects(
    () => fixture.service.update(userWithRole('admin'), fixture.record.id, {
      name: 'Admin', email: 'admin@example.invalid', role: 'sales',
    }),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );
  assert.equal(fixture.getLockedTenant(), 'tenant-1');
  assert.deepEqual(fixture.getCountWhere(), {
    tenantId: 'tenant-1', role: 'admin', status: 'active', id: { not: 'admin-1' },
  });
});

test('deactivating the last active tenant admin is blocked', async () => {
  const fixture = makeAdminGuardService();
  await assert.rejects(
    () => fixture.service.update(userWithRole('admin'), fixture.record.id, {
      name: 'Admin', email: 'admin@example.invalid', status: 'inactive',
    }),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );
  assert.equal(fixture.getLockedTenant(), 'tenant-1');
});

test('deleting the last active tenant admin is blocked', async () => {
  const fixture = makeAdminGuardService();
  await assert.rejects(
    () => fixture.service.remove(userWithRole('admin'), fixture.record.id),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );
  assert.equal(fixture.getLockedTenant(), 'tenant-1');
});

test('demoting or deleting an admin is allowed when another active admin exists', async () => {
  const updateFixture = makeAdminGuardService(1);
  await updateFixture.service.update(userWithRole('admin'), updateFixture.record.id, {
    name: 'Admin', email: 'admin@example.invalid', role: 'sales',
  });
  assert.equal(updateFixture.record.role, 'sales');

  const deleteFixture = makeAdminGuardService(1);
  await deleteFixture.service.remove(userWithRole('admin'), deleteFixture.record.id);
  assert.deepEqual(deleteFixture.getCountWhere(), {
    tenantId: 'tenant-1', role: 'admin', status: 'active', id: { not: 'admin-1' },
  });
});

test('active admins in another tenant do not satisfy the current tenant admin check', async () => {
  const fixture = makeAdminGuardService(0, 'admin', 'active', 1);
  await assert.rejects(
    () => fixture.service.remove(userWithRole('admin'), fixture.record.id),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );
  assert.equal(fixture.getCountWhere().tenantId, 'tenant-1');
});

test('editing and deleting a non-admin is allowed when the tenant has one active admin', async () => {
  const updateFixture = makeAdminGuardService(1, 'sales');
  await updateFixture.service.update(userWithRole('admin'), updateFixture.record.id, {
    name: 'Sales user', email: 'sales@example.invalid',
  });
  assert.equal(updateFixture.getCountWhere(), undefined);

  const deleteFixture = makeAdminGuardService(1, 'sales');
  await deleteFixture.service.remove(userWithRole('admin'), deleteFixture.record.id);
  assert.equal(deleteFixture.getCountWhere(), undefined);
  assert.equal(deleteFixture.wasDeleted(), true);
});

test('last active admin cannot demote or deactivate themself', async () => {
  const updateFixture = makeAdminGuardService();
  const self = { ...userWithRole('admin'), sub: updateFixture.record.id };
  await assert.rejects(
    () => updateFixture.service.update(self, updateFixture.record.id, {
      name: 'Admin', email: 'admin@example.invalid', role: 'sales',
    }),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );

  const deactivateFixture = makeAdminGuardService();
  const selfForDeactivate = { ...userWithRole('admin'), sub: deactivateFixture.record.id };
  await assert.rejects(
    () => deactivateFixture.service.update(selfForDeactivate, deactivateFixture.record.id, {
      name: 'Admin', email: 'admin@example.invalid', status: 'inactive',
    }),
    (error: any) => error instanceof ConflictException && error.getStatus() === 409,
  );
});

function makeUsersService() {
  const record: any = {
    id: 'target-1',
    tenantId: 'tenant-1',
    name: 'Target',
    email: 'target@example.invalid',
    role: 'sales',
    roleId: 'role-sales',
    status: 'active',
    tokenVersion: 1,
  };
  const tx: any = {
    $queryRaw: async () => undefined,
    user: {
      findFirstOrThrow: async () => ({ role: record.role, roleId: record.roleId, status: record.status }),
      findFirst: async () => null,
      update: async ({ data }: any) => {
        for (const [key, value] of Object.entries(data)) {
          if (key === 'tokenVersion') record.tokenVersion += (value as any).increment;
          else record[key] = value;
        }
        return { ...record, roleRef: { id: record.roleId, name: 'Quản trị viên' }, team: null };
      },
    },
    role: {
      findFirst: async () => ({ id: 'role-admin', name: 'Quản trị viên' }),
    },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
    user: {
      findFirst: async () => ({ id: record.id, tokenVersion: record.tokenVersion }),
    },
  };
  return { service: new UsersService(prisma), record, prisma };
}

async function makeRefreshTokenFixture() {
  const oldRefreshToken = 'refresh-token-fixture';
  const originalHash = await bcrypt.hash(oldRefreshToken, 4);
  const record: any = {
    id: 'target-1',
    tenantId: 'tenant-1',
    name: 'Target',
    email: 'target@example.invalid',
    role: 'sales',
    roleId: 'role-sales',
    teamId: null,
    status: 'active',
    tokenVersion: 1,
    hashedRefreshToken: originalHash,
    roleRef: { name: 'Nhân viên Sales', permissions: [] },
  };
  const tx: any = {
    $queryRaw: async () => undefined,
    user: {
      findFirstOrThrow: async () => ({ role: record.role, roleId: record.roleId, status: record.status }),
      findFirst: async () => null,
      update: async ({ data }: any) => {
        for (const [key, value] of Object.entries(data)) {
          if (key === 'tokenVersion') record.tokenVersion += (value as any).increment;
          else if (value !== undefined) record[key] = value;
        }
        return { ...record, team: null };
      },
    },
    role: { findFirst: async () => ({ id: 'role-manager', name: 'Quản lý' }) },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
    user: {
      findUnique: async () => record,
      update: async ({ data }: any) => Object.assign(record, data),
    },
  };
  const jwt: any = { signAsync: async (_payload: unknown, options: any) => `signed-${options.expiresIn}` };
  const response: any = { cookie: () => undefined };
  return {
    oldRefreshToken,
    originalHash,
    record,
    users: new UsersService(prisma),
    auth: new AuthService(prisma, jwt),
    response,
  };
}

test('changing role revokes the stored refresh token', async () => {
  const fixture = await makeRefreshTokenFixture();
  await fixture.users.update(userWithRole('admin'), fixture.record.id, {
    name: fixture.record.name,
    email: fixture.record.email,
    roleId: 'role-manager',
  });

  assert.equal(fixture.record.tokenVersion, 2);
  assert.equal(fixture.record.hashedRefreshToken, null);
  await assert.rejects(
    () => fixture.auth.refreshTokens(fixture.record.id, fixture.oldRefreshToken, fixture.response),
    (error: any) => error instanceof UnauthorizedException && error.getStatus() === 401,
  );
});

test('deactivating a user revokes refresh and inactive users cannot refresh', async () => {
  const fixture = await makeRefreshTokenFixture();
  await fixture.users.update(userWithRole('admin'), fixture.record.id, {
    name: fixture.record.name,
    email: fixture.record.email,
    status: 'inactive',
  });

  assert.equal(fixture.record.tokenVersion, 2);
  assert.equal(fixture.record.hashedRefreshToken, null);

  // Keep a valid stored hash to verify the refresh endpoint independently checks status.
  fixture.record.hashedRefreshToken = fixture.originalHash;
  await assert.rejects(
    () => fixture.auth.refreshTokens(fixture.record.id, fixture.oldRefreshToken, fixture.response),
    (error: any) => error instanceof UnauthorizedException && error.getStatus() === 401,
  );
});

test('editing only a name leaves the existing refresh token usable', async () => {
  const fixture = await makeRefreshTokenFixture();
  await fixture.users.update(userWithRole('admin'), fixture.record.id, {
    name: 'Renamed Target',
    email: fixture.record.email,
  });

  assert.equal(fixture.record.tokenVersion, 1);
  assert.equal(fixture.record.hashedRefreshToken, fixture.originalHash);
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalRefreshSecret = process.env.JWT_REFRESH_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
  try {
    const result = await fixture.auth.refreshTokens(
      fixture.record.id,
      fixture.oldRefreshToken,
      fixture.response,
    );
    assert.equal((result as any).user.name, 'Renamed Target');
  } finally {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
    if (originalRefreshSecret === undefined) delete process.env.JWT_REFRESH_SECRET;
    else process.env.JWT_REFRESH_SECRET = originalRefreshSecret;
  }
});

test('role change increments tokenVersion and rejects an old access token', async () => {
  const { service, record, prisma } = makeUsersService();
  await service.update(userWithRole('admin'), record.id, {
    name: record.name,
    email: record.email,
    roleId: 'role-admin',
  });

  assert.equal(record.tokenVersion, 2);
  const stalePayload = { ...userWithRole('sales'), sub: record.id, tokenVersion: 1 };
  const request = { headers: { authorization: 'Bearer stale-token' }, cookies: {} };
  const context = new ExecutionContextHost([request], RolesController, RolesController.prototype.create);
  const jwt: any = { verify: () => stalePayload };
  const guard = new JwtAuthGuard(jwt, new Reflector(), prisma);

  await assert.rejects(
    () => guard.canActivate(context),
    (error: any) => error instanceof UnauthorizedException && error.getStatus() === 401,
  );
});

test('deleting a user makes the old access token fail the JWT guard', async () => {
  let deleted = false;
  const tx: any = {
    $queryRaw: async () => undefined,
    user: {
      findFirstOrThrow: async () => ({ role: 'sales', status: 'active' }),
      delete: async () => { deleted = true; },
    },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
    user: { findFirst: async () => deleted ? null : ({ id: 'target-1', tokenVersion: 1 }) },
  };
  const service = new UsersService(prisma);
  await service.remove(userWithRole('admin'), 'target-1');

  const request = { headers: { authorization: 'Bearer deleted-user-token' }, cookies: {} };
  const context = new ExecutionContextHost([request], RolesController, RolesController.prototype.create);
  const jwt: any = { verify: () => ({ ...userWithRole('sales'), sub: 'target-1' }) };
  const guard = new JwtAuthGuard(jwt, new Reflector(), prisma);

  await assert.rejects(
    () => guard.canActivate(context),
    (error: any) => error instanceof UnauthorizedException && error.getStatus() === 401,
  );
});

test('deactivating a user increments tokenVersion', async () => {
  const { service, record } = makeUsersService();
  await service.update(userWithRole('admin'), record.id, {
    name: record.name,
    email: record.email,
    status: 'inactive',
  });

  assert.equal(record.status, 'inactive');
  assert.equal(record.tokenVersion, 2);
});
