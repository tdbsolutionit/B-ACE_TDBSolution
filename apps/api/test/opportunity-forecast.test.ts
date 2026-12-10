import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getOpportunityForecast, matchesCloseWindow, matchesDealQuickView } from '../../web/app/(crm)/deals/forecast';
import type { ProjectRow } from '../../web/lib/crm';

const now = new Date('2026-12-09T12:00:00.000Z');
const rows = [
  { id: 'open1', status: 'open', value: 1000, probability: 50, closeDate: '2026-12-20' },
  { id: 'open2', status: 'open', value: 2000, probability: 25, closeDate: '2026-12-01' },
  { id: 'won', status: 'won', value: 5000, probability: 100, closeDate: '2026-12-15' },
].map((row) => row as ProjectRow);

test('opportunity forecast separates total, weighted, near-term, and overdue open deals', () => {
  assert.deepEqual(getOpportunityForecast(rows, now), {
    pipeline: 3000,
    weighted: 1000,
    closingSoon: 1,
    overdue: 1,
  });
});

test('opportunity close filters exclude closed deals and deals without a close date', () => {
  assert.equal(matchesCloseWindow(rows[0], 'closing-soon', now), true);
  assert.equal(matchesCloseWindow(rows[1], 'overdue', now), true);
  assert.equal(matchesCloseWindow(rows[2], 'closing-soon', now), false);
  assert.equal(matchesCloseWindow({ ...rows[0], closeDate: '' }, 'closing-soon', now), false);
});

test('opportunity quick views select high-confidence and undated open deals', () => {
  assert.equal(matchesDealQuickView({ ...rows[0], probability: 75 }, 'high-confidence'), true);
  assert.equal(matchesDealQuickView({ ...rows[0], probability: 69 }, 'high-confidence'), false);
  assert.equal(matchesDealQuickView({ ...rows[0], closeDate: '' }, 'missing-close-date'), true);
  assert.equal(matchesDealQuickView({ ...rows[2], closeDate: '' }, 'missing-close-date'), false);
  assert.equal(matchesDealQuickView({ ...rows[0], probability: 30 }, 'low-confidence'), true);
  assert.equal(matchesDealQuickView({ ...rows[0], updatedAt: '2026-10-01T00:00:00.000Z' }, 'stale', now), true);
  assert.equal(matchesDealQuickView({ ...rows[0], updatedAt: '2026-12-08T00:00:00.000Z' }, 'stale', now), false);
});
