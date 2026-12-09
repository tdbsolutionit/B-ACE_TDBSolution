import assert from 'node:assert/strict';
import test from 'node:test';
import { QuotesService } from '../src/quotes/quotes.service';

test('quote numbering is locked per tenant and document kind before reading the last number', async () => {
  const order: string[] = [];
  let createdData: any;
  let lockValues: unknown[] = [];
  const tx: any = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      order.push('lock');
      lockValues = values;
      assert.match(strings.join('?'), /pg_advisory_xact_lock/);
      return [{ pg_advisory_xact_lock: null }];
    },
    opportunity: {
      findFirstOrThrow: async () => ({ id: 'opportunity-1', customerId: 'customer-1' }),
    },
    quote: {
      findFirst: async (args: any) => {
        order.push('read-last-number');
        assert.deepEqual(args.where, { tenantId: 'tenant-1', kind: 'proposal' });
        return { quoteNumber: 'DX-0004' };
      },
      create: async ({ data }: any) => {
        order.push('create');
        createdData = data;
        return { ...data, id: 'quote-1', status: 'draft' };
      },
    },
    activity: { create: async () => ({}) },
  };
  const prisma: any = { withTenant: async (_tenantId: string, callback: any) => callback(tx) };
  const service = new QuotesService(prisma, { emit: () => undefined } as any);

  await service.create({
    sub: 'user-1', tenantId: 'tenant-1', role: 'admin', email: 'admin@example.test', name: 'Admin',
  }, { opportunityId: 'opportunity-1', title: 'Proposal', kind: 'proposal' });

  assert.deepEqual(order, ['lock', 'read-last-number', 'create']);
  assert.deepEqual(lockValues, ['tenant-1', 'proposal']);
  assert.equal(createdData.quoteNumber, 'DX-0005');
});
