'use client';

import { useEffect, useState } from 'react';
import { api, useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { Save, Shield, Plus, X, Trash2, Search, Check, Minus } from 'lucide-react';

type Permission = { id: string; code: string; module: string; description: string };
type Role = { id: string; name: string; description: string; isSystem: boolean; permissionCodes: string[] };

// Module/code theo catalog quyền do API seed cung cấp.
const MODULE_NAMES: Record<string, string> = {
  CUSTOMER: 'Khách hàng',
  DEAL: 'Cơ hội',
  QUOTE: 'Báo giá',
  TASK: 'Công việc',
  TICKET: 'Hỗ trợ',
  ACTIVITY: 'Hoạt động',
  FILE: 'Tệp đính kèm',
  USER: 'Người dùng',
  TEAM: 'Phòng ban & nhân viên',
  STAGE: 'Pipeline & giai đoạn',
  SETTING: 'Cài đặt',
  ROLE: 'Vai trò & quyền hạn',
  INTEGRATION: 'Tích hợp',
  DASHBOARD: 'Tổng quan',
  REPORT: 'Báo cáo',
  SEARCH: 'Tìm kiếm',
  CHAT: 'Trò chuyện',
};

const ACTIONS = [
  { key: 'read', label: 'Xem' },
  { key: 'create', label: 'Thêm' },
  { key: 'update', label: 'Sửa' },
  { key: 'delete', label: 'Xóa' },
];

export function RolesManagement() {
  const { session } = useAuth();
  const isAdmin = session?.user.role === 'admin';
  const canEditRoles = isAdmin && Boolean(session.user.permissions?.includes('role:update'));
  const canCreateRoles = isAdmin && Boolean(session.user.permissions?.includes('role:create'));
  const canDeleteRoles = isAdmin && Boolean(session.user.permissions?.includes('role:delete'));
  const [roles, setRoles] = useState<Role[]>([]);
  const [allPermissions, setAllPermissions] = useState<Permission[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [checkedCodes, setCheckedCodes] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [moduleQuery, setModuleQuery] = useState('');

  // State cho Modal thêm vai trò
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  useEffect(() => {
    Promise.all([
      api<Role[]>('/roles'),
      api<Permission[]>('/roles/permissions'),
    ]).then(([rolesData, permsData]) => {
      setRoles(rolesData);
      setAllPermissions(permsData);
      if (rolesData.length > 0) handleSelectRole(rolesData[0]);
    }).catch(console.error);
  }, []);

  const handleSelectRole = (role: Role) => {
    setSelectedRole(role);
    setCheckedCodes(new Set(role.permissionCodes));
  };

  const handleToggle = (code: string) => {
    const newSet = new Set(checkedCodes);
    if (newSet.has(code)) newSet.delete(code);
    else newSet.add(code);
    setCheckedCodes(newSet);
  };

  const handleToggleModuleAll = (module: string) => {
    const modulePerms = allPermissions.filter(p => p.module === module);
    const isAllChecked = modulePerms.every(p => checkedCodes.has(p.code));

    const newSet = new Set(checkedCodes);
    if (isAllChecked) {
      modulePerms.forEach(p => newSet.delete(p.code));
    } else {
      modulePerms.forEach(p => newSet.add(p.code));
    }
    setCheckedCodes(newSet);
  };

  const handleSave = async () => {
    if (!canEditRoles || !selectedRole || allPermissions.length === 0) return;
    setSaving(true);
    try {
      await api(`/roles/${selectedRole.id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: Array.from(checkedCodes) }),
      });
      toast.success('Đã lưu quyền thành công');
      setRoles(prev => prev.map(r => r.id === selectedRole.id ? { ...r, permissionCodes: Array.from(checkedCodes) } : r));
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi lưu quyền');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async () => {
    if (!canCreateRoles) return;
    if (!newRoleName.trim()) return toast.error('Vui lòng nhập tên vai trò');
    try {
      const newRole = await api<Role>('/roles', {
        method: 'POST',
        body: JSON.stringify({ name: newRoleName, description: newRoleDesc, permissionCodes: [] }),
      });
      setRoles([...roles, newRole]);
      setIsModalOpen(false);
      setNewRoleName('');
      setNewRoleDesc('');
      toast.success('Đã tạo vai trò mới');
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi tạo vai trò');
    }
  };

  const handleDeleteRole = async () => {
    if (!canDeleteRoles || !selectedRole || selectedRole.isSystem) return;
    if (!confirm(`Bạn có chắc chắn muốn xóa vai trò "${selectedRole.name}"?`)) return;

    try {
      await api(`/roles/${selectedRole.id}`, { method: 'DELETE' });
      setRoles(roles.filter(r => r.id !== selectedRole.id));
      setSelectedRole(roles.find(r => r.id !== selectedRole.id) || null);
      toast.success('Đã xóa vai trò');
    } catch (err: any) {
      toast.error(err.message || 'Không thể xóa vai trò này');
    }
  };

  // Nhóm quyền theo module để hiển thị
  const groupedPermissions = allPermissions.reduce((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {} as Record<string, Permission[]>);
  const visibleModules = Object.entries(groupedPermissions).filter(([module]) =>
    (MODULE_NAMES[module] || module).toLocaleLowerCase('vi').includes(moduleQuery.trim().toLocaleLowerCase('vi')),
  );

  return (
    <div className="flex min-h-[600px] flex-col gap-4 md:h-[600px] md:flex-row md:gap-6">
      {/* CỘT TRÁI: DANH SÁCH VAI TRÒ */}
      <div className="flex w-full flex-col gap-3 md:w-1/3 md:gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Danh sách vai trò</h2>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            disabled={!canCreateRoles}
            title={!canCreateRoles ? 'Chỉ admin có quyền tạo vai trò' : undefined}
            className="text-sm text-[#A16207] font-medium hover:underline flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
          >
            <Plus size={14} /> Thêm vai trò
          </button>
        </div>

        <div className="max-h-56 space-y-2 overflow-y-auto pr-2 md:max-h-none md:flex-1">
          {roles.map(role => (
            <button
              key={role.id}
              onClick={() => handleSelectRole(role)}
              className={`w-full text-left p-4 rounded-xl border transition-all ${
                selectedRole?.id === role.id
                  ? 'border-[#A16207]/50 bg-[#A16207]/5 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-slate-800">{role.name}</span>
                {role.isSystem && (
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded">HỆ THỐNG</span>
                )}
              </div>
              <p className="text-xs text-slate-500">{role.description || 'Không có mô tả'}</p>
            </button>
          ))}
        </div>
      </div>

      {/* CỘT PHẢI: MA TRẬN PHÂN QUYỀN */}
      <div className="flex min-h-[460px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-4 md:px-6">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800 md:text-lg">
              <Shield className="text-[#A16207]" size={18} /> {selectedRole?.name || 'Chọn vai trò'}
            </h2>
            {selectedRole && !selectedRole.isSystem && canDeleteRoles && (
              <button type="button" onClick={handleDeleteRole} className="text-red-500 hover:text-red-700 text-sm flex items-center gap-1">
                <Trash2 size={14} /> Xóa
              </button>
            )}
            </div>
            {!canEditRoles && (
              <p className="text-xs text-slate-500">
                {isAdmin ? 'Tài khoản admin chưa được cấp quyền sửa vai trò.' : 'Chế độ chỉ xem. Chỉ admin được tạo, sửa hoặc xóa vai trò.'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !canEditRoles || !selectedRole || allPermissions.length === 0}
            title={!canEditRoles ? 'Chỉ admin có quyền sửa phân quyền' : undefined}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#A16207] px-4 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-50 transition-all"
          >
            <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {allPermissions.length === 0 ? (
            <div className="flex min-h-[260px] items-center justify-center p-6 text-center text-sm text-slate-500">
              Chưa có danh mục quyền từ máy chủ. Cần khởi tạo catalog quyền trước khi phân quyền.
            </div>
          ) : (
          <div className="space-y-4 p-4 md:p-6">
            <label className="relative block max-w-md">
              <Search aria-hidden="true" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={moduleQuery}
                onChange={(event) => setModuleQuery(event.target.value)}
                placeholder="Tìm module cần phân quyền..."
                aria-label="Tìm module quyền"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-[#A16207] focus:ring-2 focus:ring-[#A16207]/10"
              />
            </label>
            {visibleModules.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                Không tìm thấy module phù hợp.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {visibleModules.map(([module, perms]) => {
                  const checkedCount = perms.filter((permission) => checkedCodes.has(permission.code)).length;
                  const allChecked = checkedCount === perms.length;
                  const someChecked = checkedCount > 0;
                  return (
                    <section key={module} className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300">
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-800">{MODULE_NAMES[module] || module}</h3>
                          <p className="mt-0.5 text-xs text-slate-500">{checkedCount}/{perms.length} quyền đang bật</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleModuleAll(module)}
                          disabled={!canEditRoles}
                          aria-pressed={allChecked}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${allChecked ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                        >
                          {allChecked ? <Check size={13} /> : someChecked ? <Minus size={13} /> : <Plus size={13} />}
                          {allChecked ? 'Đã chọn tất cả' : 'Chọn tất cả'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {ACTIONS.map((action) => {
                          const permission = perms.find((item) => item.code.toLowerCase() === `${module.toLowerCase()}:${action.key}`);
                          if (!permission) {
                            return <div key={action.key} className="flex min-h-10 items-center rounded-lg bg-slate-50 px-3 text-sm text-slate-400">{action.label}<span className="ml-auto">—</span></div>;
                          }
                          const isChecked = checkedCodes.has(permission.code);
                          return (
                            <label key={permission.code} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition ${isChecked ? 'border-amber-200 bg-amber-50/70 text-amber-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                              <input
                                type="checkbox"
                                className="size-4 shrink-0 rounded border-slate-300 text-[#A16207] focus:ring-[#A16207]"
                                checked={isChecked}
                                disabled={!canEditRoles}
                                onChange={() => handleToggle(permission.code)}
                              />
                              <span>{action.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* MODAL THÊM VAI TRÒ */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Thêm vai trò mới</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Tên vai trò *</label>
                <input
                  className="w-full h-10 rounded-md border border-slate-300 px-3 outline-none focus:border-[#A16207]"
                  value={newRoleName} onChange={e => setNewRoleName(e.target.value)}
                  placeholder="VD: Trưởng phòng Kinh doanh"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Mô tả</label>
                <input
                  className="w-full h-10 rounded-md border border-slate-300 px-3 outline-none focus:border-[#A16207]"
                  value={newRoleDesc} onChange={e => setNewRoleDesc(e.target.value)}
                  placeholder="Mô tả ngắn gọn..."
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setIsModalOpen(false)} className="h-9 px-4 rounded-md border hover:bg-slate-50">Hủy</button>
              <button onClick={handleCreateRole} className="h-9 px-4 rounded-md bg-[#A16207] text-white hover:opacity-90">Tạo vai trò</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
