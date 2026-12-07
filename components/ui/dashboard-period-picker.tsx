'use client';

import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ErpSelect, { type ErpSelectOption } from './erp-select';

export type DashboardPeriodType = 'WEEK' | 'MONTH' | 'QUARTER';

const typeOptions: ErpSelectOption[] = [
  { value: 'WEEK', label: 'Theo tuần', description: 'Thứ Hai đến Chủ nhật' },
  { value: 'MONTH', label: 'Theo tháng', description: 'Tổng hợp từng tháng' },
  { value: 'QUARTER', label: 'Theo quý', description: '3 tháng liên tiếp' },
];

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function isoWeek(date: Date) {
  const current = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  current.setUTCDate(current.getUTCDate() + 4 - (current.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(current.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((current.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${current.getUTCFullYear()}-W${pad(week)}`;
}

function currentValue(type: DashboardPeriodType) {
  const now = new Date();
  if (type === 'WEEK') return isoWeek(now);
  if (type === 'QUARTER') return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

function shiftMonthValue(monthValue: string, deltaMonths: number): string {
  const [rawYear, rawMonth] = monthValue.split('-');
  const year = Number(rawYear) || new Date().getFullYear();
  const monthIndex = (Number(rawMonth) || 1) - 1;
  const target = new Date(year, monthIndex + deltaMonths, 1);
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}`;
}

function periodOptions(type: DashboardPeriodType): ErpSelectOption[] {
  const now = new Date();
  if (type === 'MONTH') {
    return Array.from({ length: 48 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
      return {
        value: `${date.getFullYear()}-${pad(date.getMonth() + 1)}`,
        label: `Tháng ${date.getMonth() + 1}/${date.getFullYear()}`,
      };
    });
  }
  if (type === 'QUARTER') {
    return Array.from({ length: 16 }, (_, index) => {
      const absolute = now.getFullYear() * 4 + Math.floor(now.getMonth() / 3) - index;
      const year = Math.floor(absolute / 4);
      const quarter = (absolute % 4) + 1;
      return {
        value: `${year}-Q${quarter}`,
        label: `Quý ${quarter}/${year}`,
        description: `Tháng ${(quarter - 1) * 3 + 1}–${quarter * 3}`,
      };
    });
  }
  return Array.from({ length: 32 }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() - index * 7);
    const value = isoWeek(date);
    const week = Number(value.slice(6));
    const year = value.slice(0, 4);
    return { value, label: `Tuần ${week}/${year}` };
  });
}

export function dashboardPeriodLabel(type: DashboardPeriodType, value: string) {
  if (type === 'MONTH') {
    const [year, month] = value.split('-');
    return `Tháng ${Number(month)}/${year}`;
  }
  if (type === 'QUARTER') return `Quý ${value.slice(-1)}/${value.slice(0, 4)}`;
  return `Tuần ${Number(value.slice(6))}/${value.slice(0, 4)}`;
}

function FloatingPeriodPicker({
  type,
  value,
  onChange,
  allowedTypes,
}: {
  type: DashboardPeriodType;
  value: string;
  onChange: (type: DashboardPeriodType, value: string) => void;
  allowedTypes: DashboardPeriodType[];
}) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const parsedYear = Number(value.slice(0, 4)) || new Date().getFullYear();
  const parsedMonth = Number(value.slice(5, 7)) || new Date().getMonth() + 1;
  const [browseYear, setBrowseYear] = useState<number>(parsedYear);

  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (target && dockRef.current && !dockRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!mounted) return null;

  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const maxYear = now.getFullYear() + 1;
  const minYear = now.getFullYear() - 5;
  const singleMonthOnly = allowedTypes.length <= 1 && type === 'MONTH';

  const triggerLabel =
    type === 'MONTH'
      ? `T${parsedMonth}/${parsedYear}`
      : dashboardPeriodLabel(type, value);

  const togglePopover = () => {
    if (!open) {
      setBrowseYear(parsedYear);
    }
    setOpen((prev) => !prev);
  };

  return createPortal(
    <div ref={dockRef} className={`floating-period-dock${open ? ' is-open' : ''}`}>
      {open && (
        <section
          role="dialog"
          aria-label="Chọn kỳ báo cáo"
          className="floating-period-popover"
        >
          {singleMonthOnly ? (
            <>
              <header className="floating-period-head">
                <div className="floating-year-stepper">
                  <button
                    type="button"
                    disabled={browseYear <= minYear}
                    onClick={() => setBrowseYear((y) => Math.max(minYear, y - 1))}
                    aria-label="Năm trước"
                  >
                    <ChevronLeft />
                  </button>
                  <strong>Năm {browseYear}</strong>
                  <button
                    type="button"
                    disabled={browseYear >= maxYear}
                    onClick={() => setBrowseYear((y) => Math.min(maxYear, y + 1))}
                    aria-label="Năm sau"
                  >
                    <ChevronRight />
                  </button>
                </div>

                {value !== currentMonthStr && (
                  <button
                    type="button"
                    className="floating-current-btn"
                    onClick={() => {
                      onChange('MONTH', currentMonthStr);
                      setOpen(false);
                    }}
                  >
                    <RotateCcw />
                    Tháng này
                  </button>
                )}
              </header>

              <div className="floating-month-grid" role="listbox" aria-label={`Chọn tháng năm ${browseYear}`}>
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = idx + 1;
                  const candidate = `${browseYear}-${pad(m)}`;
                  const isSelected = candidate === value;
                  const isTodayMonth = candidate === currentMonthStr;
                  return (
                    <button
                      key={candidate}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`floating-month-cell${isSelected ? ' selected' : ''}${isTodayMonth ? ' today' : ''}`}
                      onClick={() => {
                        onChange('MONTH', candidate);
                        setOpen(false);
                      }}
                    >
                      <span>Thg {m}</span>
                    </button>
                  );
                })}
              </div>

              <footer className="floating-period-foot">
                <button
                  type="button"
                  onClick={() => {
                    const prev = shiftMonthValue(value, -1);
                    setBrowseYear(Number(prev.slice(0, 4)));
                    onChange('MONTH', prev);
                  }}
                >
                  <ChevronLeft />
                  Tháng trước
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = shiftMonthValue(value, 1);
                    setBrowseYear(Number(next.slice(0, 4)));
                    onChange('MONTH', next);
                  }}
                >
                  Tháng sau
                  <ChevronRight />
                </button>
              </footer>
            </>
          ) : (
            <div className="floating-generic-fields">
              {allowedTypes.length > 1 && (
                <ErpSelect
                  ariaLabel="Kiểu kỳ báo cáo"
                  value={type}
                  options={typeOptions.filter((option) =>
                    allowedTypes.includes(option.value as DashboardPeriodType),
                  )}
                  onChange={(next) => {
                    const nextType = next as DashboardPeriodType;
                    onChange(nextType, currentValue(nextType));
                  }}
                />
              )}
              <ErpSelect
                ariaLabel="Chọn kỳ báo cáo"
                value={value}
                options={periodOptions(type)}
                onChange={(next) => {
                  onChange(type, next);
                  setOpen(false);
                }}
              />
            </div>
          )}
        </section>
      )}

      <button
        type="button"
        className="floating-period-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Kỳ báo cáo đang xem: ${dashboardPeriodLabel(type, value)}. Bấm để đổi tháng`}
        title={`Đổi kỳ báo cáo (${dashboardPeriodLabel(type, value)})`}
        onClick={togglePopover}
      >
        <span className="floating-period-icon" aria-hidden="true">
          <CalendarRange />
        </span>
        <span className="floating-period-label">{triggerLabel}</span>
        <ChevronDown className={`floating-period-caret${open ? ' open' : ''}`} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}

