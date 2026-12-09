'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { User, Shield, Key, X, Plus, Copy } from 'lucide-react';
import { usePermission } from '@/hooks/use-permission';

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleId?: string | null;
  roleRef?: { id: string; name: string };
  team?: { name: string };
  status: string;
};

type Role = { id: string; name: string };

export function UsersManagement() {
  const permission = usePermission();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [loading, setLoading] = useState(true);

  // State cho form chỉnh sửa quyền
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRoleId, setNewRoleId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');

  useEffect(() => {
    Promise.all([
      api<UserRow[]>('/users'),
      api<Role[]>('/roles'),
    ]).then(([usersData, rolesData]) => {
      setUsers(usersData);
      setRoles(rolesData);
      setNewRoleId((current) => current || rolesData[0]?.id || '');
    }).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : 'Không tải được danh sách nhân viên');
    }).finally(() => setLoading(false));
  }, []);

  const handleSelectUser = (user: UserRow) => {
    setSelectedUser(user);
    setSelectedRoleId(user.roleRef?.id || user.roleId || '');
  };

  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setSaving(true);
    try {
      // Gọi API cập nhật role cho user
      const updated = await api<UserRow>(`/users/${selectedUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleId: selectedRoleId }),
      });
      toast.success('Đã cập nhật phân quyền cho nhân viên');

      // Cập nhật lại danh sách
      setUsers(prev => prev.map(u => u.id === selectedUser.id ? updated : u));
      setSelectedUser(updated);
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi cập nhật quyền');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newRoleId) {
      toast.error('Hãy tạo hoặc chọn vai trò trước khi thêm nhân viên');
      return;
    }
    setCreating(true);
    try {
      const created = await api<UserRow & { temporaryPassword?: string }>('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          phone: newPhone.trim() || undefined,
          roleId: newRoleId,
        }),
      });
      const { temporaryPassword: oneTimePassword, ...user } = created;
      setUsers((previous) => [user, ...previous]);
      setSelectedUser(user);
      setSelectedRoleId(user.roleRef?.id || user.roleId || newRoleId);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setIsCreateOpen(false);
      setTemporaryPassword(oneTimePassword || '');
      if (!oneTimePassword) toast.success('Đã tạo nhân viên');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Không thể tạo nhân viên');
    } finally {
      setCreating(false);
    }
  };

  const copyTemporaryPassword = async () => {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      toast.success('Đã sao chép mật khẩu tạm');
    } catch {
      toast.error('Không thể sao chép. Hãy chọn và sao chép mật khẩu hiển thị.');
    }
  };

  return (
    <div className="flex gap-6 h-[600px]">
      {/* DANH SÁCH NHÂN VIÊN */}
      <div className="w-1/3 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Danh sách nhân viên</h2>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            disabled={!permission.has('user:create')}
            title={!permission.has('user:create') ? 'Bạn chưa được cấp quyền thêm người dùng' : undefined}
            className="text-sm text-[#A16207] font-medium hover:underline flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
          >
            <Plus size={14} /> Thêm
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-2">
              {loading ? <p className="p-4 text-sm text-slate-500">Đang tải nhân viên...</p> : users.length === 0 ? <p className="p-4 text-sm text-slate-500">Chưa có nhân viên.</p> : users.map(user => (
            <button
              key={user.id}
              onClick={() => handleSelectUser(user)}
              className={`w-full text-left p-4 rounded-xl border transition-all ${
                selectedUser?.id === user.id
                  ? 'border-[#A16207]/50 bg-[#A16207]/5 shadow-sm'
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
                disabled={saving || !permission.has('user:update') || !selectedRoleId}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#A16207] px-4 text-sm font-semibold text-white shadow hover:opacity-90 disabled:opacity-50 transition-all"
              >
                {saving ? 'Đang lưu...' : 'Lưu phân quyền'}
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                  <Shield size={16} className="text-[#A16207]" /> Vai trò (Role)
                </label>
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[#A16207]"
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
                  <Key size={16} className="text-[#A16207]" /> Phòng ban
                </label>
                <select className="w-full h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-[#A16207]">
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

      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="presentation">
          <form onSubmit={handleCreateUser} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Thêm nhân viên</h3>
                <p className="mt-1 text-sm text-slate-500">Tạo tài khoản và gán vai trò ban đầu.</p>
              </div>
              <button type="button" onClick={() => setIsCreateOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Đóng">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">Họ và tên
                <input required autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#A16207] focus:ring-2 focus:ring-[#A16207]/10" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Email đăng nhập
                <input required type="email" autoComplete="off" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#A16207] focus:ring-2 focus:ring-[#A16207]/10" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Số điện thoại <span className="font-normal text-slate-400">(không bắt buộc)</span>
                <input type="tel" value={newPhone} onChange={(event) => setNewPhone(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#A16207] focus:ring-2 focus:ring-[#A16207]/10" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Vai trò
                <select required value={newRoleId} onChange={(event) => setNewRoleId(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-[#A16207] focus:ring-2 focus:ring-[#A16207]/10">
                  <option value="">-- Chọn vai trò --</option>
                  {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
              </label>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500">Hệ thống sẽ tạo mật khẩu tạm ngẫu nhiên và chỉ hiển thị sau khi tạo thành công.</p>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setIsCreateOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Hủy</button>
              <button type="submit" disabled={creating || !roles.length} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#A16207] px-4 text-sm font-semibold text-white hover:bg-[#854D0E] disabled:opacity-50"><Plus size={16} />{creating ? 'Đang tạo...' : 'Tạo nhân viên'}</button>
            </div>
          </form>
        </div>
      )}

      {temporaryPassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="temporary-password-title">
            <h3 id="temporary-password-title" className="text-lg font-bold text-slate-900">Tài khoản đã được tạo</h3>
            <p className="mt-2 text-sm text-slate-600">Hãy gửi mật khẩu tạm này cho nhân viên qua kênh an toàn. Mật khẩu chỉ được hiển thị lần này.</p>
            <div className="mt-4 flex gap-2">
              <input readOnly aria-label="Mật khẩu tạm" value={temporaryPassword} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 font-mono text-sm" />
              <button type="button" onClick={copyTemporaryPassword} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#A16207] px-3 text-sm font-semibold text-white"><Copy size={15} />Sao chép</button>
            </div>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={() => setTemporaryPassword('')} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Đã lưu, đóng</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
