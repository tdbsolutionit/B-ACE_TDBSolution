import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const customerSchema = z.object({
  name: z.string().min(1),
  company: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().optional(),
  type: z.enum(['personal', 'business']).default('business'),
  status: z.enum(['lead', 'active', 'inactive']).default('lead'),
  sourceName: z.string().optional(),
  notes: z.string().optional(),
});

export const opportunitySchema = z.object({
  name: z.string().min(1),
  customerId: z.string().min(1),
  stageId: z.string().min(1),
  value: z.number().nonnegative().default(0),
  expectedCloseDate: z.string().optional(),
  description: z.string().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CustomerInput = z.infer<typeof customerSchema>;
export type OpportunityInput = z.infer<typeof opportunitySchema>;

export const PERMISSION_CATALOG = [
  { code: 'customer:read', module: 'CUSTOMER', description: 'Xem khách hàng' },
  { code: 'customer:create', module: 'CUSTOMER', description: 'Thêm khách hàng' },
  { code: 'customer:update', module: 'CUSTOMER', description: 'Sửa khách hàng' },
  { code: 'customer:delete', module: 'CUSTOMER', description: 'Xóa khách hàng' },
  { code: 'deal:read', module: 'DEAL', description: 'Xem cơ hội' },
  { code: 'deal:create', module: 'DEAL', description: 'Thêm cơ hội' },
  { code: 'deal:update', module: 'DEAL', description: 'Sửa cơ hội' },
  { code: 'deal:delete', module: 'DEAL', description: 'Xóa cơ hội' },
  { code: 'quote:read', module: 'QUOTE', description: 'Xem báo giá' },
  { code: 'quote:create', module: 'QUOTE', description: 'Thêm báo giá' },
  { code: 'quote:update', module: 'QUOTE', description: 'Sửa báo giá' },
  { code: 'quote:delete', module: 'QUOTE', description: 'Xóa báo giá' },
  { code: 'task:read', module: 'TASK', description: 'Xem công việc' },
  { code: 'task:create', module: 'TASK', description: 'Thêm công việc' },
  { code: 'task:update', module: 'TASK', description: 'Sửa công việc' },
  { code: 'task:delete', module: 'TASK', description: 'Xóa công việc' },
  { code: 'ticket:read', module: 'TICKET', description: 'Xem yêu cầu hỗ trợ' },
  { code: 'ticket:create', module: 'TICKET', description: 'Tạo yêu cầu hỗ trợ' },
  { code: 'ticket:update', module: 'TICKET', description: 'Cập nhật yêu cầu hỗ trợ' },
  { code: 'ticket:delete', module: 'TICKET', description: 'Xóa yêu cầu hỗ trợ' },
  { code: 'activity:read', module: 'ACTIVITY', description: 'Xem hoạt động' },
  { code: 'activity:create', module: 'ACTIVITY', description: 'Thêm hoạt động' },
  { code: 'file:read', module: 'FILE', description: 'Xem tệp' },
  { code: 'file:create', module: 'FILE', description: 'Tải tệp lên' },
  { code: 'file:delete', module: 'FILE', description: 'Xóa tệp' },
  { code: 'user:read', module: 'USER', description: 'Xem người dùng' },
  { code: 'user:create', module: 'USER', description: 'Thêm người dùng' },
  { code: 'user:update', module: 'USER', description: 'Sửa người dùng' },
  { code: 'user:delete', module: 'USER', description: 'Xóa người dùng' },
  { code: 'team:read', module: 'TEAM', description: 'Xem phòng ban' },
  { code: 'team:create', module: 'TEAM', description: 'Thêm phòng ban' },
  { code: 'team:update', module: 'TEAM', description: 'Sửa phòng ban' },
  { code: 'team:delete', module: 'TEAM', description: 'Xóa phòng ban' },
  { code: 'stage:read', module: 'STAGE', description: 'Xem giai đoạn' },
  { code: 'stage:update', module: 'STAGE', description: 'Sửa giai đoạn' },
  { code: 'setting:read', module: 'SETTING', description: 'Xem cài đặt' },
  { code: 'setting:update', module: 'SETTING', description: 'Sửa cài đặt' },
  { code: 'role:read', module: 'ROLE', description: 'Xem vai trò và quyền' },
  { code: 'role:create', module: 'ROLE', description: 'Tạo vai trò' },
  { code: 'role:update', module: 'ROLE', description: 'Sửa quyền vai trò' },
  { code: 'role:delete', module: 'ROLE', description: 'Xóa vai trò' },
  { code: 'integration:read', module: 'INTEGRATION', description: 'Xem tích hợp' },
  { code: 'integration:update', module: 'INTEGRATION', description: 'Cấu hình và chạy tích hợp' },
  { code: 'dashboard:read', module: 'DASHBOARD', description: 'Xem tổng quan' },
  { code: 'report:read', module: 'REPORT', description: 'Xem báo cáo' },
  { code: 'search:read', module: 'SEARCH', description: 'Tìm kiếm dữ liệu' },
  { code: 'chat:read', module: 'CHAT', description: 'Xem trò chuyện' },
  { code: 'chat:create', module: 'CHAT', description: 'Gửi tin nhắn' },
  { code: 'chat:update', module: 'CHAT', description: 'Sửa tin nhắn' },
  { code: 'chat:delete', module: 'CHAT', description: 'Xóa tin nhắn' },
  { code: 'marketing:read', module: 'MARKETING', description: 'Xem Marketing và phân khúc' },
  { code: 'marketing:create', module: 'MARKETING', description: 'Tạo chiến dịch nháp' },
  { code: 'marketing:update', module: 'MARKETING', description: 'Quản lý consent và sửa chiến dịch nháp' },
  { code: 'marketing:send', module: 'MARKETING', description: 'Gửi chiến dịch email' },
] as const;

const PERMISSION_RESOURCES: Record<string, string> = {
  customers: 'customer',
  opportunities: 'deal',
  quotes: 'quote',
  tasks: 'task',
  tickets: 'ticket',
  activities: 'activity',
  files: 'file',
  users: 'user',
  teams: 'team',
  stages: 'stage',
  settings: 'setting',
  tenants: 'setting',
  roles: 'role',
  integrations: 'integration',
  dashboard: 'dashboard',
  search: 'search',
  chat: 'chat',
  marketing: 'marketing',
};

export function permissionForRequest(method: string, requestPath: string): string | null {
  const verb = method.toUpperCase();
  const path = requestPath.split('?')[0].replace(/^\/api(?=\/|$)/, '');
  const segments = path.split('/').filter(Boolean);
  const resource = segments[0];

  if (!resource || resource === 'auth' || resource === 'health' || resource === 'realtime') return null;
  if (resource === 'marketing' && segments[1] === 'unsubscribe') return null;
  if (resource === 'users' && segments[1] === 'me') return null;

  if (resource === 'marketing' && verb === 'POST' && segments[1] === 'campaigns' && segments[3] === 'send') {
    return 'marketing:send';
  }
  if (resource === 'marketing' && verb === 'GET' && segments[1] === 'campaigns' && segments[3] === 'preflight') {
    return 'marketing:send';
  }

  const scope = resource === 'dashboard' && ['reports', 'monthly-report'].includes(segments[1])
    ? 'report'
    : PERMISSION_RESOURCES[resource];
  if (!scope) return null;

  let action: string;
  if (verb === 'GET' || verb === 'HEAD') {
    action = 'read';
  } else if (verb === 'PATCH' || verb === 'PUT') {
    action = 'update';
  } else if (verb === 'DELETE') {
    action = 'delete';
  } else if (verb === 'POST') {
    const lastSegment = segments[segments.length - 1];
    if (lastSegment === 'bulk-delete') action = 'delete';
    else if (
      ['bulk-assign', 'bulk-status', 'test', 'convert', 'sync-now', 'sync-users', 'repair-sync', 'pull-now', 'test-email'].includes(lastSegment)
    ) action = 'update';
    else action = 'create';
  } else {
    return null;
  }

  return `${scope}:${action}`;
}
