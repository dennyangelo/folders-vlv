import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileUp,
  Loader2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BrochurePageContent, FolderDocument } from '../data/folders';
import { renderBrochurePageToCanvas } from '../utils/brochureRenderer';
import { blitCanvasAtomic, getCachedPdfCanvas, renderPdfPageToCanvas } from '../utils/pdfLoader';
import { drawCurvedPageTurnFrame } from '../utils/curvedPageCanvas';
import {
  buildPageOverlayCssGradients,
  computeCrispRenderMetrics,
  computeDeskStackPose,
  computeFlipbookLeafKinematics,
  computeFolderStackTransition,
  getFolderFlipAxis,
  smootherstep,
  type FlipAxis,
  type FolderStackTransitionMode,
} from '../utils/folderPhysics';
import {
  DEFAULT_SHOWROOM_THEME,
  getFontCssStack,
  hexToRgba,
  isDarkHex,
  shiftHexLuminance,
  type ShowroomTheme,
} from '../types/theme';

export interface FolderFlipbookViewerProps {
  folders: FolderDocument[];
  activeIndex: number;
  onSelectFolder: (index: number) => void;
  onUploadPdf: (file: File) => Promise<void>;
  isUploadingPdf?: boolean;
  uploadError?: string | null;
  theme?: ShowroomTheme;
}

// Lightweight LRU cache for procedural brochure pages so leaf-to-spread & multi-stack handoffs are 0ms synchronous
const MAX_PROCEDURAL_CACHE = 40;
const proceduralPageCache = new Map<string, HTMLCanvasElement>();

function getOrRenderProceduralCanvas(
  folder: FolderDocument,
  page: BrochurePageContent,
  width: number,
  height: number,
): HTMLCanvasElement {
  const key = `${folder.id}:${page.pageNumber}:${width}x${height}`;
  const hit = proceduralPageCache.get(key);
  if (hit) {
    proceduralPageCache.delete(key);
    proceduralPageCache.set(key, hit);
    return hit;
  }

  const offscreen = document.createElement('canvas');
  renderBrochurePageToCanvas(offscreen, folder, page, width, height);
  proceduralPageCache.set(key, offscreen);
  while (proceduralPageCache.size > MAX_PROCEDURAL_CACHE) {
    const oldest = proceduralPageCache.keys().next().value;
    if (oldest === undefined) break;
    proceduralPageCache.delete(oldest);
  }
  return offscreen;
}

interface CrispPageCanvasProps {
  folder: FolderDocument;
  page: BrochurePageContent;
  cssWidth: number;
  cssHeight: number;
  backingWidth: number;
  backingHeight: number;
  side: 'left' | 'right' | 'top' | 'bottom' | 'single' | 'single-top';
  /** Continuous [0..1] magazine binding-gutter intensity (prevents any Z-fighting or shadow pop) */
  spineIntensity?: number;
  isReflection?: boolean;
  fontVersion?: number;
}

/**
 * Supersampled high-DPI canvas (up to 4K when zoomed) supporting BOTH procedural vector brochures
 * AND real uploaded PDFs. Uses synchronous pre-paint blitting for cached pages + double-buffered
 * offscreen rendering so page turns and super-zoom transitions NEVER flash or jump!
 */
