import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuthUser } from '../src/common/auth';
import { TicketsService } from '../src/tickets/tickets.service';

const user: AuthUser = {
  sub: 'user-a', tenantId: 'tenant-a', role: 'admin',
  email: 'admin@example.test', name: 'Admin',
};

test('ticket creation only accepts an assignee from the same tenant', async () => {
  let assigneeWhere: unknown;
  let created = false;
  const tx: any = {
    customer: { findFirst: async () => ({ id: 'customer-a' }) },
    user: { findFirstOrThrow: async ({ where }: any) => { assigneeWhere = where; throw new Error('NOT_FOUND'); } },
    ticket: { count: async () => 0, create: async () => { created = true; } },
  };
  const service = new TicketsService({ withTenant: async (_tenantId: string, run: any) => run(tx) } as any);

  await assert.rejects(() => service.create(user, {
    customerId: 'customer-a', title: 'Need support', assignedTo: 'user-from-tenant-b',
  }));
  assert.deepEqual(assigneeWhere, { tenantId: 'tenant-a', id: 'user-from-tenant-b' });
  assert.equal(created, false);
});

test('ticket updates validate a new assignee before persisting', async () => {
  let assigneeWhere: unknown;
  let updated = false;
  const tx: any = {
    ticket: {
      findFirst: async () => ({ id: 'ticket-a' }),
      update: async () => { updated = true; return {}; },
    },
    user: { findFirstOrThrow: async ({ where }: any) => { assigneeWhere = where; throw new Error('NOT_FOUND'); } },
  };
  const service = new TicketsService({ withTenant: async (_tenantId: string, run: any) => run(tx) } as any);

  await assert.rejects(() => service.update(user, 'ticket-a', { assignedTo: 'user-from-tenant-b' }));
  assert.deepEqual(assigneeWhere, { tenantId: 'tenant-a', id: 'user-from-tenant-b' });
  assert.equal(updated, false);
});

test('ticket updates validate a department against the current tenant', async () => {
  let teamWhere: unknown;
  let updated = false;
  const tx: any = {
    ticket: {
      findFirst: async () => ({ id: 'ticket-a' }),
      update: async () => { updated = true; return {}; },
    },
    team: { findFirstOrThrow: async ({ where }: any) => { teamWhere = where; throw new Error('NOT_FOUND'); } },
  };
  const service = new TicketsService({ withTenant: async (_tenantId: string, run: any) => run(tx) } as any);

  await assert.rejects(() => service.update(user, 'ticket-a', { departmentId: 'team-from-tenant-b' }));
  assert.deepEqual(teamWhere, { tenantId: 'tenant-a', id: 'team-from-tenant-b' });
  assert.equal(updated, false);
});
