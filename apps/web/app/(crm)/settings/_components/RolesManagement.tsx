'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { Save, Shield, Plus, X, Trash2 } from 'lucide-react';

type Permission = { id: string; code: string; module: string; description: string };
type Role = { id: string; name: string; description: string; isSystem: boolean; permissionCodes: string[] };

// Cấu hình tên hiển thị cho từng Module
const MODULE_NAMES: Record<string, string> = {
  customer: 'Khách hàng',
  opportunity: 'Cơ hội (Deal)',
  project: 'Dự án',
  quote: 'Báo giá',
  task: 'Công việc',
  ticket: 'Hỗ trợ (Ticket)',
  calendar: 'Lịch',
  report: 'Báo cáo',
};

const ACTIONS = [
  { key: 'view', label: 'Xem' },
  { key: 'create', label: 'Thêm' },
  { key: 'update', label: 'Sửa' },
  { key: 'delete', label: 'Xóa' },
];

export function RolesManagement() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [allPermissions, setAllPermissions] = useState<Permission[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [checkedCodes, setCheckedCodes] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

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
    if (!selectedRole) return;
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
    if (!selectedRole || selectedRole.isSystem) return;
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

  return (
    <div className="flex gap-6 h-[600px]">
      {/* CỘT TRÁI: DANH SÁCH VAI TRÒ */}
      <div className="w-1/3 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Danh sách vai trò</h2>
          <button onClick={() => setIsModalOpen(true)} className="text-sm text-[#0B6E78] font-medium hover:underline flex items-center gap-1">
            <Plus size={14} /> Thêm vai trò
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto space-y-2 pr-2">
          {roles.map(role => (
            <button
              key={role.id}
              onClick={() => handleSelectRole(role)}
              className={`w-full text-left p-4 rounded-xl border transition-all ${
                selectedRole?.id === role.id 
                  ? 'border-[#0B6E78]/50 bg-[#0B6E78]/5 shadow-sm' 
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
      <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Shield className="text-[#0B6E78]" size={18} /> {selectedRole?.name || 'Chọn vai trò'}
            </h2>
            {selectedRole && !selectedRole.isSystem && (
              <button onClick={handleDeleteRole} className="text-red-500 hover:text-red-700 text-sm flex items-center gap-1">
                <Trash2 size={14} /> Xóa
              </button>
            )}
          </div>
          <button
            onClick={handleSave}
            disabled={saving || !selectedRole}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B6E78] px-4 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-50 transition-all"
          >
            <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500 sticky top-0 z-10">
              <tr>
                <th className="px-6 py-3">Module</th>
                {ACTIONS.map(a => <th key={a.key} className="px-4 py-3 text-center w-20">{a.label}</th>)}
                <th className="px-4 py-3 text-center w-20">Tất cả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(groupedPermissions).map(([module, perms]) => {
                const allChecked = perms.every(p => checkedCodes.has(p.code));
                return (
                  <tr key={module} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-3 font-medium text-slate-800">
                      {MODULE_NAMES[module] || module}
                    </td>
                    {ACTIONS.map(action => {
                      const permCode = `${module}.${action.key}`;
                      const exists = perms.some(p => p.code === permCode);
                      if (!exists) return <td key={action.key} className="text-center text-slate-300">—</td>;
                      
                      return (
                        <td key={action.key} className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            className="size-4 rounded border-slate-300 text-[#0B6E78] focus:ring-[#0B6E78] cursor-pointer"
                            checked={checkedCodes.has(permCode)}
                            onChange={() => handleToggle(permCode)}
                          />
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        className="size-4 rounded border-slate-300 text-[#0B6E78] focus:ring-[#0B6E78] cursor-pointer"
                        checked={allChecked}
                        onChange={() => handleToggleModuleAll(module)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
                  className="w-full h-10 rounded-md border border-slate-300 px-3 outline-none focus:border-[#0B6E78]"
                  value={newRoleName} onChange={e => setNewRoleName(e.target.value)} 
                  placeholder="VD: Trưởng phòng Kinh doanh"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Mô tả</label>
                <input 
                  className="w-full h-10 rounded-md border border-slate-300 px-3 outline-none focus:border-[#0B6E78]"
                  value={newRoleDesc} onChange={e => setNewRoleDesc(e.target.value)} 
                  placeholder="Mô tả ngắn gọn..."
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setIsModalOpen(false)} className="h-9 px-4 rounded-md border hover:bg-slate-50">Hủy</button>
              <button onClick={handleCreateRole} className="h-9 px-4 rounded-md bg-[#0B6E78] text-white hover:opacity-90">Tạo vai trò</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}