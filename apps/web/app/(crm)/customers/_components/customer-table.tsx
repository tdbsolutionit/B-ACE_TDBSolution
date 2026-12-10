'use client';

import { type CustomerRow } from '@/lib/crm';
import { initials } from '@/lib/utils';
import { Loading } from '@/components/shared/loading';
import { StatusBadge } from '@/components/shared/badges';
import { type SortOrder } from '@/hooks/use-sort';
import { SortableHeader } from '@/components/shared/sortable-header';
import { Copy, Mail, Phone } from 'lucide-react';

interface CustomerTableProps {
  rows: CustomerRow[];
  loading?: boolean;
  density: 'compact' | 'comfortable';
  selected: Set<string>;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  isAllSelected: boolean;
  isPartial: boolean;
  activeId?: string;
  sortBy?: string;
  sortOrder?: SortOrder;
  onSort?: (field: string) => void;
}

export function CustomerTable({
  rows, 
  loading, 
  density, 
  selected, 
  onToggle, 
  onSelectAll, 
  onClearSelection,
  isAllSelected, 
  isPartial, 
  activeId, 
  sortBy,       // <-- THÊM VÀO ĐÂY
  sortOrder,    // <-- THÊM VÀO ĐÂY
  onSort,
}: CustomerTableProps) {
  if (loading) return <Loading text="Đang tải danh sách..." />;

  const rowPadding = density === 'compact' ? 'py-2' : 'py-3.5';

  const sortProps = {
    currentSortBy: sortBy || '',
    currentSortOrder: sortOrder || 'asc',
    onSort: onSort || (() => { })
  };

  async function copyContact(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard can be unavailable in an insecure browser context.
    }
  }

  return (
    <table className="w-full text-left whitespace-nowrap">
      <thead className="sticky top-0 z-10 border-b border-border bg-card text-[11px] uppercase tracking-wider text-muted-foreground shadow-sm">
        <tr>
          <th className="w-10 px-4 py-3 text-center">
            <input
              type="checkbox"
              className="cursor-pointer"
              checked={isAllSelected}
              ref={(input) => { if (input) input.indeterminate = isPartial; }}
              onChange={(e) => { if (e.target.checked) onSelectAll(); else onClearSelection(); }}
            />
          </th>
          <SortableHeader label="MÃ KH" field="code" {...sortProps} />
          <SortableHeader label="Khách hàng" field="name" {...sortProps} />
          <th className="px-4 py-3 font-semibold">Liên hệ</th>
          <th className="px-4 py-3 font-semibold">Nguồn</th>
          <SortableHeader label="Trạng Thái" field="status" {...sortProps} />
          <SortableHeader label="Cơ hội" field="oppCount" {...sortProps} className="text-center" />
          <th className="px-4 py-3 font-semibold">Ưu tiên lead</th>
          <SortableHeader label="Người phụ trách" field="assigneeName" {...sortProps} />
          <SortableHeader label="Ngày tạo" field="createdAt" {...sortProps} />
        </tr>
      </thead>
      <tbody className="divide-y divide-border text-[13px]">
        {rows.map((row) => {
          const isSelected = selected.has(row.id);
          const isActive = activeId === row.id;

          return (
            <tr
              key={row.id}
              onClick={() => window.location.assign(`/customers/${row.id}`)}
              className={`group cursor-pointer transition-colors hover:bg-muted/40 ${isActive ? 'bg-muted/60' : isSelected ? 'bg-primary/5' : ''}`}
            >
              <td className={`px-4 ${rowPadding} text-center`} onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" className="cursor-pointer" checked={isSelected} onChange={() => onToggle(row.id)} />
              </td>
              <td className={`px-2 ${rowPadding}`}>
                <span className="font-mono text-xs font-semibold text-primary" title={row.code || ''}>
                  {row.code || row.shortCode || '—'}
                </span>
              </td>
              <td className={`px-4 ${rowPadding}`}>
                <div className="flex items-center gap-3">
                  <span className="avatar-initials inline-flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                    {initials(row.name)}
                  </span>
                  <div className="min-w-0">
                    <a
                      href={`/customers/${row.id}`}
                      onClick={(event) => event.stopPropagation()}
                      className="block truncate text-[15px] font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {row.name}
                    </a>
                    {row.company && row.company !== row.name && <p className="truncate text-[13px] text-muted-foreground mt-0.5">{row.company}</p>}
                  </div>
                </div>
              </td>
              <td className={`px-4 ${rowPadding}`}>
                <div className="flex flex-col gap-0.5 text-[13px] text-muted-foreground">
                  {row.phone && <div className="flex items-center gap-1.5"><a href={`tel:${row.phone}`} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 hover:text-primary hover:underline"><Phone size={12} />{row.phone}</a><button type="button" aria-label={`Sao chép số điện thoại ${row.name}`} title="Sao chép số điện thoại" onClick={(event) => { event.stopPropagation(); void copyContact(row.phone!); }} className="rounded p-1 hover:bg-muted hover:text-foreground"><Copy size={12} /></button></div>}
                  {row.email && <div className="flex max-w-[230px] items-center gap-1.5"><a href={`mailto:${row.email}`} onClick={(event) => event.stopPropagation()} className="inline-flex min-w-0 items-center gap-1 hover:text-primary hover:underline"><Mail size={12} className="shrink-0" /><span className="truncate" title={row.email}>{row.email}</span></a><button type="button" aria-label={`Sao chép email ${row.name}`} title="Sao chép email" onClick={(event) => { event.stopPropagation(); void copyContact(row.email!); }} className="rounded p-1 hover:bg-muted hover:text-foreground"><Copy size={12} /></button></div>}
                  {!row.phone && !row.email && <span>—</span>}
                </div>
              </td>
              <td className={`px-4 ${rowPadding}`}>
                {row.sourceName ? <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-[12px] font-medium text-slate-700">{row.sourceName}</span> : <span className="text-muted-foreground">—</span>}
              </td>
              <td className={`px-4 ${rowPadding}`}>
                <StatusBadge status={row.status} />
              </td>
              <td className={`px-4 ${rowPadding} text-center`}>
                {row.oppCount > 0 ? <span className="inline-flex items-center justify-center rounded-md bg-amber-100 px-2 py-1 text-[13px] font-bold text-amber-800">{row.oppCount}</span> : <span className="text-muted-foreground">—</span>}
              </td>
              <td className={`px-4 ${rowPadding}`}>
                {row.status === 'lead' && row.leadPriorityScore !== undefined ? (
                  <span
                    title={row.leadPriorityReasons?.join(' · ') || 'Chưa có tín hiệu ưu tiên'}
                    className={`inline-flex min-w-20 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      row.leadPriorityBand === 'high' ? 'bg-rose-100 text-rose-800' :
                      row.leadPriorityBand === 'medium' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {row.leadPriorityScore} điểm
                  </span>
                ) : <span className="text-muted-foreground">—</span>}
              </td>
              <td className={`px-4 ${rowPadding} text-[13px] font-medium`}>
                {row.assigneeName || <span className="text-muted-foreground">—</span>}
              </td>
              <td className={`px-4 ${rowPadding} text-[13px] text-muted-foreground`}>
                {row.createdAt.slice(0, 10)}
              </td>
            </tr>
          );
        })}
        {rows.length === 0 && (
          <tr>
            <td colSpan={10} className="py-12 text-center text-sm text-muted-foreground">Không có khách hàng nào khớp bộ lọc</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
