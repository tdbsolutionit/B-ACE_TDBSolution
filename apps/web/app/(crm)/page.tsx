'use client';

import Link from 'next/link';
import { TodayWidget } from '@/components/dashboard/today-widget';
import { HotDealsWidget } from '@/components/dashboard/hot-deals-widget';
import { FollowUpPriorities } from '@/components/dashboard/follow-up-priorities';
import { useEffect, useState, useCallback } from 'react';
import { ArrowRight, CalendarDays, Check, Target, TrendingUp, UsersRound, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, useAuth } from '@/lib/auth';
import { initials } from '@/lib/utils';
import { useRealtime } from '@/lib/realtime';

const COLORS = ['#A16207', '#7961c8', '#168674', '#c8872f', '#d45b72', '#64748b'];

type Task = {
  id: string;
  title: string;
  done: boolean;
  priority: string;
  time: string;
  customer: string;
};

type Activity = {
  id: string;
  customer: string;
  company: string;
  type: string;
  text: string;
  owner: string;
  time: string;
  status: string;
};

type Dash = {
  leads: number;
  conversion: number;
  pipeline: number;
  openOpportunities: number;
  customers: number;
  sources: Array<{ name: string; value: number }>;
  stages: Array<{ label: string; count: number }>;
  months: Array<{ name: string; actual: number; expected: number }>;
  tasks: Task[];
  activities: Activity[];
};

