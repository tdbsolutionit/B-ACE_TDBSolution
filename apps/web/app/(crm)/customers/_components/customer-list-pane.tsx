'use client';

import { Pagination } from '@/components/ui/pagination';
import { Loading } from '@/components/shared/loading';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, Suspense } from 'react';
import { api } from '@/lib/auth';
import { type CustomerRow, type PaginatedResponse } from '@/lib/crm';
import { useRealtime } from '@/lib/realtime';
import { CustomerTable } from './customer-table';
import { BulkActionBar } from '@/components/shared/bulk-action-bar';
import { useBulkSelection } from '@/hooks/use-bulk-selection';
import { toast } from '@/components/ui/toast';
import { usePermission } from '@/hooks/use-permission';
import { AddCustomerModal } from './add-customer-modal';
import { CustomerToolbar } from './customer-toolbar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useSort } from '@/hooks/use-sort';
import { useCustomerImport } from '../_hooks/use-customer-import';
import { useCustomerExport } from '../_hooks/use-customer-export';

function ListPane() {
  const perm = usePermission();
  const params = useSearchParams();
  const pathname = usePathname();
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState(params.get('q') || '');
  const [contactFilter, setContactFilter] = useState('all');
  const [density, setDensity] = useState<'compact' | 'comfortable'>('comfortable');
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState<Array<{ id: string; name: string; role?: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<any>({ total: 0, page: 1, limit: 20, totalPages: 1, stats: { lead: 0, active: 0, hasOpp: 0 } });
  
  const limit = 20;
  const { sortBy, sortOrder, handleSort } = useSort('createdAt', 'desc');
  const { on } = useRealtime();
  const { isImporting, handleImport } = useCustomerImport(() => loadData());
  const { isExporting, exportAllCustomers, exportSelectedCustomers } = useCustomerExport();

  function loadData() {
    setLoading(true);
    api<PaginatedResponse<CustomerRow>>(`/customers?page=${page}&limit=${limit}&q=${q}&tab=${tab}&sortBy=${sortBy}&sortOrder=${sortOrder}&contactFilter=${contactFilter}`)
      .then((res) => {
        setRows(res.data || []); 
        setMeta(res.meta || { total: 0, totalPages: 1, stats: { lead: 0, active: 0, hasOpp: 0 } });
      })
      .catch((err: Error) => console.error(err))
      .finally(() => setLoading(false));
  }

  useEffect(() => { setPage(1); }, [tab, q, contactFilter]);
  useEffect(() => { loadData(); }, [page, q, limit, tab, sortBy, sortOrder, contactFilter]);

  useEffect(() => {
    api<Array<{ id: string; name: string; role?: string }>>('/users')
      .then((res) => setUsers(Array.isArray(res) ? res : []))
      .catch(console.error);
  }, []);

  useEffect(() => {
    const handleLocalChange = (e: Event) => {
      const updated = (e as CustomEvent).detail;
      if (updated?.id) {
        setRows((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
      }
    };
    window.addEventListener('customer:changed', handleLocalChange);

    const unsubCreated = on('customer:created', (e) => {
      if (e.payload?.id) {
        api<CustomerRow>(`/customers/${e.payload.id}`)
          .then((c) => { if (c) setRows((prev) => (prev.some((r) => r.id === c.id) ? prev : [c, ...prev])); })
          .catch(() => { });
      }
    });

    const unsubUpdated = on('customer:updated', (e) => {
      if (e.payload?.id) {
        setRows((prev) => prev.map((r) => (r.id === e.payload.id ? { ...r, ...e.payload } : r)));
      }
    });

    return () => {
      window.removeEventListener('customer:changed', handleLocalChange);
      unsubCreated();
      unsubUpdated();
    };
  }, [on]);

  const bulk = useBulkSelection(rows);

  async function handleBulkAssign(targetUserId: string) {
    try {
      const selectedIds = Array.from(bulk.selected);
      const res = await api<{ count: number; assigneeName: string }>('/customers/bulk-assign', {
        method: 'POST', body: JSON.stringify({ ids: selectedIds, assignedTo: targetUserId }),
      });
      setRows((prev) => prev.map((r) => (bulk.selected.has(r.id) ? { ...r, assigneeName: res.assigneeName } : r)));
      toast.success(`Đã gán ${res.count} khách cho ${res.assigneeName}`);
      bulk.clear();
    } catch (err: any) { toast.error(err.message || 'Lỗi khi gán khách hàng'); }
  }

  async function handleBulkStatus(newStatus: 'lead' | 'active' | 'inactive') {
    try {
      const selectedIds = Array.from(bulk.selected);
      const res = await api<{ count: number }>('/customers/bulk-status', {
        method: 'POST', body: JSON.stringify({ ids: selectedIds, status: newStatus }),
      });
      setRows((prev) => prev.map((r) => (bulk.selected.has(r.id) ? { ...r, status: newStatus } : r)));
      toast.success(`Đã cập nhật trạng thái cho ${res.count} khách`);
      bulk.clear();
    } catch (err: any) { toast.error(err.message || 'Lỗi khi cập nhật trạng thái'); }
  }

  async function handleBulkDelete() {
    try {
      const selectedIds = Array.from(bulk.selected);
      await api<{ count: number }>('/customers/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds }),
      });
      setRows((prev) => prev.filter((r) => !bulk.selected.has(r.id)));
      toast.success(`Đã xóa ${selectedIds.length} khách hàng`);
      bulk.clear();
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi xóa khách hàng');
      throw err;
    }
  }

  const tabsData = [
    ['all', 'Tất cả', meta.total],
    ['lead', 'Lead', meta.stats?.lead || 0],
    ['has_opp', 'Có cơ hội', meta.stats?.hasOpp || 0],
    ['customer', 'Khách hàng', meta.stats?.active || 0],
  ] as const;

  const activeId = pathname.startsWith('/customers/') ? pathname.split('/')[2] : undefined;

  return (
    <div className="flex h-full flex-col">
      <CustomerToolbar
        totalFiltered={rows.length}
        totalMeta={meta.total}
        tab={tab}
        setTab={setTab}
        q={q}
        setQ={setQ}
        contactFilter={contactFilter}
        setContactFilter={setContactFilter}
        density={density}
        setDensity={setDensity}
        permHasCreate={perm.has('customer:create')}
        onExport={() => exportAllCustomers(q, tab, sortBy, sortOrder, contactFilter)}
        isExporting={isExporting}
        onImportClick={() => fileInputRef.current?.click()}
        onAddClick={() => setOpen(true)}
        fileInputRef={fileInputRef}
        onFileChange={handleImport}
        tabsData={tabsData}
      />
      
      <div className="customer-list-scroll min-h-0 flex-1 overflow-auto">
        <CustomerTable
          rows={rows}
          loading={loading}
          density={density}
          selected={bulk.selected}
          onToggle={bulk.toggle}
          onSelectAll={bulk.selectAll}
          onClearSelection={bulk.clear}
          isAllSelected={bulk.isAllSelected}
          isPartial={bulk.isPartial}
          activeId={activeId}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
        />
      </div>

      <div className="border-t border-border bg-card px-4">
        <Pagination currentPage={page} totalPages={meta.totalPages} onPageChange={(newPage) => setPage(newPage)} />
      </div>

      <BulkActionBar
        count={bulk.count}
        users={users}
        onClear={bulk.clear}
        onAssign={handleBulkAssign}
        onChangeStatus={handleBulkStatus}
        onExport={() => exportSelectedCustomers(rows, bulk.selected)}
        onDelete={() => setConfirmDeleteOpen(true)}
      />

      <AddCustomerModal 
        open={open} 
        onClose={() => setOpen(false)} 
        onSuccess={(created) => setRows((current) => [created, ...current])}
      />
      
      <ConfirmDialog
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleBulkDelete}
        title="Xóa khách hàng"
        description={`Bạn có chắc chắn muốn xóa ${bulk.count} khách hàng đã chọn? Hành động này không thể hoàn tác.`}
        confirmLabel="Đồng Ý"
      />
    </div>
  );
}

export function CustomerListPane() {
  return (
    <Suspense fallback={<Loading text="Đang tải danh sách" />}>
      <ListPane />
    </Suspense>
  );
}
