import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuthUser } from '../src/common/auth';
import { QuotesService } from '../src/quotes/quotes.service';

const user: AuthUser = {
  sub: 'user-a', tenantId: 'tenant-a', role: 'admin',
  email: 'admin@example.test', name: 'Admin',
};

function makeService() {
  let deleted = false;
  let updated = false;
  const tx: any = {
    $executeRaw: async () => 1,
    quote: { findFirstOrThrow: async () => ({ id: 'quote-a', quoteNumber: 'BG-0001', opportunityId: 'opp-a', kind: 'quote', status: 'draft' }) },
    quoteItem: {
      deleteMany: async () => { deleted = true; },
      createMany: async () => undefined,
    },
    activity: { create: async () => undefined },
  };
  tx.quote.update = async ({ data }: any) => {
    updated = true;
    return { id: 'quote-a', discount: data.discount, paymentTerms: [], productInfo: '', items: [] };
  };
  const service = new QuotesService({ withTenant: async (_tenantId: string, callback: any) => callback(tx) } as any, { emit: () => undefined } as any);
  return { service, wasDeleted: () => deleted, wasUpdated: () => updated };
}

test('quote items reject a line discount above its amount before replacing saved lines', async () => {
  const { service, wasDeleted } = makeService();
  await assert.rejects(
    () => service.saveItems(user, 'quote-a', { items: [{ moduleName: 'Dịch vụ', quantity: 1, unitPrice: 100, discount: 101 }] }),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(wasDeleted(), false);
});

test('quote total discount cannot exceed the computed line total', async () => {
  const { service, wasDeleted } = makeService();
  await assert.rejects(
    () => service.saveItems(user, 'quote-a', { items: [{ moduleName: 'Dịch vụ', quantity: 2, unitPrice: 100 }], discount: 201 }),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(wasDeleted(), false);
});

test('quote item VAT and quantities are validated instead of silently clamped', async () => {
  const { service, wasDeleted } = makeService();
  await assert.rejects(
    () => service.saveItems(user, 'quote-a', { items: [{ moduleName: 'Dịch vụ', quantity: -1, unitPrice: 100, vat: 120 }] }),
    (error: any) => error.getStatus() === 400,
  );
  assert.equal(wasDeleted(), false);
});

test('quote list and detail totals include the saved quote-level discount', async () => {
  const quote = {
    id: 'quote-a', discount: 25, items: [{ total: 100 }, { total: 50 }],
  };
  const tx: any = {
    quote: {
      findMany: async () => [quote],
      findFirst: async () => quote,
    },
  };
  const service = new QuotesService({ withTenant: async (_tenantId: string, callback: any) => callback(tx) } as any, { emit: () => undefined } as any);

  const listed = await service.list(user);
  const detailed = await service.get(user, 'quote-a');
  assert.equal(listed[0].totalAmount, 125);
  assert.equal(detailed?.totalAmount, 125);
});
