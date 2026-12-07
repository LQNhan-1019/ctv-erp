'use client';

import { ChevronDown, ChevronUp, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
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
type DayRangeWindow = '10D' | '15D' | 'ALL';

type Props = {
  mode: LeaderKpiChartMode;
  month: string;
  indicators: LeaderKpiIndicator[];
  selectedMetric: LeaderKpiIndicator | null;
  dailyComparison: LeaderKpiDailyComparison[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onSelectMetric?: (code: string) => void;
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

const SERIES_COLORS = ['#0071e3', '#5e5ce6', '#34c759', '#00c7be', '#ff9f0a', '#ff375f'];
const MIN_CHART_ZOOM = 1;
const MAX_CHART_ZOOM = 3;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function shortNumber(value: number) {
  return new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatPercent(value: number | null | undefined) {
  if (value == null) return '—';
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`;
}

function dayTypeLabel(dayType: LeaderKpiDailyComparison['dayType'] | undefined) {
  if (dayType === 'WORKDAY') return 'Ngày làm việc';
  if (dayType === 'HOLIDAY') return 'Ngày lễ';
  return 'Cuối tuần';
}

function TradingTooltip({
  active,
  label,
  payload,
  mode,
  indicators,
  metric,
}: TradingTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const visibleIndicators = indicators.slice(0, 6);
  const hiddenCount = Math.max(0, indicators.length - visibleIndicators.length);

  return (
    <div className="leader-kpi-trading-tooltip">
      <header>
        <b>Ngày {label}</b>
        <span>{dayTypeLabel(row.dayType)}</span>
      </header>
      {mode === 'DAILY' ? (
        <>
          {visibleIndicators.map((indicator, index) => {
            const performance = row[indicator.code];
            const raw = row.rawValues?.[indicator.code];
            return (
              <div key={indicator.code}>
                <i style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }} />
                <span>{indicator.name}</span>
                <strong>
                  {raw == null ? 'Chưa nhập' : `${exactNumber(raw)} ${indicator.unit ?? ''}`}
                </strong>
                <small>
                  {typeof performance === 'number' ? `${formatPercent(performance)} KH ngày` : '—'}
                </small>
              </div>
            );
          })}
          {hiddenCount > 0 && (
            <p className="leader-kpi-tooltip-more">+{hiddenCount} chỉ số khác (nhấp cột để xem)</p>
          )}
          <footer>
            <span>Trung bình KPI</span>
            <b>{formatPercent(row.averagePerformancePercent)}</b>
          </footer>
        </>
      ) : (
        <>
          <div>
            <i style={{ background: '#0071e3' }} />
            <span>Lũy kế thực tế</span>
            <strong>
              {row.actual == null ? '—' : `${exactNumber(row.actual)} ${metric?.unit ?? ''}`}
            </strong>
          </div>
          <div>
            <i style={{ background: '#ff9f0a' }} />
            <span>Tiến độ kế hoạch</span>
            <strong>{row.plan == null ? '—' : exactNumber(row.plan)}</strong>
          </div>
          {row.forecast != null && (
            <div>
              <i style={{ background: '#5e5ce6' }} />
              <span>Dự phóng cuối tháng</span>
              <strong>{exactNumber(row.forecast)}</strong>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function LeaderKpiTrendChart({
  mode,
  month,
  indicators,
  selectedMetric,
  dailyComparison,
  selectedDay,
  onSelectDay,
  onSelectMetric,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);

  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
  );
  const [rangeOverride, setRangeOverride] = useState<DayRangeWindow | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [showAllInspectorRows, setShowAllInspectorRows] = useState(false);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const sync = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
    };
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Two-finger pinch-to-zoom on chart scroll container (leaves 1-finger scroll/pan native)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;

    const distOf = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        event.preventDefault();
        pinchStartDist = distOf(event.touches[0], event.touches[1]);
        pinchStartZoom = zoomRef.current;
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2 && pinchStartDist > 0) {
        event.preventDefault();
        const currentDist = distOf(event.touches[0], event.touches[1]);
        const nextZoom = clamp(
          Math.round(pinchStartZoom * (currentDist / pinchStartDist) * 20) / 20,
          MIN_CHART_ZOOM,
          MAX_CHART_ZOOM,
        );
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const effectiveRange: DayRangeWindow =
    rangeOverride ?? (isMobile && mode === 'DAILY' ? '10D' : 'ALL');

  const fullData = useMemo<ChartRow[]>(() => {
    if (mode === 'CUMULATIVE') {
      if (!selectedMetric) return [];
      return dailyComparison.map((point) => ({
        day: point.day,
        date: point.date,
        dayType: point.dayType,
        status: point.status,
        actual: selectedMetric.cumulativeValues[String(point.day)],
        plan: selectedMetric.planCumulativeValues[String(point.day)],
        forecast: selectedMetric.forecastValues[String(point.day)],
      }));
    }
    return dailyComparison.map((point) => {
      const row: ChartRow = {
        day: point.day,
        date: point.date,
        dayType: point.dayType,
        status: point.status,
        averagePerformancePercent: point.averagePerformancePercent ?? undefined,
        rawValues: point.values,
      };
      indicators.forEach((indicator) => {
        row[indicator.code] = point.performancePercent[indicator.code];
      });
      return row;
    });
  }, [dailyComparison, indicators, mode, selectedMetric]);

  const visibleData = useMemo<ChartRow[]>(() => {
    if (effectiveRange === 'ALL' || fullData.length === 0) return fullData;
    const windowSize = effectiveRange === '10D' ? 10 : 15;
    const total = fullData.length;
    if (total <= windowSize) return fullData;
    const half = Math.floor(windowSize / 2);
    let startIdx = Math.max(0, selectedDay - 1 - half);
    if (startIdx + windowSize > total) {
      startIdx = Math.max(0, total - windowSize);
    }
    return fullData.slice(startIdx, startIdx + windowSize);
  }, [effectiveRange, fullData, selectedDay]);

  const selectedPoint = useMemo(
    () => fullData.find((item) => item.day === selectedDay) ?? null,
    [fullData, selectedDay],
  );

  const monthName = Number(month.slice(5, 7));
  const zoomPercent = Math.round(zoom * 100);

  const updateZoom = (next: number) => {
    const clamped = clamp(Math.round(next * 100) / 100, MIN_CHART_ZOOM, MAX_CHART_ZOOM);
    zoomRef.current = clamped;
    setZoom(clamped);
  };

  const mobileInspectorIndicators = showAllInspectorRows ? indicators : indicators.slice(0, 4);

  return (
    <div className="leader-kpi-chart-shell">
      {/* Interactive Range Window & Zoom Controls */}
      <div className="leader-kpi-chart-controls">
        <div className="leader-kpi-range-pills" role="group" aria-label="Khung ngày hiển thị">
          {(
            [
              { id: '10D', label: '10 ngày' },
              { id: '15D', label: '15 ngày' },
              { id: 'ALL', label: 'Cả tháng' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={effectiveRange === item.id ? 'active' : ''}
              onClick={() => setRangeOverride(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="leader-kpi-zoom-bar" role="group" aria-label="Phóng to thu nhỏ biểu đồ">
          <button
            type="button"
            onClick={() => updateZoom(zoom - 0.5)}
            disabled={zoom <= MIN_CHART_ZOOM + 0.01}
            aria-label="Thu nhỏ biểu đồ"
            title="Thu nhỏ"
          >
            <ZoomOut />
          </button>
          <button
            type="button"
            className="zoom-readout"
            onClick={() => {
              updateZoom(1);
              if (scrollContainerRef.current) scrollContainerRef.current.scrollLeft = 0;
            }}
            title="Đặt lại tỷ lệ 100%"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => updateZoom(zoom + 0.5)}
            disabled={zoom >= MAX_CHART_ZOOM - 0.01}
            aria-label="Phóng to biểu đồ"
            title="Phóng to (hoặc chụm 2 ngón trên biểu đồ)"
          >
            <ZoomIn />
          </button>
          {(zoom > 1.01 || rangeOverride !== null) && (
            <button
              type="button"
              onClick={() => {
                setRangeOverride(null);
                updateZoom(1);
                if (scrollContainerRef.current) scrollContainerRef.current.scrollLeft = 0;
              }}
              aria-label="Đặt lại mặc định"
              title="Đặt lại khung nhìn"
            >
              <RotateCcw />
            </button>
          )}
        </div>
      </div>

      {/* Compact Scrollable Series Legend */}
      <div className="apple-chart-legend leader-legend" aria-hidden="true">
        {mode === 'CUMULATIVE' ? (
          <>
            <span>
              <i className="swatch blue" /> Lũy kế thực tế (MTD)
            </span>
            <span>
              <i className="line amber" /> Kế hoạch chuẩn
            </span>
            <span>
              <i className="line target" /> Dự phóng tháng
            </span>
            <span>
              <i className="line green" /> Đích MP
            </span>
          </>
        ) : (
          <>
            {indicators.map((ind, idx) => (
              <button
                key={ind.code}
                type="button"
                className={`leader-legend-chip${selectedMetric?.code === ind.code ? ' is-selected' : ''}`}
                onClick={() => onSelectMetric?.(ind.code)}
              >
                <i
                  className="swatch"
                  style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                />
                <span>{ind.name}</span>
              </button>
            ))}
            <span>
              <i className="line amber" /> TB % KPI ngày
            </span>
          </>
        )}
      </div>

      {/* Zoomable & Pannable Chart Canvas */}
      <div
        ref={scrollContainerRef}
        className="leader-kpi-trading-chart"
        data-mode={mode}
        role="group"
        tabIndex={0}
        aria-label={
          mode === 'DAILY'
            ? `Biểu đồ cột so sánh KPI theo từng ngày trong tháng ${monthName}; chạm vào cột để chọn ngày`
            : `Biểu đồ miền lũy kế, kế hoạch và dự phóng trong tháng ${monthName}; chạm vào điểm để chọn ngày`
        }
      >
        <div
          className="leader-kpi-trading-chart-inner"
          style={{
            width: `${zoomPercent}%`,
            minWidth: `${zoomPercent}%`,
          }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={visibleData}
              margin={{
                top: 18,
                right: isMobile ? 10 : 18,
                left: isMobile ? -6 : 2,
                bottom: 6,
              }}
              barCategoryGap={mode === 'DAILY' ? (isMobile ? '14%' : '18%') : '12%'}
              barGap={isMobile ? 2 : 4}
              onClick={(state) => {
                const day = Number(state?.activeLabel);
                if (Number.isFinite(day) && day > 0) onSelectDay(day);
              }}
            >
              <defs>
                <linearGradient id="leaderActualArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2997ff" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#0071e3" stopOpacity={0.02} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="var(--dashboard-chart-grid)"
                strokeDasharray="4 6"
                vertical={false}
              />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                minTickGap={isMobile ? 8 : 14}
                tick={{
                  fill: 'var(--color-ink-soft)',
                  fontSize: isMobile ? 11.5 : 13,
                  fontWeight: 600,
                }}
                tickFormatter={(day: number) => `${day}/${monthName}`}
              />
              <YAxis
                orientation="left"
                tickLine={false}
                axisLine={false}
                width={isMobile ? 46 : 58}
                tick={{ fill: 'var(--color-ink-soft)', fontSize: isMobile ? 11.5 : 13 }}
                tickFormatter={(value: number) =>
                  mode === 'DAILY' ? `${Math.round(value)}%` : shortNumber(value)
                }
              />

              {/* On desktop show hover tooltip; on mobile use compact docked inspector below */}
              {!isMobile && (
                <Tooltip
                  cursor={{ stroke: '#0071e3', strokeWidth: 1.5, strokeDasharray: '4 3' }}
                  content={
                    <TradingTooltip mode={mode} indicators={indicators} metric={selectedMetric} />
                  }
                />
              )}

              <ReferenceLine
                x={selectedDay}
                stroke="#0071e3"
                strokeWidth={2}
                strokeDasharray="4 3"
              />

              {mode === 'DAILY' ? (
                <>
                  <ReferenceLine
                    y={100}
                    stroke="#ff9f0a"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    label={{
                      value: '100% KH',
                      position: 'insideTopRight',
                      fill: '#d97706',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  />
                  {indicators.map((indicator, index) => (
                    <Bar
                      key={indicator.code}
                      dataKey={indicator.code}
                      name={indicator.name}
                      fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                      radius={[6, 6, 2, 2]}
                      maxBarSize={isMobile ? 24 : 34}
                      isAnimationActive={false}
                      onClick={(barData) => {
                        const clickedDay = Number(barData?.payload?.day);
                        if (Number.isFinite(clickedDay) && clickedDay > 0) {
                          onSelectDay(clickedDay);
                        }
                      }}
                    >
                      {visibleData.map((point) => (
                        <Cell
                          key={`${indicator.code}-${point.day}`}
                          fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                          fillOpacity={
                            point.day === selectedDay
                              ? 1
                              : point.dayType === 'WORKDAY'
                                ? 0.78
                                : 0.35
                          }
                        />
                      ))}
                    </Bar>
                  ))}
                  <Line
                    type="monotone"
                    dataKey="averagePerformancePercent"
                    name="Trung bình KPI"
                    stroke="#ff9f0a"
                    strokeWidth={2.6}
                    dot={{
                      r: isMobile ? 3 : 3.5,
                      fill: '#ff9f0a',
                      stroke: 'var(--color-surface)',
                      strokeWidth: 1.5,
                    }}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              ) : (
                <>
                  <Area
                    type="monotone"
                    dataKey="actual"
                    name="Lũy kế thực tế"
                    stroke="#0071e3"
                    strokeWidth={3}
                    fill="url(#leaderActualArea)"
                    activeDot={{ r: 6, fill: '#0071e3', stroke: '#fff', strokeWidth: 2 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="plan"
                    name="Tiến độ kế hoạch"
                    stroke="#ff9f0a"
                    strokeWidth={2.2}
                    strokeDasharray="6 4"
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="Dự phóng cuối tháng"
                    stroke="#5e5ce6"
                    strokeWidth={2.4}
                    strokeDasharray="8 4"
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  {selectedMetric?.monthResult != null && (
                    <ReferenceLine
                      y={selectedMetric.monthResult}
                      stroke="#248a3d"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      label={{
                        value: 'Đích MP',
                        position: 'insideTopRight',
                        fill: '#248a3d',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    />
                  )}
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Docked Compact Day Inspector on Mobile (replaces giant floating tooltip) */}
      {isMobile && selectedPoint && (
        <div className="leader-kpi-mobile-inspector" aria-label={`Chi tiết ngày ${selectedDay}`}>
          <div className="leader-kpi-mobile-inspector-head">
            <span>
              <b>
                Ngày {selectedDay}/{monthName}
              </b>{' '}
              · {dayTypeLabel(selectedPoint.dayType)}
            </span>
            {mode === 'DAILY' && selectedPoint.averagePerformancePercent != null && (
              <em className="avg-pill">TB {formatPercent(selectedPoint.averagePerformancePercent)}</em>
            )}
          </div>

          {mode === 'DAILY' ? (
            <>
              <div className="leader-kpi-mobile-inspector-list">
                {mobileInspectorIndicators.map((ind, idx) => {
                  const raw = selectedPoint.rawValues?.[ind.code];
                  const pct =
                    typeof selectedPoint[ind.code] === 'number'
                      ? (selectedPoint[ind.code] as number)
                      : null;
                  const barPct = pct == null ? 0 : clamp(pct, 0, 100);
                  return (
                    <button
                      key={ind.code}
                      type="button"
                      className={`leader-kpi-mobile-inspector-row${selectedMetric?.code === ind.code ? ' active' : ''}`}
                      onClick={() => onSelectMetric?.(ind.code)}
                    >
                      <div className="row-top">
                        <span className="row-name">
                          <i style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }} />
                          <b>{ind.name}</b>
                        </span>
                        <span
                          className={`row-pct ${
                            pct == null ? 'muted' : pct >= 95 ? 'good' : pct >= 70 ? 'warn' : 'bad'
                          }`}
                        >
                          {pct == null ? '—' : formatPercent(pct)}
                        </span>
                      </div>
                      <div className="row-sub">
                        <span>
                          {raw == null ? 'Chưa nhập số liệu' : `${exactNumber(raw)} ${ind.unit ?? ''}`}
                        </span>
                        <span className="mini-bar" aria-hidden="true">
                          <i
                            style={{
                              width: `${barPct}%`,
                              background: SERIES_COLORS[idx % SERIES_COLORS.length],
                            }}
                          />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              {indicators.length > 4 && (
                <button
                  type="button"
                  className="leader-kpi-inspector-more"
                  onClick={() => setShowAllInspectorRows((prev) => !prev)}
                >
                  {showAllInspectorRows ? (
                    <>
                      <ChevronUp /> Thu gọn chỉ số
                    </>
                  ) : (
                    <>
                      <ChevronDown /> Xem thêm {indicators.length - 4} chỉ số khác
                    </>
                  )}
                </button>
              )}
            </>
          ) : (
            <div className="leader-kpi-mobile-cumulative-strip">
              <div>
                <span>Lũy kế thực tế</span>
                <b>
                  {selectedPoint.actual == null
                    ? '—'
                    : `${shortNumber(selectedPoint.actual)} ${selectedMetric?.unit ?? ''}`}
                </b>
              </div>
              <div>
                <span>KH đến ngày</span>
                <b>{selectedPoint.plan == null ? '—' : shortNumber(selectedPoint.plan)}</b>
              </div>
              <div>
                <span>Dự phóng tháng</span>
                <b>{selectedPoint.forecast == null ? '—' : shortNumber(selectedPoint.forecast)}</b>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
