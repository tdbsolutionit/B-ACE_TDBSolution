'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, FileText, Mail, Plus, RefreshCw, TicketCheck, TrendingUp } from 'lucide-react';
import { api } from '@/lib/auth';
import { usePermission } from '@/hooks/use-permission';

type FollowUp = {
  id: string;
  kind: 'lead' | 'opportunity' | 'quote' | 'ticket' | 'email-click';
  priority: 'high' | 'medium';
  title: string;
  reason: string;
  customerId: string;
  customerName: string;
  href: string;
  taskTitle: string;
  taskDescription: string;
  occurredAt: string | null;
};

const kindMeta = {
  'email-click': { label: 'Khách quan tâm', icon: Mail },
  opportunity: { label: 'Cơ hội', icon: TrendingUp },
  quote: { label: 'Báo giá', icon: FileText },
  ticket: { label: 'Hỗ trợ', icon: TicketCheck },
  lead: { label: 'Lead cần gọi lại', icon: Clock3 },
} as const;

export function FollowUpPriorities() {
  const permission = usePermission();
  const [items, setItems] = useState<FollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await api<FollowUp[]>('/dashboard/follow-ups'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được danh sách chăm sóc');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createFollowUp(item: FollowUp) {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      const due = new Date();
      due.setHours(17, 0, 0, 0);
      await api('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: item.taskTitle,
          description: item.taskDescription,
          relatedType: 'customer',
          relatedId: item.customerId,
          dueDate: due.toISOString(),
          priority: item.priority === 'high' ? 'high' : 'medium',
        }),
      });
      setItems((current) => current.filter((candidate) => candidate.id !== item.id));
      setNotice(`Đã tạo việc theo dõi cho ${item.customerName}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tạo được việc theo dõi');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-amber-200 bg-card shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 md:px-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><AlertTriangle size={18} /></span>
          <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800">BACE gợi ý hành động</p><h2 className="mt-1 font-display text-lg font-bold">Việc cần chăm sóc hôm nay</h2><p className="mt-1 text-xs text-muted-foreground">Ưu tiên theo lead, cơ hội, báo giá, email và yêu cầu hỗ trợ.</p></div>
        </div>
        <div className="flex items-center gap-2"><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"><RefreshCw size={13} /> Làm mới</button><Link href="/tasks" className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline">Mở công việc <ArrowRight size={13} /></Link></div>
      </header>

      {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="border-b border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">{notice}</p>}
      {loading ? <div className="px-6 py-8 text-center text-sm text-muted-foreground">Đang tổng hợp tín hiệu CRM…</div>
        : items.length ? <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">{items.slice(0, 6).map((item) => {
          const MetaIcon = kindMeta[item.kind].icon;
          return <article key={item.id} className="rounded-xl border border-border bg-background p-4 transition hover:border-amber-300 hover:shadow-sm">
            <div className="flex items-start justify-between gap-3"><span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"><MetaIcon size={13} />{kindMeta[item.kind].label}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${item.priority === 'high' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{item.priority === 'high' ? 'Ưu tiên cao' : 'Theo dõi'}</span></div>
            <h3 className="mt-3 line-clamp-2 text-sm font-semibold leading-5">{item.title}</h3><p className="mt-1 line-clamp-2 min-h-9 text-xs leading-5 text-muted-foreground">{item.reason}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"><Link href={item.href} className="text-xs font-semibold text-amber-900 hover:underline">Mở hồ sơ {item.customerName} <ArrowRight size={12} className="inline" /></Link>{permission.has('task:create') && <button type="button" onClick={() => void createFollowUp(item)} disabled={busyId === item.id} className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"><Plus size={12} />{busyId === item.id ? 'Đang tạo…' : 'Tạo công việc'}</button>}</div>
          </article>;
        })}</div> : <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-7"><div className="flex items-center gap-3"><CheckCircle2 size={20} className="text-emerald-600" /><div><p className="text-sm font-semibold">Không có tín hiệu cần xử lý gấp</p><p className="mt-1 text-xs text-muted-foreground">Tín hiệu sẽ xuất hiện khi lead lâu chưa có hoạt động, báo giá sắp hết hạn, ticket ưu tiên cao hoặc khách nhấp link email.</p></div></div><Link href="/customers" className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted">Xem khách hàng</Link></div>}
    </section>
  );
}
