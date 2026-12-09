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

type Section = { key: SectionKey; label: string; description: string; permissions: string[] };

/* Nhóm theo việc người dùng muốn làm, không xếp phẳng 10 mục */
const GROUPS: { title: string; sections: Section[] }[] = [
    {
        title: 'Doanh nghiệp',
        sections: [
            { key: 'company', label: 'Thông tin công ty', description: 'Tên, logo và thông tin liên hệ của doanh nghiệp.', permissions: ['setting:read'] },
            { key: 'pipeline', label: 'Pipeline & giai đoạn', description: 'Tùy chỉnh các giai đoạn mà một cơ hội bán hàng đi qua.', permissions: ['stage:read'] },
            { key: 'fields', label: 'Trường tùy chỉnh', description: 'Thêm trường dữ liệu riêng cho khách hàng và cơ hội.', permissions: ['setting:read'] },
        ],
    },
    {
        title: 'Con người',
        sections: [
            { key: 'users', label: 'Người dùng', description: 'Thêm người dùng, gán vai trò và quản lý trạng thái tài khoản.', permissions: ['user:read'] },
            { key: 'teams', label: 'Phòng ban & nhân viên', description: 'Tổ chức phòng ban và sắp xếp nhân viên vào đúng nhóm.', permissions: ['team:read'] },
            { key: 'roles', label: 'Vai trò & quyền hạn', description: 'Quy định mỗi vai trò được xem và được làm gì.', permissions: ['role:read'] },
        ],
    },
    {
        title: 'Liên lạc',
        sections: [
            { key: 'email', label: 'Cấu hình email', description: 'Kết nối hộp thư để CRM gửi email từ địa chỉ của bạn.', permissions: ['setting:read'] },
            { key: 'notifications', label: 'Thông báo', description: 'Chọn sự kiện nào sẽ gửi thông báo cho bạn.', permissions: ['setting:read'] },
        ],
    },
    {
        title: 'Hệ thống',
        sections: [
            { key: 'security', label: 'Bảo mật', description: 'Mật khẩu, phiên đăng nhập và bảo vệ tài khoản.', permissions: ['setting:read'] },
            { key: 'billing', label: 'Gói & thanh toán', description: 'Gói đang dùng, hóa đơn và phương thức thanh toán.', permissions: ['setting:read'] },
        ],
    },
];


export default function SettingsPage() {
    const perm = usePermission();
    const canEdit = perm.has('setting:update');
    const visibleGroups = useMemo(() => GROUPS.map((group) => ({
        ...group,
        sections: group.sections.filter((section) => perm.hasAny(section.permissions)),
    })).filter((group) => group.sections.length > 0), [perm.all]);
    const visibleSections = useMemo(() => visibleGroups.flatMap((group) => group.sections), [visibleGroups]);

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


    const dirty = useMemo(() => JSON.stringify(company) !== JSON.stringify(savedCompany), [company, savedCompany]);
    const activeSection = visibleSections.some((section) => section.key === active)
        ? active
        : visibleSections[0]?.key;
    const current = visibleSections.find((s) => s.key === activeSection);

    useEffect(() => {
        if (visibleSections.some((section) => section.key === active)) return;
        if (visibleSections[0]) setActive(visibleSections[0].key);
    }, [active, visibleSections]);

    /* Tải dữ liệu công ty */
    useEffect(() => {
        let cancelled = false;
        async function loadCompanySettings() {
            if (!perm.has('setting:read')) return;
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
    }, [perm.all]);

    /* Đồng bộ mục đang mở với #hash để chia sẻ link / tải lại vẫn đúng mục */
    useEffect(() => {
        const read = () => {
            const hash = window.location.hash.slice(1);
            const found = visibleSections.find((s) => s.key === hash);
            if (found) setActive(found.key);
        };
        read();
        window.addEventListener('hashchange', read);
        return () => window.removeEventListener('hashchange', read);
    }, [visibleSections]);

    const goTo = (key: SectionKey) => {
        if (!visibleSections.some((section) => section.key === key)) return;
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

    return (
        <div className="min-h-full text-[#14262B]">
            <div className="w-full pb-32">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:flex">
                    {/* Điều hướng — máy tính: nhóm dọc, cố định khi cuộn */}
                    <nav aria-label="Nhóm cài đặt" className="hidden w-60 shrink-0 border-r border-slate-200 bg-slate-50/70 px-3 py-5 lg:block">
                        <div className="space-y-6">
                            {visibleGroups.map((group) => (
                                <div key={group.title}>
                                    <p className="mb-1.5 px-3 text-xs text-slate-400">{group.title}</p>
                                    <ul className="space-y-0.5">
                                        {group.sections.map((s) => {
                                            const isActive = s.key === activeSection;
                                            return (
                                                <li key={s.key}>
                                                    <button
                                                        type="button"
                                                        onClick={() => goTo(s.key)}
                                                        aria-current={isActive ? 'page' : undefined}
                                                        className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A16207] ${
                                                            isActive
                                                                ? 'bg-[#FEF3C7] font-medium text-[#A16207]'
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
                            {visibleSections.map((s) => {
                                const isActive = s.key === activeSection;
                                return (
                                    <button
                                        key={s.key}
                                        type="button"
                                        onClick={() => goTo(s.key)}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`h-9 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A16207] ${
                                            isActive
                                                ? 'border-[#FEF3C7] bg-[#FEF3C7] font-medium text-[#A16207]'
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
                        {!current ? (
                            <div className="p-8 text-sm text-slate-600">Bạn chưa được cấp quyền xem mục cài đặt nào.</div>
                        ) : <>
                        <div className="border-b border-slate-200 px-6 py-4">
                            <h2 className="text-base font-semibold">{current.label}</h2>
                            <p className="mt-0.5 text-sm text-slate-500">{current.description}</p>
                        </div>

                        <div className="space-y-6 p-6">
                            {activeSection === 'company' && (
                                <>
                                    <CompanySection form={company} errors={fieldErrors} onChange={updateCompany} onLogoUpload={handleLogoUpload} uploadingLogo={uploadingLogo} fileInputRef={fileInputRef} canEdit={canEdit} />

                                </>
                            )}
                            {activeSection === 'email' && <EmailSettingsSection canEdit={canEdit} />}
                            {activeSection === 'notifications' && (
                                <NotificationSection values={notify} onToggle={(key, next) => setNotify((prev) => ({ ...prev, [key]: next }))} />
                            )}
                            {activeSection === 'users' && <UsersManagement />}
                            {activeSection === 'pipeline' && <PipelineSection />}
                            {activeSection === 'teams' && <TeamsManagement />}
                            {activeSection === 'roles' && <RolesManagement />}
                            {activeSection === 'security' && <SecuritySection />}
                            {(activeSection === 'fields' || activeSection === 'billing') && <ComingSoon label={current.label} />}
                        </div>
                        </>}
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
                            className="h-9 whitespace-nowrap rounded-lg bg-white px-4 text-sm font-semibold text-[#A16207] hover:bg-[#FEF3C7] focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#14262B] disabled:opacity-60"
                        >
                            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
                        </button>
                    </div>
                </div>
            )}

        </div>
    );
}
