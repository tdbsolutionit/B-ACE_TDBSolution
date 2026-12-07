'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { Save, Shield, Plus, Trash2 } from 'lucide-react';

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

export default function RolesSettingsPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [allPermissions, setAllPermissions] = useState<Permission[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [checkedCodes, setCheckedCodes] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Role[]>('/roles'),
      api<Permission[]>('/roles/permissions'),
    ]).then(([rolesData, permsData]) => {
      setRoles(rolesData);
      setAllPermissions(permsData);
      if (rolesData.length > 0) {
        handleSelectRole(rolesData[0]);
      }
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
      // Dùng PATCH hoặc PUT tùy vào Backend của bạn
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

  const groupedPermissions = allPermissions.reduce((acc, p) => {
    if (!acc[p.module]) acc[p.module] = [];
    acc[p.module].push(p);
    return acc;
  }, {} as Record<string, Permission[]>);

  return (
    <div className="flex h-[calc(100vh-100px)] gap-6 p-6">
      {/* CỘT TRÁI: DANH SÁCH VAI TRÒ */}
      <div className="w-1/3 max-w-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Danh sách vai trò</h2>
          <button className="text-sm text-primary font-medium hover:underline flex items-center gap-1">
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
                  ? 'border-primary/50 bg-primary/5 shadow-sm' 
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
      <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Shield className="text-primary" size={20} /> Phân quyền: {selectedRole?.name || '...'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">Tích chọn quyền mà vai trò này được phép thực hiện.</p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving || !selectedRole}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-50 transition-all"
          >
            <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-semibold text-slate-500 sticky top-0 z-10">
              <tr>
                <th className="px-6 py-4">Module</th>
                {ACTIONS.map(a => <th key={a.key} className="px-4 py-4 text-center w-24">{a.label}</th>)}
                <th className="px-6 py-4 text-center w-24">Tất cả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(groupedPermissions).map(([module, perms]) => {
                const allChecked = perms.every(p => checkedCodes.has(p.code));
                return (
                  <tr key={module} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 font-medium text-slate-800">
                      {MODULE_NAMES[module] || module}
                    </td>
                    {ACTIONS.map(action => {
                      const permCode = `${module}.${action.key}`;
                      const exists = perms.some(p => p.code === permCode);
                      if (!exists) return <td key={action.key} className="text-center text-slate-300">—</td>;
                      
                      return (
                        <td key={action.key} className="px-4 py-4 text-center">
                          <input
                            type="checkbox"
                            className="size-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
                            checked={checkedCodes.has(permCode)}
                            onChange={() => handleToggle(permCode)}
                          />
                        </td>
                      );
                    })}
                    <td className="px-6 py-4 text-center">
                      <input
                        type="checkbox"
                        className="size-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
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
    </div>
  );
}