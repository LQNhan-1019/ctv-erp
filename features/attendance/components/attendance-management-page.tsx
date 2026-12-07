'use client';

import { appDialog } from '@/lib/ui/app-dialog';

import { Check, Clock3, Download, FileText, RefreshCw, Save, ShieldCheck, Trash2, TriangleAlert, Upload, UserRound, Users, X, type LucideIcon } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { ApiRequestOptions } from '@/lib/api/client';
import { useAuth } from '@/features/auth/context/auth-context';
import ShiftDefinitionPanel from './shift-definition-panel';
import ShiftAssignmentPanel from './shift-assignment-panel';
import AttendanceExportDialog from './attendance-export-dialog';
import AttendanceImportDialog from './attendance-import-dialog';
import {
  adjustAttendance, decideAttendanceAbsence, deleteAttendanceAbsenceFile, getAttendanceDashboard,
  deleteAttendanceData, deleteAttendanceIdentifier, getTimesheet, listAttendanceIdentifiers, listEmployees, listShifts, listSources, saveAttendanceIdentifier, syncAmis, syncDevice,
  listAttendanceAbsenceFiles, uploadAttendanceAbsenceFile,
} from '../api/attendance-api';
import type { AbsenceEvidenceFile, AttendanceDashboard, AttendanceIdentifier, AttendanceImportResult, AttendanceShift, AttendanceSource, DailyAttendance, EmployeeOption, Timesheet } from '../types/attendance';
type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

type Tab = 'overview' | 'timesheet' | 'shiftDefinitions' | 'scheduling' | 'sync';
const statusLabels: Record<string, string> = {
  PRESENT: 'Đủ công', LATE: 'Đi trễ', ABSENT: 'Vắng không phép', AUTHORIZED_LEAVE: 'Nghỉ có phép', MISSING_CHECK_IN: 'Quên check-in',
  MISSING_CHECK_OUT: 'Quên check-out', SCHEDULED: 'Đã xếp ca', OFF_DAY: 'Nghỉ tuần',
  HOLIDAY: 'Ngày lễ', UNASSIGNED: 'Chưa xếp ca',
};
const currentMonth = () => new Date().toISOString().slice(0, 7);
const time = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '—';
const localInput = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

