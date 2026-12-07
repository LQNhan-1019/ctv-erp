'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileSignature,
  FileText,
  FolderKanban,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import ErpSelect from '@/components/ui/erp-select';
import { useAuth } from '@/features/auth/context/auth-context';
import { appDialog } from '@/lib/ui/app-dialog';
import {
  activateWorkflowTemplate,
  createWorkflowCase,
  deactivateWorkflowTemplate,
  deleteWorkflowFile,
  deleteWorkflowTemplate,
  getWorkflowCase,
  getWorkflowSignatureStatus,
  listWorkflowCases,
  listWorkflowTemplates,
  listWorkflowUsers,
  summarizeWorkflow,
  uploadWorkflowCaseDocument,
  uploadWorkflowFile,
  uploadWorkflowSignature,
  updateReturnedWorkflowCase,
  workflowAction,
  type WorkflowCase,
  type WorkflowCaseSummary,
  type WorkflowTemplate,
  type WorkflowUser,
} from '../api/workflow-api';
import WorkflowDecisionDialog from './workflow-decision-dialog';
import WorkflowTemplateEditor from './workflow-template-editor';
import WorkflowWordPreviewDialog, {
  normalizeSignatureImageFile,
} from './workflow-word-preview-dialog';

const categories: Record<string, string> = {
  PAYMENT: 'Thanh toán',
  RENEWAL: 'Gia hạn',
  PROPOSAL: 'Đề xuất',
  OTHER: 'Khác',
};

const statusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  IN_PROGRESS: 'Đang duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Trả lại',
  CANCELLED: 'Đã hủy',
  WAITING: 'Chưa tới bước',
  PENDING: 'Chờ duyệt',
  SKIPPED: 'Bỏ qua',
};

const eventTypeLabel: Record<string, string> = {
  CREATED: 'Khởi tạo hồ sơ',
  SUBMITTED: 'Gửi trình ký',
  APPROVED: 'Phê duyệt bước',
  COMPLETED: 'Hoàn tất phê duyệt',
  REJECTED: 'Trả lại hồ sơ',
  CANCELLED: 'Hủy hồ sơ',
  FILE_UPLOADED: 'Đính kèm tài liệu',
  DOCUMENT_UPLOADED: 'Cập nhật biểu mẫu Word',
  EDITED_AFTER_RETURN: 'Chỉnh sửa hồ sơ đã bị trả',
  RESUBMITTED: 'Gửi lại hồ sơ',
  SUMMARIZED: 'Tạo tóm tắt hồ sơ',
};

const formatDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(value),
      )
    : '—';

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const AD_HOC_TEMPLATE = '__AD_HOC__';

