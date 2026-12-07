'use client';

import { useEffect, useState, useMemo } from 'react';
import { api } from '@/lib/auth';
import { type TaskRow } from '@/lib/crm';
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, Clock, CheckCircle2, X, User } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';

const WEEK = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];

export default function CalendarPage() {
  const { session } = useAuth();
  const currentUserId = session?.user.sub || session?.user.id;

  const [currentDate, setCurrentDate] = useState(new Date());
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [selectedDay, setSelectedDay] = useState<{ date: Date, tasks: TaskRow[] } | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [filterMyTasks, setFilterMyTasks] = useState(false);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const fetchTasks = () => {
    api<TaskRow[]>('/tasks').then(setTasks).catch(() => setTasks([]));
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
  const goToToday = () => setCurrentDate(new Date());

  const displayTasks = useMemo(() => {
    if (!filterMyTasks) return tasks;
    return tasks.filter(t => t.assignedTo === currentUserId);
  }, [tasks, filterMyTasks, currentUserId]);

  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    const result = [];
    for (let i = 0; i < startOffset; i++) {
      result.push(null);
    }
    for (let i = 1; i <= daysInMonth; i++) {
      result.push(new Date(year, month, i));
    }
    
    const remainder = result.length % 7;
    if (remainder !== 0) {
      for (let i = 0; i < 7 - remainder; i++) {
        result.push(null);
      }
    }
    return result;
  }, [year, month]);

  const eventsByDay = useMemo(() => {
    const map: Record<string, TaskRow[]> = {};
    for (const task of displayTasks) {
      if (!task.dueDate) continue;
      const d = new Date(task.dueDate);
      if (d.getFullYear() !== year || d.getMonth() !== month) continue;
      const key = d.getDate().toString();
      map[key] = [...(map[key] || []), task];
    }
    return map;
  }, [displayTasks, year, month]);

  const today = new Date();
  const isToday = (date: Date) => 
    date.getDate() === today.getDate() && 
    date.getMonth() === today.getMonth() && 
    date.getFullYear() === today.getFullYear();

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim() || !selectedDay) return;

    try {
      setIsSubmitting(true);
      const dueDate = new Date(selectedDay.date);
      dueDate.setHours(17, 0, 0, 0);
      
      await api('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          dueDate: dueDate.toISOString(),
          priority: 'medium',
          assignedTo: currentUserId,
        })
      });
      
      toast.success('Đã thêm công việc');
      setNewTaskTitle('');
      setIsAdding(false);
      
      const fresh = await api<TaskRow[]>('/tasks');
      setTasks(fresh);
      
      const updatedTasks = fresh.filter(t => t.dueDate && new Date(t.dueDate).getDate() === selectedDay.date.getDate());
      setSelectedDay({ ...selectedDay, tasks: updatedTasks });
    } catch (err: any) {
      toast.error('Lỗi khi thêm công việc');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6 animate-in fade-in duration-500">
      
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="font-display text-3xl font-black tracking-tight">Lịch làm việc</h1>
          <p className="mt-1.5 text-sm font-medium text-muted-foreground">Theo dõi các cột mốc và hạn chót quan trọng.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <button 
            onClick={() => setFilterMyTasks(!filterMyTasks)}
            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-bold transition-colors ${filterMyTasks ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`}
          >
            <User size={16} /> {filterMyTasks ? 'Đang xem: Của tôi' : 'Tất cả công việc'}
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-border/60 bg-card p-1 shadow-sm">
            <button onClick={prevMonth} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              <ChevronLeft size={18} />
            </button>
            <button onClick={goToToday} className="px-4 py-1 text-sm font-bold hover:bg-muted rounded-lg transition-colors">
              Hôm nay
            </button>
            <button onClick={nextMonth} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>
          
          <div className="text-lg font-black text-foreground capitalize min-w-[140px] text-center">
            {new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' }).format(currentDate)}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="grid grid-cols-7 border-b border-border bg-muted/30">
          {WEEK.map((day, index) => (
            <div key={day} className={`py-3 text-center text-xs font-bold uppercase tracking-wider border-r border-border last:border-0 ${index >= 5 ? 'text-red-500' : 'text-muted-foreground'}`}>
              {day}
            </div>
          ))}
        </div>
        
        <div className="grid grid-cols-7 bg-border">
          {cells.map((date, index) => {
            if (!date) {
              return <div key={`empty-${index}`} className="bg-muted/10 min-h-[130px]" />;
            }
            
            const dayTasks = eventsByDay[date.getDate().toString()] || [];
            const isWeekend = date.getDay() === 0 || date.getDay() === 6;
            const todayCell = isToday(date);
            
            return (
              <div 
                key={date.toISOString()} 
                onClick={() => setSelectedDay({ date, tasks: dayTasks })}
                className={`group flex flex-col bg-card min-h-[130px] max-h-[130px] cursor-pointer border-b border-r border-border transition-colors hover:bg-muted/20 relative ${isWeekend ? 'bg-muted/5' : ''}`}
              >
                <div className="flex items-center justify-between p-2 pb-1">
                  <span className={`flex size-7 items-center justify-center rounded-full text-sm font-bold transition-all ${
                    todayCell ? 'bg-primary text-primary-foreground shadow-md scale-110' : 
                    isWeekend ? 'text-red-500' : 'text-foreground'
                  }`}>
                    {date.getDate()}
                  </span>
                  <span className="opacity-0 transition-opacity group-hover:opacity-100 text-primary bg-primary/10 p-1 rounded-md">
                    <Plus size={14} />
                  </span>
                </div>
                
                <div className="flex-1 px-1.5 space-y-1 overflow-hidden pointer-events-none">
                  {dayTasks.slice(0, 3).map(task => {
                    const isDone = task.status === 'done';
                    const isHigh = task.priority === 'high';
                    const isMed = task.priority === 'medium';
                    
                    return (
                      <div 
                        key={task.id}
                        className={`truncate rounded px-1.5 py-1 text-[11px] font-semibold border-l-[3px] shadow-sm flex items-center gap-1 ${
                          isDone ? 'bg-muted/50 text-muted-foreground line-through border-gray-300' :
                          isHigh ? 'bg-red-50 text-red-700 border-red-500' :
                          isMed ? 'bg-amber-50 text-amber-700 border-amber-500' :
                          'bg-emerald-50 text-emerald-700 border-emerald-500'
                        }`}
                      >
                        {isDone && <CheckCircle2 size={10} className="shrink-0" />}
                        <span className="truncate">{task.title}</span>
                      </div>
                    );
                  })}
                  {dayTasks.length > 3 && (
                    <div className="text-[10px] font-bold text-muted-foreground pl-1 py-0.5 hover:text-primary transition-colors">
                      +{dayTasks.length - 3} công việc khác
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selectedDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setSelectedDay(null); setIsAdding(false); }} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in zoom-in-95 duration-200">
            
            <div className="flex items-start justify-between border-b border-border pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CalendarIcon size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black">
                    Ngày {selectedDay.date.getDate()} tháng {selectedDay.date.getMonth() + 1}
                  </h2>
                  <p className="text-xs font-medium text-muted-foreground">
                    {selectedDay.tasks.length} công việc
                  </p>
                </div>
              </div>
              <button onClick={() => { setSelectedDay(null); setIsAdding(false); }} className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
                <X size={18} />
              </button>
            </div>

            {!isAdding ? (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto subtle-scrollbar mb-4 pr-1">
                {selectedDay.tasks.length === 0 ? (
                  <div className="text-center py-8 text-sm font-medium text-muted-foreground bg-muted/10 rounded-xl border border-dashed border-border">
                    Không có công việc nào.
                  </div>
                ) : (
                  selectedDay.tasks.map(task => (
                    <Link 
                      href={`/tasks`} 
                      key={task.id}
                      className="flex flex-col gap-1.5 rounded-xl border border-border/60 p-3 hover:bg-muted/30 hover:border-primary/30 transition-all shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`text-sm font-bold ${task.status === 'done' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                          {task.title}
                        </span>
                        {task.status === 'done' ? (
                          <CheckCircle2 size={16} className="text-green-500 shrink-0" />
                        ) : (
                          <Clock size={16} className="text-amber-500 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${
                          task.priority === 'high' ? 'bg-red-100 text-red-700' : 
                          task.priority === 'medium' ? 'bg-amber-100 text-amber-700' : 
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {task.priority === 'high' ? 'Cao' : task.priority === 'medium' ? 'Trung bình' : 'Thấp'}
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            ) : (
              <form onSubmit={handleAddTask} className="mb-4 animate-in slide-in-from-right-4">
                <label className="text-xs font-bold uppercase text-muted-foreground mb-1.5 block">Thêm nhanh công việc</label>
                <input 
                  autoFocus
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Tên công việc..."
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-primary/20 shadow-sm"
                />
                <div className="flex justify-end gap-2 mt-3">
                  <button type="button" onClick={() => setIsAdding(false)} className="text-xs font-bold text-muted-foreground hover:text-foreground">Hủy</button>
                  <button type="submit" disabled={isSubmitting || !newTaskTitle.trim()} className="rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-50 shadow-sm">
                    {isSubmitting ? 'Đang lưu...' : 'Lưu'}
                  </button>
                </div>
              </form>
            )}

            {!isAdding && (
              <button 
                onClick={() => setIsAdding(true)}
                className="w-full inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 text-sm font-bold text-primary hover:bg-primary/10 transition-colors"
              >
                <Plus size={16} /> Thêm công việc
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}