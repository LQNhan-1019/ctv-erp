'use client';

import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Medal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useState, type CSSProperties } from 'react';
import ExactValue from './exact-value';
import { compactMoney, isMoneyUnit, metricValue } from './kpi-value-format';
import type { KpiUnitResult } from '../types/performance';
import type { UnitChartDatum } from './unit-comparison-chart';

const UnitComparisonChart = dynamic(() => import('./unit-comparison-chart'), {
  ssr: false,
  loading: () => <div className="executive-chart-skeleton" />,
});

type Status = 'good' | 'watch' | 'risk';

const percent = (value: number) =>
  `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`;

function statusOf(value: number): Status {
  if (value >= 100) return 'good';
  if (value >= 85) return 'watch';
  return 'risk';
}

const statusLabel: Record<Status, string> = {
  good: 'Đạt mục tiêu',
  watch: 'Cần theo dõi',
  risk: 'Dưới ngưỡng',
};

function averageProgress(unit: KpiUnitResult) {
  return unit.metrics.length
    ? unit.metrics.reduce((sum, metric) => sum + metric.completionPercent, 0) / unit.metrics.length
    : 0;
}

function barWidth(value: number) {
  return `${Math.max(3, Math.min(100, (Math.max(0, value) / 120) * 100))}%`;
}

const COLLAPSED_LIMIT = 10;

