import { NextResponse } from 'next/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ tenantId: string; token: string }> },
) {
  const { tenantId, token } = await params;
  if (!tenantId || !/^[a-f0-9]{64}$/i.test(token)) {
    return NextResponse.json({ message: 'Liên kết không hợp lệ' }, { status: 404 });
  }
  const apiBase = `http://127.0.0.1:${process.env.API_PORT || '3001'}/api`;
  try {
    const upstream = await fetch(`${apiBase}/marketing/click/${encodeURIComponent(tenantId)}/${token}`, {
      cache: 'no-store', redirect: 'manual',
    });
    const location = upstream.headers.get('location');
    if (upstream.status !== 302 || !location) {
      return NextResponse.json({ message: 'Không tìm thấy liên kết' }, { status: 404 });
    }
    const target = new URL(location);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return NextResponse.json({ message: 'Liên kết không hợp lệ' }, { status: 400 });
    }
    return NextResponse.redirect(target, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch {
    return NextResponse.json({ message: 'Không thể mở liên kết lúc này' }, { status: 502 });
  }
}
