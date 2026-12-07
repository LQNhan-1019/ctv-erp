'use client';

import {
  Check,
  ClipboardPaste,
  Eraser,
  LockKeyhole,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SheetCellChange } from '../hooks/use-performance-data-entry';
import { dailyNumber } from '../lib/performance-weeks';
import {
  getCellPolicyViolation,
  parseClipboardMatrix,
  parseMetricCellInput,
  stripLeadingLabelColumns,
  type NumberLocaleMode,
} from '../lib/spreadsheet-paste';
import type { DataSheet, DataSheetRow } from '../types/performance';

export type QuickPasteCellDraft = {
  metricId: string;
  day: number;
  text: string;
};

type Props = {
  sheet: DataSheet;
  rows: DataSheetRow[];
  initialMetricId?: string;
  defaultStartDay: number;
  weekStartDay: number;
  weekLabel?: string;
  saving: boolean;
  onApplyDraft: (cells: QuickPasteCellDraft[], summaryText: string) => void;
  onApplyAndSave: (
    changes: SheetCellChange[],
    cells: QuickPasteCellDraft[],
    summaryText: string,
  ) => Promise<void>;
  onClose: () => void;
};

type PreviewItem = {
  metricId: string;
  metricName: string;
  subjectName: string;
  day: number;
  raw: string;
  previousValue: number | undefined;
  nextValue: number | null;
  normalizedText: string;
  status: 'ready' | 'unchanged' | 'skipped_empty' | 'locked' | 'out_of_range' | 'invalid';
  note: string;
};

