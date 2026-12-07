'use client';

import { appDialog } from '@/lib/ui/app-dialog';
import { ApiClientError } from '@/lib/api/client';

import { Check, Pencil, Plus, RefreshCw, Save, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/context/auth-context';
import { createPerformanceMetric, deletePerformanceMetric, listPerformanceMetricDepartments, listPerformanceMetrics, updatePerformanceMetric } from '../api/performance-api';
import type { MeasurementUnit, PerformanceDepartment, PerformanceMetric, PerformanceMetricInput } from '../types/performance';

const emptyMetric = (departmentId = ''): PerformanceMetricInput => ({ code: '', name: '', departmentId, scopeLevel: 'COMPANY', subjectCode: 'CTV', subjectName: 'Toàn công ty', measurementUnit: 'COUNT', aggregationMethod: 'SUM', targetDirection: 'AT_LEAST', sortOrder: 100 });
function suggestedMetricCode(name: string, metrics: PerformanceMetric[]) {
  const stem = name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 78);
  const prefix = stem ? `METRIC_${stem}` : 'METRIC';
  const used = new Set(metrics.map((metric) => metric.code));
  for (let sequence = 1; sequence <= 999999; sequence += 1) {
    const code = `${prefix}_${String(sequence).padStart(3, '0')}`;
    if (!used.has(code)) return code;
  }
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
}
const unitLabels: Record<MeasurementUnit, string> = { MILLION_VND: 'Triệu đồng', COUNT: 'Số lượng', CUBIC_METER: 'm³', KM: 'km' };

