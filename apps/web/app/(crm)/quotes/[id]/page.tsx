'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FileDown, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { api, useAuth } from '@/lib/auth';
import { vnd } from '@/lib/utils';
import { toast } from '@/components/ui/toast';
import { CurrencyInput } from '@/components/ui/currency-input';
import { printQuote } from '@/lib/quote-printer';
import { SubmitButton } from '@/components/ui/submit-button';
import { StatusBadge } from '@/components/shared/badges';
import { RichTextEditor } from '@/components/shared/rich-text-editor';

type Line = { id?: string; moduleName: string; unit?: string; quantity: number; unitPrice: number; vat?: number; discount?: number; total?: number };
type PaymentTerm = { name: string; percentage: number; condition: string };

type Quote = {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  kind: 'quote' | 'proposal' | 'po';
  sourceQuote?: { id: string; quoteNumber: string } | null;
  convertedOrder?: { id: string; quoteNumber: string } | null;
  createdAt?: string;
  totalAmount: number;
  discount?: number;
  productInfo?: string;
  customer: {
    name: string; code?: string | null; shortCode?: string | null; company?: string | null; address?: string | null;
    contactName?: string | null; contactPhone?: string | null; contactEmail?: string | null; phone?: string | null; email?: string | null; taxCode?: string | null;
  };
  opportunity: { id: string; name: string; code?: string | null };
  items?: Line[];
  paymentTerms?: PaymentTerm[];
};

const STATUSES = ['draft', 'sent', 'rejected', 'expired'] as const;
const DEFAULT_TERMS: PaymentTerm[] = [
  { name: 'Đợt 1', percentage: 50, condition: 'Thanh toán trong vòng 07 ngày khi ký hợp đồng.' },
  { name: 'Đợt 2', percentage: 50, condition: 'Thanh toán trong vòng 07 ngày sau khi có biên bản nghiệm thu.' },
];
const LABEL: Record<string, string> = { draft: 'Nháp', sent: 'Đã gửi', accepted: 'Chấp nhận', rejected: 'Từ chối', expired: 'Hết hạn' };

