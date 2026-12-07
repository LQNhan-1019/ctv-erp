'use client';

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonthlyKpiPoint } from './kpi-monthly-trend';
import { compactMoney, isMoneyUnit } from './kpi-value-format';

type TooltipPayloadItem = {
  payload?: MonthlyKpiPoint;
};

function formatCompactAxis(value: number, unit: string) {
  if (isMoneyUnit(unit)) {
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${(value / 1e9).toFixed(1)} tỷ`;
    if (abs >= 1e6) return `${(value / 1e6).toFixed(0)} tr`;
  }
  return new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatFull(value: number | null, unit: string) {
  if (value == null) return 'Chưa có dữ liệu';
  if (isMoneyUnit(unit)) return compactMoney(value);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)} ${unit}`;
}

function MonthlyTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  unit: string;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const pct =
    point.actual != null && point.target != null && point.target !== 0
      ? (point.actual / point.target) * 100
      : null;
  const diff =
    point.actual != null && point.target != null ? point.actual - point.target : null;

  return (
    <div className="apple-chart-tooltip">
      <header>
        <strong>
          Tháng {point.month.slice(5)}/{point.month.slice(0, 4)}
        </strong>
        {pct != null && (
          <span className={`pill ${pct >= 100 ? 'good' : pct >= 85 ? 'watch' : 'risk'}`}>
            {new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(pct)}%
          </span>
        )}
      </header>
      <dl>
        <div>
          <dt>
            <i className="dot actual" /> Thực tế (MTD)
          </dt>
          <dd>{formatFull(point.actual, unit)}</dd>
        </div>
        <div>
          <dt>
            <i className="dot target" /> Mục tiêu (MP)
          </dt>
          <dd>{formatFull(point.target, unit)}</dd>
        </div>
        {diff != null && (
          <div className="divider">
            <dt>Chênh lệch</dt>
            <dd className={diff >= 0 ? 'pos' : 'neg'}>
              {diff > 0 ? '+' : ''}
              {formatFull(diff, unit)}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export default function KpiMonthlyTrendChart({
  points,
  unit,
}: {
  points: MonthlyKpiPoint[];
  unit: string;
}) {
  return (
    <div
      className="kpi-monthly-chart-shell"
      role="img"
      aria-label={`Biểu đồ cột thực tế và đường mục tiêu của ${points.length} tháng có dữ liệu, đơn vị ${unit}.`}
    >
      <div className="apple-chart-legend" aria-hidden="true">
        <span>
          <i className="swatch good" /> Cột xanh lá: Đạt ≥ 100% MP
        </span>
        <span>
          <i className="swatch blue" /> Cột xanh dương: 85–99% MP
        </span>
        <span>
          <i className="swatch warn" /> Cột cam: Dưới 85% MP
        </span>
        <span>
          <i className="line target" /> Đường tím: Mục tiêu tháng (MP)
        </span>
      </div>

      <div className="kpi-monthly-chart">
        <div style={{ minWidth: Math.max(300, points.length * 78), height: 390 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={points}
              margin={{ top: 24, right: 18, bottom: 10, left: 6 }}
              barCategoryGap="22%"
            >
              <defs>
                <linearGradient id="monthlyBarGood" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34c759" stopOpacity={0.96} />
                  <stop offset="100%" stopColor="#248a3d" stopOpacity={0.76} />
                </linearGradient>
                <linearGradient id="monthlyBarBlue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2997ff" stopOpacity={0.96} />
                  <stop offset="100%" stopColor="#0071e3" stopOpacity={0.76} />
                </linearGradient>
                <linearGradient id="monthlyBarWarn" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ff9f0a" stopOpacity={0.96} />
                  <stop offset="100%" stopColor="#d97706" stopOpacity={0.76} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="var(--dashboard-chart-grid)"
                strokeDasharray="4 6"
                vertical={false}
              />
              <XAxis
                dataKey="month"
                axisLine={false}
                tickLine={false}
                minTickGap={10}
                tick={{ fill: 'var(--color-ink-soft)', fontSize: 13, fontWeight: 600 }}
                tickFormatter={(value: string) => `T${Number(value.slice(5))}/${value.slice(2, 4)}`}
              />
              <YAxis
                width={68}
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--color-ink-soft)', fontSize: 13 }}
                tickFormatter={(value: number) => formatCompactAxis(value, unit)}
              />
              <Tooltip
                cursor={{ fill: 'var(--dashboard-chart-hover)', radius: 10 }}
                content={<MonthlyTooltip unit={unit} />}
              />

              <Bar
                name="Thực tế (MTD)"
                dataKey="actual"
                maxBarSize={62}
                radius={[11, 11, 4, 4]}
                isAnimationActive={false}
              >
                {points.map((point) => {
                  let fillUrl = 'url(#monthlyBarBlue)';
                  if (point.actual != null && point.target != null && point.target > 0) {
                    const ratio = point.actual / point.target;
                    if (ratio >= 1) fillUrl = 'url(#monthlyBarGood)';
                    else if (ratio < 0.85) fillUrl = 'url(#monthlyBarWarn)';
                  }
                  return <Cell key={point.month} fill={fillUrl} />;
                })}
              </Bar>

              <Line
                name="Mục tiêu (MP)"
                type="monotone"
                dataKey="target"
                stroke="#5e5ce6"
                strokeWidth={3.2}
                dot={{
                  r: 5,
                  fill: '#5e5ce6',
                  strokeWidth: 2.5,
                  stroke: 'var(--color-surface)',
                }}
                activeDot={{ r: 7, fill: '#5e5ce6', stroke: '#fff', strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
