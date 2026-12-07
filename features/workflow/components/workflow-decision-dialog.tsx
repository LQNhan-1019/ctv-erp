'use client';

import { AlertTriangle, Check, CheckCircle2, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ApiRequestOptions } from '@/lib/api/client';
import { workflowAction, type WorkflowCase } from '../api/workflow-api';

type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export default function WorkflowDecisionDialog({
  caseData,
  mode,
  request,
  onClose,
  onResult,
}: {
  caseData: WorkflowCase;
  mode: 'approve' | 'reject';
  request: Request;
  onClose: () => void;
  onResult: (updated: WorkflowCase) => void;
}) {
  const [comment, setComment] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WorkflowCase | null>(null);

  const panel = useRef<HTMLElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);

  const reject = mode === 'reject';
  const currentStep = caseData.steps.find((step) => step.order === caseData.currentStep);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (reject ? reason.current : cancel.current)?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [reject]);

  async function submit() {
    if (working || result) return;
    if (reject && !comment.trim()) {
      setError('Vui lòng nhập lý do trả lại hồ sơ để người trình nắm rõ nội dung cần chỉnh sửa.');
      reason.current?.focus();
      return;
    }
    setWorking(true);
    setError('');
    try {
      const updated = await workflowAction(
        request,
        caseData.id,
        mode,
        comment.trim() || undefined,
      );
      setResult(updated);
      onResult(updated);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Không thể xử lý quyết định. Vui lòng thử lại.',
      );
    } finally {
      setWorking(false);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !working) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const focusable = Array.from(
      panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled)'),
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  const title = result
    ? result.status === 'APPROVED'
      ? 'Hồ sơ đã duyệt hoàn tất'
      : reject
        ? 'Đã trả lại hồ sơ'
        : 'Đã duyệt bước hiện tại'
    : reject
      ? 'Xác nhận trả lại hồ sơ'
      : 'Xác nhận phê duyệt';
  const next = result?.steps.find((step) => step.status === 'PENDING');

  return createPortal(
    <div
      className="workflow-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) onClose();
      }}
    >
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workflow-decision-title"
        aria-describedby="workflow-decision-description"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="workflow-decision-dialog"
      >
        <header className="workflow-decision-header">
          <span className={`workflow-decision-badge ${reject && !result ? 'danger' : 'success'}`}>
            {result ? <CheckCircle2 /> : reject ? <RotateCcw /> : <Check />}
          </span>
          <div className="workflow-decision-heading">
            <p>QUY TRÌNH TRÌNH KÝ</p>
            <h2 id="workflow-decision-title">{title}</h2>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp thoại"
            disabled={working}
            onClick={onClose}
            className="workflow-dialog-close"
          >
            <X />
          </button>
        </header>

        <div className="workflow-decision-body">
          <p id="workflow-decision-description" className="workflow-decision-desc">
            {result
              ? result.status === 'APPROVED'
                ? 'Tất cả các bước phê duyệt đã hoàn tất. Người liên quan có thể tải PDF chính thức và xem lịch sử ký số.'
                : reject
                  ? 'Hồ sơ đã được chuyển trả về người trình kèm lý do chi tiết.'
                  : `Hồ sơ đã chuyển tiếp sang ${next?.approverName ?? 'người duyệt kế tiếp'}.`
              : reject
                ? 'Hồ sơ sẽ được trả về cho người lập để bổ sung hoặc điều chỉnh lại nội dung.'
                : 'Kiểm tra kỹ thông tin hồ sơ trước khi xác nhận. Quyết định của bạn sẽ được ghi nhận vào tiến trình ký duyệt.'}
          </p>

          <div className="workflow-decision-summary">
            <strong>{caseData.title}</strong>
            <span>Người trình: {caseData.requesterName}</span>
            {currentStep && (
              <em>
                Bước {currentStep.order}/{caseData.steps.length}: {currentStep.name}
              </em>
            )}
          </div>

          {!result && (
            <label className="workflow-decision-field">
              <span>{reject ? 'Lý do trả lại hồ sơ *' : 'Ý kiến phê duyệt (tùy chọn)'}</span>
              <textarea
                ref={reason}
                rows={3}
                maxLength={1000}
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value);
                  if (error) setError('');
                }}
                placeholder={
                  reject
                    ? 'Nêu rõ hạng mục, chứng từ hoặc số liệu cần người trình bổ sung…'
                    : 'Ghi chú thêm cho bước tiếp theo hoặc người theo dõi nếu cần…'
                }
              />
            </label>
          )}

          {error && (
            <div role="alert" className="workflow-word-alert">
              <AlertTriangle />
              <span>{error}</span>
            </div>
          )}
        </div>

        <footer className="workflow-decision-footer">
          {!result && (
            <button
              ref={cancel}
              type="button"
              disabled={working}
              onClick={onClose}
              className="nova-button secondary"
            >
              Hủy
            </button>
          )}
          <button
            type="button"
            disabled={working}
            onClick={result ? onClose : () => void submit()}
            className={`nova-button ${reject && !result ? 'secondary workflow-reject-btn' : 'primary'}`}
          >
            {reject && !result ? <RotateCcw /> : <Check />}
            <span>
              {working
                ? 'Đang xử lý…'
                : result
                  ? 'Hoàn tất & Đóng'
                  : reject
                    ? 'Xác nhận trả lại'
                    : 'Xác nhận phê duyệt'}
            </span>
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
