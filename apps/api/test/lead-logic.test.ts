import assert from 'node:assert/strict';
import test from 'node:test';
import { validate } from 'class-validator';
import type { AuthUser } from '../src/common/auth';
import { OpportunitiesService } from '../src/opportunities/opportunities.service';
import { TasksService } from '../src/tasks/tasks.service';
import { CustomersCrudService } from '../src/customers/services/customers-crud.service';
import { CustomerHelperService } from '../src/customers/services/customer-helper.service';
import { CustomerPatchDto } from '../src/customers/dto/customer.dto';
import { DashboardService } from '../src/dashboard/dashboard.service';

const user: AuthUser = {
  sub: 'user-a',
  tenantId: 'tenant-a',
  role: 'admin',
  email: 'admin@example.test',
  name: 'Admin',
};

test('opportunity PATCH requires and stores a reason when selecting a lost stage', async () => {
  let updateArgs: any;
  const tx: any = {
    opportunity: {
      findFirstOrThrow: async () => ({ id: 'opp-1' }),
      update: async (args: any) => {
        updateArgs = args;
        return { id: 'opp-1', name: 'Opportunity', ...args.data, stage: { id: 'lost', name: 'Lost' } };
      },
    },
    stage: { findFirstOrThrow: async () => ({ id: 'lost', isLost: true, isWon: false }) },
    activity: { create: async () => ({}) },
    user: { findMany: async () => [] },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const realtime: any = { emit: () => undefined };
  const service = new OpportunitiesService(prisma, realtime);

  await assert.rejects(
    () => service.update(user, 'opp-1', { stageId: 'lost' }),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(updateArgs, undefined);

  await service.update(user, 'opp-1', { stageId: 'lost', lostReason: 'Không phù hợp ngân sách' });
  assert.equal(updateArgs.data.status, 'lost');
  assert.equal(updateArgs.data.probability, 0);
  assert.equal(updateArgs.data.lostReason, 'Không phù hợp ngân sách');
});

test('bulk lost status requires a reason and persists it', async () => {
  let updateArgs: any;
  const tx: any = {
    opportunity: {
      updateMany: async (args: any) => {
        updateArgs = args;
        return { count: 1 };
      },
    },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new OpportunitiesService(prisma, { emit: () => undefined } as any);

  await assert.rejects(
    () => service.bulkStatus(user, ['opp-1'], 'lost'),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(updateArgs, undefined);

  await service.bulkStatus(user, ['opp-1'], 'lost', 'Chọn nhà cung cấp khác');
  assert.equal(updateArgs.data.lostReason, 'Chọn nhà cung cấp khác');
  assert.equal(updateArgs.data.probability, 0);
});

test('task reassignment only accepts a user from the same tenant', async () => {
  let assigneeWhere: any;
  let taskUpdateCalled = false;
  const tx: any = {
    task: {
      findFirstOrThrow: async () => ({ id: 'task-1' }),
      update: async () => {
        taskUpdateCalled = true;
        return { id: 'task-1' };
      },
    },
    user: {
      findFirstOrThrow: async ({ where }: any) => {
        assigneeWhere = where;
        throw new Error('NOT_FOUND');
      },
    },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new TasksService(prisma, { emit: () => undefined } as any, {} as any);

  await assert.rejects(() => service.update(user, 'task-1', { assignedTo: 'user-from-tenant-b' }));
  assert.deepEqual(assigneeWhere, { tenantId: 'tenant-a', id: 'user-from-tenant-b' });
  assert.equal(taskUpdateCalled, false);
});

test('customer update blocks duplicate email or phone within the same tenant', async () => {
  let updateCalled = false;
  let duplicateQuery: any;
  const tx: any = {
    customer: {
      findFirstOrThrow: async () => ({ id: 'customer-1' }),
      findMany: async (args: any) => {
        duplicateQuery = args;
        return [{ phone: '+84 912 345 678', contactPhone: null, email: 'same@example.test', contactEmail: null }];
      },
      update: async () => {
        updateCalled = true;
        return {};
      },
    },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new CustomersCrudService(
    prisma,
    { emit: () => undefined } as any,
    new CustomerHelperService(),
    { emit: () => undefined } as any,
  );

  await assert.rejects(
    () => service.update(user, 'customer-1', { email: 'SAME@example.test' }),
    (error: any) => error.getStatus() === 409,
  );
  assert.deepEqual(duplicateQuery.where, { tenantId: 'tenant-a', id: { not: 'customer-1' } });
  assert.equal(updateCalled, false);
});

test('customer email fields reject malformed addresses but allow clearing with an empty string', async () => {
  const customerPatch = Object.assign(new CustomerPatchDto(), { email: 'not-an-email' });
  const invalidErrors = await validate(customerPatch);
  assert.ok(invalidErrors.some((error) => error.property === 'email'));

  const cleared = Object.assign(new CustomerPatchDto(), { email: '' });
  const clearingErrors = await validate(cleared);
  assert.equal(clearingErrors.some((error) => error.property === 'email'), false);
});

test('follow-up priorities include stale open opportunities scoped to the assigned sales user and tenant', async () => {
  const oldUpdate = new Date();
  oldUpdate.setDate(oldUpdate.getDate() - 10);
  let opportunityQuery: any;
  const tx: any = {
    customer: { findMany: async () => [] },
    opportunity: { findMany: async (args: any) => {
      opportunityQuery = args;
      return [{
        id: 'opp-1', name: 'Renewal', updatedAt: oldUpdate, expectedCloseDate: null,
        customer: { id: 'customer-1', name: 'Customer A' },
      }];
    } },
    quote: { findMany: async () => [] },
    ticket: { findMany: async () => [] },
    marketingRecipient: { findMany: async () => [] },
    activity: { groupBy: async () => [] },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new DashboardService(prisma);
  const salesUser = { ...user, role: 'sales' } as AuthUser;

  const items = await service.getFollowUps(salesUser);

  assert.equal(opportunityQuery.where.tenantId, 'tenant-a');
  assert.equal(opportunityQuery.where.assignedTo, 'user-a');
  assert.equal(opportunityQuery.where.status, 'open');
  assert.equal(opportunityQuery.where.updatedAt.lt instanceof Date, true);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'opportunity');
  assert.equal(items[0].href, '/projects/opp-1');
  assert.equal(items[0].customerId, 'customer-1');
});
