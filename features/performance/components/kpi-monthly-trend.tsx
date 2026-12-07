'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { BarChart3, Table2 } from 'lucide-react';
import ErpSelect from '@/components/ui/erp-select';
import { useAuth } from '@/features/auth/context/auth-context';
import { useApiResource } from '@/lib/api/use-api-resource';
import {
  getKpiDataMonths,
  getScopedKpiDashboard,
  type KpiDepartment,
} from '../api/performance-api';
import type { KpiDashboard } from '../types/performance';
import { historyOptions, historyPoints } from './kpi-history';
import { compactMoney, isMoneyUnit } from './kpi-value-format';

const Chart = dynamic(() => import('./kpi-monthly-trend-chart'), {
  ssr: false,
  loading: () => <div className="executive-chart-skeleton" />,
});

export type MonthlyKpiPoint = {
  month: string;
  actual: number | null;
  target: number | null;
};

function formatCellValue(value: number | null, unit: string) {
  if (value == null) return 'Chưa có dữ liệu';
  if (isMoneyUnit(unit)) return compactMoney(value);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)} ${unit}`;
}

export default function KpiMonthlyTrend({
  department,
  revision = 0,
}: {
  department?: KpiDepartment;
  revision?: number;
}) {
  const { request } = useAuth();
  const [selection, setSelection] = useState('');
  const [showTable, setShowTable] = useState(false);

  const { data, error, loading, refresh } = useApiResource({
    key: `kpi-months:all:${department ?? 'executive'}:${revision}`,
    load: async () => {
      const months = await getKpiDataMonths(request, department);
      const snapshots: KpiDashboard[] = [];
      for (let index = 0; index < months.length; index += 4) {
        snapshots.push(
          ...(await Promise.all(
            months.slice(index, index + 4).map((value) =>
              getScopedKpiDashboard(request, value, department),
            ),
          )),
        );
      }
      return snapshots.sort((a, b) => a.month.localeCompare(b.month));
    },
  });

  const options = historyOptions(data ?? []);
  const selected = options.find((option) => option.value === selection) ?? options[0];
  const displayUnit =
    selected && isMoneyUnit(selected.metric.unitOfMeasure)
      ? 'đồng'
      : (selected?.metric.unitOfMeasure ?? '');
  const points: MonthlyKpiPoint[] = historyPoints(data ?? [], selected);

  const latestWithData = [...points].reverse().find((p) => p.actual != null) ?? points.at(-1);
  const latestPct =
    latestWithData?.actual != null &&
    latestWithData.target != null &&
    latestWithData.target !== 0
      ? (latestWithData.actual / latestWithData.target) * 100
      : null;
  const achievedMonths = points.filter(
    (p) => p.actual != null && p.target != null && p.target > 0 && p.actual >= p.target,
  ).length;

  return (
    <article className="executive-widget kpi-monthly-widget">
      <header className="kpi-monthly-header">
        <div>
          <span>PHÂN TÍCH XU HƯỚNG ĐA KỲ ({points.length} THÁNG)</span>
          <h3>Biểu đồ cột thực tế (MTD) đối chiếu mục tiêu tháng (MP)</h3>
        </div>
        <div className="kpi-monthly-controls">
          <label>
            <span>Chỉ tiêu phân tích</span>
            <ErpSelect
              value={selected?.value ?? ''}
              options={options}
              onChange={setSelection}
            />
          </label>
          {!!points.length && (
            <button
              type="button"
              className="nova-button secondary compact kpi-monthly-toggle"
              aria-expanded={showTable}
              onClick={() => setShowTable((prev) => !prev)}
            >
              {showTable ? <BarChart3 /> : <Table2 />}
              <span>{showTable ? 'Thu gọn bảng' : 'Bảng số liệu'}</span>
            </button>
          )}
        </div>
      </header>

      {loading ? (
        <div className="kpi-monthly-state" role="status">
          <span className="nova-session-spinner" />
          <span>Đang tổng hợp lịch sử KPI qua các tháng…</span>
        </div>
      ) : error ? (
        <div className="kpi-monthly-state error" role="alert">
          <span>{error}</span>
          <button type="button" className="nova-button secondary compact" onClick={refresh}>
            Thử lại
          </button>
        </div>
      ) : !options.length ? (
        <div className="kpi-monthly-state">
          Chưa có số liệu KPI theo ngày trong các tháng để dựng biểu đồ.
        </div>
      ) : (
        <>
          <div className="kpi-monthly-highlights">
            <div>
              <small>
                Thực tế gần nhất
                {latestWithData
                  ? ` (T${Number(latestWithData.month.slice(5))}/${latestWithData.month.slice(0, 4)})`
                  : ''}
              </small>
              <strong>{formatCellValue(latestWithData?.actual ?? null, displayUnit)}</strong>
            </div>
            <div>
              <small>Mục tiêu kỳ gần nhất</small>
              <strong>{formatCellValue(latestWithData?.target ?? null, displayUnit)}</strong>
            </div>
            <div>
              <small>Tỷ lệ hoàn thành</small>
              <strong
                className={
                  latestPct == null
                    ? ''
                    : latestPct >= 100
                      ? 'tone-good'
                      : latestPct >= 85
                        ? 'tone-watch'
                        : 'tone-risk'
                }
              >
                {latestPct == null
                  ? '—'
                  : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(latestPct)}%`}
              </strong>
            </div>
            <div>
              <small>Số tháng đạt chuẩn ≥ 100%</small>
              <strong>
                {achievedMonths}/{points.length} tháng
              </strong>
            </div>
          </div>

          <Chart points={points} unit={displayUnit} />

          {showTable && (
            <div className="kpi-monthly-table-section">
              <div className="ops-table-scroll">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th scope="col" className="name">
                        Kỳ tháng
                      </th>
                      <th scope="col" className="num">
                        Thực tế (MTD)
                      </th>
                      <th scope="col" className="num">
                        Mục tiêu (MP)
                      </th>
                      <th scope="col" className="num">
                        Hoàn thành
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => {
                      const pct =
                        point.actual != null && point.target != null && point.target !== 0
                          ? (point.actual / point.target) * 100
                          : null;
                      const status =
                        pct == null ? 'watch' : pct >= 100 ? 'good' : pct >= 85 ? 'watch' : 'risk';
                      return (
                        <tr key={point.month}>
                          <th scope="row" className="name" data-label="Kỳ tháng">
                            Tháng {Number(point.month.slice(5))}/{point.month.slice(0, 4)}
                          </th>
                          <td className="num" data-label="Thực tế (MTD)">
                            <b>{formatCellValue(point.actual, displayUnit)}</b>
                          </td>
                          <td className="num" data-label="Mục tiêu (MP)">
                            {formatCellValue(point.target, displayUnit)}
                          </td>
                          <td className="num" data-label="Hoàn thành">
                            {pct == null ? (
                              '—'
                            ) : (
                              <span className={`ops-pill tone-${status}`}>
                                {new Intl.NumberFormat('vi-VN', {
                                  maximumFractionDigits: 1,
                                }).format(pct)}
                                %
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
