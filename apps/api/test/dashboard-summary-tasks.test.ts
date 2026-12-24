import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthUser } from '../src/common/auth';
import { DashboardService } from '../src/dashboard/dashboard.service';

test('dashboard summary requests pending tasks within the current tenant', async () => {
  let taskWhere: any;
  const tx: any = {
    customer: { findMany: async () => [] },
    opportunity: { findMany: async () => [] },
    task: {
      findMany: async ({ where }: any) => {
        taskWhere = where;
        return [{
          id: 'open-task',
          title: 'Call customer',
          status: 'pending',
          priority: 'high',
          dueDate: null,
          relatedType: null,
          relatedId: null,
        }];
      },
    },
    activity: { findMany: async () => [] },
    quote: { findMany: async () => [] },
    stage: { findMany: async () => [] },
    user: { findMany: async () => [] },
  };
  const prisma: any = {
    withTenant: async (_tenantId: string, callback: (transaction: any) => unknown) => callback(tx),
  };
  const user: AuthUser = {
    sub: 'user-id',
    tenantId: 'tenant-id',
    role: 'admin',
    email: 'admin@example.test',
    name: 'Admin',
    tokenVersion: 1,
  };

  const result = await new DashboardService(prisma).summary(user);

  assert.equal(taskWhere.tenantId, 'tenant-id');
  assert.equal(taskWhere.status, 'pending');
  assert.deepEqual(result.tasks.map((task) => task.id), ['open-task']);
});
