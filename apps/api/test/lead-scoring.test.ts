import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreLead } from '../src/customers/lead-scoring';

const now = new Date('2026-12-09T12:00:00.000Z');

test('lead score explains recent engagement, opportunity, and contact completeness', () => {
  const result = scoreLead({
    now,
    createdAt: new Date('2026-12-07T12:00:00.000Z'),
    email: 'lead@example.test',
    phone: '+84000000000',
    openOpportunityCount: 1,
    lastActivityAt: new Date('2026-12-08T12:00:00.000Z'),
    lastEmailClickAt: new Date('2026-12-08T12:00:00.000Z'),
  });

  assert.equal(result.score, 100);
  assert.equal(result.band, 'high');
  assert.equal(result.reasons.length, 6);
});

test('lead score stays low when there is no recent activity or engagement', () => {
  const result = scoreLead({
    now,
    createdAt: new Date('2026-10-01T12:00:00.000Z'),
    openOpportunityCount: 0,
  });

  assert.equal(result.score, 0);
  assert.equal(result.band, 'low');
  assert.deepEqual(result.reasons, []);
});

test('lead score treats future activity as recent and never exceeds 100', () => {
  const result = scoreLead({
    now,
    createdAt: new Date('2026-12-20T12:00:00.000Z'),
    email: 'lead@example.test',
    phone: '000',
    openOpportunityCount: 4,
    lastActivityAt: new Date('2026-12-10T12:00:00.000Z'),
    lastEmailClickAt: new Date('2026-12-10T12:00:00.000Z'),
  });

  assert.equal(result.score, 100);
  assert.equal(result.band, 'high');
});
