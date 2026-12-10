'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, CheckCircle2, Clock3, Copy, Eye, FileText, Mail, Megaphone, MousePointer2, Plus, RotateCw, Search, Send, ShieldCheck, Sparkles, TrendingUp, Users, X, ListChecks } from 'lucide-react';
import { api } from '@/lib/auth';
import { usePermission } from '@/hooks/use-permission';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

type Campaign = {
  id: string; name: string; subject: string; body: string; audienceStatus: string;
  status: string; recipientCount: number; sentCount: number; failedCount: number; unsubscribedCount: number; openedCount: number; clickedCount: number;
  createdAt: string; sentAt: string | null;
};
type Contact = {
  id: string; name: string; company: string | null; email: string | null;
  status: string; sourceName: string | null; marketingConsent: boolean;
  marketingConsentAt: string | null; marketingConsentRevokedAt: string | null;
  marketingConsentSource: string | null;
};
type EngagedContact = {
  customer: { id: string; name: string; company: string | null; status: string };
  openCount: number;
  clickCount: number;
  latestActivityAt: string;
  latestCampaign: { id: string; name: string };
  campaignCount: number;
};
type Overview = {
  campaigns: Campaign[];
  stats: { audienceCount: number; consentedCount: number; leadCount: number };
  sources: Array<{ source: string; count: number }>;
};

type CampaignDraft = { name: string; subject: string; body: string; audienceStatus: 'all' | 'lead' | 'active' };
type CampaignPreflight = { recipientCount: number; recipientLimit: number; smtpConfigured: boolean; canSend: boolean };
type CampaignReport = {
  campaign: Pick<Campaign, 'id' | 'name' | 'subject' | 'status' | 'recipientCount' | 'sentCount' | 'failedCount' | 'unsubscribedCount' | 'openedCount' | 'clickedCount' | 'sentAt'>;
  recipients: Array<{
    id: string; email: string; status: string; sentAt: string | null; openedAt: string | null;
    openCount: number; clickedAt: string | null; clickCount: number;
    customer: { name: string; company: string | null };
    trackedLinks: Array<{ targetUrl: string; clickCount: number; firstClickedAt: string | null; lastClickedAt: string | null }>;
  }>;
};
type ConfirmAction =
  | { kind: 'consent'; contact: Contact; next: boolean }
  | { kind: 'send'; campaign: Campaign; preflight: CampaignPreflight }
  | { kind: 'playbook'; customer: Contact; playbookKey: CarePlaybookKey };

type CarePlaybookKey = 'new-lead' | 'quote-follow-up' | 'customer-onboarding';
const carePlaybooks: Array<{ key: CarePlaybookKey; name: string; description: string; steps: string[] }> = [
  { key: 'new-lead', name: 'Chăm sóc lead mới', description: 'Khởi tạo cuộc trao đổi và làm rõ nhu cầu.', steps: ['Ngày 0 · Liên hệ lead mới', 'Ngày 2 · Gửi thông tin phù hợp', 'Ngày 5 · Chốt bước tiếp theo'] },
  { key: 'quote-follow-up', name: 'Theo dõi báo giá', description: 'Theo sát phản hồi và xử lý vướng mắc sau khi gửi báo giá.', steps: ['Ngày 1 · Xác nhận đã nhận', 'Ngày 3 · Giải đáp vướng mắc', 'Ngày 7 · Cập nhật kết quả'] },
  { key: 'customer-onboarding', name: 'Chăm sóc sau bán', description: 'Kiểm tra trải nghiệm và chủ động hỗ trợ khách hàng.', steps: ['Ngày 2 · Kiểm tra khởi động', 'Ngày 7 · Đánh giá trải nghiệm', 'Ngày 30 · Rà soát giá trị'] },
];
const blankCampaign: CampaignDraft = { name: '', subject: '', body: '', audienceStatus: 'all' };
const campaignTemplates: Array<{ name: string; description: string; draft: CampaignDraft }> = [
  { name: 'Chào mừng lead mới', description: 'Mở đầu cuộc trò chuyện và gợi ý bước tiếp theo.', draft: { name: 'Chăm sóc lead mới', subject: 'Rất vui được kết nối với Quý khách', audienceStatus: 'lead', body: 'Cảm ơn Quý khách đã quan tâm đến sản phẩm/dịch vụ của chúng tôi.\n\nĐội ngũ tư vấn luôn sẵn sàng giải đáp câu hỏi và giúp Quý khách tìm phương án phù hợp. Hãy phản hồi email này nếu Quý khách muốn được tư vấn thêm.' } },
  { name: 'Theo dõi sau tư vấn', description: 'Nhắc lại nội dung đã trao đổi và mời phản hồi.', draft: { name: 'Theo dõi sau tư vấn', subject: 'Chúng tôi có thể hỗ trợ thêm điều gì?', audienceStatus: 'all', body: 'Cảm ơn Quý khách đã dành thời gian trao đổi cùng chúng tôi.\n\nNếu Quý khách cần thêm thông tin hoặc muốn làm rõ phương án đã trao đổi, vui lòng phản hồi email này. Chúng tôi sẽ tiếp tục hỗ trợ trong thời gian sớm nhất.' } },
  { name: 'Chăm sóc khách hàng', description: 'Duy trì kết nối và tiếp nhận góp ý sau mua.', draft: { name: 'Chăm sóc khách hàng', subject: 'Quý khách trải nghiệm sản phẩm thế nào?', audienceStatus: 'active', body: 'Chúng tôi hy vọng sản phẩm/dịch vụ đang đáp ứng tốt nhu cầu của Quý khách.\n\nQuý khách có thể phản hồi email này để chia sẻ trải nghiệm hoặc yêu cầu hỗ trợ. Mọi góp ý đều giúp chúng tôi phục vụ tốt hơn.' } },
];

