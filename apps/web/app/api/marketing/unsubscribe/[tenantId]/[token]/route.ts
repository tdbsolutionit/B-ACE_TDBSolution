import { NextResponse } from 'next/server';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ tenantId: string; token: string }> },
) {
  const { tenantId, token } = await params;
  if (!tenantId || !/^[a-f0-9]{64}$/i.test(token)) {
    return NextResponse.json({ message: 'Liên kết không hợp lệ' }, { status: 400 });
  }

  const apiBase = `http://127.0.0.1:${process.env.API_PORT || '3001'}/api`;
  try {
    const upstream = await fetch(
      `${apiBase}/marketing/unsubscribe/${encodeURIComponent(tenantId)}/${token}`,
      { method: 'POST', cache: 'no-store' },
    );
    return NextResponse.json({ success: upstream.ok }, { status: upstream.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ message: 'Không thể cập nhật yêu cầu lúc này' }, { status: 502 });
  }
}
