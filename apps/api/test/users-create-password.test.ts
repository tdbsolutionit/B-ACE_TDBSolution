import assert from 'node:assert/strict';
import test from 'node:test';
import * as bcrypt from 'bcryptjs';
import { ROLES_KEY } from '../src/common/auth';
import type { AuthUser } from '../src/common/auth';
import { UsersController } from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';

test('user creation generates a one-time temporary password when omitted', async () => {
  let createArgs: any;
  const tx: any = {
    user: {
      findFirst: async () => null,
      create: async (args: any) => {
        createArgs = args;
        return {
          id: 'new-user-id',
          name: args.data.name,
          email: args.data.email,
          role: args.data.role,
          roleId: args.data.roleId,
          teamId: args.data.teamId,
          phone: args.data.phone,
          status: args.data.status,
          createdAt: new Date(),
        };
      },
    },
    role: {
      findFirst: async () => ({ id: 'sales-role-id', name: 'Sales' }),
    },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
  };
  const admin: AuthUser = {
    sub: 'admin-id',
    tenantId: 'tenant-id',
    role: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    tokenVersion: 1,
  };

  const created = await new UsersService(prisma).create(admin, {
    name: 'New user',
    email: 'new.user@example.test',
    roleId: 'sales-role-id',
  });

  assert.match(created.temporaryPassword, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await bcrypt.compare(created.temporaryPassword, createArgs.data.passwordHash), true);
  assert.equal(Object.hasOwn(created, 'passwordHash'), false);
});

test('only admins can call the endpoint that returns the temporary password', () => {
  assert.deepEqual(Reflect.getMetadata(ROLES_KEY, UsersController.prototype.create), ['admin']);
});

test('user creation response is not cacheable', async () => {
  const headers: Record<string, string> = {};
  const response = {
    setHeader: (name: string, value: string) => { headers[name] = value; },
  };
  const controller = new UsersController({
    create: async () => ({ id: 'new-user-id' }),
  } as any);

  await controller.create({
    sub: 'admin-id',
    tenantId: 'tenant-id',
    role: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    tokenVersion: 1,
  }, {} as any, response as any);

  assert.equal(headers['Cache-Control'], 'no-store');
});
