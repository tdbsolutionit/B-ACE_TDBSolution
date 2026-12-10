'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { Mail, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

export function EmailSettingsSection({ canEdit }: { canEdit: boolean }) {
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [smtpPassSet, setSmtpPassSet] = useState(false);
  const [form, setForm] = useState({
    smtpUser: '',
    smtpPass: '',
    smtpFromName: '',
  });
  const [testResult, setTestResult] = useState<{ success: boolean, message: string } | null>(null);

  useEffect(() => {
    api<any>('/tenants/me')
      .then((res) => {
        setForm({
          smtpUser: res.smtpUser || '',
          smtpPass: '',
          smtpFromName: res.smtpFromName || res.name || '',
        });
        setSmtpPassSet(Boolean(res.smtpPassSet));
      })
      .catch(() => toast.error('Lỗi tải cấu hình email'))
      .finally(() => setLoading(false));
  }, []);

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api<any>('/tenants/me/test-email', {
        method: 'POST',
        body: JSON.stringify({
          smtpUser: form.smtpUser,
          ...(form.smtpPass ? { smtpPass: form.smtpPass } : {}),
          smtpFromName: form.smtpFromName,
        }),
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ success: false, message: err.message || 'Lỗi kết nối' });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    try {
      const res = await api<{ smtpPassSet: boolean }>('/tenants/me', {
        method: 'PATCH',
        body: JSON.stringify({
          smtpUser: form.smtpUser,
          ...(form.smtpPass ? { smtpPass: form.smtpPass } : {}),
          smtpFromName: form.smtpFromName,
        }),
      });
      setSmtpPassSet(res.smtpPassSet);
      setForm((current) => ({ ...current, smtpPass: '' }));
      toast.success('Đã lưu cấu hình email');
    } catch (err: any) {
      toast.error('Lỗi khi lưu cấu hình');
    }
  }

  if (loading) return <p className="text-sm text-slate-500">Đang tải cấu hình...</p>;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="flex size-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Mail size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Cấu hình gửi Email (Gmail)</h2>
            <p className="text-xs text-slate-500">Kết nối tài khoản Gmail để gửi thông báo cho khách hàng và nhân viên.</p>
          </div>
        </div>

        <div className="grid gap-5 max-w-lg">
          <div className="grid gap-1.5">
            <label className="text-sm font-semibold text-slate-700">Địa chỉ Gmail</label>
            <input
              value={form.smtpUser}
              onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
              disabled={!canEdit}
              className="h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500"
              placeholder="crm.company@gmail.com"
            />
          </div>

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700">Mật khẩu ứng dụng (App Password)</label>
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                Lấy mật khẩu tại đây
              </a>
            </div>
            <input
              type="password"
              value={form.smtpPass}
              onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
              disabled={!canEdit}
              className="h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500"
              placeholder={smtpPassSet ? 'Đã cấu hình (để trống để giữ nguyên)' : 'xxxx xxxx xxxx xxxx'}
            />
            <p className="text-[11px] text-slate-500">Lưu ý: Không dùng mật khẩu đăng nhập Gmail, hãy tạo Mật khẩu ứng dụng (16 ký tự).</p>
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-semibold text-slate-700">Tên người gửi hiển thị</label>
            <input
              value={form.smtpFromName}
              onChange={(e) => setForm({ ...form, smtpFromName: e.target.value })}
              disabled={!canEdit}
              className="h-10 rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-500"
              placeholder="Hệ thống B-ACE CRM"
            />
          </div>

          {testResult && (
            <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${testResult.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {testResult.success ? <CheckCircle2 size={18} className="mt-0.5" /> : <AlertCircle size={18} className="mt-0.5" />}
              <p className="font-medium">{testResult.message}</p>
            </div>
          )}

          {canEdit && (
            <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !form.smtpUser || (!form.smtpPass && !smtpPassSet)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {testing ? <RefreshCw size={16} className="animate-spin" /> : null}
                {testing ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}
              </button>
              
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex h-10 items-center rounded-lg bg-[#A16207] px-5 text-sm font-semibold text-white hover:bg-[#854D0E]"
              >
                Lưu cấu hình
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