export default function AttendanceManagementPage() {
  const { user, request, download } = useAuth();
  const canView = user?.permissions.includes('HR.ATTENDANCE.VIEW') ?? false;
  const canManage = user?.permissions.includes('HR.ATTENDANCE.MANAGE') ?? false;
  const canAdjust = user?.permissions.includes('HR.ATTENDANCE.ADJUST') ?? false;
  const canSync = user?.permissions.includes('HR.ATTENDANCE.SYNC') ?? false;
  const canExport = user?.permissions.includes('HR.ATTENDANCE.EXPORT') ?? false;
  const canImport = user?.permissions.includes('HR.ATTENDANCE.IMPORT') ?? false;
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(currentMonth);
  const [businessUnitId, setBusinessUnitId] = useState('');
  const [dashboard, setDashboard] = useState<AttendanceDashboard | null>(null);
  const [timesheet, setTimesheet] = useState<Timesheet | null>(null);
  const [shifts, setShifts] = useState<AttendanceShift[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [sources, setSources] = useState<AttendanceSource[]>([]);
  const [editingDay, setEditingDay] = useState<DailyAttendance | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true); setError('');
    try {
      const [overview, sheet, shiftItems, employeeItems, sourceItems] = await Promise.allSettled([
        getAttendanceDashboard(request, month), getTimesheet(request, month, businessUnitId), listShifts(request),
        (canManage || canExport || canImport || canSync) ? listEmployees(request) : Promise.resolve([]),
        canSync ? listSources(request) : Promise.resolve([]),
      ]);
      if (overview.status === 'fulfilled') setDashboard(overview.value);
      if (sheet.status === 'fulfilled') setTimesheet(sheet.value);
      if (shiftItems.status === 'fulfilled') setShifts(shiftItems.value);
      if (employeeItems.status === 'fulfilled') setEmployees(employeeItems.value);
      if (sourceItems.status === 'fulfilled') setSources(sourceItems.value);
      const failed = [overview, sheet, shiftItems, employeeItems, sourceItems]
        .find((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failed) throw failed.reason;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu chấm công'); }
    finally { setLoading(false); }
  }, [businessUnitId, canExport, canImport, canManage, canSync, canView, month, request]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const dayNumbers = useMemo(() => Array.from({ length: timesheet?.daysInMonth ?? 0 }, (_, index) => index + 1), [timesheet]);
  const departments=useMemo(()=>Array.from(new Map(employees.map(item=>[item.businessUnitId,item.businessUnitName])).entries()),[employees]);

  async function execute(label: string, action: () => Promise<unknown>) {
    setBusy(label); setError(''); setMessage('');
    try { await action(); setMessage('Đã cập nhật dữ liệu chấm công.'); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể xử lý yêu cầu'); }
    finally { setBusy(''); }
  }

  async function exportWorkbook(businessUnitId = '', templateId = '') {
    setBusy('export');
    try {
      const params = new URLSearchParams({ month });
      if (businessUnitId) params.set('businessUnitId', businessUnitId);
      if (templateId) params.set('templateId', templateId);
      const blob = await download(`/api/hr/attendance/export?${params.toString()}`);
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      const department = businessUnitId
        ? departments.find(([id]) => id === businessUnitId)?.[1] ?? 'phong-ban'
        : 'tong-hop';
      const departmentSlug = department.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const [year, selectedMonth] = month.split('-');
      anchor.href = url; anchor.download = `bang-cham-cong-${departmentSlug}-${selectedMonth}-${year}.xlsx`; anchor.click(); URL.revokeObjectURL(url);
      setExportOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể xuất bảng công'); }
    finally { setBusy(''); }
  }

  async function imported(result: AttendanceImportResult) {
    setMessage(result.message);
    await load();
  }

  if (!canView) return <section className="nova-access-denied"><span><ShieldCheck /></span><p>KHÔNG ĐỦ QUYỀN</p><h1>Bạn không thể xem chấm công.</h1><div>Cần permission <code>HR.ATTENDANCE.VIEW</code>.</div></section>;
  return <div className="nova-account-page attendance-page">
    <header className="nova-page-header attendance-header">
      <div><p className="nova-eyebrow">CHẤM CÔNG & PHÂN CA</p><h1>Trung tâm chấm công</h1><span>Dữ liệu AMIS và file Excel được chuẩn hóa trước khi tự động tính công.</span></div>
      <div className="attendance-actions"><input aria-label="Tháng" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />{canImport && <button className="nova-button secondary" onClick={() => setImportOpen(true)}><Upload />Import Excel</button>}{canExport && <button className="nova-button primary" disabled={busy === 'export'} onClick={() => setExportOpen(true)}><Download />Xuất Excel</button>}</div>
    </header>
    <nav className="attendance-tabs">{([['overview', 'Tổng quan'], ['timesheet', 'Bảng công'], ['shiftDefinitions', 'Tạo ca'], ['scheduling', 'Phân ca'], ['sync', 'Nguồn dữ liệu']] as const).map(([value, label]) => <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{label}</button>)}</nav>
    {error && <div className="performance-error"><TriangleAlert />{error}</div>}
    {message && <div className="performance-success"><Check />{message}</div>}
    {loading && <div className="performance-state"><span className="nova-session-spinner" />Đang tổng hợp dữ liệu…</div>}

    {!loading && tab === 'overview' && dashboard && <Overview data={dashboard} />}
    {!loading && tab === 'timesheet' && timesheet && <section className="attendance-panel">
      <header><div><h2>Bảng công tháng {Number(month.slice(5))}</h2><p><b>V</b>: không có lượt chấm — chọn nghỉ phép/không phép. <b>!</b>: chỉ có một lượt chấm — nhấn để bổ sung giờ còn thiếu.</p></div><label className="attendance-department-filter"><span>Phòng ban</span><select value={businessUnitId} onChange={event=>setBusinessUnitId(event.target.value)}><option value="">Tất cả phòng ban</option>{departments.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></header>
      <div className="attendance-grid-wrap"><table className="attendance-grid"><thead><tr><th className="sticky employee">Nhân viên</th>{dayNumbers.map((day) => <th key={day}>{day}</th>)}<th>Tổng công</th></tr></thead><tbody>
        {timesheet.employees.map((employee) => { const byDay = new Map(employee.days.map((day) => [Number(day.workDate.slice(-2)), day])); return <tr key={employee.employeeId}><th className="sticky employee"><b>{employee.fullName}</b><small>{employee.employeeCode} · {employee.departmentName}</small></th>{dayNumbers.map((number) => { const day = byDay.get(number); return <td key={number}>{day ? <button title={`${statusLabels[day.status] ?? day.status} · ${time(day.checkIn)}–${time(day.checkOut)}`} className={`attendance-code ${day.status.toLowerCase()}`} onClick={() => canAdjust && setEditingDay(day)}>{day.workCode ?? (day.status === 'ABSENT' ? 'V' : '!')}</button> : '—'}</td>; })}<td className="attendance-total">{employee.payrollDays}</td></tr>; })}
      </tbody></table></div>
    </section>}

    {!loading && tab === 'shiftDefinitions' && (canManage ? <ShiftDefinitionPanel request={request} shifts={shifts} busy={busy} execute={execute} /> : <section className="attendance-panel"><p>Bạn chỉ có quyền xem ca làm việc.</p></section>)}
    {!loading && tab === 'scheduling' && (canManage ? <ShiftAssignmentPanel request={request} shifts={shifts} employees={employees} busy={busy} execute={execute} /> : <section className="attendance-panel"><p>Bạn không có quyền phân ca.</p></section>)}

    {!loading && tab === 'sync' && <SyncPanel request={request} sources={sources} employees={employees} canSync={canSync} busy={busy} execute={execute} />}
    {editingDay && <AttendanceDayDialog day={editingDay} request={request} download={download} close={() => setEditingDay(null)} saved={async () => { setMessage('Đã cập nhật ngày công.'); await load(); }} />}
    <AttendanceExportDialog open={exportOpen} month={month} request={request} busy={busy} close={() => setExportOpen(false)} execute={execute} onExport={exportWorkbook} />
    <AttendanceImportDialog open={importOpen} request={request} download={download} sources={sources} close={() => setImportOpen(false)} onImported={imported} />
  </div>;
}

function AttendanceDayDialog({ day, request, download, close, saved }: {
  day: DailyAttendance;
  request: Request;
  download: (path: string) => Promise<Blob>;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const absenceMode = ['ABSENT', 'AUTHORIZED_LEAVE'].includes(day.status);
  const missingPunchMode = ['MISSING_CHECK_IN', 'MISSING_CHECK_OUT'].includes(day.status);
  const [decision, setDecision] = useState<'AUTHORIZED' | 'UNAUTHORIZED'>(day.absenceType === 'AUTHORIZED' ? 'AUTHORIZED' : 'UNAUTHORIZED');
  const [files, setFiles] = useState<AbsenceEvidenceFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refreshFiles = useCallback(async () => {
    if (!absenceMode) return;
    try { setFiles(await listAttendanceAbsenceFiles(request, day.recordId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không đọc được file minh chứng'); }
  }, [absenceMode, day.recordId, request]);

  useEffect(() => { const timer = window.setTimeout(() => void refreshFiles(), 0); return () => window.clearTimeout(timer); }, [refreshFiles]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true); setError('');
    try {
      if (absenceMode) {
        await decideAttendanceAbsence(request, day.recordId, decision, String(data.get('reason') ?? '').trim() || null);
        const selected = data.get('evidence');
        if (decision === 'AUTHORIZED' && selected instanceof File && selected.size > 0) {
          await uploadAttendanceAbsenceFile(request, day.recordId, selected);
        }
      } else {
        await adjustAttendance(request, day.recordId, {
          checkIn: data.get('checkIn') || null,
          checkOut: data.get('checkOut') || null,
          reason: data.get('reason'),
        });
      }
      await saved();
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật ngày công');
    } finally { setSaving(false); }
  }

  async function openFile(file: AbsenceEvidenceFile) {
    setError('');
    try {
      const blob = await download(`/api/hr/attendance/records/${day.recordId}/absence/files/${file.id}/content`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.target = '_blank'; anchor.rel = 'noopener'; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không mở được file minh chứng'); }
  }

  async function removeFile(file: AbsenceEvidenceFile) {
    if (!await appDialog.confirm(`Xóa file “${file.fileName}”?`)) return;
    setError('');
    try { await deleteAttendanceAbsenceFile(request, day.recordId, file.id); await refreshFiles(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không xóa được file minh chứng'); }
  }

  const missingDetail = day.checkIn == null && day.checkOut != null
    ? 'Thiếu giờ chấm vào' : day.checkIn != null && day.checkOut == null
      ? 'Thiếu giờ chấm ra' : 'Không có đủ cặp giờ vào/ra';
  const suggestedCheckIn = day.checkIn ?? (missingPunchMode ? day.scheduledStart : null);
  const suggestedCheckOut = day.checkOut ?? (missingPunchMode ? day.scheduledEnd : null);

  return <div className="nova-overlay"><section className="nova-dialog attendance-adjust"><header><div><p>{absenceMode ? 'XÁC NHẬN VẮNG / NGHỈ PHÉP' : missingPunchMode ? 'BỔ SUNG LƯỢT CHẤM CÔNG' : 'HIỆU CHỈNH CHẤM CÔNG'}</p><h2>{day.workDate}</h2><span>{absenceMode ? 'Không có giờ vào và giờ ra. Hệ thống mặc định V · 0 công.' : missingPunchMode ? `${missingDetail}. Giờ còn thiếu được đề xuất theo ca; lưu lại để hệ thống tự tính công.` : 'Mọi thay đổi đều được lưu lịch sử và nhật ký hoạt động.'}</span></div><button type="button" onClick={close}><X /></button></header><form onSubmit={submit}><div className="nova-dialog-body">
    {error && <div className="performance-error attendance-adjust-error"><TriangleAlert />{error}</div>}
    {absenceMode ? <>
      <fieldset className="attendance-absence-options"><legend>Hình thức vắng</legend><label className={decision === 'AUTHORIZED' ? 'selected authorized' : ''}><input type="radio" name="decision" value="AUTHORIZED" checked={decision === 'AUTHORIZED'} onChange={() => setDecision('AUTHORIZED')} /><span><b>Có phép</b><small>Tính P · 1 ngày công</small></span></label><label className={decision === 'UNAUTHORIZED' ? 'selected unauthorized' : ''}><input type="radio" name="decision" value="UNAUTHORIZED" checked={decision === 'UNAUTHORIZED'} onChange={() => setDecision('UNAUTHORIZED')} /><span><b>Không phép</b><small>Tính V · 0 ngày công</small></span></label></fieldset>
      <label className="attendance-adjust-wide"><span>Lý do / ghi chú</span><textarea className="nova-textarea" name="reason" maxLength={500} defaultValue={day.absenceReason ?? ''} placeholder="Ví dụ: Nghỉ bệnh, đã báo trưởng phòng…" /></label>
      {decision === 'AUTHORIZED' && <label className="attendance-adjust-wide attendance-evidence-input"><span>Đơn nghỉ phép hoặc ảnh tin nhắn</span><input name="evidence" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx" /><small>Hỗ trợ ảnh, PDF, Word; dung lượng theo giới hạn upload trong Cài đặt hệ thống.</small></label>}
      {!!files.length && <div className="attendance-evidence-list"><strong>Minh chứng đã lưu</strong>{files.map(file => <article key={file.id}><FileText /><button type="button" className="attendance-evidence-name" onClick={() => void openFile(file)}>{file.fileName}</button><small>{Math.max(1, Math.round(file.fileSize / 1024))} KB</small><button type="button" className="attendance-evidence-delete" aria-label={`Xóa ${file.fileName}`} onClick={() => void removeFile(file)}><Trash2 /></button></article>)}</div>}
    </> : <>
      <label><span>Giờ vào{day.checkIn == null && missingPunchMode ? ' cần bổ sung' : ''}</span><input name="checkIn" type="datetime-local" defaultValue={localInput(suggestedCheckIn)} required /></label><label><span>Giờ ra{day.checkOut == null && missingPunchMode ? ' cần bổ sung' : ''}</span><input name="checkOut" type="datetime-local" defaultValue={localInput(suggestedCheckOut)} required /></label><label className="attendance-adjust-wide"><span>Lý do</span><textarea className="nova-textarea" name="reason" required maxLength={500} placeholder={missingPunchMode ? 'Ví dụ: Quên chấm công, bổ sung theo xác nhận của quản lý…' : undefined} /></label>
    </>}
  </div><footer><button type="button" className="nova-button secondary" disabled={saving} onClick={close}>Hủy</button><button className="nova-button primary" disabled={saving}><Save />{saving ? 'Đang lưu…' : absenceMode ? 'Lưu xác nhận' : missingPunchMode ? 'Bổ sung và tính công' : 'Lưu hiệu chỉnh'}</button></footer></form></section></div>;
}

function Overview({ data }: { data: AttendanceDashboard }) {
  const cards: [string, number, LucideIcon][] = [['Nhân sự trong kỳ', data.totalEmployees, Users], ['Nhân sự đi trễ', data.lateEmployees, Clock3], ['Lượt đi trễ', data.lateOccurrences, TriangleAlert], ['Quên check-in/out', data.missingCheckIns + data.missingCheckOuts, TriangleAlert], ['Lượt vắng', data.absences, UserRound]];
  return <><section className="attendance-kpis">{cards.map(([label, value, CardIcon]) => <article key={label}><span><CardIcon /></span><div><small>{label}</small><b>{value}</b></div></article>)}</section><section className="attendance-two-columns"><div className="attendance-panel"><header><div><h2>Cảnh báo cần xử lý</h2><p>Ai đi trễ, quên check-in/check-out hoặc vắng.</p></div></header><div className="attendance-issues">{data.issues.length ? data.issues.slice(0, 20).map((issue) => <article key={issue.recordId}><time>{new Intl.DateTimeFormat('vi-VN').format(new Date(issue.workDate))}</time><div><b>{issue.employeeName}</b><small>{issue.employeeCode} · {issue.departmentName}</small></div><em className={issue.status.toLowerCase()}>{issue.description}</em></article>) : <p>Không có cảnh báo trong tháng.</p>}</div></div><div className="attendance-panel"><header><div><h2>Theo phòng ban</h2><p>So sánh ngoại lệ chấm công giữa các đơn vị.</p></div></header><div className="attendance-departments">{data.departments.map((department) => <article key={department.departmentCode}><div><b>{department.departmentName}</b><small>{department.employees} nhân sự</small></div><span>Trễ <b>{department.lateOccurrences}</b></span><span>Thiếu log <b>{department.missingPunches}</b></span><span>Vắng <b>{department.absences}</b></span></article>)}</div></div></section></>;
}

function SyncPanel({ request, sources, employees, canSync, busy, execute }: { request: Request; sources: AttendanceSource[]; employees: EmployeeOption[]; canSync: boolean; busy: string; execute: (label: string, action: () => Promise<unknown>) => Promise<void> }) {
  const filteredSources = sources.filter((item) => item.type === 'AMIS_TIMESHEET' || item.type === 'ATTENDANCE_DEVICE');
  const [sourceId, setSourceId] = useState('');
  const selected = filteredSources.find((item) => item.id === sourceId) ?? filteredSources.find((item) => item.type === 'ATTENDANCE_DEVICE') ?? filteredSources[0];
  const selectedId = selected?.id ?? '';
  const isDevice = selected?.type === 'ATTENDANCE_DEVICE';
  const [from, setFrom] = useState(currentMonth() + '-01'); const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [identifiers, setIdentifiers] = useState<AttendanceIdentifier[]>([]);
  const [mappingDrafts, setMappingDrafts] = useState<Array<{ key: string; externalAttendanceId: string; employeeId: string }>>([]);
  const [mappingSaving, setMappingSaving] = useState(false); const [mappingProgress, setMappingProgress] = useState(''); const [mappingError, setMappingError] = useState('');
  async function refreshIdentifiers() { if (!selectedId) return setIdentifiers([]); try { setIdentifiers(await listAttendanceIdentifiers(request, selectedId)); } catch { setIdentifiers([]); } }
  useEffect(() => { const timer = window.setTimeout(() => { if (!selectedId) setIdentifiers([]); else void listAttendanceIdentifiers(request, selectedId).then(setIdentifiers).catch(() => setIdentifiers([])); }, 0); return () => window.clearTimeout(timer); }, [request, selectedId]);
  async function run(replaceExisting: boolean) { if (!selectedId) return; await execute('sync', () => isDevice ? syncDevice(request, selectedId, from, to, replaceExisting) : syncAmis(request, selectedId, from, to, replaceExisting)); await refreshIdentifiers(); }
  async function clear() { if (!selectedId || !await appDialog.confirm(`Xóa toàn bộ log ${isDevice ? 'máy chấm công' : 'AMIS'} từ ${from} đến ${to}?`)) return; await execute('delete-data', () => deleteAttendanceData(request, isDevice ? 'DEVICE' : 'AMIS', selectedId, from, to)); }
  function addMappingDraft() {
    setMappingError('');
    setMappingProgress('');
    setMappingDrafts((current) => [...current, {
      key: String(Date.now()) + '-' + Math.random().toString(36).slice(2),
      externalAttendanceId: '',
      employeeId: '',
    }]);
  }
  async function saveMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || mappingSaving || !mappingDrafts.length) return;
    const rows = mappingDrafts.map((row) => ({ ...row, externalAttendanceId: row.externalAttendanceId.trim() }));
    if (rows.some((row) => !row.externalAttendanceId || !row.employeeId)) {
      setMappingError('Hãy nhập ID máy và chọn nhân viên cho tất cả các dòng.');
      return;
    }
    if (new Set(rows.map((row) => row.externalAttendanceId)).size !== rows.length
      || new Set(rows.map((row) => row.employeeId)).size !== rows.length) {
      setMappingError('Danh sách đang có ID máy hoặc nhân viên bị lặp. Mỗi ID và mỗi nhân viên chỉ ánh xạ một lần cho nguồn này.');
      return;
    }

    setMappingSaving(true);
    setMappingError('');
    setMappingProgress('Đang lưu 0/' + rows.length + ' ánh xạ…');
    let savedCount = 0;
    try {
      for (const row of rows) {
        const saved = await saveAttendanceIdentifier(request, {
          connectionId: selectedId,
          externalAttendanceId: row.externalAttendanceId,
          employeeId: row.employeeId,
          sourceEmployeeCode: null,
          sourceEmployeeName: null,
        });
        setIdentifiers((current) => [
          ...current.filter((item) => item.externalAttendanceId !== saved.externalAttendanceId && item.employeeId !== saved.employeeId),
          saved,
        ].sort((left, right) => left.employeeName.localeCompare(right.employeeName, 'vi')));
        setMappingDrafts((current) => current.filter((item) => item.key !== row.key));
        savedCount += 1;
        setMappingProgress('Đang lưu ' + savedCount + '/' + rows.length + ' ánh xạ…');
      }
      setMappingProgress('Đã lưu ' + savedCount + ' ánh xạ cho ' + (selected?.name ?? 'nguồn đã chọn') + '.');
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : 'Không thể lưu ánh xạ.';
      setMappingError('Đã lưu ' + savedCount + '/' + rows.length + '. Các dòng chưa lưu vẫn được giữ lại. ' + detail);
    } finally {
      setMappingSaving(false);
    }
  }
  async function removeMapping(item: AttendanceIdentifier) {
    if (!await appDialog.confirm('Xóa ánh xạ này?')) return;
    setMappingSaving(true);
    setMappingError('');
    try {
      await deleteAttendanceIdentifier(request, item.id);
      setIdentifiers((current) => current.filter((currentItem) => currentItem.id !== item.id));
      setMappingProgress('Đã xóa ánh xạ ' + item.externalAttendanceId + '.');
    } catch (cause) {
      setMappingError(cause instanceof Error ? cause.message : 'Không thể xóa ánh xạ.');
    } finally {
      setMappingSaving(false);
    }
  }
  return <section className="attendance-panel attendance-sync">
    <header><div><h2>Lấy dữ liệu chấm công</h2><p>Chọn kết nối AMIS hoặc máy chấm công, đặt khoảng ngày rồi lấy log vào bảng công. ID nguồn chưa khớp sẽ hiện trong danh sách ánh xạ.</p></div></header>
    {!canSync ? <p>Bạn chỉ có quyền xem, không có quyền đồng bộ.</p> : <>
      <div className="attendance-sync-grid">
        <label><span>Nguồn chấm công</span><select value={selectedId} disabled={mappingSaving || mappingDrafts.length > 0} onChange={(event) => { setSourceId(event.target.value); setMappingError(''); setMappingProgress(''); }} required><option value="">Chọn AMIS hoặc máy chấm công</option>{filteredSources.map((source) => <option key={source.id} value={source.id}>{source.type === 'ATTENDANCE_DEVICE' ? 'Máy' : 'AMIS'} · {source.name} · {source.code}</option>)}</select></label>
        <label><span>Từ ngày</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required /></label>
        <label><span>Đến ngày</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} required /></label>
      </div>
      {!filteredSources.length && <div className="nova-info-note"><TriangleAlert /><span>Chưa có kết nối AMIS hoặc máy chấm công đang hoạt động. Tạo kết nối trong Cấu hình hệ thống → Kết nối hệ thống.</span></div>}
      {isDevice && <div className="nova-info-note"><TriangleAlert /><span>Máy cần được kết nối mạng từ backend. UDP legacy chỉ hỗ trợ thiết bị ZKTeco tương thích; TCP/IP cần URL connector/SDK của hãng.</span></div>}
      <div className="attendance-sync-actions">
        <button className="nova-button primary" disabled={!selectedId || busy === 'sync'} onClick={() => void run(false)}><RefreshCw />{isDevice ? 'Lấy log từ máy' : 'Đồng bộ AMIS'}</button>
        <button className="nova-button secondary" disabled={!selectedId || busy === 'sync'} onClick={async () => { if (await appDialog.confirm('Log trong khoảng ngày chọn sẽ bị xóa rồi đọc lại từ nguồn. Tiếp tục?')) void run(true); }}><RefreshCw />Xóa & lấy lại</button>
        <button className="nova-button danger" disabled={!selectedId || busy === 'delete-data'} onClick={() => void clear()}><Trash2 />Xóa log đã nạp</button>
      </div>
      <details className="attendance-identifier-panel">
        <summary><b>Hướng dẫn kết nối máy và cấu hình IP / biến môi trường</b></summary>
        <ol className="attendance-connection-guide">
          <li>Trong <b>Cấu hình hệ thống → Kết nối hệ thống</b>, thêm loại <b>Máy chấm công trực tiếp</b>, nhập mã máy, model, IP LAN cố định (hoặc DDNS), cổng thiết bị, rồi lưu và kiểm tra kết nối.</li>
          <li>IP/cổng phải truy cập được từ máy chạy backend. Dùng DHCP reservation để IP không đổi; nếu backend chạy Docker, kiểm tra container có route tới LAN thiết bị. Không nhập IP máy vào phần URL connector.</li>
          <li>Chọn <b>UDP legacy</b> cho ZKTeco tương thích (mặc định cổng 4370, cần mở UDP). Chọn <b>TCP/IP qua SDK</b> khi có connector của hãng; URL lấy log phải truy cập được từ backend và trả danh sách sự kiện.</li>
          <li>Ô tên biến chỉ lưu tên, ví dụ <code>ERP_ATTENDANCE_DEVICE_KEY</code> hoặc <code>ERP_ATTENDANCE_CONNECTOR_TOKEN</code>. Đặt giá trị thật trong môi trường của tiến trình/container backend rồi khởi động lại backend. Không đặt secret trong frontend.</li>
          <li>Sau khi kết nối hoạt động, chọn máy ở ô Nguồn chấm công, chọn ngày và bấm <b>Lấy log từ máy</b>. Ghép ID máy với nhân viên ERP ở phần ánh xạ phía dưới nếu hệ thống chưa tự ghép bằng mã nhân viên.</li>
        </ol>
      </details>
      <section className="attendance-identifier-panel"><header><div><h3>Ánh xạ ID máy / AMIS → nhân viên ERP</h3><p>ID chấm công là mã riêng của nguồn, có thể khác mã nhân viên ERP.</p></div></header>
        <form onSubmit={saveMapping}>
          <div className="attendance-mapping-drafts">
            {mappingDrafts.map((row, index) => <div className="attendance-mapping-draft-row" key={row.key}>
              <input value={row.externalAttendanceId} onChange={(event) => setMappingDrafts((current) => current.map((item) => item.key === row.key ? { ...item, externalAttendanceId: event.target.value } : item))} placeholder="ID chấm công trên máy" aria-label={'ID chấm công dòng ' + (index + 1)} required disabled={mappingSaving} />
              <select value={row.employeeId} onChange={(event) => setMappingDrafts((current) => current.map((item) => item.key === row.key ? { ...item, employeeId: event.target.value } : item))} aria-label={'Nhân viên dòng ' + (index + 1)} required disabled={mappingSaving}>
                <option value="">Chọn nhân viên ERP</option>
                {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.fullName}</option>)}
              </select>
              <button type="button" className="attendance-mapping-remove" aria-label={'Bỏ dòng ' + (index + 1)} title="Bỏ dòng" disabled={mappingSaving} onClick={() => setMappingDrafts((current) => current.filter((item) => item.key !== row.key))}><Trash2 /></button>
            </div>)}
          </div>
          <div className="attendance-mapping-actions">
            <button type="button" className="nova-button secondary" disabled={!selectedId || mappingSaving} onClick={addMappingDraft}><Users />Thêm dòng ánh xạ</button>
            <button type="submit" className="nova-button primary" disabled={!selectedId || !mappingDrafts.length || mappingSaving}><Save />{mappingSaving ? mappingProgress : 'Lưu ' + mappingDrafts.length + ' ánh xạ'}</button>
          </div>
        </form>
        {mappingProgress && <p className="attendance-mapping-progress" role="status">{mappingProgress}</p>}
        {mappingError && <div className="attendance-mapping-error" role="alert"><TriangleAlert />{mappingError}</div>}
        <div className="attendance-identifier-list">{identifiers.map((item) => <article key={item.id}><code>{item.externalAttendanceId}</code><span>→</span><div><b>{item.employeeName}</b><small>{item.employeeCode}</small></div><button className="danger" aria-label="Xóa ánh xạ" disabled={mappingSaving} onClick={() => void removeMapping(item)}><Trash2 /></button></article>)}{selectedId && !identifiers.length && <p>Chưa có ánh xạ cho nguồn này.</p>}</div>
      </section>
    </>}</section>;
}
