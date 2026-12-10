import { NextResponse } from 'next/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ tenantId: string; token: string }> },
) {
  const { tenantId, token } = await params;
  const pixel = Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64');
  if (!tenantId || !/^[a-f0-9]{64}$/i.test(token)) {
    return new Response(pixel, { status: 200, headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' } });
  }
  const apiBase = `http://127.0.0.1:${process.env.API_PORT || '3001'}/api`;
  try {
    await fetch(`${apiBase}/marketing/open/${encodeURIComponent(tenantId)}/${token}`, { cache: 'no-store' });
  } catch {
    // Keep tracking transparent to the email client if the API is temporarily unavailable.
  }
  return new Response(pixel, {
    status: 200,
    headers: { 'Content-Type': 'image/gif', 'Content-Length': String(pixel.length), 'Cache-Control': 'no-store, no-cache, must-revalidate' },
  });
}
