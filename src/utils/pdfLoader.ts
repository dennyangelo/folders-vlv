import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import type { BrochurePageContent, FolderDocument } from '../data/folders';

// Configure local bundled PDF.js web worker (works 100% offline / zero external CDN fetches)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPdfSource {
  fileName: string;
  pdfDoc: PDFDocumentProxy;
  aspectRatio: number;
  coverCanvas: HTMLCanvasElement;
}

const activeRenderTasks = new WeakMap<HTMLCanvasElement, RenderTask>();
const renderRequestIds = new WeakMap<HTMLCanvasElement, number>();

// Lightweight LRU cache of rendered offscreen PDF page canvases for 0ms synchronous page handoffs
const MAX_PDF_CACHE_ENTRIES = 18;
const pdfPageCache = new Map<string, HTMLCanvasElement>();

function getPdfCacheKey(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  backingWidth: number,
  backingHeight: number,
): string {
  const fp = pdfDoc.fingerprints?.[0] ?? 'pdf';
  return `${fp}:${pageNumber}:${backingWidth}x${backingHeight}`;
}

function storeCachedPdfCanvas(key: string, offscreen: HTMLCanvasElement): void {
  if (pdfPageCache.has(key)) {
    pdfPageCache.delete(key);
  }
  pdfPageCache.set(key, offscreen);
  while (pdfPageCache.size > MAX_PDF_CACHE_ENTRIES) {
    const oldestKey = pdfPageCache.keys().next().value;
    if (oldestKey === undefined) break;
    pdfPageCache.delete(oldestKey);
  }
}

/**
 * Synchronous LRU cache lookup so page flip handoffs blit immediately before browser paint (zero flash).
 */
export function getCachedPdfCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  backingWidth: number,
  backingHeight: number,
): HTMLCanvasElement | null {
  const safePageNum = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
  const key = getPdfCacheKey(pdfDoc, safePageNum, backingWidth, backingHeight);
  const hit = pdfPageCache.get(key);
  if (!hit) return null;
  // Refresh LRU order
  pdfPageCache.delete(key);
  pdfPageCache.set(key, hit);
  return hit;
}

export function blitCanvasAtomic(target: HTMLCanvasElement, source: HTMLCanvasElement): void {
  if (target.width !== source.width || target.height !== source.height) {
    target.width = source.width;
    target.height = source.height;
  }
  const ctx = target.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(source, 0, 0, target.width, target.height);
  ctx.restore();
}

function formatPdfTitle(fileName: string): { title: string; shortLabel: string } {
  const base = fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const titled = base
    ? base.replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Eigen PDF Folder';

  const shortLabel = titled.length > 20 ? `${titled.slice(0, 18).trim()}…` : titled;
  return { title: titled, shortLabel };
}

/**
 * Double-buffered supersampled PDF page renderer (supports up to 4K zoomed backing buffers).
 * Renders into an offscreen canvas first and blits atomically onto the visible canvas so zooming
 * or page-flip handoffs NEVER flash blank white!
 */
