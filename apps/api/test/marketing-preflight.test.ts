import assert from 'node:assert/strict';
import test from 'node:test';
import { permissionForRequest } from '@bace/shared';
import { type AuthUser } from '../src/common/auth';
import { MarketingService } from '../src/marketing/marketing.service';

const admin: AuthUser = {
  sub: 'user-1', tenantId: 'tenant-1', role: 'admin',
  email: 'admin@example.invalid', name: 'Admin', permissions: ['marketing:send', 'marketing:create', 'task:create'],
};

function makeService(recipientCount: bigint, smtpConfigured: boolean) {
  let rawQuery = 0;
  const tx: any = {
    marketingCampaign: {
      findFirst: async () => ({ id: 'campaign-1', status: 'draft', audienceStatus: 'all' }),
    },
    $queryRaw: async () => {
      rawQuery += 1;
      return rawQuery === 1 ? [{ count: recipientCount }] : [{ configured: smtpConfigured }];
    },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: (client: any) => unknown) => callback(tx) };
  return new MarketingService(prisma, {} as any);
}

test('campaign preflight blocks sending without SMTP or eligible consented contacts', async () => {
  const result = await makeService(0n, false).preflight(admin, 'campaign-1');

  assert.deepEqual(result, {
    recipientCount: 0,
    recipientLimit: 100,
    smtpConfigured: false,
    canSend: false,
  });
});

test('campaign preflight allows a configured campaign within the recipient limit', async () => {
  const result = await makeService(3n, true).preflight(admin, 'campaign-1');

  assert.deepEqual(result, {
    recipientCount: 3,
    recipientLimit: 100,
    smtpConfigured: true,
    canSend: true,
  });
});

test('campaign preflight blocks campaigns above the recipient limit', async () => {
  const result = await makeService(101n, true).preflight(admin, 'campaign-1');

  assert.equal(result.canSend, false);
  assert.equal(result.recipientCount, 101);
});

test('campaign preflight endpoint requires the marketing send permission', () => {
  assert.equal(permissionForRequest('GET', '/api/marketing/campaigns/campaign-1/preflight'), 'marketing:send');
});

test('care playbook creates tenant-scoped follow-up tasks without sending email', async () => {
  const tasks: any[] = [];
  const activities: any[] = [];
  let customerWhere: any;
  const tx: any = {
    customer: { findFirst: async ({ where }: any) => {
      customerWhere = where;
      return { id: 'customer-1', name: 'Customer A' };
    } },
    task: { create: async ({ data }: any) => {
      tasks.push(data);
      return { id: `task-${tasks.length}`, title: data.title, dueDate: data.dueDate };
    } },
    activity: { create: async ({ data }: any) => { activities.push(data); return {}; } },
  };
  let tenantUsed = '';
  const prisma: any = { withTenant: async (tenantId: string, callback: any) => {
    tenantUsed = tenantId;
    return callback(tx);
  } };
  const email: any = { sendMarketingBatch: async () => { throw new Error('must not send email'); } };
  const service = new MarketingService(prisma, email);
  const startAt = new Date();
  startAt.setDate(startAt.getDate() + 1);

  const result = await service.startCarePlaybook(admin, {
    customerId: 'customer-1', playbookKey: 'new-lead', startAt: startAt.toISOString(),
  });

  assert.equal(tenantUsed, 'tenant-1');
  assert.equal(customerWhere.tenantId, 'tenant-1');
  assert.equal(customerWhere.id, 'customer-1');
  assert.equal(customerWhere.marketingConsent, true);
  assert.equal(tasks.length, 3);
  assert.equal(activities.length, 3);
  assert.equal(result.tasks.length, 3);
  assert.ok(tasks.every((task) => task.assignedTo === 'user-1' && task.relatedId === 'customer-1'));
  assert.equal(tasks[0].priority, 'high');
  assert.equal(tasks[1].priority, 'medium');
});

test('care playbook requires both Marketing-create and task-create permissions', async () => {
  let persistenceCalled = false;
  const service = new MarketingService({ withTenant: async () => { persistenceCalled = true; } } as any, {} as any);
  await assert.rejects(
    () => service.startCarePlaybook({ ...admin, permissions: ['marketing:create'] }, {
      customerId: 'customer-1', playbookKey: 'new-lead', startAt: new Date().toISOString(),
    }),
    (error: any) => error.getStatus() === 403,
  );
  assert.equal(persistenceCalled, false);
});

test('care playbook is protected by marketing-create permission at the HTTP boundary', () => {
  assert.equal(permissionForRequest('POST', '/api/marketing/playbooks/start'), 'marketing:create');
});
