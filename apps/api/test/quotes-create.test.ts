import assert from 'node:assert/strict';
import test from 'node:test';
import { QuotesService } from '../src/quotes/quotes.service';

test('quote numbering is locked per tenant and document kind before reading the last number', async () => {
  const order: string[] = [];
  let createdData: any;
  let lockValues: unknown[] = [];
  const tx: any = {
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      order.push('lock');
      lockValues = values;
      assert.match(strings.join('?'), /pg_advisory_xact_lock/);
      return 1;
    },
    opportunity: {
      findFirstOrThrow: async () => ({ id: 'opportunity-1', customerId: 'customer-1' }),
    },
    quote: {
      findFirst: async (args: any) => {
        order.push('read-last-number');
        assert.deepEqual(args.where, { tenantId: 'tenant-1', kind: 'quote' });
        return { quoteNumber: 'BG-0004' };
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
  }, { opportunityId: 'opportunity-1', title: 'Quote', kind: 'quote' });

  assert.deepEqual(order, ['lock', 'read-last-number', 'create']);
  assert.deepEqual(lockValues, ['tenant-1', 'quote']);
  assert.equal(createdData.quoteNumber, 'BG-0005');
});

test('confirming a quote creates one linked order with the saved lines', async () => {
  const user = { sub: 'user-1', tenantId: 'tenant-1', role: 'admin' as const, email: 'admin@example.test', name: 'Admin' };
  const quote: any = {
    id: 'quote-1', quoteNumber: 'BG-0001', kind: 'quote', status: 'sent',
    title: 'Services', scenario: 'mid', opportunityId: 'opp-1', customerId: 'customer-1',
    paymentTerms: null, discount: 10, convertedOrder: null,
    items: [{ moduleCode: 'L1', moduleName: 'Service', unit: 'Gói', quantity: 1, unitPrice: 100n, vat: 0, discount: 0, total: 100n, sortOrder: 1 }],
  };
  let orders = 0;
  let emitted = 0;
  let copied: any[] = [];
  const tx: any = {
    $executeRaw: async () => 1,
    quote: {
      findFirstOrThrow: async () => quote,
      findFirst: async () => null,
      create: async ({ data }: any) => {
        orders++;
        assert.equal(data.sourceQuoteId, quote.id);
        assert.equal(data.kind, 'po');
        quote.convertedOrder = { id: 'order-1', quoteNumber: data.quoteNumber };
        return quote.convertedOrder;
      },
      update: async ({ data }: any) => { quote.status = data.status; return quote; },
    },
    quoteItem: { createMany: async ({ data }: any) => { copied = data; } },
    activity: { create: async () => ({}) },
  };
  const service = new QuotesService(
    { withTenant: async (_id: string, fn: any) => fn(tx) } as any,
    { emit: () => { emitted++; } } as any,
  );
  const first = await service.setStatus(user, quote.id, { status: 'accepted' });
  const second = await service.setStatus(user, quote.id, { status: 'accepted' });
  assert.equal(first.orderId, 'order-1');
  assert.equal(second.orderId, 'order-1');
  assert.equal(orders, 1);
  assert.equal(emitted, 1);
  assert.equal(copied[0].quoteId, 'order-1');
  assert.equal(copied[0].total, 100n);
});

test('confirmation requires saved quote items', async () => {
  const tx: any = {
    $executeRaw: async () => 1,
    quote: { findFirstOrThrow: async () => ({ kind: 'quote', status: 'draft', items: [], convertedOrder: null }) },
  };
  const service = new QuotesService({ withTenant: async (_id: string, fn: any) => fn(tx) } as any, { emit: () => undefined } as any);
  await assert.rejects(() => service.setStatus(
    { sub: 'u', tenantId: 't', role: 'admin', email: 'a@example.test', name: 'Admin' },
    'q', { status: 'accepted' },
  ), (error: any) => error.getStatus() === 400);
});
