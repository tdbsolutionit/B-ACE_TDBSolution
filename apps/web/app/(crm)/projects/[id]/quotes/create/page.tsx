'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, FileText } from 'lucide-react';
import { api } from '@/lib/auth';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';

type OpportunitySummary = { id: string; name: string; customer: string; value: number };
type QuoteKind = 'proposal' | 'quote' | 'po';

export default function CreateQuotePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<OpportunitySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);

  useEffect(() => {
    let isMounted = true;
    api<OpportunitySummary>(`/opportunities/${params.id}`)
      .then((result) => {
        if (isMounted) setProject(result);
      })
      .catch((error: Error) => {
        if (isMounted) {
          toast.error(error.message || 'Không tải được cơ hội');
          router.replace(`/projects/${params.id}`);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [params.id, router]);

  async function createQuote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project || submitLock.current) return;
    submitLock.current = true;
    setSaving(true);

    const data = new FormData(event.currentTarget);
    const title = String(data.get('title') || '').trim();
    if (!title) {
      toast.error('Vui lòng nhập tiêu đề đề xuất');
      submitLock.current = false;
      setSaving(false);
      return;
    }

    try {
      const newQuote = await api<{ id: string }>('/quotes', {
        method: 'POST',
        body: JSON.stringify({
          opportunityId: project.id,
          title,
          kind: String(data.get('kind') || 'proposal') as QuoteKind,
          scenario: 'mid',
          validUntil: String(data.get('validUntil') || '') || undefined,
          notes: String(data.get('notes') || '').trim() || undefined,
        }),
      });
      toast.success('Đã tạo đề xuất nháp');
      router.replace(`/quotes/${newQuote.id}`);
    } catch (error: any) {
      toast.error(error.message || 'Không tạo được đề xuất');
      submitLock.current = false;
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Đang tải thông tin cơ hội…</div>;
  }

  if (!project) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/projects/${project.id}`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} /> Quay lại cơ hội
      </Link>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="mb-6 flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-3 text-primary"><FileText size={22} /></span>
          <div>
            <h1 className="font-display text-2xl font-bold">Tạo đề xuất</h1>
            <p className="mt-1 text-sm text-muted-foreground">Tạo bản nháp để hoàn thiện hạng mục, giá và điều khoản trước khi gửi khách hàng.</p>
          </div>
        </div>

        <div className="mb-6 grid gap-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Cơ hội</span><p className="mt-1 font-medium">{project.name}</p></div>
          <div><span className="text-muted-foreground">Khách hàng</span><p className="mt-1 font-medium">{project.customer}</p></div>
        </div>

        <form onSubmit={createQuote} className="space-y-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Loại chứng từ
            <select name="kind" className="crm-select" defaultValue="proposal">
              <option value="proposal">Đề xuất</option>
              <option value="quote">Báo giá</option>
              <option value="po">Đơn đặt hàng</option>
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Tiêu đề <span className="text-destructive">*</span>
            <input name="title" className="crm-input" required defaultValue={`Đề xuất ${project.name}`} maxLength={160} />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Hiệu lực đến
            <input name="validUntil" type="date" className="crm-input" min={new Date().toISOString().slice(0, 10)} />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Ghi chú nội bộ
            <textarea name="notes" className="crm-input min-h-24 resize-y" placeholder="Ghi chú để đội ngũ hoàn thiện đề xuất…" maxLength={2000} />
          </label>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={() => router.push(`/projects/${project.id}`)}>Hủy</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Đang tạo…' : 'Tạo bản nháp'}</Button>
          </div>
        </form>
      </section>
    </div>
  );
}
