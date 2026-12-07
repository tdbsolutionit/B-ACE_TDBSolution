import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthUser } from '../src/common/auth';
import { DashboardService } from '../src/dashboard/dashboard.service';

test('daily revenue trend uses tenant-scoped won opportunities from the last seven days', async () => {
  const now = new Date();
  const trendEnd = new Date(now);
  trendEnd.setHours(23, 59, 59, 999);
  const trendStart = new Date(trendEnd);
  trendStart.setHours(0, 0, 0, 0);
  trendStart.setDate(trendStart.getDate() - 6);
  const dayZero = new Date(trendStart);
  dayZero.setHours(12, 0, 0, 0);
  const dayOne = new Date(dayZero);
  dayOne.setDate(dayOne.getDate() + 1);

  const trendRows = [
    { value: 120, createdAt: dayZero },
    { value: 30, createdAt: new Date(dayZero.getTime() + 60_000) },
    { value: 900, createdAt: dayOne },
  ];
  let trendWhere: any;
  const tx: any = {
    opportunity: {
      findMany: async ({ where }: any) => {
        if (where.status === 'won' && where.createdAt?.lte) {
          trendWhere = where;
          return trendRows;
        }
        return [];
      },
      count: async () => 0,
    },
    user: { findMany: async () => [] },
    stage: { findMany: async () => [] },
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

  const result = await new DashboardService(prisma).getDetailedReports(user);

  assert.equal(trendWhere.tenantId, 'tenant-id');
  assert.equal(trendWhere.status, 'won');
  assert.equal(result.trendData.length, 7);
  assert.equal(result.trendData[0].revenue, 150);
  assert.equal(result.trendData[1].revenue, 900);
  assert.ok(result.trendData.slice(2).every((day) => day.revenue === 0));
});
