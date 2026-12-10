'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/auth';
import {
  type ProjectRow,
  type StageRow,
} from '@/lib/crm';
import { compactMoney } from '@/lib/utils';
import { KanbanBoard } from './_components/kanban-board';
import { toast } from '@/components/ui/toast';
import { Search, Plus } from 'lucide-react';
import { CustomerSelect } from '@/components/shared/customer-select';
import { LostStageModal } from '@/app/(crm)/projects/_components/lost-stage-modal';
import { getOpportunityForecast, matchesCloseWindow, matchesDealQuickView, type CloseWindow, type DealQuickView } from './forecast';

type ApiList<T> = T[] | {
  data?: T[] | { items?: T[] };
  items?: T[];
};

function toArray<T>(response: ApiList<T> | null | undefined): T[] {
  if (Array.isArray(response)) {
    return response;
  }

  if (response && typeof response === 'object') {
    if (Array.isArray(response.data)) {
      return response.data;
    }

    if (
      response.data &&
      typeof response.data === 'object' &&
      Array.isArray(response.data.items)
    ) {
      return response.data.items;
    }

    if (Array.isArray(response.items)) {
      return response.items;
    }
  }

  return [];
}

export default function OpportunitiesPage() {
  const router = useRouter();

  const [rows, setRows] = useState<ProjectRow[]>([]);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [selectedStageId, setSelectedStageId] = useState('');
  const [q, setQ] = useState('');
  const [closeWindow, setCloseWindow] = useState<CloseWindow>('all');
  const [quickView, setQuickView] = useState<DealQuickView>('all');

  const [lostDeal, setLostDeal] = useState<{ id: string; stageId: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const [opportunitiesResponse, stagesResponse] =
          await Promise.all([
            api<ApiList<ProjectRow>>('/opportunities'),
            api<ApiList<StageRow>>('/opportunities/stages'),
          ]);

        if (cancelled) return;

        setRows(toArray(opportunitiesResponse));
        setStages(toArray(stagesResponse));
      } catch (err: unknown) {
        if (cancelled) return;

        const message =
          err instanceof Error ? err.message : 'Không thể tải dữ liệu CRM';

        setError(message);
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleMove(dealId: string, stageId: string) {
    const targetStage = stages.find((s) => s.id === stageId);

    if (targetStage?.isLost) {
      setLostDeal({ id: dealId, stageId });
      return;
    }

    try {
      const updated = await api<ProjectRow>(`/opportunities/${dealId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stageId }),
      });
      setRows((prev) => prev.map((r) => (r.id === dealId ? { ...r, ...updated } : r)));
      toast.success(`Đã chuyển giai đoạn "${updated.name}" → ${updated.stage}`);
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi chuyển giai đoạn');
    }
  }

  async function handleConfirmLost(reason: string) {
    if (!lostDeal) return;

    try {
      const updated = await api<ProjectRow>(`/opportunities/${lostDeal.id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ 
          stageId: lostDeal.stageId,
          lostReason: reason 
        }),
      });
      setRows((prev) => prev.map((r) => (r.id === lostDeal.id ? { ...r, ...updated } : r)));
      toast.success(`Đã chuyển giai đoạn "${updated.name}" → ${updated.stage}`);
      setLostDeal(null);
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi chuyển giai đoạn');
    }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const created = await api<ProjectRow>('/opportunities', {
      method: 'POST',
      body: JSON.stringify({
        name: String(data.get('name') || ''),
        customerId: String(data.get('customerId') || ''),
        stageId: String(data.get('stageId') || ''),
        value: Number(data.get('value') || 0),
        probability: Number(data.get('probability') || 0),
        expectedCloseDate: String(data.get('closeDate') || ''),
      }),
    });
    router.push(`/projects/${created.id}`);
  }

  const forecast = getOpportunityForecast(rows);

  const filteredRows = rows.filter(r =>
    (r.name.toLowerCase().includes(q.toLowerCase()) ||
    (r.customer && r.customer.toLowerCase().includes(q.toLowerCase()))) &&
    matchesCloseWindow(r, closeWindow) && matchesDealQuickView(r, quickView)
  );

  return (
    <>
      <div className="mb-6 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold">Cơ hội bán hàng</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi tiến độ các thương vụ và dự báo doanh thu.
          </p>
          
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-[260px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
            <input
              className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
              placeholder="Tìm tên cơ hội, khách hàng..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedStageId(stages.find((stage) => !stage.isWon && !stage.isLost)?.id || '');
              setOpen(true);
            }}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus size={16} /> Tạo cơ hội
          </button>
        </div>
      </div>

      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}

      <section aria-label="Tổng quan pipeline" className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Pipeline đang mở</p>
          <p className="mt-1 text-xl font-bold">{compactMoney(forecast.pipeline)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Tổng giá trị cơ hội mở</p>
        </article>
        <article className="rounded-xl border border-primary/25 bg-primary/5 p-4">
          <p className="text-xs font-medium text-muted-foreground">Doanh thu dự kiến có trọng số</p>
          <p className="mt-1 text-xl font-bold text-primary">{compactMoney(forecast.weighted)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Giá trị × xác suất chốt của từng cơ hội</p>
        </article>
        <article className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Dự kiến chốt trong 30 ngày</p>
          <p className="mt-1 text-xl font-bold">{forecast.closingSoon}</p>
          <p className="mt-1 text-xs text-muted-foreground">Cơ hội đang mở có ngày chốt gần</p>
        </article>
        <article className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
          <p className="text-xs font-medium text-rose-700">Quá ngày dự kiến chốt</p>
          <p className="mt-1 text-xl font-bold text-rose-800">{forecast.overdue}</p>
          <p className="mt-1 text-xs text-rose-700">Cần cập nhật ngày chốt hoặc bước tiếp theo</p>
        </article>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Lọc ngày chốt:</span>
        {([
          ['all', 'Tất cả'],
          ['closing-soon', 'Trong 30 ngày'],
          ['overdue', 'Quá hạn'],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setCloseWindow(key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${closeWindow === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
            {label}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">{filteredRows.length} cơ hội hiển thị</span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Ưu tiên:</span>
        {([
          ['all', 'Mọi cơ hội'],
          ['high-confidence', 'Xác suất từ 70%'],
          ['low-confidence', 'Xác suất đến 30%'],
          ['missing-close-date', 'Chưa có ngày chốt'],
          ['stale', 'Chưa cập nhật 30 ngày'],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setQuickView(key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${quickView === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}>
            {label}
          </button>
        ))}
      </div>

      <KanbanBoard
        rows={filteredRows}
        stages={stages}
        onMove={handleMove}
        onCreate={(stageId) => {
          setSelectedStageId(stageId);
          setOpen(true);
        }}
      />

      <LostStageModal
        open={!!lostDeal}
        onClose={() => setLostDeal(null)}
        onSubmit={handleConfirmLost}
      />

      {open && (
        <>
          <div className="modal-backdrop" onClick={() => setOpen(false)} />
          <form className="modal-card" onSubmit={(event) => create(event).catch((err: Error) => setError(err.message))}>
            <h2 className="text-base font-semibold">Thêm Cơ hội Mới</h2>
            <div className="mt-4 grid gap-4">
              <div className="grid gap-1.5">
                <label className="text-sm font-medium">Tên cơ hội <span className="text-destructive">*</span></label>
                <input name="name" required className="h-10 rounded-md border border-input px-3 text-sm" placeholder="VD: Cung cấp phần mềm ERP" />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium">Khách hàng <span className="text-destructive">*</span></label>
                <CustomerSelect name="customerId" required />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium">Giai đoạn</label>
                <select name="stageId" className="crm-select" defaultValue={selectedStageId || stages[0]?.id || ""}>
                  {stages.length === 0 && <option value="">Đang tải hoặc chưa có giai đoạn...</option>}
                  {stages.filter((stage) => !stage.isWon && !stage.isLost).map((stage) => (
                    <option key={stage.id} value={stage.id}>{stage.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium">Giá trị dự kiến (VNĐ)</label>
                  <input name="value" type="number" min="0" step="any" className="h-10 rounded-md border border-input px-3 text-sm" placeholder="0" defaultValue="0" />
                </div>
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium">Xác suất (%)</label>
                  <input name="probability" type="number" min="0" max="100" className="h-10 rounded-md border border-input px-3 text-sm" defaultValue="10" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium">Ngày dự kiến chốt</label>
                <input name="closeDate" type="date" className="h-10 rounded-md border border-input px-3 text-sm" />
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-md border px-4 text-sm">Hủy</button>
                <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground">Tạo cơ hội</button>
              </div>
            </div>
          </form>
        </>
      )}
    </>
  );
}
