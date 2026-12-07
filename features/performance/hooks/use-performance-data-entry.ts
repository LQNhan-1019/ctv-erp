'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiResource } from '@/lib/api/use-api-resource';
import type { AuthorizedRequest } from '@/types/api';
import { getDataSheet, listInputDepartments, updateDataSheet } from '../api/performance-api';
import type { DataSheet, PerformanceDepartment } from '../types/performance';

const EMPTY_DEPARTMENTS: PerformanceDepartment[] = [];

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export type DayChange = { metricId: string; value: number | null };
export type SheetCellChange = { metricId: string; day: number; value: number | null };

export function usePerformanceDataEntry(request: AuthorizedRequest) {
  const [month, setMonth] = useState(currentMonth);
  const monthRef = useRef(month);
  useEffect(() => {
    monthRef.current = month;
  }, [month]);

  const [chosenDepartmentId, setDepartmentId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loadedDepartmentMonth, setLoadedDepartmentMonth] = useState('');
  const [settledDepartmentMonth, setSettledDepartmentMonth] = useState('');

  const departmentResource = useApiResource({
    key: `performance-input-departments:${month}`,
    load: () => listInputDepartments(request, month).finally(() => {
      if (monthRef.current === month) setSettledDepartmentMonth(month);
    }),
    onSuccess: () => setLoadedDepartmentMonth(month),
  });

  // useApiResource retains the previous response while a new key loads. Do not
  // use that old month's department IDs to request the new month's data sheet.
  const departments = loadedDepartmentMonth === month
    ? (departmentResource.data ?? EMPTY_DEPARTMENTS)
    : EMPTY_DEPARTMENTS;
  const departmentsLoading = departmentResource.loading || settledDepartmentMonth !== month;
  const departmentId = departments.some((item) => item.id === chosenDepartmentId)
    ? chosenDepartmentId
    : (departments[0]?.id ?? '');

  const sheetResource = useApiResource<DataSheet | null>({
    key: `${departmentId}:${month}`,
    load: () => (departmentId ? getDataSheet(request, departmentId, month) : Promise.resolve(null)),
  });
  const sheet = sheetResource.data?.department.id === departmentId && sheetResource.data.month === month
    ? sheetResource.data
    : null;
  const replaceSheet = sheetResource.replace;
  const clearSaveError = useCallback(() => setSaveError(''), []);

  const saveCells = useCallback(async (changes: SheetCellChange[]) => {
    if (!sheet || !changes.length) return null;
    setSaving(true);
    setSaveError('');
    try {
      const updated = await updateDataSheet(request, departmentId, month, changes);
      replaceSheet(updated);
      return updated;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Không lưu được số liệu';
      setSaveError(message);
      throw cause;
    } finally {
      setSaving(false);
    }
  }, [departmentId, month, request, replaceSheet, sheet]);

  const saveDay = useCallback(async (day: number, changes: DayChange[]) => {
    await saveCells(changes.map((item) => ({ ...item, day })));
  }, [saveCells]);

  return {
    departments,
    departmentId,
    setDepartmentId,
    month,
    setMonth,
    sheet,
    loading: departmentsLoading || (Boolean(departmentId) && (sheetResource.loading || (!sheet && !sheetResource.error))),
    error: departmentResource.error || sheetResource.error || saveError,
    clearSaveError,
    saving,
    saveCells,
    saveDay,
    refresh: () => {
      departmentResource.refresh();
      sheetResource.refresh();
    },
  };
}
