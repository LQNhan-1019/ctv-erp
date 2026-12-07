import type { DataSheet } from '../types/performance';

export type NumberLocaleMode = 'AUTO' | 'VN' | 'INTL';

export type ParsedCellResult =
  | { kind: 'empty' }
  | { kind: 'valid'; value: number; normalizedText: string }
  | { kind: 'invalid'; raw: string; reason: string };

/**
 * Splits clipboard text copied from Google Sheets / Excel into a 2D matrix of trimmed strings.
 * Handles CRLF/LF line breaks, tab-delimited columns, or single-line semicolon/pipe lists.
 */
export function parseClipboardMatrix(rawText: string): string[][] {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!cleaned.trim()) return [];

  const lines = cleaned.split('\n');
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines.map((line) => {
    if (line.includes('\t')) {
      return line.split('\t').map((cell) => unquoteCell(cell));
    }
    if (lines.length === 1 && line.includes(';')) {
      return line.split(';').map((cell) => unquoteCell(cell));
    }
    return [unquoteCell(line)];
  });
}

function unquoteCell(cell: string): string {
  const trimmed = cell.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"').trim();
  }
  return trimmed;
}

/**
 * Parses a single spreadsheet or user-typed number string.
 * Backend accepts up to 21 integer digits and up to 3 decimal places.
 */
export function parseMetricCellInput(
  rawInput: string,
  mode: NumberLocaleMode = 'AUTO',
): ParsedCellResult {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === '—' || trimmed === '-' || trimmed === '–') {
    return { kind: 'empty' };
  }

  let working = trimmed.replace(/\s+/g, '');
  let isNegative = false;
  if (/^\(.*\)$/.test(working)) {
    isNegative = true;
    working = working.slice(1, -1);
  }
  if (working.startsWith('-')) {
    isNegative = !isNegative;
    working = working.slice(1);
  } else if (working.startsWith('+')) {
    working = working.slice(1);
  }

  working = working.replace(/[%₫đ$]/gi, '');
  if (!working) {
    return { kind: 'invalid', raw: rawInput, reason: 'Ô không chứa số hợp lệ' };
  }

  let normalized = working;
  if (mode === 'VN') {
    normalized = working.replace(/\./g, '').replace(/,/g, '.');
  } else if (mode === 'INTL') {
    normalized = working.replace(/,/g, '');
  } else {
    const dotCount = (working.match(/\./g) ?? []).length;
    const commaCount = (working.match(/,/g) ?? []).length;

    if (dotCount > 0 && commaCount > 0) {
      const lastDot = working.lastIndexOf('.');
      const lastComma = working.lastIndexOf(',');
      if (lastComma > lastDot) {
        normalized = working.replace(/\./g, '').replace(/,/g, '.');
      } else {
        normalized = working.replace(/,/g, '');
      }
    } else if (dotCount > 1) {
      normalized = working.replace(/\./g, '');
    } else if (commaCount > 1) {
      normalized = working.replace(/,/g, '');
    } else if (commaCount === 1) {
      normalized = working.replace(',', '.');
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return { kind: 'invalid', raw: rawInput, reason: 'Chỉ nhập chữ số và dấu thập phân' };
  }

  const num = Number((isNegative ? '-' : '') + normalized);
  if (!Number.isFinite(num)) {
    return { kind: 'invalid', raw: rawInput, reason: 'Số vượt giới hạn cho phép' };
  }

  const rounded = Math.round((num + Number.EPSILON) * 1000) / 1000;
  const absFixed = Math.abs(rounded).toString();
  const [intPart] = absFixed.split('.');
  if (intPart.length > 21) {
    return { kind: 'invalid', raw: rawInput, reason: 'Tối đa 21 chữ số phần nguyên' };
  }

  const normalizedText = Object.is(rounded, -0) ? '0' : String(rounded);
  return { kind: 'valid', value: rounded === 0 ? 0 : rounded, normalizedText };
}

export function isDayExpired(policy: DataSheet['entryPolicy'], month: string, day: number): boolean {
  if (!policy.enabled) return false;
  const date = `${month}-${String(day).padStart(2, '0')}`;
  return date < policy.editableFrom;
}

export function isCellInputLocked(
  policy: DataSheet['entryPolicy'],
  month: string,
  day: number,
  previousValue: number | undefined,
): boolean {
  if (!isDayExpired(policy, month, day)) return false;
  if (previousValue === undefined) return policy.lockCreate;
  return policy.lockUpdate && policy.lockDelete;
}

export function getCellPolicyViolation(
  policy: DataSheet['entryPolicy'],
  month: string,
  day: number,
  previousValue: number | undefined,
  nextValue: number | null,
): string | null {
  if (!isDayExpired(policy, month, day)) return null;
  if (previousValue === undefined && nextValue !== null && policy.lockCreate) {
    return `Ngày ${day} đã khóa nhập mới`;
  }
  if (previousValue !== undefined && nextValue === null && policy.lockDelete) {
    return `Ngày ${day} đã khóa xóa số liệu`;
  }
  if (previousValue !== undefined && nextValue !== null && previousValue !== nextValue && policy.lockUpdate) {
    return `Ngày ${day} đã khóa chỉnh sửa`;
  }
  return null;
}

/**
 * Detects and strips up to 3 leading non-numeric label columns (e.g. metric name, subject, unit)
 * when a user copies an entire row from Google Sheets / Excel.
 */
export function stripLeadingLabelColumns(
  matrix: string[][],
  mode: NumberLocaleMode = 'AUTO',
): { matrix: string[][]; skippedColumns: number; skippedLabels: string[] } {
  if (!matrix.length) return { matrix, skippedColumns: 0, skippedLabels: [] };
  const maxCols = Math.max(...matrix.map((row) => row.length));
  if (maxCols <= 1) return { matrix, skippedColumns: 0, skippedLabels: [] };

  let skip = 0;
  const maxSkip = Math.min(3, maxCols - 1);
  while (skip < maxSkip) {
    const colCells = matrix.map((row) => row[skip] ?? '').filter((cell) => cell.trim() !== '');
    if (!colCells.length) break;
    const allLabels = colCells.every((cell) => {
      const parsed = parseMetricCellInput(cell, mode);
      return parsed.kind === 'invalid' && /[a-zA-ZÀ-ỹ]/.test(cell);
    });
    if (!allLabels) break;
    skip += 1;
  }

  if (skip === 0) return { matrix, skippedColumns: 0, skippedLabels: [] };

  const restMatrix = matrix.map((row) => row.slice(skip));
  const hasAnyValidNumber = restMatrix.some((row) =>
    row.some((cell) => parseMetricCellInput(cell, mode).kind === 'valid'),
  );
  if (!hasAnyValidNumber) {
    return { matrix, skippedColumns: 0, skippedLabels: [] };
  }

  const skippedLabels = (matrix[0] ?? []).slice(0, skip).filter(Boolean);
  return { matrix: restMatrix, skippedColumns: skip, skippedLabels };
}