export default function PerformanceQuickPasteDialog({
  sheet,
  rows,
  initialMetricId,
  defaultStartDay,
  weekStartDay,
  weekLabel,
  saving,
  onApplyDraft,
  onApplyAndSave,
  onClose,
}: Props) {
  const [pasteScope, setPasteScope] = useState<'SINGLE_ROW' | 'MULTI_ROW'>('SINGLE_ROW');
  const [targetMetricId, setTargetMetricId] = useState(
    () => (initialMetricId && rows.some((item) => item.metricId === initialMetricId)
      ? initialMetricId
      : (rows[0]?.metricId ?? '')),
  );
  const [startDay, setStartDay] = useState(() =>
    Math.min(Math.max(defaultStartDay, 1), sheet.daysInMonth),
  );
  const [localeMode, setLocaleMode] = useState<NumberLocaleMode>('AUTO');
  const [skipEmptyCells, setSkipEmptyCells] = useState(true);
  const [autoStripLabels, setAutoStripLabels] = useState(true);
  const [rawText, setRawText] = useState('');
  const [clipboardError, setClipboardError] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const startRowIndex = useMemo(() => {
    const found = rows.findIndex((item) => item.metricId === targetMetricId);
    return found >= 0 ? found : 0;
  }, [rows, targetMetricId]);

  const analysis = useMemo(() => {
    const rawMatrix = parseClipboardMatrix(rawText);
    if (!rawMatrix.length || !rows.length) {
      return {
        items: [] as PreviewItem[],
        skippedColumns: 0,
        skippedLabels: [] as string[],
        rowCount: 0,
        colCount: 0,
      };
    }

    // If multiple rows were pasted while in SINGLE_ROW mode and there are >1 lines,
    // use only first row unless user chose MULTI_ROW (we also surface a hint).
    const stripped = autoStripLabels
      ? stripLeadingLabelColumns(rawMatrix, localeMode)
      : { matrix: rawMatrix, skippedColumns: 0, skippedLabels: [] };

    const effectiveMatrix = pasteScope === 'SINGLE_ROW'
      ? [stripped.matrix[0] ?? []]
      : stripped.matrix;

    const items: PreviewItem[] = [];
    effectiveMatrix.forEach((cells, rowOffset) => {
      const targetRow = rows[startRowIndex + rowOffset];
      if (!targetRow) return;

      cells.forEach((rawCell, colOffset) => {
        const day = startDay + colOffset;
        if (day > sheet.daysInMonth) {
          if (rawCell.trim() !== '') {
            items.push({
              metricId: targetRow.metricId,
              metricName: targetRow.metricName,
              subjectName: targetRow.subjectName,
              day,
              raw: rawCell,
              previousValue: undefined,
              nextValue: null,
              normalizedText: '',
              status: 'out_of_range',
              note: `Vượt quá ${sheet.daysInMonth} ngày của tháng`,
            });
          }
          return;
        }

        const previousValue = targetRow.dailyValues[String(day)];
        const parsed = parseMetricCellInput(rawCell, localeMode);

        if (parsed.kind === 'invalid') {
          items.push({
            metricId: targetRow.metricId,
            metricName: targetRow.metricName,
            subjectName: targetRow.subjectName,
            day,
            raw: rawCell,
            previousValue,
            nextValue: null,
            normalizedText: rawCell,
            status: 'invalid',
            note: parsed.reason,
          });
          return;
        }

        if (parsed.kind === 'empty') {
          if (skipEmptyCells) {
            items.push({
              metricId: targetRow.metricId,
              metricName: targetRow.metricName,
              subjectName: targetRow.subjectName,
              day,
              raw: rawCell,
              previousValue,
              nextValue: previousValue ?? null,
              normalizedText: '',
              status: 'skipped_empty',
              note: 'Ô trống — giữ nguyên dữ liệu cũ',
            });
            return;
          }

          if (previousValue === undefined) {
            items.push({
              metricId: targetRow.metricId,
              metricName: targetRow.metricName,
              subjectName: targetRow.subjectName,
              day,
              raw: rawCell,
              previousValue,
              nextValue: null,
              normalizedText: '',
              status: 'unchanged',
              note: 'Đang trống sẵn',
            });
            return;
          }

          const violation = getCellPolicyViolation(sheet.entryPolicy, sheet.month, day, previousValue, null);
          if (violation) {
            items.push({
              metricId: targetRow.metricId,
              metricName: targetRow.metricName,
              subjectName: targetRow.subjectName,
              day,
              raw: rawCell,
              previousValue,
              nextValue: null,
              normalizedText: '',
              status: 'locked',
              note: violation,
            });
            return;
          }

          items.push({
            metricId: targetRow.metricId,
            metricName: targetRow.metricName,
            subjectName: targetRow.subjectName,
            day,
            raw: rawCell,
            previousValue,
            nextValue: null,
            normalizedText: '',
            status: 'ready',
            note: 'Xóa số liệu cũ',
          });
          return;
        }

        const violation = getCellPolicyViolation(
          sheet.entryPolicy,
          sheet.month,
          day,
          previousValue,
          parsed.value,
        );
        if (violation) {
          items.push({
            metricId: targetRow.metricId,
            metricName: targetRow.metricName,
            subjectName: targetRow.subjectName,
            day,
            raw: rawCell,
            previousValue,
            nextValue: parsed.value,
            normalizedText: parsed.normalizedText,
            status: 'locked',
            note: violation,
          });
          return;
        }

        if (previousValue === parsed.value) {
          items.push({
            metricId: targetRow.metricId,
            metricName: targetRow.metricName,
            subjectName: targetRow.subjectName,
            day,
            raw: rawCell,
            previousValue,
            nextValue: parsed.value,
            normalizedText: parsed.normalizedText,
            status: 'unchanged',
            note: 'Trùng số đang lưu',
          });
          return;
        }

        items.push({
          metricId: targetRow.metricId,
          metricName: targetRow.metricName,
          subjectName: targetRow.subjectName,
          day,
          raw: rawCell,
          previousValue,
          nextValue: parsed.value,
          normalizedText: parsed.normalizedText,
          status: 'ready',
          note: previousValue === undefined ? 'Nhập mới' : 'Cập nhật số liệu',
        });
      });
    });

    return {
      items,
      skippedColumns: stripped.skippedColumns,
      skippedLabels: stripped.skippedLabels,
      rowCount: rawMatrix.length,
      colCount: Math.max(...effectiveMatrix.map((r) => r.length), 0),
    };
  }, [autoStripLabels, localeMode, pasteScope, rawText, rows, sheet, skipEmptyCells, startDay, startRowIndex]);

  const readyItems = useMemo(
    () => analysis.items.filter((item) => item.status === 'ready'),
    [analysis.items],
  );
  const invalidItems = useMemo(
    () => analysis.items.filter((item) => item.status === 'invalid'),
    [analysis.items],
  );
  const lockedItems = useMemo(
    () => analysis.items.filter((item) => item.status === 'locked'),
    [analysis.items],
  );
  const draftApplicableItems = useMemo(
    () => analysis.items.filter((item) => item.status === 'ready' || item.status === 'unchanged'),
    [analysis.items],
  );

  async function readFromClipboard() {
    setClipboardError('');
    if (!navigator.clipboard?.readText) {
      setClipboardError('Trình duyệt không hỗ trợ đọc tự động. Hãy bấm vào ô dưới và nhấn Ctrl+V (hoặc Cmd+V).');
      textareaRef.current?.focus();
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setClipboardError('Bộ nhớ tạm hiện đang trống. Hãy copy 1 hàng từ Google Sheets / Excel trước.');
        return;
      }
      setRawText(clip);
      const lines = parseClipboardMatrix(clip);
      if (lines.length > 1) {
        setPasteScope('MULTI_ROW');
      }
    } catch {
      setClipboardError('Chưa cấp quyền đọc bộ nhớ tạm. Bạn chỉ cần nhấn Ctrl+V trực tiếp vào ô bên dưới.');
      textareaRef.current?.focus();
    }
  }

  function buildSummary(savedImmediately: boolean) {
    const targetName = rows[startRowIndex]?.metricName ?? 'chỉ số';
    const scopeText = pasteScope === 'SINGLE_ROW'
      ? `hàng "${targetName}"`
      : `${Math.min(analysis.rowCount, rows.length - startRowIndex)} hàng bắt đầu từ "${targetName}"`;
    const lockNote = lockedItems.length ? ` (bỏ qua ${lockedItems.length} ô đã khóa)` : '';
    return savedImmediately
      ? `Đã dán & lưu ${readyItems.length} ô cho ${scopeText} từ ngày ${String(startDay).padStart(2, '0')}${lockNote}.`
      : `Đã điền ${readyItems.length} ô thay đổi vào ${scopeText} từ ngày ${String(startDay).padStart(2, '0')}${lockNote}. Nhấn Lưu để ghi nhận.`;
  }

  function handleApplyDraft() {
    if (!draftApplicableItems.length || invalidItems.length > 0) return;
    const drafts: QuickPasteCellDraft[] = readyItems.map((item) => ({
      metricId: item.metricId,
      day: item.day,
      text: item.normalizedText,
    }));
    onApplyDraft(drafts, buildSummary(false));
  }

  async function handleSaveNow() {
    if (!readyItems.length || invalidItems.length > 0) return;
    const changes: SheetCellChange[] = readyItems.map((item) => ({
      metricId: item.metricId,
      day: item.day,
      value: item.nextValue,
    }));
    const drafts: QuickPasteCellDraft[] = readyItems.map((item) => ({
      metricId: item.metricId,
      day: item.day,
      text: item.normalizedText,
    }));
    await onApplyAndSave(changes, drafts, buildSummary(true));
  }

  const [, monthNum] = sheet.month.split('-').map(Number);

  return (
    <div
      className="nova-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-paste-dialog-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="nova-dialog performance-quick-paste-dialog">
        <header>
          <div>
            <p>NHẬP NHANH TỪ GOOGLE SHEETS / EXCEL</p>
            <h2 id="quick-paste-dialog-title">Dán nhanh hàng số liệu</h2>
            <span>
              Copy 1 hàng (hoặc nhiều hàng) ngang theo ngày từ Sheet rồi dán vào đây — hệ thống tự tách cột, chuẩn hóa dấu phẩy/chấm và điền thẳng vào từng ngày.
            </span>
          </div>
          <button type="button" aria-label="Đóng" disabled={saving} onClick={onClose}>
            <X />
          </button>
        </header>

        <div className="nova-dialog-body performance-quick-paste-body">
          <div className="quick-paste-config-grid">
            <div className="quick-paste-field">
              <span>Phạm vi dán</span>
              <div className="quick-paste-segmented" role="group" aria-label="Phạm vi dán">
                <button
                  type="button"
                  className={pasteScope === 'SINGLE_ROW' ? 'active' : ''}
                  onClick={() => setPasteScope('SINGLE_ROW')}
                >
                  1 hàng chỉ số
                </button>
                <button
                  type="button"
                  className={pasteScope === 'MULTI_ROW' ? 'active' : ''}
                  onClick={() => setPasteScope('MULTI_ROW')}
                >
                  Nhiều hàng liên tiếp
                </button>
              </div>
            </div>

            <label className="quick-paste-field">
              <span>{pasteScope === 'SINGLE_ROW' ? 'Áp dụng cho hàng chỉ số' : 'Bắt đầu từ hàng chỉ số'}</span>
              <select
                value={targetMetricId}
                disabled={saving}
                onChange={(event) => setTargetMetricId(event.target.value)}
              >
                {rows.map((row, idx) => (
                  <option key={row.metricId} value={row.metricId}>
                    {idx + 1}. {row.metricName} — {row.subjectName} ({row.measurementUnit})
                  </option>
                ))}
              </select>
            </label>

            <div className="quick-paste-field">
              <span>Cột đầu tiên tương ứng ngày</span>
              <div className="quick-paste-day-row">
                <div className="quick-paste-segmented">
                  <button
                    type="button"
                    className={startDay === weekStartDay ? 'active' : ''}
                    onClick={() => setStartDay(weekStartDay)}
                  >
                    Đầu tuần ({String(weekStartDay).padStart(2, '0')}/{String(monthNum).padStart(2, '0')})
                  </button>
                  <button
                    type="button"
                    className={startDay === 1 ? 'active' : ''}
                    onClick={() => setStartDay(1)}
                  >
                    Đầu tháng (01/{String(monthNum).padStart(2, '0')})
                  </button>
                </div>
                <select
                  aria-label="Chọn ngày bắt đầu"
                  value={startDay}
                  disabled={saving}
                  onChange={(event) => setStartDay(Number(event.target.value))}
                >
                  {Array.from({ length: sheet.daysInMonth }, (_, index) => index + 1).map((day) => (
                    <option key={day} value={day}>
                      Ngày {String(day).padStart(2, '0')}/{String(monthNum).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
              {weekLabel && <small>Đang xem: {weekLabel}</small>}
            </div>

            <div className="quick-paste-field">
              <span>Định dạng dấu số</span>
              <div className="quick-paste-segmented" role="group" aria-label="Định dạng số">
                <button
                  type="button"
                  className={localeMode === 'AUTO' ? 'active' : ''}
                  onClick={() => setLocaleMode('AUTO')}
                >
                  Tự nhận diện
                </button>
                <button
                  type="button"
                  className={localeMode === 'VN' ? 'active' : ''}
                  onClick={() => setLocaleMode('VN')}
                >
                  VN (1.234,5)
                </button>
                <button
                  type="button"
                  className={localeMode === 'INTL' ? 'active' : ''}
                  onClick={() => setLocaleMode('INTL')}
                >
                  QT (1,234.5)
                </button>
              </div>
            </div>
          </div>

          <div className="quick-paste-toggles">
            <label>
              <input
                type="checkbox"
                checked={skipEmptyCells}
                onChange={(event) => setSkipEmptyCells(event.target.checked)}
              />
              <span>Bỏ qua ô trống khi dán (giữ nguyên số liệu cũ ở các ngày để trống)</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={autoStripLabels}
                onChange={(event) => setAutoStripLabels(event.target.checked)}
              />
              <span>Tự động bỏ cột tên chỉ số / đơn vị ở đầu hàng nếu copy cả dòng</span>
            </label>
          </div>

          <div className="quick-paste-input-box">
            <div className="quick-paste-input-head">
              <strong>Dữ liệu copy từ Sheet / Excel</strong>
              <div>
                <button
                  type="button"
                  className="nova-button secondary compact"
                  disabled={saving}
                  onClick={() => void readFromClipboard()}
                >
                  <ClipboardPaste />
                  Đọc từ bộ nhớ tạm
                </button>
                {rawText && (
                  <button
                    type="button"
                    className="nova-button secondary compact"
                    disabled={saving}
                    onClick={() => {
                      setRawText('');
                      setClipboardError('');
                      textareaRef.current?.focus();
                    }}
                  >
                    <Eraser />
                    Xóa ô dán
                  </button>
                )}
              </div>
            </div>
            <textarea
              ref={textareaRef}
              rows={3}
              value={rawText}
              disabled={saving}
              placeholder="Nhấn Ctrl+V (hoặc Cmd+V) để dán 1 hàng từ Google Sheets / Excel vào đây… Ví dụ: 125	140,5	132	158	160"
              onChange={(event) => {
                const next = event.target.value;
                setRawText(next);
                setClipboardError('');
                if (pasteScope === 'SINGLE_ROW' && parseClipboardMatrix(next).length > 1) {
                  setPasteScope('MULTI_ROW');
                }
              }}
            />
            {clipboardError && (
              <p className="quick-paste-inline-note warning">
                <TriangleAlert />
                <span>{clipboardError}</span>
              </p>
            )}
            {analysis.skippedColumns > 0 && (
              <p className="quick-paste-inline-note info">
                <Sparkles />
                <span>
                  Đã tự động bỏ qua {analysis.skippedColumns} cột tiêu đề đầu hàng (
                  {analysis.skippedLabels.join(' · ')}) để khớp đúng cột số đầu tiên vào ngày{' '}
                  {String(startDay).padStart(2, '0')}.
                </span>
              </p>
            )}
          </div>

          <div className="quick-paste-preview">
            <header>
              <strong>Xem trước kết quả khớp theo ngày</strong>
              <div className="quick-paste-badges">
                <span className="ready">Sẵn sàng: {readyItems.length} ô</span>
                {lockedItems.length > 0 && (
                  <span className="locked">
                    <LockKeyhole /> Khóa: {lockedItems.length} ô
                  </span>
                )}
                {invalidItems.length > 0 && (
                  <span className="invalid">
                    <TriangleAlert /> Lỗi số: {invalidItems.length} ô
                  </span>
                )}
              </div>
            </header>

            {!analysis.items.length ? (
              <div className="quick-paste-empty">
                <ClipboardPaste />
                <p>
                  Mẹo nhanh: ngoài hộp thoại này, bạn cũng có thể bấm thẳng vào bất kỳ ô ngày nào ngoài bảng và nhấn{' '}
                  <kbd>Ctrl+V</kbd> để dán tràn cả hàng ngang ngay lập tức!
                </p>
              </div>
            ) : (
              <div className="quick-paste-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Chỉ số / đối tượng</th>
                      <th>Ngày</th>
                      <th>Đang lưu</th>
                      <th>Giá trị mới</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.items.map((item, idx) => (
                      <tr key={`${item.metricId}:${item.day}:${idx}`} className={item.status}>
                        <td>
                          <b>{item.metricName}</b>
                          <small>{item.subjectName}</small>
                        </td>
                        <td className="day">
                          Ngày {String(item.day).padStart(2, '0')}/{String(monthNum).padStart(2, '0')}
                        </td>
                        <td className="num">{dailyNumber(item.previousValue)}</td>
                        <td className="num">
                          {item.status === 'invalid'
                            ? item.raw
                            : item.nextValue === null
                              ? '—'
                              : dailyNumber(item.nextValue)}
                        </td>
                        <td>
                          <em className={`quick-paste-status ${item.status}`}>{item.note}</em>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <footer className="quick-paste-footer">
          <span>
            {invalidItems.length > 0
              ? `Có ${invalidItems.length} ô không đúng định dạng số — vui lòng kiểm tra trước khi áp dụng.`
              : readyItems.length > 0
                ? `${readyItems.length} ô sẽ được cập nhật (từ ngày ${String(startDay).padStart(2, '0')}).`
                : 'Dán 1 hàng số liệu để xem trước và áp dụng.'}
          </span>
          <div className="quick-paste-footer-actions">
            <button type="button" className="nova-button secondary" disabled={saving} onClick={onClose}>
              Hủy
            </button>
            <button
              type="button"
              className="nova-button secondary"
              disabled={saving || !readyItems.length || invalidItems.length > 0}
              onClick={handleApplyDraft}
            >
              Điền vào bảng ({readyItems.length})
            </button>
            <button
              type="button"
              className="nova-button primary"
              disabled={saving || !readyItems.length || invalidItems.length > 0}
              onClick={() => void handleSaveNow()}
            >
              <Check />
              {saving ? 'Đang lưu…' : `Điền & Lưu ngay (${readyItems.length})`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
