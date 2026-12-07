'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Check,
  Copy,
  Eye,
  FileText,
  GripVertical,
  Hash,
  HelpCircle,
  Plus,
  Save,
  Signature,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ErpSelect from '@/components/ui/erp-select';
import type { ApiRequestOptions } from '@/lib/api/client';
import {
  saveWorkflowTemplate,
  uploadWorkflowTemplateDocument,
  type WorkflowFieldInput,
  type WorkflowStepInput,
  type WorkflowTableInput,
  type WorkflowTemplate,
  type WorkflowTemplateInput,
} from '../api/workflow-api';

type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
type StepRow = WorkflowStepInput & { key: string };
type FieldRow = WorkflowFieldInput & { key: string };

const categoryOptions = [
  { value: 'PAYMENT', label: 'Thanh toán' },
  { value: 'PROPOSAL', label: 'Đề xuất / Tờ trình' },
  { value: 'RENEWAL', label: 'Gia hạn hợp đồng' },
  { value: 'OTHER', label: 'Quy trình khác' },
];

const fieldTypes = [
  { value: 'TEXT', label: 'Văn bản' },
  { value: 'MONEY', label: 'Số tiền (VNĐ)' },
  { value: 'NUMBER', label: 'Con số' },
  { value: 'WORDS', label: 'Đọc số thành chữ' },
  { value: 'DATE', label: 'Ngày tháng' },
  { value: 'BOOLEAN', label: 'Ô tích chọn (Có/Không)' },
];

const columnTypes = [
  { value: 'TEXT', label: 'Văn bản' },
  { value: 'NUMBER', label: 'Số lượng' },
  { value: 'MONEY', label: 'Đơn giá / Tiền' },
];

const SLA_PRESETS = [
  { label: '12h', hours: 12 },
  { label: '24h', hours: 24 },
  { label: '48h', hours: 48 },
  { label: '72h', hours: 72 },
];

const initial = (template?: WorkflowTemplate): WorkflowTemplateInput =>
  template
    ? {
        code: template.code,
        name: template.name,
        category: template.category,
        description: template.description ?? '',
        pdfTitle: template.pdfTitle,
        pdfBody: template.pdfBody,
        steps: template.steps.map(({ name, dueHours }) => ({ name, dueHours })),
        fields: template.fields.map(({ code, label, type, required, sourceCode, suffix }) => ({
          code,
          label,
          type,
          required,
          sourceCode,
          suffix,
        })),
        tables:
          template.tables?.map(({ code, label, columns, quantityCode, unitPriceCode, vatRate }) => ({
            code,
            label,
            columns,
            quantityCode,
            unitPriceCode,
            vatRate,
          })) ?? [],
      }
    : {
        code: '',
        name: '',
        category: 'PROPOSAL',
        description: '',
        pdfTitle: 'PHIẾU TRÌNH KÝ',
        pdfBody: '{{TITLE}}\n\n{{DESCRIPTION}}',
        steps: [{ name: 'Trưởng bộ phận xét duyệt', dueHours: 24 }],
        fields: [],
        tables: [],
      };

function SortableRow({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`workflow-sortable-card${isDragging ? ' dragging' : ''}`}
    >
      <button
        type="button"
        className="workflow-drag-grip"
        aria-label={`Kéo để sắp xếp ${label}`}
        title="Kéo thả để đổi thứ tự"
        {...attributes}
        {...listeners}
      >
        <GripVertical />
      </button>
      <div className="workflow-sortable-content">{children}</div>
    </div>
  );
}

