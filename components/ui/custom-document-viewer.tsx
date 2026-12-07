'use client';

import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RotateCw,
  Scan,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
  RenderTask,
} from 'pdfjs-dist';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

type DetectedKind = 'pdf' | 'docx' | 'image' | 'unsupported';

type PageDimension = {
  pageNumber: number;
  width: number;
  height: number;
};

export type CustomDocumentViewerProps = {
  blob: Blob | null;
  fileName?: string | null;
  contentType?: string | null;
  loading?: boolean;
  loadingLabel?: string;
  error?: string;
  emptyLabel?: string;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onDownload?: () => void;
  pageOverlay?: (pageNumber: number, width: number, height: number) => ReactNode;
};

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.2;
const ZOOM_STEP = 0.25;
const MAX_CANVAS_AREA = 12_500_000;
const MAX_CANVAS_SIDE = 3800;

const blobIds = new WeakMap<Blob, number>();
let nextBlobSeq = 1;

function getBlobInstanceKey(blob: Blob | null, fileName?: string | null): string {
  if (!blob) return 'empty';
  let id = blobIds.get(blob);
  if (!id) {
    id = nextBlobSeq;
    nextBlobSeq += 1;
    blobIds.set(blob, id);
  }
  return `blob-${id}-${fileName || ''}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function detectDocumentKind(
  blob: Blob | null,
  fileName?: string | null,
  contentType?: string | null,
): DetectedKind {
  const mime = (contentType || blob?.type || '').toLowerCase();
  const name = (fileName || '').toLowerCase();

  if (mime.includes('pdf') || name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mime.includes('officedocument.wordprocessingml.document') ||
    mime === 'application/msword' ||
    name.endsWith('.docx')
  ) {
    return 'docx';
  }
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(name)
  ) {
    return 'image';
  }
  return 'unsupported';
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  rotation,
  displayWidth,
  displayHeight,
  renderScale,
  overlay,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  rotation: number;
  displayWidth: number;
  displayHeight: number;
  renderScale: number;
  overlay?: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    let active = true;
    let renderTask: RenderTask | null = null;
    let pageProxy: PDFPageProxy | null = null;

    const canvas = canvasRef.current;
    if (!canvas || displayWidth <= 0 || displayHeight <= 0 || renderScale <= 0) {
      return;
    }

    void (async () => {
      try {
        pageProxy = await pdfDoc.getPage(pageNumber);
        if (!active) return;

        const unitViewport = pageProxy.getViewport({ scale: 1, rotation });
        const rawDpr =
          typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2.25) : 1;
        const desiredPixelScale = renderScale * rawDpr;
        const rawW = unitViewport.width * desiredPixelScale;
        const rawH = unitViewport.height * desiredPixelScale;

        const areaFactor =
          rawW * rawH > MAX_CANVAS_AREA ? Math.sqrt(MAX_CANVAS_AREA / (rawW * rawH)) : 1;
        const sideFactor = Math.min(1, MAX_CANVAS_SIDE / Math.max(rawW, rawH, 1));
        const safePixelScale = Math.max(0.5, desiredPixelScale * Math.min(areaFactor, sideFactor));

        const renderViewport = pageProxy.getViewport({
          scale: safePixelScale,
          rotation,
        });

        const offscreen = document.createElement('canvas');
        offscreen.width = Math.max(1, Math.floor(renderViewport.width));
        offscreen.height = Math.max(1, Math.floor(renderViewport.height));

        const offscreenCtx = offscreen.getContext('2d', { alpha: false });
        if (!offscreenCtx) return;

        offscreenCtx.fillStyle = '#ffffff';
        offscreenCtx.fillRect(0, 0, offscreen.width, offscreen.height);

        renderTask = pageProxy.render({
          canvas: offscreen,
          canvasContext: offscreenCtx,
          viewport: renderViewport,
        });

        await renderTask.promise;
        if (!active || !canvasRef.current) return;

        const target = canvasRef.current;
        target.width = offscreen.width;
        target.height = offscreen.height;
        const targetCtx = target.getContext('2d', { alpha: false });
        if (targetCtx) {
          targetCtx.drawImage(offscreen, 0, 0);
          setRendered(true);
        }
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          err.name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    })();

    return () => {
      active = false;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation errors on unmount/rescale
        }
      }
      if (pageProxy) {
        pageProxy.cleanup();
      }
    };
  }, [pdfDoc, pageNumber, rotation, renderScale, displayWidth, displayHeight]);

  return (
    <div
      className="doc-viewer-page-sheet"
      data-page-number={pageNumber}
      style={{
        width: `${Math.round(displayWidth)}px`,
        height: `${Math.round(displayHeight)}px`,
        position: 'relative',
      }}
    >
      <canvas
        ref={canvasRef}
        className={`doc-viewer-canvas${rendered ? ' is-ready' : ''}`}
        style={{
          width: `${Math.round(displayWidth)}px`,
          height: `${Math.round(displayHeight)}px`,
        }}
      />
      {!rendered && (
        <div className="doc-viewer-page-skeleton" aria-hidden="true">
          <LoaderCircle className="spinning" />
          <span>Trang {pageNumber}</span>
        </div>
      )}
      <span className="doc-viewer-page-badge" aria-hidden="true">
        Trang {pageNumber}
      </span>
      {overlay}
    </div>
  );
}

type DecodedState = {
  ready: boolean;
  error: string;
  pdfDoc: PDFDocumentProxy | null;
  pageDims: PageDimension[];
  docxSize: { width: number; height: number };
  image: { url: string; width: number; height: number } | null;
};

function CustomDocumentViewerInner({
  blob,
  fileName,
  contentType,
  loading = false,
  loadingLabel = 'Đang kết xuất tài liệu chuẩn sắc nét…',
  error = '',
  emptyLabel = 'Chưa có nội dung tài liệu để hiển thị.',
  expanded = false,
  onToggleExpanded,
  onDownload,
  pageOverlay,
}: CustomDocumentViewerProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const docxHostRef = useRef<HTMLDivElement>(null);

  const [containerWidth, setContainerWidth] = useState(0);
  const [liveZoom, setLiveZoom] = useState(1);
  const [committedZoom, setCommittedZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [isGrabbing, setIsGrabbing] = useState(false);

  const kind = useMemo(
    () => detectDocumentKind(blob, fileName, contentType),
    [blob, fileName, contentType],
  );

  const [decoded, setDecoded] = useState<DecodedState>(() => ({
    ready: !blob || kind === 'unsupported',
    error: '',
    pdfDoc: null,
    pageDims: [],
    docxSize: { width: 794, height: 1123 },
    image: null,
  }));

  const liveZoomRef = useRef(1);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const dragPanRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  useEffect(() => {
    liveZoomRef.current = liveZoom;
    const timer = window.setTimeout(() => {
      setCommittedZoom(liveZoom);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [liveZoom]);

  // Observe viewport size for responsive Fit-Width scaling
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Decode PDF / DOCX / Image asynchronously without synchronous setState in effect body
  useEffect(() => {
    if (!blob || kind === 'unsupported') return;

    let active = true;
    let pdfTask: PDFDocumentLoadingTask | null = null;
    let imageObjectUrl = '';

    if (kind === 'pdf') {
      void (async () => {
        try {
          const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
          if (typeof window !== 'undefined') {
            pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
          }
          const buffer = await blob.arrayBuffer();
          if (!active) return;

          pdfTask = pdfjs.getDocument({
            data: new Uint8Array(buffer),
          });
          const loadedDoc = await pdfTask.promise;
          if (!active) {
            await pdfTask.destroy();
            return;
          }

          const dims: PageDimension[] = [];
          for (let i = 1; i <= loadedDoc.numPages; i += 1) {
            const page = await loadedDoc.getPage(i);
            const vp = page.getViewport({ scale: 1, rotation: 0 });
            dims.push({ pageNumber: i, width: vp.width, height: vp.height });
            page.cleanup();
          }
          if (!active) {
            await pdfTask.destroy();
            return;
          }

          setDecoded({
            ready: true,
            error: '',
            pdfDoc: loadedDoc,
            pageDims: dims,
            docxSize: { width: 794, height: 1123 },
            image: null,
          });
        } catch (cause: unknown) {
          if (!active) return;
          setDecoded({
            ready: true,
            error:
              cause instanceof Error
                ? `Không thể đọc nội dung PDF/Word: ${cause.message}`
                : 'Không thể kết xuất tài liệu này.',
            pdfDoc: null,
            pageDims: [],
            docxSize: { width: 794, height: 1123 },
            image: null,
          });
        }
      })();
    } else if (kind === 'docx') {
      void (async () => {
        try {
          const { renderAsync } = await import('docx-preview');
          if (!active || !docxHostRef.current) return;
          docxHostRef.current.innerHTML = '';
          await renderAsync(blob, docxHostRef.current, undefined, {
            className: 'docx-rendered',
            inWrapper: true,
            breakPages: true,
            ignoreWidth: false,
            ignoreHeight: false,
            renderHeaders: true,
            renderFooters: true,
            renderFootnotes: true,
            useBase64URL: true,
          });
          if (!active || !docxHostRef.current) return;

          const wrapper = docxHostRef.current.querySelector<HTMLElement>('.docx-rendered-wrapper');
          const firstSection =
            docxHostRef.current.querySelector<HTMLElement>('section.docx-rendered');
          const measuredW = Math.max(firstSection?.offsetWidth || 0, 794);
          const measuredH = Math.max(
            wrapper?.scrollHeight || docxHostRef.current.scrollHeight || 0,
            600,
          );
          setDecoded({
            ready: true,
            error: '',
            pdfDoc: null,
            pageDims: [],
            docxSize: { width: measuredW + 24, height: measuredH + 24 },
            image: null,
          });
        } catch (cause: unknown) {
          if (!active) return;
          setDecoded({
            ready: true,
            error:
              cause instanceof Error
                ? `Không đọc được file Word (.docx): ${cause.message}`
                : 'Không thể hiển thị trực tiếp file Word này.',
            pdfDoc: null,
            pageDims: [],
            docxSize: { width: 794, height: 1123 },
            image: null,
          });
        }
      })();
    } else if (kind === 'image') {
      imageObjectUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (!active) return;
        setDecoded({
          ready: true,
          error: '',
          pdfDoc: null,
          pageDims: [],
          docxSize: { width: 794, height: 1123 },
          image: {
            url: imageObjectUrl,
            width: Math.max(img.naturalWidth || 800, 200),
            height: Math.max(img.naturalHeight || 600, 200),
          },
        });
      };
      img.onerror = () => {
        if (!active) return;
        setDecoded({
          ready: true,
          error: 'Không thể hiển thị hình ảnh này.',
          pdfDoc: null,
          pageDims: [],
          docxSize: { width: 794, height: 1123 },
          image: null,
        });
      };
      img.src = imageObjectUrl;
    }

    return () => {
      active = false;
      if (pdfTask) {
        void pdfTask.destroy();
      }
      if (imageObjectUrl) {
        URL.revokeObjectURL(imageObjectUrl);
      }
    };
  }, [blob, kind]);

  const rotatedPdfDims = useMemo(() => {
    const quarterTurn = rotation % 180 !== 0;
    return decoded.pageDims.map((d) => ({
      pageNumber: d.pageNumber,
      width: quarterTurn ? d.height : d.width,
      height: quarterTurn ? d.width : d.height,
    }));
  }, [decoded.pageDims, rotation]);

  const baseFitScale = useMemo(() => {
    const safeViewportWidth = Math.max(containerWidth || 360, 260);
    const horizontalPadding = safeViewportWidth < 640 ? 20 : 40;
    const availableWidth = Math.max(220, safeViewportWidth - horizontalPadding);

    if (kind === 'pdf' && rotatedPdfDims.length > 0) {
      const widestPage = Math.max(...rotatedPdfDims.map((d) => d.width), 595);
      const targetWidth = Math.min(availableWidth, 920);
      return targetWidth / widestPage;
    }
    if (kind === 'docx') {
      const targetWidth = Math.min(availableWidth, 880);
      return targetWidth / Math.max(decoded.docxSize.width, 794);
    }
    if (kind === 'image' && decoded.image) {
      const quarterTurn = rotation % 180 !== 0;
      const naturalW = quarterTurn ? decoded.image.height : decoded.image.width;
      const targetWidth = Math.min(availableWidth, 920);
      return targetWidth / Math.max(naturalW, 200);
    }
    return 1;
  }, [containerWidth, kind, rotatedPdfDims, decoded.docxSize.width, decoded.image, rotation]);

  const applyZoomAnchored = useCallback((nextZoomRaw: number, clientX?: number, clientY?: number) => {
    const viewport = viewportRef.current;
    const prevZoom = liveZoomRef.current;
    const nextZoom = clamp(Math.round(nextZoomRaw * 100) / 100, MIN_ZOOM, MAX_ZOOM);
    liveZoomRef.current = nextZoom;

    if (!viewport || Math.abs(nextZoom - prevZoom) < 0.005) {
      setLiveZoom(nextZoom);
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const focalX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const focalY = clientY !== undefined ? clientY - rect.top : rect.height / 2;

    const contentX = viewport.scrollLeft + focalX;
    const contentY = viewport.scrollTop + focalY;
    const ratio = nextZoom / prevZoom;

    setLiveZoom(nextZoom);

    requestAnimationFrame(() => {
      if (!viewportRef.current) return;
      viewportRef.current.scrollLeft = Math.max(0, contentX * ratio - focalX);
      viewportRef.current.scrollTop = Math.max(0, contentY * ratio - focalY);
    });
  }, []);

  // Touch pinch-to-zoom + boundary scroll isolation so main page NEVER scrolls
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchLastMidX = 0;
    let pinchLastMidY = 0;

    const getTouchDist = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (event: TouchEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-signature-interactive="true"]')
      ) {
        return;
      }
      event.stopPropagation();
      if (event.touches.length === 2) {
        event.preventDefault();
        const t0 = event.touches[0];
        const t1 = event.touches[1];
        pinchStartDist = getTouchDist(t0, t1);
        pinchStartZoom = liveZoomRef.current;
        pinchLastMidX = (t0.clientX + t1.clientX) / 2;
        pinchLastMidY = (t0.clientY + t1.clientY) / 2;
        return;
      }

      if (event.touches.length === 1) {
        const touch = event.touches[0];
        const now = Date.now();
        const dt = now - lastTapRef.current.time;
        const dx = Math.abs(touch.clientX - lastTapRef.current.x);
        const dy = Math.abs(touch.clientY - lastTapRef.current.y);

        if (dt > 40 && dt < 300 && dx < 28 && dy < 28) {
          event.preventDefault();
          const targetZoom = liveZoomRef.current > 1.25 ? 1 : 1.85;
          applyZoomAnchored(targetZoom, touch.clientX, touch.clientY);
          lastTapRef.current = { time: 0, x: 0, y: 0 };
        } else {
          lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
        }
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-signature-interactive="true"]')
      ) {
        return;
      }
      event.stopPropagation();

      if (event.touches.length >= 2 && pinchStartDist > 0) {
        event.preventDefault();
        const t0 = event.touches[0];
        const t1 = event.touches[1];
        const dist = getTouchDist(t0, t1);
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;

        const prevZoom = liveZoomRef.current;
        const nextZoom = clamp(pinchStartZoom * (dist / pinchStartDist), MIN_ZOOM, MAX_ZOOM);
        const rect = viewport.getBoundingClientRect();
        const focalX = midX - rect.left;
        const focalY = midY - rect.top;

        const panDeltaX = pinchLastMidX - midX;
        const panDeltaY = pinchLastMidY - midY;
        const ratio = nextZoom / prevZoom;

        const nextScrollLeft = (viewport.scrollLeft + focalX) * ratio - focalX + panDeltaX;
        const nextScrollTop = (viewport.scrollTop + focalY) * ratio - focalY + panDeltaY;

        pinchLastMidX = midX;
        pinchLastMidY = midY;
        liveZoomRef.current = nextZoom;
        setLiveZoom(nextZoom);

        requestAnimationFrame(() => {
          viewport.scrollLeft = Math.max(0, nextScrollLeft);
          viewport.scrollTop = Math.max(0, nextScrollTop);
        });
        return;
      }

      const canScrollY = viewport.scrollHeight > viewport.clientHeight + 1;
      const canScrollX = viewport.scrollWidth > viewport.clientWidth + 1;
      if (!canScrollY && !canScrollX && event.cancelable) {
        event.preventDefault();
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      event.stopPropagation();
      if (event.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const delta = event.deltaY < 0 ? 0.15 : -0.15;
        applyZoomAnchored(liveZoomRef.current + delta, event.clientX, event.clientY);
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd, { passive: false });
    viewport.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [applyZoomAnchored]);

  const handleViewportScroll = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || kind !== 'pdf' || rotatedPdfDims.length <= 1) return;

    const midY = viewport.scrollTop + viewport.clientHeight * 0.38;
    const sheets = viewport.querySelectorAll<HTMLElement>('[data-page-number]');
    let detected = 1;
    sheets.forEach((sheet) => {
      const top = sheet.offsetTop;
      const bottom = top + sheet.offsetHeight;
      if (midY >= top && midY <= bottom) {
        detected = Number(sheet.dataset.pageNumber) || detected;
      }
    });
    setCurrentPage(detected);
  }, [kind, rotatedPdfDims.length]);

  const jumpToPage = useCallback(
    (targetPage: number) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const clamped = clamp(targetPage, 1, Math.max(1, rotatedPdfDims.length));
      const sheet = viewport.querySelector<HTMLElement>(`[data-page-number="${clamped}"]`);
      if (sheet) {
        viewport.scrollTo({ top: Math.max(0, sheet.offsetTop - 14), behavior: 'smooth' });
        setCurrentPage(clamped);
      }
    },
    [rotatedPdfDims.length],
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest('[data-signature-interactive="true"]')
    ) {
      return;
    }
    const viewport = viewportRef.current;
    if (!viewport) return;
    const canPan =
      viewport.scrollWidth > viewport.clientWidth + 4 ||
      viewport.scrollHeight > viewport.clientHeight + 4;
    if (!canPan) return;

    dragPanRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
    setIsGrabbing(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragPanRef.current;
    const viewport = viewportRef.current;
    if (!state?.active || !viewport) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    viewport.scrollLeft = state.scrollLeft - dx;
    viewport.scrollTop = state.scrollTop - dy;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragPanRef.current?.active) {
      dragPanRef.current = null;
      setIsGrabbing(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const isBusy = loading || Boolean(blob && kind !== 'unsupported' && !decoded.ready);
  const displayError = error || decoded.error;
  const totalPages = kind === 'pdf' ? rotatedPdfDims.length : 1;
  const zoomPercent = Math.round(liveZoom * 100);
  const effectiveLiveScale = baseFitScale * liveZoom;
  const effectiveCommittedScale = baseFitScale * committedZoom;

  const resetFitWidth = () => {
    liveZoomRef.current = 1;
    setLiveZoom(1);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
    }
  };

  return (
    <div className="doc-viewer-root">
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="Thanh công cụ đọc tài liệu">
        {totalPages > 1 ? (
          <div className="doc-viewer-group" aria-label="Điều hướng trang">
            <button
              type="button"
              className="doc-viewer-btn"
              disabled={currentPage <= 1 || isBusy}
              onClick={() => jumpToPage(currentPage - 1)}
              aria-label="Trang trước"
              title="Trang trước"
            >
              <ChevronLeft />
            </button>
            <span className="doc-viewer-page-indicator">
              <b>{currentPage}</b>
              <span>/ {totalPages}</span>
            </span>
            <button
              type="button"
              className="doc-viewer-btn"
              disabled={currentPage >= totalPages || isBusy}
              onClick={() => jumpToPage(currentPage + 1)}
              aria-label="Trang tiếp theo"
              title="Trang tiếp theo"
            >
              <ChevronRight />
            </button>
          </div>
        ) : (
          <div className="doc-viewer-hint-pill">
            <span>Vuốt để cuộn · Chụm 2 ngón hoặc chạm đúp để zoom</span>
          </div>
        )}

        <div className="doc-viewer-group" aria-label="Thu phóng và xoay tài liệu">
          <button
            type="button"
            className="doc-viewer-btn"
            disabled={liveZoom <= MIN_ZOOM + 0.02 || isBusy || !blob}
            onClick={() => applyZoomAnchored(liveZoom - ZOOM_STEP)}
            aria-label="Thu nhỏ"
            title="Thu nhỏ"
          >
            <ZoomOut />
          </button>

          <button
            type="button"
            className={`doc-viewer-zoom-readout${Math.abs(liveZoom - 1) < 0.03 ? ' is-fit' : ''}`}
            disabled={isBusy || !blob}
            onClick={resetFitWidth}
            title="Đặt lại vừa chiều ngang khung đọc (100%)"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            className="doc-viewer-btn"
            disabled={liveZoom >= MAX_ZOOM - 0.02 || isBusy || !blob}
            onClick={() => applyZoomAnchored(liveZoom + ZOOM_STEP)}
            aria-label="Phóng to"
            title="Phóng to (kéo qua trái/phải để xem chi tiết)"
          >
            <ZoomIn />
          </button>

          <button
            type="button"
            className="doc-viewer-btn"
            disabled={isBusy || !blob}
            onClick={resetFitWidth}
            aria-label="Vừa chiều ngang"
            title="Vừa khít chiều ngang"
          >
            <Scan />
          </button>

          {kind !== 'docx' && (
            <button
              type="button"
              className="doc-viewer-btn"
              disabled={isBusy || !blob || Boolean(pageOverlay)}
              onClick={() => setRotation((prev) => (prev + 90) % 360)}
              aria-label="Xoay trang 90 độ"
              title={pageOverlay ? 'Tắt chế độ đặt chữ ký để xoay trang' : 'Xoay trang 90°'}
            >
              <RotateCw />
            </button>
          )}

          {onToggleExpanded && (
            <button
              type="button"
              className={`doc-viewer-btn${expanded ? ' active' : ''}`}
              onClick={onToggleExpanded}
              aria-label={expanded ? 'Thu gọn chế độ toàn màn hình' : 'Mở rộng vùng đọc tài liệu'}
              title={expanded ? 'Hiện lại khung ký duyệt' : 'Mở rộng tối đa vùng đọc'}
            >
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </button>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`doc-viewer-viewport${liveZoom > 1.03 ? ' is-pannable' : ''}${isGrabbing ? ' is-grabbing' : ''}`}
        onScroll={handleViewportScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {isBusy && (
          <div className="doc-viewer-overlay-state" role="status" aria-live="polite">
            <LoaderCircle className="spinning" />
            <span>{loadingLabel}</span>
          </div>
        )}

        {!isBusy && displayError && (
          <div className="doc-viewer-empty-state is-error" role="alert">
            <AlertTriangle />
            <b>Không mở được bản xem trước</b>
            <p>{displayError}</p>
            {onDownload && (
              <button type="button" className="nova-button primary compact" onClick={onDownload}>
                <Download />
                <span>Tải file về máy</span>
              </button>
            )}
          </div>
        )}

        {!isBusy && !displayError && !blob && (
          <div className="doc-viewer-empty-state">
            <FileText />
            <p>{emptyLabel}</p>
          </div>
        )}

        {!displayError && blob && kind === 'unsupported' && !isBusy && (
          <div className="doc-viewer-empty-state">
            <FileText />
            <b>Định dạng tệp chưa hỗ trợ xem trực tiếp</b>
            <p>{fileName || 'Tệp đính kèm'}</p>
            {onDownload && (
              <button type="button" className="nova-button primary compact" onClick={onDownload}>
                <Download />
                <span>Tải tệp về máy</span>
              </button>
            )}
          </div>
        )}

        {blob && kind === 'pdf' && decoded.pdfDoc && rotatedPdfDims.length > 0 && (
          <div className="doc-viewer-track">
            {rotatedPdfDims.map((dim) => {
              const sheetW = Math.max(1, Math.round(dim.width * effectiveLiveScale));
              const sheetH = Math.max(1, Math.round(dim.height * effectiveLiveScale));
              return (
                <PdfPageCanvas
                  key={`${dim.pageNumber}:${rotation}`}
                  pdfDoc={decoded.pdfDoc!}
                  pageNumber={dim.pageNumber}
                  rotation={rotation}
                  displayWidth={sheetW}
                  displayHeight={sheetH}
                  renderScale={effectiveCommittedScale}
                  overlay={pageOverlay?.(dim.pageNumber, sheetW, sheetH)}
                />
              );
            })}
          </div>
        )}

        {blob && kind === 'docx' && (
          <div className="doc-viewer-track">
            <div
              className="doc-viewer-docx-sizer"
              style={{
                width: `${Math.round(decoded.docxSize.width * effectiveLiveScale)}px`,
                height: `${Math.round(decoded.docxSize.height * effectiveLiveScale)}px`,
              }}
            >
              <div
                ref={docxHostRef}
                className="doc-viewer-docx-scale"
                style={{
                  width: `${decoded.docxSize.width}px`,
                  transform: `scale(${effectiveLiveScale})`,
                  transformOrigin: 'top left',
                }}
              />
            </div>
          </div>
        )}

        {blob && kind === 'image' && decoded.image && (
          <div className="doc-viewer-track">
            <div
              className="doc-viewer-page-sheet is-image"
              style={{
                width: `${Math.round(
                  (rotation % 180 !== 0 ? decoded.image.height : decoded.image.width) *
                    effectiveLiveScale,
                )}px`,
                height: `${Math.round(
                  (rotation % 180 !== 0 ? decoded.image.width : decoded.image.height) *
                    effectiveLiveScale,
                )}px`,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={decoded.image.url}
                alt={fileName || 'Xem trước hình ảnh'}
                draggable={false}
                style={{
                  width: `${Math.round(decoded.image.width * effectiveLiveScale)}px`,
                  height: `${Math.round(decoded.image.height * effectiveLiveScale)}px`,
                  transform: rotation ? `rotate(${rotation}deg)` : undefined,
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CustomDocumentViewer(props: CustomDocumentViewerProps) {
  const instanceKey = getBlobInstanceKey(props.blob, props.fileName);
  return <CustomDocumentViewerInner key={instanceKey} {...props} />;
}
