'use client';

import { useState, useEffect, useMemo } from 'react';
import { CheckCircle2, Circle, Clock, AlertCircle, Plus, Search, LayoutList, CalendarDays, Link as LinkIcon, User, Loader2 } from 'lucide-react';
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
  const [activeTab, setActiveTab] = useState<'all' | 'my' | 'overdue'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const today = new Date().toISOString().split('T')[0];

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
      if (searchTerm && !task.title.toLowerCase().includes(searchTerm.toLowerCase())) return false;
      
      if (activeTab === 'my') {
        return task.assignedTo === currentUserId;
      }
      if (activeTab === 'overdue') {
        return task.status === 'pending' && task.dueDate && task.dueDate < today;
      }
      return true;
    });
  }, [tasks, searchTerm, activeTab, today, currentUserId]);

  const groupedTasks = useMemo(() => {
    const pending = filteredTasks.filter(t => t.status === 'pending');
    const done = filteredTasks.filter(t => t.status === 'done');

    const overdue = pending.filter(t => t.dueDate && t.dueDate < today);
    const todayTasks = pending.filter(t => t.dueDate === today);
    const upcoming = pending.filter(t => !t.dueDate || t.dueDate > today);

    return { overdue, todayTasks, upcoming, done };
  }, [filteredTasks, today]);

  const getPriorityStyles = (priority: string) => {
    switch (priority) {
      case 'high': return { border: 'border-l-red-500', bg: 'bg-red-50 text-red-700' };
      case 'medium': return { border: 'border-l-amber-500', bg: 'bg-amber-50 text-amber-700' };
      default: return { border: 'border-l-emerald-500', bg: 'bg-emerald-50 text-emerald-700' };
    }
  };

  const renderTaskItem = (task: Task) => {
    const priorityStyle = getPriorityStyles(task.priority);
    const isOverdue = task.status === 'pending' && task.dueDate && task.dueDate < today;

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
            {task.relatedName && (
              <Link href={`/${task.relatedType}s/${task.relatedId}`} className="flex items-center gap-1.5 text-primary hover:bg-primary/5 px-2 py-1 rounded-md transition-colors">
                <LinkIcon size={13} /> {task.relatedName}
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-64px)] w-full flex-col overflow-hidden bg-muted/20">
      
      <div className="bg-background px-6 py-5 border-b border-border/60 shadow-sm z-10">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="font-display text-2xl font-black tracking-tight text-foreground">Công việc</h1>
            <p className="mt-1 text-sm font-medium text-muted-foreground">Quản lý nhiệm vụ và theo dõi tiến độ làm việc.</p>
          </div>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground shadow-md transition-all hover:scale-105 hover:bg-primary/90 hover:shadow-lg"
          >
            <Plus size={18} /> Thêm công việc
          </button>
        </div>
        
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1 border border-border/50">
            <button onClick={() => setActiveTab('all')} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all ${activeTab === 'all' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'}`}>
              <LayoutList size={16} /> Tất cả
            </button>
            <button onClick={() => setActiveTab('my')} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all ${activeTab === 'my' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'}`}>
              <User size={16} /> Của tôi
            </button>
            <button onClick={() => setActiveTab('overdue')} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all ${activeTab === 'overdue' ? 'bg-red-50 shadow-sm text-red-600' : 'text-muted-foreground hover:bg-background/50 hover:text-red-500'}`}>
              <AlertCircle size={16} /> Quá hạn
            </button>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Tìm kiếm công việc..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 w-full rounded-xl border border-border/60 bg-background pl-10 pr-4 text-sm font-medium outline-none transition-shadow focus:ring-2 focus:ring-primary/20 shadow-sm"
            />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 subtle-scrollbar">
        <div className="mx-auto max-w-4xl space-y-8">
          
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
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