'use client';

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSignature,
  Lock,
  Minus,
  Move,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CustomDocumentViewer from '@/components/ui/custom-document-viewer';
import type { ApiRequestOptions } from '@/lib/api/client';
import {
  workflowAction,
  type WorkflowCase,
  type WorkflowSignaturePlacement,
} from '../api/workflow-api';

type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
type DownloadFn = (path: string) => Promise<Blob>;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatVietnameseDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

/**
 * Converts white/near-white paper background in uploaded signature photos (JPEG/PNG)
 * into clean transparent ink and trims excess blank margins so stamped signatures
 * never cover underlying text, lines, or red stamps.
 */
export async function normalizeSignatureImageFile(file: File): Promise<File> {
  if (typeof window === 'undefined') return file;
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const i = (y * w + x) * 4;
            const a = data[i + 3];
            if (a < 12) {
              data[i + 3] = 0;
              continue;
            }
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);

            // Paper white -> transparent; soft edge feathering so ink strokes stay smooth
            if (lum > 240 && chroma < 24) {
              data[i + 3] = 0;
              continue;
            }
            if (lum > 214 && chroma < 30) {
              const fade = clamp((240 - lum) / 26, 0, 1);
              data[i + 3] = Math.round(a * fade);
            }

            if (data[i + 3] > 20) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);

        // Trim excessive blank margins while keeping a neat 10px breathing pad
        let outCanvas = canvas;
        if (maxX >= minX && maxY >= minY) {
          const pad = 10;
          const cropX = Math.max(0, minX - pad);
          const cropY = Math.max(0, minY - pad);
          const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
          const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);
          if (cropW >= 24 && cropH >= 16) {
            const trimmed = document.createElement('canvas');
            trimmed.width = cropW;
            trimmed.height = cropH;
            const tCtx = trimmed.getContext('2d');
            if (tCtx) {
              tCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
              outCanvas = trimmed;
            }
          }
        }

        outCanvas.toBlob((blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'signature';
          resolve(new File([blob], `${baseName}.png`, { type: 'image/png' }));
        }, 'image/png');
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function computeProportionalBox(
  desiredWidthNorm: number,
  pageWidthPx: number,
  pageHeightPx: number,
  sigNaturalW: number,
  sigNaturalH: number,
): { width: number; height: number } {
  const safePageW = Math.max(1, pageWidthPx);
  const safePageH = Math.max(1, pageHeightPx);
  const safeSigW = Math.max(1, sigNaturalW);
  const safeSigH = Math.max(1, sigNaturalH);

  let width = clamp(desiredWidthNorm, 0.11, 0.42);
  let height = width * (safePageW / safePageH) * (safeSigH / safeSigW);

  const maxHeightNorm = 0.22;
  if (height > maxHeightNorm) {
    height = maxHeightNorm;
    width = clamp(height * (safePageH / safePageW) * (safeSigW / safeSigH), 0.08, 0.42);
  }

  return { width, height };
}

const statusLabel: Record<string, string> = {
  DRAFT: 'Bản nháp',
  IN_PROGRESS: 'Đang trình duyệt',
  APPROVED: 'Đã duyệt hoàn tất',
  REJECTED: 'Đã trả lại',
  CANCELLED: 'Đã hủy',
};