export default function WorkflowPage() {
  const { user, request, download } = useAuth();
  const canView = user?.permissions.includes('WORKFLOW.VIEW') ?? false;
  const canCreate = user?.permissions.includes('WORKFLOW.CREATE') ?? false;
  const canApprove = user?.permissions.includes('WORKFLOW.APPROVE') ?? false;
  const canManage = user?.permissions.includes('WORKFLOW.MANAGE') ?? false;

  const [tab, setTab] = useState<'cases' | 'templates'>('cases');
  const [cases, setCases] = useState<WorkflowCaseSummary[]>([]);
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [users, setUsers] = useState<WorkflowUser[]>([]);
  const [selected, setSelected] = useState<WorkflowCase | null>(null);
  const [previewCase, setPreviewCase] = useState<WorkflowCase | null>(null);

  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState('ALL');
  const [templateQuery, setTemplateQuery] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [showTemplate, setShowTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<string | undefined>();

  // Create case state
  const [caseTemplate, setCaseTemplate] = useState('');
  const [caseStepApprovers, setCaseStepApprovers] = useState<Record<number, string>>({});
  const [adHocStepCount, setAdHocStepCount] = useState(1);
  const [caseWordFile, setCaseWordFile] = useState<File | null>(null);
  const [caseFieldValues, setCaseFieldValues] = useState<Record<string, string>>({});
  const [caseTableRows, setCaseTableRows] = useState<Record<string, Array<Record<string, string>>>>(
    {},
  );
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDescription, setCaseDescription] = useState('');
  const [caseLocation, setCaseLocation] = useState('');
  const [caseDue, setCaseDue] = useState('');
  const [watchers, setWatchers] = useState<string[]>([]);
  const [watcherSearch, setWatcherSearch] = useState('');

  const [signatureConfigured, setSignatureConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(
    async (id?: string) => {
      const [caseData, templateData, userData] = await Promise.all([
        listWorkflowCases(request),
        listWorkflowTemplates(request, canManage),
        listWorkflowUsers(request),
      ]);
      setCases(caseData);
      setTemplates(templateData);
      setUsers(userData);
      const requestedId =
        id ??
        (typeof window === 'undefined'
          ? ''
          : (new URLSearchParams(window.location.search).get('case') ?? ''));
      if (requestedId) {
        try {
          const opened = await getWorkflowCase(request, requestedId);
          setSelected(opened);
          if (!id && opened.docxName) setPreviewCase(opened);
        } catch {
          setSelected(null);
        }
      }
    },
    [request, canManage],
  );

  useEffect(() => {
    if (canApprove || canCreate) {
      void getWorkflowSignatureStatus(request)
        .then((value) => setSignatureConfigured(value.configured))
        .catch(() => undefined);
    }
  }, [canApprove, canCreate, request]);

  useEffect(() => {
    let active = true;
    if (!canView) return;
    Promise.resolve()
      .then(() => refresh())
      .catch((err: unknown) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refresh, canView]);

  async function perform(action: () => Promise<unknown>, id?: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      await refresh(id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function openCase(id: string, autoPreviewWord = false) {
    setBusy(true);
    setError('');
    try {
      const opened = await getWorkflowCase(request, id);
      setSelected(opened);
      window.history.replaceState(null, '', `/workflow?case=${id}`);
      if (autoPreviewWord && opened.docxName) setPreviewCase(opened);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function downloadFile(path: string, filename: string) {
    setBusy(true);
    setError('');
    try {
      const blob = await download(path);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function startNewCase(preselectedTemplateId = '') {
    setTab('cases');
    setShowTemplate(false);
    setShowCreate(true);
    setEditingCaseId(null);
    setSelected(null);
    setCaseTemplate(preselectedTemplateId);
    setCaseWordFile(null);
    setCaseStepApprovers({});
    setCaseFieldValues({});
    setCaseTableRows({});
    setCaseTitle('');
    setCaseDescription('');
    setCaseLocation('');
    setCaseDue('');
    setWatchers([]);
    setWatcherSearch('');
    setAdHocStepCount(1);
    setError('');
  }

  function startEditReturnedCase(value: WorkflowCase) {
    setShowCreate(true);
    setEditingCaseId(value.id);
    setCaseTemplate(value.templateId ?? AD_HOC_TEMPLATE);
    setCaseWordFile(null);
    setCaseStepApprovers({});
    setCaseFieldValues(Object.fromEntries(
      value.fields
        .filter((field) => !['REQUESTER', 'LOCATION'].includes(field.code) && field.type !== 'WORDS')
        .map((field) => [field.code, field.value ?? '']),
    ));
    setCaseTableRows(Object.fromEntries(value.tables.map((table) => [table.code, table.rows])));
    setCaseTitle(value.title);
    setCaseDescription(value.description);
    setCaseLocation(value.location ?? '');
    setCaseDue(value.dueAt ? new Date(new Date(value.dueAt).getTime() - new Date(value.dueAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
    setWatchers(value.watchers.map((watcher) => watcher.userId ?? watcher.id));
    setWatcherSearch('');
    setAdHocStepCount(Math.max(1, value.steps.length));
    setError('');
  }

  function swapAdHocStep(order: number, direction: -1 | 1) {
    const target = order + direction;
    if (target < 1 || target > adHocStepCount) return;
    setCaseStepApprovers((prev) => ({
      ...prev,
      [order]: prev[target] ?? '',
      [target]: prev[order] ?? '',
    }));
  }

  function removeAdHocStep(orderToRemove: number) {
    if (adHocStepCount <= 1) return;
    setCaseStepApprovers((prev) => {
      const next: Record<number, string> = {};
      let cursor = 1;
      for (let idx = 1; idx <= adHocStepCount; idx += 1) {
        if (idx === orderToRemove) continue;
        if (prev[idx]) next[cursor] = prev[idx];
        cursor += 1;
      }
      return next;
    });
    setAdHocStepCount((c) => Math.max(1, c - 1));
  }

  async function submitNewCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingCaseId) {
      if (caseWordFile && !caseWordFile.name.toLowerCase().endsWith('.docx')) {
        setError('File biểu mẫu hồ sơ cần có định dạng Microsoft Word (.docx).');
        return;
      }
      setBusy(true);
      setError('');
      try {
        const updated = await updateReturnedWorkflowCase(request, editingCaseId, {
          title: caseTitle.trim(),
          description: caseDescription.trim(),
          dueAt: caseDue ? new Date(caseDue).toISOString() : null,
          location: caseLocation.trim(),
          fieldValues: caseFieldValues,
          tableRows: caseTableRows,
        });
        setSelected(updated);
        if (caseWordFile) {
          try {
            await uploadWorkflowCaseDocument(request, updated.id, caseWordFile);
          } catch (cause) {
            await refresh(updated.id);
            setError(`Đã lưu nội dung, nhưng chưa thay được file Word: ${getErrorMessage(cause)}`);
            return;
          }
        }
        setShowCreate(false);
        setEditingCaseId(null);
        setCaseWordFile(null);
        await refresh(updated.id);
        await openCase(updated.id);
      } catch (cause) {
        setError(getErrorMessage(cause));
      } finally {
        setBusy(false);
      }
      return;
    }
    const selectedTpl = templates.find((item) => item.id === caseTemplate);
    const adHoc = caseTemplate === AD_HOC_TEMPLATE;
    if (!selectedTpl && !adHoc) {
      setError('Vui lòng chọn mẫu quy trình hoặc chọn Hồ sơ phát sinh không theo mẫu.');
      return;
    }
    const approvalSteps =
      selectedTpl?.steps ?? Array.from({ length: adHocStepCount }, (_, index) => ({ order: index + 1 }));
    if (approvalSteps.some((step) => !caseStepApprovers[step.order])) {
      setError('Vui lòng chọn đầy đủ người duyệt cho từng bước trình ký.');
      return;
    }
    if (caseWordFile && !caseWordFile.name.toLowerCase().endsWith('.docx')) {
      setError('File biểu mẫu hồ sơ cần có định dạng Microsoft Word (.docx).');
      return;
    }

    const title =
      caseTitle.trim() ||
      (adHoc && caseWordFile
        ? caseWordFile.name.replace(/\.docx$/i, '').slice(0, 220) || 'Hồ sơ phát sinh'
        : '');
    const description =
      caseDescription.trim() ||
      (adHoc && caseWordFile ? `Nội dung chi tiết nằm trong file Word ${caseWordFile.name}.` : '');

    setBusy(true);
    setError('');
    try {
      const created = await createWorkflowCase(request, {
        templateId: adHoc ? null : caseTemplate,
        title,
        description,
        dueAt: caseDue ? new Date(caseDue).toISOString() : null,
        location: caseLocation.trim(),
        watcherUserIds: watchers,
        stepAssignments: approvalSteps.map((step) => ({
          order: step.order,
          approverUserId: caseStepApprovers[step.order],
        })),
        fieldValues: selectedTpl ? caseFieldValues : {},
        tableRows: selectedTpl ? caseTableRows : {},
      });
      if (caseWordFile) {
        try {
          await uploadWorkflowCaseDocument(request, created.id, caseWordFile);
        } catch (cause) {
          setShowCreate(false);
          await refresh(created.id);
          await openCase(created.id);
          setError(`Bản nháp đã tạo nhưng chưa tải được file Word: ${getErrorMessage(cause)}`);
          return;
        }
      }
      setShowCreate(false);
      setCaseTitle('');
      setCaseDescription('');
      setCaseLocation('');
      setCaseDue('');
      setWatchers([]);
      setCaseStepApprovers({});
      setCaseFieldValues({});
      setCaseTableRows({});
      setAdHocStepCount(1);
      setCaseWordFile(null);
      await refresh(created.id);
      await openCase(created.id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function cancelCase(id: string) {
    if (await appDialog.confirm('Hủy hồ sơ trình ký này?', { intent: 'danger' })) {
      await perform(() => workflowAction(request, id, 'cancel'), id);
    }
  }

  async function removeFile(id: string, fileId: string) {
    if (await appDialog.confirm('Xóa tài liệu đính kèm này?', { intent: 'danger' })) {
      await perform(() => deleteWorkflowFile(request, id, fileId), id);
    }
  }

  async function deactivate(id: string) {
    if (
      await appDialog.confirm('Tạm ngưng mẫu quy trình này? Các hồ sơ đang chạy vẫn giữ nguyên.', {
        intent: 'danger',
      })
    ) {
      await perform(() => deactivateWorkflowTemplate(request, id));
    }
  }

  async function removeTemplate(id: string) {
    if (
      await appDialog.confirm(
        'Xóa mẫu khỏi danh mục thiết lập? Các hồ sơ đã tạo trước đó vẫn được lưu trữ để tra cứu.',
        { intent: 'danger' },
      )
    ) {
      await perform(() => deleteWorkflowTemplate(request, id));
    }
  }

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter(
      (item) =>
        (filter === 'ALL' || (filter === 'MINE' ? item.pendingForMe : item.status === filter)) &&
        (!q ||
          `${item.title} ${item.templateName} ${item.requesterName}`.toLowerCase().includes(q)),
    );
  }, [cases, filter, query]);

  const filteredTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    return templates.filter(
      (item) =>
        (templateCategoryFilter === 'ALL' || item.category === templateCategoryFilter) &&
        (!q || `${item.name} ${item.code} ${item.description ?? ''}`.toLowerCase().includes(q)),
    );
  }, [templateCategoryFilter, templateQuery, templates]);

  const pendingForMeCount = cases.filter((item) => item.pendingForMe).length;
  const inProgressCount = cases.filter((item) => item.status === 'IN_PROGRESS').length;
  const draftCount = cases.filter((item) => item.status === 'DRAFT').length;
  const approvedCount = cases.filter((item) => item.status === 'APPROVED').length;

  const selectedTemplate = templates.find((item) => item.id === caseTemplate);
  const editingReturnedCase = editingCaseId && selected?.id === editingCaseId ? selected : null;
  const formFields = editingReturnedCase?.fields ?? selectedTemplate?.fields ?? [];
  const formTables = editingReturnedCase?.tables ?? selectedTemplate?.tables ?? [];
  const adHoc = caseTemplate === AD_HOC_TEMPLATE;
  const userOptions = useMemo(
    () => users.map((u) => ({ value: u.id, label: u.name })),
    [users],
  );
  const filteredWatchers = useMemo(() => {
    const q = watcherSearch.trim().toLowerCase();
    return q ? users.filter((u) => u.name.toLowerCase().includes(q)) : users;
  }, [users, watcherSearch]);

  const canDecideSelected = Boolean(
    selected &&
      selected.status === 'IN_PROGRESS' &&
      canApprove &&
      (canManage ||
        selected.steps.some(
          (step) =>
            step.order === selected.currentStep &&
            step.approverUserId === user?.userId &&
            step.status === 'PENDING',
        )),
  );

  const currentPendingStep = selected?.steps.find((s) => s.order === selected.currentStep);

  if (!canView) {
    return (
      <div className="nova-account-page">
        <div className="workflow-empty-panel">
          <ShieldCheck />
          <h2>Chưa được cấp quyền truy cập</h2>
          <p>Tài khoản của bạn chưa có quyền xem phân hệ Quy trình trình ký (WORKFLOW.VIEW).</p>
        </div>
      </div>
    );
  }

  return (
    <div className="nova-account-page workflow-page">
      {/* Page Header */}
      <header className="nova-page-header workflow-hero-header">
        <div>
          <p className="nova-eyebrow">PHÊ DUYỆT & TRÌNH KÝ SỐ</p>
          <h1>Quy trình trình ký</h1>
          <span>
            Khởi tạo tờ trình, cấu hình luồng ký nhiều bước, xem trực tiếp biểu mẫu Word và đóng chữ ký số ngay trên trình duyệt.
          </span>
        </div>

        <div className="workflow-header-actions">
          {(canApprove || canCreate) && (
            <label
              className={`workflow-sig-pill ${signatureConfigured ? 'ready' : 'missing'}`}
              title="Ảnh chữ ký cá nhân dùng khi lập hoặc duyệt đơn Word"
            >
              <FileSignature />
              <span>{signatureConfigured ? 'Chữ ký số: Đã sẵn sàng' : 'Chưa tải chữ ký số'}</span>
              <u>{signatureConfigured ? 'Đổi' : 'Tải lên'}</u>
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void perform(async () => {
                      const cleanFile = await normalizeSignatureImageFile(file);
                      const result = await uploadWorkflowSignature(request, cleanFile);
                      setSignatureConfigured(result.configured);
                    }, selected?.id);
                  }
                  event.currentTarget.value = '';
                }}
              />
            </label>
          )}

          <button
            type="button"
            className="nova-button secondary"
            onClick={() => void perform(async () => {}, selected?.id)}
            disabled={busy}
          >
            <RefreshCw className={busy ? 'spinning' : ''} />
            Làm mới
          </button>

          {canCreate && (
            <button
              type="button"
              className="nova-button primary"
              onClick={() => startNewCase()}
            >
              <Plus />
              Tạo hồ sơ trình ký
            </button>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="workflow-word-alert">
          <AlertTriangle />
          <span>{error}</span>
        </div>
      )}

      {/* Interactive KPI Filter Strip */}
      <div className="workflow-kpi-strip" role="region" aria-label="Thống kê nhanh hồ sơ trình ký">
        <button
          type="button"
          className={`workflow-kpi-card ${tab === 'cases' && !showCreate && filter === 'MINE' ? 'active' : ''} ${pendingForMeCount > 0 ? 'urgent' : ''}`}
          onClick={() => {
            setTab('cases');
            setShowCreate(false);
            setShowTemplate(false);
            setFilter((prev) => (prev === 'MINE' ? 'ALL' : 'MINE'));
          }}
        >
          <span className="icon amber">
            <ShieldCheck />
          </span>
          <div>
            <small>Chờ tôi duyệt</small>
            <strong>{pendingForMeCount}</strong>
          </div>
        </button>

        <button
          type="button"
          className={`workflow-kpi-card ${tab === 'cases' && !showCreate && filter === 'IN_PROGRESS' ? 'active' : ''}`}
          onClick={() => {
            setTab('cases');
            setShowCreate(false);
            setShowTemplate(false);
            setFilter((prev) => (prev === 'IN_PROGRESS' ? 'ALL' : 'IN_PROGRESS'));
          }}
        >
          <span className="icon blue">
            <Clock3 />
          </span>
          <div>
            <small>Đang trình duyệt</small>
            <strong>{inProgressCount}</strong>
          </div>
        </button>

        <button
          type="button"
          className={`workflow-kpi-card ${tab === 'cases' && !showCreate && filter === 'DRAFT' ? 'active' : ''}`}
          onClick={() => {
            setTab('cases');
            setShowCreate(false);
            setShowTemplate(false);
            setFilter((prev) => (prev === 'DRAFT' ? 'ALL' : 'DRAFT'));
          }}
        >
          <span className="icon neutral">
            <FileText />
          </span>
          <div>
            <small>Bản nháp</small>
            <strong>{draftCount}</strong>
          </div>
        </button>

        <button
          type="button"
          className={`workflow-kpi-card ${tab === 'cases' && !showCreate && filter === 'APPROVED' ? 'active' : ''}`}
          onClick={() => {
            setTab('cases');
            setShowCreate(false);
            setShowTemplate(false);
            setFilter((prev) => (prev === 'APPROVED' ? 'ALL' : 'APPROVED'));
          }}
        >
          <span className="icon green">
            <CheckCircle2 />
          </span>
          <div>
            <small>Đã hoàn tất</small>
            <strong>{approvedCount}</strong>
          </div>
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="workflow-mode-bar">
        <div className="workflow-segmented-tabs" role="tablist" aria-label="Chế độ quản lý trình ký">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cases' && !showCreate}
            className={tab === 'cases' && !showCreate ? 'active' : ''}
            onClick={() => {
              setTab('cases');
              setShowCreate(false);
              setShowTemplate(false);
            }}
          >
            <FolderKanban />
            <span>Hồ sơ trình ký</span>
            <b>{cases.length}</b>
          </button>

          {canManage && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'templates'}
              className={tab === 'templates' ? 'active' : ''}
              onClick={() => {
                setTab('templates');
                setShowCreate(false);
              }}
            >
              <Settings2 />
              <span>Thiết lập quy trình mẫu</span>
              <b>{templates.length}</b>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: CASES WORKSPACE */}
      {tab === 'cases' && !showCreate && (
        <div className={`workflow-split-layout${selected ? ' has-selection' : ''}`}>
          {/* Left: Case List */}
          <section className="workflow-list-panel" aria-label="Danh sách hồ sơ trình ký">
            <div className="workflow-list-filters">
              <label className="workflow-search-box">
                <Search />
                <input
                  type="search"
                  aria-label="Tìm kiếm hồ sơ"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm tên hồ sơ, mẫu, người trình…"
                />
              </label>

              <div className="workflow-filter-pills" role="group" aria-label="Lọc trạng thái">
                {[
                  { value: 'ALL', label: 'Tất cả' },
                  {
                    value: 'MINE',
                    label: pendingForMeCount ? `Chờ tôi (${pendingForMeCount})` : 'Chờ tôi',
                  },
                  { value: 'IN_PROGRESS', label: 'Đang duyệt' },
                  { value: 'DRAFT', label: 'Nháp' },
                  { value: 'APPROVED', label: 'Đã duyệt' },
                  { value: 'REJECTED', label: 'Trả lại' },
                ].map((pill) => (
                  <button
                    key={pill.value}
                    type="button"
                    className={filter === pill.value ? 'active' : ''}
                    onClick={() => setFilter(pill.value)}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="workflow-case-items">
              {loading ? (
                <div className="workflow-list-empty">
                  <span className="nova-session-spinner" />
                  <p>Đang tải danh sách hồ sơ…</p>
                </div>
              ) : filteredCases.length ? (
                filteredCases.map((item) => {
                  const progressPct =
                    item.totalSteps > 0
                      ? Math.round((item.approvedSteps / item.totalSteps) * 100)
                      : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openCase(item.id, false)}
                      className={`workflow-case-card ${selected?.id === item.id ? 'selected' : ''}`}
                    >
                      <div className="workflow-case-card-top">
                        {item.pendingForMe && (
                          <span className="workflow-turn-pill">Đến lượt bạn duyệt</span>
                        )}
                        <Badge status={item.status} />
                      </div>
                      <strong>{item.title}</strong>
                      <span className="workflow-case-sub">
                        {item.templateName} · {item.requesterName}
                      </span>

                      <div className="workflow-case-progress">
                        <div className="workflow-progress-track">
                          <i style={{ width: `${progressPct}%` }} />
                        </div>
                        <small>
                          {item.approvedSteps}/{item.totalSteps} bước · {formatDate(item.createdAt)}
                        </small>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="workflow-list-empty">
                  <FileSignature />
                  <b>Không có hồ sơ phù hợp</b>
                  <p>Thử đổi bộ lọc trạng thái hoặc tạo hồ sơ trình ký mới.</p>
                </div>
              )}
            </div>
          </section>

          {/* Right: Case Detail & Approval Studio */}
          <section className="workflow-detail-panel" aria-label="Chi tiết hồ sơ trình ký">
            {selected ? (
              <div className="workflow-detail-stack">
                <button
                  type="button"
                  className="workflow-mobile-back"
                  onClick={() => {
                    setSelected(null);
                    window.history.replaceState(null, '', '/workflow');
                  }}
                >
                  <ArrowLeft />
                  <span>Quay lại danh sách hồ sơ ({filteredCases.length})</span>
                </button>

                <header className="workflow-detail-header">
                  <div>
                    <div className="workflow-detail-eyebrow">
                      <span>{selected.templateName}</span>
                      {selected.category && <em>{categories[selected.category] ?? selected.category}</em>}
                    </div>
                    <h2>{selected.title}</h2>
                    <div className="workflow-detail-meta">
                      <span>
                        <Users aria-hidden="true" />
                        <span>
                          Người trình: <b>{selected.requesterName}</b>
                        </span>
                      </span>
                      {selected.location && (
                        <span>
                          <MapPin aria-hidden="true" />
                          <span>{selected.location}</span>
                        </span>
                      )}
                      <span>
                        <Clock3 aria-hidden="true" />
                        <span>
                          Hạn xử lý: <b>{formatDate(selected.dueAt)}</b>
                        </span>
                      </span>
                    </div>
                  </div>
                  <Badge status={selected.status} />
                </header>

                {/* Primary Approval Callout when it's current user's turn */}
                {canDecideSelected && (
                  <div className="workflow-action-callout">
                    <div>
                      <strong>
                        <Sparkles aria-hidden="true" />
                        <span>
                          Hồ sơ đang chờ bạn phê duyệt
                          {currentPendingStep
                            ? ` · Bước ${currentPendingStep.order}/${selected.steps.length}: ${currentPendingStep.name}`
                            : ''}
                        </span>
                      </strong>
                      <p>
                        {selected.docxName
                          ? `Biểu mẫu Word "${selected.docxName}" đã sẵn sàng — bấm mở xem tài liệu để kiểm tra bố cục và ký duyệt hoặc trả lại.`
                          : 'Kiểm tra nội dung tờ trình và xác nhận phê duyệt hoặc trả lại cho người lập.'}
                      </p>
                    </div>
                    <div className="workflow-callout-buttons">
                      {selected.docxName ? (
                        <button
                          type="button"
                          className="nova-button primary"
                          disabled={busy}
                          onClick={() => setPreviewCase(selected)}
                        >
                          <FileSignature />
                          Mở Word & Ký duyệt
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="nova-button secondary workflow-reject-btn"
                            disabled={busy}
                            onClick={() => setDecision('reject')}
                          >
                            <RotateCcw />
                            Trả lại
                          </button>
                          <button
                            type="button"
                            className="nova-button primary"
                            disabled={busy}
                            onClick={() => setDecision('approve')}
                          >
                            <Check />
                            Phê duyệt ngay
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Toolbar Actions */}
                <div className="workflow-detail-toolbar">
                  {selected.docxName && (
                    <button
                      type="button"
                      className={`nova-button ${canDecideSelected ? 'secondary' : 'primary'}`}
                      onClick={() => setPreviewCase(selected)}
                    >
                      <Eye />
                      {canDecideSelected ? 'Xem bản Word' : 'Xem hồ sơ Word'}
                    </button>
                  )}

                  <button
                    type="button"
                    className="nova-button secondary"
                    disabled={busy}
                    onClick={() =>
                      void downloadFile(`/api/workflows/${selected.id}/pdf`, `ho-so-${selected.id}.pdf`)
                    }
                  >
                    <Download />
                    Xuất PDF
                  </button>

                  <button
                    type="button"
                    className="nova-button secondary"
                    disabled={busy}
                    onClick={() =>
                      void perform(() => summarizeWorkflow(request, selected.id), selected.id)
                    }
                  >
                    <Bot />
                    Tóm tắt nhanh
                  </button>

                  {selected.status === 'DRAFT' &&
                    (selected.requesterUserId === user?.userId || canManage) && (
                      <button
                        type="button"
                        className="nova-button primary"
                        disabled={busy}
                        onClick={() =>
                          void perform(
                            () => workflowAction(request, selected.id, 'submit'),
                            selected.id,
                          )
                        }
                      >
                        <Send />
                        Gửi trình ký
                      </button>
                    )}

                  {selected.status === 'REJECTED' && canCreate &&
                    (selected.requesterUserId === user?.userId || canManage) && (
                      <>
                        <button
                          type="button"
                          className="nova-button secondary"
                          disabled={busy}
                          onClick={() => startEditReturnedCase(selected)}
                        >
                          <FileText />
                          Chỉnh sửa hồ sơ
                        </button>
                        <button
                          type="button"
                          className="nova-button primary"
                          disabled={busy}
                          onClick={() => void perform(() => workflowAction(request, selected.id, 'submit'), selected.id)}
                        >
                          <Send />
                          Gửi lại hồ sơ
                        </button>
                      </>
                    )}

                  {['DRAFT', 'IN_PROGRESS'].includes(selected.status) &&
                    (selected.requesterUserId === user?.userId || canManage) && (
                      <button
                        type="button"
                        className="nova-button secondary danger-text"
                        disabled={busy}
                        onClick={() => void cancelCase(selected.id)}
                      >
                        <X />
                        Hủy hồ sơ
                      </button>
                    )}
                </div>

                {/* Visual Approval Pipeline Stepper */}
                <section className="workflow-stepper-section" aria-label="Tiến trình phê duyệt">
                  <div className="workflow-subhead">
                    <h3>Luồng trình ký & phê duyệt</h3>
                    <span>
                      Đã hoàn thành{' '}
                      {selected.steps.filter((s) => s.status === 'APPROVED').length}/
                      {selected.steps.length} bước
                    </span>
                  </div>

                  <ol className="workflow-stepper">
                    {selected.steps.map((step) => {
                      const isCurrent =
                        selected.status === 'IN_PROGRESS' && step.order === selected.currentStep;
                      const toneClass =
                        step.status === 'APPROVED'
                          ? 'approved'
                          : step.status === 'REJECTED'
                            ? 'rejected'
                            : isCurrent
                              ? 'current'
                              : 'waiting';
                      return (
                        <li key={step.order} className={`workflow-step-node ${toneClass}`}>
                          <span className="workflow-step-dot">
                            {step.status === 'APPROVED' ? (
                              <Check />
                            ) : step.status === 'REJECTED' ? (
                              <RotateCcw />
                            ) : (
                              step.order
                            )}
                          </span>
                          <div className="workflow-step-body">
                            <div className="workflow-step-top">
                              <strong>
                                Bước {step.order}: {step.name}
                              </strong>
                              <Badge status={step.status} />
                            </div>
                            <p className="workflow-step-meta">
                              Người duyệt: <b>{step.approverName}</b> ·{' '}
                              {step.actedAt
                                ? `Xử lý lúc ${formatDate(step.actedAt)}`
                                : `Hạn: ${formatDate(step.dueAt)}`}
                            </p>
                            {step.comment && (
                              <blockquote className="workflow-step-comment">
                                &ldquo;{step.comment}&rdquo;
                              </blockquote>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>

                {/* Dynamic Fields & Tables */}
                {selected.fields.length > 0 && (
                  <section className="workflow-data-box">
                    <h3>
                      <FileSignature />
                      Thông tin biểu mẫu trình ký
                    </h3>
                    <dl className="workflow-fields-dl">
                      {selected.fields.map((f) => (
                        <div key={f.code}>
                          <dt>{f.label}</dt>
                          <dd>
                            {f.type === 'BOOLEAN'
                              ? f.value === 'true'
                                ? 'Có'
                                : 'Không'
                              : f.type === 'MONEY' && f.value && !Number.isNaN(Number(f.value))
                                ? `${new Intl.NumberFormat('vi-VN').format(Number(f.value))} đ`
                                : f.value || '—'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}

                {selected.tables?.map((table) => (
                  <section key={table.code} className="workflow-data-box">
                    <h3>
                      <Table2 />
                      {table.label}
                    </h3>
                    <div className="workflow-data-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            {table.columns.map((column) => (
                              <th key={column.code}>{column.label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, index) => (
                            <tr key={index}>
                              {table.columns.map((column) => (
                                <td key={column.code}>
                                  {column.type === 'MONEY' &&
                                  row[column.code] &&
                                  !Number.isNaN(Number(row[column.code]))
                                    ? new Intl.NumberFormat('vi-VN').format(
                                        Number(row[column.code]),
                                      )
                                    : row[column.code] || '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {table.total !== null && (
                      <p className="workflow-table-total">
                        Tổng cộng:{' '}
                        <b>{new Intl.NumberFormat('vi-VN').format(Number(table.total))} đ</b>
                      </p>
                    )}
                  </section>
                ))}

                {/* Content + Attachments Grid */}
                <div className="workflow-info-grid">
                  <div className="workflow-data-box">
                    <h3>Nội dung diễn giải</h3>
                    <p className="workflow-description-copy">{selected.description || '—'}</p>

                    {selected.summary && (
                      <div className="workflow-ai-summary">
                        <strong>
                          <Bot />
                          Tóm tắt{' '}
                          {selected.summaryProvider === 'LOCAL_LLM' ? 'AI nội bộ' : 'tự động'}
                        </strong>
                        <p>{selected.summary}</p>
                      </div>
                    )}
                  </div>

                  <div className="workflow-data-box">
                    <h3>Tài liệu & Người theo dõi</h3>
                    <p className="workflow-watchers-line">
                      <b>Người theo dõi:</b>{' '}
                      {selected.watchers.map((w) => w.name).join(', ') || 'Chưa gắn người theo dõi'}
                    </p>

                    <div className="workflow-files-block">
                      <strong>Tệp đính kèm ({selected.files.length})</strong>
                      {selected.files.length > 0 ? (
                        <ul className="workflow-file-list">
                          {selected.files.map((file) => (
                            <li key={file.id}>
                              <span className="workflow-file-name">
                                <Paperclip />
                                <span>
                                  <b>{file.fileName}</b>
                                  {file.fileSize > 0 && <small>{formatBytes(file.fileSize)}</small>}
                                </span>
                              </span>
                              <div className="workflow-file-actions">
                                <button
                                  type="button"
                                  className="workflow-icon-btn"
                                  aria-label={`Tải ${file.fileName}`}
                                  title="Tải xuống"
                                  onClick={() =>
                                    void downloadFile(
                                      `/api/workflows/${selected.id}/files/${file.id}`,
                                      file.fileName,
                                    )
                                  }
                                >
                                  <Download />
                                </button>
                                {['DRAFT', 'REJECTED'].includes(selected.status) &&
                                  (selected.requesterUserId === user?.userId || canManage) && (
                                    <button
                                      type="button"
                                      className="workflow-icon-btn danger"
                                      aria-label={`Xóa ${file.fileName}`}
                                      title="Xóa tệp"
                                      onClick={() => void removeFile(selected.id, file.id)}
                                    >
                                      <Trash2 />
                                    </button>
                                  )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="workflow-muted-note">Chưa có tệp đính kèm bổ sung.</p>
                      )}

                      {['DRAFT', 'REJECTED'].includes(selected.status) &&
                        (selected.requesterUserId === user?.userId || canManage) && (
                          <div className="workflow-draft-uploads">
                            {!selected.docxName && (
                              <label className="nova-button secondary compact workflow-upload-btn">
                                <FileSignature />
                                <span>Gắn biểu mẫu Word (.docx)</span>
                                <input
                                  type="file"
                                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                  className="sr-only"
                                  disabled={busy}
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    if (file) {
                                      void perform(
                                        () =>
                                          uploadWorkflowCaseDocument(request, selected.id, file),
                                        selected.id,
                                      );
                                    }
                                    event.currentTarget.value = '';
                                  }}
                                />
                              </label>
                            )}
                            <label className="nova-button secondary compact workflow-upload-btn">
                              <Upload />
                              <span>Đính kèm chứng từ</span>
                              <input
                                type="file"
                                className="sr-only"
                                disabled={busy}
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (file) {
                                    void perform(
                                      () => uploadWorkflowFile(request, selected.id, file),
                                      selected.id,
                                    );
                                  }
                                  event.currentTarget.value = '';
                                }}
                              />
                            </label>
                          </div>
                        )}
                    </div>
                  </div>
                </div>

                {/* Activity Timeline */}
                <section className="workflow-history-section">
                  <h3>Nhật ký luân chuyển hồ sơ</h3>
                  <ul className="workflow-event-timeline">
                    {selected.events.map((ev) => (
                      <li key={ev.id}>
                        <div>
                          <strong>{eventTypeLabel[ev.type] ?? ev.type}</strong>
                          <span> · {ev.actorName || 'Hệ thống'}</span>
                        </div>
                        <small>
                          {formatDate(ev.createdAt)}
                          {ev.detail ? ` — ${ev.detail}` : ''}
                        </small>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            ) : (
              <div className="workflow-detail-placeholder">
                <span className="workflow-placeholder-icon">
                  <FileSignature />
                </span>
                <h2>Chọn một hồ sơ trình ký để xem chi tiết</h2>
                <p>
                  Toàn bộ luồng ký duyệt, biểu mẫu Word đính kèm chữ ký số và lịch sử phê duyệt sẽ hiển thị tại đây.
                </p>
                {canCreate && (
                  <button
                    type="button"
                    className="nova-button primary"
                    onClick={() => startNewCase()}
                  >
                    <Plus />
                    Tạo hồ sơ trình ký mới
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: WORKFLOW TEMPLATES CATALOG & DESIGNER */}
      {tab === 'templates' && canManage && !showTemplate && (
        <section className="workflow-templates-panel" aria-label="Danh mục mẫu quy trình trình ký">
          <header className="workflow-templates-head">
            <div>
              <h2>Danh mục quy trình trình ký mẫu</h2>
              <p>
                Chuẩn hóa các bước trình ký, SLA thời hạn duyệt và biểu mẫu Word cho từng phòng ban. Hồ sơ đã trình giữ nguyên cấu hình tại thời điểm tạo.
              </p>
            </div>
            <button
              type="button"
              className="nova-button primary"
              onClick={() => {
                setEditingTemplate(undefined);
                setShowTemplate(true);
              }}
            >
              <Plus />
              Thiết kế mẫu mới
            </button>
          </header>

          <div className="workflow-templates-toolbar">
            <label className="workflow-search-box">
              <Search />
              <input
                type="search"
                value={templateQuery}
                onChange={(e) => setTemplateQuery(e.target.value)}
                placeholder="Tìm tên mẫu quy trình, mã mẫu…"
              />
            </label>
            <div className="workflow-filter-pills">
              {[
                { value: 'ALL', label: 'Tất cả nhóm' },
                { value: 'PAYMENT', label: 'Thanh toán' },
                { value: 'PROPOSAL', label: 'Đề xuất' },
                { value: 'RENEWAL', label: 'Gia hạn' },
                { value: 'OTHER', label: 'Khác' },
              ].map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  className={templateCategoryFilter === cat.value ? 'active' : ''}
                  onClick={() => setTemplateCategoryFilter(cat.value)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTemplates.length > 0 ? (
            <div className="workflow-template-grid">
              {filteredTemplates.map((item) => (
                <article
                  key={item.id}
                  className={`workflow-template-card ${item.active ? '' : 'inactive'}`}
                >
                  <div className="workflow-template-card-top">
                    <span className="workflow-category-tag">
                      {categories[item.category] ?? item.category}
                    </span>
                    <div className="workflow-template-badges">
                      {item.docxName && <em>DOCX</em>}
                      <span>v{item.version}</span>
                      <i className={item.active ? 'on' : 'off'}>
                        {item.active ? 'Đang áp dụng' : 'Tạm ngưng'}
                      </i>
                    </div>
                  </div>

                  <h3>{item.name}</h3>
                  {item.description && <p className="workflow-template-desc">{item.description}</p>}

                  {/* Visual Step Chain Preview */}
                  <div className="workflow-template-chain" aria-label="Chuỗi bước phê duyệt">
                    {item.steps.map((step, idx) => (
                      <span key={step.order}>
                        <span>
                          <b>{idx + 1}.</b> {step.name}
                        </span>
                        {idx < item.steps.length - 1 && <ArrowRight aria-hidden="true" />}
                      </span>
                    ))}
                  </div>

                  <footer>
                    <button
                      type="button"
                      className="nova-button primary compact"
                      onClick={() => {
                        setEditingTemplate(item.id);
                        setShowTemplate(true);
                      }}
                    >
                      <Settings2 />
                      Điều chỉnh quy trình
                    </button>

                    {canCreate && item.active && (
                      <button
                        type="button"
                        className="nova-button secondary compact"
                        onClick={() => startNewCase(item.id)}
                      >
                        <Plus />
                        Tạo đơn
                      </button>
                    )}

                    {item.active ? (
                      <button
                        type="button"
                        className="nova-button secondary compact"
                        onClick={() => void deactivate(item.id)}
                      >
                        Tạm ngưng
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="nova-button secondary compact"
                        onClick={() => void perform(() => activateWorkflowTemplate(request, item.id))}
                      >
                        Kích hoạt
                      </button>
                    )}

                    <button
                      type="button"
                      className="workflow-icon-btn danger"
                      title="Xóa mẫu quy trình"
                      aria-label={`Xóa mẫu ${item.name}`}
                      disabled={busy}
                      onClick={() => void removeTemplate(item.id)}
                    >
                      <Trash2 />
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          ) : (
            <div className="workflow-list-empty">
              <Settings2 />
              <b>Chưa có mẫu quy trình phù hợp</b>
              <p>Bấm &ldquo;Thiết kế mẫu mới&rdquo; để khởi tạo quy trình trình ký chuẩn cho đơn vị.</p>
            </div>
          )}
        </section>
      )}

      {/* CREATE NEW CASE STUDIO */}
      {showCreate && (
        <section className="workflow-create-studio" aria-label="Tạo hồ sơ trình ký mới">
          <header className="workflow-designer-header">
            <div>
              <p className="nova-eyebrow">KHỞI TẠO TỜ TRÌNH MỚI</p>
              <h2>{editingCaseId ? 'Chỉnh sửa hồ sơ bị trả lại' : 'Tạo hồ sơ trình ký'}</h2>
              <span>
                {editingCaseId
                  ? 'Cập nhật nội dung, dữ liệu hoặc file Word rồi lưu trước khi gửi lại cho bước đã trả hồ sơ.'
                  : 'Chọn mẫu quy trình chuẩn hoặc tự thiết lập luồng các bước duyệt cho hồ sơ phát sinh.'}
              </span>
            </div>
            <button
              type="button"
              className="nova-button secondary"
              onClick={() => { setShowCreate(false); setEditingCaseId(null); }}
            >
              <X />
              Đóng
            </button>
          </header>

          <form onSubmit={(event) => void submitNewCase(event)} className="workflow-designer-form">
            {/* Step 1: Choose Template or Ad-hoc */}
            {!editingCaseId && <section className="workflow-designer-card">
              <header className="workflow-section-head">
                <div>
                  <h3>1. Chọn loại quy trình trình ký</h3>
                  <p>Dùng biểu mẫu chuẩn công ty hoặc lập hồ sơ phát sinh kèm file Word tự do.</p>
                </div>
              </header>

              <div className="workflow-form-grid">
                <div className="workflow-field wide">
                  <span>Mẫu quy trình áp dụng *</span>
                  <ErpSelect
                    value={caseTemplate}
                    onChange={(value) => {
                      setCaseTemplate(value);
                      setCaseStepApprovers({});
                      setCaseFieldValues({});
                      setCaseTableRows({});
                      setCaseWordFile(null);
                      setAdHocStepCount(1);
                    }}
                    options={[
                      {
                        value: AD_HOC_TEMPLATE,
                        label: 'Hồ sơ phát sinh · Tự thiết lập các bước trình ký',
                        description: 'Tùy chỉnh số bước duyệt, thứ tự người duyệt và đính kèm file Word (.docx)',
                      },
                      ...templates
                        .filter((t) => t.active)
                        .map((t) => ({
                          value: t.id,
                          label: t.name,
                          description: `${categories[t.category] ?? t.category} · ${t.steps.length} bước duyệt${t.docxName ? ` · Mẫu Word: ${t.docxName}` : ''}`,
                        })),
                    ]}
                    placeholder="Chọn mẫu quy trình hoặc hồ sơ phát sinh…"
                  />
                </div>
              </div>
            </section>}

            {/* Step 2: Configure Approval Chain */}
            {!editingCaseId && (selectedTemplate || adHoc) && (
              <section className="workflow-designer-card">
                <header className="workflow-section-head">
                  <div>
                    <h3>2. Thiết lập luồng người duyệt theo thứ tự</h3>
                    <p>
                      {adHoc
                        ? 'Thêm bớt và sắp xếp thứ tự người ký duyệt cho hồ sơ phát sinh này.'
                        : `Chọn người phụ trách cho từng bước của quy trình "${selectedTemplate?.name}".`}
                    </p>
                  </div>
                  {adHoc && (
                    <button
                      type="button"
                      className="nova-button secondary compact"
                      disabled={adHocStepCount >= 20}
                      onClick={() => setAdHocStepCount((c) => Math.min(20, c + 1))}
                    >
                      <Plus />
                      Thêm bước ký ({adHocStepCount}/20)
                    </button>
                  )}
                </header>

                <div className="workflow-approver-chain">
                  {adHoc
                    ? Array.from({ length: adHocStepCount }, (_, idx) => idx + 1).map((order) => (
                        <div key={order} className="workflow-approver-row">
                          <span className="workflow-step-badge">Bước {order}</span>
                          <div className="workflow-field">
                            <span>Người xét duyệt Bước {order} *</span>
                            <ErpSelect
                              value={caseStepApprovers[order] ?? ''}
                              onChange={(val) =>
                                setCaseStepApprovers((prev) => ({ ...prev, [order]: val }))
                              }
                              options={userOptions}
                              placeholder="Chọn cán bộ phê duyệt…"
                            />
                          </div>
                          <div className="workflow-row-controls">
                            <button
                              type="button"
                              className="workflow-icon-btn"
                              disabled={order === 1}
                              title="Đổi lên bước trước"
                              onClick={() => swapAdHocStep(order, -1)}
                            >
                              <ArrowUp />
                            </button>
                            <button
                              type="button"
                              className="workflow-icon-btn"
                              disabled={order === adHocStepCount}
                              title="Đổi xuống bước sau"
                              onClick={() => swapAdHocStep(order, 1)}
                            >
                              <ArrowDown />
                            </button>
                            <button
                              type="button"
                              className="workflow-icon-btn danger"
                              disabled={adHocStepCount <= 1}
                              title="Xóa bước này"
                              onClick={() => removeAdHocStep(order)}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        </div>
                      ))
                    : selectedTemplate?.steps.map((step) => (
                        <div key={step.order} className="workflow-approver-row template-step">
                          <span className="workflow-step-badge">Bước {step.order}</span>
                          <div className="workflow-step-info">
                            <strong>{step.name}</strong>
                            <small>Thời hạn SLA: {step.dueHours} giờ</small>
                          </div>
                          <div className="workflow-field">
                            <span>Chọn người duyệt *</span>
                            <ErpSelect
                              value={caseStepApprovers[step.order] ?? ''}
                              onChange={(val) =>
                                setCaseStepApprovers((prev) => ({ ...prev, [step.order]: val }))
                              }
                              options={userOptions}
                              placeholder="Chọn cán bộ phê duyệt…"
                            />
                          </div>
                        </div>
                      ))}
                </div>
              </section>
            )}

            {/* Step 3: Case Information, Dynamic Fields, Tables & Watchers */}
            <section className="workflow-designer-card">
              <header className="workflow-section-head">
                <div>
                  <h3>3. Nội dung tờ trình & dữ liệu biểu mẫu</h3>
                  <p>Điền đầy đủ thông tin để kết xuất đơn trình ký chính xác.</p>
                </div>
              </header>

              <div className="workflow-form-grid">
                <label className="workflow-field wide">
                  <span>Tiêu đề hồ sơ trình ký {!adHoc || !caseWordFile ? '*' : ''}</span>
                  <input
                    required={!adHoc || !caseWordFile}
                    maxLength={220}
                    value={caseTitle}
                    onChange={(event) => setCaseTitle(event.target.value)}
                    placeholder="Ví dụ: Tờ trình phê duyệt chi phí mua sắm thiết bị tháng 12"
                  />
                </label>

                <label className="workflow-field">
                  <span>Hạn hoàn tất mong muốn</span>
                  <input
                    type="datetime-local"
                    value={caseDue}
                    onChange={(event) => setCaseDue(event.target.value)}
                  />
                </label>

                <label className="workflow-field">
                  <span>
                    Địa điểm lập đơn <code>{'{{LOCATION}}'}</code>
                  </span>
                  <input
                    maxLength={180}
                    value={caseLocation}
                    onChange={(event) => setCaseLocation(event.target.value)}
                    placeholder="Ví dụ: TP. Hồ Chí Minh"
                  />
                </label>

                {(adHoc || editingCaseId) && (
                  <div className="workflow-field wide">
                    <span>File nội dung Word trình ký (.docx)</span>
                    <label className="workflow-file-dropzone">
                      <Upload />
                      <div>
                        <strong>
                          {caseWordFile
                            ? `Đã chọn: ${caseWordFile.name}`
                            : editingReturnedCase?.docxName
                              ? `File hiện tại: ${editingReturnedCase.docxName} · chọn file để thay thế`
                              : 'Bấm để chọn file Word (.docx) cần trình ký'}
                        </strong>
                        <small>
                          Người duyệt sẽ xem trực tiếp file Word giữ nguyên định dạng ngay trên hộp thoại ký duyệt.
                        </small>
                      </div>
                      <input
                        type="file"
                        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        className="sr-only"
                        onChange={(event) => setCaseWordFile(event.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                )}

                {formFields.map((item) => (
                  <div key={item.code} className="workflow-field">
                    <span>
                      {item.label}
                      {item.required ? ' *' : ''}
                    </span>
                    {item.type === 'WORDS' ? (
                      <div className="workflow-auto-code">
                        Tự động đọc thành chữ từ{' '}
                        <b>
                          {formFields.find((f) => f.code === item.sourceCode)?.label ??
                            item.sourceCode}
                        </b>
                        {item.suffix ? ` (${item.suffix})` : ''}
                      </div>
                    ) : item.type === 'BOOLEAN' ? (
                      <label className="workflow-boolean-box">
                        <input
                          type="checkbox"
                          checked={caseFieldValues[item.code] === 'true'}
                          onChange={(event) =>
                            setCaseFieldValues((current) => ({
                              ...current,
                              [item.code]: String(event.target.checked),
                            }))
                          }
                        />
                        <span>Xác nhận (Có)</span>
                      </label>
                    ) : (
                      <input
                        type={
                          item.type === 'DATE'
                            ? 'date'
                            : item.type === 'MONEY' || item.type === 'NUMBER'
                              ? 'number'
                              : 'text'
                        }
                        step={item.type === 'MONEY' || item.type === 'NUMBER' ? 'any' : undefined}
                        required={
                          item.required && !['DEPARTMENT', 'POSITION'].includes(item.code)
                        }
                        value={caseFieldValues[item.code] ?? ''}
                        onChange={(event) =>
                          setCaseFieldValues((current) => ({
                            ...current,
                            [item.code]: event.target.value,
                          }))
                        }
                        placeholder={
                          item.code === 'DEPARTMENT' || item.code === 'POSITION'
                            ? 'Để trống để tự lấy từ hồ sơ nhân sự'
                            : undefined
                        }
                      />
                    )}
                  </div>
                ))}

                <label className="workflow-field wide">
                  <span>Nội dung chi tiết / căn cứ đề xuất {!adHoc || !caseWordFile ? '*' : ''}</span>
                  <textarea
                    rows={4}
                    required={!adHoc || !caseWordFile}
                    maxLength={10000}
                    value={caseDescription}
                    onChange={(event) => setCaseDescription(event.target.value)}
                    placeholder="Trình bày rõ lý do, hạng mục, giá trị và đề xuất cần phê duyệt…"
                  />
                </label>
              </div>

              {/* Dynamic Tables Input */}
              {formTables.map((table) => {
                const rows = caseTableRows[table.code] ?? [];
                const subtotal =
                  table.quantityCode && table.unitPriceCode
                    ? rows.reduce(
                        (sum, r) =>
                          sum +
                          Number(r[table.quantityCode!] ?? 0) *
                            Number(r[table.unitPriceCode!] ?? 0),
                        0,
                      )
                    : null;
                return (
                  <div key={table.code} className="workflow-case-table-editor">
                    <div className="workflow-subhead">
                      <div>
                        <h4>
                          <Table2 /> {table.label}
                        </h4>
                        <small>Nhập từng dòng chi tiết (tối đa 100 dòng).</small>
                      </div>
                      <button
                        type="button"
                        className="nova-button secondary compact"
                        disabled={rows.length >= 100}
                        onClick={() =>
                          setCaseTableRows((current) => ({
                            ...current,
                            [table.code]: [...(current[table.code] ?? []), {}],
                          }))
                        }
                      >
                        <Plus />
                        Thêm dòng
                      </button>
                    </div>

                    {rows.length > 0 && (
                      <div className="workflow-data-table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th style={{ width: 48 }}>#</th>
                              {table.columns.map((col) => (
                                <th key={col.code}>
                                  {col.label}
                                  {col.required ? ' *' : ''}
                                </th>
                              ))}
                              <th style={{ width: 52 }} />
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                <td>{rIdx + 1}</td>
                                {table.columns.map((col) => (
                                  <td key={col.code}>
                                    <input
                                      type={col.type === 'TEXT' ? 'text' : 'number'}
                                      step={col.type === 'TEXT' ? undefined : 'any'}
                                      required={col.required}
                                      value={row[col.code] ?? ''}
                                      onChange={(event) =>
                                        setCaseTableRows((current) => ({
                                          ...current,
                                          [table.code]: current[table.code].map((item, i) =>
                                            i === rIdx
                                              ? { ...item, [col.code]: event.target.value }
                                              : item,
                                          ),
                                        }))
                                      }
                                    />
                                  </td>
                                ))}
                                <td>
                                  <button
                                    type="button"
                                    className="workflow-icon-btn danger"
                                    aria-label={`Xóa dòng ${rIdx + 1}`}
                                    onClick={() =>
                                      setCaseTableRows((current) => ({
                                        ...current,
                                        [table.code]: current[table.code].filter(
                                          (_, i) => i !== rIdx,
                                        ),
                                      }))
                                    }
                                  >
                                    <Trash2 />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {subtotal !== null && (
                      <p className="workflow-table-total">
                        Tạm tính: <b>{new Intl.NumberFormat('vi-VN').format(subtotal)} đ</b> · VAT{' '}
                        {table.vatRate}%
                      </p>
                    )}
                  </div>
                );
              })}

              {/* Watchers */}
              {!editingCaseId && <div className="workflow-watchers-picker">
                <div className="workflow-subhead">
                  <h4>
                    <Users /> Người theo dõi hồ sơ ({watchers.length} đã chọn)
                  </h4>
                  <input
                    type="search"
                    value={watcherSearch}
                    onChange={(e) => setWatcherSearch(e.target.value)}
                    placeholder="Lọc nhanh tên nhân sự…"
                  />
                </div>
                <div className="workflow-watcher-chips">
                  {filteredWatchers.map((option) => {
                    const checked = watchers.includes(option.id);
                    return (
                      <label key={option.id} className={checked ? 'selected' : ''}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) =>
                            setWatchers((current) =>
                              event.target.checked
                                ? [...current, option.id]
                                : current.filter((id) => id !== option.id),
                            )
                          }
                        />
                        <span>{option.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>}
            </section>

            <div className="workflow-designer-sticky-save">
              <span>
                {editingCaseId
                  ? 'Lưu nội dung đã chỉnh sửa. Sau đó dùng nút Gửi lại hồ sơ để chuyển về người đã trả hồ sơ.'
                  : 'Sau khi tạo bản nháp, bạn có thể đính kèm thêm chứng từ, kiểm tra trước bản in Word/PDF rồi bấm Gửi trình ký.'}
              </span>
              <div>
                <button
                  type="button"
                  className="nova-button secondary"
                  onClick={() => { setShowCreate(false); setEditingCaseId(null); }}
                >
                  Hủy
                </button>
                <button type="submit" className="nova-button primary" disabled={busy}>
                  <Check />
                  {busy ? (editingCaseId ? 'Đang lưu…' : 'Đang khởi tạo…') : editingCaseId ? 'Lưu nội dung đã sửa' : 'Tạo hồ sơ nháp'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* TEMPLATE DESIGNER */}
      {tab === 'templates' && showTemplate && canManage && (
        <WorkflowTemplateEditor
          key={editingTemplate ?? 'new'}
          template={templates.find((item) => item.id === editingTemplate)}
          request={request}
          download={(path) => download(path)}
          onClose={() => {
            setShowTemplate(false);
            setEditingTemplate(undefined);
          }}
          onSaved={() => refresh()}
        />
      )}

      {/* MODALS */}
      {decision && selected && (
        <WorkflowDecisionDialog
          caseData={selected}
          mode={decision}
          request={request}
          onClose={() => setDecision(null)}
          onResult={(updated) => {
            setSelected(updated);
            void refresh(updated.id).catch((cause) => setError(getErrorMessage(cause)));
          }}
        />
      )}

      {previewCase && (
        <WorkflowWordPreviewDialog
          key={previewCase.id}
          caseData={previewCase}
          request={request}
          download={download}
          canDecide={
            previewCase.status === 'IN_PROGRESS' &&
            canApprove &&
            (canManage ||
              previewCase.steps.some(
                (step) =>
                  step.order === previewCase.currentStep &&
                  step.approverUserId === user?.userId &&
                  step.status === 'PENDING',
              ))
          }
          signerName={
            users.find((u) => u.id === user?.userId)?.name ||
            previewCase.steps.find((s) => s.order === previewCase.currentStep)?.approverName ||
            user?.username
          }
          signatureConfigured={signatureConfigured}
          onSignatureUpload={async (file) => {
            const result = await uploadWorkflowSignature(request, file);
            setSignatureConfigured(result.configured);
          }}
          onClose={() => setPreviewCase(null)}
          onResult={(updated) => {
            setSelected(updated);
            setPreviewCase(null);
            void refresh(updated.id).catch((cause) => setError(getErrorMessage(cause)));
          }}
        />
      )}
    </div>
  );
}

function Badge({ status }: { status: string }) {
  const tone =
    status === 'APPROVED'
      ? 'approved'
      : status === 'REJECTED' || status === 'CANCELLED'
        ? 'danger'
        : status === 'PENDING' || status === 'IN_PROGRESS'
          ? 'pending'
          : 'neutral';
  return <span className={`workflow-status-badge ${tone}`}>{statusLabel[status] || status}</span>;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Không thể xử lý yêu cầu. Vui lòng thử lại.';
}
