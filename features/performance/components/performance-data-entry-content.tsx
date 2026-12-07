'use client';

import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Keyboard,
  ListFilter,
  LockKeyhole,
  RotateCcw,
  Save,
  Settings,
  SlidersHorizontal,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useAuth } from '@/features/auth/context/auth-context';
import { usePerformanceDataEntry, type SheetCellChange } from '../hooks/use-performance-data-entry';
import { dailyNumber, monthWeeks } from '../lib/performance-weeks';
import {
  getCellPolicyViolation,
  isCellInputLocked,
  parseClipboardMatrix,
  parseMetricCellInput,
  stripLeadingLabelColumns,
} from '../lib/spreadsheet-paste';
import MetricManagementDialog from './metric-management-dialog';
import PerformanceDayDialog from './performance-day-dialog';
import PerformanceImportDialog from './performance-import-dialog';
import PerformanceQuickPasteDialog, { type QuickPasteCellDraft } from './performance-quick-paste-dialog';

function scopeLabel(scope: string) {
  return (
    ({
      COMPANY: 'Toàn công ty',
      REGION: 'Khu vực',
      VEHICLE: 'Xe bồn',
      STORE: 'Cửa hàng',
    } as Record<string, string>)[scope] ?? scope
  );
}

function makeCellKey(metricId: string, day: number) {
  return `${metricId}:${day}`;
}

function splitCellKey(key: string): { metricId: string; day: number } | null {
  const idx = key.lastIndexOf(':');
  if (idx <= 0) return null;
  const day = Number(key.slice(idx + 1));
  if (!Number.isInteger(day)) return null;
  return { metricId: key.slice(0, idx), day };
}

