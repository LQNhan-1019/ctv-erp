'use client';

import { useMemo } from 'react';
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
import type { LeaderKpiDailyComparison, LeaderKpiIndicator } from '../types/performance';
import { exactNumber } from './kpi-value-format';

export type LeaderKpiChartMode = 'CUMULATIVE' | 'DAILY';

type Props = {
  mode: LeaderKpiChartMode;
  month: string;
  indicators: LeaderKpiIndicator[];
  selectedMetric: LeaderKpiIndicator | null;
  dailyComparison: LeaderKpiDailyComparison[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
};

type ChartRow = {
  day: number;
  date: string;
  dayType: LeaderKpiDailyComparison['dayType'];
  status: LeaderKpiDailyComparison['status'];
  actual?: number;
  plan?: number;
  forecast?: number;
  averagePerformancePercent?: number;
  rawValues?: Record<string, number>;
  [key: string]: number | string | Record<string, number> | undefined;
};

type TooltipEntry = {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: ChartRow;
};

type TradingTooltipProps = {
  active?: boolean;
  label?: string | number;
  payload?: TooltipEntry[];
  mode: LeaderKpiChartMode;
  indicators: LeaderKpiIndicator[];
  metric: LeaderKpiIndicator | null;
};

const SERIES_COLORS = [
  'var(--dashboard-chart-revenue)',
  'var(--dashboard-chart-gross)',
  'var(--dashboard-chart-net)',
];

function shortNumber(value: number) {
  return new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function signedPercent(value: number | null | undefined) {
  if (value == null) return '—';
  return `${value > 0 ? '+' : ''}${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`;
}

function TradingTooltip({ active, label, payload, mode, indicators, metric }: TradingTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return <div className="leader-kpi-trading-tooltip">
    <header><b>Ngày {label}</b><span>{row.dayType === 'WORKDAY' ? 'Ngày làm việc' : row.dayType === 'HOLIDAY' ? 'Ngày lễ' : 'Cuối tuần'}</span></header>
    {mode === 'DAILY' ? <>
      {indicators.map((indicator, index) => {
        const performance = row[indicator.code];
        const raw = row.rawValues?.[indicator.code];
        return <div key={indicator.code}><i style={{ background: SERIES_COLORS[index] }}/><span>{indicator.name}</span><strong>{raw == null ? 'Chưa nhập' : `${exactNumber(raw)} ${indicator.unit ?? ''}`}</strong><small>{typeof performance === 'number' ? `${signedPercent(performance)} kế hoạch ngày` : '—'}</small></div>;
      })}
      <footer><span>Trung bình bộ 3 KPI</span><b>{signedPercent(row.averagePerformancePercent)}</b></footer>
    </> : <>
      <div><i style={{ background: 'var(--dashboard-chart-revenue)' }}/><span>Lũy kế thực tế</span><strong>{row.actual == null ? '—' : `${exactNumber(row.actual)} ${metric?.unit ?? ''}`}</strong></div>
      <div><i style={{ background: 'var(--dashboard-chart-target)' }}/><span>Tiến độ kế hoạch</span><strong>{row.plan == null ? '—' : exactNumber(row.plan)}</strong></div>
      {row.forecast != null && <div><i style={{ background: 'var(--dashboard-chart-gross)' }}/><span>Dự phóng</span><strong>{exactNumber(row.forecast)}</strong></div>}
    </>}
  </div>;
}

export default function LeaderKpiTrendChart({ mode, month, indicators, selectedMetric, dailyComparison, selectedDay, onSelectDay }: Props) {
  const data = useMemo<ChartRow[]>(() => {
    if (mode === 'CUMULATIVE') {
      if (!selectedMetric) return [];
      return dailyComparison.map(point => ({
        day: point.day,
        date: point.date,
        dayType: point.dayType,
        status: point.status,
        actual: selectedMetric.cumulativeValues[String(point.day)],
        plan: selectedMetric.planCumulativeValues[String(point.day)],
        forecast: selectedMetric.forecastValues[String(point.day)],
      }));
    }
    return dailyComparison.map(point => {
      const row: ChartRow = {
        day: point.day,
        date: point.date,
        dayType: point.dayType,
        status: point.status,
        averagePerformancePercent: point.averagePerformancePercent ?? undefined,
        rawValues: point.values,
      };
      indicators.forEach(indicator => { row[indicator.code] = point.performancePercent[indicator.code]; });
      return row;
    });
  }, [dailyComparison, indicators, mode, selectedMetric]);

  const monthName = Number(month.slice(5, 7));
  return <div className="leader-kpi-trading-chart" role="img" tabIndex={0} aria-label={mode === 'DAILY' ? `Biểu đồ so sánh ba KPI theo từng ngày trong tháng ${monthName}` : `Biểu đồ lũy kế, kế hoạch và dự phóng trong tháng ${monthName}`}>
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 18, right: 18, left: 0, bottom: 4 }} onClick={(state) => { const day = Number(state?.activeLabel); if (Number.isFinite(day)) onSelectDay(day); }}>
        <CartesianGrid stroke="var(--dashboard-chart-grid)" strokeDasharray="2 4" vertical/>
        <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={10} tickFormatter={(day: number) => `${day}/${monthName}`}/>
        <YAxis orientation="right" tickLine={false} axisLine={false} width={64} tickFormatter={(value: number) => mode === 'DAILY' ? `${Math.round(value)}%` : shortNumber(value)}/>
        <Tooltip cursor={{ stroke: 'var(--dashboard-chart-target)', strokeDasharray: '3 3' }} content={<TradingTooltip mode={mode} indicators={indicators} metric={selectedMetric}/>}/>
        <ReferenceLine x={selectedDay} stroke="var(--dashboard-chart-target)" strokeWidth={1.5} strokeDasharray="4 3"/>
        {mode === 'DAILY' ? <>
          <ReferenceLine y={100} stroke="var(--dashboard-chart-target)" strokeDasharray="5 4" label={{ value: '100%', position: 'insideTopRight', fill: 'var(--color-ink-soft)', fontSize: 11 }}/>
          {indicators.map((indicator, index) => <Bar key={indicator.code} dataKey={indicator.code} name={indicator.name} fill={SERIES_COLORS[index]} radius={[3, 3, 0, 0]} maxBarSize={16} isAnimationActive={false}>
            {data.map(point => <Cell key={`${indicator.code}-${point.day}`} fill={SERIES_COLORS[index]} fillOpacity={point.day === selectedDay ? 1 : point.dayType === 'WORKDAY' ? .68 : .32}/>) }
          </Bar>)}
          <Line type="linear" dataKey="averagePerformancePercent" name="Trung bình bộ 3 KPI" stroke="var(--dashboard-chart-target)" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false}/>
        </> : <>
          <Line type="linear" dataKey="actual" name="Lũy kế thực tế" stroke="var(--dashboard-chart-revenue)" strokeWidth={2.7} dot={false} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false}/>
          <Line type="linear" dataKey="plan" name="Tiến độ kế hoạch" stroke="var(--dashboard-chart-target)" strokeWidth={1.8} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false}/>
          <Line type="linear" dataKey="forecast" name="Dự phóng cuối tháng" stroke="var(--dashboard-chart-gross)" strokeWidth={2.2} strokeDasharray="8 4" dot={false} connectNulls={false} isAnimationActive={false}/>
          {selectedMetric?.monthResult != null && <ReferenceLine y={selectedMetric.monthResult} stroke="var(--dashboard-chart-net)" strokeDasharray="2 4" label={{ value: 'MP', position: 'insideTopRight', fill: 'var(--color-ink-soft)', fontSize: 11 }}/>} 
        </>}
      </ComposedChart>
    </ResponsiveContainer>
  </div>;
}
