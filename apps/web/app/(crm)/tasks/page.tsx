'use client';

import { useState, useEffect, useMemo } from 'react';
import { AlertCircle, CalendarDays, CheckCircle2, Circle, Clock, Download, Link as LinkIcon, ListTodo, Loader2, Plus, Search, User } from 'lucide-react';
import { api, useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import Link from 'next/link';

type Task = {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'done';
  assignedTo?: string;
  assigneeName?: string;
  relatedName?: string;
  customer?: string;
  relatedType?: string;
  relatedId?: string;
};

type UserType = {
  id: string;
  name: string;
  email: string;
};

export default function TasksPage() {
  const { session } = useAuth();
  const currentUserId = session?.user.sub || session?.user.id;

  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserType[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'my' | 'today' | 'this-week' | 'overdue' | 'upcoming' | 'done'>('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [sortMode, setSortMode] = useState<'due' | 'priority' | 'title'>('due');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const today = new Date().toISOString().split('T')[0];
  const weekEnd = new Date(`${today}T00:00:00Z`);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const weekEndDate = weekEnd.toISOString().slice(0, 10);
  const openTasks = tasks.filter((task) => task.status !== 'done');
  const overdueCount = openTasks.filter((task) => task.dueDate && task.dueDate.slice(0, 10) < today).length;
  const todayCount = openTasks.filter((task) => task.dueDate?.slice(0, 10) === today).length;
  const doneCount = tasks.filter((task) => task.status === 'done').length;

  const fetchTasks = () => {
    setLoading(true);
    api<any>('/tasks')
      .then((res) => {
        const data = Array.isArray(res) ? res : res?.data || [];
        setTasks(data);
      })
      .catch((err) => toast.error('Lỗi khi tải danh sách công việc'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTasks();
    api<any>('/users')
      .then((res) => {
        const data = Array.isArray(res) ? res : res?.data || [];
        setUsers(data);
      })
      .catch(() => toast.error('Lỗi khi tải danh sách nhân viên'));
  }, []);

  async function toggleTask(id: string, currentStatus: string) {
    const newStatus = currentStatus === 'done' ? 'pending' : 'done';
    setTasks(prev => prev.map(t => t.id === id ? { ...t, status: newStatus as any } : t));
    
    try {
      await api(`/tasks/${id}`, { 
        method: 'PATCH', 
        body: JSON.stringify({ status: newStatus }) 
      });
    } catch {
      toast.error('Lỗi khi cập nhật công việc');
      setTasks(prev => prev.map(t => t.id === id ? { ...t, status: currentStatus as any } : t));
    }
  }

  async function handleAddTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    
    const assignedToValue = String(data.get('assignedTo') || '');

    const payload = {
      title: String(data.get('title') || ''),
      description: String(data.get('description') || '').trim() || undefined,
      priority: String(data.get('priority') || 'medium'),
      dueDate: String(data.get('dueDate') || '') || undefined,
      assignedTo: assignedToValue || currentUserId,
    };

    if (!payload.title.trim()) return;

    try {
      setIsSubmitting(true);
      await api('/tasks', { method: 'POST', body: JSON.stringify(payload) });
      toast.success('Đã thêm công việc mới');
      setIsModalOpen(false);
      fetchTasks();
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi thêm công việc');
    } finally {
      setIsSubmitting(false);
    }
  }

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const search = searchTerm.trim().toLowerCase();
      if (search && ![task.title, task.description, task.assigneeName, task.relatedName, task.customer]
        .some((value) => value?.toLowerCase().includes(search))) return false;
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (assigneeFilter === 'mine' && task.assignedTo !== currentUserId) return false;
      if (assigneeFilter === 'unassigned' && task.assignedTo) return false;
      if (assigneeFilter !== 'all' && assigneeFilter !== 'mine' && assigneeFilter !== 'unassigned' && task.assignedTo !== assigneeFilter) return false;
      
      if (activeTab === 'my') {
        return task.assignedTo === currentUserId;
      }
      if (activeTab === 'overdue') {
        return task.status !== 'done' && task.dueDate && task.dueDate.slice(0, 10) < today;
      }
      if (activeTab === 'today') return task.status !== 'done' && task.dueDate?.slice(0, 10) === today;
      if (activeTab === 'this-week') {
        const due = task.dueDate?.slice(0, 10);
        return task.status !== 'done' && !!due && due >= today && due <= weekEndDate;
      }
      if (activeTab === 'upcoming') return task.status !== 'done' && (!task.dueDate || task.dueDate.slice(0, 10) > today);
      if (activeTab === 'done') return task.status === 'done';
      return true;
    });
  }, [tasks, searchTerm, activeTab, today, currentUserId, priorityFilter, assigneeFilter]);

  const groupedTasks = useMemo(() => {
    const pending = filteredTasks.filter(t => t.status === 'pending');
    const done = filteredTasks.filter(t => t.status === 'done');

    const overdue = pending.filter(t => t.dueDate && t.dueDate.slice(0, 10) < today);
    const todayTasks = pending.filter(t => t.dueDate?.slice(0, 10) === today);
    const upcoming = pending.filter(t => !t.dueDate || t.dueDate.slice(0, 10) > today);

    const sortTasks = (items: Task[]) => [...items].sort((a, b) => {
      if (sortMode === 'title') return a.title.localeCompare(b.title, 'vi');
      if (sortMode === 'priority') {
        const rank = { high: 0, medium: 1, low: 2 };
        return rank[a.priority] - rank[b.priority] || (a.dueDate || '').localeCompare(b.dueDate || '');
      }
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });

    return { overdue: sortTasks(overdue), todayTasks: sortTasks(todayTasks), upcoming: sortTasks(upcoming), done: sortTasks(done) };
  }, [filteredTasks, today, sortMode]);

  function exportVisibleTasks() {
    const csvCell = (value: unknown) => {
      const text = String(value ?? '').replace(/[\r\n]+/g, ' ');
      const safe = /^[=+@-]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      ['Tiêu đề', 'Mô tả', 'Trạng thái', 'Ưu tiên', 'Hạn xử lý', 'Người phụ trách', 'Khách hàng'],
      ...filteredTasks.map((task) => [task.title, task.description, task.status, task.priority, task.dueDate, task.assigneeName, task.customer || task.relatedName]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `cong-viec-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${filteredTasks.length} công việc đang lọc`);
  }

  const getPriorityStyles = (priority: string) => {
    switch (priority) {
      case 'high': return { border: 'border-l-red-500', bg: 'bg-red-50 text-red-700' };
      case 'medium': return { border: 'border-l-amber-500', bg: 'bg-amber-50 text-amber-700' };
      default: return { border: 'border-l-emerald-500', bg: 'bg-emerald-50 text-emerald-700' };
    }
  };

  const renderTaskItem = (task: Task) => {
    const priorityStyle = getPriorityStyles(task.priority);
    const isOverdue = task.status !== 'done' && task.dueDate && task.dueDate.slice(0, 10) < today;

    return (
      <div 
        key={task.id} 
        className={`group flex items-start gap-4 rounded-xl border border-border/60 bg-card p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md border-l-4 ${priorityStyle.border} ${task.status === 'done' ? 'opacity-50 grayscale bg-muted/10' : ''}`}
      >
        <button 
          onClick={() => toggleTask(task.id, task.status)} 
          className="mt-0.5 shrink-0 text-muted-foreground transition-all hover:scale-110 hover:text-primary"
        >
          {task.status === 'done' ? (
            <CheckCircle2 size={22} className="text-green-500" />
          ) : (
            <Circle size={22} className="opacity-40 group-hover:opacity-100" />
          )}
        </button>
        
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-4">
            <p className={`text-[15px] font-bold leading-tight ${task.status === 'done' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
              {task.title}
            </p>
            <span className={`shrink-0 rounded-md px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${priorityStyle.bg}`}>
              {task.priority === 'high' ? 'Cao' : task.priority === 'medium' ? 'Trung bình' : 'Thấp'}
            </span>
          </div>
          
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground font-medium">
            {task.dueDate && (
              <span className={`flex items-center gap-1.5 ${isOverdue ? 'text-red-500 bg-red-50 px-2 py-1 rounded-md -ml-2' : ''}`}>
                <Clock size={14} /> {new Date(task.dueDate).toLocaleDateString('vi-VN')}
                {isOverdue && <span className="text-[10px] font-bold uppercase ml-1">(Quá hạn)</span>}
              </span>
            )}
            {task.assigneeName && (
              <span className="flex items-center gap-1.5">
                <div className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-bold text-primary">
                  {task.assigneeName.charAt(0)}
                </div>
                {task.assigneeName}
              </span>
            )}
            {task.relatedType === 'customer' && task.relatedId && task.customer && task.customer !== 'Nội bộ' && (
              <Link href={`/customers/${task.relatedId}`} className="flex items-center gap-1.5 text-primary hover:bg-primary/5 px-2 py-1 rounded-md transition-colors">
                <LinkIcon size={13} /> {task.customer}
              </Link>
            )}
          </div>
          {task.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted-foreground">{task.description}</p>}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full space-y-6">
      
      <div className="rounded-2xl border border-border bg-card px-6 py-6 shadow-sm">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><ListTodo size={22} /></span>
              <div>
                <h1 className="font-display text-2xl font-black tracking-tight text-foreground">Công việc</h1>
                <p className="mt-1 text-sm font-medium text-muted-foreground">Theo dõi ưu tiên, hạn xử lý và tiến độ của cả nhóm.</p>
              </div>
            </div>
          </div>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground shadow-md transition-all hover:scale-105 hover:bg-primary/90 hover:shadow-lg"
          >
            <Plus size={18} /> Thêm công việc
          </button>
        </div>
        
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border/60 bg-muted/50 p-1">
            {([
              ['all', 'Tất cả', tasks.length],
              ['my', 'Của tôi', tasks.filter((task) => task.assignedTo === currentUserId).length],
              ['today', 'Hôm nay', todayCount],
              ['this-week', '7 ngày tới', openTasks.filter((task) => {
                const due = task.dueDate?.slice(0, 10);
                return !!due && due >= today && due <= weekEndDate;
              }).length],
              ['overdue', 'Quá hạn', overdueCount],
              ['upcoming', 'Sắp tới', openTasks.length - todayCount - overdueCount],
              ['done', 'Hoàn thành', doneCount],
            ] as const).map(([key, label, count]) => (
              <button key={key} onClick={() => setActiveTab(key)} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-all ${activeTab === key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'}`}>
                {label}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${activeTab === key ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{count}</span>
              </button>
            ))}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
          <div className="relative min-w-[220px] flex-1 md:w-72 md:flex-none">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Tìm theo tiêu đề, mô tả hoặc người phụ trách..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 w-full rounded-xl border border-border/60 bg-background pl-10 pr-4 text-sm font-medium outline-none transition-shadow focus:ring-2 focus:ring-primary/20 shadow-sm"
            />
          </div>
          <select aria-label="Lọc độ ưu tiên" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm">
            <option value="all">Mọi mức ưu tiên</option><option value="high">Ưu tiên cao</option><option value="medium">Ưu tiên trung bình</option><option value="low">Ưu tiên thấp</option>
          </select>
          <select aria-label="Lọc người phụ trách" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)} className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm">
            <option value="all">Mọi người phụ trách</option><option value="mine">Việc của tôi</option>
            <option value="unassigned">Chưa phân công</option>
            {users.filter((person) => person.id !== currentUserId).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <select aria-label="Sắp xếp công việc" value={sortMode} onChange={(event) => setSortMode(event.target.value as typeof sortMode)} className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm">
            <option value="due">Hạn gần nhất</option><option value="priority">Ưu tiên cao trước</option><option value="title">Tên A–Z</option>
          </select>
          <button type="button" onClick={exportVisibleTasks} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border/60 bg-background px-3 text-sm font-semibold hover:bg-muted"><Download size={15} /> Xuất CSV</button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Cần xử lý', value: openTasks.length, note: 'Công việc chưa hoàn tất', icon: ListTodo, tone: 'text-primary bg-primary/10' },
          { label: 'Hôm nay', value: todayCount, note: 'Đến hạn trong ngày', icon: CalendarDays, tone: 'text-amber-700 bg-amber-100' },
          { label: 'Quá hạn', value: overdueCount, note: 'Cần ưu tiên xử lý', icon: AlertCircle, tone: 'text-red-700 bg-red-100' },
          { label: 'Hoàn thành', value: doneCount, note: 'Đã đóng công việc', icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-100' },
        ].map(({ label, value, note, icon: Icon, tone }) => (
          <button key={label} type="button" onClick={() => setActiveTab(label === 'Hôm nay' ? 'today' : label === 'Quá hạn' ? 'overdue' : label === 'Hoàn thành' ? 'done' : 'all')} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={20} /></span>
            <span className="min-w-0"><span className="block text-2xl font-bold leading-none">{value}</span><span className="mt-1.5 block text-sm font-semibold">{label}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{note}</span></span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card py-20">
              <Loader2 size={32} className="animate-spin text-primary mb-4" />
              <p className="text-sm font-medium text-muted-foreground">Đang tải danh sách công việc...</p>
            </div>
          ) : (
            <>
              {groupedTasks.overdue.length > 0 && (
                <div className="animate-in fade-in slide-in-from-bottom-2">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-red-600 bg-red-50 w-fit px-3 py-1.5 rounded-lg">
                    <AlertCircle size={16} /> QUÁ HẠN ({groupedTasks.overdue.length})
                  </h2>
                  <div className="space-y-3">{groupedTasks.overdue.map(renderTaskItem)}</div>
                </div>
              )}

              {groupedTasks.todayTasks.length > 0 && (
                <div className="animate-in fade-in slide-in-from-bottom-2">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-amber-600 bg-amber-50 w-fit px-3 py-1.5 rounded-lg">
                    <CalendarDays size={16} /> HÔM NAY ({groupedTasks.todayTasks.length})
                  </h2>
                  <div className="space-y-3">{groupedTasks.todayTasks.map(renderTaskItem)}</div>
                </div>
              )}

              {groupedTasks.upcoming.length > 0 && (
                <div className="animate-in fade-in slide-in-from-bottom-2">
                  <h2 className="mb-3 text-sm font-bold text-foreground">Sắp tới</h2>
                  <div className="space-y-3">{groupedTasks.upcoming.map(renderTaskItem)}</div>
                </div>
              )}

              {groupedTasks.done.length > 0 && (
                <div className="animate-in fade-in slide-in-from-bottom-2">
                  <h2 className="mb-3 text-sm font-bold text-muted-foreground">Đã hoàn thành</h2>
                  <div className="space-y-3">{groupedTasks.done.map(renderTaskItem)}</div>
                </div>
              )}

              {!loading && filteredTasks.length === 0 && (
                <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border/60 py-24 bg-background/50">
                  <div className="flex size-20 items-center justify-center rounded-full bg-muted/50 mb-5">
                    <CheckCircle2 size={40} className="text-muted-foreground/40" />
                  </div>
                  <h3 className="text-lg font-bold text-foreground">Tuyệt vời! Không có công việc nào.</h3>
                  <p className="mt-1 text-sm font-medium text-muted-foreground">Bạn đã hoàn thành xuất sắc mọi nhiệm vụ được giao.</p>
                </div>
              )}
            </>
          )}
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Tiến độ tổng thể</h2>
              <span className="text-sm font-bold text-primary">{tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0}%</span>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${tasks.length ? (doneCount / tasks.length) * 100 : 0}%` }} /></div>
            <p className="mt-3 text-sm text-muted-foreground">{doneCount} trên {tasks.length} công việc đã hoàn tất.</p>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="font-semibold">Ưu tiên xử lý</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-red-500" />Cao</span><strong>{openTasks.filter((task) => task.priority === 'high').length}</strong></div>
              <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-amber-500" />Trung bình</span><strong>{openTasks.filter((task) => task.priority === 'medium').length}</strong></div>
              <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-emerald-500" />Thấp</span><strong>{openTasks.filter((task) => task.priority === 'low').length}</strong></div>
            </div>
          </section>

          <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
            <h2 className="font-semibold">Giữ nhịp chăm sóc khách hàng</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Tạo nhắc việc có người phụ trách và hạn xử lý để không bỏ lỡ cuộc gọi, cuộc hẹn hay bước theo dõi tiếp theo.</p>
            <button type="button" onClick={() => setIsModalOpen(true)} className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"><Plus size={16} />Tạo nhắc việc</button>
          </section>
        </aside>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setIsModalOpen(false)} />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <h2 className="text-xl font-black font-display">Thêm công việc mới</h2>
            
            <form onSubmit={handleAddTask} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Tiêu đề công việc *</label>
                <input 
                  name="title"
                  required
                  autoFocus
                  className="h-11 w-full rounded-xl border border-input bg-background px-4 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/20" 
                  placeholder="VD: Gọi điện tư vấn khách hàng..." 
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Mô tả / ghi chú</label>
                <textarea
                  name="description"
                  rows={3}
                  maxLength={2000}
                  className="w-full resize-y rounded-xl border border-input bg-background px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                  placeholder="Ghi rõ nội dung cần trao đổi hoặc bước tiếp theo..."
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Người phụ trách</label>
                <select 
                  name="assignedTo" 
                  defaultValue={currentUserId}
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">-- Tự phân công cho tôi --</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Độ ưu tiên</label>
                  <select 
                    name="priority" 
                    defaultValue="medium" 
                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="low">Thấp</option>
                    <option value="medium">Trung bình</option>
                    <option value="high">Cao</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Hạn chót</label>
                  <input name="dueDate" type="date" className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/20" />
                </div>
              </div>
              
              <div className="flex justify-end gap-3 pt-5 mt-2">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)} 
                  className="h-10 rounded-xl px-5 text-sm font-bold text-muted-foreground hover:bg-muted"
                >
                  Hủy bỏ
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="h-10 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground shadow-md hover:bg-primary/90 disabled:opacity-50 flex items-center gap-2"
                >
                  {isSubmitting && <Loader2 size={16} className="animate-spin" />}
                  Lưu công việc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
