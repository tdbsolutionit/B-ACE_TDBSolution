'use client';

import { Loading } from '@/components/shared/loading';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CommandPalette } from '@/components/shared/command-palette';
import { api, useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { useGotoSequence } from '@/hooks/use-goto-sequence';
import { ShortcutsHelp } from '@/components/shared/shortcuts-help';
import { useMediaQuery } from '@/hooks/use-media-query';
import { Celebration } from '@/components/shared/celebration';
import { flushChime } from './audio';
import { Sidebar } from './sidebar';
import { Header } from './header';
import { HelpModal } from './help-modal';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, session, logout } = useAuth();
  const { on, connected } = useRealtime();

  const [collapsed, setCollapsed] = useState(false);
  const isNarrow = useMediaQuery('(max-width: 1100px)');
  const isMobile = useMediaQuery('(max-width: 900px)');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [tenantLogo, setTenantLogo] = useState<string | null>(null);

  const [celebration, setCelebration] = useState<{ dealName: string; value?: number; owner?: string; at: string; } | null>(null);

  const userId = session?.user?.sub || session?.user?.id;
  const permissions = session?.user?.permissions ?? [];
  const canReadTenantSettings = permissions.includes('setting:read');
  const canSearch = permissions.includes('search:read');
  const settingsPermissions = ['setting:read', 'user:read', 'team:read', 'role:read', 'stage:read'];
  const permissionForRoute = pathname === '/' ? 'dashboard:read'
    : pathname.startsWith('/customers') ? 'customer:read'
      : pathname.startsWith('/deals') || pathname.startsWith('/projects') ? 'deal:read'
        : pathname.startsWith('/quotes') ? 'quote:read'
          : pathname.startsWith('/tasks') || pathname.startsWith('/calendar') ? 'task:read'
            : pathname.startsWith('/tickets') ? 'ticket:read'
              : pathname.startsWith('/reports') ? 'report:read'
                : pathname.startsWith('/integrations') ? 'integration:read'
                  : pathname.startsWith('/users') ? 'user:read'
                    : pathname.startsWith('/search') ? 'search:read'
                      : null;
  const canAccessRoute = pathname.startsWith('/settings')
    ? settingsPermissions.some((permission) => permissions.includes(permission))
    : !permissionForRoute || permissions.includes(permissionForRoute);

  useEffect(() => {
    if (!userId || !canReadTenantSettings) {
      setTenantLogo(null);
      return;
    }
    const loadLogo = () => {
      api<{ logoUrl: string | null }>('/tenants/me').then((res) => setTenantLogo(res.logoUrl)).catch(() => setTenantLogo(null));
    };
    loadLogo();
    window.addEventListener('tenant:updated', loadLogo);
    return () => window.removeEventListener('tenant:updated', loadLogo);
  }, [userId, canReadTenantSettings]);

  useEffect(() => { setCollapsed(isNarrow); }, [isNarrow]);

  const shortcutRoutes = useMemo(() => {
    const routes: Record<string, string> = {};
    const has = (permission: string) => permissions.includes(permission);
    if (has('dashboard:read')) routes.h = '/';
    if (has('customer:read')) routes.c = '/customers';
    if (has('deal:read')) { routes.d = '/projects'; routes.o = '/deals'; }
    if (has('task:read')) { routes.t = '/tasks'; routes.l = '/calendar'; }
    if (has('report:read')) routes.r = '/reports';
    if (has('integration:read')) routes.i = '/integrations';
    if (['setting:read', 'user:read', 'team:read', 'role:read', 'stage:read'].some(has)) routes.s = '/settings';
    return routes;
  }, [permissions]);
  useGotoSequence(shortcutRoutes, (path) => router.push(path));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      if (event.key === '/' && !inInput && canSearch) { event.preventDefault(); import('./constants').then(m => m.openSearch()); return; }
      if (event.key === '?' && !inInput) { event.preventDefault(); setShowShortcuts(true); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSearch]);

  useEffect(() => { if (ready && !session) router.replace('/login'); }, [ready, session, router]);

  useEffect(() => {
    const unlock = () => flushChime();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const unsub1 = on('deal:stage-changed', (event: any) => {
      if (event.payload?.status !== 'won') return;
      setCelebration({ dealName: event.payload.name, value: event.payload.value, owner: event.payload.owner, at: event.at });
    });
    const unsub2 = on('quote:accepted', (event: any) => {
      setCelebration({ dealName: `Báo giá ${event.payload?.quoteNumber || ''}`, value: event.payload?.price, owner: event.payload?.title, at: event.at });
    });
    return () => { unsub1(); unsub2(); };
  }, [userId, on]);

  const label = useMemo(() => {
    if (pathname.startsWith('/customers')) return 'Khách hàng';
    if (pathname.startsWith('/projects')) return 'Dự án';
    if (pathname.startsWith('/deals')) return 'Cơ hội';
    if (pathname.startsWith('/tasks')) return 'Công việc';
    if (pathname.startsWith('/calendar')) return 'Lịch';
    if (pathname.startsWith('/reports')) return 'Báo cáo';
    if (pathname.startsWith('/quotes')) return 'Báo giá';
    if (pathname.startsWith('/users')) return 'Quản lý';
    if (pathname.startsWith('/search')) return 'Tìm kiếm';
    if (pathname.startsWith('/integrations')) return 'Integration Hub';
    if (pathname.startsWith('/settings')) return 'Cài đặt';
    return 'Tổng quan';
  }, [pathname]);

  if (!ready || !session) {
    return <Loading text="Đang mở không gian làm việc" fullscreen />;
  }

  const user = session.user;
  const handleLogout = () => { logout(); router.replace('/login'); };

  return (
    <>
      {canSearch && <CommandPalette />}
      <ShortcutsHelp open={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <Celebration open={!!celebration} data={celebration} onClose={() => setCelebration(null)} />

      <div className={`${collapsed ? 'sidebar-collapsed ' : ''}app-shell${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
        {mobileNavOpen && <button type="button" className="mobile-nav-backdrop" aria-label="Đóng menu điều hướng" onClick={() => setMobileNavOpen(false)} />}
        <Sidebar collapsed={isMobile ? false : collapsed} setCollapsed={setCollapsed} tenantLogo={tenantLogo} onOpenHelp={() => { setMobileNavOpen(false); setHelp(true); }} onLogout={handleLogout} onNavigate={() => setMobileNavOpen(false)} />
        <div className="app-main">
          <Header
            user={user}
            label={label}
            connected={connected}
            on={on}
            onOpenShortcuts={() => setShowShortcuts(true)}
            onOpenMenu={() => setMobileNavOpen(true)}
            onLogout={handleLogout}
          />
          <main className="page-content">
            {canAccessRoute ? children : (
              <section role="alert" className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
                <h1 className="text-lg font-semibold">Bạn không có quyền xem chức năng này</h1>
                <p className="mt-2 text-sm">Liên hệ quản trị viên nếu bạn cần được cấp quyền truy cập.</p>
              </section>
            )}
          </main>
        </div>

        <HelpModal open={help} onClose={() => setHelp(false)} />
      </div>
    </>
  );
}