export default function DashboardPeriodPicker({
  type,
  value,
  onChange,
  allowedTypes = ['WEEK', 'MONTH', 'QUARTER'],
  variant = 'inline',
}: {
  type: DashboardPeriodType;
  value: string;
  onChange: (type: DashboardPeriodType, value: string) => void;
  allowedTypes?: DashboardPeriodType[];
  variant?: 'inline' | 'floating';
}) {
  if (variant === 'floating') {
    return (
      <FloatingPeriodPicker
        type={type}
        value={value}
        onChange={onChange}
        allowedTypes={allowedTypes}
      />
    );
  }

  const singleMode = allowedTypes.length <= 1;

  return (
    <div className={`dashboard-period-picker${singleMode ? ' is-single' : ''}`}>
      <i aria-hidden="true">
        <CalendarRange />
      </i>
      <div className="dashboard-period-fields">
        <span>Kỳ báo cáo</span>
        <div>
          {!singleMode && (
            <ErpSelect
              ariaLabel="Kiểu kỳ báo cáo"
              value={type}
              options={typeOptions.filter((option) =>
                allowedTypes.includes(option.value as DashboardPeriodType),
              )}
              onChange={(next) => {
                const nextType = next as DashboardPeriodType;
                onChange(nextType, currentValue(nextType));
              }}
            />
          )}
          <ErpSelect
            ariaLabel="Chọn kỳ báo cáo"
            value={value}
            options={periodOptions(type)}
            onChange={(next) => onChange(type, next)}
          />
        </div>
      </div>
    </div>
  );
}
