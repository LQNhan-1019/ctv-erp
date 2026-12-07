'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type TrendPoint = {
  label: string;
  revenue: number;
  grossProfit: number;
  netProfit: number;
  target: number | null;
};

const trendLabels: Record<string, string> = {
  revenue: 'Doanh thu',
  grossProfit: 'Lãi gộp',
  netProfit: 'LN sau thuế',
  target: '% hoàn thành',
};

const barPalette = [
  '#0071e3',
  '#34c759',
  '#5e5ce6',
  '#ff9f0a',
  '#00c7be',
  '#ff375f',
];

export function TrendChartView({ data }: { data: TrendPoint[] }) {
  const first = data[0];
  const last = data.at(-1);
  const summary =
    first && last
      ? `Xu hướng từ ${first.label} đến ${last.label}. Doanh thu kỳ gần nhất ${compactNumber(last.revenue)}, lãi gộp ${compactNumber(last.grossProfit)}, lợi nhuận sau thuế ${compactNumber(last.netProfit)}${last.target == null ? '' : `, hoàn thành ${last.target}% mục tiêu`}.`
      : 'Chưa có dữ liệu xu hướng.';

  return (
    <figure className="executive-chart" tabIndex={0} aria-label={summary}>
      <figcaption className="sr-only">{summary}</figcaption>
      <ResponsiveContainer width="100%" height={360}>
        <ComposedChart data={data} margin={{ top: 22, right: 12, bottom: 8, left: 4 }}>
          <defs>
            <linearGradient id="trendRevenueGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2997ff" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#0071e3" stopOpacity={0.68} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="var(--dashboard-chart-grid)"
            strokeDasharray="4 6"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            minTickGap={14}
            tick={{ fill: 'var(--dashboard-chart-label)', fontSize: 13, fontWeight: 600 }}
          />
          <YAxis
            yAxisId="money"
            tickLine={false}
            axisLine={false}
            width={64}
            tick={{ fill: 'var(--dashboard-chart-label)', fontSize: 13 }}
            tickFormatter={compactNumber}
          />
          <YAxis
            yAxisId="percent"
            orientation="right"
            domain={[0, 120]}
            tickLine={false}
            axisLine={false}
            width={48}
            tick={{ fill: 'var(--dashboard-chart-muted)', fontSize: 13 }}
            tickFormatter={(value) => `${value}%`}
          />
          <Tooltip
            cursor={{ fill: 'var(--dashboard-chart-hover)', radius: 8 }}
            contentStyle={{
              borderRadius: 16,
              border: '1px solid var(--color-border-soft)',
              background: 'var(--color-surface)',
              boxShadow: 'var(--shadow-md)',
              fontSize: 14,
            }}
            formatter={(value, name) => [
              new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(Number(value)),
              trendLabels[String(name)] ?? String(name),
            ]}
          />
          <Legend
            wrapperStyle={{ paddingTop: 12, fontSize: 13.5, fontWeight: 600 }}
            formatter={(value) => trendLabels[value] ?? value}
          />
          <Bar
            yAxisId="money"
            dataKey="revenue"
            fill="url(#trendRevenueGrad)"
            radius={[10, 10, 3, 3]}
            maxBarSize={46}
          />
          <Line
            yAxisId="money"
            type="monotone"
            dataKey="grossProfit"
            stroke="var(--dashboard-chart-gross)"
            strokeWidth={3}
            dot={{
              r: 4,
              fill: 'var(--dashboard-chart-gross)',
              strokeWidth: 2,
              stroke: 'var(--dashboard-surface)',
            }}
          />
          <Line
            yAxisId="money"
            type="monotone"
            dataKey="netProfit"
            stroke="var(--dashboard-chart-net)"
            strokeWidth={3}
            dot={{
              r: 4,
              fill: 'var(--dashboard-chart-net)',
              strokeWidth: 2,
              stroke: 'var(--dashboard-surface)',
            }}
          />
          <Line
            yAxisId="percent"
            type="monotone"
            dataKey="target"
            stroke="var(--dashboard-chart-target)"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={{ r: 4, fill: 'var(--dashboard-chart-target)' }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  );
}

export function ComparisonBarsView({
  data,
  unit,
}: {
  data: { name: string; value: number }[];
  unit: string;
}) {
  const summary = data.length
    ? `So sánh ${data.map((item) => `${item.name}: ${compactNumber(item.value)} ${unit}`).join('; ')}.`
    : 'Chưa có dữ liệu so sánh.';

  return (
    <figure className="executive-chart compact" tabIndex={0} aria-label={summary}>
      <figcaption className="sr-only">{summary}</figcaption>
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={data} margin={{ top: 20, right: 10, left: 0, bottom: 8 }}>
          <CartesianGrid
            stroke="var(--dashboard-chart-grid)"
            strokeDasharray="4 6"
            vertical={false}
          />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            minTickGap={12}
            tick={{ fill: 'var(--dashboard-chart-label)', fontSize: 13, fontWeight: 600 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={58}
            tick={{ fill: 'var(--dashboard-chart-muted)', fontSize: 13 }}
            tickFormatter={compactNumber}
          />
          <Tooltip
            cursor={{ fill: 'var(--dashboard-chart-hover)', radius: 8 }}
            contentStyle={{
              borderRadius: 16,
              border: '1px solid var(--color-border-soft)',
              background: 'var(--color-surface)',
              boxShadow: 'var(--shadow-md)',
              fontSize: 14,
            }}
            formatter={(value) => [
              `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(Number(value))} ${unit}`,
              'Thực hiện',
            ]}
          />
          <Bar dataKey="value" radius={[10, 10, 3, 3]} maxBarSize={54}>
            {data.map((item, index) => (
              <Cell key={item.name} fill={barPalette[index % barPalette.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

function compactNumber(value: number) {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}tỷ`;
  if (absolute >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}tr`;
  if (absolute >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value);
}
