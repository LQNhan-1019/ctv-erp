'use client';

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { compactMoney, isMoneyUnit } from './kpi-value-format';

export type UnitChartDatum = {
  id: string;
  shortName: string;
  fullName: string;
  actual: number;
  target: number | null;
  completionPercent: number;
};

type Props = {
  data: UnitChartDatum[];
  mode: 'PERCENT' | 'FUND' | 'METRIC';
  unitLabel: string;
};

type TooltipItem = {
  payload?: UnitChartDatum;
};

function shortenLabel(name: string) {
  const clean = name
    .replace(/^Cửa hàng xăng dầu\s+/i, 'CHXD ')
    .replace(/^CHXD\s+số\s+/i, 'CHXD ')
    .replace(/^Phòng\s+/i, 'P. ')
    .replace(/^Khu vực\s+/i, 'KV ')
    .trim();
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

function formatAxis(value: number, mode: Props['mode'], unitLabel: string) {
  if (mode === 'PERCENT') return `${Math.round(value)}%`;
  if (mode === 'FUND' || isMoneyUnit(unitLabel)) {
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}tỷ`;
    if (abs >= 1e6) return `${(value / 1e6).toFixed(0)}tr`;
  }
  return new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDetail(value: number | null, mode: Props['mode'], unitLabel: string) {
  if (value == null) return '—';
  if (mode === 'PERCENT') {
    return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`;
  }
  if (mode === 'FUND' || isMoneyUnit(unitLabel)) return compactMoney(value);
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)} ${unitLabel}`;
}

function UnitTooltip({
  active,
  payload,
  mode,
  unitLabel,
}: {
  active?: boolean;
  payload?: TooltipItem[];
  mode: Props['mode'];
  unitLabel: string;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const pct = item.completionPercent;
  const tone = pct >= 100 ? 'good' : pct >= 85 ? 'watch' : 'risk';

  return (
    <div className="apple-chart-tooltip">
      <header>
        <strong>{item.fullName}</strong>
        <span className={`pill ${tone}`}>
          {new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(pct)}%
        </span>
      </header>
      <dl>
        <div>
          <dt>
            <i className="dot actual" />{' '}
            {mode === 'PERCENT'
              ? 'TL% hoàn thành'
              : mode === 'FUND'
                ? 'Quỹ thực tế'
                : 'Thực tế (MTD)'}
          </dt>
          <dd>{formatDetail(item.actual, mode, unitLabel)}</dd>
        </div>
        {item.target != null && mode !== 'PERCENT' && (
          <div>
            <dt>
              <i className="dot target" />{' '}
              {mode === 'FUND' ? 'Quỹ phân bổ' : 'Mục tiêu (MP)'}
            </dt>
            <dd>{formatDetail(item.target, mode, unitLabel)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export default function UnitComparisonChart({ data, mode, unitLabel }: Props) {
  const prepared = data.map((d) => ({
    ...d,
    shortName: shortenLabel(d.fullName),
  }));

  const minWidth = Math.max(300, prepared.length * 76);

  return (
    <div className="ops-column-chart-scroll">
      <div style={{ minWidth, height: 350 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={prepared}
            margin={{ top: 22, right: 16, bottom: 12, left: 4 }}
            barCategoryGap="22%"
          >
            <defs>
              <linearGradient id="unitColGood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34c759" stopOpacity={0.96} />
                <stop offset="100%" stopColor="#248a3d" stopOpacity={0.76} />
              </linearGradient>
              <linearGradient id="unitColWatch" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2997ff" stopOpacity={0.96} />
                <stop offset="100%" stopColor="#0071e3" stopOpacity={0.76} />
              </linearGradient>
              <linearGradient id="unitColRisk" x1="0" y1="0" x2="0" y2="1">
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
              dataKey="shortName"
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={{ fill: 'var(--color-ink-soft)', fontSize: 12.5, fontWeight: 600 }}
            />
            <YAxis
              width={64}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--color-ink-soft)', fontSize: 12.5 }}
              tickFormatter={(val: number) => formatAxis(val, mode, unitLabel)}
            />
            <Tooltip
              cursor={{ fill: 'var(--dashboard-chart-hover)', radius: 10 }}
              content={<UnitTooltip mode={mode} unitLabel={unitLabel} />}
            />

            {mode === 'PERCENT' && (
              <ReferenceLine
                y={100}
                stroke="#5e5ce6"
                strokeWidth={2}
                strokeDasharray="6 4"
                label={{
                  value: 'Mốc 100%',
                  position: 'insideTopRight',
                  fill: '#5e5ce6',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              />
            )}

            <Bar dataKey="actual" maxBarSize={58} radius={[11, 11, 4, 4]} isAnimationActive={false}>
              {prepared.map((entry) => {
                const fill =
                  entry.completionPercent >= 100
                    ? 'url(#unitColGood)'
                    : entry.completionPercent >= 85
                      ? 'url(#unitColWatch)'
                      : 'url(#unitColRisk)';
                return <Cell key={entry.id} fill={fill} />;
              })}
            </Bar>

            {mode !== 'PERCENT' && (
              <Line
                type="monotone"
                dataKey="target"
                name="Mục tiêu"
                stroke="#5e5ce6"
                strokeWidth={2.8}
                dot={{
                  r: 4.5,
                  fill: '#5e5ce6',
                  strokeWidth: 2,
                  stroke: 'var(--color-surface)',
                }}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
