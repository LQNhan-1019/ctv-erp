'use client';

import {
  BadgeDollarSign,
  CircleAlert,
  Gauge,
  RefreshCw,
  Target,
  TriangleAlert,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import DashboardPeriodPicker, { dashboardPeriodLabel } from '@/components/ui/dashboard-period-picker';
import { useAuth } from '@/features/auth/context/auth-context';
import { useApiResource } from '@/lib/api/use-api-resource';
import type { DashboardWidgetLayout } from '@/features/settings/types/dashboard-layout';
import { getScopedKpiDashboard, type KpiDepartment } from '../api/performance-api';
import type { KpiDashboard, KpiMetricResult, KpiUnitResult } from '../types/performance';
import { layoutStyle, useDashboardLayout } from './dashboard-layout-runtime';
import {
  AlertList,
  DashboardSection,
  MetricCard,
  type DashboardAlert,
  type DashboardTone,
} from './dashboard-widgets';
import KpiMonthlyTrend from './kpi-monthly-trend';
import { exactNumber, metricValue } from './kpi-value-format';
import UnitPerformanceBoard from './unit-performance-board';

const executiveLayoutDefaults: DashboardWidgetLayout[] = [
  'company-overview',
  'finance-summary',
  'sales-summary',
  'people-summary',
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
  return (
    <MetricCard
      label={metric.name}
      value={actual.compact}
      exact={`MTD: ${actual.exact} · MP: ${target.exact} · MTG: ${gap.exact}`}
      targetText={target.compact}
      gapText={gap.compact}
      progress={metric.completionPercent}
      icon={Target}
      tone={tone}
    />
  );
}

function UnitMetrics({ unit, tone }: { unit: KpiUnitResult; tone: DashboardTone }) {
  return (
    <div className="executive-department-metrics">
      {unit.metrics.map((metric) => (
        <Metric key={metric.definitionId} metric={metric} tone={tone} />
      ))}
      <MetricCard
        label="Quỹ thưởng tạm tính"
        value={money(unit.actualFund)}
        exact={`Thành tiền: ${exactNumber(unit.actualFund)} đồng · Quỹ phân bổ: ${exactNumber(unit.allocatedFund)} đồng`}
        targetText={money(unit.allocatedFund)}
        gapText={money(Math.max(0, unit.allocatedFund - unit.actualFund))}
        progress={unit.fundCompletionPercent}
        icon={BadgeDollarSign}
        tone="amber"
      />
    </div>
  );
}

export default function PerformanceDashboard({ department }: { department?: KpiDepartment }) {
  const { request } = useAuth();
  const dashboardLayout = useDashboardLayout(
    request,
    department === 'sales'
      ? 'SALES'
      : department === 'accounting'
        ? 'ACCOUNTING'
        : department === 'hr-admin'
          ? 'HR_ADMIN'
          : 'EXECUTIVE',
    executiveLayoutDefaults,
  );
  const [month, setMonth] = useState(currentMonth);
  const [trendRevision, setTrendRevision] = useState(0);
  const {
    data,
    error,
    loading,
    refresh: refreshCurrent,
  } = useApiResource<KpiDashboard>({
    key: `executive-kpi-dashboard:${department ?? 'all'}:${month}`,
    load: () => getScopedKpiDashboard(request, month, department),
  });
  const refresh = () => {
    refreshCurrent();
    setTrendRevision((value) => value + 1);
  };

  const units = useMemo(() => data?.units ?? [], [data]);
  const board = department
    ? units.find((unit) => unit.type === 'DEPARTMENT')
    : units.find((unit) => unit.code === 'BOARD');
  const departments = units.filter((unit) => unit.type === 'DEPARTMENT' && unit.id !== board?.id);
  const regions = units.filter((unit) => unit.type === 'REGION');
  const vehicles = units.filter((unit) => unit.type === 'VEHICLE');
  const stations = units.filter((unit) => unit.type === 'STATION');
  const allMetrics = units.flatMap((unit) => unit.metrics.map((metric) => ({ unit, metric })));

  const overallCompletion = allMetrics.length
    ? allMetrics.reduce((sum, item) => sum + item.metric.completionPercent, 0) / allMetrics.length
    : 0;

  const alerts: DashboardAlert[] = allMetrics
    .filter(({ metric }) => metric.completionPercent < 85)
    .sort((a, b) => a.metric.completionPercent - b.metric.completionPercent)
    .slice(0, 6)
    .map(({ unit, metric }) => ({
      id: metric.definitionId,
      severity: metric.completionPercent < 60 ? 'danger' : 'warning',
      title: `${unit.name} · ${metric.name}`,
      detail: `${unit.name}: ${metric.name}. Thực tế MTD ${metricValue(metric.mtd, metric.unitOfMeasure, metric.conversionFactor).compact}; mục tiêu tháng MP ${metricValue(metric.monthlyTarget, metric.unitOfMeasure, metric.conversionFactor).compact}. Hoàn thành ${number(metric.completionPercent)}%; khoảng cách mục tiêu ${metricValue(metric.targetGap, metric.unitOfMeasure, metric.conversionFactor).compact}. Kỳ ${month}, dữ liệu đến ${data?.dataThrough ?? '—'}.`,
      meta: `Đạt ${number(metric.completionPercent, 1)}% · ${metric.unitOfMeasure}`,
    }));

  if (!alerts.length && units.length) {
    alerts.push({
      id: 'healthy',
      severity: 'success',
      title: 'Tất cả KPI đều đạt từ 85% mục tiêu trở lên',
      detail:
        'Không có chỉ tiêu nào dưới ngưỡng cảnh báo 85% MP trong kỳ báo cáo đang chọn.',
    });
  }

  const title =
    department === 'sales'
      ? 'Điều hành Kinh doanh'
      : department === 'accounting'
        ? 'Tài chính - Kế toán'
        : department === 'hr-admin'
          ? 'Hành chính Nhân sự'
          : 'Tổng quan điều hành';

  return (
    <div className="nova-account-page executive-page kpi-readable-dashboard has-floating-period">
      <DashboardPeriodPicker
        variant="floating"
        type="MONTH"
        value={month}
        allowedTypes={['MONTH']}
        onChange={(_, value) => setMonth(value)}
      />

      <header className="executive-header">
        <div>
          <p className="nova-eyebrow">
            CTV · DASHBOARD ĐIỀU HÀNH KPI · {dashboardPeriodLabel('MONTH', month).toUpperCase()}
          </p>
          <h1>{title}</h1>
          <span>
            Số liệu thực tế (MTD) tự động tổng hợp theo thời gian thực và đối chiếu trực quan với mục tiêu tháng (MP) của từng đơn vị.
          </span>
        </div>
        <div className="executive-controls is-compact">
          <button
            className="executive-refresh"
            type="button"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={17} className={loading ? 'spinning' : ''} />
            <span>
              Làm mới dữ liệu
              <small>{data?.dataThrough ? `Đến ${data.dataThrough}` : 'Chưa có kỳ dữ liệu'}</small>
            </span>
          </button>
        </div>
      </header>

      <nav className="executive-jump" aria-label="Điều hướng nhanh các phân khu">
        <span>Xem nhanh</span>
        <a href="#company">{department ? 'Tổng quan phòng ban' : 'Toàn công ty'}</a>
        <a href="#monthly">Xu hướng tháng</a>
        {!!departments.length && <a href="#departments">Phòng ban</a>}
        {!!regions.length && <a href="#regions">Khu vực</a>}
        {!!stations.length && <a href="#stations">CHXD</a>}
        {!!vehicles.length && <a href="#vehicles">Xe bồn</a>}
      </nav>

      {loading && (
        <div className="performance-state">
          <span className="nova-session-spinner" />
          Đang tổng hợp MTD, MP và quỹ thưởng các đơn vị…
        </div>
      )}

      {error && (
        <div className="performance-error">
          <TriangleAlert />
          <span>{error}</span>
          <button className="nova-button secondary compact" onClick={refresh}>
            Thử lại
          </button>
        </div>
      )}

      {!loading && !error && !units.length && (
        <div className="performance-empty">
          <CircleAlert />
          <h2>Chưa có cấu hình KPI cho tháng này</h2>
          <p>Hãy sao chép cấu hình từ tháng trước hoặc import file KPI chuẩn của công ty.</p>
        </div>
      )}

      {!loading && !error && !!units.length && (
        <section className="executive-hero-strip" style={{ order: 5 }} aria-label="Chỉ số tổng hợp kỳ">
          <article>
            <small>Chỉ tiêu đang theo dõi</small>
            <strong>{allMetrics.length}</strong>
            <span>Trên {units.length} đơn vị / bộ phận</span>
          </article>
          <article>
            <small>Hoàn thành bình quân</small>
            <strong className={overallCompletion >= 100 ? 'good' : overallCompletion >= 85 ? 'watch' : 'risk'}>
              {number(overallCompletion, 1)}%
            </strong>
            <span>Trung bình toàn bộ KPI trong kỳ</span>
          </article>
          <article>
            <small>Quỹ thưởng thực tế</small>
            <strong>{money(data?.totalActualFund ?? 0)}</strong>
            <span>Tự tính theo mức đạt KPI</span>
          </article>
          <article>
            <small>Quỹ thưởng phân bổ</small>
            <strong>{money(data?.totalAllocatedFund ?? 0)}</strong>
            <span>
              Đạt{' '}
              {data?.totalAllocatedFund
                ? `${number(((data.totalActualFund ?? 0) / data.totalAllocatedFund) * 100, 1)}%`
                : '0%'}{' '}
              quỹ kỳ này
            </span>
          </article>
        </section>
      )}

      {!loading && !error && !!units.length && (
        <>
          <DashboardSection
            id="company"
            eyebrow={department ? 'KẾT QUẢ TRỌNG TÂM PHÒNG BAN' : 'KẾT QUẢ TOÀN CÔNG TY'}
            title="Thực tế lũy kế (MTD) đối chiếu mục tiêu (MP)"
            description={`${allMetrics.length} chỉ tiêu · cập nhật dữ liệu đến ngày ${data?.dataThrough ?? '—'}`}
            tone="blue"
            style={{ order: 10 }}
          >
            {board && <UnitMetrics unit={board} tone="blue" />}

            <div
              className="executive-overview-row"
              style={departments.length ? undefined : { gridTemplateColumns: 'minmax(0,1fr)' }}
            >
              {!!departments.length && (
                <article className="executive-widget wide">
                  <header>
                    <div>
                      <span>SO SÁNH PHÒNG BAN</span>
                      <h3>Biểu đồ tỷ lệ hoàn thành KPI các phòng ban</h3>
                    </div>
                    <b>{departments.length} phòng ban</b>
                  </header>
                  <div className="executive-widget-pad">
                    <UnitPerformanceBoard units={departments} title="Phòng ban" compact />
                  </div>
                </article>
              )}

              <article className="executive-widget alerts">
                <header>
                  <div>
                    <span>CẢNH BÁO TIẾN ĐỘ</span>
                    <h3>Chỉ tiêu cần tập trung đẩy mạnh</h3>
                  </div>
                  <b>{alerts.filter((item) => item.severity !== 'success').length}</b>
                </header>
                <div className="executive-widget-pad">
                  <AlertList items={alerts} />
                </div>
              </article>
            </div>
          </DashboardSection>
        </>
      )}

      <DashboardSection
        id="monthly"
        eyebrow="BIẾN ĐỘNG ĐA KỲ"
        title="Biểu đồ xu hướng thực tế và mục tiêu theo tháng"
        tone="blue"
        style={{ order: 15 }}
      >
        <KpiMonthlyTrend department={department} revision={trendRevision} />
      </DashboardSection>

      {!loading && !error && !!units.length && (
        <>
          {!!departments.length && (
            <DashboardSection
              id="departments"
              eyebrow="CHI TIẾT PHÒNG BAN"
              title="Kết quả KPI theo từng đơn vị phụ trách"
              description="Mỗi thẻ hiển thị rõ số lũy kế MTD, mục tiêu MP, khoảng cách còn lại và thanh tiến độ."
              tone="green"
              style={{ ...layoutStyle(dashboardLayout, 'finance-summary'), order: 20 }}
            >
              <div className="kpi-executive-unit-sections">
                {departments.map((unit, index) => (
                  <article key={unit.id}>
                    <header>
                      <div>
                        <span>PHÒNG BAN</span>
                        <h3>{unit.name}</h3>
                      </div>
                      <b className={averageProgress(unit) >= 100 ? 'good' : ''}>
                        {number(averageProgress(unit), 1)}%
                      </b>
                    </header>
                    <UnitMetrics
                      unit={unit}
                      tone={(index % 2 ? 'violet' : 'green') as DashboardTone}
                    />
                  </article>
                ))}
              </div>
            </DashboardSection>
          )}

          {!!regions.length && (
            <DashboardSection
              id="regions"
              eyebrow="KINH DOANH THEO KHU VỰC"
              title="So sánh kết quả kinh doanh Ba miền"
              description="Biểu đồ cột trực quan và bảng đối chiếu chi tiết từng khu vực."
              tone="violet"
              style={{ ...layoutStyle(dashboardLayout, 'sales-summary'), order: 30 }}
            >
              <UnitPerformanceBoard units={regions} title="Khu vực" />
            </DashboardSection>
          )}

          {!!stations.length && (
            <DashboardSection
              id="stations"
              eyebrow="HỆ THỐNG BÁN LẺ"
              title="Hiệu suất các Cửa hàng Xăng dầu (CHXD)"
              description="Xếp hạng tỷ lệ hoàn thành, biểu đồ cột sản lượng/doanh thu và quỹ thưởng từng CHXD."
              tone="cyan"
              style={{ ...layoutStyle(dashboardLayout, 'people-summary'), order: 40 }}
            >
              <UnitPerformanceBoard units={stations} title="Cửa hàng" />
            </DashboardSection>
          )}

          {!!vehicles.length && (
            <DashboardSection
              id="vehicles"
              eyebrow="ĐỘI XE VẬN TẢI"
              title="Năng suất vận hành Đội xe bồn"
              description="Đối chiếu sản lượng vận chuyển, quãng đường và hiệu suất từng phương tiện."
              tone="amber"
              style={{ order: 100 }}
            >
              <UnitPerformanceBoard units={vehicles} title="Phương tiện" />
            </DashboardSection>
          )}

          <footer className="executive-footer" style={{ order: 110 }}>
            <Gauge size={18} />
            <span>
              Chuỗi dữ liệu chuẩn: Số liệu nhập hằng ngày → Công thức hệ thống → Kết quả MTD & quỹ thưởng tự động.
            </span>
            <b>
              Quỹ thực tế {money(data?.totalActualFund ?? 0)} / {money(data?.totalAllocatedFund ?? 0)}
            </b>
          </footer>
        </>
      )}
    </div>
  );
}