export default function MarketingPage() {
  const permission = usePermission();
  const [tab, setTab] = useState<'overview' | 'contacts' | 'campaigns' | 'playbooks'>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [engagedContacts, setEngagedContacts] = useState<EngagedContact[]>([]);
  const [draft, setDraft] = useState<CampaignDraft>({ ...blankCampaign });
  const [showEditor, setShowEditor] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [contactQuery, setContactQuery] = useState('');
  const [contactConsentFilter, setContactConsentFilter] = useState<'all' | 'consented' | 'pending'>('all');
  const [report, setReport] = useState<CampaignReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [preview, setPreview] = useState<CampaignDraft | null>(null);
  const [campaignQuery, setCampaignQuery] = useState('');
  const [campaignStatusFilter, setCampaignStatusFilter] = useState('all');
  const [playbookCustomerId, setPlaybookCustomerId] = useState('');
  const [playbookKey, setPlaybookKey] = useState<CarePlaybookKey>('new-lead');
  const [playbookStartAt, setPlaybookStartAt] = useState(() => new Date().toISOString().slice(0, 10));

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summary, audience, engagementList] = await Promise.all([
        api<Overview>('/marketing/overview'),
        api<Contact[]>('/marketing/contacts'),
        api<EngagedContact[]>('/marketing/engagement'),
      ]);
      setOverview(summary);
      setContacts(audience);
      setEngagedContacts(engagementList);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu Marketing');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const consented = useMemo(() => contacts.filter((contact) => contact.marketingConsent).length, [contacts]);
  const filteredContacts = useMemo(() => {
    const query = contactQuery.trim().toLocaleLowerCase('vi-VN');
    return contacts.filter((contact) => {
      const matchesQuery = !query || [contact.name, contact.company, contact.email, contact.sourceName]
        .some((value) => value?.toLocaleLowerCase('vi-VN').includes(query));
      const matchesConsent = contactConsentFilter === 'all'
        || (contactConsentFilter === 'consented' && contact.marketingConsent)
        || (contactConsentFilter === 'pending' && !contact.marketingConsent);
      return matchesQuery && matchesConsent;
    });
  }, [contacts, contactQuery, contactConsentFilter]);
  const filteredCampaigns = useMemo(() => {
    const query = campaignQuery.trim().toLocaleLowerCase('vi-VN');
    return (overview?.campaigns ?? []).filter((campaign) => {
      const matchesQuery = !query || `${campaign.name} ${campaign.subject}`.toLocaleLowerCase('vi-VN').includes(query);
      return matchesQuery && (campaignStatusFilter === 'all' || campaign.status === campaignStatusFilter);
    });
  }, [overview?.campaigns, campaignQuery, campaignStatusFilter]);
  const engagement = useMemo(() => {
    const sent = (overview?.campaigns ?? []).reduce((sum, campaign) => sum + campaign.sentCount, 0);
    const opened = (overview?.campaigns ?? []).reduce((sum, campaign) => sum + campaign.openedCount, 0);
    const clicked = (overview?.campaigns ?? []).reduce((sum, campaign) => sum + campaign.clickedCount, 0);
    return { sent, openRate: percent(opened, sent), clickRate: percent(clicked, sent) };
  }, [overview?.campaigns]);

  function startNewCampaign() {
    setEditingCampaignId(null);
    setDraft({ ...blankCampaign });
    setTab('campaigns');
    setShowEditor(true);
  }

  function editCampaign(campaign: Campaign) {
    setEditingCampaignId(campaign.id);
    setDraft({
      name: campaign.name,
      subject: campaign.subject,
      body: campaign.body,
      audienceStatus: campaign.audienceStatus as CampaignDraft['audienceStatus'],
    });
    setShowEditor(true);
  }

  function applyTemplate(template: typeof campaignTemplates[number]) {
    setEditingCampaignId(null);
    setDraft({ ...template.draft });
    setPreview(null);
  }

  async function duplicateCampaign(campaign: Campaign) {
    if (!canCreate) return;
    setSaving(true);
    setError('');
    try {
      await api('/marketing/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: `${campaign.name} - bản sao`.slice(0, 120),
          subject: campaign.subject,
          body: campaign.body,
          audienceStatus: campaign.audienceStatus,
        }),
      });
      setMessage('Đã tạo bản nháp từ chiến dịch cũ. Kiểm tra lại nội dung và nhóm nhận trước khi gửi.');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không sao chép được chiến dịch');
    } finally {
      setSaving(false);
    }
  }

  async function saveCampaign(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api(editingCampaignId ? `/marketing/campaigns/${editingCampaignId}` : '/marketing/campaigns', {
        method: editingCampaignId ? 'PATCH' : 'POST',
        body: JSON.stringify(draft),
      });
      setDraft({ ...blankCampaign });
      setEditingCampaignId(null);
      setShowEditor(false);
      setMessage(editingCampaignId ? 'Đã cập nhật chiến dịch nháp. Chưa có email nào được gửi.' : 'Đã lưu chiến dịch nháp. Chưa có email nào được gửi.');
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được chiến dịch');
    } finally {
      setSaving(false);
    }
  }

  function toggleConsent(contact: Contact) {
    const next = !contact.marketingConsent;
    setConfirmAction({ kind: 'consent', contact, next });
  }

  async function saveConsent(contact: Contact, next: boolean) {
    setError('');
    try {
      await api(`/marketing/contacts/${contact.id}/consent`, {
        method: 'PATCH',
        body: JSON.stringify({ consented: next, confirmed: next }),
      });
      setContacts((current) => current.map((item) => item.id === contact.id
        ? { ...item, marketingConsent: next, marketingConsentAt: next ? new Date().toISOString() : item.marketingConsentAt, marketingConsentRevokedAt: next ? null : new Date().toISOString(), marketingConsentSource: next ? 'operator-confirmed' : 'operator-revoked' }
        : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái đồng ý');
      throw cause;
    }
  }

  function requestPlaybookStart() {
    const customer = contacts.find((contact) => contact.id === playbookCustomerId);
    if (!customer || !customer.marketingConsent) {
      setError('Chọn liên hệ có consent còn hiệu lực trước khi lập lộ trình.');
      return;
    }
    setConfirmAction({ kind: 'playbook', customer, playbookKey });
  }

  async function startCarePlaybook(customer: Contact, key: CarePlaybookKey) {
    setSaving(true);
    setError('');
    try {
      const result = await api<{ tasks: Array<{ id: string }> }>('/marketing/playbooks/start', {
        method: 'POST',
        body: JSON.stringify({ customerId: customer.id, playbookKey: key, startAt: playbookStartAt }),
      });
      setMessage(`Đã tạo ${result.tasks.length} công việc follow-up cho ${customer.name}. Lộ trình tạo công việc, không tự gửi email.`);
      setPlaybookCustomerId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tạo được lộ trình chăm sóc');
      throw cause;
    } finally {
      setSaving(false);
    }
  }

  async function sendCampaign(campaign: Campaign) {
    setSaving(true);
    setError('');
    try {
      const preflight = await api<CampaignPreflight>(`/marketing/campaigns/${campaign.id}/preflight`);
      if (!preflight.smtpConfigured) {
        setError('Chưa cấu hình email gửi. Hãy hoàn tất cấu hình SMTP trước khi gửi chiến dịch.');
        return;
      }
      if (preflight.recipientCount === 0) {
        setError('Phân khúc này chưa có liên hệ nào vừa có email hợp lệ vừa đồng ý nhận Marketing.');
        return;
      }
      if (!preflight.canSend) {
        setError(`Phân khúc có ${preflight.recipientCount} người nhận; mỗi lượt chỉ gửi tối đa ${preflight.recipientLimit}. Hãy chia nhỏ phân khúc trước khi gửi.`);
        return;
      }
      setConfirmAction({ kind: 'send', campaign, preflight });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không kiểm tra được điều kiện gửi');
    } finally {
      setSaving(false);
    }
  }

  async function confirmActionAndRun() {
    if (!confirmAction) return;
    if (confirmAction.kind === 'consent') {
      await saveConsent(confirmAction.contact, confirmAction.next);
      return;
    }
    if (confirmAction.kind === 'playbook') {
      await startCarePlaybook(confirmAction.customer, confirmAction.playbookKey);
      return;
    }
    await sendCampaignNow(confirmAction.campaign);
  }

  async function sendCampaignNow(campaign: Campaign) {
    const segmentName = campaign.audienceStatus === 'all' ? 'lead và khách hàng đang hoạt động' : campaign.audienceStatus === 'lead' ? 'lead' : 'khách hàng đang hoạt động';
    setSaving(true);
    setError('');
    try {
      const result = await api<{ status: string; recipientCount: number; sentCount: number; failedCount: number; unsubscribedCount: number }>(`/marketing/campaigns/${campaign.id}/send`, { method: 'POST' });
      setMessage(`Kết quả: ${result.sentCount} email gửi thành công; ${result.failedCount} lỗi; ${result.unsubscribedCount} liên hệ đã hủy trước khi gửi.`);
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không gửi được chiến dịch');
      throw cause;
    } finally {
      setSaving(false);
    }
  }

  async function openReport(campaign: Campaign) {
    setReportLoading(true);
    setError('');
    try {
      setReport(await api<CampaignReport>(`/marketing/campaigns/${campaign.id}/report`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được báo cáo chiến dịch');
    } finally {
      setReportLoading(false);
    }
  }

  const canManageConsent = permission.has('marketing:update');
  const canCreate = permission.has('marketing:create');
  const canSend = permission.has('marketing:send');
  const canCreateCareTasks = canCreate && permission.has('task:create');
  const consentedContacts = contacts.filter((contact) => contact.marketingConsent && contact.email?.trim());

  return (
    <div className="w-full min-w-0 space-y-6 p-6 md:p-8">
      <header className="relative overflow-hidden rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-yellow-100 p-6 shadow-sm md:p-8">
        <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full bg-amber-200/30 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-white/80 px-3 py-1 text-xs font-semibold text-amber-800"><Megaphone size={14} /> WORKSPACE MARKETING</div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">Chăm sóc khách hàng chủ động</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">Tập trung liên hệ, theo dõi sự đồng ý và chuẩn bị chiến dịch email trong cùng một nơi.</p>
            <div className="mt-5 flex flex-wrap gap-2 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5"><Users size={14} className="text-amber-700" /> {overview?.stats.audienceCount ?? '—'} liên hệ có email</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5"><ShieldCheck size={14} className="text-emerald-700" /> {overview?.stats.consentedCount ?? '—'} đã consent</span>
            </div>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <button type="button" onClick={() => setTab('contacts')} className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-amber-50"><Users size={16} /> Xem liên hệ</button>
            {canCreate && <button type="button" onClick={startNewCampaign} className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"><Plus size={16} /> Tạo chiến dịch</button>}
          </div>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm" aria-label="Các mục Marketing">
        {([['overview', 'Tổng quan'], ['contacts', 'Phân khúc & consent'], ['playbooks', 'Lộ trình chăm sóc'], ['campaigns', 'Chiến dịch']] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === key ? 'bg-amber-100 text-amber-900 shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
            {label}{key === 'contacts' && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${tab === key ? 'bg-white text-amber-800' : 'bg-muted text-muted-foreground'}`}>{contacts.length}</span>}
            {key === 'campaigns' && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${tab === key ? 'bg-white text-amber-800' : 'bg-muted text-muted-foreground'}`}>{overview?.campaigns.length ?? 0}</span>}
          </button>
        ))}
      </nav>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><X size={16} className="mt-0.5 shrink-0" />{error}</div>}
      {message && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={16} className="mt-0.5 shrink-0" />{message}<button type="button" className="ml-auto" aria-label="Đóng thông báo" onClick={() => setMessage('')}><X size={15} /></button></div>}

      {loading ? <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">Đang tải dữ liệu Marketing…</div> : !overview ? null : <>
        {tab === 'overview' && <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={<Users size={18} />} label="Lead trong CRM" value={overview.stats.leadCount} note="Cơ hội chăm sóc mới" />
            <Metric icon={<Mail size={18} />} label="Liên hệ có email" value={overview.stats.audienceCount} note="Lead và khách hàng" />
            <Metric icon={<ShieldCheck size={18} />} label="Đã đồng ý nhận tin" value={overview.stats.consentedCount} note={`${Math.max(0, overview.stats.audienceCount - overview.stats.consentedCount).toLocaleString('vi-VN')} chưa consent`} tone="green" />
            <Metric icon={<Megaphone size={18} />} label="Chiến dịch" value={overview.campaigns.length} note={`${overview.campaigns.filter((campaign) => campaign.status === 'draft').length} bản nháp`} />
            <Metric icon={<Send size={18} />} label="Email đã gửi" value={engagement.sent} note="Lũy kế 50 chiến dịch gần nhất" />
            <Metric icon={<Eye size={18} />} label="Tỷ lệ mở" value={engagement.openRate} note={`${overview.campaigns.reduce((sum, campaign) => sum + campaign.openedCount, 0)} lượt mở · 50 chiến dịch gần nhất`} tone="green" />
            <Metric icon={<MousePointer2 size={18} />} label="Tỷ lệ nhấp" value={engagement.clickRate} note={`${overview.campaigns.reduce((sum, campaign) => sum + campaign.clickedCount, 0)} người nhấp · ${engagement.sent} email gửi`} />
          </section>
          <section className="overflow-hidden rounded-2xl border border-amber-200 bg-card shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5 md:px-6"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">Tín hiệu quan tâm</p><h2 className="mt-1 text-lg font-bold">Khách hàng nên chăm sóc tiếp</h2><p className="mt-1 text-sm text-muted-foreground">Ưu tiên những người đã nhấp liên kết; lượt mở chỉ là tín hiệu tham khảo.</p></div><button type="button" onClick={() => setTab('campaigns')} className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800">Xem báo cáo email <ArrowRight size={15} /></button></div>
            {engagedContacts.length ? <div className="divide-y divide-border">{engagedContacts.slice(0, 5).map((entry) => <div key={entry.customer.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-6"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-semibold">{entry.customer.name}</span>{entry.clickCount > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Đã nhấp · ưu tiên</span> : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">Đã mở</span>}</div><p className="mt-1 truncate text-xs text-muted-foreground">{entry.customer.company || (entry.customer.status === 'lead' ? 'Lead' : 'Khách hàng')} · chiến dịch gần nhất: {entry.latestCampaign.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{entry.clickCount} lượt nhấp · {entry.openCount} lượt tải ảnh · {entry.campaignCount} chiến dịch · {new Date(entry.latestActivityAt).toLocaleDateString('vi-VN')}</p></div><Link href={`/customers/${entry.customer.id}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50">Mở hồ sơ <ArrowRight size={14} /></Link></div>)}</div> : <div className="flex flex-wrap items-center justify-between gap-4 p-5 md:p-6"><div><p className="text-sm font-medium">Chưa có tín hiệu tương tác từ email.</p><p className="mt-1 text-xs text-muted-foreground">Gửi chiến dịch có liên kết để biết khách nào quan tâm và ưu tiên chăm sóc.</p></div>{canCreate && <button type="button" onClick={startNewCampaign} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"><Plus size={15} /> Soạn chiến dịch</button>}</div>}
          </section>
          <section className="grid gap-5 xl:grid-cols-[1.3fr_.7fr]">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">Sức khỏe tệp liên hệ</p><h2 className="mt-1 text-lg font-bold">Consent Marketing</h2><p className="mt-1 text-sm text-muted-foreground">Theo dõi số liên hệ có email đã cho phép nhận thông tin.</p></div>
                <button type="button" onClick={() => setTab('contacts')} className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:text-amber-950">Quản lý liên hệ <ArrowRight size={15} /></button>
              </div>
              <div className="mt-6 grid gap-6 md:grid-cols-[1fr_220px] md:items-center">
                <div className="space-y-5">
                  <ProgressLine label="Đã consent" value={overview.stats.consentedCount} total={overview.stats.audienceCount} color="green" />
                  <ProgressLine label="Chưa consent" value={Math.max(0, overview.stats.audienceCount - overview.stats.consentedCount)} total={overview.stats.audienceCount} color="slate" />
                </div>
                <div className="rounded-2xl bg-amber-50 p-5 text-center">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-white text-amber-700 shadow-sm"><ShieldCheck size={23} /></div>
                  <div className="mt-3 text-3xl font-bold text-slate-900">{overview.stats.audienceCount ? Math.round(overview.stats.consentedCount / overview.stats.audienceCount * 100) : 0}%</div>
                  <p className="mt-1 text-xs font-medium text-slate-600">tỷ lệ consent</p>
                  <p className="mt-3 text-[11px] leading-4 text-slate-500">Chỉ gửi chiến dịch cho liên hệ đã đồng ý nhận Marketing.</p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6">
              <div className="flex items-center gap-2"><Sparkles size={17} className="text-amber-700" /><h2 className="text-lg font-bold">Quy trình chiến dịch</h2></div>
              <p className="mt-1 text-sm text-muted-foreground">Ba bước để gửi đúng tệp khách hàng.</p>
              <div className="mt-5 space-y-1">
                <WorkflowStep number="01" title="Chuẩn bị liên hệ" detail={`${overview.stats.audienceCount} liên hệ có email`} done={overview.stats.audienceCount > 0} onClick={() => setTab('contacts')} />
                <WorkflowStep number="02" title="Xác nhận consent" detail={`${overview.stats.consentedCount} đã đồng ý`} done={overview.stats.consentedCount > 0} onClick={() => setTab('contacts')} />
                <WorkflowStep number="03" title="Soạn chiến dịch" detail={`${overview.campaigns.length} chiến dịch đã tạo`} done={overview.campaigns.length > 0} onClick={() => setTab('campaigns')} />
              </div>
              <a href="/settings#email" className="mt-5 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm font-semibold text-amber-900 hover:bg-amber-100">
                <span className="flex items-center gap-2"><Mail size={16} /> Kiểm tra cấu hình email</span><ArrowRight size={15} />
              </a>
            </div>
          </section>
          <section className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5 md:px-6">
                <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">Theo dõi hoạt động</p><h2 className="mt-1 text-lg font-bold">Chiến dịch gần đây</h2></div>
                <button type="button" onClick={() => setTab('campaigns')} className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800">Tất cả chiến dịch <ArrowRight size={15} /></button>
              </div>
              <div className="divide-y divide-border">
                {overview.campaigns.slice(0, 5).map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} />)}
                {overview.campaigns.length === 0 && <div className="flex flex-col items-center px-6 py-10 text-center"><div className="flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700"><Megaphone size={22} /></div><h3 className="mt-3 font-semibold">Chưa có chiến dịch nào</h3><p className="mt-1 max-w-sm text-sm text-muted-foreground">Tạo bản nháp đầu tiên, chọn phân khúc rồi kiểm tra số người nhận trước khi gửi.</p>{canCreate && <button type="button" onClick={startNewCampaign} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"><Plus size={15} /> Tạo chiến dịch</button>}</div>}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6">
              <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">Nguồn dữ liệu</p><h2 className="mt-1 text-lg font-bold">Nguồn khách hàng</h2></div><TrendingUp size={18} className="text-amber-700" /></div>
              <div className="mt-5 space-y-4">
                {overview.sources.map((source, index) => <div key={source.source}>
                  <div className="mb-1.5 flex justify-between gap-4 text-sm"><span className="truncate text-slate-600">{source.source}</span><span className="font-semibold tabular-nums">{source.count}</span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${index === 0 ? 'bg-amber-600' : 'bg-amber-300'}`} style={{ width: `${Math.max(4, Math.round(source.count / Math.max(1, overview.sources[0]?.count || 1) * 100))}%` }} /></div>
                </div>)}
                {overview.sources.length === 0 && <div className="rounded-xl bg-muted/50 px-4 py-8 text-center"><Users size={20} className="mx-auto text-muted-foreground" /><p className="mt-2 text-sm font-medium">Chưa có dữ liệu nguồn</p><p className="mt-1 text-xs text-muted-foreground">Nguồn sẽ xuất hiện khi khách hàng được gắn nguồn trong CRM.</p></div>}
              </div>
              <div className="mt-6 rounded-xl border border-dashed border-amber-200 bg-amber-50/50 p-4"><p className="text-xs font-semibold text-amber-900">Gợi ý sử dụng</p><p className="mt-1 text-xs leading-5 text-slate-600">Gắn nguồn cho lead để biết kênh nào đang mang lại nhiều liên hệ tiềm năng nhất.</p></div>
            </div>
          </section>
        </>}

        {tab === 'playbooks' && <section className="space-y-5">
          <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5 md:p-6">
            <div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><ListChecks size={20} /></span><div><h2 className="text-lg font-bold">Lộ trình follow-up theo từng liên hệ</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Chọn kịch bản để tạo sẵn các công việc chăm sóc có lịch và người phụ trách. Đây là nhắc việc cho nhân viên; CRM không tự gửi email cho khách.</p></div></div>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">{carePlaybooks.map((playbook) => <article key={playbook.key} className={`rounded-2xl border bg-card p-5 shadow-sm ${playbookKey === playbook.key ? 'border-amber-400 ring-1 ring-amber-300' : 'border-border'}`}><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{playbook.name}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{playbook.description}</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">3 bước</span></div><ol className="mt-4 space-y-2">{playbook.steps.map((step) => <li key={step} className="flex items-start gap-2 text-xs text-slate-700"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" />{step}</li>)}</ol><button type="button" onClick={() => setPlaybookKey(playbook.key)} aria-pressed={playbookKey === playbook.key} className={`mt-4 w-full rounded-lg border px-3 py-2 text-xs font-semibold ${playbookKey === playbook.key ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-border hover:bg-muted'}`}>{playbookKey === playbook.key ? 'Đang chọn' : 'Chọn lộ trình'}</button></article>)}</div>
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6">
            <div className="mb-4"><h3 className="font-semibold">Lập công việc chăm sóc</h3><p className="mt-1 text-xs text-muted-foreground">Chỉ chọn liên hệ đã consent và còn email. Mỗi bước sẽ thành một task được giao cho bạn.</p></div>
            {!canCreateCareTasks && <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Tài khoản cần cả quyền tạo Marketing và quyền tạo công việc để lập lộ trình.</p>}
            <div className="grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(180px,.7fr)_auto] md:items-end">
              <label className="block text-xs font-semibold text-slate-700">Liên hệ đã consent<select value={playbookCustomerId} onChange={(event) => setPlaybookCustomerId(event.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm font-normal" disabled={!canCreateCareTasks}><option value="">Chọn liên hệ…</option>{consentedContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}{contact.company ? ` · ${contact.company}` : ''}</option>)}</select></label>
              <label className="block text-xs font-semibold text-slate-700">Ngày bắt đầu<input type="date" min={new Date().toISOString().slice(0, 10)} value={playbookStartAt} onChange={(event) => setPlaybookStartAt(event.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm font-normal" disabled={!canCreateCareTasks} /></label>
              <button type="button" onClick={requestPlaybookStart} disabled={!canCreateCareTasks || !playbookCustomerId || saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"><ListChecks size={16} />Tạo 3 công việc</button>
            </div>
            {!consentedContacts.length && <p className="mt-3 text-xs text-muted-foreground">Chưa có liên hệ nào có email và consent. Quản lý consent tại mục Phân khúc & consent.</p>}
          </section>
        </section>}

        {tab === 'contacts' && <section className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Metric icon={<Users size={18} />} label="Tổng liên hệ" value={contacts.length} note="Lead và khách hàng có email" />
            <Metric icon={<CheckCircle2 size={18} />} label="Đã consent" value={consented} note="Đủ điều kiện xem xét gửi" tone="green" />
            <Metric icon={<Clock3 size={18} />} label="Chờ xác nhận" value={Math.max(0, contacts.length - consented)} note="Không nằm trong tệp gửi" />
          </div>
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-5 md:px-6">
            <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">Audience</p><h2 className="mt-1 text-lg font-bold">Phân khúc liên hệ</h2><p className="mt-1 text-sm text-muted-foreground">Chỉ lead và khách hàng có email; chưa đồng ý thì không được đưa vào tệp gửi.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-10 min-w-[220px] items-center gap-2 rounded-xl border border-input bg-background px-3 text-muted-foreground"><Search size={15} /><input value={contactQuery} onChange={(event) => setContactQuery(event.target.value)} placeholder="Tìm tên, công ty, email..." className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none" /></label>
              <select value={contactConsentFilter} onChange={(event) => setContactConsentFilter(event.target.value as typeof contactConsentFilter)} className="h-10 rounded-xl border border-input bg-background px-3 text-sm"><option value="all">Tất cả consent</option><option value="consented">Đã đồng ý</option><option value="pending">Chưa đồng ý</option></select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 px-5 py-3 text-xs md:px-6"><span className="font-medium text-slate-700">Đang hiển thị {filteredContacts.length} / {contacts.length} liên hệ</span><span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800">{consented} đã consent</span></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="px-5 py-3">Liên hệ</th><th className="px-5 py-3">Phân khúc</th><th className="px-5 py-3">Nguồn</th><th className="px-5 py-3">Consent</th><th className="px-5 py-3">Thao tác</th></tr></thead>
              <tbody className="divide-y divide-border">{filteredContacts.map((contact) => <tr key={contact.id} className="transition hover:bg-amber-50/40">
                <td className="px-5 py-3"><div className="font-medium">{contact.name}</div><div className="text-xs text-muted-foreground">{contact.company || contact.email}</div></td>
                <td className="px-5 py-3">{contact.status === 'lead' ? 'Lead' : 'Khách hàng'}</td>
                <td className="px-5 py-3 text-muted-foreground">{contact.sourceName || 'Chưa xác định'}</td>
                <td className="px-5 py-3"><div>{contact.marketingConsent ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">Đã đồng ý</span> : <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Chưa đồng ý</span>}</div>{contact.marketingConsentAt && <div className="mt-1 text-[11px] text-muted-foreground">{new Date(contact.marketingConsentAt).toLocaleDateString('vi-VN')}</div>}</td>
                <td className="px-5 py-3">{canManageConsent && <button type="button" onClick={() => void toggleConsent(contact)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${contact.marketingConsent ? 'border border-border hover:bg-muted' : 'bg-amber-100 text-amber-900 hover:bg-amber-200'}`}>{contact.marketingConsent ? 'Thu hồi consent' : 'Ghi nhận consent'}</button>}</td>
              </tr>)}
              {filteredContacts.length === 0 && <tr><td colSpan={5} className="px-5 py-12 text-center text-sm text-muted-foreground">{contacts.length ? 'Không có liên hệ khớp bộ lọc.' : 'Chưa có lead hoặc khách hàng nào có email.'}</td></tr>}</tbody>
            </table>
          </div>
          </div>
        </section>}

        {tab === 'campaigns' && <section className="space-y-4">
          {showEditor && <form onSubmit={saveCampaign} className="rounded-2xl border border-amber-200 bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-start justify-between"><div><h2 className="font-semibold">{editingCampaignId ? 'Sửa chiến dịch nháp' : 'Soạn chiến dịch'}</h2><p className="mt-1 text-xs text-muted-foreground">Lưu nháp trước; gửi email là thao tác riêng và có xác nhận.</p></div><button type="button" onClick={() => setShowEditor(false)} aria-label="Đóng form" className="rounded p-1 text-muted-foreground hover:bg-muted"><X size={17} /></button></div>
            {!editingCampaignId && <div className="mb-5 rounded-xl bg-amber-50/70 p-4"><div className="flex items-center gap-2"><FileText size={16} className="text-amber-800" /><p className="text-sm font-semibold text-amber-950">Bắt đầu từ mẫu có sẵn</p></div><div className="mt-3 grid gap-2 md:grid-cols-3">{campaignTemplates.map((template) => <button key={template.name} type="button" onClick={() => applyTemplate(template)} className="rounded-lg border border-amber-200 bg-white p-3 text-left transition hover:border-amber-400 hover:bg-amber-50"><span className="block text-sm font-semibold text-slate-800">{template.name}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{template.description}</span></button>)}</div></div>}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Tên chiến dịch"><input required maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={inputClass} placeholder="Ví dụ: Ưu đãi cuối quý" /></Field>
              <Field label="Nhóm khách hàng"><select value={draft.audienceStatus} onChange={(event) => setDraft({ ...draft, audienceStatus: event.target.value as CampaignDraft['audienceStatus'] })} className={inputClass}><option value="all">Lead và khách hàng</option><option value="lead">Lead</option><option value="active">Khách hàng đang hoạt động</option></select></Field>
              <Field label="Tiêu đề email"><input required maxLength={180} value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} className={inputClass} placeholder="Tiêu đề khách hàng sẽ nhìn thấy" /></Field>
              <div className="md:col-span-2"><Field label="Nội dung email"><textarea required maxLength={20000} rows={7} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} className={`${inputClass} py-3`} placeholder="Viết nội dung rõ ràng, có giá trị cho người nhận…" /></Field></div>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => setPreview({ ...draft })} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 px-4 py-2 text-sm font-semibold hover:bg-amber-50"><Eye size={15} /> Xem trước</button><button type="button" onClick={() => setShowEditor(false)} className="rounded-lg border border-border px-4 py-2 text-sm">Hủy</button><button disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{saving ? 'Đang lưu…' : editingCampaignId ? 'Cập nhật nháp' : 'Lưu nháp'}</button></div>
          </form>}
          <div className="rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5"><div><h2 className="font-semibold">Chiến dịch email</h2><p className="mt-1 text-xs text-muted-foreground">Mỗi lượt gửi giới hạn 100 người đã consent.</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => void reload()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"><RotateCw size={14} /> Làm mới</button>{canCreate && <button type="button" onClick={startNewCampaign} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"><Plus size={14} /> Tạo nháp</button>}</div></div>
            <div className="flex flex-wrap gap-2 border-b border-border p-4"><label className="flex h-10 min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-input bg-background px-3 text-muted-foreground"><Search size={15} /><input value={campaignQuery} onChange={(event) => setCampaignQuery(event.target.value)} placeholder="Tìm theo tên hoặc tiêu đề..." className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none" /></label><select aria-label="Lọc trạng thái chiến dịch" value={campaignStatusFilter} onChange={(event) => setCampaignStatusFilter(event.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="all">Tất cả trạng thái</option><option value="draft">Bản nháp</option><option value="sending">Đang gửi</option><option value="sent">Đã gửi</option><option value="partial">Gửi một phần</option><option value="failed">Gửi lỗi</option></select><span className="flex items-center px-2 text-xs text-muted-foreground">{filteredCampaigns.length}/{overview.campaigns.length} chiến dịch</span></div>
            <div className="divide-y divide-border">{filteredCampaigns.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} action={<>{campaign.status !== 'draft' && permission.has('marketing:read') && <button type="button" onClick={() => void openReport(campaign)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-amber-50"><Eye size={14} /> Báo cáo</button>}{canCreate && <button type="button" onClick={() => void duplicateCampaign(campaign)} disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-amber-50 disabled:opacity-50"><Copy size={14} /> Nhân bản</button>}{campaign.status === 'draft' && permission.has('marketing:update') && <button type="button" onClick={() => editCampaign(campaign)} className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted">Sửa</button>}{campaign.status === 'draft' && canSend && <button disabled={saving} type="button" onClick={() => void sendCampaign(campaign)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"><Send size={13} /> Gửi email thật</button>}</>} />)}{filteredCampaigns.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">{overview.campaigns.length ? 'Không có chiến dịch khớp bộ lọc.' : 'Chưa có chiến dịch.'}</div>}</div>
          </div>
        </section>}
      </>}

      {reportLoading && <div className="fixed inset-0 z-40 grid place-items-center bg-slate-950/30 p-4"><div className="rounded-xl bg-card px-5 py-4 text-sm shadow-xl">Đang tải báo cáo…</div></div>}
      {report && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReport(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="campaign-report-title" className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          <header className="flex items-start justify-between gap-4 border-b border-border p-5 md:p-6"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Báo cáo chiến dịch</p><h2 id="campaign-report-title" className="mt-1 text-xl font-bold">{report.campaign.name}</h2><p className="mt-1 text-sm text-muted-foreground">{report.campaign.subject}</p></div><button type="button" aria-label="Đóng báo cáo" onClick={() => setReport(null)} className="rounded-lg p-2 hover:bg-muted"><X size={18} /></button></header>
          <div className="max-h-[calc(90vh-100px)] space-y-5 overflow-y-auto p-5 md:p-6">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <ReportMetric label="Đã gửi" value={`${report.campaign.sentCount}/${report.campaign.recipientCount}`} />
              <ReportMetric label="Đã mở (ước tính)" value={`${report.campaign.openedCount} (${percent(report.campaign.openedCount, report.campaign.sentCount)}%)`} icon={<Eye size={16} />} />
              <ReportMetric label="Đã nhấp" value={`${report.campaign.clickedCount} (${percent(report.campaign.clickedCount, report.campaign.sentCount)}%)`} icon={<MousePointer2 size={16} />} />
              <ReportMetric label="Gửi lỗi / hủy" value={`${report.campaign.failedCount} / ${report.campaign.unsubscribedCount}`} />
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950">Lượt mở chỉ là ước tính: một số ứng dụng email tự tải ảnh theo dõi hoặc chặn ảnh. Lượt nhấp được ghi khi người nhận mở liên kết qua chuyển hướng theo dõi.</p>
            <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-4 py-3">Người nhận</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Mở</th><th className="px-4 py-3">Nhấp</th><th className="px-4 py-3">Liên kết đã nhấp</th></tr></thead><tbody className="divide-y divide-border">{report.recipients.map((recipient) => <tr key={recipient.id} className="align-top"><td className="px-4 py-3"><div className="font-medium">{recipient.customer.name}</div><div className="text-xs text-muted-foreground">{recipient.email}</div></td><td className="px-4 py-3">{recipient.status}</td><td className="px-4 py-3">{recipient.openedAt ? <><span className="font-semibold">Có</span><span className="block text-xs text-muted-foreground">{recipient.openCount} lần · {new Date(recipient.openedAt).toLocaleString('vi-VN')}</span></> : 'Chưa ghi nhận'}</td><td className="px-4 py-3">{recipient.clickedAt ? <><span className="font-semibold">Có</span><span className="block text-xs text-muted-foreground">{recipient.clickCount} lần · {new Date(recipient.clickedAt).toLocaleString('vi-VN')}</span></> : 'Chưa ghi nhận'}</td><td className="max-w-sm px-4 py-3">{recipient.trackedLinks.filter((link) => link.clickCount > 0).length ? <ul className="space-y-1">{recipient.trackedLinks.filter((link) => link.clickCount > 0).map((link) => <li key={link.targetUrl} className="truncate text-xs" title={link.targetUrl}>{link.targetUrl} <span className="font-semibold">({link.clickCount})</span></li>)}</ul> : <span className="text-muted-foreground">—</span>}</td></tr>)}{report.recipients.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-sm text-muted-foreground">Chưa có người nhận.</td></tr>}</tbody></table></div>
          </div>
        </section>
      </div>}

      {preview && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="campaign-preview-title" className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          <header className="flex items-start justify-between gap-4 border-b border-border p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Xem trước email</p><h2 id="campaign-preview-title" className="mt-1 text-lg font-bold">{preview.name || 'Chiến dịch mới'}</h2></div><button type="button" aria-label="Đóng xem trước" onClick={() => setPreview(null)} className="rounded-lg p-2 hover:bg-muted"><X size={18} /></button></header>
          <div className="p-5"><div className="rounded-xl border border-border bg-background p-5"><p className="border-b border-border pb-3 text-xs text-muted-foreground">Đến: Liên hệ đã consent · Phân khúc: {preview.audienceStatus === 'all' ? 'Lead và khách hàng' : preview.audienceStatus === 'lead' ? 'Lead' : 'Khách hàng đang hoạt động'}</p><p className="py-4 text-sm"><span className="text-muted-foreground">Tiêu đề:</span> <strong>{preview.subject || '(Chưa nhập tiêu đề)'}</strong></p><div className="whitespace-pre-wrap border-t border-border pt-4 text-sm leading-7 text-slate-700">Xin chào Quý khách,{preview.body ? `\n\n${preview.body}` : '\n\n(Nội dung email đang trống.)'}</div><p className="mt-6 border-t border-border pt-3 text-xs text-muted-foreground">Email có thông tin hủy đăng ký và có thể ghi nhận lượt mở/nhấp để báo cáo chiến dịch.</p></div><div className="mt-4 flex justify-end"><button type="button" onClick={() => setPreview(null)} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Quay lại chỉnh sửa</button></div></div>
        </section>
      </div>}

      <ConfirmDialog
        isOpen={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={confirmActionAndRun}
        title={confirmAction?.kind === 'send'
          ? 'Gửi chiến dịch email thật?'
          : confirmAction?.kind === 'playbook' ? 'Tạo lộ trình chăm sóc?'
            : confirmAction?.next ? 'Ghi nhận đồng ý nhận Marketing?' : 'Thu hồi consent Marketing?'}
        description={confirmAction?.kind === 'send'
          ? `Chiến dịch “${confirmAction.campaign.name}” sẽ gửi đến ${confirmAction.preflight.recipientCount} liên hệ thuộc nhóm ${confirmAction.campaign.audienceStatus === 'all' ? 'lead và khách hàng đang hoạt động' : confirmAction.campaign.audienceStatus === 'lead' ? 'lead' : 'khách hàng đang hoạt động'} đã đồng ý nhận email. Mỗi lượt tối đa ${confirmAction.preflight.recipientLimit} người. Thao tác này gửi email thật.`
          : confirmAction?.kind === 'playbook'
            ? `Sẽ tạo 3 công việc theo lộ trình “${carePlaybooks.find((item) => item.key === confirmAction.playbookKey)?.name}” cho ${confirmAction.customer.name}, bắt đầu ${new Date(`${playbookStartAt}T00:00:00`).toLocaleDateString('vi-VN')}. Email không được tự động gửi.`
            : confirmAction?.kind === 'consent' && confirmAction.next
              ? `Xác nhận ${confirmAction.contact.name} đã đồng ý nhận email Marketing và bạn có căn cứ lưu lại sự đồng ý này?`
              : `Ngừng gửi email Marketing cho ${confirmAction?.kind === 'consent' ? confirmAction.contact.name : ''}?`}
        confirmLabel={confirmAction?.kind === 'send' ? 'Gửi email thật' : confirmAction?.kind === 'playbook' ? 'Tạo công việc' : confirmAction?.next ? 'Ghi nhận consent' : 'Thu hồi consent'}
        cancelLabel="Hủy"
        isDanger={confirmAction?.kind === 'send' || (confirmAction?.kind === 'consent' && !confirmAction.next)}
      />
    </div>
  );
}

function Metric({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: number; note?: string; tone?: 'green' }) {
  return <div className="rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"><div className="mb-4 flex items-center justify-between"><div className={`flex size-10 items-center justify-center rounded-xl ${tone === 'green' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{icon}</div><span className="size-2 rounded-full bg-amber-400" /></div><div className="text-2xl font-bold tracking-tight text-slate-900">{value.toLocaleString('vi-VN')}</div><div className="mt-1 text-sm font-semibold text-slate-700">{label}</div>{note && <div className="mt-2 text-xs text-muted-foreground">{note}</div>}</div>;
}

function ProgressLine({ label, value, total, color }: { label: string; value: number; total: number; color: 'green' | 'slate' }) {
  const percent = total > 0 ? Math.min(100, Math.round(value / total * 100)) : 0;
  return <div>
    <div className="mb-2 flex items-center justify-between gap-3 text-sm"><span className="font-medium text-slate-700">{label}</span><span className="font-semibold tabular-nums text-slate-900">{value.toLocaleString('vi-VN')} <span className="text-xs font-normal text-muted-foreground">({percent}%)</span></span></div>
    <div className="h-3 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full transition-all ${color === 'green' ? 'bg-emerald-500' : 'bg-slate-300'}`} style={{ width: `${percent}%` }} /></div>
  </div>;
}

function WorkflowStep({ number, title, detail, done, onClick }: { number: string; title: string; detail: string; done: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="group flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-amber-50">
    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${done ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground'}`}>{done ? <Check size={16} /> : number}</span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{title}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span></span>
    <ArrowRight size={15} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-amber-700" />
  </button>;
}

function CampaignRow({ campaign, action }: { campaign: Campaign; action?: React.ReactNode }) {
  const labels: Record<string, string> = { draft: 'Bản nháp', sending: 'Đang gửi', sent: 'Đã gửi', partial: 'Gửi một phần', failed: 'Gửi lỗi' };
  return <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="truncate text-sm font-semibold">{campaign.name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{campaign.subject} · {labels[campaign.status] || campaign.status}</p>{campaign.status !== 'draft' && <p className="mt-1 text-[11px] text-muted-foreground">Đã gửi {campaign.sentCount}/{campaign.recipientCount} · mở {campaign.openedCount} · nhấp {campaign.clickedCount} · lỗi {campaign.failedCount} · hủy {campaign.unsubscribedCount}</p>}</div><div className="flex items-center gap-3">{action}<span className="whitespace-nowrap text-[11px] text-muted-foreground">{new Date(campaign.createdAt).toLocaleDateString('vi-VN')}</span></div></div>;
}

function percent(value: number, total: number) { return total ? Math.round(value / total * 100) : 0; }
function ReportMetric({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return <div className="rounded-xl border border-border bg-background p-4"><div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">{icon}<span>{label}</span></div><div className="mt-2 text-xl font-bold tabular-nums">{value}</div></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs font-medium text-slate-700">{label}<div className="mt-1.5">{children}</div></label>;
}

const inputClass = 'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';
