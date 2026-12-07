'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/auth';
import { compactMoney, exportToExcel } from '@/lib/utils';
import { Target, TrendingUp, TrendingDown, Users, Wallet, Filter, Award, Trophy, Download, AlertCircle, BarChart3 } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, AreaChart, Area, XAxis, YAxis, CartesianGrid, BarChart, Bar } from 'recharts';

// === TYPE CŨ ===
type ReportData = {
  summary: { totalWonRevenue: number; revenueGrowth: number; wonCount: number; lostCount: number; winRate: number };
  topCustomers: Array<{ name: string; total: number }>;
  topSales: Array<{ name: string; total: number }>;
  funnel: Array<{ name: string; count: number; color: string }>;
  topLostReasons: Array<{ reason: string; count: number }>;
  trendData: Array<{ date: string; revenue: number }>;
};

// === TYPE MỚI CHO BÁO CÁO THÁNG ===
type MonthlyData = {
  year: number;
  data: Array<{ month: number; label: string; revenue: number; deals: number }>;
  totalRevenue: number;
  totalDeals: number;
};

const COLORS = ['#10b981', '#ef4444'];
const RANK_COLORS = ['text-amber-500', 'text-slate-400', 'text-amber-700'];

export default function ReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [monthlyData, setMonthlyData] = useState<MonthlyData | null>(null); // <-- STATE MỚI
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year'>('month');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    setLoading(true);
    // Gọi đồng thời 2 API: báo cáo tổng hợp và báo cáo theo tháng
    Promise.all([
      api<ReportData>(`/dashboard/reports?period=${period}`),
      api<MonthlyData>('/dashboard/monthly-report')
    ])
      .then(([report, monthly]) => {
        setData(report);
        setMonthlyData(monthly);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [period]);

  const handleExport = async () => {
    if (!data) return;
    setIsExporting(true);
    try {
      const exportData = data.topSales.map((sale, idx) => ({
        'Hạng': idx + 1,
        'Nhân viên': sale.name,
        'Doanh thu (VNĐ)': sale.total
      }));
      await exportToExcel(`bao-cao-kinh-doanh-${period}`, exportData, [
        { key: 'Hạng', label: 'Hạng' },
        { key: 'Nhân viên', label: 'Nhân viên' },
        { key: 'Doanh thu (VNĐ)', label: 'Doanh thu (VNĐ)' }
      ]);
    } catch (err) {
      console.error(err);
    } finally {
      setIsExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">Đang kết xuất dữ liệu...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const winLossData = [
    { name: 'Thắng', value: data.summary.wonCount },
    { name: 'Thua', value: data.summary.lostCount },
  ];

  const maxSalesRevenue = Math.max(...data.topSales.map(s => s.total), 1);
  const isGrowthPositive = data.summary.revenueGrowth >= 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Business Analytics</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Báo cáo hiệu suất bán hàng & dự báo doanh thu.</p>
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            onClick={handleExport} 
            disabled={isExporting}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-input bg-background px-4 text-sm font-semibold shadow-sm hover:bg-accent disabled:opacity-50"
          >
            <Download size={16} /> {isExporting ? 'Đang xuất...' : 'Xuất báo cáo'}
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1 shadow-sm">
            <div className="px-3 text-muted-foreground"><Filter size={16} /></div>
            <button onClick={() => setPeriod('month')} className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-all ${period === 'month' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:bg-background/50'}`}>Tháng</button>
            <button onClick={() => setPeriod('quarter')} className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-all ${period === 'quarter' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:bg-background/50'}`}>Quý</button>
            <button onClick={() => setPeriod('year')} className={`rounded-lg px-4 py-1.5 text-xs font-bold transition-all ${period === 'year' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:bg-background/50'}`}>Năm</button>
          </div>
        </div>
      </div>

      {/* TOP CARDS */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-card to-green-50/30 p-5 shadow-sm transition-all hover:shadow-md dark:to-green-900/10">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-green-100 text-green-600 shadow-sm">
              <Wallet size={20} />
            </div>
            <span className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${isGrowthPositive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {isGrowthPositive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              {Math.abs(data.summary.revenueGrowth)}%
            </span>
          </div>
          <div className="mt-4">
            <p className="text-sm font-semibold text-muted-foreground">Doanh thu thực tế</p>
            <p className="mt-1 text-3xl font-black tracking-tight text-green-600">{compactMoney(data.summary.totalWonRevenue)}</p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-card to-blue-50/30 p-5 shadow-sm transition-all hover:shadow-md dark:to-blue-900/10">
          <div className="flex items-center justify-between">
            <div className="flex size-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600 shadow-sm">
              <Target size={20} />
            </div>
            <span className="rounded-full bg-blue-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700">Win Rate</span>
          </div>
          <div className="mt-4">
            <p className="text-sm font-semibold text-muted-foreground">Tỷ lệ chốt</p>
            <p className="mt-1 text-3xl font-black tracking-tight text-blue-600">{data.summary.winRate}%</p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card p-5 shadow-sm transition-all hover:shadow-md">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 shadow-sm">
              <TrendingUp size={20} />
            </div>
            <p className="text-sm font-semibold text-muted-foreground">Deal đã thắng</p>
          </div>
          <p className="mt-4 text-3xl font-black tracking-tight">{data.summary.wonCount}</p>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card p-5 shadow-sm transition-all hover:shadow-md">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-red-100 text-red-600 shadow-sm">
              <Users size={20} />
            </div>
            <p className="text-sm font-semibold text-muted-foreground">Deal đã thua</p>
          </div>
          <p className="mt-4 text-3xl font-black tracking-tight text-red-600">{data.summary.lostCount}</p>
        </div>
      </div>

      {/* BIỂU ĐỒ XU HƯỚNG & LÝ DO MẤT KHÁCH */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm lg:col-span-2">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp size={18} className="text-primary" />
              <h2 className="text-base font-bold">Xu hướng doanh thu</h2>
            </div>
            <p className="text-xs font-medium text-muted-foreground">7 ngày gần nhất</p>
          </div>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trendData} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C9A961" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#C9A961" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.5} />
                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} tickFormatter={(val) => compactMoney(val)} width={80} />
                <Tooltip 
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                  formatter={(value: number) => [compactMoney(value), 'Doanh thu']}
                />
                <Area type="monotone" dataKey="revenue" stroke="#C9A961" strokeWidth={3} fillOpacity={1} fill="url(#colorRevenue)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm lg:col-span-1">
          <div className="mb-2 flex items-center gap-2">
            <AlertCircle size={18} className="text-red-500" />
            <h2 className="text-base font-bold">Lý do mất khách</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-4">Top lý do deal bị từ chối.</p>
          
          <div className="flex-1 space-y-4">
            {data.topLostReasons.map((reason, idx) => (
              <div key={idx} className="group">
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">{reason.reason}</span>
                  <span className="font-bold text-red-600">{reason.count} deal</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted/50">
                  <div 
                    className="h-full rounded-full bg-red-400/80 transition-all group-hover:bg-red-500" 
                    style={{ width: `${(reason.count / Math.max(...data.topLostReasons.map(r => r.count), 1)) * 100}%` }}
                  />
                </div>
              </div>
            ))}
            {data.topLostReasons.length === 0 && (
              <p className="text-center text-sm text-muted-foreground pt-10">Tuyệt vời! Không có deal nào bị thua.</p>
            )}
          </div>
        </div>
      </div>

      {/* === BIỂU ĐỒ BÁO CÁO THÁNG MỚI === */}
      {monthlyData && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              <h2 className="text-base font-bold">Doanh thu theo tháng (Năm {monthlyData.year})</h2>
            </div>
            <p className="text-xs font-medium text-muted-foreground">Tổng: {compactMoney(monthlyData.totalRevenue)}</p>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData.data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.5} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} tickFormatter={(val) => compactMoney(val)} width={80} />
                <Tooltip 
                  cursor={{ fill: 'var(--muted)' }}
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                  formatter={(value: number) => [compactMoney(value), 'Doanh thu']}
                />
                <Bar dataKey="revenue" fill="#C9A961" radius={[4, 4, 0, 0]} maxBarSize={50} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      {/* ================================== */}

      {/* PHỄU BÁN HÀNG & BẢNG VÀNG NHÂN VIÊN */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="mb-6 flex items-center gap-2">
            <Target size={18} className="text-primary" />
            <h2 className="text-base font-bold">Phễu Bán hàng</h2>
          </div>
          <div className="space-y-3">
            {data.funnel.map((stage, index) => {
              const prevCount = index > 0 ? data.funnel[index - 1].count : stage.count;
              const dropOff = prevCount > 0 && index > 0 ? Math.round(((prevCount - stage.count) / prevCount) * 100) : 0;
              const widthPct = Math.max((stage.count / Math.max(...data.funnel.map(f => f.count), 1)) * 100, 5);

              return (
                <div key={stage.name} className="group relative">
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-md bg-muted text-xs font-bold text-muted-foreground">{index + 1}</span>
                      <span className="font-semibold text-foreground">{stage.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {index > 0 && dropOff > 0 && <span className="text-[10px] font-bold text-red-500 bg-red-50 px-1.5 py-0.5 rounded">-{dropOff}%</span>}
                      <span className="font-bold">{stage.count}</span>
                    </div>
                  </div>
                  <div className="h-7 w-full overflow-hidden rounded-lg bg-muted/30 relative flex items-center px-3">
                    <div className="absolute inset-y-0 left-0 rounded-lg opacity-20" style={{ backgroundColor: stage.color, width: `${widthPct}%` }} />
                    <div className="absolute inset-y-0 left-0 rounded-lg opacity-80" style={{ backgroundColor: stage.color, width: '4px' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex flex-col">
          <div className="border-b border-border bg-muted/10 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy size={18} className="text-amber-500" />
              <h2 className="text-base font-bold">Bảng vàng Nhân viên</h2>
            </div>
          </div>
          <div className="flex-1">
            <table className="w-full text-sm text-left">
              <tbody className="divide-y divide-border/50">
                {data.topSales.map((sale, index) => (
                  <tr key={sale.name} className="hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-4 w-16">
                      <div className={`flex size-8 items-center justify-center rounded-full bg-muted/50 font-black ${RANK_COLORS[index] || 'text-muted-foreground'}`}>
                        {index === 0 ? <Award size={16} /> : `#${index + 1}`}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-semibold text-foreground">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary text-sm font-bold">
                          {sale.name.charAt(0)}
                        </div>
                        {sale.name}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <p className="font-bold text-green-600">{compactMoney(sale.total)}</p>
                      <div className="mt-1 ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-green-500 rounded-full" style={{ width: `${(sale.total / maxSalesRevenue) * 100}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
