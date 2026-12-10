'use client';

import { useState } from 'react';

export default function UnsubscribeForm({ tenantId, token }: { tenantId: string; token: string }) {
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function unsubscribe() {
    if (!tenantId || !/^[a-f0-9]{64}$/i.test(token)) {
      setError('Liên kết hủy đăng ký không hợp lệ hoặc đã hết hiệu lực.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/marketing/unsubscribe/${encodeURIComponent(tenantId)}/${token}`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Không thể cập nhật yêu cầu lúc này.');
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật yêu cầu lúc này.');
    } finally {
      setLoading(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#faf8f2] p-5 text-slate-800">
    <section className="w-full max-w-lg rounded-2xl border border-amber-100 bg-white p-8 text-center shadow-xl shadow-amber-950/5">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-50 text-xl">✉</div>
      <h1 className="text-xl font-bold">Hủy nhận email Marketing</h1>
      {done ? <p className="mt-3 text-sm text-slate-600">Yêu cầu đã được ghi nhận. Địa chỉ email này sẽ không nhận các chiến dịch Marketing tiếp theo của công ty.</p> : <>
        <p className="mt-3 text-sm text-slate-600">Xác nhận hủy đăng ký. Bạn vẫn có thể nhận email liên quan đến giao dịch hoặc hỗ trợ khách hàng.</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button type="button" onClick={() => void unsubscribe()} disabled={loading} className="mt-6 h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">{loading ? 'Đang cập nhật…' : 'Xác nhận hủy đăng ký'}</button>
      </>}
    </section>
  </main>;
}
