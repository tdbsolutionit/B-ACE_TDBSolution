'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/auth';
import { usePermission } from '@/hooks/use-permission';
import { toast } from '@/components/ui/toast';
import { UsersManagement } from '@/app/(crm)/settings/_components/UsersManagement';
import { PipelineSection } from '@/app/(crm)/settings/_components/PipelineSection';
import { TeamsManagement } from '@/app/(crm)/settings/_components/TeamsManagement';
import { RolesManagement } from '@/app/(crm)/settings/_components/RolesManagement';
import { SecuritySection } from '@/app/(crm)/settings/_components/SecuritySection';
import { EmailSettingsSection } from '@/app/(crm)/settings/_components/EmailSettingsSection';
import { CompanyForm, INITIAL_COMPANY, NotificationKey, toForm, toPayload, parseApiError } from '@/app/(crm)/settings/_components/settings-utils';
import { ComingSoon } from '@/app/(crm)/settings/_components/SettingsUI';
import { CompanySection } from '@/app/(crm)/settings/_components/CompanySection';
import { NotificationSection } from '@/app/(crm)/settings/_components/NotificationSection';

type SectionKey = 'company' | 'users' | 'pipeline' | 'teams' | 'roles' | 'fields' | 'email' | 'notifications' | 'security' | 'billing';

type Section = { key: SectionKey; label: string; description: string };

/* Nhóm theo việc người dùng muốn làm, không xếp phẳng 10 mục */
const GROUPS: { title: string; sections: Section[] }[] = [
    {
        title: 'Doanh nghiệp',
        sections: [
            { key: 'company', label: 'Thông tin công ty', description: 'Tên, logo và thông tin liên hệ của doanh nghiệp.' },
            { key: 'pipeline', label: 'Pipeline & giai đoạn', description: 'Tùy chỉnh các giai đoạn mà một cơ hội bán hàng đi qua.' },
            { key: 'fields', label: 'Trường tùy chỉnh', description: 'Thêm trường dữ liệu riêng cho khách hàng và cơ hội.' },
        ],
    },
    {
        title: 'Con người',
        sections: [
            { key: 'users', label: 'Người dùng', description: 'Thêm người dùng, gán vai trò và quản lý trạng thái tài khoản.' },
            { key: 'teams', label: 'Phòng ban & nhân viên', description: 'Tổ chức phòng ban và sắp xếp nhân viên vào đúng nhóm.' },
            { key: 'roles', label: 'Vai trò & quyền hạn', description: 'Quy định mỗi vai trò được xem và được làm gì.' },
        ],
    },
    {
        title: 'Liên lạc',
        sections: [
            { key: 'email', label: 'Cấu hình email', description: 'Kết nối hộp thư để CRM gửi email từ địa chỉ của bạn.' },
            { key: 'notifications', label: 'Thông báo', description: 'Chọn sự kiện nào sẽ gửi thông báo cho bạn.' },
        ],
    },
    {
        title: 'Hệ thống',
        sections: [
            { key: 'security', label: 'Bảo mật', description: 'Mật khẩu, phiên đăng nhập và bảo vệ tài khoản.' },
            { key: 'billing', label: 'Gói & thanh toán', description: 'Gói đang dùng, hóa đơn và phương thức thanh toán.' },
        ],
    },
];

const ALL_SECTIONS = GROUPS.flatMap((g) => g.sections);
const WIPE_PHRASE = 'XOA DU LIEU';

