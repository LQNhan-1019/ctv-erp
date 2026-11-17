'use client';

import { Building2, CalendarClock, Check, ChevronRight, HardDrive, LayoutDashboard, RefreshCw, Save, Settings, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/context/auth-context';
import { listSystemSettings, updateSystemSetting } from '../api/settings-api';
import type { SystemSetting } from '../types/setting';
import DashboardLayoutEditor from './dashboard-layout-editor';
import ErpSelect from '@/components/ui/erp-select';
import AppBrandingSettings from '@/features/pwa/components/app-branding-settings';

const groupMetadata: Record<string, { label: string; description: string; icon: LucideIcon }> = {
  ORGANIZATION: { label: 'Thông tin doanh nghiệp', description: 'Thông tin pháp lý và liên hệ hiển thị xuyên suốt ERP.', icon: Building2 },
  SYSTEM: { label: 'Thiết lập vận hành', description: 'Múi giờ và quy ước hiển thị dùng chung.', icon: Settings },
  DOCUMENT: { label: 'Hồ sơ & thời hạn', description: 'Cấu hình cảnh báo bảo hiểm, hợp đồng và giấy tờ.', icon: CalendarClock },
  PERFORMANCE_INPUT: { label: 'Khóa nhập dữ liệu dashboard', description: 'Đặt số ngày nhập bù và khóa nhập mới, sửa, xóa số liệu quá hạn. Áp dụng cả Excel và nhập tay, theo giờ Việt Nam.', icon: CalendarClock },
  DASHBOARD: { label: 'Giao diện dashboard', description: 'Kéo thả, sắp xếp và ẩn hiện các khối dashboard theo nhu cầu điều hành.', icon: LayoutDashboard },
  STORAGE: { label: 'Tệp & lưu trữ', description: 'Giới hạn dung lượng file tải lên cho Google Drive và các chức năng nghiệp vụ.', icon: HardDrive },
  AUDIT: { label: 'Lưu trữ nhật ký', description: 'Quy định thời gian giữ lịch sử đăng nhập và thao tác dữ liệu.', icon: ShieldCheck },
};

const settingUnit = (key: string) => key === 'FILE_UPLOAD.MAX_SIZE_MB' ? 'MB / file' : key === 'AUDIT.RETENTION_DAYS' ? 'ngày' : '';

function formatUpdatedAt(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

export default function SystemSettingsPage() {
  const { user, request } = useAuth();
  const canView = user?.permissions.includes('SYSTEM.SETTINGS.VIEW') ?? false;
  const canManage = user?.permissions.includes('SYSTEM.SETTINGS.MANAGE') ?? false;
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [activeGroup, setActiveGroup] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await listSystemSettings(request);
      setSettings(items);
      setDrafts(Object.fromEntries(items.map((item) => [item.key, item.value])));
      setActiveGroup((current) => current || items[0]?.groupCode || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được cấu hình hệ thống');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (!canView) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [canView, load]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const groups = useMemo(() => Array.from(new Set(settings.map((item) => item.groupCode))), [settings]);
  const visibleSettings = settings.filter((item) => item.groupCode === activeGroup);
  const ActiveGroupIcon = groupMetadata[activeGroup]?.icon ?? Settings;
  const changedCount = settings.filter((item) => drafts[item.key] !== item.value).length;

  async function save(setting: SystemSetting) {
    const value = drafts[setting.key] ?? '';
    setSavingKey(setting.key);
    setError('');
    try {
      const updated = await updateSystemSetting(request, setting.key, value);
      setSettings((current) => current.map((item) => item.key === updated.key ? updated : item));
      setDrafts((current) => ({ ...current, [updated.key]: updated.value }));
      setToast('Đã cập nhật ' + updated.displayName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu cấu hình');
    } finally {
      setSavingKey('');
    }
  }

  if (!canView) {
    return <section className="nova-access-denied"><span><ShieldCheck /></span><p>KHÔNG ĐỦ QUYỀN</p><h1>Bạn không thể xem cấu hình hệ thống.</h1><div>Cần permission <code>SYSTEM.SETTINGS.VIEW</code> để truy cập chức năng này.</div></section>;
  }

  return (
    <div className="nova-account-page nova-settings-page">
      <header className="nova-page-header">
        <div><p className="nova-eyebrow">THIẾT LẬP NỀN TẢNG</p><h1>Cấu hình hệ thống</h1><span>Quản lý thông tin doanh nghiệp và quy tắc vận hành dùng chung.</span></div>
        <button className="nova-button secondary" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? 'spin' : ''} />Đồng bộ lại</button>
      </header>

      <section className="nova-settings-summary">
        <div><span><Settings /></span><div><small>CẤU HÌNH ĐANG HOẠT ĐỘNG</small><b>{settings.length} mục thuộc {groups.length} nhóm</b></div></div>
        <div className={changedCount ? 'changed' : ''}><small>THAY ĐỔI CHƯA LƯU</small><b>{changedCount.toString().padStart(2, '0')}</b></div>
      </section>
      <AppBrandingSettings canManage={canManage}/>

      {error && <div className="nova-panel-error"><span>{error}</span><button onClick={() => void load()}>Thử lại</button></div>}
      <section className="nova-settings-layout">
        <nav className="nova-settings-tabs" aria-label="Nhóm cấu hình">
          {groups.map((group) => {
            const meta = groupMetadata[group] ?? { label: group, description: 'Cấu hình dùng chung', icon: Settings };
            return <button key={group} onClick={() => setActiveGroup(group)} className={group === activeGroup ? 'active' : ''}><span><meta.icon /></span><div><b>{meta.label}</b><small>{settings.filter((item) => item.groupCode === group).length} mục</small></div><ChevronRight /></button>;
          })}
        </nav>
        <section className="nova-settings-panel">
          {loading && <div className="nova-inline-loading"><span className="nova-session-spinner" />Đang tải cấu hình…</div>}
          {!loading && activeGroup && (
            <>
              <header>
                <div><span><ActiveGroupIcon /></span><div><p>{activeGroup}</p><h2>{groupMetadata[activeGroup]?.label ?? activeGroup}</h2><small>{groupMetadata[activeGroup]?.description}</small></div></div>
                {!canManage && <em>Chỉ xem</em>}
              </header>
              {activeGroup === 'DASHBOARD' ? <DashboardLayoutEditor request={request} canManage={canManage} /> : <div className="nova-setting-list">
                {visibleSettings.map((setting) => {
                  const changed = drafts[setting.key] !== setting.value;
                  const numeric = setting.valueType === 'INTEGER' || setting.valueType === 'DECIMAL';
                  return (
                    <article key={setting.key} className={changed ? 'changed' : ''}>
                      <div className="nova-setting-copy"><label htmlFor={'setting-' + setting.key}>{setting.displayName}</label><p>{setting.description}</p><code>{setting.key}</code></div>
                      <div className="nova-setting-control">
                        {setting.valueType === 'BOOLEAN' ? (
                          <ErpSelect value={drafts[setting.key] ?? ''} options={[{ value: 'true', label: 'Bật' }, { value: 'false', label: 'Tắt' }]} onChange={value => setDrafts((current) => ({ ...current, [setting.key]: value }))} disabled={!canManage || !setting.editable} ariaLabel={setting.displayName}/>
                        ) : (
                          <input
                            id={'setting-' + setting.key}
                            type={numeric ? 'number' : setting.valueFormat === 'EMAIL' ? 'email' : 'text'}
                            min={setting.minNumeric ?? undefined}
                            max={setting.maxNumeric ?? undefined}
                            maxLength={setting.maxLength ?? undefined}
                            value={drafts[setting.key] ?? ''}
                            onChange={(event) => setDrafts((current) => ({ ...current, [setting.key]: event.target.value }))}
                            disabled={!canManage || !setting.editable}
                          />
                        )}
                        <div><small>{settingUnit(setting.key) && <b>{settingUnit(setting.key)} · </b>}Cập nhật {formatUpdatedAt(setting.updatedAt)}</small><button className="nova-button secondary" onClick={() => void save(setting)} disabled={!changed || !canManage || savingKey === setting.key}><Save />{savingKey === setting.key ? 'Đang lưu…' : 'Lưu'}</button></div>
                      </div>
                    </article>
                  );
                })}
              </div>}
            </>
          )}
        </section>
      </section>
      {toast && <div className="nova-admin-toast"><span><Check /></span>{toast}</div>}
    </div>
  );
}
