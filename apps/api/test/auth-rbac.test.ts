import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Reflector } from '@nestjs/core';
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
    assert.equal(await canCallRoleEndpoint('manager', handler), false);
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
