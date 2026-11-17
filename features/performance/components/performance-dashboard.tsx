'use client';

import { BadgeDollarSign, Building2, CircleAlert, Gauge, RefreshCw, Target, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import DashboardPeriodPicker from '@/components/ui/dashboard-period-picker';
import { useAuth } from '@/features/auth/context/auth-context';
import { useApiResource } from '@/lib/api/use-api-resource';
import { getScopedKpiDashboard, type KpiDepartment } from '../api/performance-api';
import KpiMonthlyTrend from './kpi-monthly-trend';
import ExactValue from './exact-value';
import { metricValue, exactNumber } from './kpi-value-format';
import type { KpiDashboard, KpiMetricResult, KpiUnitResult } from '../types/performance';
import {
  AlertList, ComparisonTable, DashboardSection, MetricCard, ProgressDonut,
  type DashboardAlert, type DashboardTone, type TableColumn,
} from './dashboard-widgets';
import { layoutStyle, useDashboardLayout } from './dashboard-layout-runtime';
import type { DashboardWidgetLayout } from '@/features/settings/types/dashboard-layout';

type UnitRow = { id: string; name: string; metrics: KpiMetricResult[]; progress: number };

const executiveLayoutDefaults: DashboardWidgetLayout[] = [
  'company-overview', 'finance-summary', 'sales-summary', 'people-summary',
].map((widgetKey) => ({ widgetKey, visible: true, width: 'FULL' }));

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function number(value: number, digits = 2) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(value);
}

function money(value: number) {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000_000) return `${number(value / 1_000_000_000)} tỷ`;
  if (absolute >= 1_000_000) return `${number(value / 1_000_000)} triệu`;
  return `${number(value, 0)} đ`;
}

function averageProgress(unit: KpiUnitResult) {
  return unit.metrics.length
    ? unit.metrics.reduce((sum, metric) => sum + metric.completionPercent, 0) / unit.metrics.length
    : 0;
}

function Metric({ metric, tone = 'blue' }: { metric: KpiMetricResult; tone?: DashboardTone }) {
  const actual = metricValue(metric.mtd, metric.unitOfMeasure, metric.conversionFactor);
  const target = metricValue(metric.monthlyTarget, metric.unitOfMeasure, metric.conversionFactor);
  const gap = metricValue(metric.targetGap, metric.unitOfMeasure, metric.conversionFactor);
  return <MetricCard
    label={metric.name}
    value={actual.compact}
    exact={`MTD: ${actual.exact} · MP: ${target.exact} · MTG: ${gap.exact}`}
    caption={`MP ${target.compact} · MTG ${gap.compact}`}
    progress={metric.completionPercent}
    icon={Target}
    tone={tone}
  />;
}

function UnitMetrics({ unit, tone }: { unit: KpiUnitResult; tone: DashboardTone }) {
  return <div className="executive-department-metrics">
    {unit.metrics.map((metric) => <Metric key={metric.definitionId} metric={metric} tone={tone}/>)}
    <MetricCard label="Thành tiền" value={money(unit.actualFund)} exact={`Thành tiền: ${exactNumber(unit.actualFund)} đồng · Quỹ phân bổ: ${exactNumber(unit.allocatedFund)} đồng`} caption={`Quỹ phân bổ ${money(unit.allocatedFund)}`} progress={unit.fundCompletionPercent} icon={BadgeDollarSign} tone="amber"/>
  </div>;
}

function OperationsTable({ units, title }: { units: KpiUnitResult[]; title: string }) {
  const rows: UnitRow[] = units.map((unit) => ({ id: unit.id, name: unit.name, metrics: unit.metrics, progress: averageProgress(unit) }));
  const labels = units[0]?.metrics ?? [];
  const columns: TableColumn<UnitRow>[] = [
    { key: 'name', label: title, render: (row) => <b className="executive-row-name"><i/>{row.name}</b> },
    ...[0, 1, 2].map((index): TableColumn<UnitRow> => ({
      key: `metric-${index}`, label: labels[index]?.name ?? `Chỉ tiêu ${index + 1}`, align: 'right',
      render: (row) => row.metrics[index] ? <ExactValue exact={metricValue(row.metrics[index].mtd, row.metrics[index].unitOfMeasure, row.metrics[index].conversionFactor).exact}>{metricValue(row.metrics[index].mtd, row.metrics[index].unitOfMeasure, row.metrics[index].conversionFactor).compact}</ExactValue> : '—',
    })),
    { key: 'progress', label: 'TL% bình quân', align: 'right', render: (row) => <b>{number(row.progress)}%</b> },
  ];
  return <ComparisonTable columns={columns} rows={rows}/>;
}

