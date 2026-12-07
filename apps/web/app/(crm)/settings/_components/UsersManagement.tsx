'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { User, Shield, Key, X, Plus } from 'lucide-react';

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleRef?: { name: string };
  team?: { name: string };
  status: string;
};

type Role = { id: string; name: string };

export function UsersManagement() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [loading, setLoading] = useState(true);

  // State cho form chỉnh sửa quyền
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api<UserRow[]>('/users'),
      api<Role[]>('/roles'),
    ]).then(([usersData, rolesData]) => {
      setUsers(usersData);
      setRoles(rolesData);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  const handleSelectUser = (user: UserRow) => {
    setSelectedUser(user);
    setSelectedRoleId(user.roleRef?.name || ''); // Lấy roleId thực tế từ API cần map lại
  };

  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setSaving(true);
    try {
      // Gọi API cập nhật role cho user
      await api(`/users/${selectedUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleId: selectedRoleId }),
      });
      toast.success('Đã cập nhật phân quyền cho nhân viên');
      
      // Cập nhật lại danh sách
      setUsers(prev => prev.map(u => u.id === selectedUser.id ? { ...u, role: roles.find(r => r.id === selectedRoleId)?.name ?? u.role } : u));
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi cập nhật quyền');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex gap-6 h-[600px]">
      {/* DANH SÁCH NHÂN VIÊN */}
      <div className="w-1/3 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Danh sách nhân viên</h2>
          <button className="text-sm text-[#0B6E78] font-medium hover:underline flex items-center gap-1">
            <Plus size={14} /> Thêm
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto space-y-2 pr-2">
          {users.map(user => (
            <button
              key={user.id}
              onClick={() => handleSelectUser(user)}
              className={`w-full text-left p-4 rounded-xl border transition-all ${
                selectedUser?.id === user.id 
                  ? 'border-[#0B6E78]/50 bg-[#0B6E78]/5 shadow-sm' 
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                  <User size={20} />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">{user.name}</p>
                  <p className="text-xs text-slate-500">{user.email}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* CHI TIẾT NHÂN VIÊN & PHÂN QUYỀN */}
      <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {selectedUser ? (
          <>
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-800">{selectedUser.name}</h2>
                <p className="text-sm text-slate-500">{selectedUser.email}</p>
              </div>
              <button
                onClick={handleSavePermissions}
                disabled={saving}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B6E78] px-4 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-50 transition-all"
              >
                {saving ? 'Đang lưu...' : 'Lưu phân quyền'}
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                  <Shield size={16} className="text-[#0B6E78]" /> Vai trò (Role)
                </label>
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[#0B6E78]"
                >
                  <option value="">-- Chọn vai trò --</option>
                  {roles.map(r => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 mt-1">Nhân viên sẽ kế thừa toàn bộ quyền từ vai trò này.</p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                  <Key size={16} className="text-[#0B6E78]" /> Phòng ban
                </label>
                <select className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[#0B6E78]">
                  <option value="">-- Chọn phòng ban --</option>
                  {/* Map danh sách phòng ban ở đây */}
                </select>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
            <User size={48} className="mb-4 opacity-50" />
            <p>Chọn một nhân viên để xem chi tiết và phân quyền</p>
          </div>
        )}
      </div>
    </div>
  );
}
