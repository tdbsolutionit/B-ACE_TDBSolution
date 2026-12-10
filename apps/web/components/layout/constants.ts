import {
  Blocks, CalendarDays, ChartNoAxesCombined, FileSignature,
  FolderKanban, Layers3, LayoutDashboard, ListTodo,
  Settings, UsersRound, LifeBuoy, Megaphone
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    title: 'Tổng quan',
    items: [
      { href: '/', label: 'Tổng quan', icon: LayoutDashboard, permissions: ['dashboard:read'] },
      { href: '/reports', label: 'Báo cáo', icon: ChartNoAxesCombined, permissions: ['report:read'] },
    ],
  },
  {
    title: 'Bán hàng (CRM)',
    items: [
      { href: '/customers', label: 'Khách hàng', icon: UsersRound, permissions: ['customer:read'] },
      { href: '/deals', label: 'Cơ hội', icon: Layers3, permissions: ['deal:read'] },
      { href: '/projects', label: 'Dự án', icon: FolderKanban, permissions: ['deal:read'] },
      { href: '/quotes', label: 'Báo giá', icon: FileSignature, permissions: ['quote:read'] },
      { href: '/marketing', label: 'Marketing', icon: Megaphone, permissions: ['marketing:read'] },
    ],
  },
  {
    title: 'Vận hành & CSKH',
    items: [
      { href: '/tasks', label: 'Công việc', icon: ListTodo, permissions: ['task:read'] },
      { href: '/calendar', label: 'Lịch', icon: CalendarDays, permissions: ['task:read'] },
      { href: '/tickets', label: 'Hỗ trợ', icon: LifeBuoy, permissions: ['ticket:read'] },
    ],
  },
  {
    title: 'Hệ thống',
    items: [
      { href: '/integrations', label: 'Integration Hub', icon: Blocks, permissions: ['integration:read'] },
      { href: '/settings', label: 'Cài đặt', icon: Settings, permissions: ['setting:read', 'user:read', 'team:read', 'role:read', 'stage:read'] },
    ],
  },
];

export const CREATE_ITEMS = [
  { href: '/customers', label: 'Khách hàng', icon: UsersRound, permission: 'customer:create' },
  { href: '/deals', label: 'Cơ hội', icon: Layers3, permission: 'deal:create' },
  { href: '/tasks', label: 'Công việc', icon: ListTodo, permission: 'task:create' },
];

export function openSearch() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
}