export default function WorkflowTemplateEditor({
  template,
  request,
  download,
  onClose,
  onSaved,
}: {
  template?: WorkflowTemplate;
  request: Request;
  download: (path: string) => Promise<Blob>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<WorkflowTemplateInput>(() => initial(template));
  const [customCode, setCustomCode] = useState(false);
  const [steps, setSteps] = useState<StepRow[]>(() =>
    initial(template).steps.map((step) => ({ ...step, key: crypto.randomUUID() })),
  );
  const [fields, setFields] = useState<FieldRow[]>(() =>
    initial(template).fields.map((field) => ({ ...field, key: crypto.randomUUID() })),
  );
  const [tables, setTables] = useState<WorkflowTableInput[]>(() => initial(template).tables);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function copyTag(tag: string) {
    void navigator.clipboard?.writeText(tag);
    setCopiedCode(tag);
    window.setTimeout(() => {
      setCopiedCode((current) => (current === tag ? '' : current));
    }, 1600);
  }

  const updateStep = (key: string, patch: Partial<WorkflowStepInput>) =>
    setSteps((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const moveStep = (index: number, direction: -1 | 1) =>
    setSteps((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      return arrayMove(current, index, target);
    });

  const updateField = (key: string, patch: Partial<WorkflowFieldInput>) =>
    setFields((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const moveField = (index: number, direction: -1 | 1) =>
    setFields((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      return arrayMove(current, index, target);
    });

  const updateTable = (code: string, patch: Partial<WorkflowTableInput>) =>
    setTables((current) => current.map((row) => (row.code === code ? { ...row, ...patch } : row)));

  const drag = (event: DragEndEvent, kind: 'steps' | 'fields') => {
    if (!event.over || event.active.id === event.over.id) return;
    if (kind === 'steps') {
      setSteps((current) =>
        arrayMove(
          current,
          current.findIndex((row) => row.key === event.active.id),
          current.findIndex((row) => row.key === event.over?.id),
        ),
      );
    } else {
      setFields((current) =>
        arrayMove(
          current,
          current.findIndex((row) => row.key === event.active.id),
          current.findIndex((row) => row.key === event.over?.id),
        ),
      );
    }
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const codes = fields.map((row) => row.code.trim().toUpperCase());
    if (new Set(codes).size !== codes.length) {
      setError('Mã trường dữ liệu đang bị trùng. Vui lòng đặt mỗi trường một mã riêng.');
      return;
    }
    if (
      fields.some(
        (row) =>
          row.type === 'WORDS' &&
          !fields.some(
            (source) =>
              source.code === row.sourceCode && (source.type === 'MONEY' || source.type === 'NUMBER'),
          ),
      )
    ) {
      setError('Trường đọc số thành chữ cần chọn nguồn là một trường Số hoặc Số tiền.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveWorkflowTemplate(
        request,
        {
          ...form,
          steps: steps.map(({ name, dueHours }) => ({ name, dueHours })),
          fields: fields.map(({ code, label, type, required, sourceCode, suffix }) => ({
            code: code.trim().toUpperCase(),
            label,
            type,
            required,
            sourceCode: type === 'WORDS' ? sourceCode : null,
            suffix: type === 'WORDS' ? (suffix ?? 'đồng') : null,
          })),
          tables,
        },
        template?.id,
      );
      if (documentFile) await uploadWorkflowTemplateDocument(request, saved.id, documentFile);
      await onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được mẫu quy trình.');
    } finally {
      setSaving(false);
    }
  }

  async function downloadWord() {
    if (!template?.docxName) return;
    try {
      const blob = await download(`/api/workflows/templates/${template.id}/document`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = template.docxName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được file Word.');
    }
  }

  return (
    <section className="workflow-designer" aria-label="Thiết lập mẫu quy trình">
      <header className="workflow-designer-header">
        <div>
          <p className="nova-eyebrow">TRÌNH THIẾT KẾ QUY TRÌNH TRÌNH KÝ</p>
          <h2>{template ? `Điều chỉnh mẫu: ${template.name}` : 'Thiết lập mẫu quy trình mới'}</h2>
          <span>
            Sắp xếp thứ tự các bước ký duyệt, thời hạn xử lý (SLA), trường biểu mẫu và file Word chuẩn của công ty.
          </span>
          <div className="workflow-designer-chips">
            <em>{steps.length} bước trình ký</em>
            <em>{fields.length} trường nhập</em>
            <em>{tables.length} bảng dữ liệu</em>
            <em>{documentFile?.name ?? template?.docxName ?? 'Chưa gắn DOCX'}</em>
          </div>
        </div>
        <div className="workflow-designer-top-actions">
          <button
            type="button"
            className="nova-button secondary"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye />
            Xem thử đơn mẫu
          </button>
          <button
            type="button"
            className="nova-button secondary"
            onClick={onClose}
            aria-label="Đóng trình thiết kế"
          >
            <X />
            Quay lại
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="workflow-word-alert">
          <AlertTriangle />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={(e) => void save(e)} className="workflow-designer-form">
        {/* 1. Thông tin chung */}
        <section className="workflow-designer-card">
          <header className="workflow-section-head">
            <div>
              <h3>
                <FileText />
                1. Thông tin định danh mẫu trình ký
              </h3>
              <p>Tên hiển thị cho nhân viên khi chọn lập hồ sơ mới và phân loại nghiệp vụ.</p>
            </div>
          </header>

          <div className="workflow-form-grid">
            <label className="workflow-field">
              <span>Tên quy trình mẫu *</span>
              <input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Ví dụ: Đề nghị thanh toán nhà cung cấp"
              />
            </label>

            <div className="workflow-field">
              <span>Nhóm nghiệp vụ</span>
              <ErpSelect
                value={form.category}
                onChange={(value) => setForm({ ...form, category: value })}
                options={categoryOptions}
              />
            </div>

            <div className="workflow-field">
              <div className="workflow-field-inline-head">
                <span>Mã quy trình</span>
                <label className="workflow-inline-toggle">
                  <input
                    type="checkbox"
                    checked={customCode}
                    onChange={(event) => {
                      const enabled = event.target.checked;
                      setCustomCode(enabled);
                      if (!enabled) setForm((current) => ({ ...current, code: template?.code ?? '' }));
                    }}
                  />
                  <span>Tự đặt mã</span>
                </label>
              </div>
              {customCode ? (
                <input
                  className="mono"
                  required
                  pattern="[A-Z][A-Z0-9_]{2,63}"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                    }))
                  }
                  placeholder="DE_NGHI_THANH_TOAN"
                />
              ) : (
                <div className="workflow-auto-code">
                  {template ? (
                    <>
                      Mã hiện hành: <code>{template.code}</code> · Phiên bản v{template.version}
                    </>
                  ) : (
                    'Tự động cấp mã chuẩn (TRINH_KY_XXXXXX) khi lưu.'
                  )}
                </div>
              )}
            </div>

            <label className="workflow-field">
              <span>Tiêu đề bản in PDF dự phòng *</span>
              <input
                required
                value={form.pdfTitle}
                onChange={(event) => setForm({ ...form, pdfTitle: event.target.value })}
              />
            </label>

            <label className="workflow-field wide">
              <span>Mô tả hướng dẫn cho người lập hồ sơ</span>
              <input
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder="Ví dụ: Áp dụng cho các khoản thanh toán hợp đồng, hóa đơn GTGT trên 5 triệu đồng…"
              />
            </label>
          </div>
        </section>

        {/* 2. Luồng các bước phê duyệt */}
        <section className="workflow-designer-card">
          <header className="workflow-section-head">
            <div>
              <h3>
                <BadgeCheck />
                2. Luồng các bước trình ký & phê duyệt
              </h3>
              <p>
                Kéo thả hoặc bấm nút lên/xuống để điều chỉnh thứ tự trình ký. Người lập hồ sơ sẽ chọn đích danh người duyệt ở từng bước.
              </p>
            </div>
            <button
              type="button"
              className="nova-button secondary compact"
              onClick={() =>
                setSteps((current) => [
                  ...current,
                  { key: crypto.randomUUID(), name: '', dueHours: 24 },
                ])
              }
            >
              <Plus />
              Thêm bước duyệt
            </button>
          </header>

          <div className="workflow-tag-bar" aria-label="Mã chữ ký chung trong Word">
            <span>Mã chèn nhanh vào Word:</span>
            {[
              { tag: '{{SIGNATURE_REQUESTER}}', desc: 'Chữ ký người lập' },
              { tag: '{{DATE}}', desc: 'Ngày lập đơn' },
              { tag: '{{LOCATION}}', desc: 'Địa điểm' },
            ].map((item) => (
              <button
                key={item.tag}
                type="button"
                className={`workflow-copy-chip ${copiedCode === item.tag ? 'copied' : ''}`}
                onClick={() => copyTag(item.tag)}
              >
                {copiedCode === item.tag ? <Check /> : <Copy />}
                <code>{item.tag}</code>
                <small>{copiedCode === item.tag ? 'Đã chép' : item.desc}</small>
              </button>
            ))}
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => drag(event, 'steps')}
          >
            <SortableContext
              items={steps.map((row) => row.key)}
              strategy={verticalListSortingStrategy}
            >
              <div className="workflow-steps-builder">
                {steps.map((row, index) => {
                  const sigTag = `{{SIGNATURE_${index + 1}}}`;
                  return (
                    <SortableRow key={row.key} id={row.key} label={`bước ${index + 1}`}>
                      <div className="workflow-step-builder-grid">
                        <div className="workflow-step-index">
                          <span>Bước {index + 1}</span>
                        </div>

                        <label className="workflow-field">
                          <span>Tên cấp / vai trò xét duyệt *</span>
                          <input
                            required
                            value={row.name}
                            onChange={(event) => updateStep(row.key, { name: event.target.value })}
                            placeholder={
                              index === 0
                                ? 'Ví dụ: Trưởng bộ phận duyệt'
                                : index === 1
                                  ? 'Ví dụ: Kế toán trưởng kiểm tra'
                                  : 'Ví dụ: Ban Giám đốc phê duyệt'
                            }
                          />
                        </label>

                        <div className="workflow-field">
                          <span>Hạn xử lý (giờ)</span>
                          <div className="workflow-sla-control">
                            <input
                              type="number"
                              min={1}
                              max={720}
                              value={row.dueHours}
                              onChange={(event) =>
                                updateStep(row.key, {
                                  dueHours: Math.max(1, Number(event.target.value) || 1),
                                })
                              }
                            />
                            <div className="workflow-sla-presets">
                              {SLA_PRESETS.map((preset) => (
                                <button
                                  key={preset.hours}
                                  type="button"
                                  className={row.dueHours === preset.hours ? 'active' : ''}
                                  onClick={() => updateStep(row.key, { dueHours: preset.hours })}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="workflow-row-controls">
                          <button
                            type="button"
                            className="workflow-icon-btn"
                            disabled={index === 0}
                            aria-label={`Đưa bước ${index + 1} lên trên`}
                            title="Đưa lên trước"
                            onClick={() => moveStep(index, -1)}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            type="button"
                            className="workflow-icon-btn"
                            disabled={index === steps.length - 1}
                            aria-label={`Đưa bước ${index + 1} xuống dưới`}
                            title="Đưa xuống sau"
                            onClick={() => moveStep(index, 1)}
                          >
                            <ArrowDown />
                          </button>
                          <button
                            type="button"
                            className="workflow-icon-btn danger"
                            disabled={steps.length === 1}
                            aria-label={`Xóa bước ${index + 1}`}
                            title="Xóa bước này"
                            onClick={() =>
                              setSteps((current) => current.filter((item) => item.key !== row.key))
                            }
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>

                      <div className="workflow-step-sig-row">
                        <button
                          type="button"
                          className={`workflow-copy-chip ${copiedCode === sigTag ? 'copied' : ''}`}
                          aria-label={`Sao chép mã chữ ký bước ${index + 1}`}
                          onClick={() => copyTag(sigTag)}
                        >
                          <Signature />
                          <code>{sigTag}</code>
                          <small>
                            {copiedCode === sigTag
                              ? 'Đã sao chép!'
                              : `Đặt vào ô ký Bước ${index + 1} trong Word`}
                          </small>
                        </button>
                      </div>
                    </SortableRow>
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>
        </section>

        {/* 3. Trường dữ liệu động */}
        <section className="workflow-designer-card">
          <header className="workflow-section-head">
            <div>
              <h3>
                <Hash />
                3. Trường dữ liệu điền vào biểu mẫu Word
              </h3>
              <p>
                Khai báo các ô thông tin người trình cần điền (số tiền, số hợp đồng, ngày…) để tự động điền vào mẫu DOCX.
              </p>
            </div>
            <button
              type="button"
              className="nova-button secondary compact"
              onClick={() => {
                let n = fields.length + 1;
                while (fields.some((row) => row.code === `FIELD_${String(n).padStart(2, '0')}`)) {
                  n += 1;
                }
                setFields((current) => [
                  ...current,
                  {
                    key: crypto.randomUUID(),
                    code: `FIELD_${String(n).padStart(2, '0')}`,
                    label: '',
                    type: 'TEXT',
                    required: false,
                  },
                ]);
              }}
            >
              <Plus />
              Thêm trường dữ liệu
            </button>
          </header>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => drag(event, 'fields')}
          >
            <SortableContext
              items={fields.map((row) => row.key)}
              strategy={verticalListSortingStrategy}
            >
              <div className="workflow-steps-builder">
                {fields.map((row, index) => {
                  const placeholderTag = `{{${row.type === 'BOOLEAN' ? `CHECK:${row.code}` : row.code}}}`;
                  return (
                    <SortableRow key={row.key} id={row.key} label={`trường ${row.code}`}>
                      <div className="workflow-field-builder-grid">
                        <label className="workflow-field">
                          <span>Tên hiển thị *</span>
                          <input
                            required
                            value={row.label}
                            onChange={(event) =>
                              updateField(row.key, { label: event.target.value })
                            }
                            placeholder="Ví dụ: Tổng số tiền đề nghị"
                          />
                        </label>

                        <label className="workflow-field">
                          <span>Mã Word *</span>
                          <input
                            className="mono"
                            required
                            pattern="[A-Z][A-Z0-9_]{1,63}"
                            value={row.code}
                            onChange={(event) =>
                              updateField(row.key, {
                                code: event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
                              })
                            }
                          />
                        </label>

                        <div className="workflow-field">
                          <span>Kiểu dữ liệu</span>
                          <ErpSelect
                            value={row.type}
                            onChange={(value) =>
                              updateField(row.key, {
                                type: value as WorkflowFieldInput['type'],
                              })
                            }
                            options={fieldTypes}
                          />
                        </div>

                        <div className="workflow-row-controls">
                          <button
                            type="button"
                            className="workflow-icon-btn"
                            disabled={index === 0}
                            aria-label="Đưa trường lên"
                            onClick={() => moveField(index, -1)}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            type="button"
                            className="workflow-icon-btn"
                            disabled={index === fields.length - 1}
                            aria-label="Đưa trường xuống"
                            onClick={() => moveField(index, 1)}
                          >
                            <ArrowDown />
                          </button>
                          <button
                            type="button"
                            className="workflow-icon-btn danger"
                            aria-label={`Xóa trường ${row.code}`}
                            onClick={() =>
                              setFields((current) => current.filter((item) => item.key !== row.key))
                            }
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>

                      <div className="workflow-step-sig-row">
                        <button
                          type="button"
                          className={`workflow-copy-chip ${copiedCode === placeholderTag ? 'copied' : ''}`}
                          onClick={() => copyTag(placeholderTag)}
                        >
                          {copiedCode === placeholderTag ? <Check /> : <Copy />}
                          <code>{placeholderTag}</code>
                          <small>{copiedCode === placeholderTag ? 'Đã chép!' : 'Chép mã'}</small>
                        </button>

                        <label className="workflow-inline-toggle">
                          <input
                            type="checkbox"
                            checked={row.required}
                            onChange={(event) =>
                              updateField(row.key, { required: event.target.checked })
                            }
                          />
                          <span>Bắt buộc nhập</span>
                        </label>
                      </div>

                      {row.type === 'WORDS' && (
                        <div className="workflow-words-subgrid">
                          <div className="workflow-field">
                            <span>Đọc tự động từ trường số</span>
                            <ErpSelect
                              value={row.sourceCode ?? ''}
                              onChange={(value) => updateField(row.key, { sourceCode: value })}
                              options={fields
                                .filter(
                                  (item) =>
                                    item.key !== row.key &&
                                    ['NUMBER', 'MONEY'].includes(item.type),
                                )
                                .map((item) => ({
                                  value: item.code,
                                  label: `${item.label || item.code} (${item.code})`,
                                }))}
                              placeholder="Chọn trường số / số tiền nguồn"
                            />
                          </div>
                          <label className="workflow-field">
                            <span>Đơn vị đọc kèm sau số</span>
                            <input
                              maxLength={40}
                              value={row.suffix ?? 'đồng'}
                              onChange={(event) =>
                                updateField(row.key, { suffix: event.target.value })
                              }
                              placeholder="đồng chẵn"
                            />
                          </label>
                        </div>
                      )}
                    </SortableRow>
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>

          {!fields.length && (
            <p className="workflow-empty-hint">
              Chưa khai báo trường riêng — mẫu vẫn tự động nhận các mã mặc định như{' '}
              <code>{'{{TITLE}}'}</code>, <code>{'{{DESCRIPTION}}'}</code>,{' '}
              <code>{'{{REQUESTER}}'}</code>, <code>{'{{DEPARTMENT}}'}</code>,{' '}
              <code>{'{{POSITION}}'}</code>, <code>{'{{DATE}}'}</code>.
            </p>
          )}

          <details className="workflow-help-disclosure">
            <summary>
              <HelpCircle />
              <span>Xem hướng dẫn đặt mã ô tích chọn & thông tin nhân sự tự động</span>
            </summary>
            <p>
              • Với trường <b>Ô tích chọn</b>, đặt <code>{'{{CHECK:MA}}'}</code> tại ô &ldquo;Có&rdquo; và{' '}
              <code>{'{{CHECK_NOT:MA}}'}</code> tại ô &ldquo;Không&rdquo; trong Word.
              <br />• Nếu tạo trường có mã <code>DEPARTMENT</code> hoặc <code>POSITION</code>, hệ thống tự điền Phòng ban & Chức danh từ hồ sơ nhân sự khi người lập để trống.
            </p>
          </details>
        </section>

        {/* 4. Bảng dữ liệu lặp dòng trong Word */}
        <section className="workflow-designer-card">
          <header className="workflow-section-head">
            <div>
              <h3>
                <Table2 />
                4. Bảng kê chi tiết nhiều dòng trong Word
              </h3>
              <p>
                Dùng cho bảng kê hạng mục thanh toán, vật tư, chi phí… Đặt mã <code>ROW</code> trên 1 dòng mẫu của bảng Word để tự nhân bản dòng.
              </p>
            </div>
            <button
              type="button"
              className="nova-button secondary compact"
              onClick={() => {
                let n = tables.length + 1;
                while (tables.some((table) => table.code === `TABLE_${n}`)) n += 1;
                setTables((current) => [
                  ...current,
                  {
                    code: `TABLE_${n}`,
                    label: 'Bảng kê chi tiết',
                    columns: [{ code: 'ITEM', label: 'Nội dung hạng mục', type: 'TEXT', required: true }],
                    quantityCode: null,
                    unitPriceCode: null,
                    vatRate: 0,
                  },
                ]);
              }}
            >
              <Plus />
              Thêm bảng kê
            </button>
          </header>

          {tables.length > 0 ? (
            <div className="workflow-tables-stack">
              {tables.map((table) => (
                <article key={table.code} className="workflow-table-card">
                  <div className="workflow-table-card-head">
                    <label className="workflow-field">
                      <span>Tên bảng kê *</span>
                      <input
                        required
                        value={table.label}
                        onChange={(event) => updateTable(table.code, { label: event.target.value })}
                      />
                    </label>
                    <label className="workflow-field">
                      <span>Mã bảng *</span>
                      <input
                        className="mono"
                        required
                        pattern="[A-Z][A-Z0-9_]{1,63}"
                        value={table.code}
                        onChange={(event) =>
                          setTables((current) =>
                            current.map((item) =>
                              item === table
                                ? {
                                    ...item,
                                    code: event.target.value
                                      .toUpperCase()
                                      .replace(/[^A-Z0-9_]/g, ''),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="nova-button secondary compact danger-text"
                      onClick={() =>
                        setTables((current) => current.filter((item) => item !== table))
                      }
                    >
                      <Trash2 />
                      Xóa bảng
                    </button>
                  </div>

                  <div className="workflow-columns-list">
                    {table.columns.map((column, index) => {
                      const colTag = `{{ROW:${table.code}:${column.code}}}`;
                      return (
                        <div key={index} className="workflow-column-row">
                          <label className="workflow-field">
                            <span>Tên cột</span>
                            <input
                              required
                              value={column.label}
                              onChange={(event) =>
                                updateTable(table.code, {
                                  columns: table.columns.map((item, i) =>
                                    i === index ? { ...item, label: event.target.value } : item,
                                  ),
                                })
                              }
                            />
                          </label>
                          <label className="workflow-field">
                            <span>Mã cột</span>
                            <input
                              className="mono"
                              required
                              pattern="[A-Z][A-Z0-9_]{1,63}"
                              value={column.code}
                              onChange={(event) =>
                                updateTable(table.code, {
                                  columns: table.columns.map((item, i) =>
                                    i === index
                                      ? {
                                          ...item,
                                          code: event.target.value
                                            .toUpperCase()
                                            .replace(/[^A-Z0-9_]/g, ''),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                          </label>
                          <div className="workflow-field">
                            <span>Định dạng</span>
                            <ErpSelect
                              value={column.type}
                              onChange={(value) =>
                                updateTable(table.code, {
                                  columns: table.columns.map((item, i) =>
                                    i === index
                                      ? { ...item, type: value as typeof item.type }
                                      : item,
                                  ),
                                })
                              }
                              options={columnTypes}
                            />
                          </div>
                          <button
                            type="button"
                            className="workflow-icon-btn danger"
                            aria-label={`Xóa cột ${column.label}`}
                            disabled={table.columns.length === 1}
                            onClick={() =>
                              updateTable(table.code, {
                                columns: table.columns.filter((_, i) => i !== index),
                              })
                            }
                          >
                            <Trash2 />
                          </button>
                          <div className="workflow-column-meta">
                            <label className="workflow-inline-toggle">
                              <input
                                type="checkbox"
                                checked={column.required}
                                onChange={(event) =>
                                  updateTable(table.code, {
                                    columns: table.columns.map((item, i) =>
                                      i === index
                                        ? { ...item, required: event.target.checked }
                                        : item,
                                    ),
                                  })
                                }
                              />
                              <span>Bắt buộc</span>
                            </label>
                            <button
                              type="button"
                              className={`workflow-copy-chip ${copiedCode === colTag ? 'copied' : ''}`}
                              onClick={() => copyTag(colTag)}
                            >
                              {copiedCode === colTag ? <Check /> : <Copy />}
                              <code>{colTag}</code>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="nova-button secondary compact"
                    onClick={() => {
                      let n = table.columns.length + 1;
                      while (table.columns.some((column) => column.code === `COL_${n}`)) n += 1;
                      updateTable(table.code, {
                        columns: [
                          ...table.columns,
                          { code: `COL_${n}`, label: 'Cột mới', type: 'TEXT', required: false },
                        ],
                      });
                    }}
                  >
                    <Plus />
                    Thêm cột
                  </button>

                  <div className="workflow-table-formula-grid">
                    <div className="workflow-field">
                      <span>Cột số lượng (tự nhân thành tiền)</span>
                      <ErpSelect
                        value={table.quantityCode ?? ''}
                        onChange={(value) =>
                          updateTable(table.code, {
                            quantityCode: value || null,
                            unitPriceCode: value ? table.unitPriceCode : null,
                          })
                        }
                        options={[
                          { value: '', label: 'Không tự tính tổng' },
                          ...table.columns
                            .filter((c) => c.type !== 'TEXT')
                            .map((c) => ({ value: c.code, label: c.label })),
                        ]}
                      />
                    </div>
                    <div className="workflow-field">
                      <span>Cột đơn giá</span>
                      <ErpSelect
                        value={table.unitPriceCode ?? ''}
                        onChange={(value) =>
                          updateTable(table.code, {
                            unitPriceCode: value || null,
                            quantityCode: value ? table.quantityCode : null,
                          })
                        }
                        options={[
                          { value: '', label: 'Không tự tính tổng' },
                          ...table.columns
                            .filter((c) => c.type !== 'TEXT')
                            .map((c) => ({ value: c.code, label: c.label })),
                        ]}
                      />
                    </div>
                    <label className="workflow-field">
                      <span>Thuế VAT (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={table.vatRate}
                        onChange={(event) =>
                          updateTable(table.code, { vatRate: Number(event.target.value) })
                        }
                      />
                    </label>
                  </div>

                  <div className="workflow-tag-bar">
                    <span>Mã tổng bảng:</span>
                    {[
                      `{{ROW:${table.code}:INDEX}}`,
                      `{{TABLE_TOTAL:${table.code}}}`,
                      `{{TABLE_TOTAL_WORDS:${table.code}}}`,
                    ].map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`workflow-copy-chip ${copiedCode === tag ? 'copied' : ''}`}
                        onClick={() => copyTag(tag)}
                      >
                        {copiedCode === tag ? <Check /> : <Copy />}
                        <code>{tag}</code>
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="workflow-empty-hint">
              Chưa có bảng kê lặp dòng. Bấm &ldquo;Thêm bảng kê&rdquo; nếu mẫu Word có bảng danh mục hàng hóa / chi phí.
            </p>
          )}
        </section>

        {/* 5. File Word & PDF dự phòng */}
        <section className="workflow-designer-card">
          <div className="workflow-docx-grid">
            <div className="workflow-docx-upload">
              <h3>
                <Upload />
                5. Biểu mẫu Word chuẩn (.docx)
              </h3>
              <p>
                Có thể tải Word đã gắn mã để tự điền dữ liệu, hoặc dùng file Word thuần rồi đặt chữ ký trực tiếp trên trang xem trước. Nếu dùng mã chữ ký, đặt mỗi mã trên một dòng riêng tại ô ký tương ứng.
              </p>

              <label className="workflow-file-dropzone">
                <Upload />
                <div>
                  <strong>
                    {documentFile
                      ? `Đã chọn: ${documentFile.name}`
                      : template?.docxName
                        ? `Đang dùng: ${template.docxName} (bấm để thay file mới)`
                        : 'Chọn file biểu mẫu Word (.docx)'}
                  </strong>
                  <small>Hỗ trợ định dạng chuẩn Microsoft Word .docx</small>
                </div>
                <input
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)}
                />
              </label>

              {template?.docxName && (
                <button
                  type="button"
                  className="nova-button secondary compact"
                  onClick={() => void downloadWord()}
                >
                  <FileText />
                  Tải về file mẫu hiện tại ({template.docxName})
                </button>
              )}
            </div>

            <label className="workflow-field">
              <span>Nội dung mẫu PDF dự phòng (khi không gắn file Word) *</span>
              <textarea
                className="mono"
                rows={5}
                required
                value={form.pdfBody}
                onChange={(event) => setForm({ ...form, pdfBody: event.target.value })}
              />
              <small>
                Hệ thống dùng bố cục văn bản này nếu mẫu chưa tải lên file DOCX.
              </small>
            </label>
          </div>
        </section>

        <div className="workflow-designer-sticky-save">
          <span>
            Lưu thay đổi sẽ tạo phiên bản mới cho các hồ sơ lập sau này; hồ sơ cũ vẫn giữ nguyên biểu mẫu lúc trình.
          </span>
          <div>
            <button type="button" className="nova-button secondary" onClick={onClose}>
              Hủy bỏ
            </button>
            <button type="submit" className="nova-button primary" disabled={saving}>
              <Save />
              {saving ? 'Đang lưu quy trình…' : 'Lưu mẫu quy trình'}
            </button>
          </div>
        </div>
      </form>

      {previewOpen && (
        <WorkflowTemplatePreview
          form={form}
          steps={steps}
          fields={fields}
          tables={tables}
          docxName={documentFile?.name ?? template?.docxName ?? null}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </section>
  );
}

function WorkflowTemplatePreview({
  form,
  steps,
  fields,
  tables,
  docxName,
  onClose,
}: {
  form: WorkflowTemplateInput;
  steps: StepRow[];
  fields: FieldRow[];
  tables: WorkflowTableInput[];
  docxName: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const today = new Date();
  const samples = new Map<string, string>([
    ['TITLE', form.name || 'Mẫu hồ sơ trình ký'],
    ['DESCRIPTION', 'Nội dung diễn giải minh họa cho hồ sơ trình ký.'],
    ['REQUESTER', 'Nguyễn Văn An'],
    ['DATE', `ngày ${today.getDate()} tháng ${today.getMonth() + 1} năm ${today.getFullYear()}`],
    ['STATUS', 'Đang trình duyệt'],
    ['LOCATION', 'TP. Hồ Chí Minh'],
    [
      'STEPS',
      steps
        .map((step, index) => `${index + 1}. ${step.name || 'Bước phê duyệt'} — Người duyệt ví dụ`)
        .join('\n'),
    ],
    ['SIGNATURE_REQUESTER', '[Ảnh chữ ký người lập]'],
  ]);

  steps.forEach((_step, index) =>
    samples.set(`SIGNATURE_${index + 1}`, `[Ảnh chữ ký người duyệt Bước ${index + 1}]`),
  );

  fields.forEach((field) => {
    const sample =
      field.type === 'MONEY'
        ? '125.000.000'
        : field.type === 'NUMBER'
          ? '3'
          : field.type === 'DATE'
            ? 'ngày 25 tháng 11 năm 2026'
            : field.type === 'BOOLEAN'
              ? 'true'
              : field.type === 'WORDS'
                ? 'Một trăm hai mươi lăm triệu đồng chẵn'
                : `Ví dụ: ${field.label || field.code}`;
    samples.set(field.code.toUpperCase(), sample);
    if (field.type === 'BOOLEAN') {
      samples.set(`CHECK:${field.code.toUpperCase()}`, '☑');
      samples.set(`CHECK_NOT:${field.code.toUpperCase()}`, '☐');
    }
  });

  tables.forEach((table) => {
    samples.set(`ROW:${table.code.toUpperCase()}:INDEX`, '1');
    table.columns.forEach((column) =>
      samples.set(
        `ROW:${table.code.toUpperCase()}:${column.code.toUpperCase()}`,
        column.type === 'MONEY'
          ? '125.000.000'
          : column.type === 'NUMBER'
            ? '3'
            : `Ví dụ: ${column.label}`,
      ),
    );
    if (table.quantityCode && table.unitPriceCode) {
      samples.set(`TABLE_SUBTOTAL:${table.code.toUpperCase()}`, '375.000.000');
      samples.set(`TABLE_TOTAL:${table.code.toUpperCase()}`, '393.750.000');
      samples.set(
        `TABLE_TOTAL_WORDS:${table.code.toUpperCase()}`,
        'Ba trăm chín mươi ba triệu bảy trăm năm mươi nghìn đồng',
      );
    }
  });

  const exampleBody = (form.pdfBody || '{{TITLE}}\n{{DESCRIPTION}}').replace(
    /\{\{([^{}]{1,80})\}\}/g,
    (_match, key: string) => samples.get(key.toUpperCase()) ?? `[Chưa khai báo: ${key}]`,
  );

  return createPortal(
    <div
      className="workflow-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="workflow-template-preview-title"
        className="workflow-template-preview-dialog"
      >
        <header className="workflow-word-header">
          <div className="workflow-word-title-wrap">
            <span className="workflow-word-icon" aria-hidden="true">
              <Eye />
            </span>
            <div className="workflow-word-meta">
              <div className="workflow-word-eyebrow">
                <span>XEM THỬ BIỂU MẪU & MÃ TRƯỜNG</span>
              </div>
              <h2 id="workflow-template-preview-title">{form.name || 'Mẫu quy trình mới'}</h2>
              <p>
                {docxName
                  ? `Đang gắn file Word: ${docxName}`
                  : 'Đang dùng bố cục PDF dự phòng (chưa gắn file DOCX)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng xem thử"
            className="workflow-dialog-close"
            onClick={onClose}
          >
            <X />
          </button>
        </header>

        <div className="workflow-template-preview-body">
          <section className="workflow-preview-pane">
            <h3>Luồng người lập điền & chọn người duyệt</h3>
            <div className="workflow-preview-list">
              <div className="workflow-preview-item">
                <small>Tên hồ sơ</small>
                <b>Ví dụ: {form.name || 'Đề nghị thanh toán'}</b>
              </div>
              <div className="workflow-preview-item">
                <small>Luồng ký duyệt ({steps.length} bước)</small>
                <ol className="workflow-mini-steps">
                  {steps.map((step, idx) => (
                    <li key={step.key}>
                      <span>{idx + 1}</span>
                      <b>{step.name || `Bước ${idx + 1}`}</b>
                      <em>Hạn {step.dueHours}h</em>
                    </li>
                  ))}
                </ol>
              </div>
              {fields.map((field) => (
                <div key={field.key} className="workflow-preview-item">
                  <small>
                    {field.label || field.code}
                    {field.required ? ' *' : ''}
                  </small>
                  <b>{samples.get(field.code.toUpperCase())}</b>
                  <code>
                    {'{{' + (field.type === 'BOOLEAN' ? `CHECK:${field.code}` : field.code) + '}}'}
                  </code>
                </div>
              ))}
            </div>
          </section>

          <section className="workflow-preview-pane">
            <h3>{docxName ? 'Bảng ánh xạ mã nhận dữ liệu trong Word' : 'Bản xem thử PDF dự phòng'}</h3>
            {docxName ? (
              <dl className="workflow-preview-map">
                {Array.from(samples.entries()).map(([code, value]) => (
                  <div key={code}>
                    <dt>
                      <code>{'{{' + code + '}}'}</code>
                    </dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <pre className="workflow-preview-paper">{exampleBody}</pre>
            )}
          </section>
        </div>

        <footer className="workflow-word-footer readonly">
          <span className="workflow-readonly-status">
            Mã <code>{'{{SIGNATURE_...}}'}</code> chèn ảnh và tên người duyệt tại chỗ; nếu không dùng mã, người duyệt có thể đặt ảnh chữ ký trực tiếp trên trang xem trước.
          </span>
          <div className="workflow-word-actions">
            <button type="button" className="nova-button primary" onClick={onClose}>
              Đã hiểu & Đóng
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