export default function WorkflowWordPreviewDialog({
  caseData,
  request,
  download,
  canDecide,
  signerName,
  signatureConfigured: initialSignatureConfigured,
  onSignatureUpload,
  onClose,
  onResult,
}: {
  caseData: WorkflowCase;
  request: Request;
  download: DownloadFn;
  canDecide: boolean;
  signerName?: string;
  signatureConfigured: boolean;
  onSignatureUpload: (file: File) => Promise<void>;
  onClose: () => void;
  onResult: (updated: WorkflowCase) => void;
}) {
  const previewKey = `${caseData.id}:${caseData.status}:${caseData.currentStep ?? 0}`;
  const [docState, setDocState] = useState<{
    key: string;
    blob: Blob | null;
    error: string;
  }>({ key: '', blob: null, error: '' });

  const [comment, setComment] = useState('');
  const [actionError, setActionError] = useState('');
  const [working, setWorking] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [uploadedSignatureReady, setUploadedSignatureReady] = useState(false);
  const [readerExpanded, setReaderExpanded] = useState(false);

  const [signatureImageUrl, setSignatureImageUrl] = useState('');
  const [loadedSignatureVersion, setLoadedSignatureVersion] = useState(-1);
  const [signatureImageSize, setSignatureImageSize] = useState({ width: 0, height: 0 });
  const [signatureImageVersion, setSignatureImageVersion] = useState(0);

  const [signaturePlacement, setSignaturePlacement] = useState<WorkflowSignaturePlacement | null>(
    null,
  );
  // Before submitting, the signature stays freely movable. It becomes fixed only after
  // "Duyệt và ký" succeeds, when the backend stamps it permanently into the PDF.
  const signatureLocked = working;
  const [placingSignature, setPlacingSignature] = useState(false);
  const [signatureCodeCopied, setSignatureCodeCopied] = useState(false);

  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const signatureDragRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const signatureConfigured = initialSignatureConfigured || uploadedSignatureReady;
  const loading = docState.key !== previewKey;
  const pdfBlob = docState.key === previewKey ? docState.blob : null;
  const fetchError = docState.key === previewKey ? docState.error : '';

  const activeStep = caseData.steps.find((step) => step.order === caseData.currentStep);
  const resolvedSignerName =
    signerName?.trim() || activeStep?.approverName?.trim() || 'Người phê duyệt';
  const signedDateLabel = useMemo(() => formatVietnameseDate(new Date()), []);

  const signatureMarker = `{{SIGNATURE_${activeStep?.order ?? 1}}}`;
  const activeSignatureImageUrl =
    loadedSignatureVersion === signatureImageVersion ? signatureImageUrl : '';

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (!canDecide || !signatureConfigured) {
      return () => {
        active = false;
      };
    }
    download('/api/workflows/signatures/me/image')
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSignatureImageUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [canDecide, signatureConfigured, signatureImageVersion, download, caseData.id]);

  // Strict scroll lock on host page + touch isolation outside custom document viewport
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const scrollY = window.scrollY;
    const root = document.documentElement;
    const body = document.body;

    const prevRootOverflow = root.style.overflow;
    const prevRootOverscroll = root.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;

    root.style.overflow = 'hidden';
    root.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    const backdrop = backdropRef.current;
    const preventOutsideTouchScroll = (event: TouchEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      if (target.closest('.doc-viewer-viewport') || target.closest('textarea')) {
        return;
      }
      if (event.cancelable) {
        event.preventDefault();
      }
    };

    backdrop?.addEventListener('touchmove', preventOutsideTouchScroll, { passive: false });
    closeBtnRef.current?.focus();

    return () => {
      backdrop?.removeEventListener('touchmove', preventOutsideTouchScroll);
      root.style.overflow = prevRootOverflow;
      root.style.overscrollBehavior = prevRootOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      window.scrollTo(0, scrollY);
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let active = true;

    download(`/api/workflows/${caseData.id}/pdf`)
      .then((blob) => {
        if (!active) return;
        setDocState({
          key: previewKey,
          blob: new Blob([blob], { type: 'application/pdf' }),
          error: '',
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setDocState({
          key: previewKey,
          blob: null,
          error: cause instanceof Error ? cause.message : 'Không mở được bản xem trước Word.',
        });
      });

    return () => {
      active = false;
    };
  }, [caseData.id, download, previewKey]);

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !working) {
      event.preventDefault();
      if (placingSignature) {
        setPlacingSignature(false);
        return;
      }
      if (readerExpanded) {
        setReaderExpanded(false);
        return;
      }
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const focusable = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href]',
      ),
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  async function handleDownloadPdf() {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setActionError('');
    try {
      const blob = pdfBlob ?? (await download(`/api/workflows/${caseData.id}/pdf`));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ho-so-${caseData.id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Không tải được file PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function decide(action: 'approve' | 'reject') {
    if (working || !canDecide || loading || !pdfBlob) return;
    if (action === 'approve' && !signatureConfigured) {
      setReaderExpanded(false);
      setActionError(
        'Vui lòng tải chữ ký cá nhân (PNG/JPEG) ở thanh bên trên trước khi ký duyệt hồ sơ Word.',
      );
      return;
    }
    if (action === 'reject' && !comment.trim()) {
      setReaderExpanded(false);
      setActionError('Vui lòng nhập lý do trả lại hồ sơ vào ô ý kiến để người trình chỉnh sửa.');
      setTimeout(() => commentRef.current?.focus(), 40);
      return;
    }
    setWorking(true);
    setActionError('');
    try {
      const updated = await workflowAction(
        request,
        caseData.id,
        action,
        comment.trim() || undefined,
        action === 'approve' ? signaturePlacement : null,
      );
      onResult(updated);
      onClose();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Không thể lưu quyết định.');
    } finally {
      setWorking(false);
    }
  }

  async function uploadSignature(file: File) {
    setUploadingSignature(true);
    setActionError('');
    try {
      const cleanPngFile = await normalizeSignatureImageFile(file);
      await onSignatureUpload(cleanPngFile);
      setUploadedSignatureReady(true);
      setSignatureImageVersion((version) => version + 1);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Không tải được chữ ký cá nhân.');
    } finally {
      setUploadingSignature(false);
    }
  }

  async function copySignatureCode() {
    try {
      await navigator.clipboard.writeText(signatureMarker);
      setSignatureCodeCopied(true);
      window.setTimeout(() => setSignatureCodeCopied(false), 1800);
    } catch {
      setActionError('Trình duyệt không cho phép sao chép mã chữ ký.');
    }
  }

  function resizePlacedSignature(deltaWidth: number, pageWidth: number, pageHeight: number) {
    setSignaturePlacement((current) => {
      if (!current || !signatureImageSize.width || !signatureImageSize.height) return current;
      const centerX = current.x + current.width / 2;
      const centerY = current.y + current.height / 2;
      const { width, height } = computeProportionalBox(
        current.width + deltaWidth,
        pageWidth,
        pageHeight,
        signatureImageSize.width,
        signatureImageSize.height,
      );
      return {
        page: current.page,
        width,
        height,
        x: clamp(centerX - width / 2, 0.01, Math.max(0.01, 0.99 - width)),
        y: clamp(centerY - height / 2, 0.01, Math.max(0.01, 0.95 - height)),
      };
    });
  }

  function renderSignatureOverlay(pageNumber: number, pageWidth: number, pageHeight: number) {
    if (
      !canDecide ||
      !activeSignatureImageUrl ||
      !signatureImageSize.width ||
      !signatureImageSize.height
    ) {
      return null;
    }

    const defaultBox = computeProportionalBox(
      0.21,
      pageWidth,
      pageHeight,
      signatureImageSize.width,
      signatureImageSize.height,
    );
    const selected = signaturePlacement?.page === pageNumber ? signaturePlacement : null;
    const nearTop = Boolean(selected && selected.y < 0.09);

    return (
      <div
        className={`workflow-signature-placement-layer${placingSignature ? ' is-placing' : ''}`}
        data-signature-interactive={placingSignature ? 'true' : undefined}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 14,
          pointerEvents: placingSignature ? 'auto' : 'none',
          cursor: placingSignature ? 'crosshair' : 'default',
        }}
        onPointerDown={(event) => {
          if (!placingSignature) return;
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;

          const currentWidthNorm = selected?.width ?? defaultBox.width;
          const box = computeProportionalBox(
            currentWidthNorm,
            pageWidth,
            pageHeight,
            signatureImageSize.width,
            signatureImageSize.height,
          );
          const x = clamp(
            (event.clientX - rect.left) / rect.width - box.width / 2,
            0.01,
            Math.max(0.01, 0.99 - box.width),
          );
          const y = clamp(
            (event.clientY - rect.top) / rect.height - box.height / 2,
            0.01,
            Math.max(0.01, 0.94 - box.height),
          );
          setSignaturePlacement({
            page: pageNumber,
            x,
            y,
            width: box.width,
            height: box.height,
          });
          setPlacingSignature(false);
        }}
      >
        {selected && (
          <div
            className={`workflow-signature-stamp${signatureLocked ? ' is-locked' : ' is-unlocked'}`}
            style={{
              left: `${selected.x * 100}%`,
              top: `${selected.y * 100}%`,
              width: `${selected.width * 100}%`,
              height: `${selected.height * 100}%`,
            }}
          >
            {/* Compact Pinned Control Pill — isolated from document scroll/zoom */}
            <div
              className={`workflow-signature-stamp-toolbar${nearTop ? ' is-below' : ''}`}
              data-signature-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="stamp-lock-btn unlocked" title="Kéo để di chuyển. Vị trí chỉ được gắn cố định sau khi bấm Duyệt và ký">
                {signatureLocked ? <Lock /> : <Move />}
                <span>{signatureLocked ? 'Đang gắn cố định…' : 'Kéo để di chuyển'}</span>
              </span>
              <button
                type="button"
                aria-label="Thu nhỏ chữ ký"
                title="Thu nhỏ chữ ký"
                onClick={() => resizePlacedSignature(-0.03, pageWidth, pageHeight)}
              >
                <Minus />
              </button>
              <button
                type="button"
                aria-label="Phóng to chữ ký"
                title="Phóng to chữ ký"
                onClick={() => resizePlacedSignature(0.03, pageWidth, pageHeight)}
              >
                <Plus />
              </button>
              <button
                type="button"
                className="danger"
                aria-label="Bỏ chữ ký đã đặt"
                title="Gỡ chữ ký khỏi trang"
                onClick={() => setSignaturePlacement(null)}
              >
                <Trash2 />
              </button>
            </div>

            {/* Signature Ink Area — pointer-events NONE when locked so it NEVER jumps on scroll/touch */}
            <div
              className="workflow-signature-ink-box"
              data-signature-interactive={!signatureLocked ? 'true' : undefined}
              style={{
                pointerEvents: signatureLocked ? 'none' : 'auto',
                touchAction: signatureLocked ? 'auto' : 'none',
                cursor: signatureLocked ? 'default' : 'grab',
              }}
              onPointerDown={(event) => {
                if (signatureLocked) return;
                event.preventDefault();
                event.stopPropagation();
                const sheetEl = event.currentTarget.closest('[data-page-number]');
                const rect = sheetEl?.getBoundingClientRect();
                if (!rect || rect.width <= 0 || rect.height <= 0) return;

                signatureDragRef.current = {
                  pointerId: event.pointerId,
                  offsetX: (event.clientX - rect.left) / rect.width - selected.x,
                  offsetY: (event.clientY - rect.top) / rect.height - selected.y,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (signatureLocked) return;
                const drag = signatureDragRef.current;
                const sheetEl = event.currentTarget.closest('[data-page-number]');
                const rect = sheetEl?.getBoundingClientRect();
                if (!drag || drag.pointerId !== event.pointerId || !rect) return;
                event.preventDefault();
                event.stopPropagation();

                const nextX = clamp(
                  (event.clientX - rect.left) / rect.width - drag.offsetX,
                  0.01,
                  Math.max(0.01, 0.99 - selected.width),
                );
                const nextY = clamp(
                  (event.clientY - rect.top) / rect.height - drag.offsetY,
                  0.01,
                  Math.max(0.01, 0.94 - selected.height),
                );
                setSignaturePlacement((current) =>
                  current?.page === pageNumber ? { ...current, x: nextX, y: nextY } : current,
                );
              }}
              onPointerUp={(event) => {
                if (signatureDragRef.current?.pointerId === event.pointerId) {
                  signatureDragRef.current = null;
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }
                }
              }}
              onPointerCancel={(event) => {
                signatureDragRef.current = null;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeSignatureImageUrl}
                alt="Chữ ký số gắn trên tài liệu"
                draggable={false}
              />
            </div>

            {/* Clean Digital Signature Caption directly under signature */}
            <div className="workflow-signature-caption" aria-hidden="true">
              <span>Chữ ký số: {resolvedSignerName}</span>
              <span>Ký ngày: {signedDateLabel}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  return createPortal(
    <div
      ref={backdropRef}
      className={`workflow-modal-backdrop${readerExpanded ? ' is-expanded' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) onClose();
      }}
    >
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workflow-word-preview-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`workflow-word-dialog${readerExpanded ? ' is-expanded' : ''}`}
      >
        <header className="workflow-word-header">
          <div className="workflow-word-title-wrap">
            <span className="workflow-word-icon" aria-hidden="true">
              <FileSignature />
            </span>
            <div className="workflow-word-meta">
              <div className="workflow-word-eyebrow">
                <span>TRÌNH ĐỌC & KÝ HỒ SƠ WORD</span>
                {activeStep && (
                  <em>
                    Bước {activeStep.order}/{caseData.steps.length}: {activeStep.name}
                  </em>
                )}
              </div>
              <h2 id="workflow-word-preview-title">{caseData.title}</h2>
              <p>
                {caseData.docxName ?? 'Biểu mẫu trình ký'} · Người trình:{' '}
                <b>{caseData.requesterName}</b>
              </p>
            </div>
          </div>

          <div className="workflow-word-header-actions">
            <button
              type="button"
              className="nova-button secondary compact"
              disabled={downloadingPdf || working}
              onClick={() => void handleDownloadPdf()}
            >
              <Download />
              <span>{downloadingPdf ? 'Đang tải…' : 'Tải PDF'}</span>
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label="Đóng xem trước"
              disabled={working}
              onClick={onClose}
              className="workflow-dialog-close"
            >
              <X />
            </button>
          </div>
        </header>

        {canDecide && !readerExpanded && (
          <div className={`workflow-signature-strip ${signatureConfigured ? 'ready' : 'missing'}`}>
            <div className="workflow-signature-copy">
              {signatureConfigured ? <CheckCircle2 /> : <AlertTriangle />}
              <span>
                {placingSignature
                  ? 'Chạm vào đúng vị trí ô ký trên trang tài liệu bên dưới.'
                  : signaturePlacement
                    ? `Chữ ký đang ở Trang ${signaturePlacement.page} — có thể kéo di chuyển tự do; vị trí chỉ gắn cố định sau khi bấm "Duyệt và ký".`
                    : signatureConfigured
                      ? 'Chữ ký số đã sẵn sàng. Bấm "Đặt chữ ký lên trang" để chấm cố định vị trí ký hoặc dùng mã trong mẫu Word.'
                      : 'Chưa có chữ ký cá nhân — vui lòng tải ảnh chữ ký (PNG/JPEG) trước khi ký duyệt.'}
              </span>
            </div>
            <button
              type="button"
              className="nova-button secondary compact"
              onClick={() => void copySignatureCode()}
            >
              <Copy />
              <span>{signatureCodeCopied ? 'Đã sao chép mã' : `Sao chép ${signatureMarker}`}</span>
            </button>
            <button
              type="button"
              className={`nova-button ${placingSignature ? 'primary' : 'secondary'} compact`}
              disabled={!activeSignatureImageUrl || working || loading}
              onClick={() => setPlacingSignature((placing) => !placing)}
            >
              <PenLine />
              <span>
                {placingSignature
                  ? 'Hủy chọn điểm ký'
                  : signaturePlacement
                    ? 'Chấm vị trí khác'
                    : 'Đặt chữ ký lên trang'}
              </span>
            </button>
            <label className="nova-button secondary compact workflow-upload-btn">
              <Upload />
              <span>
                {uploadingSignature
                  ? 'Đang tách nền…'
                  : signatureConfigured
                    ? 'Đổi chữ ký'
                    : 'Tải chữ ký'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                disabled={uploadingSignature || working}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadSignature(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        )}

        {signatureImageUrl && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={signatureImageUrl}
              alt=""
              className="sr-only"
              onLoad={(event) => {
                setSignatureImageSize({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                });
                setLoadedSignatureVersion(signatureImageVersion);
              }}
            />
          </>
        )}

        {actionError && (
          <div role="alert" className="workflow-word-alert">
            <AlertTriangle />
            <span>{actionError}</span>
          </div>
        )}

        <div className="workflow-word-canvas">
          {placingSignature && (
            <div className="workflow-placing-banner" role="status">
              <PenLine />
              <span>Chạm vào vị trí cần đặt chữ ký trên tài liệu</span>
              <button type="button" onClick={() => setPlacingSignature(false)}>
                Hủy
              </button>
            </div>
          )}

          <CustomDocumentViewer
            blob={pdfBlob}
            fileName={`${caseData.id}.pdf`}
            contentType="application/pdf"
            loading={loading}
            loadingLabel="Đang kết xuất tài liệu Word giữ nguyên bố cục & chữ ký…"
            error={fetchError}
            expanded={readerExpanded}
            onToggleExpanded={() => setReaderExpanded((prev) => !prev)}
            onDownload={() => void handleDownloadPdf()}
            pageOverlay={canDecide ? renderSignatureOverlay : undefined}
          />

          {readerExpanded && canDecide && (
            <div className="workflow-floating-sign-actions">
              <button
                type="button"
                className={`workflow-floating-sign-pill${placingSignature ? ' is-active' : ''}`}
                onClick={() => setPlacingSignature((placing) => !placing)}
                disabled={!activeSignatureImageUrl}
              >
                <PenLine />
                <span>
                  {placingSignature
                    ? 'Chạm vị trí ký…'
                    : signaturePlacement
                      ? 'Chấm lại chữ ký'
                      : 'Đặt chữ ký'}
                </span>
              </button>
              <button
                type="button"
                className="workflow-floating-sign-pill secondary"
                onClick={() => setReaderExpanded(false)}
              >
                <Check />
                <span>Khung ký duyệt</span>
              </button>
            </div>
          )}
        </div>

        {!readerExpanded &&
          (canDecide ? (
            <footer className="workflow-word-footer">
              <label className="workflow-word-comment">
                <span>
                  Ý kiến phê duyệt / lý do trả lại <em>(bắt buộc nếu trả lại)</em>
                </span>
                <textarea
                  ref={commentRef}
                  value={comment}
                  maxLength={2000}
                  rows={2}
                  disabled={working}
                  onChange={(event) => {
                    setComment(event.target.value);
                    if (actionError) setActionError('');
                  }}
                  placeholder="Nhập ghi chú phê duyệt hoặc nêu rõ nội dung cần chỉnh sửa nếu trả lại hồ sơ…"
                />
              </label>

              <div className="workflow-word-actions">
                <button
                  type="button"
                  className="nova-button secondary workflow-reject-btn"
                  disabled={working || loading || !pdfBlob}
                  onClick={() => void decide('reject')}
                >
                  <RotateCcw />
                  <span>{working ? 'Đang xử lý…' : 'Trả lại hồ sơ'}</span>
                </button>
                <button
                  type="button"
                  className="nova-button primary workflow-approve-btn"
                  disabled={working || loading || !pdfBlob}
                  onClick={() => void decide('approve')}
                >
                  <Check />
                  <span>{working ? 'Đang ký duyệt…' : 'Duyệt và ký'}</span>
                </button>
              </div>
            </footer>
          ) : (
            <footer className="workflow-word-footer readonly">
              <span className="workflow-readonly-status">
                Trạng thái hồ sơ: <b>{statusLabel[caseData.status] ?? caseData.status}</b>
              </span>
              <div className="workflow-word-actions">
                <button type="button" className="nova-button secondary" onClick={onClose}>
                  Đóng xem trước
                </button>
              </div>
            </footer>
          ))}
      </section>
    </div>,
    document.body,
  );
}