function CrispPageCanvas({
  folder,
  page,
  cssWidth,
  cssHeight,
  backingWidth,
  backingHeight,
  side,
  spineIntensity = 1,
  isReflection = false,
  fontVersion = 0,
}: CrispPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const targetW = isReflection ? Math.max(180, Math.round(cssWidth * 0.65)) : backingWidth;
    const targetH = isReflection ? Math.max(240, Math.round(cssHeight * 0.65)) : backingHeight;

    let cancelled = false;
    if (folder.pdfSource) {
      // Synchronous 0ms blit if cached (eliminates any 1-frame flash during flip handoff)
      const cached = getCachedPdfCanvas(folder.pdfSource.pdfDoc, page.pageNumber, targetW, targetH);
      if (cached) {
        blitCanvasAtomic(canvas, cached);
        return;
      }

      renderPdfPageToCanvas(folder.pdfSource.pdfDoc, page.pageNumber, canvas, targetW, targetH).catch(
        () => {
          if (!cancelled) {
            const fallback = getOrRenderProceduralCanvas(folder, page, targetW, targetH);
            blitCanvasAtomic(canvas, fallback);
          }
        },
      );
    } else {
      const rendered = getOrRenderProceduralCanvas(folder, page, targetW, targetH);
      blitCanvasAtomic(canvas, rendered);
    }

    return () => {
      cancelled = true;
    };
  }, [folder, page, backingWidth, backingHeight, cssWidth, cssHeight, isReflection, fontVersion]);

  const gutterOpacity = Math.max(0, Math.min(1, spineIntensity));
  const { darkCss, lightCss } = useMemo(
    () => buildPageOverlayCssGradients(side, gutterOpacity),
    [side, gutterOpacity],
  );

  const isCoverPage =
    page.pageNumber === 1 || (folder.pages.length > 1 && page.pageNumber === folder.pageCount);
  const pageBackdropColor = !folder.pdfSource && isCoverPage ? folder.coverBg : '#fcfaf4';

  return (
    <div
      className="relative overflow-hidden"
      style={{
        width: `${cssWidth}px`,
        height: `${cssHeight}px`,
        backgroundColor: pageBackdropColor,
      }}
    >
      <canvas
        ref={canvasRef}
        data-testid={isReflection ? undefined : `brochure-page-canvas-${page.pageNumber}`}
        data-backing-width={isReflection ? undefined : backingWidth}
        data-backing-height={isReflection ? undefined : backingHeight}
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
        className="block select-none"
      />

      {!isReflection && (
        <>
          {/* Exact unified spine gutter & single-cover bevel matching CurvedTurnCanvas pixel-for-pixel */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: darkCss }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: lightCss }}
          />
          {/* Crisp 1px inset paper contour ON TOP of canvas -> identical to CurvedTurnCanvas frame 0 & final frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ boxShadow: 'inset 0 0 0 1px rgba(18, 14, 10, 0.065)' }}
          />
        </>
      )}
    </div>
  );
}

// Dynamic canvas padding ensures perspective-curved pages NEVER clip at top/bottom/sides on any screen!
function computeTurnCanvasPadding(displayW: number, displayH: number): { padX: number; padY: number } {
  return {
    padX: Math.max(120, Math.ceil(displayW * 0.34)),
    padY: Math.max(150, Math.ceil(displayH * 0.3)),
  };
}

/**
 * Single high-DPI `<canvas>` curved 3D turning-page renderer:
 * - Resolves front & back page canvases SYNCHRONOUSLY before first paint (ZERO blank frame!)
 * - Renders 48 constant-arclength curved strips + synchronized cast shadows in < 1ms
 * - ZERO DOM preserve-3d Z-fighting, ZERO Venetian-blind stripes, ZERO backface flicker!
 */
function CurvedTurnCanvas({
  folder,
  frontPage,
  backPage,
  displayW,
  displayH,
  backingWidth,
  backingHeight,
  progress,
  direction,
  flipAxis,
  hasUnderLeft,
  hasUnderRight,
  spineShadowStrength,
  renderZoom = 1,
  fontVersion = 0,
}: {
  folder: FolderDocument;
  frontPage: BrochurePageContent;
  backPage: BrochurePageContent;
  displayW: number;
  displayH: number;
  backingWidth: number;
  backingHeight: number;
  progress: number;
  direction: 'next' | 'prev';
  flipAxis: FlipAxis;
  hasUnderLeft: boolean;
  hasUnderRight: boolean;
  spineShadowStrength: number;
  renderZoom?: number;
  fontVersion?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [asyncTick, setAsyncTick] = useState(0);

  // Resolve front & back canvases synchronously if procedural or already cached (0ms handoff!)
  const { frontCanvas, backCanvas } = useMemo(() => {
    const resolveSync = (page: BrochurePageContent): HTMLCanvasElement => {
      if (folder.pdfSource) {
        const cached = getCachedPdfCanvas(
          folder.pdfSource.pdfDoc,
          page.pageNumber,
          backingWidth,
          backingHeight,
        );
        if (cached) return cached;
      }
      return getOrRenderProceduralCanvas(folder, page, backingWidth, backingHeight);
    };
    return {
      frontCanvas: resolveSync(frontPage),
      backCanvas: resolveSync(backPage),
    };
    // asyncTick & fontVersion allow re-evaluating when PDF/web-font rendering finishes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, frontPage, backPage, backingWidth, backingHeight, asyncTick, fontVersion]);

  // If a real uploaded PDF page wasn't pre-warmed yet, kick off async render and refresh
  useEffect(() => {
    if (!folder.pdfSource) return;
    let cancelled = false;
    const ensurePdf = (page: BrochurePageContent) => {
      if (
        !getCachedPdfCanvas(
          folder.pdfSource!.pdfDoc,
          page.pageNumber,
          backingWidth,
          backingHeight,
        )
      ) {
        const off = document.createElement('canvas');
        renderPdfPageToCanvas(
          folder.pdfSource!.pdfDoc,
          page.pageNumber,
          off,
          backingWidth,
          backingHeight,
        )
          .then(() => {
            if (!cancelled) setAsyncTick((t) => t + 1);
          })
          .catch(() => {});
      }
    };
    ensurePdf(frontPage);
    ensurePdf(backPage);
    return () => {
      cancelled = true;
    };
  }, [folder, frontPage, backPage, backingWidth, backingHeight]);

  const isVertical = flipAxis === 'vertical';
  const { padX, padY } = computeTurnCanvasPadding(displayW, displayH);
  const canvasCssW = isVertical ? displayW + padX * 2 : displayW * 2 + padX * 2;
  const canvasCssH = isVertical ? displayH * 2 + padY * 2 : displayH + padY * 2;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const crispRatio = backingWidth / Math.max(1, displayW);
    const maxDim = Math.max(canvasCssW, canvasCssH, 1);
    const turnScale = Math.min(
      3,
      Math.max(rawDpr, crispRatio, rawDpr * Math.max(1, renderZoom)),
      4096 / maxDim,
    );
    const targetW = Math.round(canvasCssW * turnScale);
    const targetH = Math.round(canvasCssH * turnScale);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(turnScale, 0, 0, turnScale, 0, 0);
    drawCurvedPageTurnFrame({
      ctx,
      canvasCssW,
      canvasCssH,
      spineX: isVertical ? padX + displayW / 2 : padX + displayW,
      bookCenterY: isVertical ? padY + displayH : padY + displayH / 2,
      pageW: displayW,
      pageH: displayH,
      progress,
      direction,
      flipAxis,
      frontCanvas,
      backCanvas,
      hasUnderLeft,
      hasUnderRight,
      spineShadowStrength,
    });
    ctx.restore();
  }, [
    canvasCssW,
    canvasCssH,
    padX,
    padY,
    displayW,
    displayH,
    backingWidth,
    progress,
    direction,
    flipAxis,
    isVertical,
    frontCanvas,
    backCanvas,
    hasUnderLeft,
    hasUnderRight,
    spineShadowStrength,
    renderZoom,
  ]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="flipbook-turning-leaf"
      data-progress={Number(progress.toFixed(3))}
      data-flip-axis={flipAxis}
      className="pointer-events-none absolute z-30 block select-none"
      style={{
        left: `${-padX}px`,
        top: `${-padY}px`,
        width: `${canvasCssW}px`,
        height: `${canvasCssH}px`,
      }}
    />
  );
}

/**
 * Vertical scrolling odometer/slot-reel page indicator positioned directly ABOVE the HUD control bar,
 * styled to harmonize cleanly with the dark-emerald & champagne-brass control capsule.
 */
function RollingPageCounter({
  label,
  direction,
  fullscreen,
}: {
  label: string;
  direction: 'up' | 'down';
  fullscreen: boolean;
}) {
  const [display, setDisplay] = useState<{ current: string; prev: string | null; key: number }>({
    current: label,
    prev: null,
    key: 0,
  });

  useEffect(() => {
    setDisplay((prev) => {
      if (prev.current === label) return prev;
      return {
        current: label,
        prev: prev.current,
        key: prev.key + 1,
      };
    });
  }, [label]);

  return (
    <div
      data-testid="rolling-page-counter"
      aria-live="polite"
      className={`relative flex h-7 min-w-[78px] items-center justify-center overflow-hidden rounded-full px-3.5 font-mono text-[11px] font-semibold tracking-wide tabular-nums transition-colors ${
        fullscreen
          ? 'border border-white/14 bg-[#001d15]/76 text-[#f4eee1] shadow-md backdrop-blur-md'
          : 'border border-[#00251b]/12 bg-[#fcfaf4]/92 text-[#00251b] shadow-[0_4px_14px_rgba(0,28,20,0.08)]'
      }`}
    >
      {display.prev && (
        <span
          key={`out-${display.key}`}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 flex items-center justify-center whitespace-nowrap ${
            direction === 'up' ? 'animate-roll-out-up' : 'animate-roll-out-down'
          }`}
        >
          {display.prev}
        </span>
      )}
      <span
        key={`in-${display.key}`}
        className={`flex items-center justify-center whitespace-nowrap ${
          display.prev
            ? direction === 'up'
              ? 'animate-roll-in-up'
              : 'animate-roll-in-down'
            : ''
        }`}
      >
        {display.current}
      </span>
    </div>
  );
}

interface FlipAnimationState {
  direction: 'next' | 'prev';
  frontPage: BrochurePageContent;
  backPage: BrochurePageContent;
  /** Normalized progress in [0, 1] where 0 = resting right, 1 = resting left */
  progress: number;
  /** Instantaneous progress velocity (1/sec) for subtle realistic paper motion blur */
  velocity: number;
  /** True while user finger/mouse is actively curling the turning sheet */
  isDraggingLeaf: boolean;
}

interface UnderFolderSnapshot {
  folder: FolderDocument;
  leftPage: BrochurePageContent | null;
  rightPage: BrochurePageContent | null;
  wasSpread: boolean;
  flipAxis: FlipAxis;
  openSpreadFactor: number;
  /** Fraction of page span used to center single cover/back-cover (-0.5, 0, or +0.5) */
  bookCenterShiftFrac: number;
  /** Saved reading position so pulling a buried folder back out restores its exact open/closed state */
  savedSpreadIndex: number;
  savedSinglePageIndex: number;
}

interface UnderStackEntry {
  /** Strictly unique monotonic layer ID for smooth transitions without remounting deeper layers */
  uid: number;
  snapshot: UnderFolderSnapshot;
}

interface StackTransitionState {
  mode: FolderStackTransitionMode;
  topUnderUid: number;
  progress: number;
  key: number;
  enterFrom: 'top' | 'left' | 'right';
  pullSide: -1 | 1;
  durationMs: number;
}

function computeUnderLayerStyle(depthFromTop: number): { opacity: number; brightness: number } {
  // Depth 1 matches computeDeskStackPose('lay-on-top', 1).underBrightness (0.93) exactly!
  // All visible peeking layers remain at full opacity (1.0) so the stack NEVER hard-cuts or vanishes!
  const brightness = Math.max(0.72, 0.93 - (depthFromTop - 1) * 0.04);
  return { opacity: 1, brightness };
}

const ZOOM_STEPS = [1, 1.5, 2.05, 2.6];
const DOUBLE_CLICK_ZOOM_IDX = ZOOM_STEPS.length - 1; // Deep 2.6x zoom on double-click!
const SPINE_BEND_DEG = 5.0;
const STUDIO_GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23g)' opacity='1'/%3E%3C/svg%3E\")";

// Session-scoped memory (resets on refresh / new visitor) so the arrow hint only appears
// once initially or when the layout orientation changes between horizontal and portrait.
let hasShownInitialDirHint = false;
let lastDirHintLayoutKey: string | null = null;

export function FolderFlipbookViewer({
  folders,
  activeIndex,
  onSelectFolder,
  onUploadPdf,
  isUploadingPdf = false,
  uploadError = null,
  theme = DEFAULT_SHOWROOM_THEME,
}: FolderFlipbookViewerProps) {
  const folder = folders[activeIndex] ?? folders[0];
  const isDarkPage = isDarkHex(theme.pageBg);
  const displayFontCss = getFontCssStack(theme.plaqueFont);
  const rootRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stageSize, setStageSize] = useState({ width: 1200, height: 640 });
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [singlePageIndex, setSinglePageIndex] = useState(0);
  const [rollDirection, setRollDirection] = useState<'up' | 'down'>('up');
  const [zoomIdx, setZoomIdx] = useState(0);
  const [committedZoom, setCommittedZoom] = useState(1);
  const [visualZoom, setVisualZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [fontVersion, setFontVersion] = useState(0);
  const [flipAnim, setFlipAnim] = useState<FlipAnimationState | null>(null);
  const flipAnimRef = useRef<FlipAnimationState | null>(null);
  const updateFlipAnim = useCallback(
    (
      next:
        | FlipAnimationState
        | null
        | ((prev: FlipAnimationState | null) => FlipAnimationState | null),
    ) => {
      if (typeof next === 'function') {
        const resolved = next(flipAnimRef.current);
        flipAnimRef.current = resolved;
        setFlipAnim(resolved);
      } else {
        flipAnimRef.current = next;
        setFlipAnim(next);
      }
    },
    [],
  );

  const [trackedFolderId, setTrackedFolderId] = useState<string>(folder.id);
  const [underStack, setUnderStack] = useState<UnderStackEntry[]>([]);
  const [stackAnim, setStackAnim] = useState<StackTransitionState | null>(null);
  const [stackDepth, setStackDepth] = useState(0);

  const stackOrderRef = useRef<string[]>([folder.id]);
  const prevActiveIndexRef = useRef<number>(activeIndex);
  const nextUnderUidRef = useRef<number>(1);
  const liveViewSnapshotRef = useRef<UnderFolderSnapshot>({
    folder,
    leftPage: null,
    rightPage: folder.pages[0] ?? null,
    wasSpread: true,
    flipAxis: getFolderFlipAxis(folder.pageAspectRatio),
    openSpreadFactor: 0,
    bookCenterShiftFrac: -0.5,
    savedSpreadIndex: 0,
    savedSinglePageIndex: 0,
  });
  const stackAnimFrameRef = useRef<number>(0);

  // SYNCHRONOUS prop-change transition setup BEFORE commit/paint -> ZERO 1-frame snap or flash!
  // Real physical desk stack:
  // - Selecting a folder ALREADY lying in `underStack` lifts that exact folder out from underneath
  //   (`pull-from-under`), restores its open/closed page state, pulls it clear, and lands it on top!
  // - Selecting a brand-new folder leaves the current stack calmly in place and brings the new folder
  //   in at 100% opacity from COMPLETELY OUTSIDE the camera viewport (left, right, or top)!
  if (trackedFolderId !== folder.id) {
    const outgoingSnapshot = liveViewSnapshotRef.current;
    const prevIdx = prevActiveIndexRef.current;
    prevActiveIndexRef.current = activeIndex;

    const existingUnderEntry =
      underStack.find((entry) => entry.snapshot.folder.id === folder.id) ?? null;
    const isReturningFromStack = existingUnderEntry !== null;

    const transition = computeFolderStackTransition(stackOrderRef.current, folder.id);
    stackOrderRef.current = transition.nextStackOrder;
    const animKey = Date.now();
    const entryUid = nextUnderUidRef.current++;

    const enterFrom: 'top' | 'left' | 'right' = Boolean(folder.pdfSource)
      ? 'top'
      : activeIndex > prevIdx
        ? 'right'
        : activeIndex < prevIdx
          ? 'left'
          : 'top';
    const pullSide: -1 | 1 = activeIndex < prevIdx ? -1 : 1;

    const maxValidSingle = Math.max(0, folder.pages.length - 1);
    const maxValidSpread =
      folder.pages.length <= 1 ? 0 : Math.floor(folder.pages.length / 2);
    const restoredSpread = existingUnderEntry
      ? Math.max(0, Math.min(maxValidSpread, existingUnderEntry.snapshot.savedSpreadIndex))
      : 0;
    const restoredSingle = existingUnderEntry
      ? Math.max(0, Math.min(maxValidSingle, existingUnderEntry.snapshot.savedSinglePageIndex))
      : 0;

    setTrackedFolderId(folder.id);
    setSpreadIndex(restoredSpread);
    setSinglePageIndex(restoredSingle);
    setRollDirection('up');
    setZoomIdx(0);
    setCommittedZoom(1);
    setVisualZoom(1);
    setPan({ x: 0, y: 0 });
    setFlipAnim(null);
    setStackDepth((d) => d + 1);
    setUnderStack((prev) => {
      // Physical uniqueness: remove the returning folder (and any stale copy of outgoing) from underStack,
      // then lay the outgoing top folder calmly onto the top of underStack.
      const withoutIncomingAndDup = prev.filter(
        (entry) =>
          entry.snapshot.folder.id !== folder.id &&
          entry.snapshot.folder.id !== outgoingSnapshot.folder.id,
      );
      return [...withoutIncomingAndDup, { uid: entryUid, snapshot: outgoingSnapshot }];
    });
    setStackAnim({
      mode: isReturningFromStack ? 'pull-from-under' : 'lay-on-top',
      topUnderUid: entryUid,
      progress: 0,
      key: animKey,
      enterFrom,
      pullSide,
      durationMs: isReturningFromStack ? 680 : 620,
    });
  }

  const visualZoomRef = useRef(1);
  const committedZoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const zoomAnimFrameRef = useRef<number>(0);
  const singleClickTimerRef = useRef<number>(0);

  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerId: number;
    mode: 'none' | 'curl-next' | 'curl-prev' | 'mobile-swipe';
  } | null>(null);
  // Gesture-aware non-passive wheel & trackpad horizontal/vertical scroll controller
  const wheelStateRef = useRef<{
    accum: number;
    lastTime: number;
    lastAbsDelta: number;
    lastDir: -1 | 0 | 1;
    inertiaLocked: boolean;
    zoomLatchUntil: number;
  }>({
    accum: 0,
    lastTime: 0,
    lastAbsDelta: 0,
    lastDir: 0,
    inertiaLocked: false,
    zoomLatchUntil: 0,
  });
  const animFrameRef = useRef<number>(0);
  const lastTapRef = useRef<number>(0);
  const hudTimerRef = useRef<number>(0);
  const [showDirHint, setShowDirHint] = useState(false);
  const dirHintShowTimerRef = useRef<number>(0);
  const dirHintHideTimerRef = useRef<number>(0);

  const dismissDirHint = useCallback(() => {
    window.clearTimeout(dirHintShowTimerRef.current);
    window.clearTimeout(dirHintHideTimerRef.current);
    setShowDirHint(false);
  }, []);

  const zoom = ZOOM_STEPS[zoomIdx] ?? 1;

  // Measure stage synchronously before first paint
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      setStageSize({
        width: Math.max(el.clientWidth, 300),
        height: Math.max(el.clientHeight, 360),
      });
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Re-render procedural brochure canvases in crisp real typography once Google Fonts finish loading
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (!active) return;
      proceduralPageCache.clear();
      setFontVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  // Reset imperative interaction refs immediately on folder switch & drive silky 60fps desk-stack rAF
  const activeStackAnimKey = stackAnim?.key ?? 0;
  const activeStackDurationMs = stackAnim?.durationMs ?? 620;
  useLayoutEffect(() => {
    cancelAnimationFrame(animFrameRef.current);
    cancelAnimationFrame(zoomAnimFrameRef.current);
    window.clearTimeout(singleClickTimerRef.current);
    flipAnimRef.current = null;
    committedZoomRef.current = 1;
    visualZoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    swipeStartRef.current = null;
    wheelStateRef.current.accum = 0;
    wheelStateRef.current.inertiaLocked = false;
  }, [folder.id]);

  useEffect(() => {
    if (!activeStackAnimKey) return;
    cancelAnimationFrame(stackAnimFrameRef.current);

    const durationMs = activeStackDurationMs;
    const startTime = performance.now();

    const stepStack = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      if (t < 1) {
        setStackAnim((prev) =>
          prev && prev.key === activeStackAnimKey ? { ...prev, progress: t } : prev,
        );
        stackAnimFrameRef.current = requestAnimationFrame(stepStack);
      } else {
        setStackAnim((prev) => (prev && prev.key === activeStackAnimKey ? null : prev));
      }
    };

    stackAnimFrameRef.current = requestAnimationFrame(stepStack);
    return () => {
      cancelAnimationFrame(stackAnimFrameRef.current);
    };
  }, [activeStackAnimKey, activeStackDurationMs]);

  // Fullscreen state + auto-hiding immersive HUD in fullscreen
  const bumpFullscreenHud = useCallback(() => {
    setHudVisible(true);
    window.clearTimeout(hudTimerRef.current);
    if (document.fullscreenElement) {
      hudTimerRef.current = window.setTimeout(() => {
        setHudVisible(false);
      }, 2800);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      setHudVisible(true);
      window.clearTimeout(hudTimerRef.current);
      if (fs) {
        hudTimerRef.current = window.setTimeout(() => setHudVisible(false), 2800);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      cancelAnimationFrame(animFrameRef.current);
      cancelAnimationFrame(zoomAnimFrameRef.current);
      cancelAnimationFrame(stackAnimFrameRef.current);
      window.clearTimeout(hudTimerRef.current);
      window.clearTimeout(singleClickTimerRef.current);
      window.clearTimeout(dirHintShowTimerRef.current);
      window.clearTimeout(dirHintHideTimerRef.current);
    };
  }, []);

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const flipAxis: FlipAxis = getFolderFlipAxis(folder.pageAspectRatio);
  const isVerticalFlip = flipAxis === 'vertical';
  const isSinglePageDoc = folder.pages.length <= 1;

  // Base layout at 100% zoom stays stable while smooth GPU camera zoom scales & 4K backing re-rasterizes!
  const baseMetrics = useMemo(
    () =>
      computeCrispRenderMetrics({
        containerWidth: stageSize.width,
        containerHeight: stageSize.height,
        devicePixelRatio: dpr,
        zoom: 1,
        pageAspectRatio: folder.pageAspectRatio,
        flipAxis,
        isSinglePage: isSinglePageDoc,
      }),
    [stageSize.width, stageSize.height, dpr, folder.pageAspectRatio, flipAxis, isSinglePageDoc],
  );

  const highResMetrics = useMemo(
    () =>
      computeCrispRenderMetrics({
        containerWidth: stageSize.width,
        containerHeight: stageSize.height,
        devicePixelRatio: dpr,
        zoom: committedZoom,
        pageAspectRatio: folder.pageAspectRatio,
        flipAxis,
        isSinglePage: isSinglePageDoc,
      }),
    [
      stageSize.width,
      stageSize.height,
      dpr,
      committedZoom,
      folder.pageAspectRatio,
      flipAxis,
      isSinglePageDoc,
    ],
  );

  // Reset zoom/pan cleanly whenever crossing between desktop spread and mobile single-page
  useEffect(() => {
    cancelAnimationFrame(zoomAnimFrameRef.current);
    setZoomIdx(0);
    committedZoomRef.current = 1;
    visualZoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setCommittedZoom(1);
    setVisualZoom(1);
    setPan({ x: 0, y: 0 });
  }, [baseMetrics.isSpread]);

  const spreads = useMemo(() => {
    const pages = folder.pages;
    const list: Array<[BrochurePageContent | null, BrochurePageContent | null]> = [];
    if (pages.length === 0) return list;
    list.push([null, pages[0]]);
    for (let i = 1; i < pages.length - 1; i += 2) {
      list.push([pages[i], pages[i + 1] ?? null]);
    }
    if (pages.length > 1 && pages.length % 2 === 0) {
      list.push([pages[pages.length - 1], null]);
    }
    return list;
  }, [folder.pages]);

  const maxStep = baseMetrics.isSpread ? spreads.length - 1 : folder.pages.length - 1;
  const currentStep = baseMetrics.isSpread ? spreadIndex : singlePageIndex;
  const canPrev = currentStep > 0;
  const canNext = currentStep < maxStep;

  const hasMultipleSteps = maxStep > 0;

  // Show the subtle icon-only directional arrow ONLY once per fresh load/refresh,
  // or when the layout switches between horizontal and portrait orientation.
  useEffect(() => {
    window.clearTimeout(dirHintShowTimerRef.current);
    window.clearTimeout(dirHintHideTimerRef.current);
    setShowDirHint(false);

    if (!hasMultipleSteps) {
      return;
    }

    const layoutKey = `${flipAxis}:${baseMetrics.isSpread ? 'spread' : 'single'}`;
    const isInitialVisit = !hasShownInitialDirHint;
    const orientationChanged =
      lastDirHintLayoutKey !== null && lastDirHintLayoutKey !== layoutKey;

    if (!isInitialVisit && !orientationChanged) {
      return;
    }

    hasShownInitialDirHint = true;
    lastDirHintLayoutKey = layoutKey;

    const enterDelayMs = orientationChanged ? 420 : 240;

    dirHintShowTimerRef.current = window.setTimeout(() => {
      setShowDirHint(true);
      dirHintHideTimerRef.current = window.setTimeout(() => {
        setShowDirHint(false);
      }, 2100);
    }, enterDelayMs);

    return () => {
      window.clearTimeout(dirHintShowTimerRef.current);
      window.clearTimeout(dirHintHideTimerRef.current);
    };
  }, [flipAxis, baseMetrics.isSpread, hasMultipleSteps]);

  // Immediately dismiss the directional hint once the user turns, drags, or zooms
  useEffect(() => {
    if (flipAnim || currentStep > 0 || zoom > 1) {
      dismissDirHint();
    }
  }, [flipAnim, currentStep, zoom, dismissDirHint]);

  // Pre-warm adjacent spread canvases (procedural or PDF) so every page turn & handoff blits in 0ms with ZERO flash
  useEffect(() => {
    const pagesToWarm: BrochurePageContent[] = [];
    if (baseMetrics.isSpread) {
      const nextSpread = spreads[spreadIndex + 1];
      const prevSpread = spreads[spreadIndex - 1];
      if (nextSpread) {
        if (nextSpread[0]) pagesToWarm.push(nextSpread[0]);
        if (nextSpread[1]) pagesToWarm.push(nextSpread[1]);
      }
      if (prevSpread) {
        if (prevSpread[0]) pagesToWarm.push(prevSpread[0]);
        if (prevSpread[1]) pagesToWarm.push(prevSpread[1]);
      }
    } else {
      if (folder.pages[singlePageIndex + 1]) pagesToWarm.push(folder.pages[singlePageIndex + 1]);
      if (folder.pages[singlePageIndex - 1]) pagesToWarm.push(folder.pages[singlePageIndex - 1]);
    }

    if (pagesToWarm.length === 0) return;
    let cancelled = false;
    const warmTimer = window.setTimeout(() => {
      if (cancelled) return;
      for (const p of pagesToWarm) {
        if (folder.pdfSource) {
          if (
            !getCachedPdfCanvas(
              folder.pdfSource.pdfDoc,
              p.pageNumber,
              highResMetrics.backingWidth,
              highResMetrics.backingHeight,
            )
          ) {
            const off = document.createElement('canvas');
            void renderPdfPageToCanvas(
              folder.pdfSource.pdfDoc,
              p.pageNumber,
              off,
              highResMetrics.backingWidth,
              highResMetrics.backingHeight,
            ).catch(() => {});
          }
        } else {
          getOrRenderProceduralCanvas(
            folder,
            p,
            highResMetrics.backingWidth,
            highResMetrics.backingHeight,
          );
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(warmTimer);
    };
  }, [
    folder,
    spreads,
    spreadIndex,
    singlePageIndex,
    baseMetrics.isSpread,
    highResMetrics.backingWidth,
    highResMetrics.backingHeight,
  ]);

  /**
   * Smooth C2-continuous easing for realistic flexible brochure page glide.
   * Updates spreadIndex and clears flipAnim in the same React batch so there is ZERO 1-frame jump.
   */
  const animateLeafTo = useCallback(
    (leaf: FlipAnimationState, targetProgress: number, onComplete: () => void) => {
      cancelAnimationFrame(animFrameRef.current);
      const startProgress = leaf.progress;
      const delta = targetProgress - startProgress;
      // Instant commit when user already dragged all the way to the endpoint (zero 300ms freeze!)
      if (Math.abs(delta) < 0.004) {
        onComplete();
        updateFlipAnim(null);
        return;
      }

      const duration = Math.max(130, Math.min(620, Math.abs(delta) * 600));
      const startTime = performance.now();
      let prevProgress = startProgress;
      let prevTime = startTime;

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        // Smooth C2 quintic ease-in-out for luxurious silky paper glide
        const eased = smootherstep(t);
        const progress = startProgress + delta * eased;
        const dt = Math.max(0.008, (now - prevTime) / 1000);
        const velocity = Math.abs(progress - prevProgress) / dt;
        prevProgress = progress;
        prevTime = now;

        if (t < 1) {
          updateFlipAnim({ ...leaf, progress, velocity, isDraggingLeaf: false });
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          // React 19 batches these two updates into ONE synchronous commit -> zero handoff glitch!
          onComplete();
          updateFlipAnim(null);
        }
      };

      animFrameRef.current = requestAnimationFrame(step);
    },
    [updateFlipAnim],
  );

  const triggerFlip = useCallback(
    (direction: 'next' | 'prev') => {
      if (flipAnimRef.current) return;
      window.clearTimeout(singleClickTimerRef.current);
      bumpFullscreenHud();

      if (baseMetrics.isSpread) {
        if (direction === 'next' && spreadIndex < spreads.length - 1) {
          setRollDirection('up');
          const curRight = spreads[spreadIndex][1];
          const nextLeft = spreads[spreadIndex + 1][0];
          if (curRight && nextLeft) {
            const leaf: FlipAnimationState = {
              direction: 'next',
              frontPage: curRight,
              backPage: nextLeft,
              progress: 0,
              velocity: 0,
              isDraggingLeaf: false,
            };
            updateFlipAnim(leaf);
            animateLeafTo(leaf, 1, () => {
              setSpreadIndex((s) => Math.min(spreads.length - 1, s + 1));
            });
            return;
          }
          setSpreadIndex((s) => Math.min(spreads.length - 1, s + 1));
        } else if (direction === 'prev' && spreadIndex > 0) {
          setRollDirection('down');
          const prevRight = spreads[spreadIndex - 1][1];
          const curLeft = spreads[spreadIndex][0];
          if (prevRight && curLeft) {
            const leaf: FlipAnimationState = {
              direction: 'prev',
              frontPage: prevRight,
              backPage: curLeft,
              progress: 1,
              velocity: 0,
              isDraggingLeaf: false,
            };
            updateFlipAnim(leaf);
            animateLeafTo(leaf, 0, () => {
              setSpreadIndex((s) => Math.max(0, s - 1));
            });
            return;
          }
          setSpreadIndex((s) => Math.max(0, s - 1));
        }
      } else {
        if (direction === 'next' && singlePageIndex < folder.pages.length - 1) {
          setRollDirection('up');
          setSinglePageIndex((p) => p + 1);
        } else if (direction === 'prev' && singlePageIndex > 0) {
          setRollDirection('down');
          setSinglePageIndex((p) => p - 1);
        }
      }
    },
    [
      bumpFullscreenHud,
      baseMetrics.isSpread,
      spreadIndex,
      spreads,
      singlePageIndex,
      folder.pages.length,
      animateLeafTo,
      updateFlipAnim,
    ],
  );

  /**
   * Smooth 440ms rAF camera zoom glide (quintic C2 smootherstep) to any target zoom step & focal pan.
   * Pre-warms the target 4K supersampled canvas during flight and commits native dimensions on arrival
   * so rest state is 100% vector-sharp with ZERO CSS scale-blur!
   */
  const animateZoomTo = useCallback(
    (nextIdx: number, targetPan: { x: number; y: number }) => {
      cancelAnimationFrame(zoomAnimFrameRef.current);
      window.clearTimeout(singleClickTimerRef.current);

      const safeIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, nextIdx));
      const targetZoom = ZOOM_STEPS[safeIdx] ?? 1;
      const startZoom = visualZoomRef.current;
      const startPan = { ...panRef.current };

      setZoomIdx(safeIdx);

      // Pre-warm visible page(s) at the destination 4K supersampled resolution during camera glide
      const targetMetrics = computeCrispRenderMetrics({
        containerWidth: stageSize.width,
        containerHeight: stageSize.height,
        devicePixelRatio: dpr,
        zoom: targetZoom,
        pageAspectRatio: folder.pageAspectRatio,
        flipAxis,
        isSinglePage: isSinglePageDoc,
      });
      const visiblePages: BrochurePageContent[] = [];
      if (baseMetrics.isSpread) {
        const curSpread = spreads[spreadIndex];
        if (curSpread?.[0]) visiblePages.push(curSpread[0]);
        if (curSpread?.[1]) visiblePages.push(curSpread[1]);
      } else {
        const p = folder.pages[singlePageIndex];
        if (p) visiblePages.push(p);
      }
      for (const p of visiblePages) {
        if (folder.pdfSource) {
          if (
            !getCachedPdfCanvas(
              folder.pdfSource.pdfDoc,
              p.pageNumber,
              targetMetrics.backingWidth,
              targetMetrics.backingHeight,
            )
          ) {
            const off = document.createElement('canvas');
            void renderPdfPageToCanvas(
              folder.pdfSource.pdfDoc,
              p.pageNumber,
              off,
              targetMetrics.backingWidth,
              targetMetrics.backingHeight,
            ).catch(() => {});
          }
        } else {
          getOrRenderProceduralCanvas(
            folder,
            p,
            targetMetrics.backingWidth,
            targetMetrics.backingHeight,
          );
        }
      }

      if (Math.abs(targetZoom - startZoom) < 0.004) {
        committedZoomRef.current = targetZoom;
        visualZoomRef.current = targetZoom;
        panRef.current = targetPan;
        setCommittedZoom(targetZoom);
        setVisualZoom(targetZoom);
        setPan(targetPan);
        return;
      }

      const duration = Math.abs(targetZoom - startZoom) > 1.0 ? 440 : 320;
      const startTime = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = smootherstep(t);
        const curZoom = startZoom + (targetZoom - startZoom) * eased;
        const curPan = {
          x: startPan.x + (targetPan.x - startPan.x) * eased,
          y: startPan.y + (targetPan.y - startPan.y) * eased,
        };

        visualZoomRef.current = curZoom;
        panRef.current = curPan;

        if (t < 1) {
          setVisualZoom(curZoom);
          setPan(curPan);
          zoomAnimFrameRef.current = requestAnimationFrame(step);
        } else {
          committedZoomRef.current = targetZoom;
          visualZoomRef.current = targetZoom;
          panRef.current = targetPan;
          // React 19 batches these into ONE commit -> native 4K resolution snaps in at scale(1) with 0ms flash!
          setCommittedZoom(targetZoom);
          setVisualZoom(targetZoom);
          setPan(targetPan);
        }
      };

      zoomAnimFrameRef.current = requestAnimationFrame(step);
    },
    [
      stageSize.width,
      stageSize.height,
      dpr,
      folder,
      baseMetrics.isSpread,
      spreads,
      spreadIndex,
      singlePageIndex,
    ],
  );

  const handleZoomIn = useCallback(() => {
    bumpFullscreenHud();
    const nextIdx = Math.min(ZOOM_STEPS.length - 1, zoomIdx + 1);
    const nextZoom = ZOOM_STEPS[nextIdx] ?? 1;
    const prevZoom = Math.max(1, visualZoomRef.current);
    const ratio = nextZoom / prevZoom;
    const maxPanX = baseMetrics.pageCssWidth * (nextZoom - 0.52);
    const maxPanY = baseMetrics.pageCssHeight * (nextZoom - 0.58) * 0.58;
    animateZoomTo(nextIdx, {
      x: Math.max(-maxPanX, Math.min(maxPanX, panRef.current.x * ratio)),
      y: Math.max(-maxPanY, Math.min(maxPanY, panRef.current.y * ratio)),
    });
  }, [bumpFullscreenHud, zoomIdx, baseMetrics.pageCssWidth, baseMetrics.pageCssHeight, animateZoomTo]);

  const handleZoomOut = useCallback(() => {
    bumpFullscreenHud();
    const nextIdx = Math.max(0, zoomIdx - 1);
    if (nextIdx === 0) {
      animateZoomTo(0, { x: 0, y: 0 });
      return;
    }
    const nextZoom = ZOOM_STEPS[nextIdx] ?? 1;
    const prevZoom = Math.max(1, visualZoomRef.current);
    const ratio = nextZoom / prevZoom;
    const maxPanX = baseMetrics.pageCssWidth * (nextZoom - 0.52);
    const maxPanY = baseMetrics.pageCssHeight * (nextZoom - 0.58) * 0.58;
    animateZoomTo(nextIdx, {
      x: Math.max(-maxPanX, Math.min(maxPanX, panRef.current.x * ratio)),
      y: Math.max(-maxPanY, Math.min(maxPanY, panRef.current.y * ratio)),
    });
  }, [bumpFullscreenHud, zoomIdx, baseMetrics.pageCssWidth, baseMetrics.pageCssHeight, animateZoomTo]);

  const toggleFullscreen = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Keyboard shortcuts (←, →, ↑, ↓, +, -, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || (isVerticalFlip && e.key === 'ArrowUp')) {
        e.preventDefault();
        triggerFlip('next');
      } else if (e.key === 'ArrowLeft' || (isVerticalFlip && e.key === 'ArrowDown')) {
        e.preventDefault();
        triggerFlip('prev');
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerFlip, handleZoomIn, handleZoomOut, toggleFullscreen, isVerticalFlip]);

  // Non-passive native Wheel & Trackpad Horizontal/Vertical Scroll Controller:
  // - Calls e.preventDefault() so horizontal trackpad swipes NEVER trigger browser back/forward bounce!
  // - Normalizes deltaMode (pixel / line / page) across Chrome, Firefox, macOS & Windows trackpads
  // - Filters decaying trackpad momentum tails cleanly so a single horizontal flick NEVER double-flips!
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      window.clearTimeout(singleClickTimerRef.current);
      const now = performance.now();
      const st = wheelStateRef.current;
      bumpFullscreenHud();

      const scaleMode = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const dx = e.deltaX * scaleMode;
      const dy = e.deltaY * scaleMode;

      if (e.ctrlKey || e.metaKey) {
        if (now < st.zoomLatchUntil) return;
        st.zoomLatchUntil = now + 240;
        if (dy < 0) handleZoomIn();
        else if (dy > 0) handleZoomOut();
        return;
      }

      if (zoom > 1) {
        const maxPanX = baseMetrics.pageCssWidth * (zoom - 0.52);
        const maxPanY = baseMetrics.pageCssHeight * (zoom - 0.58) * 0.58;
        const nextPan = {
          x: Math.max(-maxPanX, Math.min(maxPanX, panRef.current.x - dx)),
          y: Math.max(-maxPanY, Math.min(maxPanY, panRef.current.y - dy)),
        };
        panRef.current = nextPan;
        setPan(nextPan);
        return;
      }

      const dominant = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
      const absDom = Math.abs(dominant);
      if (absDom < 1.5) return;

      const dir: -1 | 1 = dominant > 0 ? 1 : -1;
      const dt = now - st.lastTime;

      // Unlock inertia cleanly after a real gesture pause (> 170ms) or deliberate direction reversal
      if (dt > 170 || (st.lastDir !== 0 && dir !== st.lastDir)) {
        st.inertiaLocked = false;
        st.accum = 0;
      }

      if (st.inertiaLocked) {
        // Stay locked throughout an active turn and while trackpad inertia is decaying
        if (flipAnimRef.current) {
          st.lastTime = now;
          st.lastAbsDelta = absDom;
          st.lastDir = dir;
          return;
        }
        // Only unlock early if a clear fresh flick acceleration spike arrives!
        if (absDom > st.lastAbsDelta * 1.45 + 8 && absDom >= 20) {
          st.inertiaLocked = false;
          st.accum = 0;
        } else {
          st.lastTime = now;
          st.lastAbsDelta = Math.min(st.lastAbsDelta, absDom);
          st.lastDir = dir;
          return;
        }
      }

      if (flipAnimRef.current) {
        st.lastTime = now;
        st.lastAbsDelta = absDom;
        st.lastDir = dir;
        return;
      }

      st.accum += dominant;
      st.lastTime = now;
      st.lastAbsDelta = absDom;
      st.lastDir = dir;

      const WHEEL_THRESHOLD = 56;
      if (st.accum >= WHEEL_THRESHOLD) {
        st.accum = 0;
        st.inertiaLocked = true;
        if (canNext) triggerFlip('next');
      } else if (st.accum <= -WHEEL_THRESHOLD) {
        st.accum = 0;
        st.inertiaLocked = true;
        if (canPrev) triggerFlip('prev');
      }
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, [
    bumpFullscreenHud,
    zoom,
    canNext,
    canPrev,
    triggerFlip,
    handleZoomIn,
    handleZoomOut,
    baseMetrics.pageCssWidth,
    baseMetrics.pageCssHeight,
  ]);

  // Smooth animated DEEP double-click / double-tap camera zoom (1.0x <-> 2.6x anchored on focal point!)
  const handleSmartZoomToggle = useCallback(
    (clientX: number, clientY: number) => {
      window.clearTimeout(singleClickTimerRef.current);
      bumpFullscreenHud();

      if (zoomIdx > 0 || visualZoomRef.current > 1.05) {
        animateZoomTo(0, { x: 0, y: 0 });
        return;
      }

      const targetZoom = ZOOM_STEPS[DOUBLE_CLICK_ZOOM_IDX];
      let targetPan = { x: 0, y: 0 };
      const stageEl = stageRef.current;
      if (stageEl) {
        const rect = stageEl.getBoundingClientRect();
        const offsetX = clientX - (rect.left + rect.width / 2);
        const offsetY = clientY - (rect.top + rect.height / 2);
        const maxPanX = baseMetrics.pageCssWidth * (targetZoom - 0.52);
        const maxPanY = baseMetrics.pageCssHeight * (targetZoom - 0.58) * 0.58;
        targetPan = {
          x: Math.max(-maxPanX, Math.min(maxPanX, -offsetX * (targetZoom - 1) * 0.78)),
          y: Math.max(-maxPanY, Math.min(maxPanY, -offsetY * (targetZoom - 1) * 0.78)),
        };
      }
      animateZoomTo(DOUBLE_CLICK_ZOOM_IDX, targetPan);
    },
    [bumpFullscreenHud, zoomIdx, baseMetrics.pageCssWidth, baseMetrics.pageCssHeight, animateZoomTo],
  );

  // Interactive Touch Swipe + Live Mouse Drag-to-Curl + Smooth Panning when zoomed
  const onPointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    bumpFullscreenHud();

    // Cancel pending single-click flip if a second click of a double-click arrives!
    if (e.detail >= 2) {
      window.clearTimeout(singleClickTimerRef.current);
    }

    if (e.pointerType === 'touch') {
      const now = performance.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        handleSmartZoomToggle(e.clientX, e.clientY);
        return;
      }
      lastTapRef.current = now;
    }

    if (zoom > 1) {
      cancelAnimationFrame(zoomAnimFrameRef.current);
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (flipAnimRef.current) return;

    swipeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerId: e.pointerId,
      mode: 'none',
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMoveStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFullscreen) bumpFullscreenHud();

    if (isPanning && zoom > 1) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      const maxPanX = baseMetrics.pageCssWidth * (zoom - 0.52);
      const maxPanY = baseMetrics.pageCssHeight * (zoom - 0.58) * 0.58;
      const nextPan = {
        x: Math.max(-maxPanX, Math.min(maxPanX, panStartRef.current.panX + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, panStartRef.current.panY + dy)),
      };
      panRef.current = nextPan;
      setPan(nextPan);
      return;
    }

    const swipe = swipeStartRef.current;
    if (!swipe || swipe.pointerId !== e.pointerId) return;

    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const primaryDelta = isVerticalFlip ? dy : dx;
    const crossDelta = isVerticalFlip ? dx : dy;
    const span = isVerticalFlip
      ? Math.max(180, baseMetrics.pageCssHeight * 1.12)
      : Math.max(220, baseMetrics.pageCssWidth * 1.12);

    if (swipe.mode === 'none') {
      if (Math.abs(primaryDelta) < 10 || Math.abs(primaryDelta) < Math.abs(crossDelta) * 0.9) {
        return;
      }
      window.clearTimeout(singleClickTimerRef.current);
      if (baseMetrics.isSpread) {
        if (primaryDelta < 0 && canNext) {
          const curRight = spreads[spreadIndex]?.[1];
          const nextLeft = spreads[spreadIndex + 1]?.[0];
          if (curRight && nextLeft) {
            swipe.mode = 'curl-next';
            setRollDirection('up');
            const initialProgress = Math.max(0.005, Math.min(1, -primaryDelta / span));
            updateFlipAnim({
              direction: 'next',
              frontPage: curRight,
              backPage: nextLeft,
              progress: initialProgress,
              velocity: 0,
              isDraggingLeaf: true,
            });
          }
        } else if (primaryDelta > 0 && canPrev) {
          const prevRight = spreads[spreadIndex - 1]?.[1];
          const curLeft = spreads[spreadIndex]?.[0];
          if (prevRight && curLeft) {
            swipe.mode = 'curl-prev';
            setRollDirection('down');
            const initialProgress = Math.max(0, Math.min(0.995, 1 - primaryDelta / span));
            updateFlipAnim({
              direction: 'prev',
              frontPage: prevRight,
              backPage: curLeft,
              progress: initialProgress,
              velocity: 0,
              isDraggingLeaf: true,
            });
          }
        }
      } else {
        swipe.mode = 'mobile-swipe';
      }
      return;
    }

    if (swipe.mode === 'curl-next') {
      const progress = Math.max(0, Math.min(1, -primaryDelta / span));
      updateFlipAnim((prev) => (prev ? { ...prev, progress, velocity: 0.5 } : prev));
    } else if (swipe.mode === 'curl-prev') {
      const progress = Math.max(0, Math.min(1, 1 - primaryDelta / span));
      updateFlipAnim((prev) => (prev ? { ...prev, progress, velocity: 0.5 } : prev));
    }
  };

  const onPointerUpStage = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore if capture already released
    }

    if (isPanning) {
      setIsPanning(false);
      return;
    }

    const swipe = swipeStartRef.current;
    if (!swipe || swipe.pointerId !== e.pointerId) return;
    swipeStartRef.current = null;

    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const primaryDelta = isVerticalFlip ? dy : dx;
    const elapsed = Math.max(16, performance.now() - swipe.time);
    const velocity = primaryDelta / elapsed;
    const activeLeaf = flipAnimRef.current;

    if (swipe.mode === 'curl-next' && activeLeaf) {
      const shouldCommit = activeLeaf.progress > 0.28 || velocity < -0.3;
      if (shouldCommit) {
        animateLeafTo(activeLeaf, 1, () => {
          setSpreadIndex((s) => Math.min(spreads.length - 1, s + 1));
        });
      } else {
        animateLeafTo(activeLeaf, 0, () => {});
      }
    } else if (swipe.mode === 'curl-prev' && activeLeaf) {
      const shouldCommit = activeLeaf.progress < 0.72 || velocity > 0.3;
      if (shouldCommit) {
        animateLeafTo(activeLeaf, 0, () => {
          setSpreadIndex((s) => Math.max(0, s - 1));
        });
      } else {
        animateLeafTo(activeLeaf, 1, () => {});
      }
    } else if (swipe.mode === 'mobile-swipe') {
      if ((primaryDelta < -36 || velocity < -0.28) && canNext) {
        setRollDirection('up');
        setSinglePageIndex((p) => Math.min(folder.pages.length - 1, p + 1));
      } else if ((primaryDelta > 36 || velocity > 0.28) && canPrev) {
        setRollDirection('down');
        setSinglePageIndex((p) => Math.max(0, p - 1));
      }
    } else if (Math.hypot(dx, dy) < 8 && elapsed < 300) {
      // Disambiguate single-click flip from double-click deep zoom (prevents accidental turn on dblclick!)
      const rect = e.currentTarget.getBoundingClientRect();
      const relPos = isVerticalFlip
        ? (e.clientY - rect.top) / rect.height
        : (e.clientX - rect.left) / rect.width;
      const dir: 'next' | 'prev' | null =
        relPos > 0.54 && canNext ? 'next' : relPos < 0.46 && canPrev ? 'prev' : null;
      if (dir) {
        window.clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = window.setTimeout(() => {
          triggerFlip(dir);
        }, 210);
      }
    }
  };

  // Drag & drop PDF directly onto viewer
  const handleDropPdf = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = Array.from(e.dataTransfer.files).find(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (file) {
      void onUploadPdf(file);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void onUploadPdf(file);
    }
    e.target.value = '';
  };

  const baseW = baseMetrics.pageCssWidth;
  const baseH = baseMetrics.pageCssHeight;
  // LOCK CSS layout dimensions at baseW x baseH across ALL zoom levels!
  // Zoom runs 100% on the GPU (`scale(visualZoom)`) while ONLY `<canvas>` backing pixels upgrade
  // up to 4096px (`highResMetrics`) -> razor-sharp 4K zoomed PDF/text with ZERO shadow/layout jump!
  const displayW = baseW;
  const displayH = baseH;
  const cameraScale = visualZoom;
  const isCameraAtRest =
    Math.abs(cameraScale - 1) < 0.0002 && Math.abs(pan.x) < 0.05 && Math.abs(pan.y) < 0.05;

  const [leftPage, rightPage] = baseMetrics.isSpread
    ? spreads[spreadIndex] ?? [null, folder.pages[0]]
    : [null, folder.pages[singlePageIndex] ?? folder.pages[0]];

  const underLeftPage =
    flipAnim?.direction === 'prev' ? spreads[spreadIndex - 1]?.[0] ?? null : leftPage;
  const underRightPage =
    flipAnim?.direction === 'next' ? spreads[spreadIndex + 1]?.[1] ?? null : rightPage;

  // Dynamic live page label (updates smoothly as soon as leaf passes halfway!)
  const displayedSpreadIndex = useMemo(() => {
    if (!baseMetrics.isSpread || !flipAnim) return spreadIndex;
    if (flipAnim.direction === 'next' && flipAnim.progress > 0.5) {
      return Math.min(spreads.length - 1, spreadIndex + 1);
    }
    if (flipAnim.direction === 'prev' && flipAnim.progress < 0.5) {
      return Math.max(0, spreadIndex - 1);
    }
    return spreadIndex;
  }, [baseMetrics.isSpread, flipAnim, spreadIndex, spreads.length]);

  const [labelLeft, labelRight] = baseMetrics.isSpread
    ? spreads[displayedSpreadIndex] ?? [null, folder.pages[0]]
    : [null, folder.pages[singlePageIndex] ?? folder.pages[0]];

  const pageLabel = baseMetrics.isSpread
    ? labelLeft && labelRight
      ? `${labelLeft.pageNumber}–${labelRight.pageNumber} / ${folder.pageCount}`
      : `${(labelLeft ?? labelRight)?.pageNumber ?? 1} / ${folder.pageCount}`
    : `${singlePageIndex + 1} / ${folder.pageCount}`;

  // =========================================================================
  // 100% Continuous 3D Book Kinematics (Zero Jump, Continuous Shadow & Bend!)
  // =========================================================================
  const hasSingleBackCover = spreads.length > 1 && spreads[spreads.length - 1]?.[1] === null;
  const isOpeningCover = baseMetrics.isSpread && spreadIndex === 0 && flipAnim?.direction === 'next';
  const isClosingCover = baseMetrics.isSpread && spreadIndex === 1 && flipAnim?.direction === 'prev';
  const isClosingBack =
    baseMetrics.isSpread &&
    hasSingleBackCover &&
    spreadIndex === spreads.length - 2 &&
    flipAnim?.direction === 'next';
  const isOpeningBack =
    baseMetrics.isSpread &&
    hasSingleBackCover &&
    spreadIndex === spreads.length - 1 &&
    flipAnim?.direction === 'prev';

  const curlNorm = flipAnim ? flipAnim.progress : 0; // 0 = right, 1 = left

  const kinematics = computeFlipbookLeafKinematics({
    isSpread: baseMetrics.isSpread,
    displayW: isVerticalFlip ? displayH : displayW,
    spineBendDeg: SPINE_BEND_DEG,
    hasUnderLeft: Boolean(underLeftPage),
    hasUnderRight: Boolean(underRightPage),
    isFlipping: Boolean(flipAnim),
    curlNorm,
    isOpeningCover,
    isClosingCover,
    isClosingBack,
    isOpeningBack,
  });

  const {
    openSpreadFactor,
    bookCenterShiftX: rawBookCenterShiftAxis,
  } = kinematics;
  // Lock resting spread onto the exact physical display pixel grid (ZERO 0.5px subpixel text softness!)
  const bookCenterShiftAxis = flipAnim
    ? rawBookCenterShiftAxis
    : Math.round(rawBookCenterShiftAxis * dpr) / dpr;

  // Smoothly retract the paper-stack thickness edge BEFORE a cover closes so zero white/cream
  // edge ever protrudes past a dark closing or closed cover!
  const paperEdgeStrength = Math.max(0, Math.min(1, (openSpreadFactor - 0.18) / 0.82));
  const paperEdgePx = (1.5 * paperEdgeStrength).toFixed(2);
  const paperEdgeAlpha = (0.68 * paperEdgeStrength).toFixed(3);

  // Smooth continuous shadow fade as user zooms in OR switches folders -> ZERO shadow snap!
  const shadowZoomFade = Math.max(0, Math.min(1, 1 - (visualZoom - 1) * 3.2));

  // Keep a live pixel-accurate snapshot of the CURRENT active folder so clicking another folder
  // leaves this exact folder (closed cover OR open spread!) lying calmly in place with ZERO jump!
  const axisSpanForShift = Math.max(1, isVerticalFlip ? displayH : displayW);
  liveViewSnapshotRef.current = {
    folder,
    leftPage: baseMetrics.isSpread ? (underLeftPage ?? null) : null,
    rightPage: baseMetrics.isSpread
      ? (underRightPage ?? (underLeftPage ? null : folder.pages[0] ?? null))
      : (rightPage ?? folder.pages[0] ?? null),
    wasSpread: baseMetrics.isSpread,
    flipAxis,
    openSpreadFactor,
    bookCenterShiftFrac: baseMetrics.isSpread ? bookCenterShiftAxis / axisSpanForShift : 0,
    savedSpreadIndex: spreadIndex,
    savedSinglePageIndex: singlePageIndex,
  };

  // Pre-compute resting layout metrics per folder ID so EVERY layer in the desk stack renders cleanly
  const underMetricsByFolderId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeCrispRenderMetrics>>();
    for (const f of folders) {
      map.set(
        f.id,
        computeCrispRenderMetrics({
          containerWidth: stageSize.width,
          containerHeight: stageSize.height,
          devicePixelRatio: dpr,
          zoom: 1,
          pageAspectRatio: f.pageAspectRatio,
          flipAxis: getFolderFlipAxis(f.pageAspectRatio),
          isSinglePage: f.pages.length <= 1,
        }),
      );
    }
    return map;
  }, [folders, stageSize.width, stageSize.height, dpr]);

  // Compute true visual width & height so off-camera entrances start 100% outside viewport
  // and pull-from-under opens genuine horizontal air-gap clearance around single covers & open spreads!
  const activeVisualW =
    baseMetrics.isSpread && !isVerticalFlip && underLeftPage && underRightPage
      ? displayW * 2
      : displayW;
  const activeVisualH =
    baseMetrics.isSpread && isVerticalFlip && underLeftPage && underRightPage
      ? displayH * 2
      : displayH;

  let maxUnderVisualW = activeVisualW;
  for (const entry of underStack) {
    const m = underMetricsByFolderId.get(entry.snapshot.folder.id);
    if (!m) continue;
    const isHorizOpen =
      entry.snapshot.wasSpread &&
      m.isSpread &&
      entry.snapshot.flipAxis !== 'vertical' &&
      Boolean(entry.snapshot.leftPage && entry.snapshot.rightPage);
    const w = isHorizOpen ? m.pageCssWidth * 2 : m.pageCssWidth;
    if (w > maxUnderVisualW) maxUnderVisualW = w;
  }

  const stackClearanceW = Math.min(
    Math.max(activeVisualW, (activeVisualW + maxUnderVisualW) * 0.52),
    Math.max(activeVisualW, stageSize.width * 0.64),
  );

  // Pure 60fps desk-stack transforms driven by computeDeskStackPose:
  // - Brand-new folder -> enters 100% solid (opacity: 1) from outside camera view (left/right/top)
  // - Returning folder -> physically pulled out from underneath underStack (zIndex: 2 -> 34) and landed on top!
  const stackPose = stackAnim
    ? computeDeskStackPose(stackAnim.mode, stackAnim.progress, stackClearanceW, {
        stageWidth: stageSize.width,
        stageHeight: stageSize.height,
        pageHeight: activeVisualH,
        enterFrom: stackAnim.enterFrom,
        pullSide: stackAnim.pullSide,
        stayPutUnder: true,
      })
    : null;
  const groundShadowFade = (stackPose ? stackPose.groundShadowOpacity : 1) * shadowZoomFade;
  const airborneShadowStyle =
    stackPose && stackPose.activeShadowAlpha > 0.002
      ? {
          boxShadow: `0 ${stackPose.activeShadowY.toFixed(1)}px ${stackPose.activeShadowBlur.toFixed(1)}px rgba(14, 9, 4, ${stackPose.activeShadowAlpha.toFixed(3)})`,
        }
      : null;

  // Unified architectural studio lighting matching our upper-left 3D key light (lx = -0.34).
  // Consistent across BOTH Non-FS and Fullscreen — Fullscreen only deepens outer framing subtly!
  const studioWallTopLeft = isDarkPage
    ? shiftHexLuminance(theme.pageBg, isFullscreen ? 0.09 : 0.12)
    : shiftHexLuminance(theme.pageBg, isFullscreen ? 0.04 : 0.08);
  const studioWallMid = isDarkPage
    ? shiftHexLuminance(theme.pageBg, isFullscreen ? -0.04 : 0.01)
    : shiftHexLuminance(theme.pageBg, isFullscreen ? -0.04 : -0.01);
  const studioWallCorner = isDarkPage
    ? shiftHexLuminance(theme.pageBg, isFullscreen ? -0.34 : -0.24)
    : shiftHexLuminance(theme.pageBg, isFullscreen ? -0.14 : -0.095);

  const softboxTint = hexToRgba(
    theme.lightColor,
    isDarkPage ? (isFullscreen ? 0.075 : 0.09) : isFullscreen ? 0.18 : 0.22,
  );
  const softboxMidTint = hexToRgba(
    theme.lightColor,
    isDarkPage ? (isFullscreen ? 0.025 : 0.03) : isFullscreen ? 0.06 : 0.08,
  );
  const studioVignetteColor = isDarkPage
    ? `rgba(4, 5, 4, ${isFullscreen ? 0.42 : 0.28})`
    : `rgba(22, 17, 11, ${isFullscreen ? 0.14 : 0.085})`;

  const studioBackdropCss = [
    `radial-gradient(ellipse 76% 66% at 27% 15%, ${softboxTint} 0%, ${softboxMidTint} 44%, transparent 78%)`,
    `radial-gradient(ellipse 88% 82% at 50% 48%, transparent 50%, ${studioVignetteColor} 100%)`,
    `linear-gradient(150deg, ${studioWallTopLeft} 0%, ${studioWallMid} 52%, ${studioWallCorner} 100%)`,
  ].join(', ');

  const dirHintVisible = showDirHint && maxStep > 0 && canNext && !flipAnim && zoom === 1;
  const dirHintButtonStyle = {
    backgroundColor: isDarkPage
      ? hexToRgba(theme.plaqueBg, 0.78)
      : hexToRgba('#fcfaf4', 0.86),
    color: isDarkPage ? theme.accentColor : theme.pageText,
    border: `1px solid ${hexToRgba(isDarkPage ? theme.accentColor : theme.pageText, isDarkPage ? 0.34 : 0.16)}`,
    boxShadow: '0 8px 22px rgba(10, 8, 4, 0.16)',
    backdropFilter: 'blur(8px)',
  };

  return (
    <section
      ref={rootRef}
      data-testid="folder-flipbook-viewer"
      data-active-folder={folder.id}
      data-flip-axis={flipAxis}
      data-is-spread={String(baseMetrics.isSpread)}
      data-zoom={Number(visualZoom.toFixed(2))}
      data-target-zoom={zoom}
      data-stack-mode={stackAnim?.mode ?? 'idle'}
      data-stack-depth={stackDepth}
      data-page-label={pageLabel}
      aria-label={folder.title}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDropPdf}
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none transition-colors duration-300"
      style={{
        backgroundColor: studioWallMid,
        backgroundImage: studioBackdropCss,
        color: theme.pageText,
      }}
    >
      {/* Subtle tactile matte plaster / cotton-paper studio micro-grain (eliminates gradient banding in FS & Non-FS) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          backgroundImage: STUDIO_GRAIN_SVG,
          backgroundRepeat: 'repeat',
          backgroundSize: '180px 180px',
          opacity: isDarkPage ? 0.045 : 0.032,
          mixBlendMode: isDarkPage ? 'soft-light' : 'multiply',
        }}
      />

      {/* Hidden Real Local PDF Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileInputChange}
        className="hidden"
        aria-label="Selecteer een eigen PDF-folder"
      />

      {/* Top Navigation, Sliding Title Rail & Eigen PDF Picker (z-30 cleanly above stage!) */}
      <header
        className={`relative z-30 flex flex-wrap items-center justify-between gap-2 px-4 pt-14 pb-1 transition-all duration-300 md:px-8 md:pt-4 ${
          isFullscreen && !hudVisible
            ? 'pointer-events-none -translate-y-3 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <nav
          aria-label="Verder ontdekken"
          className="hidden items-center gap-5 text-xs font-semibold md:flex"
          style={{ color: theme.pageText }}
        >
          <a
            href="#aanbiedingen"
            onClick={(e) => {
              e.preventDefault();
              onSelectFolder(Math.min(2, folders.length - 1));
            }}
            className="whitespace-nowrap shrink-0 transition-opacity hover:opacity-75 hover:underline"
          >
            Aanbiedingen
          </a>
          <a
            href="#catalogus"
            onClick={(e) => {
              e.preventDefault();
              onSelectFolder(0);
            }}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity hover:opacity-75 hover:underline"
          >
            <span>Catalogus</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </nav>

        {/* Folder Tabs + Sliding Editorial Title */}
        <div className="mx-auto flex flex-col items-center gap-1.5 md:mx-0">
          <div
            className="flex flex-wrap items-center justify-center gap-1 rounded-full p-1"
            style={{ backgroundColor: hexToRgba(theme.pageText, isDarkPage ? 0.14 : 0.08) }}
            role="tablist"
            aria-label="Kies folder"
          >
            {folders.map((f, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectFolder(idx)}
                  className="whitespace-nowrap shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-all sm:px-3.5 sm:text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={
                    active
                      ? {
                          backgroundColor: isDarkPage ? theme.accentColor : theme.plaqueBg,
                          color: isDarkPage ? '#0e1713' : theme.plaqueText,
                        }
                      : {
                          color: hexToRgba(theme.pageText, 0.8),
                        }
                  }
                >
                  {f.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Sliding Title Rail matching original VLKT flipbook */}
          <div className="h-5 overflow-hidden text-center" aria-live="polite">
            <strong
              key={folder.id}
              className="animate-title-slide block text-sm font-semibold tracking-tight"
              style={{ color: theme.pageText, fontFamily: displayFontCss }}
            >
              {folder.title}
            </strong>
          </div>
        </div>

        {/* Clean Eigen PDF Selector Button + Zoom Readout */}
        <div className="mx-auto flex items-center gap-2.5 md:mx-0 md:justify-end">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingPdf}
            data-testid="upload-pdf-button"
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all disabled:opacity-60"
            style={{
              borderColor: hexToRgba(theme.pageText, 0.2),
              backgroundColor: isDarkPage ? hexToRgba(theme.plaqueBg, 0.9) : '#fcfaf4',
              color: isDarkPage ? theme.plaqueText : theme.pageText,
            }}
          >
            {isUploadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: theme.accentColor }} />
            ) : (
              <FileUp className="h-3.5 w-3.5" style={{ color: theme.accentColor }} />
            )}
            <span>{isUploadingPdf ? 'PDF laden…' : 'Eigen PDF kiezen'}</span>
          </button>

          <span
            className="hidden w-12 text-right font-mono text-xs tabular-nums md:inline"
            style={{ color: hexToRgba(theme.pageText, 0.68) }}
          >
            {Math.round(visualZoom * 100)}%
          </span>
        </div>
      </header>

      {uploadError && (
        <div
          role="alert"
          className="mx-auto mt-1 rounded-full bg-[#4a1c17] px-4 py-1 text-xs font-medium text-[#fcf4ec] shadow-sm"
        >
          {uploadError}
        </div>
      )}

      {/* Main High-DPI Curved 3D Brochure Stage (overflow-visible -> ZERO top-edge clipping!) */}
      <div
        ref={stageRef}
        onPointerDown={onPointerDownStage}
        onPointerMove={onPointerMoveStage}
        onPointerUp={onPointerUpStage}
        onPointerCancel={onPointerUpStage}
        onDoubleClick={(e) => handleSmartZoomToggle(e.clientX, e.clientY)}
        className={`relative z-10 flex min-h-0 flex-1 touch-none overscroll-none items-center justify-center overflow-visible px-3 pb-4 pt-2 select-none ${
          zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'
        }`}
      >
        {/* Smooth 60fps Animated Camera Zoom & Pan Rig (native pixel-locked compositing at rest!) */}
        <div
          style={{
            transform: isCameraAtRest
              ? 'none'
              : `translate3d(${pan.x.toFixed(2)}px, ${pan.y.toFixed(2)}px, 0) scale(${cameraScale.toFixed(5)})`,
            transformOrigin: 'center center',
            willChange: isCameraAtRest ? 'auto' : 'transform',
          }}
        >
          <div className="relative flex items-center justify-center">
            {/* Real Physical Desk Stack: every previously viewed folder stays on the desk at most ONCE
                in exact chronological order. Moves cohesively during pull-from-under while the returning
                brochure slides cleanly out from underneath (`zIndex: 2` < `zIndex: 12` -> `zIndex: 34`)! */}
            {shadowZoomFade > 0.002 && underStack.length > 0 && (
              <div
                data-testid="desk-stack-under-group"
                className="pointer-events-none absolute inset-0"
                style={{
                  zIndex: 12,
                  transform:
                    stackPose &&
                    (Math.abs(stackPose.underX) > 0.01 ||
                      Math.abs(stackPose.underY) > 0.01 ||
                      Math.abs(stackPose.underRotate) > 0.01 ||
                      Math.abs(stackPose.underScale - 1) > 0.0005)
                      ? `translate3d(${stackPose.underX.toFixed(2)}px, ${stackPose.underY.toFixed(2)}px, 0) scale(${stackPose.underScale.toFixed(4)}) rotate(${stackPose.underRotate.toFixed(2)}deg)`
                      : 'none',
                  willChange: stackPose && stackAnim?.mode === 'pull-from-under' ? 'transform' : 'auto',
                }}
              >
                {underStack.map((entry, idx) => {
                  const snap = entry.snapshot;
                  const uMetrics = underMetricsByFolderId.get(snap.folder.id);
                  if (!uMetrics) return null;

                  const depthFromTop = underStack.length - idx;
                  const layerStyle = computeUnderLayerStyle(depthFromTop);
                  const isJustBuriedTop = stackAnim !== null && stackAnim.topUnderUid === entry.uid;

                  const uW = uMetrics.pageCssWidth;
                  const uH = uMetrics.pageCssHeight;
                  const uBackW = uMetrics.backingWidth;
                  const uBackH = uMetrics.backingHeight;
                  const uIsSpread = snap.wasSpread && uMetrics.isSpread;
                  const uIsVert = snap.flipAxis === 'vertical';
                  const uBoxW = uIsSpread && !uIsVert ? uW * 2 : uW;
                  const uBoxH = uIsSpread && uIsVert ? uH * 2 : uH;
                  const uShiftPx =
                    Math.round(snap.bookCenterShiftFrac * (uIsVert ? uH : uW) * dpr) / dpr;
                  const uBrightness =
                    isJustBuriedTop && stackPose ? stackPose.underBrightness : layerStyle.brightness;
                  const uOpacity =
                    (isJustBuriedTop && stackPose ? stackPose.underOpacity : layerStyle.opacity) *
                    shadowZoomFade;

                  return (
                    <div
                      key={`under-${entry.uid}`}
                      data-testid={
                        depthFromTop === 1 ? 'desk-stack-under-folder' : 'desk-stack-deep-folder'
                      }
                      data-stack-layer-depth={depthFromTop}
                      aria-hidden="true"
                      className="pointer-events-none absolute"
                      style={{
                        left: '50%',
                        top: '50%',
                        marginLeft: `${-uBoxW / 2}px`,
                        marginTop: `${-uBoxH / 2}px`,
                        width: `${uBoxW}px`,
                        height: `${uBoxH}px`,
                        zIndex: 1 + idx,
                        transform:
                          uIsSpread && Math.abs(uShiftPx) > 0.01
                            ? uIsVert
                              ? `translate3d(0, ${uShiftPx.toFixed(2)}px, 0)`
                              : `translate3d(${uShiftPx.toFixed(2)}px, 0, 0)`
                            : 'none',
                        filter: `brightness(${uBrightness.toFixed(3)})`,
                        opacity: uOpacity,
                        transition: isJustBuriedTop
                          ? 'none'
                          : 'opacity 520ms ease-out, filter 420ms ease-out',
                        willChange: isJustBuriedTop ? 'opacity, filter' : 'auto',
                      }}
                    >
                      {uIsSpread && uIsVert ? (
                        <>
                          {snap.leftPage && (
                            <div
                              className="absolute top-0 left-0 overflow-hidden rounded-t-[2px]"
                              style={{
                                width: `${uW}px`,
                                height: `${uH}px`,
                                boxShadow: '0 4px 16px rgba(10, 7, 3, 0.16)',
                              }}
                            >
                              <CrispPageCanvas
                                folder={snap.folder}
                                page={snap.leftPage}
                                cssWidth={uW}
                                cssHeight={uH}
                                backingWidth={uBackW}
                                backingHeight={uBackH}
                                side="top"
                                spineIntensity={snap.openSpreadFactor}
                                fontVersion={fontVersion}
                              />
                            </div>
                          )}
                          {snap.rightPage && (
                            <div
                              className="absolute left-0 overflow-hidden rounded-b-[2px]"
                              style={{
                                top: `${uH}px`,
                                width: `${uW}px`,
                                height: `${uH}px`,
                                boxShadow: '0 6px 18px rgba(10, 7, 3, 0.18)',
                              }}
                            >
                              <CrispPageCanvas
                                folder={snap.folder}
                                page={snap.rightPage}
                                cssWidth={uW}
                                cssHeight={uH}
                                backingWidth={uBackW}
                                backingHeight={uBackH}
                                side="bottom"
                                spineIntensity={snap.openSpreadFactor}
                                fontVersion={fontVersion}
                              />
                            </div>
                          )}
                        </>
                      ) : uIsSpread ? (
                        <>
                          {snap.leftPage && (
                            <div
                              className="absolute top-0 left-0 overflow-hidden rounded-l-[2px]"
                              style={{
                                width: `${uW}px`,
                                height: `${uH}px`,
                                boxShadow: '0 6px 18px rgba(10, 7, 3, 0.16)',
                              }}
                            >
                              <CrispPageCanvas
                                folder={snap.folder}
                                page={snap.leftPage}
                                cssWidth={uW}
                                cssHeight={uH}
                                backingWidth={uBackW}
                                backingHeight={uBackH}
                                side="left"
                                spineIntensity={snap.openSpreadFactor}
                                fontVersion={fontVersion}
                              />
                            </div>
                          )}
                          {snap.rightPage && (
                            <div
                              className="absolute top-0 overflow-hidden rounded-r-[2px]"
                              style={{
                                left: `${uW}px`,
                                width: `${uW}px`,
                                height: `${uH}px`,
                                boxShadow: '0 6px 18px rgba(10, 7, 3, 0.16)',
                              }}
                            >
                              <CrispPageCanvas
                                folder={snap.folder}
                                page={snap.rightPage}
                                cssWidth={uW}
                                cssHeight={uH}
                                backingWidth={uBackW}
                                backingHeight={uBackH}
                                side="right"
                                spineIntensity={snap.openSpreadFactor}
                                fontVersion={fontVersion}
                              />
                            </div>
                          )}
                        </>
                      ) : (
                        (snap.rightPage ?? snap.folder.pages[0]) && (
                          <div
                            className="relative overflow-hidden rounded-[2px]"
                            style={{
                              width: `${uW}px`,
                              height: `${uH}px`,
                              boxShadow: '0 6px 18px rgba(10, 7, 3, 0.18)',
                            }}
                          >
                            <CrispPageCanvas
                              folder={snap.folder}
                              page={(snap.rightPage ?? snap.folder.pages[0])!}
                              cssWidth={uW}
                              cssHeight={uH}
                              backingWidth={uBackW}
                              backingHeight={uBackH}
                              side={uIsVert ? 'single-top' : 'single'}
                              fontVersion={fontVersion}
                            />
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div
              key={`active-${folder.id}`}
              className="flipbook-perspective relative flex flex-col items-center justify-center"
              style={{
                zIndex: stackPose ? stackPose.activeZIndex : 30,
                transform: stackPose
                  ? `translate3d(${stackPose.activeX.toFixed(2)}px, ${stackPose.activeY.toFixed(2)}px, 0) scale(${stackPose.activeScale.toFixed(4)}) rotate(${stackPose.activeRotate.toFixed(2)}deg)`
                  : 'none',
                filter:
                  stackPose && stackPose.activeBrightness < 0.999
                    ? `brightness(${stackPose.activeBrightness.toFixed(3)})`
                    : 'none',
                opacity: stackPose ? stackPose.activeOpacity : 1,
                willChange: stackPose ? 'transform, opacity' : 'auto',
              }}
            >
              {baseMetrics.isSpread && isVerticalFlip ? (
                /* =====================================================================
                   LANDSCAPE TOP-BOUND HORIZONTAL SPREAD (FLIPS UPWARD / DOWNWARD!)
                   ===================================================================== */
                <div
                  className="relative"
                  style={{
                    width: `${displayW}px`,
                    height: `${displayH * 2}px`,
                    transform: `translate3d(0, ${bookCenterShiftAxis}px, 0)`,
                  }}
                >
                  {/* Clean GPU-composited airborne shadow while gliding onto stack (replaces glitchy CSS filter drop-shadow!) */}
                  {airborneShadowStyle && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-0 rounded-[2px]"
                      style={{
                        left: 0,
                        top: `${underLeftPage ? 0 : displayH}px`,
                        width: `${displayW}px`,
                        height: `${underLeftPage && underRightPage ? displayH * 2 : displayH}px`,
                        ...airborneShadowStyle,
                      }}
                    />
                  )}
                  {/* Clean Feathered Ground Contact Shadow positioned strictly beneath the actual resting bottom edge */}
                  <div
                    aria-hidden="true"
                    data-testid="book-ground-shadow"
                    className="pointer-events-none absolute z-0"
                    style={{
                      left: '-24px',
                      width: `${displayW + 48}px`,
                      top: `${(underRightPage ? displayH * 2 : displayH) - 24}px`,
                      height: '56px',
                      opacity: groundShadowFade,
                      background:
                        'radial-gradient(ellipse 50% 48% at 50% 42%, rgba(12, 9, 5, 0.26) 0%, rgba(12, 9, 5, 0.12) 44%, rgba(12, 9, 5, 0.03) 74%, transparent 100%)',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-0"
                    style={{
                      left: '-4px',
                      width: `${displayW + 8}px`,
                      top: `${(underRightPage ? displayH * 2 : displayH) - 7}px`,
                      height: '16px',
                      opacity: groundShadowFade,
                      background:
                        'radial-gradient(ellipse 50% 50% at 50% 42%, rgba(10, 7, 3, 0.34) 0%, rgba(10, 7, 3, 0.12) 58%, transparent 100%)',
                    }}
                  />

                  {/* VERTICAL SPREAD BOOK LAYER: Top & Bottom resting pages + Upward/Downward Curved Turn Canvas */}
                  <div
                    className="relative z-10"
                    style={{
                      width: `${displayW}px`,
                      height: `${displayH * 2}px`,
                    }}
                  >
                    {/* Top Resting Page (outer edge at top, horizontal spine crease at bottom) */}
                    {underLeftPage && (
                      <div
                        className="absolute top-0 left-0 z-10 overflow-hidden rounded-t-[2px]"
                        style={{
                          width: `${displayW}px`,
                          height: `${displayH}px`,
                          boxShadow:
                            paperEdgeStrength > 0.01
                              ? `0 -${paperEdgePx}px 0 0 rgba(238, 231, 217, ${paperEdgeAlpha})`
                              : 'none',
                        }}
                      >
                        <CrispPageCanvas
                          folder={folder}
                          page={underLeftPage}
                          cssWidth={displayW}
                          cssHeight={displayH}
                          backingWidth={highResMetrics.backingWidth}
                          backingHeight={highResMetrics.backingHeight}
                          side="top"
                          spineIntensity={openSpreadFactor}
                          fontVersion={fontVersion}
                        />
                      </div>
                    )}

                    {/* Bottom Resting Page (horizontal spine crease at top, outer edge at bottom) */}
                    {underRightPage && (
                      <div
                        className="absolute left-0 z-10 overflow-hidden rounded-b-[2px]"
                        style={{
                          top: `${displayH}px`,
                          width: `${displayW}px`,
                          height: `${displayH}px`,
                          boxShadow:
                            paperEdgeStrength > 0.01
                              ? `0 ${paperEdgePx}px 0 0 rgba(238, 231, 217, ${paperEdgeAlpha})`
                              : 'none',
                        }}
                      >
                        <CrispPageCanvas
                          folder={folder}
                          page={underRightPage}
                          cssWidth={displayW}
                          cssHeight={displayH}
                          backingWidth={highResMetrics.backingWidth}
                          backingHeight={highResMetrics.backingHeight}
                          side="bottom"
                          spineIntensity={openSpreadFactor}
                          fontVersion={fontVersion}
                        />
                      </div>
                    )}

                    {/* Single-Canvas 48-Strip Curved Vertical Upward/Downward Page Turn */}
                    {flipAnim && (
                      <CurvedTurnCanvas
                        folder={folder}
                        frontPage={flipAnim.frontPage}
                        backPage={flipAnim.backPage}
                        displayW={displayW}
                        displayH={displayH}
                        backingWidth={highResMetrics.backingWidth}
                        backingHeight={highResMetrics.backingHeight}
                        progress={flipAnim.progress}
                        direction={flipAnim.direction}
                        flipAxis="vertical"
                        hasUnderLeft={Boolean(underLeftPage)}
                        hasUnderRight={Boolean(underRightPage)}
                        spineShadowStrength={openSpreadFactor}
                        renderZoom={committedZoom}
                        fontVersion={fontVersion}
                      />
                    )}
                  </div>

                  {/* Temporary icon-only upward turn arrow (ZERO text) */}
                  <button
                    type="button"
                    data-testid="direction-hint-arrow"
                    aria-label="Volgende pagina"
                    tabIndex={dirHintVisible ? 0 : -1}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissDirHint();
                      triggerFlip('next');
                    }}
                    className={`absolute left-1/2 z-30 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full transition-all duration-500 ease-out ${
                      dirHintVisible
                        ? 'opacity-100 scale-100'
                        : 'pointer-events-none opacity-0 scale-90'
                    }`}
                    style={{
                      top: 'calc(100% + 14px)',
                      ...dirHintButtonStyle,
                    }}
                  >
                    <span className="animate-hint-nudge-up flex flex-col items-center justify-center">
                      <ChevronUp className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                      <ChevronUp className="-mt-2.5 h-4 w-4 opacity-45 stroke-[2.2]" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              ) : baseMetrics.isSpread ? (
                /* =====================================================================
                   CLASSIC PORTRAIT HORIZONTAL SPREAD (FLIPS LEFT / RIGHT!)
                   ===================================================================== */
                <div
                  className="relative"
                  style={{
                    width: `${displayW * 2}px`,
                    height: `${displayH}px`,
                    transform: `translate3d(${bookCenterShiftAxis}px, 0, 0)`,
                  }}
                >
                  {/* TRUE RESTING-PAGE GROUND CONTACT SHADOW: strictly anchored beneath ACTUAL resting pages only!
                      (Turning page's curved 3D floor shadow is rendered live in CurvedTurnCanvas — ZERO lazy reflection box!) */}
                  {(underLeftPage || underRightPage) && (() => {
                    const restLeft = underLeftPage ? 0 : displayW;
                    const restW = underLeftPage && underRightPage ? displayW * 2 : displayW;
                    return (
                      <>
                        {airborneShadowStyle && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute top-0 z-0 rounded-[2px]"
                            style={{
                              left: `${restLeft}px`,
                              width: `${restW}px`,
                              height: `${displayH}px`,
                              ...airborneShadowStyle,
                            }}
                          />
                        )}
                        <div
                          aria-hidden="true"
                          data-testid="book-ground-shadow"
                          className="pointer-events-none absolute z-0"
                          style={{
                            left: `${restLeft - 24}px`,
                            width: `${restW + 48}px`,
                            bottom: '-30px',
                            height: '58px',
                            opacity: groundShadowFade,
                            background:
                              'radial-gradient(ellipse 50% 48% at 50% 42%, rgba(12, 9, 5, 0.28) 0%, rgba(12, 9, 5, 0.13) 44%, rgba(12, 9, 5, 0.03) 74%, transparent 100%)',
                          }}
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute z-0"
                          style={{
                            left: `${restLeft - 4}px`,
                            width: `${restW + 8}px`,
                            bottom: '-7px',
                            height: '16px',
                            opacity: groundShadowFade,
                            background:
                              'radial-gradient(ellipse 50% 50% at 50% 42%, rgba(10, 7, 3, 0.34) 0%, rgba(10, 7, 3, 0.13) 56%, transparent 100%)',
                          }}
                        />
                      </>
                    );
                  })()}

                  {/* BOOK LAYER: crisp flat resting pages + single 48-strip curved turning canvas (ZERO Z-fighting!) */}
                  <div
                    className="relative z-10"
                    style={{
                      width: `${displayW * 2}px`,
                      height: `${displayH}px`,
                    }}
                  >
                    {/* Resting Left Page */}
                    {underLeftPage && (
                      <div
                        className="absolute top-0 left-0 z-10 overflow-hidden rounded-l-[2px]"
                        style={{
                          width: `${displayW}px`,
                          height: `${displayH}px`,
                          boxShadow:
                            paperEdgeStrength > 0.01
                              ? `-${paperEdgePx}px 0 0 0 rgba(238, 231, 217, ${paperEdgeAlpha})`
                              : 'none',
                        }}
                      >
                        <CrispPageCanvas
                          folder={folder}
                          page={underLeftPage}
                          cssWidth={displayW}
                          cssHeight={displayH}
                          backingWidth={highResMetrics.backingWidth}
                          backingHeight={highResMetrics.backingHeight}
                          side="left"
                          spineIntensity={openSpreadFactor}
                          fontVersion={fontVersion}
                        />
                      </div>
                    )}

                    {/* Resting Right Page */}
                    {underRightPage && (
                      <div
                        className="absolute top-0 z-10 overflow-hidden rounded-r-[2px]"
                        style={{
                          left: `${displayW}px`,
                          width: `${displayW}px`,
                          height: `${displayH}px`,
                          boxShadow:
                            paperEdgeStrength > 0.01
                              ? `${paperEdgePx}px 0 0 0 rgba(238, 231, 217, ${paperEdgeAlpha})`
                              : 'none',
                        }}
                      >
                        <CrispPageCanvas
                          folder={folder}
                          page={underRightPage}
                          cssWidth={displayW}
                          cssHeight={displayH}
                          backingWidth={highResMetrics.backingWidth}
                          backingHeight={highResMetrics.backingHeight}
                          side="right"
                          spineIntensity={openSpreadFactor}
                          fontVersion={fontVersion}
                        />
                      </div>
                    )}

                    {/* Single-Canvas 48-Strip Curved Turning Paper Sheet + Synchronized Cast Shadows */}
                    {flipAnim && (
                      <CurvedTurnCanvas
                        folder={folder}
                        frontPage={flipAnim.frontPage}
                        backPage={flipAnim.backPage}
                        displayW={displayW}
                        displayH={displayH}
                        backingWidth={highResMetrics.backingWidth}
                        backingHeight={highResMetrics.backingHeight}
                        progress={flipAnim.progress}
                        direction={flipAnim.direction}
                        flipAxis="horizontal"
                        hasUnderLeft={Boolean(underLeftPage)}
                        hasUnderRight={Boolean(underRightPage)}
                        spineShadowStrength={openSpreadFactor}
                        renderZoom={committedZoom}
                        fontVersion={fontVersion}
                      />
                    )}
                  </div>

                  {/* Temporary icon-only rightward turn arrow (ZERO text) */}
                  <button
                    type="button"
                    data-testid="direction-hint-arrow"
                    aria-label="Volgende pagina"
                    tabIndex={dirHintVisible ? 0 : -1}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissDirHint();
                      triggerFlip('next');
                    }}
                    className={`absolute top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full transition-all duration-500 ease-out ${
                      dirHintVisible
                        ? 'opacity-100 scale-100'
                        : 'pointer-events-none opacity-0 scale-90'
                    }`}
                    style={{
                      left: 'calc(100% + 14px)',
                      ...dirHintButtonStyle,
                    }}
                  >
                    <span className="animate-hint-nudge-right flex items-center justify-center">
                      <ChevronRight className="h-4 w-4 opacity-45 stroke-[2.2]" aria-hidden="true" />
                      <ChevronRight className="-ml-2.5 h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              ) : (
                /* Crisp Single-Sheet View (1-Page Flyers & Mobile View — Desk Stack Always Preserved!) */
                <div
                  className="relative"
                  style={{ width: `${displayW}px`, height: `${displayH}px` }}
                >
                  {/* Clean GPU-composited airborne shadow while gliding onto stack */}
                  {airborneShadowStyle && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-0 rounded-[2px]"
                      style={airborneShadowStyle}
                    />
                  )}
                  {/* Clean feathered bottom contact shadow for single-page flyer / mobile */}
                  <div
                    aria-hidden="true"
                    data-testid="book-ground-shadow"
                    className="pointer-events-none absolute z-0"
                    style={{
                      left: '-20px',
                      right: '-20px',
                      bottom: '-28px',
                      height: '52px',
                      opacity: groundShadowFade,
                      background:
                        'radial-gradient(ellipse 50% 48% at 50% 42%, rgba(12, 9, 5, 0.28) 0%, rgba(12, 9, 5, 0.11) 52%, transparent 100%)',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-0"
                    style={{
                      left: '-4px',
                      right: '-4px',
                      bottom: '-7px',
                      height: '14px',
                      opacity: groundShadowFade,
                      background:
                        'radial-gradient(ellipse 50% 50% at 50% 42%, rgba(10, 7, 3, 0.32) 0%, rgba(10, 7, 3, 0.11) 58%, transparent 100%)',
                    }}
                  />

                  <div className="relative z-10 overflow-hidden rounded-[2px]">
                    {rightPage && (
                      <CrispPageCanvas
                        folder={folder}
                        page={rightPage}
                        cssWidth={displayW}
                        cssHeight={displayH}
                        backingWidth={highResMetrics.backingWidth}
                        backingHeight={highResMetrics.backingHeight}
                        side={isVerticalFlip ? 'single-top' : 'single'}
                        fontVersion={fontVersion}
                      />
                    )}
                  </div>

                  {/* Temporary icon-only directional turn arrow for mobile multi-page brochures (ZERO text) */}
                  {maxStep > 0 && (
                    <button
                      type="button"
                      data-testid="direction-hint-arrow"
                      aria-label="Volgende pagina"
                      tabIndex={dirHintVisible ? 0 : -1}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissDirHint();
                        triggerFlip('next');
                      }}
                      className={`absolute z-30 flex h-9 w-9 items-center justify-center rounded-full transition-all duration-500 ease-out ${
                        isVerticalFlip
                          ? 'bottom-3 left-1/2 -translate-x-1/2'
                          : 'top-1/2 right-3 -translate-y-1/2'
                      } ${
                        dirHintVisible
                          ? 'opacity-100 scale-100'
                          : 'pointer-events-none opacity-0 scale-90'
                      }`}
                      style={dirHintButtonStyle}
                    >
                      {isVerticalFlip ? (
                        <span className="animate-hint-nudge-up flex flex-col items-center justify-center">
                          <ChevronUp className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                          <ChevronUp className="-mt-2.5 h-4 w-4 opacity-45 stroke-[2.2]" aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="animate-hint-nudge-right flex items-center justify-center">
                          <ChevronRight className="h-4 w-4 opacity-45 stroke-[2.2]" aria-hidden="true" />
                          <ChevronRight className="-ml-2.5 h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Drag-and-Drop PDF Overlay */}
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#c6a064] bg-[#00251b]/82 backdrop-blur-sm">
            <div className="text-center text-[#f4eee1]">
              <FileUp className="mx-auto mb-2 h-8 w-8 text-[#c6a064]" />
              <p className="font-display text-lg font-semibold">Laat je PDF-folder hier los</p>
              <p className="mt-1 text-xs text-[#f4eee1]/75">
                Wordt direct supersampled vertaald naar de 3D-tafel en flipbook
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Original VLKT Floating HUD: Vertical Rolling Page Pill centered ABOVE the Control Capsule (z-30!) */}
      <footer
        className={`relative z-30 flex flex-col items-center gap-1.5 px-4 pb-3 pt-1 transition-all duration-300 ${
          isFullscreen && !hudVisible
            ? 'pointer-events-none translate-y-4 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="flex flex-col items-center gap-1.5">
          {/* Rolling Page Pill directly centered ABOVE all HUD controls */}
          <RollingPageCounter
            label={pageLabel}
            direction={rollDirection}
            fullscreen={isFullscreen}
          />

          {/* Signature VLKT Floating Control Capsule (harmonized with live theme!) */}
          <div
            data-testid="flipbook-hud-controls"
            className="flex items-center gap-0.5 rounded-full p-1.5 transition-all"
            style={{
              backgroundColor: isFullscreen
                ? hexToRgba(theme.plaqueBg, 0.84)
                : theme.plaqueBg,
              color: theme.plaqueText,
              border: `1px solid ${hexToRgba(theme.plaqueBorder, isFullscreen ? 0.25 : 0.16)}`,
              boxShadow: '0 10px 28px rgba(0, 20, 14, 0.28)',
              backdropFilter: isFullscreen ? 'blur(10px)' : undefined,
            }}
          >
            <button
              type="button"
              onClick={() => triggerFlip('prev')}
              disabled={!canPrev}
              aria-label="Vorige pagina"
              title={isVerticalFlip ? 'Vorige pagina (↓)' : 'Vorige pagina (←)'}
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/12 disabled:opacity-35"
            >
              {isVerticalFlip ? (
                <ChevronDown className="h-5 w-5" />
              ) : (
                <ChevronLeft className="h-5 w-5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoomIdx === 0}
              aria-label="Uitzoomen"
              title="Uitzoomen (-)"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/12 disabled:opacity-35"
            >
              <ZoomOut className="h-4 w-4" />
            </button>

            <span aria-hidden="true" className="mx-1 h-4 w-px bg-white/18" />

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Volledig scherm sluiten' : 'Volledig scherm openen'}
              title="Volledig scherm (F)"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors"
              style={
                isFullscreen
                  ? { backgroundColor: theme.accentColor, color: '#0e1713' }
                  : undefined
              }
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <span aria-hidden="true" className="mx-1 h-4 w-px bg-white/18" />

            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoomIdx === ZOOM_STEPS.length - 1}
              aria-label="Inzoomen"
              title="Inzoomen (+)"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/12 disabled:opacity-35"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => triggerFlip('next')}
              disabled={!canNext}
              aria-label="Volgende pagina"
              title={isVerticalFlip ? 'Volgende pagina (↑)' : 'Volgende pagina (→)'}
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/12 disabled:opacity-35"
            >
              {isVerticalFlip ? (
                <ChevronUp className="h-5 w-5" />
              ) : (
                <ChevronRight className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        <p
          className="text-[11px] tracking-wide transition-opacity"
          style={{ color: hexToRgba(theme.pageText, 0.72) }}
        >
          <span>Powered by </span>
          <span className="font-semibold" style={{ color: theme.pageText }}>
            Van Leeuwen Visuals
          </span>
        </p>
      </footer>
    </section>
  );
}
