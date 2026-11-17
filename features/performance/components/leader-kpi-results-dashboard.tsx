'use client';

import { Activity, BadgeDollarSign, BarChart3, ChevronLeft, ChevronRight, FileSpreadsheet, Gauge, ListTree, RefreshCw, Search, TableProperties, TriangleAlert, WalletCards } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/context/auth-context';
import { useApiResource } from '@/lib/api/use-api-resource';
import { getLeaderKpiResults } from '../api/performance-api';
import type { LeaderKpiDashboard, LeaderKpiIndicator } from '../types/performance';
import DashboardPeriodPicker from '@/components/ui/dashboard-period-picker';
import ErpSelect from '@/components/ui/erp-select';
import ExactValue from './exact-value';
import { exactNumber, compactMoney } from './kpi-value-format';
import type { LeaderKpiChartMode } from './leader-kpi-trend-chart';

const LeaderKpiTrendChart = dynamic(() => import('./leader-kpi-trend-chart'), {
  ssr: false,
  loading: () => <div className="leader-kpi-chart-loading"><span className="nova-session-spinner"/>Đang dựng biểu đồ…</div>,
});

function currentMonth() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
function number(value: number | null, digits = 2) { return value == null ? '—' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(value); }
function dateTime(value: string | null) { return value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'Chưa có dữ liệu'; }
function monthLabel(value: string) { const [year, month] = value.split('-'); return `Tháng ${Number(month)}/${year}`; }
function compactNumber(value: number | null) { if (value == null) return '—'; if (Math.abs(value) < 10_000) return number(value); return new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 2 }).format(value); }
function compactVietnameseAmount(value: number | null) {
  return value == null ? '—' : <ExactValue exact={`${exactNumber(value)} đồng`}>{compactMoney(value)}</ExactValue>;
}
function preciseNumber(value: number | null) {
  return value == null ? '—' : <ExactValue exact={exactNumber(value)}>{compactNumber(value)}</ExactValue>;
}
function valueOn(metric: LeaderKpiIndicator, day: number) { return metric.dailyValues[String(day)] ?? null; }
function signedPercent(value: number | null) { return value == null ? '—' : `${value > 0 ? '+' : ''}${number(value, 1)}%`; }
function paceLabel(status: LeaderKpiIndicator['paceStatus']) { return status === 'ON_TRACK' ? 'Đúng tiến độ' : status === 'BEHIND' ? 'Cần bám sát' : status === 'FAR_BEHIND' ? 'Chậm tiến độ' : 'Chưa đủ dữ liệu'; }
const PAGE_SIZE = 10;