export default function DashboardPage() {
  const { session } = useAuth();
  const [data, setData] = useState<Dash | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { on } = useRealtime();

  const isSales = session?.user.role === 'sales';
  const userId = session?.user.sub || session?.user.id;
  const parts = (session?.user.name || '').trim().split(/\s+/);
  const firstName = parts.slice(-1).join(' ');
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';

  const fetchDashboard = useCallback(() => {
    api<Dash>('/dashboard')
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    const handleRefresh = (event: any) => {
      if (!isSales) {
        fetchDashboard();
        return;
      }

      const payload = event.payload || {};
      if (payload.createdBy === userId || payload.userId === userId) {
        fetchDashboard();
      }
    };

    const unsubs = [
      on('task:created', handleRefresh),
      on('task:updated', handleRefresh),
      on('deal:created', handleRefresh),
      on('deal:stage-changed', handleRefresh),
      on('customer:created', handleRefresh),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [on, isSales, userId, fetchDashboard]);

  async function toggleTask(task: Task) {
    try {
      await api(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: task.done ? 'pending' : 'done' }),
      });
      fetchDashboard();
    } catch (err: any) {
      setError(err.message || 'Lỗi khi cập nhật công việc');
    }
  }

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">Đang tải không gian làm việc...</p>
        </div>
      </div>
    );
  }

  const tasks = data?.tasks || [];
  const doneTasks = tasks.filter((t) => t.done).length;

  const kpis = data ? [
    { 
      label: 'Khách hàng', 
      value: String(data.customers), 
      note: `${data.leads} đang là lead`, 
      icon: UsersRound, 
      tone: 'blue' 
    },
    { 
      label: 'Tỷ lệ hoạt động', 
      value: `${data.conversion}%`, 
      note: 'trên toàn bộ khách', 
      icon: TrendingUp, 
      tone: 'green' 
    },
    { 
      label: 'Pipeline đang mở', 
      value: data.pipeline >= 1_000_000_000 ? (data.pipeline / 1_000_000_000).toFixed(2) : String(Math.round(data.pipeline / 1_000_000)), 
      unit: data.pipeline >= 1_000_000_000 ? 'tỷ ₫' : 'tr ₫', 
      note: 'cơ hội chưa chốt', 
      icon: Wallet, 
      tone: 'violet' 
    },
    { 
      label: 'Cơ hội đang mở', 
      value: String(data.openOpportunities), 
      note: 'trong quy trình', 
      icon: Target, 
      tone: 'amber' 
    },
  ] : [];

  return (
    <div className="crm-dashboard animate-in fade-in duration-500">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight">
            {isSales ? 'Không gian làm việc' : 'Tổng quan Doanh nghiệp'}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {greeting}, <strong>{firstName}</strong> 👋 {isSales ? 'Đây là tiến độ bán hàng của bạn hôm nay.' : 'Đây là tình hình kinh doanh của công ty hôm nay.'}
          </p>
        </div>
        <Link 
          href="/reports" 
          className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium shadow-sm transition-colors hover:bg-accent"
        >
          <CalendarDays size={16} /> {isSales ? 'Báo cáo cá nhân' : 'Xem báo cáo'}
        </Link>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span className="mt-0.5">⚠️</span>
          <p className="font-medium">{error}</p>
        </div>
      )}

      <FollowUpPriorities />

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <TodayWidget tasks={tasks} onToggle={toggleTask} />
        <HotDealsWidget />
      </div>

      <div className="mb-7 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <article key={kpi.label} className={`kpi-card kpi-${kpi.tone} group relative overflow-hidden`}>
              <div className="relative z-10 flex items-center justify-between">
                <p className="text-[13px] font-semibold text-muted-foreground">{kpi.label}</p>
                <span className="kpi-icon transition-transform group-hover:scale-110"><Icon size={18} /></span>
              </div>
              <div className="relative z-10 mt-3 flex items-baseline gap-2">
                <span className="text-[32px] font-black leading-none">{kpi.value}</span>
                {kpi.unit && <span className="text-lg font-bold">{kpi.unit}</span>}
              </div>
              <p className="relative z-10 mt-5 text-[11px] font-medium text-muted-foreground">{kpi.note}</p>
              <div className="absolute -bottom-6 -right-6 size-24 rounded-full bg-current opacity-[0.03] transition-transform group-hover:scale-150" />
            </article>
          );
        })}
      </div>

      <div className="mb-7 grid gap-6 lg:grid-cols-2">
        <section className="data-panel rounded-2xl border-border/60">
          <h2 className="font-display text-[15px] font-bold">Lead theo nguồn</h2>
          <p className="mt-1 text-xs text-muted-foreground">Phân bổ khách hàng theo kênh tiếp cận</p>
          <div className="mt-4 h-[222px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.sources || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.5} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} dy={10} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.4 }} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                <Bar dataKey="value" name="Số lượng" fill="#A16207" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        
        <section className="data-panel rounded-2xl border-border/60">
          <h2 className="font-display text-[15px] font-bold">Giá trị theo tháng</h2>
          <p className="mt-1 text-xs text-muted-foreground">Triệu đồng: báo giá đã nhận và cơ hội tạo mới</p>
          <div className="mt-4 h-[222px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.months || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.5} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} dy={10} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.4 }} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                <Bar dataKey="actual" name="Đã nhận" fill="#A16207" radius={[6, 6, 0, 0]} maxBarSize={40} />
                <Bar dataKey="expected" name="Cơ hội mới" fill="#d6d3d1" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="mb-7 grid gap-6 xl:grid-cols-[1fr_1.85fr]">
        <section className="data-panel rounded-2xl border-border/60">
          <h2 className="font-display text-[15px] font-bold">Cơ hội theo giai đoạn</h2>
          <p className="mt-1 text-xs text-muted-foreground">{data?.openOpportunities || 0} cơ hội đang mở</p>
          <div className="relative h-[170px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data?.stages || []} dataKey="count" nameKey="label" innerRadius={52} outerRadius={74} stroke="none">
                  {(data?.stages || []).map((item, index) => (
                    <Cell key={item.label} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <strong className="text-2xl font-black">{(data?.stages || []).reduce((sum, item) => sum + item.count, 0)}</strong>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Cơ hội</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 text-[11px]">
            {(data?.stages || []).map((item, index) => (
              <span key={item.label} className="flex items-center justify-between gap-2">
                <span className="legend-key">
                  <i className={`stage-dot-${index % 6}`} />
                  <span className="font-medium text-muted-foreground">{item.label}</span>
                </span>
                <strong className="text-foreground">{item.count}</strong>
              </span>
            ))}
          </div>
        </section>

        <section className="data-panel rounded-2xl border-border/60">
          <div className="mb-6 flex items-start justify-between">
            <div>
              <h2 className="font-display text-[15px] font-bold">Công việc hôm nay</h2>
              <p className="mt-1 text-xs text-muted-foreground">{doneTasks}/{tasks.length} công việc đã hoàn thành</p>
            </div>
            <Link href="/tasks" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Xem tất cả <ArrowRight size={12} />
            </Link>
          </div>
          <div className="space-y-1">
            {tasks.map((task) => (
              <div key={task.id} className="task-row group flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/30">
                <input 
                  type="checkbox" 
                  className="task-check size-4 cursor-pointer accent-primary" 
                  checked={task.done} 
                  onChange={() => toggleTask(task)} 
                />
                <div className="min-w-0 flex-1 cursor-pointer" onClick={() => toggleTask(task)}>
                  <p className={task.done ? 'truncate text-[13px] font-medium text-muted-foreground line-through' : 'truncate text-[13px] font-semibold'}>
                    {task.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{task.customer}</p>
                </div>
                <span className={`priority-badge px-2 py-1 text-[10px] rounded-md font-bold ${task.priority === 'Cao' ? 'bg-red-50 text-red-600' : task.priority === 'Thấp' ? 'bg-green-50 text-green-600' : 'bg-amber-50 text-amber-600'}`}>
                  {task.priority}
                </span>
                <span className="w-10 text-right text-[11px] font-medium text-muted-foreground">{task.time}</span>
              </div>
            ))}
            {tasks.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">Tuyệt vời! Bạn không có công việc nào tồn đọng.</p>
            )}
          </div>
        </section>
      </div>

      <section className="data-panel rounded-2xl border-border/60">
        <h2 className="font-display text-[15px] font-bold mb-4">Hoạt động gần đây</h2>
        <div className="overflow-x-auto">
          <table className="crm-table w-full text-sm text-left">
            <thead className="border-b border-border bg-muted/20 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Khách hàng</th>
                <th className="px-4 py-3 font-semibold">Hoạt động</th>
                <th className="px-4 py-3 font-semibold">Nhân viên</th>
                <th className="px-4 py-3 font-semibold">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {(data?.activities || []).map((item, index) => (
                <tr key={item.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className={`avatar-initials avatar-tone-${index % 4} inline-flex size-8 items-center justify-center rounded-full text-xs font-bold shadow-sm`}>
                        {initials(item.customer)}
                      </span>
                      <span className="font-semibold text-foreground">{item.customer}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{item.type}</div>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{item.text}</span>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">{item.owner}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{item.time}</td>
                </tr>
              ))}
              {(!data?.activities || data.activities.length === 0) && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground">Chưa có hoạt động nào.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="mt-7 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
        <span>© 2026 B-ACE. Đồng hành cùng doanh nghiệp Việt.</span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-green-500 animate-pulse" /> 
          <Check size={12} /> Dữ liệu được đồng bộ thời gian thực
        </span>
      </footer>
    </div>
  );
}