export async function renderPdfPageToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  backingWidth: number,
  backingHeight: number,
): Promise<void> {
  const safePageNum = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
  const cacheKey = getPdfCacheKey(pdfDoc, safePageNum, backingWidth, backingHeight);

  const cached = getCachedPdfCanvas(pdfDoc, safePageNum, backingWidth, backingHeight);
  if (cached) {
    blitCanvasAtomic(canvas, cached);
    return;
  }

  const prevTask = activeRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore cancellation errors
    }
    activeRenderTasks.delete(canvas);
  }

  const requestId = (renderRequestIds.get(canvas) ?? 0) + 1;
  renderRequestIds.set(canvas, requestId);

  const page = await pdfDoc.getPage(safePageNum);
  if (renderRequestIds.get(canvas) !== requestId) return;

  const unscaledViewport = page.getViewport({ scale: 1 });
  const scaleX = backingWidth / unscaledViewport.width;
  const scaleY = backingHeight / unscaledViewport.height;
  const scale = Math.min(scaleX, scaleY);
  const viewport = page.getViewport({ scale });

  // Double-buffer offscreen so the visible canvas keeps showing the previous sharp bitmap until ready
  const offscreen = document.createElement('canvas');
  offscreen.width = backingWidth;
  offscreen.height = backingHeight;

  const offCtx = offscreen.getContext('2d', { alpha: false });
  if (!offCtx) return;

  offCtx.save();
  offCtx.setTransform(1, 0, 0, 1, 0, 0);
  offCtx.fillStyle = '#fcfaf4';
  offCtx.fillRect(0, 0, backingWidth, backingHeight);

  // Center cleanly if aspect differs by sub-pixel rounding
  const offsetX = Math.round((backingWidth - viewport.width) / 2);
  const offsetY = Math.round((backingHeight - viewport.height) / 2);
  offCtx.translate(offsetX, offsetY);

  const renderTask = page.render({
    canvasContext: offCtx,
    canvas: offscreen,
    viewport,
    intent: 'display',
  });
  activeRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
    if (renderRequestIds.get(canvas) !== requestId) return;
    storeCachedPdfCanvas(cacheKey, offscreen);
    blitCanvasAtomic(canvas, offscreen);
  } catch (err: unknown) {
    const isCancel =
      err instanceof Error &&
      (err.name === 'RenderingCancelledException' || err.message.includes('Rendering cancelled'));
    if (!isCancel) {
      throw err;
    }
  } finally {
    if (activeRenderTasks.get(canvas) === renderTask) {
      activeRenderTasks.delete(canvas);
    }
    offCtx.restore();
  }
}

/**
 * Loads a user-selected local PDF file entirely client-side and builds a complete FolderDocument
 * ready for BOTH the 3D oak showroom table (with real page-1 cover texture) and the crisp /folders flipbook!
 */
export async function loadUserPdfFile(file: File, nextAnchor: number): Promise<FolderDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;
  const numPages = Math.max(1, pdfDoc.numPages);

  // Measure real natural aspect ratio from page 1
  const firstPage = await pdfDoc.getPage(1);
  const vp1 = firstPage.getViewport({ scale: 1 });
  const rawAspect = vp1.width / Math.max(1, vp1.height);
  const aspectRatio = Math.max(0.55, Math.min(1.85, rawAspect));

  // Pre-render ultra-crisp 2048px-wide page 1 cover canvas for the 3D showroom table
  const coverWidth = 2048;
  const coverHeight = Math.max(512, Math.round(coverWidth / aspectRatio / 2) * 2);
  const coverCanvas = document.createElement('canvas');
  await renderPdfPageToCanvas(pdfDoc, 1, coverCanvas, coverWidth, coverHeight);

  const { title, shortLabel } = formatPdfTitle(file.name);
  const pages: BrochurePageContent[] = Array.from({ length: numPages }, (_, idx) => ({
    pageNumber: idx + 1,
    kind: idx === 0 ? 'cover' : idx === numPages - 1 ? 'back' : 'editorial',
    kicker: `EIGEN PDF · PAGINA ${idx + 1}`,
    title,
    subtitle: file.name,
    body: [],
  }));

  return {
    id: `user-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    anchor: nextAnchor,
    title,
    shortLabel,
    edition: 'Eigen PDF-upload',
    category: 'Geüploade Folder',
    pageCount: numPages,
    pageAspectRatio: aspectRatio,
    accentColor: '#c6a064',
    coverBg: '#0b221a',
    coverSecondary: '#163a2e',
    coverInk: '#f7f2e8',
    coverSubInk: '#d4b072',
    coverTagline: `Geüploade PDF (${numPages} pagina's) — direct supersampled weergegeven.`,
    coverEnergyClass: 'PDF',
    coverIllustrationStyle: 'daikin-sleek',
    summary: `Eigen PDF-bestand "${file.name}" met ${numPages} ${numPages === 1 ? 'pagina' : "pagina's"}, supersampled weergegeven in de 3D-tafel en flipbook.`,
    pages,
    pdfSource: {
      fileName: file.name,
      pdfDoc,
      aspectRatio,
      coverCanvas,
    },
  };
}