export default function QuoteDetailPage() {
  const params = useParams<{ id: string }>();
  const { session } = useAuth();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [productInfo, setProductInfo] = useState('');
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerm[]>(DEFAULT_TERMS);
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [hasSavedItems, setHasSavedItems] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function load() {
    return api<Quote>(`/quotes/${params.id}`).then((row) => {
      setQuote(row);
      const info = row.productInfo || '';
      const discount = Number(row.discount) || 0;
      const items = (row.items || []).map((item) => ({
        id: item.id, moduleName: item.moduleName, unit: item.unit || 'Gói',
        quantity: Number(item.quantity) || 1, unitPrice: Number(item.unitPrice) || 0,
        vat: Number(item.vat) || 0, discount: Number(item.discount) || 0,
      }));
      const nextLines = items.length ? items : [{ moduleName: 'Hạng mục', quantity: 1, unitPrice: Number(row.totalAmount) || 0, vat: 0 }];
      const terms = row.paymentTerms ?? DEFAULT_TERMS;
      setProductInfo(info);
      setGlobalDiscount(discount);
      setLines(nextLines);
      setPaymentTerms(terms);
      setHasSavedItems(items.length > 0);
      setSavedSnapshot(JSON.stringify([nextLines, info, discount, terms]));
    });
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [params.id]);

  async function setStatus(status: string) {
    try {
      setError('');
      await api(`/quotes/${params.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast.success(`Đã cập nhật trạng thái: ${LABEL[status] || status}`);
      await load();
    } catch (err: any) {
      setError(err.message || 'Lỗi khi cập nhật trạng thái');
      toast.error(err.message || 'Lỗi khi cập nhật trạng thái');
    }
  }

  async function confirmOrder() {
    try {
      const result = await api<{ orderId: string; orderNumber: string }>(`/quotes/${params.id}/status`, {
        method: 'PATCH', body: JSON.stringify({ status: 'accepted' }),
      }, true);
      toast.success('Đã tạo đơn hàng ' + result.orderNumber);
      setConfirmOpen(false);
      window.location.assign(`/quotes/${result.orderId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xác nhận báo giá');
      throw err;
    }
  }

  async function saveLines() {
    setSaving(true);
    try {
      await api<Quote>(`/quotes/${params.id}/items`, {
        method: 'PATCH',
        body: JSON.stringify({
          items: lines.map((line) => ({
            moduleName: line.moduleName,
            unit: line.unit || 'Gói',
            quantity: Number(line.quantity) || 0,
            unitPrice: Number(line.unitPrice) || 0,
            vat: Number(line.vat) || 0,
            discount: Number(line.discount) || 0,
          })),
          paymentTerms: paymentTerms,
          productInfo: productInfo,
          discount: globalDiscount,
        }),
      });
      await load();
      toast.success('Đã lưu thay đổi');
    } catch (err: any) {
      toast.error(err.message || 'Lỗi khi lưu');
    } finally {
      setSaving(false);
    }
  }

  const subtotal = lines.reduce((sum, line) => {
    const lineSubtotal = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
    return sum + lineSubtotal;
  }, 0);
  const vatTotal = lines.reduce((sum, line) => {
    const subTotal = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
    const vatAmount = Math.round(subTotal * ((Number(line.vat) || 0) / 100));
    return sum + vatAmount;
  }, 0);
  const lineDiscountTotal = lines.reduce((sum, line) => sum + (Number(line.discount) || 0), 0);
  const beforeGlobalDiscount = Math.max(0, subtotal + vatTotal - lineDiscountTotal);
  const price = Math.max(0, beforeGlobalDiscount - (Number(globalDiscount) || 0));
  const paymentPercentageTotal = paymentTerms.reduce((sum, term) => sum + (Number(term.percentage) || 0), 0);
  const paymentTermsValid = paymentTerms.length === 0 || (paymentTerms.every((term) => Number.isFinite(Number(term.percentage)) && Number(term.percentage) >= 0 && Number(term.percentage) <= 100) && Math.abs(paymentPercentageTotal - 100) < 0.01);
  const discountValid = Number.isFinite(Number(globalDiscount)) && Number(globalDiscount) >= 0 && Number(globalDiscount) <= beforeGlobalDiscount
    && lines.every((line) => Number(line.discount || 0) >= 0 && Number(line.discount || 0) <= (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * (1 + (Number(line.vat) || 0) / 100));
  const linesValid = lines.length > 0 && lines.every((line) => line.moduleName.trim() && Number.isFinite(Number(line.quantity)) && Number.isInteger(Number(line.quantity)) && Number(line.quantity) >= 1 && Number.isFinite(Number(line.unitPrice)) && Number(line.unitPrice) >= 0 && Number.isFinite(Number(line.vat)) && Number(line.vat) >= 0 && Number(line.vat) <= 100);

  function allocateRemainingPayment() {
    if (!paymentTerms.length) {
      setPaymentTerms([{ name: 'Đợt 1', percentage: 100, condition: 'Thanh toán theo thỏa thuận.' }]);
      return;
    }
    const remaining = Math.max(0, 100 - paymentPercentageTotal);
    const lastIndex = paymentTerms.length - 1;
    setPaymentTerms((current) => current.map((term, index) => index === lastIndex
      ? { ...term, percentage: Math.round((Number(term.percentage) + remaining) * 100) / 100 }
      : term));
  }

  const updateTerm = (index: number, field: keyof PaymentTerm, value: string | number) => {
    setPaymentTerms(current => current.map((term, i) => i === index ? { ...term, [field]: value } : term));
  };

  const dirty = Boolean(savedSnapshot) && savedSnapshot !== JSON.stringify([lines, productInfo, globalDiscount, paymentTerms]);
  const readOnly = !quote || quote.kind !== 'quote' || quote.status === 'accepted' || !session?.user.permissions?.includes('quote:update');

  if (error && !quote) return <p className="text-sm text-destructive">{error}</p>;
  if (!quote) return <p className="text-sm text-muted-foreground">Đang tải báo giá…</p>;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={quote.opportunity ? `/projects/${quote.opportunity.id}` : '/quotes'} className="text-xs text-muted-foreground">← Dự án</Link>
          <h1 className="mt-3 font-display text-[28px] font-bold">{quote.quoteNumber}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{quote.title}</p>
        </div>

        <button
          type="button"
          onClick={() => printQuote(quote, lines, session?.user, paymentTerms).catch(console.error)}
          className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/40 bg-secondary px-4 text-sm font-medium text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
        >
          <FileDown size={16} /> {quote.kind === 'po' ? 'Xuất PDF / In đơn hàng' : 'Xuất PDF / In báo giá'}
        </button>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <StatusBadge status={quote.status} />
        {quote.sourceQuote && <Link className="text-sm font-semibold text-primary hover:underline" href={`/quotes/${quote.sourceQuote.id}`}>Báo giá gốc {quote.sourceQuote.quoteNumber}</Link>}
        {quote.convertedOrder && <Link className="text-sm font-semibold text-primary hover:underline" href={`/quotes/${quote.convertedOrder.id}`}>Mở đơn hàng {quote.convertedOrder.quoteNumber}</Link>}
        {quote.kind === 'quote' && quote.status !== 'accepted' && session?.user.permissions?.includes('quote:update') && <>
          {STATUSES.filter((status) => status !== quote.status).map((status) => (
            <button key={status} type="button" disabled={dirty} onClick={() => setStatus(status)} className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50">{LABEL[status]}</button>
          ))}
          <button type="button" disabled={dirty || !hasSavedItems} onClick={() => setConfirmOpen(true)} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Xác nhận thành đơn hàng</button>
          {(dirty || !hasSavedItems) && <span className="text-xs text-muted-foreground">Lưu hạng mục và thay đổi trước khi xác nhận.</span>}
        </>}
        {quote.kind === 'quote' && quote.status === 'accepted' && !quote.convertedOrder && session?.user.permissions?.includes('quote:update') && (
          <button type="button" disabled={!hasSavedItems} onClick={() => setConfirmOpen(true)} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Tạo đơn hàng từ báo giá đã chấp nhận</button>
        )}
      </div>

      <fieldset disabled={readOnly} className="min-w-0">
      <section className="data-panel mb-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Hạng mục</h2>
          <button 
            type="button" 
            onClick={() => setLines((current) => [...current, { moduleName: '', quantity: 1, unitPrice: 0, vat: 0 }])} 
            className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-xs hover:bg-accent"
          >
            <Plus size={14} /> Thêm dòng
          </button>
        </div>
        <div className="space-y-2 overflow-x-auto">
          {lines.map((line, index) => (
            <div key={line.id || index} className="grid min-w-[960px] grid-cols-[minmax(180px,1fr)_70px_60px_160px_70px_100px_36px] gap-2 items-center">
              <span className="sr-only">Dòng hàng {index + 1}</span>
              <input value={line.moduleName} onChange={(event) => updateLine(setLines, index, { moduleName: event.target.value })} className="h-10 rounded-md border border-input px-3 text-sm" placeholder="Tên hạng mục" />
              <input value={line.unit || ''} onChange={(event) => updateLine(setLines, index, { unit: event.target.value })} className="h-10 rounded-md border border-input px-3 text-sm text-center" placeholder="Đơn vị" />
              <input type="number" min={0} value={line.quantity} onChange={(event) => updateLine(setLines, index, { quantity: Number(event.target.value) })} className="h-10 rounded-md border border-input px-3 text-sm text-center" placeholder="SL" />
              
              <div className="min-w-0">
                <CurrencyInput key={line.id || index} name={`unitPrice-${index}`} defaultValue={line.unitPrice} onChange={(val) => updateLine(setLines, index, { unitPrice: Number(val) })} placeholder="Đơn giá (VNĐ)" />
                <p className="mt-1 whitespace-nowrap text-[10px] leading-tight text-muted-foreground">Giá cho 1 đơn vị, chưa gồm VAT</p>
              </div>

              <div className="relative">
                <input 
                  type="number" 
                  min={0} 
                  max={100} 
                  value={line.vat || 0} 
                  onChange={(event) => updateLine(setLines, index, { vat: Number(event.target.value) })} 
                  className="h-10 w-full rounded-md border border-input pl-3 pr-6 text-sm" 
                  placeholder="VAT" 
                />
                <span className="absolute right-2 top-3 text-xs text-muted-foreground">%</span>
              </div>

              <CurrencyInput key={`discount-${line.id || index}`} name={`discount-${index}`} defaultValue={line.discount || 0} onChange={(val) => updateLine(setLines, index, { discount: Number(val) || 0 })} placeholder="Chiết khấu" />

              <button type="button" className="inline-flex items-center justify-center text-muted-foreground hover:text-destructive h-10" onClick={() => setLines((current) => current.filter((_, item) => item !== index))}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-4">
          <FinancialMetric label="Tiền hàng" value={subtotal} />
          <FinancialMetric label="VAT tạm tính" value={vatTotal} />
          <FinancialMetric label="Chiết khấu từng dòng" value={lineDiscountTotal} />
          <div className="rounded-lg bg-primary/5 p-3"><p className="text-xs text-muted-foreground">Khách cần thanh toán</p><p className="mt-1 text-lg font-bold text-primary">{vnd(price)}</p></div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/20 p-3">
          <label htmlFor="quote-global-discount" className="text-sm font-medium">Chiết khấu toàn báo giá</label>
          <CurrencyInput key="quote-global-discount" name="quote-global-discount" defaultValue={globalDiscount} onChange={(value) => setGlobalDiscount(Number(value) || 0)} placeholder="Số tiền" />
          <span className="text-xs text-muted-foreground">Giới hạn tối đa: {vnd(beforeGlobalDiscount)}</span>
          {!discountValid && <span role="alert" className="text-xs font-medium text-destructive">Chiết khấu không hợp lệ hoặc vượt giá trị còn lại.</span>}
        </div>
      </section>

      <section className="data-panel mb-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Thông tin sản phẩm (Hiển thị trên báo giá)</h2>
        </div>
        <RichTextEditor 
          value={productInfo}
          readOnly={readOnly}
          onChange={setProductInfo} 
          placeholder="Nhập mô tả chi tiết về giải pháp, phạm vi công việc..." 
        />
        <div className="mt-4 flex justify-end">
          <SubmitButton isSaving={saving} label="Lưu thông tin" onClick={saveLines} />
        </div>
      </section>

      <section className="data-panel mb-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Điều khoản thanh toán</h2>
          <div className="flex gap-2">
          <button type="button" onClick={allocateRemainingPayment} className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-xs hover:bg-accent">Cân đủ 100%</button>
          <button 
            type="button" 
            onClick={() => setPaymentTerms([...paymentTerms, { name: `Đợt ${paymentTerms.length + 1}`, percentage: 0, condition: '' }])} 
            className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-xs hover:bg-accent"
          >
            <Plus size={14} /> Thêm đợt
          </button>
          </div>
        </div>
        <div className="space-y-3">
          {paymentTerms.map((term, index) => (
            <div key={index} className="flex gap-2 items-start">
              <input 
                value={term.name} 
                onChange={(e) => updateTerm(index, 'name', e.target.value)} 
                className="h-10 w-24 rounded-md border border-input px-3 text-sm font-medium" 
                placeholder="Tên đợt" 
              />
              <div className="relative w-24 shrink-0">
                <input 
                  type="number" 
                  min={0} 
                  max={100} 
                  value={term.percentage} 
                  onChange={(e) => updateTerm(index, 'percentage', Number(e.target.value))} 
                  className="h-10 w-full rounded-md border border-input pl-3 pr-6 text-sm" 
                  placeholder="%" 
                />
                <span className="absolute right-2 top-3 text-xs text-muted-foreground">%</span>
              </div>
              <input 
                value={term.condition} 
                onChange={(e) => updateTerm(index, 'condition', e.target.value)} 
                className="h-10 flex-1 rounded-md border border-input px-3 text-sm" 
                placeholder="Điều kiện thanh toán (VD: Sau khi ký hợp đồng...)" 
              />
              <span className="w-32 pt-2 text-right text-xs font-medium text-muted-foreground">{vnd(price * (Number(term.percentage) || 0) / 100)}</span>
              <button 
                type="button" 
                className="inline-flex h-10 items-center justify-center text-muted-foreground hover:text-destructive px-2" 
                onClick={() => setPaymentTerms(current => current.filter((_, i) => i !== index))}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className={`mt-4 rounded-lg p-3 text-sm ${paymentTermsValid ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><span>Tổng phân bổ: <strong>{paymentPercentageTotal.toFixed(2)}%</strong></span><span>Còn lại: <strong>{(100 - paymentPercentageTotal).toFixed(2)}%</strong></span><span>Tổng giá trị lịch thanh toán: <strong>{vnd(paymentTerms.reduce((sum, term) => sum + price * (Number(term.percentage) || 0) / 100, 0))}</strong></span></div>
          {!paymentTermsValid && <p role="alert" className="mt-2 text-xs">Tỷ lệ các đợt phải cộng đúng 100% và mỗi đợt từ 0 đến 100%.</p>}
        </div>
        
        <div className="mt-4 flex items-center justify-end gap-3 border-t border-border pt-4">
          <SubmitButton isSaving={saving} label="Lưu hạng mục & Điều khoản" onClick={saveLines} disabled={!linesValid || !paymentTermsValid || !discountValid} />
        </div>
      </section>
      </fieldset>
      <ConfirmDialog isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={confirmOrder}
        title="Xác nhận báo giá?" description="Hệ thống sẽ tạo một đơn hàng từ các hạng mục và điều khoản đã lưu."
        confirmLabel="Tạo đơn hàng" isDanger={false} />
    </>
  );
}

function updateLine(setLines: React.Dispatch<React.SetStateAction<Line[]>>, index: number, patch: Partial<Line>) {
  setLines((current) => current.map((line, item) => (item === index ? { ...line, ...patch } : line)));
}

function FinancialMetric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-semibold">{vnd(value)}</p></div>;
}