export default function SettingsPage() {
    const perm = usePermission();
    const canEdit = perm.has('setting:update');

    const [active, setActive] = useState<SectionKey>('company');
    const [company, setCompany] = useState<CompanyForm>(INITIAL_COMPANY);
    const [savedCompany, setSavedCompany] = useState<CompanyForm>(INITIAL_COMPANY);
    const [notify, setNotify] = useState<Record<NotificationKey, boolean>>({
        newLead: true, taskDue: true, stageChange: false, weeklyReport: true,
    });

    const [saving, setSaving] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<any>({});

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploadingLogo, setUploadingLogo] = useState(false);

    const [wipeOpen, setWipeOpen] = useState(false);
    const [wipeText, setWipeText] = useState('');

    const dirty = useMemo(() => JSON.stringify(company) !== JSON.stringify(savedCompany), [company, savedCompany]);
    const current = ALL_SECTIONS.find((s) => s.key === active) ?? ALL_SECTIONS[0];

    /* Tải dữ liệu công ty */
    useEffect(() => {
        let cancelled = false;
        async function loadCompanySettings() {
            try {
                const data = await api<CompanyForm>('/tenants/me');
                if (cancelled) return;
                const form = toForm(data);
                setCompany(form);
                setSavedCompany(form);
            } catch (error) {
                console.error(error);
            }
        }
        void loadCompanySettings();
        return () => { cancelled = true; };
    }, []);

    /* Đồng bộ mục đang mở với #hash để chia sẻ link / tải lại vẫn đúng mục */
    useEffect(() => {
        const read = () => {
            const hash = window.location.hash.slice(1);
            const found = ALL_SECTIONS.find((s) => s.key === hash);
            if (found) setActive(found.key);
        };
        read();
        window.addEventListener('hashchange', read);
        return () => window.removeEventListener('hashchange', read);
    }, []);

    const goTo = (key: SectionKey) => {
        setActive(key);
        window.history.replaceState(null, '', `#${key}`);
    };

    /* Cảnh báo khi rời trang lúc còn thay đổi chưa lưu */
    useEffect(() => {
        if (!dirty) return;
        const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [dirty]);

    /* Ctrl/Cmd + S để lưu */
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && dirty && canEdit && !saving) {
                e.preventDefault();
                void handleSaveCompany();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dirty, canEdit, saving, company]);

    /* Đóng hộp thoại xóa bằng Esc */
    useEffect(() => {
        if (!wipeOpen) return;
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeWipe(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [wipeOpen]);

    const updateCompany = <K extends keyof CompanyForm>(key: K, value: CompanyForm[K]) => {
        setCompany((prev) => ({ ...prev, [key]: value }));
        setFieldErrors((prev: any) => ({ ...prev, [key]: undefined }));
    };

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            toast.error('Kích thước ảnh không được vượt quá 2MB');
            return;
        }

        setUploadingLogo(true);
        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await api<{ fileUrl: string }>('/files/upload', { method: 'POST', body: formData });
            if (!res || !res.fileUrl) throw new Error('API không trả về đường dẫn file');

            let apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://192.168.103.8:3001';
            if (apiUrl.endsWith('/api')) apiUrl = apiUrl.replace('/api', '');

            updateCompany('logoUrl', `${apiUrl}${res.fileUrl}`);
            toast.success('Đã tải logo lên thành công');
        } catch (error) {
            toast.error('Lỗi khi tải logo lên');
        } finally {
            setUploadingLogo(false);
            e.target.value = '';
        }
    };

    async function handleSaveCompany() {
        setSaving(true);
        setFieldErrors({});

        try {
            const saved = await api<CompanyForm>('/tenants/me', {
                method: 'PATCH',
                body: JSON.stringify(toPayload(company)),
            }, true);

            const form = toForm(saved);
            setCompany(form);
            setSavedCompany(form);
            toast.success('Đã lưu thay đổi thông tin công ty');
            window.dispatchEvent(new Event('tenant:updated'));
        } catch (error) {
            const { title, fields } = parseApiError(error);
            setFieldErrors(fields);

            if (Object.keys(fields).length === 0) {
                toast.error(title || 'Không lưu được thông tin công ty');
            } else {
                // Có lỗi ở từng trường: đưa người dùng về mục chứa các trường đó
                goTo('company');
                toast.error('Vui lòng kiểm tra các trường được đánh dấu');
            }
        } finally {
            setSaving(false);
        }
    }

    function handleDiscard() {
        setCompany(savedCompany);
        setFieldErrors({});
    }

    function closeWipe() {
        setWipeOpen(false);
        setWipeText('');
    }

    function handleWipe() {
        // TODO: gọi API xóa dữ liệu khi backend sẵn sàng.
        closeWipe();
        toast.error('Chức năng xóa dữ liệu chưa được kết nối với máy chủ');
    }

    const wipeReady = wipeText.trim().toUpperCase() === WIPE_PHRASE;

    return (
        <div className="min-h-full text-[#14262B]">
            <div className="w-full pb-32">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:flex">
                    {/* Điều hướng — máy tính: nhóm dọc, cố định khi cuộn */}
                    <nav aria-label="Nhóm cài đặt" className="hidden w-60 shrink-0 border-r border-slate-200 bg-slate-50/70 px-3 py-5 lg:block">
                        <div className="space-y-6">
                            {GROUPS.map((group) => (
                                <div key={group.title}>
                                    <p className="mb-1.5 px-3 text-xs text-slate-400">{group.title}</p>
                                    <ul className="space-y-0.5">
                                        {group.sections.map((s) => {
                                            const isActive = s.key === active;
                                            return (
                                                <li key={s.key}>
                                                    <button
                                                        type="button"
                                                        onClick={() => goTo(s.key)}
                                                        aria-current={isActive ? 'page' : undefined}
                                                        className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E78] ${
                                                            isActive
                                                                ? 'bg-[#E3F1F2] font-medium text-[#0B6E78]'
                                                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        {s.label}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </nav>

                    {/* Điều hướng — điện thoại: dải chip cuộn ngang */}
                    <nav aria-label="Nhóm cài đặt" className="border-b border-slate-200 px-3 py-2 lg:hidden">
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {ALL_SECTIONS.map((s) => {
                                const isActive = s.key === active;
                                return (
                                    <button
                                        key={s.key}
                                        type="button"
                                        onClick={() => goTo(s.key)}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`h-9 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E78] ${
                                            isActive
                                                ? 'border-[#E3F1F2] bg-[#E3F1F2] font-medium text-[#0B6E78]'
                                                : 'border-transparent text-slate-600'
                                        }`}
                                    >
                                        {s.label}
                                    </button>
                                );
                            })}
                        </div>
                    </nav>

                    {/* Nội dung */}
                    <main id="settings-panel" className="min-w-0 flex-1">
                        <div className="border-b border-slate-200 px-6 py-4">
                            <h2 className="text-base font-semibold">{current.label}</h2>
                            <p className="mt-0.5 text-sm text-slate-500">{current.description}</p>
                        </div>

                        <div className="space-y-6 p-6">
                            {active === 'company' && (
                                <>
                                    <CompanySection form={company} errors={fieldErrors} onChange={updateCompany} onLogoUpload={handleLogoUpload} uploadingLogo={uploadingLogo} fileInputRef={fileInputRef} canEdit={canEdit} />

                                    {canEdit && (
                                        <section aria-labelledby="danger-title" className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
                                            <div className="min-w-0 max-w-xl">
                                                <h3 id="danger-title" className="text-sm font-semibold text-red-700">Xóa toàn bộ dữ liệu CRM</h3>
                                                <p className="mt-0.5 text-sm text-slate-600">Khách hàng, cơ hội và hoạt động sẽ bị xóa vĩnh viễn. Không thể hoàn tác.</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setWipeOpen(true)}
                                                className="h-10 rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                                            >
                                                Xóa dữ liệu…
                                            </button>
                                        </section>
                                    )}
                                </>
                            )}
                            {active === 'email' && <EmailSettingsSection canEdit={canEdit} />}
                            {active === 'notifications' && (
                                <NotificationSection values={notify} onToggle={(key, next) => setNotify((prev) => ({ ...prev, [key]: next }))} />
                            )}
                            {active === 'users' && <UsersManagement />}
                            {active === 'pipeline' && <PipelineSection />}
                            {active === 'teams' && <TeamsManagement />}
                            {active === 'roles' && <RolesManagement />}
                            {active === 'security' && <SecuritySection />}
                            {(active === 'fields' || active === 'billing') && <ComingSoon label={current.label} />}
                        </div>
                    </main>
                </div>
            </div>

            {/* Thanh lưu nổi: hiện ở mọi mục khi có thay đổi chưa lưu */}
            {dirty && canEdit && (
                <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <div role="status" className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-xl bg-[#14262B] px-4 py-3 text-white shadow-lg">
                        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                        <p className="min-w-0 flex-1 text-sm">Bạn có thay đổi chưa lưu</p>
                        <button
                            type="button"
                            onClick={handleDiscard}
                            disabled={saving}
                            className="h-9 rounded-lg px-3 text-sm font-medium text-slate-200 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveCompany}
                            disabled={saving}
                            className="h-9 whitespace-nowrap rounded-lg bg-white px-4 text-sm font-semibold text-[#0B6E78] hover:bg-[#E3F1F2] focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#14262B] disabled:opacity-60"
                        >
                            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
                        </button>
                    </div>
                </div>
            )}

            {/* Hộp thoại xác nhận xóa: phải gõ cụm từ xác nhận */}
            {wipeOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4" onClick={closeWipe}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="wipe-title"
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
                    >
                        <h2 id="wipe-title" className="text-lg font-semibold text-red-700">Xóa toàn bộ dữ liệu CRM?</h2>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                            Mọi khách hàng, cơ hội và hoạt động sẽ bị xóa vĩnh viễn và không thể khôi phục.
                        </p>
                        <label htmlFor="wipe-confirm" className="mt-4 block text-sm font-medium text-slate-800">
                            Gõ <span className="font-bold">{WIPE_PHRASE}</span> để xác nhận
                        </label>
                        <input
                            id="wipe-confirm"
                            autoFocus
                            value={wipeText}
                            onChange={(e) => setWipeText(e.target.value)}
                            autoComplete="off"
                            className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-red-600 focus:outline-none focus:ring-1 focus:ring-red-600"
                        />
                        <div className="mt-6 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={closeWipe}
                                className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                            >
                                Hủy
                            </button>
                            <button
                                type="button"
                                onClick={handleWipe}
                                disabled={!wipeReady}
                                className="h-10 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                Xóa vĩnh viễn
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}