export default function PerformanceDashboard({ department }: { department?: KpiDepartment }) {
  const { request } = useAuth();
  const dashboardLayout = useDashboardLayout(request, department === 'sales' ? 'SALES' : department === 'accounting' ? 'ACCOUNTING' : department === 'hr-admin' ? 'HR_ADMIN' : 'EXECUTIVE', executiveLayoutDefaults);
  const [month, setMonth] = useState(currentMonth);
  const [trendRevision, setTrendRevision] = useState(0);
  const { data, error, loading, refresh: refreshCurrent } = useApiResource<KpiDashboard>({
    key: `executive-kpi-dashboard:${department ?? 'all'}:${month}`,
    load: () => getScopedKpiDashboard(request, month, department),
  });
  const refresh = () => { refreshCurrent(); setTrendRevision(value => value + 1); };

  const units = useMemo(() => data?.units ?? [], [data]);
  const board = department ? units.find((unit) => unit.type === 'DEPARTMENT') : units.find((unit) => unit.code === 'BOARD');
  const departments = units.filter((unit) => unit.type === 'DEPARTMENT' && unit.id !== board?.id);
  const regions = units.filter((unit) => unit.type === 'REGION');
  const vehicles = units.filter((unit) => unit.type === 'VEHICLE');
  const stations = units.filter((unit) => unit.type === 'STATION');
  const allMetrics = units.flatMap((unit) => unit.metrics.map((metric) => ({ unit, metric })));
  const alerts: DashboardAlert[] = allMetrics.filter(({ metric }) => metric.completionPercent < 85)
    .sort((a, b) => a.metric.completionPercent - b.metric.completionPercent).slice(0, 6)
    .map(({ unit, metric }) => ({
      id: metric.definitionId,
      severity: metric.completionPercent < 60 ? 'danger' : 'warning',
      title: `${unit.name} · ${metric.name}`,
      detail: `${unit.name}: ${metric.name}. Thực tế MTD ${metricValue(metric.mtd, metric.unitOfMeasure, metric.conversionFactor).compact}; mục tiêu tháng MP ${metricValue(metric.monthlyTarget, metric.unitOfMeasure, metric.conversionFactor).compact}. Hoàn thành ${number(metric.completionPercent)}%; khoảng cách mục tiêu ${metricValue(metric.targetGap, metric.unitOfMeasure, metric.conversionFactor).compact}. Cảnh báo vì tỷ lệ dưới 85% mục tiêu tháng, chưa điều chỉnh theo số ngày đã qua. Kỳ ${month}, dữ liệu đến ${data?.dataThrough ?? '—'}.`,
      meta: `${number(metric.completionPercent)}% · ${metric.unitOfMeasure}`,
    }));
  if (!alerts.length && units.length) alerts.push({ id: 'healthy', severity: 'success', title: 'Không có KPI dưới ngưỡng cảnh báo', detail: 'Không có chỉ tiêu nào dưới 85% MP. Đây là ngưỡng so với mục tiêu cả tháng, không phải dự báo tiến độ theo ngày.' });
  const title = department === 'sales' ? 'Điều hành Kinh doanh' : department === 'accounting' ? 'Tài chính - Kế toán' : department === 'hr-admin' ? 'Hành chính Nhân sự' : 'Tổng quan điều hành';

  return <div className="nova-account-page executive-page kpi-readable-dashboard">
    <header className="executive-header"><div><p className="nova-eyebrow">CTV · DASHBOARD KPI</p><h1>{title}</h1><span>MTD được tính realtime từ số liệu nghiệp vụ nhân viên nhập và đối chiếu với MP của từng đơn vị.</span></div><div className="executive-controls"><DashboardPeriodPicker type="MONTH" value={month} allowedTypes={['MONTH']} onChange={(_, value) => setMonth(value)}/><button className="executive-refresh" type="button" onClick={refresh} disabled={loading}><RefreshCw size={17} className={loading ? 'spinning' : ''}/><span>Làm mới dữ liệu<small>{data?.dataThrough ?? 'Chưa có kỳ dữ liệu'}</small></span></button></div></header>

    <nav className="executive-jump"><span>Xem nhanh</span><a href="#company">{department ? 'Tổng quan phòng ban' : 'Toàn công ty'}</a><a href="#monthly">Theo tháng</a>{!!departments.length && <a href="#departments">Phòng ban</a>}{!!regions.length && <a href="#regions">Khu vực</a>}{!!stations.length && <a href="#stations">CHXD</a>}{!!vehicles.length && <a href="#vehicles">Xe bồn</a>}</nav>
    {loading && <div className="performance-state"><span className="nova-session-spinner"/>Đang tính MTD, MP và tiền thưởng…</div>}
    {error && <div className="performance-error"><TriangleAlert/>{error}<button className="nova-button secondary" onClick={refresh}>Thử lại</button></div>}

    {!loading && !error && !units.length && <div className="performance-empty"><CircleAlert/><h2>Chưa có cấu hình KPI cho tháng này</h2><p>Hãy sao chép cấu hình tháng hoặc import file KPI chuẩn.</p></div>}
    <DashboardSection id="monthly" eyebrow="KẾT QUẢ THEO THÁNG" title="Biến động thực tế và mục tiêu" tone="blue" style={{ order: 11 }}>
      <KpiMonthlyTrend department={department} revision={trendRevision}/>
    </DashboardSection>
    {!loading && !error && !!units.length && <>
      <DashboardSection id="company" eyebrow={department ? 'KẾT QUẢ PHÒNG BAN' : 'KẾT QUẢ TOÀN CÔNG TY'} title="MTD so với MP" description={`${allMetrics.length} chỉ tiêu · dữ liệu đến ${data?.dataThrough ?? '—'}`} tone="blue" style={{ order: 10 }}>
        {board && <UnitMetrics unit={board} tone="blue"/>}
        <div className="executive-overview-row" style={departments.length ? undefined : { gridTemplateColumns: 'minmax(0,1fr)' }}>
          {!!departments.length && <article className="executive-widget wide"><header><div><span>TIẾN ĐỘ PHÒNG BAN</span><h3>So sánh tỷ lệ hoàn thành KPI</h3></div><b>{departments.length} phòng ban</b></header>
            <div className="kpi-executive-department-list">{departments.map((unit) => <article key={unit.id}><div><Building2/><span><b>{unit.name}</b><small>{unit.metrics.map((metric) => `${metric.name}: ${metricValue(metric.mtd, metric.unitOfMeasure, metric.conversionFactor).compact} / ${metricValue(metric.monthlyTarget, metric.unitOfMeasure, metric.conversionFactor).compact}`).join(' · ')}</small></span></div><ProgressDonut value={averageProgress(unit)} label="TL% bình quân" detail={`Thành tiền ${money(unit.actualFund)}`} tone="green"/></article>)}</div>
          </article>}
          <article className="executive-widget alerts"><header><div><span>CẢNH BÁO KPI</span><h3>Chỉ tiêu cần theo dõi</h3></div><b>{alerts.filter((item) => item.severity !== 'success').length}</b></header><AlertList items={alerts}/></article>
        </div>
      </DashboardSection>


      {!!departments.length && <DashboardSection id="departments" eyebrow="PHÒNG BAN" title="Kết quả theo đơn vị phụ trách" description="Mỗi ô hiển thị MTD, MP, MTG và tỷ lệ hoàn thành từ dữ liệu nhập hằng ngày." tone="green" style={{ ...layoutStyle(dashboardLayout, 'finance-summary'), order: 20 }}>
        <div className="kpi-executive-unit-sections">{departments.map((unit, index) => <article key={unit.id}><header><div><span>PHÒNG BAN</span><h3>{unit.name}</h3></div><b>{number(averageProgress(unit))}%</b></header><UnitMetrics unit={unit} tone={(index % 2 ? 'violet' : 'green') as DashboardTone}/></article>)}</div>
      </DashboardSection>}

      {!!regions.length && <DashboardSection id="regions" eyebrow="KINH DOANH THEO KHU VỰC" title="MTD của ba miền" tone="violet" style={{ ...layoutStyle(dashboardLayout, 'sales-summary'), order: 30 }}><article className="executive-widget"><OperationsTable units={regions} title="Khu vực"/></article></DashboardSection>}
      {!!vehicles.length && <DashboardSection id="vehicles" eyebrow="ĐỘI XE BỒN" title="Hiệu suất vận tải" tone="amber" style={{ order: 100 }}><article className="executive-widget"><OperationsTable units={vehicles} title="Phương tiện"/></article></DashboardSection>}
      {!!stations.length && <DashboardSection id="stations" eyebrow="CỬA HÀNG XĂNG DẦU" title="Kết quả CHXD" tone="cyan" style={{ ...layoutStyle(dashboardLayout, 'people-summary'), order: 40 }}><article className="executive-widget"><OperationsTable units={stations} title="Cửa hàng"/></article></DashboardSection>}

      <footer className="executive-footer" style={{ order: 110 }}><Gauge size={17}/><span>Số liệu nguồn theo ngày → công thức KPI → kết quả dashboard; không nhập trực tiếp kết quả cuối.</span><b>Quỹ thực tế {money(data?.totalActualFund ?? 0)} / {money(data?.totalAllocatedFund ?? 0)}</b></footer>
    </>}
  </div>;
}