export default function MetricManagementDialog({ month, onClose, onChanged }: { month: string; onClose: () => void; onChanged: () => void }) {
  const { request } = useAuth();
  const [metrics, setMetrics] = useState<PerformanceMetric[]>([]);
  const [departments, setDepartments] = useState<PerformanceDepartment[]>([]);
  const [draft, setDraft] = useState<PerformanceMetricInput>(emptyMetric());
  const [editingId, setEditingId] = useState('');
  const [customCode, setCustomCode] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const [items, units] = await Promise.all([listPerformanceMetrics(request, month), listPerformanceMetricDepartments(request)]);
      setMetrics(items);
      setDepartments(units);
      setDraft(current => ({ ...current, departmentId: units.some(unit => unit.id === current.departmentId) ? current.departmentId : units[0]?.id ?? '', code: current.code || suggestedMetricCode(current.name, items) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không tải được danh mục chỉ số'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    Promise.all([listPerformanceMetrics(request, month), listPerformanceMetricDepartments(request)])
      .then(([items, units]) => {
        if (!active) return;
        setMetrics(items);
        setDepartments(units);
        setDraft(current => ({ ...current, departmentId: units.some(unit => unit.id === current.departmentId) ? current.departmentId : units[0]?.id ?? '', code: current.code || suggestedMetricCode(current.name, items) }));
      })
      .catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, month]);

  const visible = useMemo(() => { const keyword = query.trim().toLocaleLowerCase('vi'); return metrics.filter(item => !keyword || `${item.code} ${item.name} ${item.departmentName} ${item.subjectName}`.toLocaleLowerCase('vi').includes(keyword)); }, [metrics, query]);

  function edit(metric: PerformanceMetric) {
    setEditingId(metric.id); setCustomCode(true); setError(''); setMessage('');
    setDraft({ code: metric.code, name: metric.name, departmentId: metric.departmentId, scopeLevel: metric.scopeLevel, subjectCode: metric.subjectCode, subjectName: metric.subjectName, measurementUnit: metric.measurementUnit, aggregationMethod: metric.aggregationMethod, targetDirection: metric.targetDirection, sortOrder: metric.sortOrder });
  }
  function reset() { setEditingId(''); setCustomCode(false); setDraft({ ...emptyMetric(departments[0]?.id ?? ''), code: suggestedMetricCode('', metrics) }); }
  async function save() {
    if (!departments.some(department => department.id === draft.departmentId)) { setError('Chọn phòng ban còn hoạt động trong danh sách.'); return; }
    if (!draft.name.trim() || !draft.departmentId || !draft.subjectCode.trim() || !draft.subjectName.trim()) { setError('Tên chỉ số, phòng ban và đối tượng là bắt buộc.'); return; }
    if (customCode && !draft.code.trim()) { setError('Nhập mã tùy chỉnh hoặc bấm Tạo mới để dùng mã tự sinh.'); return; }
    const body = { ...draft, code: customCode ? draft.code.trim().toUpperCase() : '', name: draft.name.trim(), subjectCode: draft.subjectCode.trim().toUpperCase(), subjectName: draft.subjectName.trim() };
    setSaving(true); setError(''); setMessage('');
    try {
      const saved = editingId ? await updatePerformanceMetric(request, editingId, body, month) : await createPerformanceMetric(request, body, month);
      const nextMetrics = [...metrics.filter(item => item.id !== saved.id), saved].sort((a, b) => a.departmentName.localeCompare(b.departmentName, 'vi') || a.sortOrder - b.sortOrder);
      setMetrics(nextMetrics);
      setChanged(true); setMessage(editingId ? `Đã cập nhật chỉ số tháng ${month}.` : `Đã thêm chỉ số ${saved.code} cho tháng ${month}.`);
      setEditingId(''); setCustomCode(false); setDraft({ ...emptyMetric(departments[0]?.id ?? ''), code: suggestedMetricCode('', nextMetrics) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không lưu được chỉ số'); }
    finally { setSaving(false); }
  }
  async function remove(metric: PerformanceMetric) {
    if (!await appDialog.confirm(`Ngừng sử dụng chỉ số “${metric.name}”? Chỉ số sẽ được ẩn trong tháng ${month}; dữ liệu các tháng khác được giữ nguyên.`)) return;
    setSaving(true); setError(''); setMessage('');
    try {
      try {
        await deletePerformanceMetric(request, metric.id, month);
      } catch (reason) {
        if (!(reason instanceof ApiClientError) || reason.code !== 'PERFORMANCE_METRIC_DELETE_DEPENDENCIES_REQUIRED') throw reason;
        const confirmed = await appDialog.confirm(
          `${reason.message}\n\nNếu tiếp tục, các công thức liên quan sẽ được tắt riêng trong tháng ${month}; dữ liệu lịch sử và công thức của tháng khác được giữ nguyên.`,
          { title: 'Xóa chỉ số kèm công thức?', confirmLabel: 'Xóa kèm công thức', cancelLabel: 'Giữ lại', intent: 'danger' },
        );
        if (!confirmed) return;
        await deletePerformanceMetric(request, metric.id, month, true);
      }
      setMetrics(current => current.filter(item => item.id !== metric.id));
      if (editingId === metric.id) reset();
      setChanged(true);
      setMessage(`Đã ẩn chỉ số trong tháng ${month}; dữ liệu lịch sử được bảo toàn.`);
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Không xóa được chỉ số'); }
    finally { setSaving(false); }
  }
  function close() { if (changed) onChanged(); onClose(); }

  return <div className="nova-overlay"><section className="nova-dialog performance-metric-dialog" role="dialog" aria-modal="true" aria-labelledby="metric-dialog-title"><header><div><p>DANH MỤC NHẬP LIỆU</p><h2 id="metric-dialog-title">Quản lý chỉ số dashboard</h2><span>Thêm, sửa hoặc ngừng sử dụng chỉ số cho riêng tháng {month}. Số liệu các tháng khác được giữ nguyên.</span></div><button onClick={close} disabled={saving} aria-label="Đóng"><X/></button></header><div className="nova-dialog-body performance-metric-body">
    {message && <div className="performance-success"><Check/><span>{message}</span></div>}{error && <div className="performance-error"><TriangleAlert/><span>{error}</span></div>}
    {!loading && !error && departments.length === 0 && <div className="performance-error"><TriangleAlert/><span>Không có phòng ban hoặc công ty đang hoạt động để tạo chỉ số.</span></div>}
    <section className="performance-metric-form"><div className="performance-metric-form-title"><div><b>{editingId ? 'Sửa chỉ số' : 'Thêm chỉ số'}</b><span>Mã chỉ số viết hoa, không dấu và dùng dấu gạch dưới.</span></div>{editingId && <button className="nova-button secondary" onClick={reset}>Tạo mới</button>}</div>
      <div className="performance-metric-fields"><label><span>Mã chỉ số {customCode ? '(tùy chỉnh)' : '(tự sinh)'}</span><input value={draft.code} disabled={saving} placeholder="Tự sinh theo tên chỉ số" onChange={event => { setCustomCode(true); setDraft(current => ({ ...current, code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })); }}/><small>{customCode ? 'Mã tùy chỉnh phải chưa được sử dụng trong toàn hệ thống.' : 'Đây là mã gợi ý; backend cấp mã duy nhất toàn hệ thống khi lưu.'}</small></label><label className="wide"><span>Tên chỉ số</span><input value={draft.name} disabled={saving} onChange={event => { const name = event.target.value; setDraft(current => ({ ...current, name, code: !editingId && !customCode ? suggestedMetricCode(name, metrics) : current.code })); }}/></label><label><span>Phòng ban</span><select value={draft.departmentId} disabled={saving} onChange={event => setDraft(current => ({ ...current, departmentId: event.target.value }))}><option value="">Chọn phòng ban</option>{departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label><label><span>Cấp dữ liệu</span><select value={draft.scopeLevel} disabled={saving} onChange={event => setDraft(current => ({ ...current, scopeLevel: event.target.value as PerformanceMetricInput['scopeLevel'] }))}><option value="COMPANY">Toàn công ty</option><option value="REGION">Khu vực</option><option value="VEHICLE">Xe bồn</option><option value="STORE">Cửa hàng</option></select></label><label><span>Mã đối tượng</span><input value={draft.subjectCode} disabled={saving} onChange={event => setDraft(current => ({ ...current, subjectCode: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') }))}/></label><label className="wide"><span>Tên đối tượng</span><input value={draft.subjectName} disabled={saving} onChange={event => setDraft(current => ({ ...current, subjectName: event.target.value }))}/></label><label><span>Đơn vị</span><select value={draft.measurementUnit} disabled={saving} onChange={event => setDraft(current => ({ ...current, measurementUnit: event.target.value as MeasurementUnit }))}>{Object.entries(unitLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label><span>Cách tổng hợp</span><select value={draft.aggregationMethod} disabled={saving} onChange={event => setDraft(current => ({ ...current, aggregationMethod: event.target.value as PerformanceMetricInput['aggregationMethod'] }))}><option value="SUM">Cộng các ngày</option><option value="LAST">Giá trị gần nhất</option></select></label><label><span>Chiều mục tiêu</span><select value={draft.targetDirection} disabled={saving} onChange={event => setDraft(current => ({ ...current, targetDirection: event.target.value as PerformanceMetricInput['targetDirection'] }))}><option value="AT_LEAST">Càng cao càng tốt</option><option value="AT_MOST">Càng thấp càng tốt</option></select></label><label><span>Thứ tự</span><input type="number" min="0" max="100000" value={draft.sortOrder} disabled={saving} onChange={event => setDraft(current => ({ ...current, sortOrder: Number(event.target.value) }))}/></label></div>
      <button className="nova-button primary" disabled={saving || !departments.length} onClick={() => void save()}><Save/>{saving ? 'Đang lưu…' : editingId ? 'Lưu thay đổi' : 'Thêm chỉ số'}</button>
    </section>
    <section className="performance-metric-list"><header><label><Search/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm mã, tên, phòng ban…"/></label><button onClick={() => void load()} disabled={loading || saving} aria-label="Tải lại"><RefreshCw/></button></header>{loading ? <div className="performance-state"><span className="nova-session-spinner"/>Đang tải danh mục…</div> : <div>{visible.map(metric => <article key={metric.id}><div><span>{metric.departmentName} · {metric.subjectName}</span><b>{metric.name}</b><small>{metric.code} · {unitLabels[metric.measurementUnit]} · {metric.aggregationMethod}</small></div><button onClick={() => edit(metric)} disabled={saving} aria-label={`Sửa ${metric.name}`}><Pencil/></button><button className="danger" onClick={() => void remove(metric)} disabled={saving} aria-label={`Xóa ${metric.name}`}><Trash2/></button></article>)}{!visible.length && <div className="performance-state"><Plus/>Chưa có chỉ số phù hợp.</div>}</div>}</section>
  </div><footer><button className="nova-button secondary" onClick={close} disabled={saving}>Đóng</button></footer></section></div>;
}