export default function UnitPerformanceBoard({
  units,
  title,
  compact = false,
}: {
  units: KpiUnitResult[];
  title: string;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [sortKey, setSortKey] = useState<'progress' | 'name'>('progress');
  const [chartMetricKey, setChartMetricKey] = useState<string>('PERCENT');
  const [visualTab, setVisualTab] = useState<'COLUMNS' | 'RANKING'>('COLUMNS');

  const rows = useMemo(() => {
    const mapped = units.map((unit) => ({ unit, progress: averageProgress(unit) }));
    return mapped.sort((a, b) =>
      sortKey === 'progress'
        ? b.progress - a.progress
        : a.unit.name.localeCompare(b.unit.name, 'vi'),
    );
  }, [sortKey, units]);

  const labels = useMemo(() => units[0]?.metrics ?? [], [units]);
  const average = rows.length
    ? rows.reduce((sum, row) => sum + row.progress, 0) / rows.length
    : 0;
  const goodCount = rows.filter((row) => row.progress >= 100).length;
  const riskCount = rows.filter((row) => row.progress < 85).length;
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_LIMIT);

  const rankingSource = useMemo(
    () => [...rows].sort((a, b) => b.progress - a.progress),
    [rows],
  );
  const ranking = expanded ? rankingSource : rankingSource.slice(0, COLLAPSED_LIMIT);
  const rankOf = useMemo(
    () => new Map(rankingSource.map((row, index) => [row.unit.id, index + 1])),
    [rankingSource],
  );

  const chartConfig = useMemo(() => {
    if (chartMetricKey === 'FUND') {
      const data: UnitChartDatum[] = ranking.map((r) => ({
        id: r.unit.id,
        shortName: r.unit.name,
        fullName: r.unit.name,
        actual: r.unit.actualFund,
        target: r.unit.allocatedFund,
        completionPercent: r.unit.fundCompletionPercent,
      }));
      return { mode: 'FUND' as const, unitLabel: 'đồng', data };
    }

    if (chartMetricKey.startsWith('METRIC:')) {
      const metricIdx = Number(chartMetricKey.slice(7));
      const sample = labels[metricIdx];
      const factor = sample && !isMoneyUnit(sample.unitOfMeasure) ? sample.conversionFactor || 1 : 1;
      const data: UnitChartDatum[] = ranking.map((r) => {
        const m = r.unit.metrics[metricIdx];
        return {
          id: r.unit.id,
          shortName: r.unit.name,
          fullName: r.unit.name,
          actual: m ? m.mtd / factor : 0,
          target: m ? m.monthlyTarget / factor : null,
          completionPercent: m?.completionPercent ?? 0,
        };
      });
      return {
        mode: 'METRIC' as const,
        unitLabel: sample?.unitOfMeasure ?? '',
        data,
      };
    }

    const data: UnitChartDatum[] = ranking.map((r) => ({
      id: r.unit.id,
      shortName: r.unit.name,
      fullName: r.unit.name,
      actual: r.progress,
      target: 100,
      completionPercent: r.progress,
    }));
    return { mode: 'PERCENT' as const, unitLabel: '%', data };
  }, [chartMetricKey, labels, ranking]);

  if (!rows.length) {
    return <div className="executive-table-empty">Chưa có dữ liệu trong kỳ này.</div>;
  }

  return (
    <div className={`ops-board${compact ? ' is-compact' : ''}`}>
      <div className="ops-summary" role="list" aria-label={`Tổng hợp ${title}`}>
        <div role="listitem">
          <small>Tổng số {title.toLowerCase()}</small>
          <b>{rows.length}</b>
        </div>
        <div role="listitem" className={`tone-${statusOf(average)}`}>
          <small>TL% hoàn thành BQ</small>
          <b>{percent(average)}</b>
        </div>
        <div role="listitem" className="tone-good">
          <small>Đạt chuẩn ≥ 100%</small>
          <b>
            {goodCount}/{rows.length}
          </b>
        </div>
        <div role="listitem" className="tone-risk">
          <small>Dưới ngưỡng 85%</small>
          <b>{riskCount}</b>
        </div>
      </div>

      {/* Interactive Column Chart & Leaderboard Card */}
      <section className="ops-visual-card" aria-label={`Biểu đồ so sánh theo ${title}`}>
        <header className="ops-visual-header">
          <div className="ops-visual-tabs" role="tablist" aria-label="Kiểu trực quan">
            <button
              type="button"
              role="tab"
              aria-selected={visualTab === 'COLUMNS'}
              className={visualTab === 'COLUMNS' ? 'active' : ''}
              onClick={() => setVisualTab('COLUMNS')}
            >
              <BarChart3 />
              <span>Biểu đồ cột</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={visualTab === 'RANKING'}
              className={visualTab === 'RANKING' ? 'active' : ''}
              onClick={() => setVisualTab('RANKING')}
            >
              <ListOrdered />
              <span>Thanh xếp hạng</span>
            </button>
          </div>

          {visualTab === 'COLUMNS' && (
            <div className="ops-metric-pills" role="group" aria-label="Chỉ số vẽ cột">
              <button
                type="button"
                className={chartMetricKey === 'PERCENT' ? 'active' : ''}
                onClick={() => setChartMetricKey('PERCENT')}
              >
                TL% bình quân
              </button>
              {labels.slice(0, 3).map((m, idx) => (
                <button
                  key={m.definitionId}
                  type="button"
                  className={chartMetricKey === `METRIC:${idx}` ? 'active' : ''}
                  onClick={() => setChartMetricKey(`METRIC:${idx}`)}
                >
                  {m.name}
                </button>
              ))}
              <button
                type="button"
                className={chartMetricKey === 'FUND' ? 'active' : ''}
                onClick={() => setChartMetricKey('FUND')}
              >
                Quỹ thưởng
              </button>
            </div>
          )}

          <span className="ops-legend">
            <i className="tone-good" /> ≥100%
            <i className="tone-watch" /> 85–99%
            <i className="tone-risk" /> &lt;85%
          </span>
        </header>

        {visualTab === 'COLUMNS' ? (
          <UnitComparisonChart
            data={chartConfig.data}
            mode={chartConfig.mode}
            unitLabel={chartConfig.unitLabel}
          />
        ) : (
          <ol className="ops-ranking-list">
            {ranking.map((row) => {
              const rank = rankOf.get(row.unit.id) ?? 0;
              const status = statusOf(row.progress);
              return (
                <li key={row.unit.id} className={`tone-${status}`}>
                  <span
                    className={`ops-rank${rank <= 3 ? ' top' : ''}`}
                    aria-label={`Hạng ${rank}`}
                  >
                    {rank <= 3 ? <Medal aria-hidden="true" /> : rank}
                  </span>
                  <div className="ops-rank-body">
                    <div className="ops-rank-line">
                      <b>{row.unit.name}</b>
                      <strong>{percent(row.progress)}</strong>
                    </div>
                    <div
                      className="ops-bar"
                      role="img"
                      aria-label={`${row.unit.name}: hoàn thành ${percent(row.progress)}, ${statusLabel[status]}`}
                    >
                      <i style={{ width: barWidth(row.progress) } as CSSProperties} />
                      <em aria-hidden="true" style={{ left: `${(100 / 120) * 100}%` }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Detailed Data Table (Responsive Mobile Cards on <=720px) */}
      {!compact && (
        <section className="ops-table-card" aria-label={`Bảng chi tiết theo ${title}`}>
          <header>
            <div>
              <h4>Bảng đối chiếu chi tiết MTD & MP</h4>
              <small>Chạm hoặc di chuột vào số liệu để xem giá trị chính xác từng đồng/đơn vị</small>
            </div>
            <div className="ops-sort" role="group" aria-label="Sắp xếp bảng">
              <button
                type="button"
                className={sortKey === 'progress' ? 'active' : ''}
                onClick={() => setSortKey('progress')}
              >
                Theo TL%
              </button>
              <button
                type="button"
                className={sortKey === 'name' ? 'active' : ''}
                onClick={() => setSortKey('name')}
              >
                Theo tên A–Z
              </button>
            </div>
          </header>

          <div className="ops-table-scroll">
            <table className="ops-table">
              <caption className="sr-only">
                Kết quả MTD, mục tiêu MP và tỷ lệ hoàn thành theo {title}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="rank">
                    Hạng
                  </th>
                  <th scope="col" className="name">
                    {title}
                  </th>
                  {labels.map((metric) => (
                    <th scope="col" key={metric.definitionId} className="num">
                      {metric.name}
                    </th>
                  ))}
                  <th scope="col" className="num">
                    TL% bình quân
                  </th>
                  <th scope="col" className="num">
                    Quỹ thực tế / Phân bổ
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const status = statusOf(row.progress);
                  return (
                    <tr key={row.unit.id}>
                      <td className="rank" data-label="Xếp hạng">
                        <span className="ops-rank-num">#{rankOf.get(row.unit.id)}</span>
                      </td>
                      <th scope="row" className="name" data-label={title}>
                        <span className={`ops-dot tone-${status}`} aria-hidden="true" />
                        <span>{row.unit.name}</span>
                      </th>
                      {labels.map((label, index) => {
                        const metric = row.unit.metrics[index];
                        if (!metric) {
                          return (
                            <td key={label.definitionId} className="num" data-label={label.name}>
                              —
                            </td>
                          );
                        }
                        const actual = metricValue(
                          metric.mtd,
                          metric.unitOfMeasure,
                          metric.conversionFactor,
                        );
                        const target = metricValue(
                          metric.monthlyTarget,
                          metric.unitOfMeasure,
                          metric.conversionFactor,
                        );
                        const metricStatus = statusOf(metric.completionPercent);
                        return (
                          <td key={label.definitionId} className="num" data-label={label.name}>
                            <div className="ops-cell">
                              <strong className="ops-cell-val">
                                <ExactValue exact={`MTD: ${actual.exact} · MP: ${target.exact}`}>
                                  {actual.compact}
                                </ExactValue>
                              </strong>
                              <div className={`ops-mini tone-${metricStatus}`} aria-hidden="true">
                                <i style={{ width: barWidth(metric.completionPercent) }} />
                              </div>
                              <small>
                                {percent(metric.completionPercent)} · MP {target.compact}
                              </small>
                            </div>
                          </td>
                        );
                      })}
                      <td className="num" data-label="TL% bình quân">
                        <span className={`ops-pill tone-${status}`}>
                          {status === 'risk' ? (
                            <TrendingDown aria-hidden="true" />
                          ) : (
                            <TrendingUp aria-hidden="true" />
                          )}
                          {percent(row.progress)}
                        </span>
                      </td>
                      <td className="num" data-label="Quỹ thưởng">
                        <div className="ops-cell">
                          <strong className="ops-cell-val">
                            {compactMoney(row.unit.actualFund)}
                          </strong>
                          <small>Phân bổ: {compactMoney(row.unit.allocatedFund)}</small>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {rows.length > COLLAPSED_LIMIT && (
        <button
          type="button"
          className="ops-expand"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          {expanded ? 'Thu gọn danh sách' : `Xem toàn bộ ${rows.length} ${title.toLowerCase()}`}
        </button>
      )}
    </div>
  );
}
