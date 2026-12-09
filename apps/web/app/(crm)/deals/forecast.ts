import type { ProjectRow } from '@/lib/crm';

export type CloseWindow = 'all' | 'closing-soon' | 'overdue';
export type DealQuickView = 'all' | 'high-confidence' | 'low-confidence' | 'missing-close-date' | 'stale';

export function getOpportunityForecast(rows: ProjectRow[], now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const next30 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30))
    .toISOString().slice(0, 10);
  const open = rows.filter((row) => row.status === 'open');

  return {
    pipeline: open.reduce((sum, row) => sum + (Number(row.value) || 0), 0),
    weighted: open.reduce((sum, row) => sum + (Number(row.value) || 0) * Math.min(100, Math.max(0, Number(row.probability) || 0)) / 100, 0),
    closingSoon: open.filter((row) => row.closeDate && row.closeDate.slice(0, 10) >= today && row.closeDate.slice(0, 10) <= next30).length,
    overdue: open.filter((row) => row.closeDate && row.closeDate.slice(0, 10) < today).length,
  };
}

export function matchesCloseWindow(row: ProjectRow, window: CloseWindow, now = new Date()) {
  if (window === 'all') return true;
  if (row.status !== 'open' || !row.closeDate) return false;
  const date = row.closeDate.slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  if (window === 'overdue') return date < today;
  const next30 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30))
    .toISOString().slice(0, 10);
  return date >= today && date <= next30;
}

export function matchesDealQuickView(row: ProjectRow, view: DealQuickView, now = new Date()) {
  if (view === 'all') return true;
  if (row.status !== 'open') return false;
  if (view === 'high-confidence') return row.probability >= 70;
  if (view === 'low-confidence') return row.probability <= 30;
  if (view === 'missing-close-date') return !row.closeDate;
  return !!row.updatedAt && new Date(row.updatedAt).getTime() <= now.getTime() - 30 * 24 * 60 * 60 * 1000;
}
