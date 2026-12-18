'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { StatusBadge } from '@/components/shared/badges';
import { BulkActionBar } from '@/components/shared/bulk-action-bar';
import { useBulkSelection } from '@/hooks/use-bulk-selection';
import { compactMoney } from '@/lib/utils';
import Link from 'next/link';
import { Copy, Download, FileText, Link2, RotateCcw, Search } from 'lucide-react';

type QuoteRow = {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  totalAmount: number;
  kind?: 'proposal' | 'quote' | 'po';
  validUntil?: string | null;
  createdAt?: string;
  customer?: { name: string };
  opportunity?: { name: string };
};

export default function QuotesPage() {
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState('all');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'created' | 'amount-asc' | 'amount-desc' | 'validity'>('created');

  function load() {
    setLoading(true);
    api<QuoteRow[]>('/quotes')
      .then((res) => setQuotes(Array.isArray(res) ? res : []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleBulkDelete() {
    try {
      const selectedIds = Array.from(bulk.selected);
      await api('/quotes/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds }),
      });
      setQuotes((prev) => prev.filter((quote) => !bulk.selected.has(quote.id)));
      toast.success(`Đã xóa ${selectedIds.length} báo giá`);
      bulk.clear();
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi xóa báo giá');
    }
  }

  const toLocalDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const today = toLocalDateKey(new Date());
  const soonDate = new Date();
  soonDate.setDate(soonDate.getDate() + 14);
  const soon = toLocalDateKey(soonDate);
  const filteredQuotes = quotes.filter((quote) => {
    const searchMatches = [quote.quoteNumber, quote.title, quote.customer?.name, quote.opportunity?.name]
      .some((value) => value?.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
    if (!searchMatches) return false;
    if (statusFilter !== 'all' && quote.status !== statusFilter) return false;
    if (kindFilter !== 'all' && quote.kind !== kindFilter) return false;
    if (expiryFilter === 'expiring' && !(quote.status === 'sent' && quote.validUntil && quote.validUntil.slice(0, 10) >= today && quote.validUntil.slice(0, 10) <= soon)) return false;
    if (expiryFilter === 'overdue' && !(quote.status === 'sent' && quote.validUntil && quote.validUntil.slice(0, 10) < today)) return false;
    return true;
  }).sort((a, b) => {
    if (sortBy === 'amount-asc') return a.totalAmount - b.totalAmount;
    if (sortBy === 'amount-desc') return b.totalAmount - a.totalAmount;
    if (sortBy === 'validity') return (a.validUntil || '9999-12-31').localeCompare(b.validUntil || '9999-12-31');
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const counts = {
    all: quotes.length,
    draft: quotes.filter((quote) => quote.status === 'draft').length,
    sent: quotes.filter((quote) => quote.status === 'sent').length,
    accepted: quotes.filter((quote) => quote.status === 'accepted').length,
    rejected: quotes.filter((quote) => quote.status === 'rejected').length,
    expired: quotes.filter((quote) => quote.status === 'expired').length,
    expiring: quotes.filter((quote) => quote.status === 'sent' && quote.validUntil && quote.validUntil.slice(0, 10) >= today && quote.validUntil.slice(0, 10) <= soon).length,
  };
  const sentValue = quotes.filter((quote) => quote.status === 'sent').reduce((sum, quote) => sum + quote.totalAmount, 0);
  const acceptedValue = quotes.filter((quote) => quote.status === 'accepted').reduce((sum, quote) => sum + quote.totalAmount, 0);
  const rejectedValue = quotes.filter((quote) => quote.status === 'rejected').reduce((sum, quote) => sum + quote.totalAmount, 0);
  const expiredValue = quotes.filter((quote) => quote.status === 'expired').reduce((sum, quote) => sum + quote.totalAmount, 0);
  const hasActiveFilters = Boolean(q.trim()) || statusFilter !== 'all' || kindFilter !== 'all' || expiryFilter !== 'all';

  function clearFilters() {
    setQ('');
    setStatusFilter('all');
    setKindFilter('all');
    setExpiryFilter('all');
    setSortBy('created');
  }

  function exportFilteredCsv() {
    const fields = ['Số', 'Loại', 'Tiêu đề', 'Khách hàng', 'Cơ hội', 'Tổng tiền', 'Trạng thái', 'Hạn phản hồi'];
    const rows = filteredQuotes.map((quote) => [quote.quoteNumber, quote.kind || 'quote', quote.title, quote.customer?.name || '', quote.opportunity?.name || '', String(quote.totalAmount), quote.status, quote.validUntil || '']);
    const cell = (value: string) => {
      const safe = /^[=+@-]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = `\uFEFF${[fields, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `bao-gia-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${filteredQuotes.length} chứng từ`);
  }

  async function copyQuoteNumber(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Đã sao chép ${value}`);
    } catch {
      toast.error('Trình duyệt không cho phép sao chép mã báo giá');
    }
  }

  async function copyQuoteLink(id: string) {
    try {
      await navigator.clipboard.writeText(new URL(`/quotes/${id}`, window.location.origin).toString());
      toast.success('Đã sao chép liên kết chứng từ');
    } catch {
      toast.error('Trình duyệt không cho phép sao chép liên kết');
    }
  }

  function formatDate(value?: string | null) {
    if (!value) return '—';
    const dateKey = value.slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
  }

  const bulk = useBulkSelection(filteredQuotes);

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold flex items-center gap-2">
            <FileText className="text-primary" size={28} /> Báo giá
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Theo dõi báo giá và đơn hàng được tạo khi xác nhận.</p>
        </div>
      </div>

      <section aria-label="Tổng quan báo giá" className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-7">
        {[
          { key: 'all', title: 'Tất cả chứng từ', value: counts.all },
          { key: 'draft', title: 'Bản nháp', value: counts.draft },
          { key: 'sent', title: 'Đang chờ phản hồi', value: counts.sent },
          { key: 'accepted', title: 'Đã chấp nhận', value: counts.accepted },
          { key: 'rejected', title: 'Bị từ chối', value: counts.rejected },
          { key: 'expired', title: 'Đã hết hạn', value: counts.expired },
          { key: 'expiring', title: 'Hết hạn trong 14 ngày', value: counts.expiring },
        ].map((card) => (
          <button key={card.key} type="button" onClick={() => { setStatusFilter(card.key === 'all' || card.key === 'expiring' ? 'all' : card.key); setExpiryFilter(card.key === 'expiring' ? 'expiring' : 'all'); }} className="rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/40 hover:shadow-sm">
            <span className="text-xs font-medium text-muted-foreground">{card.title}</span><strong className="mt-1 block text-2xl">{card.value}</strong>
          </button>
        ))}
      </section>

      <section aria-label="Giá trị theo trạng thái" className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'Đang chờ phản hồi', value: sentValue },
          { label: 'Đã chấp nhận', value: acceptedValue },
          { label: 'Bị từ chối', value: rejectedValue },
          { label: 'Đã hết hạn', value: expiredValue },
        ].map((item) => <div key={item.label} className="rounded-lg border border-border bg-card px-4 py-3"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 font-semibold">{compactMoney(item.value)}</p></div>)}
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[250px] flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
          <input
            className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            placeholder="Tìm mã, tiêu đề, khách hàng..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select aria-label="Lọc trạng thái báo giá" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setExpiryFilter('all'); }} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">Mọi trạng thái</option><option value="draft">Bản nháp</option><option value="sent">Đã gửi</option><option value="accepted">Đã chấp nhận</option><option value="rejected">Từ chối</option><option value="expired">Hết hạn</option>
        </select>
        <select aria-label="Lọc loại chứng từ" value={kindFilter} onChange={(event) => setKindFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">Mọi loại</option><option value="quote">Báo giá</option><option value="proposal">Đề xuất cũ</option><option value="po">Đơn hàng</option>
        </select>
        <select aria-label="Lọc hạn phản hồi" value={expiryFilter} onChange={(event) => { setExpiryFilter(event.target.value); setStatusFilter('all'); }} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">Mọi hạn phản hồi</option><option value="expiring">Hết hạn trong 14 ngày</option><option value="overdue">Quá hạn, chưa phản hồi</option>
        </select>
        <select aria-label="Sắp xếp báo giá" value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="created">Mới tạo trước</option><option value="amount-desc">Giá trị cao trước</option><option value="amount-asc">Giá trị thấp trước</option><option value="validity">Hạn gần nhất</option>
        </select>
        <button type="button" onClick={exportFilteredCsv} className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent"><Download size={14} />Xuất CSV</button>
        {hasActiveFilters && <button type="button" onClick={clearFilters} className="inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw size={14} />Xóa bộ lọc</button>}
        <span className="ml-auto text-xs text-muted-foreground">{filteredQuotes.length} kết quả</span>
      </div>

      <section className="data-panel overflow-x-auto rounded-xl border border-border bg-card shadow-sm mb-16">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Đang tải danh sách báo giá...</div>
        ) : filteredQuotes.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            <FileText className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
            <p>{quotes.length === 0 ? 'Chưa có chứng từ nào.' : 'Không tìm thấy chứng từ phù hợp.'}</p>
            {hasActiveFilters && <button type="button" onClick={clearFilters} className="mt-3 text-sm font-medium text-primary hover:underline">Xóa bộ lọc để xem lại danh sách</button>}
          </div>
        ) : (
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 w-12 text-center">
                  <input
                    type="checkbox"
                    className="cursor-pointer"
                    checked={bulk.isAllSelected}
                    onChange={bulk.isAllSelected ? bulk.clear : bulk.selectAll}
                  />
                </th>
                <th className="px-4 py-3 font-semibold">Số</th>
                <th className="px-4 py-3 font-semibold">Tiêu đề</th>
                <th className="px-4 py-3 font-semibold">Khách hàng</th>
                <th className="px-4 py-3 font-semibold">Dự án</th>
                <th className="px-4 py-3 font-semibold text-right">Tổng tiền</th>
                <th className="px-4 py-3 font-semibold">Hạn phản hồi</th>
                <th className="px-4 py-3 font-semibold text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredQuotes.map((quote, index) => (
                <tr key={quote.id} className={`group cursor-pointer hover:bg-muted/30 transition-colors ${bulk.selected.has(quote.id) ? 'bg-muted/50' : ''}`}>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      className="cursor-pointer"
                      checked={bulk.selected.has(quote.id)}
                      onClick={(e) => bulk.toggle(quote.id, index, e.shiftKey)}
                      readOnly
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1"><Link href={`/quotes/${quote.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">
                      {quote.quoteNumber}
                    </Link><button type="button" aria-label={`Sao chép mã ${quote.quoteNumber}`} onClick={() => void copyQuoteNumber(quote.quoteNumber)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Copy size={12} /></button><button type="button" aria-label={`Sao chép liên kết ${quote.quoteNumber}`} onClick={() => void copyQuoteLink(quote.id)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Link2 size={12} /></button></div>
                  </td>
                  <td className="px-4 py-3 font-medium">{quote.title}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{quote.customer?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{quote.opportunity?.name || '—'}</td>
                  <td className="px-4 py-3 text-right font-medium">{compactMoney(quote.totalAmount)}</td>
                  <td className={`px-4 py-3 text-xs ${quote.validUntil && quote.validUntil.slice(0, 10) < today && quote.status === 'sent' ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
                    <span>{formatDate(quote.validUntil)}</span>
                    {quote.validUntil && quote.status === 'sent' && quote.validUntil.slice(0, 10) >= today && quote.validUntil.slice(0, 10) <= soon && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">Sắp hết hạn</span>}
                    {quote.validUntil && quote.status === 'sent' && quote.validUntil.slice(0, 10) < today && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-700">Quá hạn</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <StatusBadge status={quote.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <BulkActionBar
        count={bulk.count}
        users={[]} 
        entityName="báo giá"
        onClear={bulk.clear}
        onDelete={handleBulkDelete}
      />
    </>
  );
}