export default function LeaderKpiResultsDashboard() {
  const { request, user } = useAuth();
  const [month, setMonth] = useState(currentMonth);
  const [section, setSection] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedDayOverride, setSelectedDay] = useState<number | null>(null);
  const [chartMetricCode, setChartMetricCode] = useState('');
  const [chartMode, setChartMode] = useState<LeaderKpiChartMode>('CUMULATIVE');
  const [showDailyTable, setShowDailyTable] = useState(false);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'SHEET' | 'CHART'>('CHART');
  const { data, error, loading, refresh } = useApiResource<LeaderKpiDashboard>({ key: `leader-kpi-results:${month}`, load: () => getLeaderKpiResults(request, month) });
  const selectedDay = selectedDayOverride ?? data?.defaultDay ?? 1;
  const canEnter = user?.permissions.includes('PERFORMANCE.DATA.ENTER') ?? false;
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const sectionRows = useMemo(() => (data?.sections ?? []).filter(item => section === 'ALL' || item.code === section).flatMap(item => item.indicators.map(metric => ({ sectionCode: item.code, sectionName: item.name, metric }))), [data, section]);
  const rows = useMemo(() => { const query = search.trim().toLocaleLowerCase('vi'); return sectionRows.filter(item => !query || `${item.metric.name} ${item.sectionName}`.toLocaleLowerCase('vi').includes(query)); }, [search, sectionRows]);
  const filteredSections = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return (data?.sections ?? []).filter(item => section === 'ALL' || item.code === section).map(item => ({
      ...item,
      indicators: item.indicators.filter(metric => !query || `${metric.name} ${item.name}`.toLocaleLowerCase('vi').includes(query)),
    })).filter(item => item.indicators.length > 0);
  }, [data, search, section]);
  const selectedSection = section === 'ALL' ? null : data?.sections.find((item) => item.code === section) ?? null;
  const chartSection = selectedSection
    ?? data?.sections.find(item => item.indicators.some(metric => metric.code === chartMetricCode))
    ?? data?.sections[0]
    ?? null;
  const chartMetric = chartSection?.indicators.find(metric => metric.code === chartMetricCode) ?? chartSection?.indicators[0] ?? null;
  const chartIndicators = chartSection?.indicators.slice(0, 3) ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const populatedDays = (data?.sections ?? []).flatMap(item => item.indicators).reduce((sum, metric) => sum + Object.keys(metric.dailyValues).length, 0);
  const selectedDayCells = sectionRows.reduce((sum, item) => sum + (valueOn(item.metric, selectedDay) == null ? 0 : 1), 0);
  const selectedValue = chartMetric ? valueOn(chartMetric, selectedDay) : null;
  const selectedPreviousDelta = chartMetric?.vsPreviousWorkday[String(selectedDay)] ?? null;
  const selectedAverageDelta = chartMetric?.vsAverageWorkday[String(selectedDay)] ?? null;
  const allocatedFund = chartSection?.allocatedFund ?? data?.totalAllocatedFund ?? null;
  const actualFund = chartSection?.actualFund ?? data?.totalActualFund ?? null;
  const fundCompletion = chartSection?.fundCompletionRate ?? data?.totalFundCompletionRate ?? null;
  return <div className="nova-account-page leader-kpi-page">
    <header className="leader-kpi-hero"><div><p>DASHBOARD KẾT QUẢ KPI</p><h1>Kết quả và quỹ thưởng theo ngày</h1><span>Số thực tế tự cộng dồn MTD; tỷ lệ hoàn thành, chênh lệch và tiền thưởng luôn được tính lại từ công thức hệ thống.</span></div><div><DashboardPeriodPicker type="MONTH" value={month} allowedTypes={['MONTH']} onChange={(_, next) => { setMonth(next); setSection('ALL'); setSelectedDay(null); setChartMetricCode(''); setPage(1); }}/><button onClick={refresh} disabled={loading}><RefreshCw/>{loading ? 'Đang tải' : 'Làm mới'}</button>{canEnter && <Link className="primary" href="/performance/data-entry"><TableProperties/>Nhập số liệu nguồn</Link>}</div></header>
    {error && <div className="performance-error"><TriangleAlert/>{error}<button onClick={refresh}>Thử lại</button></div>}
    {loading && <div className="performance-state"><span className="nova-session-spinner"/>Đang tổng hợp kết quả…</div>}
    {!loading && !error && <>
      <section className="leader-kpi-summary"><article><i><WalletCards/></i><div><span>Tổng quỹ phân bổ</span><b title={number(data?.totalAllocatedFund ?? null)}>{compactVietnameseAmount(data?.totalAllocatedFund ?? null)}</b><small>{monthLabel(month)}</small></div></article><article><i><BadgeDollarSign/></i><div><span>Quỹ thực tế tạm tính</span><b title={number(data?.totalActualFund ?? null)}>{compactVietnameseAmount(data?.totalActualFund ?? null)}</b><small>Tự tính từ số liệu hằng ngày</small></div></article><article><i><Gauge/></i><div><span>Hoàn thành quỹ</span><b>{data?.totalFundCompletionRate == null ? '—' : `${number(data.totalFundCompletionRate * 100, 1)}%`}</b><small>Quỹ thực tế / quỹ phân bổ</small></div></article><article><i><BarChart3/></i><div><span>Chỉ số kết quả</span><b>{data?.totalIndicators ?? 0}</b><small>{data?.sections.length ?? 0} đơn vị theo dõi</small></div></article></section>
      <section className="leader-kpi-meta"><div><b>Nguồn: {data?.sourceFileName ?? 'KPI thực tế theo ngày'}</b><span>Cập nhật gần nhất: {dateTime(data?.importedAt ?? null)} · {populatedDays} ô đã nhập · {selectedDayCells} ô trong ngày đang xem</span></div><label><Search/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên chỉ số…"/></label></section>
      {!data?.sections.length && <section className="leader-kpi-empty"><FileSpreadsheet/><h2>Chưa có cấu hình KPI cho tháng này</h2><p>Quản trị viên cần sao chép hoặc tạo cấu hình ba chỉ tiêu, công thức nguồn và quỹ thưởng cho kỳ được chọn.</p>{canEnter && <Link className="nova-button primary" href="/performance/data-entry"><TableProperties/>Đi đến nhập số liệu nguồn</Link>}</section>}
      {!!data?.sections.length && <section className="leader-kpi-viewbar"><div role="tablist" aria-label="Kiểu hiển thị Dashboard KPI"><button type="button" role="tab" aria-selected={view === 'SHEET'} className={view === 'SHEET' ? 'active' : ''} onClick={() => setView('SHEET')}><FileSpreadsheet/>Bảng Excel</button><button type="button" role="tab" aria-selected={view === 'CHART'} className={view === 'CHART' ? 'active' : ''} onClick={() => setView('CHART')}><BarChart3/>Biểu đồ đơn vị</button></div><label><span>Đơn vị</span><ErpSelect value={section} options={[{ value: 'ALL', label: 'Tất cả đơn vị' }, ...data.sections.map(item => ({ value: item.code, label: `${item.name} (${item.indicators.length})` }))]} onChange={next => { setSection(next); setChartMetricCode(''); setPage(1); }}/></label></section>}
      {!!data?.sections.length && view === 'SHEET' && <section className="leader-kpi-sheet-view" aria-label="Bảng KPI dạng Excel">
        <header><div><p>BẢNG KPI TÍNH THƯỞNG</p><h2>{section === 'ALL' ? 'Toàn công ty' : selectedSection?.name} · {monthLabel(month)}</h2><span>MTD được tính từ số liệu nghiệp vụ của từng phòng ban; MP lấy từ cấu hình tháng. TL%, MTG và Thành tiền được tính khi truy vấn.</span></div><strong>{filteredSections.length} đơn vị</strong></header>
        <div className="leader-kpi-sheet-stack">{filteredSections.map((item) => <article key={item.code} className="leader-kpi-sheet-block"><header><div><span>{item.type}</span><h3>{item.name}</h3></div><dl><div><dt>Quỹ phân bổ</dt><dd>{compactVietnameseAmount(item.allocatedFund)}</dd></div><div><dt>Quỹ thực tế</dt><dd className={(item.actualFund ?? 0) < 0 ? 'negative' : ''}>{compactVietnameseAmount(item.actualFund)}</dd></div><div><dt>Hoàn thành</dt><dd>{item.fundCompletionRate == null ? '—' : `${number(item.fundCompletionRate * 100, 1)}%`}</dd></div></dl></header><div className="leader-kpi-sheet-scroll"><table><caption className="sr-only">KPI của {item.name}</caption><thead><tr><th className="metric">Tên chỉ tiêu</th>{Array.from({ length: days }, (_, index) => <th key={index + 1}>{index + 1}</th>)}<th>MTD</th><th>MP</th><th>TL%</th><th>MTG</th><th>ĐVT</th><th>Ti</th><th className="reward">Thành tiền</th></tr></thead><tbody>{item.indicators.map(metric => <tr key={metric.code}><th scope="row" className="metric"><b>{metric.name}</b><small>{metric.code}</small></th>{Array.from({ length: days }, (_, index) => <td key={index + 1} className={(valueOn(metric, index + 1) ?? 0) < 0 ? 'negative' : ''}>{preciseNumber(valueOn(metric, index + 1))}</td>)}<td className="summary">{preciseNumber(metric.actualToDate)}</td><td className="summary">{preciseNumber(metric.monthResult)}</td><td className="summary">{metric.completionRate == null ? '—' : `${number(metric.completionRate * 100, 1)}%`}</td><td className="summary">{preciseNumber(metric.remainingValue)}</td><td className="summary text">{metric.unit || '—'}</td><td className="summary">{preciseNumber(metric.conversionValue)}</td><td className={`summary reward ${(metric.convertedAmount ?? 0) < 0 ? 'negative' : ''}`} title={number(metric.convertedAmount)}>{compactVietnameseAmount(metric.convertedAmount)}</td></tr>)}</tbody></table></div></article>)}</div>
        {!filteredSections.length && <div className="leader-kpi-no-row">Không có chỉ số phù hợp bộ lọc.</div>}
      </section>}
      {!!data?.sections.length && view === 'CHART' && <section className="leader-kpi-workspace" aria-label="Kết quả KPI theo ngày">
        <section className="leader-kpi-toolbar" aria-label="Bộ lọc dashboard kết quả">
          <div className="leader-kpi-mode-tabs" role="tablist" aria-label="Chế độ biểu đồ"><button type="button" role="tab" aria-selected={chartMode === 'CUMULATIVE'} className={chartMode === 'CUMULATIVE' ? 'active' : ''} onClick={() => setChartMode('CUMULATIVE')}><Activity/>Lũy kế</button><button type="button" role="tab" aria-selected={chartMode === 'DAILY'} className={chartMode === 'DAILY' ? 'active' : ''} onClick={() => setChartMode('DAILY')}><BarChart3/>Theo ngày</button></div>
          <label><span>Chỉ số lũy kế</span><ErpSelect value={chartMetric?.code ?? ''} options={(chartSection?.indicators ?? []).map(metric => ({ value: metric.code, label: metric.name }))} onChange={setChartMetricCode}/></label>
          <label><span>Ngày cần xem</span><ErpSelect value={String(selectedDay)} options={Array.from({ length: days }, (_, index) => ({ value: String(index + 1), label: `Ngày ${index + 1}` }))} onChange={next => setSelectedDay(Number(next))}/></label>
        </section>
        <section className="leader-kpi-metric-summary" aria-label="Tóm tắt chỉ số đang xem"><article><span>Lũy kế MTD</span><b>{preciseNumber(chartMetric?.actualToDate ?? null)}</b><small>{chartMetric?.unit ?? 'Chưa có ĐVT'}</small></article><article><span>Mục tiêu tháng</span><b>{preciseNumber(chartMetric?.monthResult ?? null)}</b><small>MP đã cấu hình</small></article><article><span>Hoàn thành</span><b>{chartMetric?.completionRate == null ? '—' : `${number(chartMetric.completionRate * 100, 1)}%`}</b><small className={`pace ${chartMetric?.paceStatus?.toLowerCase() ?? 'no_data'}`}>{paceLabel(chartMetric?.paceStatus ?? 'NO_DATA')} · nhịp {chartMetric?.pacePercent == null ? '—' : `${number(chartMetric.pacePercent, 1)}%`}</small></article><article><span>Còn thiếu</span><b>{preciseNumber(chartMetric?.remainingValue ?? null)}</b><small>Để đạt MP</small></article><article><span>Dự phóng cuối tháng</span><b>{preciseNumber(chartMetric?.forecastMonth ?? null)}</b><small>Từ trung bình ngày làm việc</small></article></section>
        <section className="leader-kpi-fund-strip" aria-label="Quỹ thưởng trong phạm vi đang xem"><div><span>Phạm vi</span><b>{chartSection?.name ?? 'Toàn công ty'}</b></div><div><span>Quỹ phân bổ</span><b>{compactVietnameseAmount(allocatedFund)}</b></div><div><span>Quỹ thực tế</span><b className={(actualFund ?? 0) < 0 ? 'negative' : ''}>{compactVietnameseAmount(actualFund)}</b></div><div><span>Hoàn thành quỹ</span><b>{fundCompletion == null ? '—' : `${number(fundCompletion * 100, 1)}%`}</b></div></section>
        {!!data?.warnings.length && <section className="leader-kpi-warning" aria-label="Cảnh báo chất lượng dữ liệu"><TriangleAlert/><div><b>Dữ liệu cần kiểm tra</b>{data.warnings.map(message => <span key={message}>{message}</span>)}</div></section>}
        <section className="leader-kpi-chart-panel">
          <header><div><p>{chartMode === 'DAILY' ? 'SO SÁNH BỘ 3 KPI THEO NGÀY' : 'LŨY KẾ SO VỚI MỤC TIÊU'}</p><h2>{chartMode === 'DAILY' ? chartSection?.name : chartMetric?.name ?? 'Chưa có chỉ số'}</h2><span>{chartMode === 'DAILY' ? 'Cột thể hiện % kế hoạch ngày; đường biểu diễn trung bình của ba chỉ tiêu' : `${chartMetric?.unit ?? 'Chưa khai báo đơn vị'} · thực tế, kế hoạch và dự phóng cuối tháng`}</span></div><button type="button" className="leader-kpi-table-toggle" aria-expanded={showDailyTable} onClick={() => setShowDailyTable(current => !current)}><ListTree/>{showDailyTable ? 'Ẩn bảng' : 'Xem bảng'}</button></header>
          {chartMetric ? <LeaderKpiTrendChart mode={chartMode} month={month} indicators={chartIndicators} selectedMetric={chartMetric} dailyComparison={chartSection?.dailyComparison ?? []} selectedDay={selectedDay} onSelectDay={setSelectedDay}/> : <div className="leader-kpi-chart-empty">Chưa có chỉ số để vẽ biểu đồ.</div>}
          <footer className="leader-kpi-selected-day"><button type="button" onClick={() => setSelectedDay(Math.max(1, selectedDay - 1))} disabled={selectedDay <= 1} aria-label="Ngày trước"><ChevronLeft/></button><div><span>Ngày đang chọn</span><b>{selectedDay}/{Number(month.slice(5, 7))}</b></div><div><span>Giá trị</span><b title={number(selectedValue)}>{preciseNumber(selectedValue)}</b></div><div><span>So ngày làm việc trước</span><b className={selectedPreviousDelta == null ? '' : selectedPreviousDelta < 0 ? 'negative' : 'positive'}>{signedPercent(selectedPreviousDelta)}</b></div><div><span>So trung bình trước đó</span><b className={selectedAverageDelta == null ? '' : selectedAverageDelta < 0 ? 'negative' : 'positive'}>{signedPercent(selectedAverageDelta)}</b></div><button type="button" onClick={() => setSelectedDay(Math.min(days, selectedDay + 1))} disabled={selectedDay >= days} aria-label="Ngày sau"><ChevronRight/></button></footer>
        </section>
        {showDailyTable && <section className="leader-kpi-table-panel">
          <header><div><p>CHI TIẾT KẾT QUẢ</p><h2>Dữ liệu ngày {selectedDay}/{Number(month.slice(5, 7))}</h2></div><span>{rows.length} chỉ số</span></header>
          <div className="leader-kpi-table-wrap"><table><caption className="sr-only">Chi tiết kết quả KPI ngày {selectedDay}, chọn tên chỉ số để cập nhật biểu đồ.</caption><thead><tr><th scope="col">Nhóm / chỉ số</th><th scope="col" className="numeric">Ngày {selectedDay}</th><th scope="col" className="numeric">So ngày làm việc trước</th><th scope="col" className="numeric">MTD</th><th scope="col" className="numeric">MP</th><th scope="col" className="numeric">TL%</th><th scope="col" className="numeric">MTG</th><th scope="col" className="numeric">ĐVT</th><th scope="col" className="numeric">Ti</th><th scope="col" className="numeric">Thành tiền</th></tr></thead><tbody>{visibleRows.map(item => { const daily = valueOn(item.metric, selectedDay); const delta = item.metric.vsPreviousWorkday[String(selectedDay)] ?? null; return <tr key={`${item.sectionCode}-${item.metric.code}`} className={chartMetric?.code === item.metric.code ? 'active' : ''}><td><button type="button" className="leader-kpi-row-select" aria-pressed={chartMetric?.code === item.metric.code} onClick={() => setChartMetricCode(item.metric.code)}><span className="leader-kpi-section-tag">{item.sectionName}</span><b>{item.metric.name}</b><small>{item.metric.unit || 'Chưa có đơn vị'}</small></button></td><td className="numeric"><strong title={number(daily)}>{preciseNumber(daily)}</strong></td><td className={`numeric ${delta == null ? '' : delta < 0 ? 'negative' : 'positive'}`}>{signedPercent(delta)}</td><td className="numeric" title={number(item.metric.actualToDate)}>{preciseNumber(item.metric.actualToDate)}</td><td className="numeric" title={number(item.metric.monthResult)}>{preciseNumber(item.metric.monthResult)}</td><td className="numeric">{item.metric.completionRate == null ? '—' : `${number(item.metric.completionRate * 100, 1)}%`}</td><td className="numeric" title={number(item.metric.remainingValue)}>{preciseNumber(item.metric.remainingValue)}</td><td className="numeric">{item.metric.unit || '—'}</td><td className="numeric" title={number(item.metric.conversionValue)}>{preciseNumber(item.metric.conversionValue)}</td><td className="numeric" title={number(item.metric.convertedAmount)}>{compactVietnameseAmount(item.metric.convertedAmount)}</td></tr>; })}{!visibleRows.length && <tr><td colSpan={10} className="leader-kpi-no-row">Không có chỉ số phù hợp bộ lọc.</td></tr>}</tbody></table></div>
          {pageCount > 1 && <footer><span>Trang {currentPage}/{pageCount}</span><div><button disabled={currentPage === 1} onClick={() => setPage(Math.max(1, currentPage - 1))} aria-label="Trang trước"><ChevronLeft/></button><button disabled={currentPage === pageCount} onClick={() => setPage(Math.min(pageCount, currentPage + 1))} aria-label="Trang sau"><ChevronRight/></button></div></footer>}
        </section>}
      </section>}
    </>}
    </div>;
}
