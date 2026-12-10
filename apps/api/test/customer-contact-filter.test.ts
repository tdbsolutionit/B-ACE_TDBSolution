import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuthUser } from '../src/common/auth';
import { CustomersCrudService } from '../src/customers/services/customers-crud.service';
import { CustomerHelperService } from '../src/customers/services/customer-helper.service';

const user: AuthUser = {
  sub: 'user-a', tenantId: 'tenant-a', role: 'admin',
  email: 'admin@example.test', name: 'Admin',
};

test('customer contact filters stay tenant-scoped and combine both fields for missing channels', async () => {
  const queries: any[] = [];
  const tx: any = {
    customer: {
      findMany: async (args: any) => { queries.push(args); return []; },
      count: async () => 0,
    },
    user: { findMany: async () => [] },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new CustomersCrudService(prisma, {} as any, new CustomerHelperService(), {} as any);

  await service.list(user, undefined, undefined, 'all', 1, 20, 'createdAt', 'desc', 'missing-contact');
  const where = queries[0].where;
  assert.equal(where.tenantId, 'tenant-a');
  assert.deepEqual(where.AND, [{ AND: [
    { AND: [{ OR: [{ email: null }, { email: '' }] }, { OR: [{ contactEmail: null }, { contactEmail: '' }] }] },
    { AND: [{ OR: [{ phone: null }, { phone: '' }] }, { OR: [{ contactPhone: null }, { contactPhone: '' }] }] },
  ] }]);
});