export default function PerformanceDataEntryContent() {
  const { user, request } = useAuth();
  const entry = usePerformanceDataEntry(request);
  const {
    departments,
    departmentId,
    setDepartmentId,
    month,
    setMonth,
    sheet,
    loading,
    error,
    clearSaveError,
    saving,
    saveCells,
    saveDay,
    refresh,
  } = entry;

  const [importOpen, setImportOpen] = useState(false);
  const [metricManagerOpen, setMetricManagerOpen] = useState(false);
  const [openDay, setOpenDay] = useState<{ day: number; metricId?: string } | null>(null);
  const [quickPasteTarget, setQuickPasteTarget] = useState<{
    metricId?: string;
    startDay: number;
  } | null>(null);

  const sheetKey = `${departmentId}:${month}`;
  const [viewState, setViewState] = useState<{ key: string; view: number | 'MONTH' | null }>({
    key: sheetKey,
    view: null,
  });
  const [draftState, setDraftState] = useState<{ key: string; edits: Record<string, string> }>({
    key: sheetKey,
    edits: {},
  });
  const [focusedCellKey, setFocusedCellKey] = useState<string | null>(null);

  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [metricQuery, setMetricQuery] = useState('');
  const [message, setMessage] = useState('');
  const [pasteSpillOfferMonthView, setPasteSpillOfferMonthView] = useState(false);

  const cellRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const canManageMetrics = user?.permissions.includes('PERFORMANCE.METRIC.MANAGE') ?? false;
  const isSalesDepartment = sheet?.department.code === 'CTV-KDTH';

  const weeks = useMemo(() => (sheet ? monthWeeks(sheet.month, sheet.daysInMonth) : []), [sheet]);
  const today = new Date();
  const defaultWeekIndex =
    month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
      ? weeks.findIndex((item) => item.days.includes(today.getDate()))
      : 0;
  const fallbackWeekIndex = Math.min(Math.max(defaultWeekIndex, 0), Math.max(weeks.length - 1, 0));

  const rawSelectedView = viewState.key === sheetKey ? viewState.view : null;
  const isMonthView = rawSelectedView === 'MONTH';
  const selectedWeekIndex =
    typeof rawSelectedView === 'number'
      ? Math.min(Math.max(rawSelectedView, 0), Math.max(weeks.length - 1, 0))
      : fallbackWeekIndex;
  const week = weeks[selectedWeekIndex];

  const activeDays = useMemo(() => {
    if (!sheet) return [];
    if (isMonthView) {
      return Array.from({ length: sheet.daysInMonth }, (_, idx) => idx + 1);
    }
    return week?.days ?? [];
  }, [isMonthView, sheet, week]);

  const setSelectedView = useCallback(
    (nextView: number | 'MONTH') => {
      setViewState({ key: sheetKey, view: nextView });
      setPasteSpillOfferMonthView(false);
    },
    [sheetKey],
  );

  const edits = useMemo(
    () => (draftState.key === sheetKey ? draftState.edits : {}),
    [draftState, sheetKey],
  );

  const updateEdits = useCallback(
    (updater: (prev: Record<string, string>) => Record<string, string>) => {
      setDraftState((prev) => {
        const base = prev.key === sheetKey ? prev.edits : {};
        return { key: sheetKey, edits: updater(base) };
      });
    },
    [sheetKey],
  );

  const resetEdits = useCallback(() => {
    setDraftState({ key: sheetKey, edits: {} });
    setPasteSpillOfferMonthView(false);
  }, [sheetKey]);

  const rowsByScope = useMemo(
    () =>
      !sheet
        ? []
        : scopeFilter === 'ALL'
          ? sheet.rows
          : sheet.rows.filter((row) => row.scopeLevel === scopeFilter),
    [scopeFilter, sheet],
  );

  const subjects = useMemo(
    () =>
      Array.from(new Map(rowsByScope.map((row) => [row.subjectCode, row.subjectName])).entries()).sort(
        (left, right) => left[1].localeCompare(right[1], 'vi'),
      ),
    [rowsByScope],
  );

  const visibleRows = useMemo(() => {
    const query = metricQuery.trim().toLocaleLowerCase('vi');
    return rowsByScope.filter(
      (row) =>
        (subjectFilter === 'ALL' || row.subjectCode === subjectFilter) &&
        (!query ||
          `${row.metricCode} ${row.metricName} ${row.subjectCode} ${row.subjectName}`
            .toLocaleLowerCase('vi')
            .includes(query)),
    );
  }, [metricQuery, rowsByScope, subjectFilter]);

  const rowById = useMemo(
    () => new Map((sheet?.rows ?? []).map((row) => [row.metricId, row])),
    [sheet],
  );

  const draftEvaluation = useMemo(() => {
    const dirtyChanges: SheetCellChange[] = [];
    const dirtyKeys = new Set<string>();
    const invalidReasonByKey = new Map<string, string>();
    const effectiveValueOverride = new Map<string, number | undefined>();

    if (!sheet) {
      return { dirtyChanges, dirtyKeys, invalidReasonByKey, effectiveValueOverride };
    }

    Object.entries(edits).forEach(([cellKey, rawText]) => {
      const parsedKey = splitCellKey(cellKey);
      if (!parsedKey) return;
      const row = rowById.get(parsedKey.metricId);
      if (!row) return;

      const previousValue = row.dailyValues[String(parsedKey.day)];
      const parsed = parseMetricCellInput(rawText, 'AUTO');

      if (parsed.kind === 'invalid') {
        invalidReasonByKey.set(cellKey, parsed.reason);
        return;
      }

      const nextValue = parsed.kind === 'empty' ? null : parsed.value;
      effectiveValueOverride.set(cellKey, nextValue === null ? undefined : nextValue);

      const unchanged =
        (previousValue === undefined && nextValue === null) ||
        (previousValue !== undefined && nextValue === previousValue);
      if (unchanged) return;

      const violation = getCellPolicyViolation(
        sheet.entryPolicy,
        sheet.month,
        parsedKey.day,
        previousValue,
        nextValue,
      );
      if (violation) {
        invalidReasonByKey.set(cellKey, violation);
        return;
      }

      dirtyKeys.add(cellKey);
      dirtyChanges.push({
        metricId: parsedKey.metricId,
        day: parsedKey.day,
        value: nextValue,
      });
    });

    return { dirtyChanges, dirtyKeys, invalidReasonByKey, effectiveValueOverride };
  }, [edits, rowById, sheet]);

  const { dirtyChanges, dirtyKeys, invalidReasonByKey, effectiveValueOverride } = draftEvaluation;

  const getEffectiveDayValue = useCallback(
    (metricId: string, day: number, savedValues: Record<string, number>) => {
      const key = makeCellKey(metricId, day);
      if (effectiveValueOverride.has(key)) {
        return effectiveValueOverride.get(key);
      }
      return savedValues[String(day)];
    },
    [effectiveValueOverride],
  );

  const filledActiveCells = useMemo(() => {
    if (!activeDays.length) return 0;
    return visibleRows.reduce(
      (count, row) =>
        count +
        activeDays.filter((day) => getEffectiveDayValue(row.metricId, day, row.dailyValues) !== undefined)
          .length,
      0,
    );
  }, [activeDays, getEffectiveDayValue, visibleRows]);

  const [year, monthNumber] = month.split('-').map(Number);

  const handleSaveAllDirty = useCallback(async () => {
    if (!sheet || saving || !dirtyChanges.length || invalidReasonByKey.size > 0) return;
    clearSaveError();
    try {
      await saveCells(dirtyChanges);
      resetEdits();
      setMessage(`Đã lưu ${dirtyChanges.length} ô dữ liệu tháng ${String(monthNumber).padStart(2, '0')}/${year}.`);
    } catch {
      // saveError is surfaced through entry.error
    }
  }, [clearSaveError, dirtyChanges, invalidReasonByKey.size, monthNumber, resetEdits, saveCells, saving, sheet, year]);

  useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        if (dirtyChanges.length > 0 && invalidReasonByKey.size === 0 && !saving) {
          event.preventDefault();
          void handleSaveAllDirty();
        }
      }
    }
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [dirtyChanges.length, handleSaveAllDirty, invalidReasonByKey.size, saving]);

  function periodResult(metricId: string, values: Record<string, number>, days: number[], method: string) {
    const present = days
      .map((day) => getEffectiveDayValue(metricId, day, values))
      .filter((value): value is number => value !== undefined);
    if (!present.length) return undefined;
    return method === 'LAST'
      ? present[present.length - 1]
      : present.reduce((sum, value) => sum + value, 0);
  }

  function handleCellKeyDown(
    event: ReactKeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    dayIndex: number,
    cellKey: string,
  ) {
    if (event.key === 'Enter' || event.key === 'ArrowDown') {
      event.preventDefault();
      for (let nextRow = rowIndex + 1; nextRow < visibleRows.length; nextRow += 1) {
        const candidate = cellRefs.current.get(makeCellKey(visibleRows[nextRow].metricId, activeDays[dayIndex]));
        if (candidate && !candidate.disabled) {
          candidate.focus();
          candidate.select();
          break;
        }
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      for (let prevRow = rowIndex - 1; prevRow >= 0; prevRow -= 1) {
        const candidate = cellRefs.current.get(makeCellKey(visibleRows[prevRow].metricId, activeDays[dayIndex]));
        if (candidate && !candidate.disabled) {
          candidate.focus();
          candidate.select();
          break;
        }
      }
      return;
    }

    const input = event.currentTarget;
    const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;

    if (event.key === 'ArrowRight' && (event.altKey || atEnd || input.value.length === 0)) {
      event.preventDefault();
      for (let nextCol = dayIndex + 1; nextCol < activeDays.length; nextCol += 1) {
        const candidate = cellRefs.current.get(makeCellKey(visibleRows[rowIndex].metricId, activeDays[nextCol]));
        if (candidate && !candidate.disabled) {
          candidate.focus();
          candidate.select();
          break;
        }
      }
      return;
    }

    if (event.key === 'ArrowLeft' && (event.altKey || atStart || input.value.length === 0)) {
      event.preventDefault();
      for (let prevCol = dayIndex - 1; prevCol >= 0; prevCol -= 1) {
        const candidate = cellRefs.current.get(makeCellKey(visibleRows[rowIndex].metricId, activeDays[prevCol]));
        if (candidate && !candidate.disabled) {
          candidate.focus();
          candidate.select();
          break;
        }
      }
      return;
    }

    if (event.key === 'Escape' && cellKey in edits) {
      event.preventDefault();
      updateEdits((prev) => {
        const copy = { ...prev };
        delete copy[cellKey];
        return copy;
      });
      input.blur();
    }
  }

  function handleCellPaste(
    event: ClipboardEvent<HTMLInputElement>,
    startRowIndex: number,
    startDay: number,
  ) {
    if (!sheet) return;
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;

    const rawMatrix = parseClipboardMatrix(text);
    const isMultiCell = rawMatrix.length > 1 || (rawMatrix[0]?.length ?? 0) > 1;
    if (!isMultiCell) {
      // Single cell paste: normalize formatted numbers (e.g. "1.250,5") cleanly
      const singleRaw = rawMatrix[0]?.[0] ?? text;
      const parsed = parseMetricCellInput(singleRaw, 'AUTO');
      if (parsed.kind === 'valid') {
        event.preventDefault();
        const targetRow = visibleRows[startRowIndex];
        if (!targetRow) return;
        const key = makeCellKey(targetRow.metricId, startDay);
        updateEdits((prev) => ({ ...prev, [key]: parsed.normalizedText }));
      }
      return;
    }

    event.preventDefault();
    clearSaveError();
    const { matrix, skippedColumns } = stripLeadingLabelColumns(rawMatrix, 'AUTO');

    const additions: Record<string, string> = {};
    let appliedCount = 0;
    let lockedSkipped = 0;
    let maxPastedDay = startDay;

    matrix.forEach((cols, rOffset) => {
      const row = visibleRows[startRowIndex + rOffset];
      if (!row) return;

      cols.forEach((rawCell, cOffset) => {
        const day = startDay + cOffset;
        if (day > sheet.daysInMonth) return;
        const trimmed = rawCell.trim();
        if (!trimmed) return;

        const prevVal = row.dailyValues[String(day)];
        const parsed = parseMetricCellInput(trimmed, 'AUTO');
        if (parsed.kind === 'empty') return;

        if (parsed.kind === 'valid') {
          const violation = getCellPolicyViolation(
            sheet.entryPolicy,
            sheet.month,
            day,
            prevVal,
            parsed.value,
          );
          if (violation) {
            lockedSkipped += 1;
            return;
          }
          additions[makeCellKey(row.metricId, day)] = parsed.normalizedText;
          appliedCount += 1;
          if (day > maxPastedDay) maxPastedDay = day;
        } else {
          additions[makeCellKey(row.metricId, day)] = trimmed;
          appliedCount += 1;
          if (day > maxPastedDay) maxPastedDay = day;
        }
      });
    });

    if (appliedCount > 0) {
      updateEdits((prev) => ({ ...prev, ...additions }));
      const spilledOutsideView = !isMonthView && week && maxPastedDay > week.days[week.days.length - 1];
      setPasteSpillOfferMonthView(Boolean(spilledOutsideView));
      const stripNote = skippedColumns > 0 ? ` (đã tự bỏ ${skippedColumns} cột tiêu đề đầu hàng)` : '';
      const lockNote = lockedSkipped > 0 ? `, bỏ qua ${lockedSkipped} ô đã khóa` : '';
      setMessage(
        `Đã dán nhanh ${appliedCount} ô từ ngày ${String(startDay).padStart(2, '0')} đến ${String(
          maxPastedDay,
        ).padStart(2, '0')}/${String(monthNumber).padStart(2, '0')}${stripNote}${lockNote}. Nhấn Lưu hoặc Ctrl+S để ghi nhận.`,
      );
    } else if (lockedSkipped > 0) {
      setMessage(`Các ngày từ ${String(startDay).padStart(2, '0')} đã khóa chỉnh sửa (${lockedSkipped} ô).`);
    }
  }

  function applyQuickPasteDrafts(cells: QuickPasteCellDraft[], summaryText: string) {
    if (!cells.length) return;
    let maxDay = 1;
    updateEdits((prev) => {
      const next = { ...prev };
      cells.forEach((cell) => {
        next[makeCellKey(cell.metricId, cell.day)] = cell.text;
        if (cell.day > maxDay) maxDay = cell.day;
      });
      return next;
    });
    if (!isMonthView && week && (maxDay > week.days[week.days.length - 1] || cells.some((c) => c.day < week.days[0]))) {
      setPasteSpillOfferMonthView(true);
    }
    setQuickPasteTarget(null);
    setMessage(summaryText);
  }

  async function applyAndSaveQuickPaste(
    changes: SheetCellChange[],
    _cells: QuickPasteCellDraft[],
    summaryText: string,
  ) {
    if (!changes.length) return;
    clearSaveError();
    await saveCells(changes);
    // Clear any local drafts for cells that were just saved
    const savedKeys = new Set(changes.map((c) => makeCellKey(c.metricId, c.day)));
    updateEdits((prev) => {
      const next = { ...prev };
      savedKeys.forEach((k) => delete next[k]);
      return next;
    });
    setQuickPasteTarget(null);
    setMessage(summaryText);
  }

  function confirmDiscardIfDirty() {
    if (!dirtyChanges.length) return true;
    return window.confirm(
      `Bạn đang có ${dirtyChanges.length} ô chưa lưu. Chuyển bộ phận / tháng sẽ hủy các thay đổi này. Tiếp tục?`,
    );
  }

  const activePeriodTitle = isMonthView
    ? `Cả tháng ${String(monthNumber).padStart(2, '0')}/${year} · 01–${sheet?.daysInMonth}/${String(monthNumber).padStart(2, '0')}`
    : (week?.label ?? '');

  const quickStartDayDefault = isMonthView ? 1 : (week?.days[0] ?? 1);

  return (
    <div className="nova-account-page performance-page performance-week-page">
      <header className="nova-page-header performance-header">
        <div>
          <p className="nova-eyebrow">SHEET SỐ LIỆU THEO TUẦN & THÁNG</p>
          <h1>Nhập dữ liệu dashboard</h1>
          <span>
            Gõ trực tiếp trên từng ô, dùng phím mũi tên / Enter để di chuyển nhanh, hoặc dán nguyên 1 hàng copy từ Google Sheets / Excel.
          </span>
        </div>
        <div className="daily-entry-actions">
          {user?.permissions.includes('SYSTEM.SETTINGS.VIEW') && (
            <Link className="nova-button secondary" href="/system/settings">
              <Settings />
              Cài đặt khóa nhập
            </Link>
          )}
          {canManageMetrics && (
            <button
              type="button"
              className="nova-button secondary"
              disabled={saving}
              onClick={() => setMetricManagerOpen(true)}
            >
              <SlidersHorizontal />
              Quản lý chỉ số
            </button>
          )}
          <button
            type="button"
            className="nova-button secondary"
            disabled={saving || !sheet || !visibleRows.length}
            onClick={() => setQuickPasteTarget({ startDay: quickStartDayDefault })}
          >
            <ClipboardPaste />
            Dán hàng từ Sheet
          </button>
          <button
            type="button"
            className="nova-button secondary"
            disabled={saving || !departments.length}
            onClick={() => setImportOpen(true)}
          >
            <Upload />
            Import file / Sheet
          </button>
        </div>
      </header>

      <div className="performance-toolbar">
        <label>
          <span>Bộ phận nhập</span>
          <select
            disabled={departments.length <= 1 || saving}
            value={departmentId}
            onChange={(event) => {
              if (!confirmDiscardIfDirty()) return;
              clearSaveError();
              setDepartmentId(event.target.value);
              setScopeFilter('ALL');
              setSubjectFilter('ALL');
              setMetricQuery('');
              setMessage('');
            }}
          >
            <option value="" disabled>
              Chọn bộ phận
            </option>
            {departments.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <small>Chỉ hiển thị phòng ban đã được cấp quyền.</small>
        </label>
        <label>
          <span>Sheet tháng</span>
          <input
            type="month"
            value={month}
            disabled={saving}
            onChange={(event) => {
              if (!event.target.value) return;
              if (!confirmDiscardIfDirty()) return;
              clearSaveError();
              setMonth(event.target.value);
              setMessage('');
            }}
          />
        </label>
        <div className="performance-shortcut-strip" aria-label="Phím tắt nhập nhanh">
          <Keyboard />
          <span>
            <kbd>Enter</kbd> xuống hàng · <kbd>Tab</kbd> qua ngày · <kbd>Ctrl+V</kbd> dán tràn hàng Sheet ·{' '}
            <kbd>Ctrl+S</kbd> lưu nhanh
          </span>
        </div>
      </div>

      {!loading && isSalesDepartment && (
        <div className="performance-business-filters">
          <div className="performance-filter-heading">
            <ListFilter />
            <div>
              <b>Bộ lọc Phòng Kinh doanh Tổng hợp</b>
              <span>Lọc theo cấp vận hành, đối tượng hoặc tên chỉ số.</span>
            </div>
          </div>
          <label>
            <span>Cấp dữ liệu</span>
            <select
              value={scopeFilter}
              onChange={(event) => {
                setScopeFilter(event.target.value);
                setSubjectFilter('ALL');
              }}
            >
              <option value="ALL">Tất cả cấp</option>
              <option value="COMPANY">Toàn công ty</option>
              <option value="REGION">Khu vực</option>
              <option value="VEHICLE">Đội xe bồn</option>
              <option value="STORE">Cửa hàng bán lẻ</option>
            </select>
          </label>
          <label>
            <span>Đối tượng</span>
            <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
              <option value="ALL">Tất cả đối tượng</option>
              {subjects.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="performance-query">
            <span>Tìm chỉ số</span>
            <input
              type="search"
              placeholder="Sản lượng, lãi gộp…"
              value={metricQuery}
              onChange={(event) => setMetricQuery(event.target.value)}
            />
          </label>
          <output>
            {visibleRows.length}/{sheet?.rows.length ?? 0} chỉ số
          </output>
        </div>
      )}

      {message && (
        <div className="performance-success performance-banner-with-actions">
          <div>
            <Check />
            <span>{message}</span>
          </div>
          <div className="performance-banner-buttons">
            {pasteSpillOfferMonthView && !isMonthView && (
              <button
                type="button"
                className="nova-button secondary compact"
                onClick={() => setSelectedView('MONTH')}
              >
                Xem Cả tháng
              </button>
            )}
            {dirtyChanges.length > 0 && invalidReasonByKey.size === 0 && (
              <button
                type="button"
                className="nova-button primary compact"
                disabled={saving}
                onClick={() => void handleSaveAllDirty()}
              >
                <Save />
                {saving ? 'Đang lưu…' : `Lưu ngay (${dirtyChanges.length} ô)`}
              </button>
            )}
          </div>
        </div>
      )}

      {sheet?.entryPolicy.enabled && (
        <div className="nova-info-note">
          <LockKeyhole />
          <span>
            Ngày trước {sheet.entryPolicy.editableFrom} bị khóa theo cấu hình. Nhập mới:{' '}
            {sheet.entryPolicy.lockCreate ? 'khóa' : 'cho phép'} · Sửa:{' '}
            {sheet.entryPolicy.lockUpdate ? 'khóa' : 'cho phép'} · Xóa:{' '}
            {sheet.entryPolicy.lockDelete ? 'khóa' : 'cho phép'}.
          </span>
        </div>
      )}

      {error && (
        <div className="performance-error">
          <TriangleAlert />
          {error}
        </div>
      )}

      {invalidReasonByKey.size > 0 && (
        <div className="performance-error">
          <TriangleAlert />
          <span>
            Có {invalidReasonByKey.size} ô chưa hợp lệ ({Array.from(invalidReasonByKey.values())[0]}). Vui lòng chỉnh lại ô viền đỏ hoặc nhấn Esc trên ô đó để hoàn tác.
          </span>
        </div>
      )}

      {!loading && departments.length === 0 && (
        <div className="performance-empty">
          <LockKeyhole />
          <h2>Chưa được cấp phạm vi nhập liệu</h2>
          <p>
            Quản trị viên cần liên kết tài khoản với hồ sơ nhân viên đúng phòng ban và cấp quyền
            PERFORMANCE.DATA.ENTER tại phòng đó.
          </p>
        </div>
      )}

      {loading && (
        <div className="performance-state">
          <span className="nova-session-spinner" />
          Đang mở sheet dữ liệu…
        </div>
      )}

      {!loading && sheet && week && (
        <>
          <div className="performance-week-sticky-bar" role="region" aria-label="Điều hướng tuần và thao tác nhanh">
            <div className="performance-sticky-context">
              <p>
                <CalendarDays />
                <span>{sheet.department.name}</span>
              </p>
              <div className="performance-sticky-heading">
                <h2>{activePeriodTitle}</h2>
                <small>
                  {filledActiveCells}/{visibleRows.length * activeDays.length} ô có số
                </small>
              </div>
            </div>

            <div className="performance-week-navigation">
              <button
                type="button"
                aria-label="Tuần trước"
                title="Tuần trước"
                disabled={!isMonthView && selectedWeekIndex === 0}
                onClick={() =>
                  setSelectedView(isMonthView ? Math.max(weeks.length - 1, 0) : selectedWeekIndex - 1)
                }
              >
                <ChevronLeft />
              </button>

              <div role="tablist" aria-label="Chọn tuần hoặc cả tháng">
                {weeks.map((item, index) => (
                  <button
                    key={item.label}
                    type="button"
                    role="tab"
                    aria-selected={!isMonthView && index === selectedWeekIndex}
                    className={!isMonthView && index === selectedWeekIndex ? 'active' : ''}
                    onClick={() => setSelectedView(index)}
                  >
                    <span>Tuần {index + 1}</span>
                    <small>
                      {item.days[0]}–{item.days[item.days.length - 1]}
                    </small>
                  </button>
                ))}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isMonthView}
                  className={isMonthView ? 'active' : ''}
                  onClick={() => setSelectedView('MONTH')}
                >
                  <span>Cả tháng</span>
                  <small>1–{sheet.daysInMonth}</small>
                </button>
              </div>

              <button
                type="button"
                aria-label="Tuần sau"
                title="Tuần sau"
                disabled={!isMonthView && selectedWeekIndex === weeks.length - 1}
                onClick={() => setSelectedView(isMonthView ? 0 : selectedWeekIndex + 1)}
              >
                <ChevronRight />
              </button>
            </div>

            <div className="performance-sticky-actions">
              <button
                type="button"
                className="nova-button secondary compact"
                disabled={saving || !visibleRows.length}
                onClick={() => setQuickPasteTarget({ startDay: quickStartDayDefault })}
                title="Dán nhanh 1 hàng hoặc nhiều hàng copy từ Google Sheets / Excel"
              >
                <ClipboardPaste />
                <span>Dán hàng</span>
              </button>

              {(dirtyChanges.length > 0 || invalidReasonByKey.size > 0) && (
                <>
                  <button
                    type="button"
                    className="nova-button secondary compact"
                    disabled={saving}
                    onClick={resetEdits}
                    title="Hoàn tác mọi ô chưa lưu"
                  >
                    <RotateCcw />
                    <span>Hoàn tác</span>
                  </button>
                  <button
                    type="button"
                    className="nova-button primary compact"
                    disabled={saving || !dirtyChanges.length || invalidReasonByKey.size > 0}
                    onClick={() => void handleSaveAllDirty()}
                  >
                    <Save />
                    <span>{saving ? 'Đang lưu…' : `Lưu (${dirtyChanges.length})`}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <section className="performance-week-panel" aria-label="Bảng nhập số liệu trực tiếp">
            <div
              className={`performance-week-sheet-wrap ${isMonthView ? 'is-month-view' : 'is-week-view'}`}
            >
              <table className="performance-week-sheet">
                <thead>
                  <tr>
                    <th className="performance-week-metric">
                      <div>
                        <span>Chỉ số / mã / đối tượng</span>
                        <small>Mã nằm dưới tên · bấm &ldquo;Dán hàng&rdquo; để điền cả dòng từ Sheet</small>
                      </div>
                    </th>
                    {activeDays.map((day) => {
                      const dateObj = new Date(year, monthNumber - 1, day);
                      const weekday = dateObj.toLocaleDateString('vi-VN', { weekday: 'short' });
                      const isToday = new Date().toDateString() === dateObj.toDateString();
                      const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
                      return (
                        <th key={day} className={isWeekend ? 'weekend' : ''}>
                          <button
                            type="button"
                            className={isToday ? 'today' : ''}
                            title={`Mở chi tiết ngày ${String(day).padStart(2, '0')}/${String(monthNumber).padStart(2, '0')}`}
                            onClick={() => setOpenDay({ day })}
                          >
                            <small>{weekday}</small>
                            <strong>{String(day).padStart(2, '0')}</strong>
                          </button>
                        </th>
                      );
                    })}
                    <th className="performance-week-total">
                      {isMonthView ? 'Kết quả tháng' : 'Kết quả tuần'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row, rowIndex) => {
                    const computedTotal = periodResult(
                      row.metricId,
                      row.dailyValues,
                      activeDays,
                      row.aggregationMethod,
                    );
                    return (
                      <tr key={row.metricId}>
                        <td className="performance-week-metric">
                          <div className="performance-metric-cell-head">
                            <strong>{row.metricName}</strong>
                            <button
                              type="button"
                              className="performance-row-paste-btn"
                              disabled={saving}
                              title={`Dán nhanh 1 hàng từ Sheet vào ${row.metricCode} · ${row.metricName}`}
                              onClick={() =>
                                setQuickPasteTarget({
                                  metricId: row.metricId,
                                  startDay: quickStartDayDefault,
                                })
                              }
                            >
                              <ClipboardPaste />
                              <span>Dán hàng</span>
                            </button>
                          </div>
                          <span className="performance-metric-code">Mã chỉ số: <code>{row.metricCode}</code></span>
                          <span>
                            {row.subjectName} · {scopeLabel(row.scopeLevel)}
                          </span>
                          <small>
                            {row.measurementUnit} · {row.aggregationMethod === 'SUM' ? 'Cộng kỳ' : 'Cuối kỳ'}
                          </small>
                        </td>

                        {activeDays.map((day, dayIndex) => {
                          const cellKey = makeCellKey(row.metricId, day);
                          const savedValue = row.dailyValues[String(day)];
                          const hasDraft = Object.prototype.hasOwnProperty.call(edits, cellKey);
                          const draftRaw = edits[cellKey] ?? '';
                          const isFocused = focusedCellKey === cellKey;
                          const isLocked = isCellInputLocked(
                            sheet.entryPolicy,
                            sheet.month,
                            day,
                            savedValue,
                          );
                          const isDirty = dirtyKeys.has(cellKey);
                          const invalidReason = invalidReasonByKey.get(cellKey);
                          const effectiveValue = getEffectiveDayValue(
                            row.metricId,
                            day,
                            row.dailyValues,
                          );

                          let displayValue = '';
                          if (isFocused) {
                            displayValue = hasDraft
                              ? draftRaw
                              : savedValue !== undefined
                                ? String(savedValue)
                                : '';
                          } else if (invalidReason) {
                            displayValue = draftRaw;
                          } else if (effectiveValue !== undefined) {
                            displayValue = dailyNumber(effectiveValue);
                          }

                          return (
                            <td
                              key={day}
                              className={[
                                'performance-inline-td',
                                isDirty ? 'is-dirty' : '',
                                invalidReason ? 'is-invalid' : '',
                                isLocked ? 'is-locked' : '',
                                effectiveValue !== undefined ? 'is-filled' : 'is-empty',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                            >
                              <input
                                ref={(node) => {
                                  if (node) cellRefs.current.set(cellKey, node);
                                  else cellRefs.current.delete(cellKey);
                                }}
                                type="text"
                                inputMode="decimal"
                                disabled={saving || isLocked}
                                value={displayValue}
                                placeholder={isLocked ? 'Khóa' : '—'}
                                title={
                                  invalidReason
                                    ? invalidReason
                                    : isLocked
                                      ? `Ngày ${day}/${monthNumber} đã khóa theo chính sách nhập liệu`
                                      : `${row.metricCode} · ${row.metricName} (${row.subjectName}) — Ngày ${String(day).padStart(
                                          2,
                                          '0',
                                        )}/${String(monthNumber).padStart(
                                          2,
                                          '0',
                                        )}. Gõ số hoặc nhấn Ctrl+V để dán cả hàng.`
                                }
                                aria-label={`Mã ${row.metricCode}, ${row.metricName}, ${row.subjectName}, ngày ${day}`}
                                aria-invalid={Boolean(invalidReason)}
                                onFocus={(event) => {
                                  const target = event.currentTarget;
                                  setFocusedCellKey(cellKey);
                                  queueMicrotask(() => target.select());
                                }}
                                onBlur={() => {
                                  setFocusedCellKey((current) => (current === cellKey ? null : current));
                                  if (hasDraft) {
                                    const parsed = parseMetricCellInput(draftRaw, 'AUTO');
                                    if (parsed.kind === 'valid') {
                                      if (savedValue === parsed.value) {
                                        updateEdits((prev) => {
                                          const copy = { ...prev };
                                          delete copy[cellKey];
                                          return copy;
                                        });
                                      } else if (draftRaw !== parsed.normalizedText) {
                                        updateEdits((prev) => ({
                                          ...prev,
                                          [cellKey]: parsed.normalizedText,
                                        }));
                                      }
                                    } else if (parsed.kind === 'empty' && savedValue === undefined) {
                                      updateEdits((prev) => {
                                        const copy = { ...prev };
                                        delete copy[cellKey];
                                        return copy;
                                      });
                                    }
                                  }
                                }}
                                onChange={(event) => {
                                  const nextVal = event.target.value;
                                  updateEdits((prev) => ({ ...prev, [cellKey]: nextVal }));
                                }}
                                onKeyDown={(event) =>
                                  handleCellKeyDown(event, rowIndex, dayIndex, cellKey)
                                }
                                onPaste={(event) => handleCellPaste(event, rowIndex, day)}
                              />
                            </td>
                          );
                        })}

                        <td className="performance-week-total">{dailyNumber(computedTotal)}</td>
                      </tr>
                    );
                  })}

                  {!visibleRows.length && (
                    <tr>
                      <td className="performance-week-empty" colSpan={activeDays.length + 2}>
                        Không có chỉ số phù hợp với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {(dirtyChanges.length > 0 || invalidReasonByKey.size > 0) && (
            <div className="performance-floating-savebar" role="status" aria-live="polite">
              <div>
                <strong>
                  {invalidReasonByKey.size > 0
                    ? `${invalidReasonByKey.size} ô cần kiểm tra lại`
                    : `Đang có ${dirtyChanges.length} ô thay đổi chưa lưu`}
                </strong>
                <span>
                  {invalidReasonByKey.size > 0
                    ? Array.from(invalidReasonByKey.values())[0]
                    : 'Bạn có thể chuyển sang tuần khác để nhập tiếp rồi bấm Lưu 1 lần (Ctrl+S).'}
                </span>
              </div>
              <div className="performance-floating-actions">
                <button
                  type="button"
                  className="nova-button secondary"
                  disabled={saving}
                  onClick={resetEdits}
                >
                  <RotateCcw />
                  Hoàn tác tất cả
                </button>
                <button
                  type="button"
                  className="nova-button primary"
                  disabled={saving || !dirtyChanges.length || invalidReasonByKey.size > 0}
                  onClick={() => void handleSaveAllDirty()}
                >
                  <Save />
                  {saving ? 'Đang lưu…' : `Lưu ${dirtyChanges.length} ô thay đổi`}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {quickPasteTarget && sheet && (
        <PerformanceQuickPasteDialog
          key={`${sheet.department.id}:${sheet.month}:${quickPasteTarget.metricId ?? 'ALL'}:${quickPasteTarget.startDay}`}
          sheet={sheet}
          rows={visibleRows.length ? visibleRows : sheet.rows}
          initialMetricId={quickPasteTarget.metricId}
          defaultStartDay={quickPasteTarget.startDay}
          weekStartDay={week?.days[0] ?? 1}
          weekLabel={activePeriodTitle}
          saving={saving}
          onClose={() => setQuickPasteTarget(null)}
          onApplyDraft={applyQuickPasteDrafts}
          onApplyAndSave={applyAndSaveQuickPaste}
        />
      )}

      {openDay && sheet && (
        <PerformanceDayDialog
          key={`${sheet.department.id}:${sheet.month}:${openDay.day}`}
          sheet={sheet}
          day={openDay.day}
          rows={visibleRows}
          focusMetricId={openDay.metricId}
          saving={saving}
          onClose={() => setOpenDay(null)}
          onSave={async (changes) => {
            await saveDay(openDay.day, changes);
            const savedKeys = new Set(changes.map((c) => makeCellKey(c.metricId, openDay.day)));
            updateEdits((prev) => {
              const copy = { ...prev };
              savedKeys.forEach((k) => delete copy[k]);
              return copy;
            });
            setOpenDay(null);
            setMessage(`Đã lưu ${changes.length} chỉ số ngày ${openDay.day}/${monthNumber}.`);
          }}
        />
      )}

      {importOpen && (
        <PerformanceImportDialog
          month={month}
          onClose={() => setImportOpen(false)}
          onImported={(result) => {
            setImportOpen(false);
            resetEdits();
            refresh();
            setMessage(
              `Đã import ${result.importedCells} ô; ${result.unchangedCells} ô không đổi, ${result.existingCells} ô đã có, bỏ qua ${result.skippedDepartmentCells} ô khác phòng ban và ${result.lockedCells} ô bị khóa.`,
            );
          }}
        />
      )}

      {metricManagerOpen && (
        <MetricManagementDialog
          month={month}
          onClose={() => setMetricManagerOpen(false)}
          onChanged={() => {
            refresh();
            setMessage('Danh mục chỉ số đã thay đổi; bảng nhập và dashboard đã được cập nhật.');
          }}
        />
      )}
    </div>
  );
}
