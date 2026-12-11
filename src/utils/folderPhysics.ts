export interface SpringAxis {
  value: number;
  velocity: number;
}

export interface FolderSlotTarget {
  /** Horizontal resting X coordinate on the oak table */
  x: number;
  /** Resting height Y above the oak tabletop surface */
  y: number;
  /** Depth Z coordinate on the oak table (positive is closer to front edge) */
  z: number;
  /** Resting yaw rotation around Y axis in radians */
  rotY: number;
  /** Subtle tilt around X axis (for lift / presentation angle) */
  rotX: number;
  /** Subtle roll around Z axis */
  rotZ: number;
  /** Target flexible paper-corner bend in [0..1] (0 = flat, 1 = outer exposed edge gently curved upward) */
  bend: number;
  /** Which outer edge is exposed & bends upward (-1 = left edge, +1 = right edge, 0 = none) */
  bendSide: number;
  /** Whether this folder is currently the active top-of-stack hero */
  isActive: boolean;
  /** Stack priority (higher = on top) */
  stackOrder: number;
  /** Physical resting slot index (-1 = center hero, 0 = left, 1 = right, 2 = outer-left, 3 = outer-right) */
  slotIndex: number;
}

export type SwapRole = 'idle' | 'rising' | 'yielding';

export type SwapPhase =
  | 'idle'
  | 'pull-out'
  | 'arc'
  | 'yield-wait'
  | 'yield-glide'
  | 'tuck-out'
  | 'tuck-drop'
  | 'tuck-in';

export interface FolderPhysicsState {
  id: string;
  x: SpringAxis;
  y: SpringAxis;
  z: SpringAxis;
  rotX: SpringAxis;
  rotY: SpringAxis;
  rotZ: SpringAxis;
  /** Flexible brochure outer-edge bend amount in [0..1.2] (pinned inner half stays flat under center folder!) */
  bend: SpringAxis;
  /** Exposed edge side (-1 = left edge curls up, +1 = right edge curls up) */
  bendSide: number;
  /** Current swap animation role for guaranteed non-intersecting choreography */
  swapRole: SwapRole;
  /** Explicit clearance-gated state-machine phase (prevents ANY priority flip while overlapping!) */
  swapPhase: SwapPhase;
  /** Normalized 0..1 choreography progress within the current phase */
  swapProgress: number;
  /** Starting coordinates when a swap or phase begins */
  startX: number;
  startY: number;
  startZ: number;
  startRotY: number;
  /** Direction sign (-1 from left, +1 from right) for realistic aerodynamic banking & outward pull */
  arcFromSide: number;
  /** Instantaneous linear speed in world units/sec (drives smooth optical motion blur) */
  speed: number;
}

export interface FolderFootprint {
  /** World width of the 3D brochure mesh (e.g. 1.44 portrait, 1.88 landscape) */
  w: number;
  /** World depth/height of the 3D brochure mesh */
  h: number;
}

export type FlipAxis = 'horizontal' | 'vertical';

/**
 * Automatically chooses binding/flip orientation from page aspect ratio:
 * - Portrait & square (`aspect <= 1.05`): classic left-to-right book spread
 * - Landscape (`aspect > 1.05`): top-bound horizontal spread flipping UPWARD / DOWNWARD
 */
export function getFolderFlipAxis(pageAspectRatio?: number): FlipAxis {
  return (pageAspectRatio ?? 210 / 297) > 1.05 ? 'vertical' : 'horizontal';
}

export interface CrispRenderMetrics {
  /** CSS display width of a single brochure page (integer-snapped) */
  pageCssWidth: number;
  /** CSS display height of a single brochure page (integer-snapped) */
  pageCssHeight: number;
  /** Backing canvas pixel width (adaptively sized for mobile, 1080p, and 4K screens) */
  backingWidth: number;
  /** Backing canvas pixel height (adaptively sized for mobile, 1080p, and 4K screens) */
  backingHeight: number;
  /** Effective oversampling multiplier (backing pixels per base CSS pixel) */
  effectiveScale: number;
  /** Whether layout should render 2-page spread (left/right or top/bottom) or single sheet */
  isSpread: boolean;
  /** Flip & binding axis ('horizontal' left/right vs 'vertical' bottom-to-top) */
  flipAxis: FlipAxis;
  /** Adaptive quality tier selected for this viewport */
  qualityTier: 'mobile' | 'desktop' | 'uhd';
}

export interface AdaptiveWebGLConfig {
  tier: 'mobile' | 'desktop' | 'uhd';
  pixelRatio: number;
  coverTextureWidth: number;
  plaqueTextureWidth: number;
  shadowMapSize: number;
  anisotropyCap: number;
  /** Calibrated oak normal strength per screen tier to eliminate specular micro-aliasing shimmer */
  oakNormalScale: number;
}

/**
 * Adaptive WebGL anti-aliasing & quality selector (Zero Fractional Resampling!):
 * - Small mobile screens (< 640px): lightweight GPU budget, crisp native pixel ratio up to 2.0
 * - Standard desktop / 1920x1080: exact 2:1 integer supersample on 1.0x & 1.25x displays (2.0 / 2.5)
 *   or exact 1:1 native physical pixel lock + WebGL2 MSAA on 1.5x+ displays -> ZERO blocky AA!
 * - Large QHD / 4K+ displays (> 1920px or desktop HiDPI): ultra-crisp 2048px covers & 2560px plaque
 */
export function computeAdaptiveWebGLConfig(params: {
  viewportWidth: number;
  devicePixelRatio: number;
  isSoftwareGl: boolean;
}): AdaptiveWebGLConfig {
  const w = Math.max(320, params.viewportWidth);
  const dpr = Math.max(1, Math.min(params.devicePixelRatio || 1, 3));

  if (w < 640) {
    return {
      tier: 'mobile',
      pixelRatio: params.isSoftwareGl ? 1 : Math.min(dpr, 1.5),
      coverTextureWidth: 768,
      plaqueTextureWidth: 1024,
      shadowMapSize: 1024,
      anisotropyCap: 4,
      oakNormalScale: 0.3,
    };
  }

  // Exact integer multiple of physical screen pixels so Chromium NEVER does fractional bilinear blurring:
  // - dpr ~ 1.0 (standard 1080p) -> 2.0 (exact 2:1 supersample + hardware MSAA)
  // - dpr ~ 1.25 (Windows 125% scaling) -> 2.5 (exact 2:1 supersample + hardware MSAA)
  // - dpr >= 1.45 (150% / 200% Retina / 4K) -> exact native dpr capped at 2.5 (1:1 physical lock + MSAA)
  const exactDesktopRatio =
    dpr <= 1.1 ? 2 : dpr <= 1.35 ? Number((dpr * 2).toFixed(2)) : Math.min(dpr, 2.5);

  if (w > 1920 || (w >= 1280 && dpr >= 1.75)) {
    return {
      tier: 'uhd',
      pixelRatio: params.isSoftwareGl ? 1 : exactDesktopRatio,
      coverTextureWidth: 2048,
      plaqueTextureWidth: 2560,
      shadowMapSize: 2048,
      anisotropyCap: 16,
      oakNormalScale: 0.42,
    };
  }

  return {
    tier: 'desktop',
    pixelRatio: params.isSoftwareGl ? 1 : exactDesktopRatio,
    coverTextureWidth: 1536,
    plaqueTextureWidth: 2048,
    shadowMapSize: 2048,
    anisotropyCap: 16,
    oakNormalScale: 0.34,
  };
}

/** Smooth quintic S-curve (C2 continuous: zero acceleration jerk at takeoff & landing) */
export function smootherstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/** Smooth ease-out cubic for velvety air-cushion settling */
export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Second-order critically-damped harmonic oscillator spring step.
 * Semi-implicit Euler integration with sub-stepping for unconditional stability.
 */
export function stepSpring(
  axis: SpringAxis,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringAxis {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  if (clampedDt <= 0) return axis;

  const subSteps = 2;
  const h = clampedDt / subSteps;
  let value = axis.value;
  let velocity = axis.velocity;

  for (let i = 0; i < subSteps; i++) {
    const force = (target - value) * stiffness;
    const dampForce = -velocity * damping;
    const accel = force + dampForce;
    velocity += accel * h;
    value += velocity * h;
  }

  return { value, velocity };
}

/**
 * Builds an initial persistent physical slot assignment for N folders:
 * - active folder sits at slot `-1` (center top hero)
 * - inactive folders occupy resting side slots `0` (left), `1` (right), `2` (outer-left), `3` (outer-right)
 */
export function createInitialSlotAssignment(
  folderIds: string[],
  activeIndex: number,
): Record<string, number> {
  const safeActive = Math.max(0, Math.min(folderIds.length - 1, activeIndex));
  const map: Record<string, number> = {};
  let sideSlot = 0;
  for (let i = 0; i < folderIds.length; i++) {
    if (i === safeActive) {
      map[folderIds[i]] = -1;
    } else {
      map[folderIds[i]] = sideSlot++;
    }
  }
  return map;
}

/**
 * Swaps ONLY the newly selected folder with the current center folder so every untouched
 * folder stays calmly in its original physical spot — and deselecting / re-selecting puts the
 * outgoing folder cleanly back into the EXACT slot the incoming folder vacated!
 */
export function swapActiveSlotAssignment(
  prevAssignment: Record<string, number>,
  folderIds: string[],
  nextActiveId: string,
): Record<string, number> {
  // Ensure every folderId exists in the map (e.g., if a user uploaded a new PDF)
  const next: Record<string, number> = {};
  const usedSideSlots = new Set<number>();
  let currentCenterId: string | null = null;

  for (const id of folderIds) {
    const slot = prevAssignment[id];
    if (slot === -1) {
      currentCenterId = id;
      next[id] = -1;
    } else if (typeof slot === 'number' && slot >= 0) {
      next[id] = slot;
      usedSideSlots.add(slot);
    }
  }

  // Assign any brand-new folder IDs (like newly uploaded PDFs) to the next free side slot
  for (const id of folderIds) {
    if (next[id] === undefined) {
      let s = 0;
      while (usedSideSlots.has(s)) s++;
      next[id] = s;
      usedSideSlots.add(s);
    }
  }

  if (next[nextActiveId] === -1) {
    return next;
  }

  const vacatedSlot = next[nextActiveId];
  next[nextActiveId] = -1;
  if (currentCenterId && currentCenterId !== nextActiveId) {
    next[currentCenterId] = vacatedSlot;
  }

  return next;
}

/**
 * Computes strictly non-intersecting 3D slot targets on the oak showroom table for N thin glossy folders.
 * When hovering a partially tucked side folder, the inner half stays pinned flat underneath the center
 * brochure while ONLY the exposed outer edge subtly bends upward like real flexible coated paper!
 */
export function computeFolderSlotTargets(
  folderIds: string[],
  activeIndex: number,
  hoveredIndex: number | null,
  folderThickness = 0.02,
  slotAssignment?: Record<string, number>,
): Record<string, FolderSlotTarget> {
  const count = folderIds.length;
  const targets: Record<string, FolderSlotTarget> = {};
  const safeActive = Math.max(0, Math.min(count - 1, activeIndex));
  const activeId = folderIds[safeActive];

  const assignment = slotAssignment ?? createInitialSlotAssignment(folderIds, safeActive);

  let maxSideSlot = -1;
  for (const id of folderIds) {
    const s = assignment[id];
    if (typeof s === 'number' && s > maxSideSlot) maxSideSlot = s;
  }
  const hasOuterLeft = maxSideSlot >= 2;
  const hasOuterRight = maxSideSlot >= 3;
  const layerStep = folderThickness + 0.014;

  // Fanned & normalized resting slots on the oak table with strict vertical layer separation
  const sidePresets = [
    { x: -1.36, z: -0.22, rotY: 0.105, yBase: hasOuterLeft ? layerStep : 0.0 },
    { x: 1.36, z: -0.22, rotY: -0.105, yBase: hasOuterRight ? layerStep : 0.0 },
    { x: -2.14, z: -0.4, rotY: 0.18, yBase: 0.0 },
    { x: 2.14, z: -0.4, rotY: -0.18, yBase: 0.0 },
  ];

  let highestInactiveTop = folderThickness;

  folderIds.forEach((id, folderIdx) => {
    if (id === activeId) return;
    const rawSlot = assignment[id];
    const slotPos = typeof rawSlot === 'number' && rawSlot >= 0 ? rawSlot : folderIdx;
    const preset = sidePresets[slotPos % sidePresets.length];
    const isHovered = hoveredIndex === folderIdx;
    const outwardSign = preset.x < 0 ? -1 : 1;

    // Inner edge stays pinned flat underneath the center folder (ZERO vertical lift of whole block!),
    // while the exposed outer edge subtly bends upward (`bend: 0.92`) with only a whisper of outward slip!
    const slotY = preset.yBase;
    const slotTop = slotY + folderThickness;
    if (slotTop > highestInactiveTop) {
      highestInactiveTop = slotTop;
    }

    // Stack order reflects ACTUAL resting vertical layer (outer bottom slots < inner middle slots < center top)
    const physicalStackOrder = slotPos >= 2 ? slotPos - 2 : 2 + slotPos;

    targets[id] = {
      x: preset.x + (isHovered ? outwardSign * 0.045 : 0),
      y: slotY,
      z: preset.z + (isHovered ? 0.035 : 0),
      rotY: preset.rotY * (isHovered ? 0.92 : 1),
      rotX: 0.0,
      rotZ: 0.0,
      bend: isHovered ? 0.92 : 0.0,
      bendSide: outwardSign,
      isActive: false,
      stackOrder: physicalStackOrder,
      slotIndex: slotPos,
    };
  });

  const activeBaseY = Math.max(layerStep, highestInactiveTop + 0.014);
  const activeHovered = hoveredIndex === safeActive;
  targets[activeId] = {
    x: 0,
    y: activeBaseY + (activeHovered ? 0.026 : 0),
    z: 0.04 + (activeHovered ? 0.025 : 0),
    rotY: activeHovered ? 0.0 : -0.012,
    rotX: activeHovered ? -0.012 : 0.0,
    rotZ: 0.0,
    bend: activeHovered ? 0.28 : 0.0,
    bendSide: 1, // Gentle front-right page corner invite on top brochure hover
    isActive: true,
    stackOrder: count + 4,
    slotIndex: -1,
  };

  return targets;
}

export function createInitialFolderPhysics(
  folderIds: string[],
  activeIndex: number,
  folderThickness = 0.02,
  slotAssignment?: Record<string, number>,
): FolderPhysicsState[] {
  const targets = computeFolderSlotTargets(
    folderIds,
    activeIndex,
    null,
    folderThickness,
    slotAssignment,
  );
  return folderIds.map((id) => {
    const t = targets[id];
    return {
      id,
      x: { value: t.x, velocity: 0 },
      y: { value: t.y, velocity: 0 },
      z: { value: t.z, velocity: 0 },
      rotX: { value: t.rotX, velocity: 0 },
      rotY: { value: t.rotY, velocity: 0 },
      rotZ: { value: t.rotZ, velocity: 0 },
      bend: { value: t.bend, velocity: 0 },
      bendSide: t.bendSide,
      swapRole: 'idle',
      swapPhase: 'idle',
      swapProgress: 1,
      startX: t.x,
      startY: t.y,
      startZ: t.z,
      startRotY: t.rotY,
      arcFromSide: 0,
      speed: 0,
    };
  });
}

/**
 * Initiates a fast, silky, clearance-gated physical choreography when a new folder is selected
 * (via arrows, tabs, or clicking directly on a folder). Guarantees ZERO clipping even on rapid clicks!
 */
export function triggerFolderSelectPhysics(
  states: FolderPhysicsState[],
  selectedId: string,
): FolderPhysicsState[] {
  return states.map((s) => {
    if (s.id === selectedId) {
      const fromSide = s.x.value < -0.12 ? -1 : s.x.value > 0.12 ? 1 : 0;
      return {
        ...s,
        swapRole: 'rising',
        swapPhase: 'pull-out',
        swapProgress: 0,
        startX: s.x.value,
        startY: s.y.value,
        startZ: s.z.value,
        startRotY: s.rotY.value,
        arcFromSide: fromSide,
      };
    }

    // Only folders currently near center, elevated, or already mid-swap enter 'yielding'.
    // Untouched resting side folders stay calm & 'idle' (nudging briefly via makeWay only if directly covering rising).
    const needsYield =
      Math.abs(s.x.value) < 0.95 ||
      s.y.value > 0.05 ||
      s.swapRole !== 'idle';

    return {
      ...s,
      swapRole: needsYield ? 'yielding' : 'idle',
      swapPhase: needsYield ? 'yield-wait' : 'idle',
      swapProgress: needsYield ? 0 : 1,
      startX: s.x.value,
      startY: s.y.value,
      startZ: s.z.value,
      startRotY: s.rotY.value,
    };
  });
}

/**
 * Piecewise C1-continuous gravity drop curve with realistic last-18% trapped-air paper cushion:
 * - d in [0, 0.82]: exact constant downward gravitational acceleration (f''(d) = +2.439, real 1/2*g*t^2)
 * - d in (0.82, 1.0]: smooth aerodynamic air-cushion deceleration braking cleanly to v = 0 at touchdown (zero rubber bounce)
 */
export function gravityAirCushionDrop(d: number): number {
  const c = Math.max(0, Math.min(1, d));
  const brakeStart = 0.82;
  const k = 1 / brakeStart; // 1.219512...
  if (c <= brakeStart) {
    return k * c * c;
  }
  const rem = 1 - brakeStart; // 0.18
  const s = (c - brakeStart) / rem;
  const vAtBrake = 2 * k * brakeStart; // 2.0
  return k * brakeStart * brakeStart + vAtBrake * rem * (s - 0.5 * s * s);
}

/** Smooth tactile lift-to-ballistic-apex curve (zero initial snap, brisk natural lift, zero vertical velocity at crest) */
function ballisticLiftToApex(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return Math.pow(c, 1.35) * (2.35 - 1.35 * c);
}

/** Conservative lowest-corner vertical drop caused by pitch (rotX) and roll (rotZ) on any portrait/landscape brochure */
function computeCornerVerticalDrop(
  rotX: number,
  rotZ: number,
  halfW = 0.94,
  halfH = 1.04,
): number {
  return halfW * Math.abs(Math.sin(rotZ)) + halfH * Math.abs(Math.sin(rotX));
}

function rotatedHalfExtentX(w: number, h: number, rotY: number): number {
  return (Math.abs(w * Math.cos(rotY)) + Math.abs(h * Math.sin(rotY))) * 0.5;
}

function rotatedHalfExtentZ(w: number, h: number, rotY: number): number {
  return (Math.abs(w * Math.sin(rotY)) + Math.abs(h * Math.cos(rotY))) * 0.5;
}

/**
 * Unified constant-cruise-speed kinematic tracker (`stepCleanAxis`):
 * - Every folder cruises at ONE clean, predictable visual speed (`maxSpeed`) regardless of distance
 * - Smooth bounded acceleration (`maxAccel`) preserves live momentum across rapid clicks (zero confusion!)
 * - Smooth sqrt + linear braking envelope settles onto `target` with ZERO overshoot and ZERO jitter
 */
function stepCleanAxis(
  axis: SpringAxis,
  target: number,
  maxSpeed: number,
  maxAccel: number,
  dt: number,
  settleGain = 10.0,
): SpringAxis {
  const err = target - axis.value;
  const dist = Math.abs(err);
  if (dist < 1e-6 && Math.abs(axis.velocity) < 1e-5) {
    return { value: target, velocity: 0 };
  }

  const brakeDecel = maxAccel * 0.72;
  const sqrtSpeed = Math.sqrt(2 * brakeDecel * dist);
  const linearSpeed = dist * settleGain;
  const desiredSpeed = Math.min(maxSpeed, sqrtSpeed, linearSpeed);
  const desiredVel = Math.sign(err) * desiredSpeed;

  const dv = desiredVel - axis.velocity;
  const maxDv = maxAccel * dt;
  const nextVel =
    Math.abs(dv) <= maxDv ? desiredVel : axis.velocity + Math.sign(dv) * maxDv;
  const nextVal = axis.value + nextVel * dt;

  if (Math.sign(target - nextVal) !== Math.sign(err) && dist < 0.025) {
    return { value: target, velocity: 0 };
  }
  return { value: nextVal, velocity: nextVel };
}

/**
 * Advances all folder 3D physics states by `dt` seconds using fixed 1/120s sub-steps.
 * Unified ONE-SPEED clean motion controller + pre-step Y-ordered non-tunneling solver:
 *  - Every folder (incoming, outgoing, outer-tuck, or mid-flight redirect) glides at the EXACT SAME
 *    uniform cruise speed (`CRUISE_SPEED = 3.9 u/s`) with smooth bounded acceleration (zero rockets,
 *    zero slow crawls, zero stop-start stalls, zero ugly backward twitches!).
 *  - Incoming (`rising`): slips cleanly out just far enough to clear any covering upper folder, then
 *    flows seamlessly (ZERO pause!) into a grounded ballistic arc + gravity air-cushion touchdown.
 *  - Outgoing (`yielding`): holds calmly in place only for the brief split-second an incoming folder
 *    clears underneath it (never jerking backward unless pinned at tabletop rail), then glides in ONE
 *    clean monotonic motion at the exact same cruise speed directly into its resting slot.
 *  - Pre-step Y-ordered non-tunneling solver guarantees 0.000 clipping, 0.000 tunneling, 0.000 table
 *    sinking, and strict tabletop rail bounds (`|x| <= 2.32`) even under 12 rapid spam clicks!
 */
export function stepFolderPhysics(
  states: FolderPhysicsState[],
  targets: Record<string, FolderSlotTarget>,
  dt: number,
  folderThickness = 0.02,
  folderFootprints?: Record<string, FolderFootprint>,
): { nextStates: FolderPhysicsState[]; isSettled: boolean } {
  const totalDt = Math.min(Math.max(dt, 0.001), 0.12);
  const subCount = Math.max(1, Math.ceil(totalDt / (1 / 120)));
  const stepDt = totalDt / subCount;

  const getDims = (id: string): FolderFootprint =>
    folderFootprints?.[id] ?? { w: 1.44, h: 2.04 };

  const overlapsXZ = (
    a: FolderPhysicsState,
    b: FolderPhysicsState,
    pad: number,
  ): boolean => {
    const dA = getDims(a.id);
    const dB = getDims(b.id);
    const ox =
      rotatedHalfExtentX(dA.w, dA.h, a.rotY.value) +
      rotatedHalfExtentX(dB.w, dB.h, b.rotY.value) +
      pad;
    const oz =
      rotatedHalfExtentZ(dA.w, dA.h, a.rotY.value) +
      rotatedHalfExtentZ(dB.w, dB.h, b.rotY.value) +
      pad;
    return Math.abs(a.x.value - b.x.value) < ox && Math.abs(a.z.value - b.z.value) < oz;
  };

  const minSepGap = folderThickness + 0.01;
  const MAX_TABLE_X = 2.26;
  const HARD_TABLE_X = 2.32;
  const clampTableX = (v: number) => Math.max(-MAX_TABLE_X, Math.min(MAX_TABLE_X, v));

  // ONE unified, clean cruise speed & smooth acceleration shared by EVERY folder & EVERY phase!
  const CRUISE_SPEED = 3.9;
  const CRUISE_ACCEL = 26.0;
  const Z_SPEED = 2.2;
  const Z_ACCEL = 18.0;
  const Y_GLIDE_SPEED = 2.4;
  const Y_GLIDE_ACCEL = 20.0;
  const ROT_SPEED = 3.0;
  const ROT_ACCEL = 22.0;

  let current = states;
  let allSettled = true;

  for (let step = 0; step < subCount; step++) {
    allSettled = true;
    const prevSnapshot = current;
    const beforeStepY = prevSnapshot.map((st) => st.y.value);
    const anySwapping = prevSnapshot.some((st) => st.swapRole !== 'idle');
    const risingRef = prevSnapshot.find((st) => st.swapRole === 'rising') ?? null;

    // Minimal in-bounds make-way targets ONLY when a folder is physically trapped near the ±2.26 tabletop edge
    // (For normal 3-folder swaps, NO neighbor or outgoing folder ever jerks backward!)
    const makeWayX = new Map<string, number>();

    // Soft-cover paper flex map: when a lower brochure slides underneath an upper brochure's edge,
    // the upper soft-cover gently flexes/bends its exposed edge upward instead of rigidly launching!
    const edgeFlexTarget = new Map<string, { bend: number; side: number }>();
    for (let i = 0; i < prevSnapshot.length; i++) {
      const upper = prevSnapshot[i];
      for (let j = 0; j < prevSnapshot.length; j++) {
        if (i === j) continue;
        const lower = prevSnapshot[j];
        if (
          upper.y.value > lower.y.value + 0.004 &&
          upper.y.value - lower.y.value < 0.14 &&
          lower.speed > 0.25 &&
          overlapsXZ(upper, lower, 0.06)
        ) {
          const flexSide = lower.x.value >= upper.x.value ? 1 : -1;
          const speedFactor = Math.min(1, lower.speed / CRUISE_SPEED);
          const flexAmt = 0.24 + 0.32 * speedFactor;
          const prev = edgeFlexTarget.get(upper.id);
          if (!prev || flexAmt > prev.bend) {
            edgeFlexTarget.set(upper.id, { bend: flexAmt, side: flexSide });
          }
        }
      }
    }

    if (risingRef && (risingRef.swapPhase === 'idle' || risingRef.swapPhase === 'pull-out')) {
      const rDims = getDims(risingRef.id);
      const halfRX = rotatedHalfExtentX(rDims.w, rDims.h, risingRef.rotY.value);
      // Strict clearance margin (0.075) > horizBlocked (0.045) > solver pad (0.025) -> ZERO upward launch!
      const coveringUppers = prevSnapshot.filter(
        (o) =>
          o.id !== risingRef.id &&
          o.y.value > risingRef.y.value + 0.004 &&
          overlapsXZ(risingRef, o, 0.075),
      );

      if (coveringUppers.length > 0) {
        const avgCoverX =
          coveringUppers.reduce((acc, u) => acc + u.x.value, 0) / coveringUppers.length;
        let pullDir =
          risingRef.arcFromSide !== 0
            ? risingRef.arcFromSide
            : risingRef.x.value >= avgCoverX
              ? 1
              : -1;
        if (pullDir > 0 && risingRef.x.value > 1.72 && avgCoverX > 1.72) {
          pullDir = -1;
        } else if (pullDir < 0 && risingRef.x.value < -1.72 && avgCoverX < -1.72) {
          pullDir = 1;
        }

        let desiredRisingX = risingRef.x.value;
        for (const upper of coveringUppers) {
          const dU = getDims(upper.id);
          const halfUX = rotatedHalfExtentX(dU.w, dU.h, upper.rotY.value);
          const candidateX = upper.x.value + pullDir * (halfRX + halfUX + 0.26);
          if (pullDir < 0) desiredRisingX = Math.min(desiredRisingX, candidateX);
          else desiredRisingX = Math.max(desiredRisingX, candidateX);
        }
        const clampedRisingX = clampTableX(desiredRisingX);

        for (const upper of coveringUppers) {
          const dU = getDims(upper.id);
          const halfUX = rotatedHalfExtentX(dU.w, dU.h, upper.rotY.value);
          const needSep = halfRX + halfUX + 0.1;
          const availableAtClamp = pullDir * (clampedRisingX - upper.x.value);
          // ONLY step aside if `rising` literally cannot clear within [-MAX_TABLE_X, +MAX_TABLE_X]
          if (availableAtClamp < needSep) {
            const neededUpperX = clampTableX(clampedRisingX - pullDir * (needSep + 0.06));
            makeWayX.set(upper.id, neededUpperX);
          }
        }
      }
    }

    // Coordinated in-bounds outer-slot tuck (only when 4+ folders exist and tucking behind an inner neighbor)
    for (const tucker of prevSnapshot) {
      if (
        tucker.swapRole !== 'yielding' ||
        (tucker.swapPhase !== 'tuck-out' && tucker.swapPhase !== 'tuck-drop')
      ) {
        continue;
      }
      const tTarget = targets[tucker.id];
      if (!tTarget || tTarget.slotIndex < 2) continue;
      const outSign = tTarget.x < 0 ? -1 : 1;
      const blocker =
        prevSnapshot.find((o) => {
          if (o.id === tucker.id) return false;
          const oT = targets[o.id];
          if (!oT || oT.isActive || oT.slotIndex >= 2) return false;
          return Math.sign(oT.x) === outSign;
        }) ?? null;
      if (!blocker || blocker.swapRole === 'rising') continue;

      const dT = getDims(tucker.id);
      const dB = getDims(blocker.id);
      const halfTX = rotatedHalfExtentX(dT.w, dT.h, tucker.rotY.value);
      const halfBX = rotatedHalfExtentX(dB.w, dB.h, blocker.rotY.value);
      const tuckHoldX = outSign * Math.min(MAX_TABLE_X, Math.abs(tTarget.x) + 0.1);
      const blockerAsideX = clampTableX(tuckHoldX - outSign * (halfTX + halfBX + 0.14));
      if (!makeWayX.has(blocker.id)) {
        makeWayX.set(blocker.id, blockerAsideX);
      }
    }

    current = prevSnapshot.map((s) => {
      const target = targets[s.id];
      if (!target) return s;

      const dims = getDims(s.id);
      const halfSelfX = rotatedHalfExtentX(dims.w, dims.h, s.rotY.value);
      const prevX = s.x.value;
      const prevY = s.y.value;
      const prevZ = s.z.value;

      if (s.swapRole === 'rising') {
        let phase = s.swapPhase === 'idle' ? 'pull-out' : s.swapPhase;

        // Safety guard: if during rapid clicks a folder entered 'arc' while STILL underneath an
        // overlapping upper folder, drop back to 'pull-out' flat instead of launching the upper folder!
        if (phase === 'arc' && s.swapProgress < 0.35) {
          const trappedUnderUpper = prevSnapshot.some(
            (o) => o.id !== s.id && o.y.value > s.y.value + 0.004 && overlapsXZ(s, o, 0.04),
          );
          if (trappedUnderUpper) {
            phase = 'pull-out';
          }
        }

        if (phase === 'pull-out') {
          const coveringUppers = prevSnapshot.filter(
            (o) => o.id !== s.id && o.y.value > s.y.value + 0.004 && overlapsXZ(s, o, 0.075),
          );

          if (coveringUppers.length === 0) {
            // Horizontally clear (strictly outside solver overlap pad!) -> flow immediately into arc!
            allSettled = false;
            return {
              ...s,
              swapPhase: 'arc',
              swapProgress: 0,
              startX: s.x.value,
              startY: s.y.value,
              startZ: s.z.value,
              startRotY: s.rotY.value,
            };
          }

          const avgCoverX =
            coveringUppers.reduce((acc, u) => acc + u.x.value, 0) / coveringUppers.length;
          let pullDir =
            s.arcFromSide !== 0
              ? s.arcFromSide
              : s.x.value >= avgCoverX
                ? 1
                : -1;
          if (pullDir > 0 && s.x.value > 1.72 && avgCoverX > 1.72) {
            pullDir = -1;
          } else if (pullDir < 0 && s.x.value < -1.72 && avgCoverX < -1.72) {
            pullDir = 1;
          }

          let desiredOutX = s.x.value;
          for (const upper of coveringUppers) {
            const dU = getDims(upper.id);
            const halfUX = rotatedHalfExtentX(dU.w, dU.h, upper.rotY.value);
            // Aim smoothly past the clearance line so we NEVER decelerate into a slow creep before clearing!
            const candidateX = upper.x.value + pullDir * (halfSelfX + halfUX + 0.26);
            if (pullDir < 0) desiredOutX = Math.min(desiredOutX, candidateX);
            else desiredOutX = Math.max(desiredOutX, candidateX);
          }
          desiredOutX = clampTableX(desiredOutX);

          // Same unified cruise speed while slipping out flat on our layer with soft paper flex
          const nx = stepCleanAxis(s.x, desiredOutX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 11.0);
          const ny = stepCleanAxis(s.y, s.startY, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
          const nz = stepCleanAxis(s.z, s.startZ, Z_SPEED, Z_ACCEL, stepDt, 10.0);
          const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nRotY = stepCleanAxis(s.rotY, s.startRotY * 0.75, ROT_SPEED, ROT_ACCEL, stepDt, 10.0);
          const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nBend = stepSpring(s.bend, 0.56, 220, 30.0, stepDt);

          const speed = Math.hypot(
            (nx.value - prevX) / stepDt,
            (ny.value - prevY) / stepDt,
            (nz.value - prevZ) / stepDt,
          );
          allSettled = false;

          return {
            ...s,
            x: nx,
            y: ny,
            z: nz,
            rotX: nRotX,
            rotY: nRotY,
            rotZ: nRotZ,
            bend: nBend,
            bendSide: pullDir,
            arcFromSide: pullDir,
            swapPhase: 'pull-out',
            speed,
          };
        }

        // Phase: 'arc' — distance-synchronized grounded ballistic arc + smooth glossy-oak coast after touchdown!
        const travelDist = Math.hypot(target.x - s.startX, target.z - s.startZ);
        const arcDuration = Math.max(0.44, Math.min(0.68, 0.22 + travelDist * 0.19));
        const p = Math.min(1, s.swapProgress + stepDt / arcDuration);
        const tApex = 0.34;
        // Touch down slightly before full horizontal stop so the glossy brochure coasts smoothly across the oak!
        const tTouchdown = 0.76;

        // Grounded human-hand apex strictly above every neighbor in [0.36..0.46]
        let maxNeighborY = target.y;
        for (const o of prevSnapshot) {
          if (o.id !== s.id && o.y.value > maxNeighborY) {
            maxNeighborY = o.y.value;
          }
        }
        const baseApex = Math.max(target.y + 0.36, maxNeighborY + 0.16);
        const peakHeight = Math.min(0.52, Math.max(baseApex, s.startY + 0.12));

        let desiredY: number;
        if (p <= tApex) {
          const liftT = ballisticLiftToApex(p / tApex);
          desiredY = s.startY + (peakHeight - s.startY) * liftT;
        } else if (p <= tTouchdown) {
          const dropT = gravityAirCushionDrop((p - tApex) / (tTouchdown - tApex));
          desiredY = peakHeight + (target.y - peakHeight) * dropT;
        } else {
          desiredY = target.y;
        }

        // Safety gate strictly inside pull-out clearance margin (0.045 < 0.075) -> ZERO stutter on turn-in!
        let horizBlocked = false;
        let blockedEdgeX = s.x.value;
        const moveSign = Math.sign(target.x - s.x.value);
        if (moveSign !== 0 && p < 0.55) {
          for (const o of prevSnapshot) {
            if (o.id === s.id) continue;
            if (s.y.value >= o.y.value + minSepGap + 0.018) continue;
            if ((o.x.value - s.x.value) * moveSign > -0.1) {
              const dO = getDims(o.id);
              const halfOX = rotatedHalfExtentX(dO.w, dO.h, o.rotY.value);
              const edgeX = o.x.value - moveSign * (halfSelfX + halfOX + 0.045);
              if ((edgeX - s.x.value) * moveSign <= 0.015) {
                horizBlocked = true;
                blockedEdgeX =
                  moveSign > 0 ? Math.min(blockedEdgeX, edgeX) : Math.max(blockedEdgeX, edgeX);
              }
            }
          }
        }

        const goalX = clampTableX(
          horizBlocked
            ? moveSign > 0
              ? Math.min(target.x, blockedEdgeX)
              : Math.max(target.x, blockedEdgeX)
            : target.x,
        );
        const zArc = p < tTouchdown ? Math.sin((p / tTouchdown) * Math.PI) * 0.06 : 0;
        const goalZ = target.z + zArc;

        // Airborne clearance gate ensures subtle pitch/bank never dip a tilted corner into table or stack
        const clearanceHeight = Math.max(0, s.y.value - Math.max(s.startY, target.y, maxNeighborY));
        const tiltGate = smootherstep(Math.min(1, clearanceHeight / 0.14));

        let pitchArc = 0;
        if (p < tApex) {
          const u = p / tApex;
          pitchArc = -0.068 * Math.sin(u * Math.PI * 0.85) * tiltGate;
        } else if (p < tTouchdown) {
          const d = (p - tApex) / (tTouchdown - tApex);
          const fromLift = -0.068 * Math.sin(Math.PI * 0.85) * (1 - d);
          const landingAngle = -0.024 * Math.sin(d * Math.PI * 0.5);
          pitchArc = (fromLift + landingAngle) * tiltGate;
        }

        let bankArc = 0;
        if (p < tTouchdown) {
          const u = p / tTouchdown;
          bankArc =
            s.arcFromSide *
            (0.048 * Math.sin(u * Math.PI) + 0.015 * Math.sin(u * Math.PI * 2)) *
            tiltGate;
        }

        // Soft paper peel flex during lift, relaxing smoothly to flat as it touches down & coasts on the oak
        const peelBend = p < 0.45 ? Math.cos((p / 0.45) * Math.PI * 0.5) * 0.52 : 0;

        // Lower settleGain (7.4) on touchdown gives a subtle, realistic low-friction coast across the smooth oak!
        const coastGain = p >= tTouchdown - 0.08 ? 7.4 : 10.0;
        const nx = stepCleanAxis(s.x, goalX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, coastGain);
        // Strictly over-damped vertical tracker (zeta ~ 1.03) preserves gravity drop with ZERO bounce!
        const ny = stepSpring(s.y, desiredY, 420, 42.0, stepDt);
        const nz = stepCleanAxis(s.z, goalZ, Z_SPEED, Z_ACCEL, stepDt, coastGain);
        const nRotX = stepCleanAxis(s.rotX, target.rotX + pitchArc, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
        const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 9.0);
        const nRotZ = stepCleanAxis(s.rotZ, target.rotZ + bankArc, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
        const nBend = stepSpring(s.bend, peelBend, 230, 30.8, stepDt);

        const clampedY =
          p >= tTouchdown && ny.value < target.y ? { value: target.y, velocity: 0 } : ny;

        const speed = Math.hypot(
          (nx.value - prevX) / stepDt,
          (clampedY.value - prevY) / stepDt,
          (nz.value - prevZ) / stepDt,
        );

        const done =
          p >= 1 &&
          Math.abs(nx.value - target.x) < 0.012 &&
          Math.abs(clampedY.value - target.y) < 0.008;
        if (!done || speed > 0.015) allSettled = false;

        return {
          ...s,
          x: nx,
          y: clampedY,
          z: nz,
          rotX: nRotX,
          rotY: nRotY,
          rotZ: nRotZ,
          bend: nBend,
          bendSide: s.arcFromSide !== 0 ? s.arcFromSide : target.bendSide,
          swapProgress: p,
          swapPhase: done ? 'idle' : 'arc',
          swapRole: done ? 'idle' : 'rising',
          speed,
        };
      }

      if (s.swapRole === 'yielding') {
        let phase = s.swapPhase === 'idle' ? 'yield-wait' : s.swapPhase;
        const isOuterTuck = target.slotIndex >= 2;
        const outSign = target.x < 0 ? -1 : 1;
        const flex = edgeFlexTarget.get(s.id);

        const outerBlocker = isOuterTuck
          ? prevSnapshot.find((o) => {
              if (o.id === s.id) return false;
              const oT = targets[o.id];
              if (!oT || oT.isActive || oT.slotIndex >= 2) return false;
              return Math.sign(oT.x) === outSign;
            }) ?? null
          : null;

        if (phase === 'yield-wait') {
          const actuallyCoveringRising =
            risingRef !== null &&
            risingRef.id !== s.id &&
            s.y.value > risingRef.y.value + 0.004 &&
            overlapsXZ(s, risingRef, 0.09) &&
            (risingRef.swapPhase === 'pull-out' ||
              (risingRef.swapPhase === 'arc' &&
                risingRef.y.value < s.y.value + minSepGap + 0.022));

          if (!actuallyCoveringRising) {
            phase = isOuterTuck && outerBlocker ? 'tuck-out' : 'yield-glide';
            allSettled = false;
            return {
              ...s,
              swapPhase: phase,
              swapProgress: 0,
              startX: s.x.value,
              startY: s.y.value,
              startZ: s.z.value,
              startRotY: s.rotY.value,
            };
          }

          // Hold calmly in place while soft-paper edge gently bends with the brochure slipping out underneath!
          const holdX = clampTableX(makeWayX.get(s.id) ?? s.startX);
          const holdY = Math.max(s.startY, target.y + minSepGap);

          const nx = stepCleanAxis(s.x, holdX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 11.0);
          const ny = stepCleanAxis(s.y, holdY, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
          const nz = stepCleanAxis(s.z, s.startZ, Z_SPEED, Z_ACCEL, stepDt, 10.0);
          const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nRotY = stepCleanAxis(s.rotY, s.startRotY, ROT_SPEED, ROT_ACCEL, stepDt, 10.0);
          const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nBend = stepSpring(s.bend, flex ? flex.bend : 0, 220, 30.0, stepDt);

          const speed = Math.hypot(
            (nx.value - prevX) / stepDt,
            (ny.value - prevY) / stepDt,
            (nz.value - prevZ) / stepDt,
          );
          allSettled = false;

          return {
            ...s,
            x: nx,
            y: ny,
            z: nz,
            rotX: nRotX,
            rotY: nRotY,
            rotZ: nRotZ,
            bend: nBend,
            bendSide: flex ? flex.side : target.bendSide,
            swapPhase: 'yield-wait',
            speed,
          };
        }

        if (phase === 'tuck-out' && outerBlocker) {
          const dB = getDims(outerBlocker.id);
          const halfBX = rotatedHalfExtentX(dB.w, dB.h, outerBlocker.rotY.value);
          const tuckHoldX = outSign * Math.min(MAX_TABLE_X, Math.abs(target.x) + 0.1);
          const safeOverY = Math.max(s.startY, outerBlocker.y.value + minSepGap + 0.02);

          if (Math.abs(s.x.value - outerBlocker.x.value) > halfSelfX + halfBX + 0.09) {
            allSettled = false;
            return {
              ...s,
              swapPhase: 'tuck-drop',
              swapProgress: 0,
              startX: s.x.value,
              startY: s.y.value,
              startZ: s.z.value,
              startRotY: s.rotY.value,
            };
          }

          const nx = stepCleanAxis(s.x, tuckHoldX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 10.0);
          const ny = stepCleanAxis(s.y, safeOverY, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
          const nz = stepCleanAxis(s.z, target.z, Z_SPEED, Z_ACCEL, stepDt, 10.0);
          const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 10.0);
          const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nBend = stepSpring(s.bend, flex ? flex.bend : 0, 220, 30.0, stepDt);

          const speed = Math.hypot(
            (nx.value - prevX) / stepDt,
            (ny.value - prevY) / stepDt,
            (nz.value - prevZ) / stepDt,
          );
          allSettled = false;

          return {
            ...s,
            x: nx,
            y: ny,
            z: nz,
            rotX: nRotX,
            rotY: nRotY,
            rotZ: nRotZ,
            bend: nBend,
            bendSide: flex ? flex.side : target.bendSide,
            swapPhase: 'tuck-out',
            speed,
          };
        }

        if (phase === 'tuck-drop' && outerBlocker) {
          const tuckHoldX = outSign * Math.min(MAX_TABLE_X, Math.abs(target.x) + 0.1);

          if (
            s.y.value <= target.y + 0.008 &&
            s.y.value + minSepGap <= outerBlocker.y.value + 0.004
          ) {
            allSettled = false;
            return {
              ...s,
              swapPhase: 'tuck-in',
              swapProgress: 0,
              startX: s.x.value,
              startY: target.y,
              startZ: s.z.value,
              startRotY: s.rotY.value,
            };
          }

          const nx = stepCleanAxis(s.x, tuckHoldX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 10.0);
          const ny = stepCleanAxis(s.y, target.y, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
          const nz = stepCleanAxis(s.z, target.z, Z_SPEED, Z_ACCEL, stepDt, 10.0);
          const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 10.0);
          const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nBend = stepSpring(s.bend, 0, 220, 30.0, stepDt);
          const clampedY = ny.value < target.y ? { value: target.y, velocity: 0 } : ny;

          const speed = Math.hypot(
            (nx.value - prevX) / stepDt,
            (clampedY.value - prevY) / stepDt,
            (nz.value - prevZ) / stepDt,
          );
          allSettled = false;

          return {
            ...s,
            x: nx,
            y: clampedY,
            z: nz,
            rotX: nRotX,
            rotY: nRotY,
            rotZ: nRotZ,
            bend: nBend,
            bendSide: target.bendSide,
            swapPhase: 'tuck-drop',
            speed,
          };
        }

        if (phase === 'tuck-in') {
          const nx = stepCleanAxis(s.x, clampTableX(target.x), CRUISE_SPEED, CRUISE_ACCEL, stepDt, 7.6);
          const ny = stepCleanAxis(s.y, target.y, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
          const nz = stepCleanAxis(s.z, target.z, Z_SPEED, Z_ACCEL, stepDt, 8.0);
          const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 9.0);
          const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
          const nBend = stepSpring(s.bend, 0, 220, 30.0, stepDt);
          const clampedY = ny.value < target.y ? { value: target.y, velocity: 0 } : ny;

          const speed = Math.hypot(
            (nx.value - prevX) / stepDt,
            (clampedY.value - prevY) / stepDt,
            (nz.value - prevZ) / stepDt,
          );
          const done = Math.abs(nx.value - target.x) < 0.012 && Math.abs(clampedY.value - target.y) < 0.008;
          if (!done || speed > 0.015) allSettled = false;

          return {
            ...s,
            x: nx,
            y: clampedY,
            z: nz,
            rotX: nRotX,
            rotY: nRotY,
            rotZ: nRotZ,
            bend: nBend,
            bendSide: target.bendSide,
            swapPhase: done ? 'idle' : 'tuck-in',
            swapRole: done ? 'idle' : 'yielding',
            speed,
          };
        }

        // Phase: 'yield-glide' — ONE clean, straight, uniform-speed glide + silky low-friction coast on the oak!
        const makeWayGoalX = makeWayX.get(s.id);
        const goalX = clampTableX(makeWayGoalX !== undefined ? makeWayGoalX : target.x);

        const nx = stepCleanAxis(s.x, goalX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 7.6);
        const ny = stepCleanAxis(s.y, target.y, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 12.0);
        const nz = stepCleanAxis(s.z, target.z, Z_SPEED, Z_ACCEL, stepDt, 8.0);
        const nRotX = stepCleanAxis(s.rotX, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
        const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 9.0);
        const nRotZ = stepCleanAxis(s.rotZ, 0, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
        const nBend = stepSpring(s.bend, flex ? flex.bend : 0, 220, 30.0, stepDt);

        const clampedY = ny.value < target.y ? { value: target.y, velocity: 0 } : ny;

        const speed = Math.hypot(
          (nx.value - prevX) / stepDt,
          (clampedY.value - prevY) / stepDt,
          (nz.value - prevZ) / stepDt,
        );

        const done =
          makeWayGoalX === undefined &&
          Math.abs(nx.value - target.x) < 0.012 &&
          Math.abs(clampedY.value - target.y) < 0.008;
        if (!done || speed > 0.015) allSettled = false;

        return {
          ...s,
          x: nx,
          y: clampedY,
          z: nz,
          rotX: nRotX,
          rotY: nRotY,
          rotZ: nRotZ,
          bend: nBend,
          bendSide: flex ? flex.side : target.bendSide,
          swapPhase: done ? 'idle' : 'yield-glide',
          swapRole: done ? 'idle' : 'yielding',
          speed,
        };
      }

      // Idle resting / hover-bend state — flexes soft outer paper edge if another folder glides under it!
      const makeWayGoalX = makeWayX.get(s.id);
      const goalX = clampTableX(makeWayGoalX !== undefined ? makeWayGoalX : target.x);
      const flex = edgeFlexTarget.get(s.id);
      const desiredIdleBend = flex ? flex.bend : anySwapping ? 0 : target.bend;
      const desiredBendSide = flex ? flex.side : target.bendSide;

      const nx = stepCleanAxis(s.x, goalX, CRUISE_SPEED, CRUISE_ACCEL, stepDt, 8.2);
      const ny = stepCleanAxis(s.y, target.y, Y_GLIDE_SPEED, Y_GLIDE_ACCEL, stepDt, 11.5);
      const nz = stepCleanAxis(s.z, target.z, Z_SPEED, Z_ACCEL, stepDt, 8.5);
      const nRotX = stepCleanAxis(s.rotX, target.rotX, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
      const nRotY = stepCleanAxis(s.rotY, target.rotY, ROT_SPEED, ROT_ACCEL, stepDt, 9.5);
      const nRotZ = stepCleanAxis(s.rotZ, target.rotZ, ROT_SPEED, ROT_ACCEL, stepDt, 11.0);
      const nBend = stepSpring(s.bend, desiredIdleBend, 210, 29.0, stepDt);

      const speed = Math.hypot(
        (nx.value - prevX) / stepDt,
        (ny.value - prevY) / stepDt,
        (nz.value - prevZ) / stepDt,
      );

      const posErr =
        Math.abs(nx.value - target.x) +
        Math.abs(ny.value - target.y) +
        Math.abs(nz.value - target.z);
      const rotErr =
        Math.abs(nRotX.value - target.rotX) +
        Math.abs(nRotY.value - target.rotY) +
        Math.abs(nRotZ.value - target.rotZ) +
        Math.abs(nBend.value - desiredIdleBend);

      if (makeWayGoalX !== undefined || flex || posErr > 0.0012 || rotErr > 0.0015 || speed > 0.008) {
        allSettled = false;
      }

      return {
        ...s,
        x: nx,
        y: ny,
        z: nz,
        rotX: nRotX,
        rotY: nRotY,
        rotZ: nRotZ,
        bend: nBend,
        bendSide: desiredBendSide,
        swapPhase: 'idle',
        speed,
      };
    });

    // =========================================================================
    // IRONCLAD NON-TUNNELING 3D PAIRWISE, FLOOR & TABLETOP RAIL SOLVER
    // Pairwise XZ pad (0.025) is strictly smaller than pull-out clearance (0.075),
    // so a rising folder NEVER catches an already-cleared neighbor and launches it!
    // =========================================================================
    for (let i = 0; i < current.length; i++) {
      let a = current[i];
      if (a.x.value > HARD_TABLE_X) {
        a = { ...a, x: { value: HARD_TABLE_X, velocity: Math.min(0, a.x.velocity) } };
        current[i] = a;
      } else if (a.x.value < -HARD_TABLE_X) {
        a = { ...a, x: { value: -HARD_TABLE_X, velocity: Math.max(0, a.x.velocity) } };
        current[i] = a;
      }

      const dimsA = getDims(a.id);
      const dropA = computeCornerVerticalDrop(
        a.rotX.value,
        a.rotZ.value,
        dimsA.w * 0.5,
        dimsA.h * 0.5,
      );
      if (a.y.value < dropA) {
        current[i] = {
          ...a,
          y: { value: dropA, velocity: Math.max(0, a.y.velocity) },
        };
      }
    }

    const sortedIndices = current.map((_, idx) => idx).sort((ia, ib) => {
      const dy = beforeStepY[ia] - beforeStepY[ib];
      if (Math.abs(dy) > 0.0015) return dy;
      const ta = targets[current[ia].id];
      const tb = targets[current[ib].id];
      return (ta?.stackOrder ?? 0) - (tb?.stackOrder ?? 0);
    });

    for (let oi = 0; oi < sortedIndices.length; oi++) {
      const i = sortedIndices[oi];
      const upper = current[i];
      const dimsU = getDims(upper.id);
      const upperDrop = computeCornerVerticalDrop(
        upper.rotX.value,
        upper.rotZ.value,
        dimsU.w * 0.5,
        dimsU.h * 0.5,
      );
      const halfUX = rotatedHalfExtentX(dimsU.w, dimsU.h, upper.rotY.value);
      const halfUZ = rotatedHalfExtentZ(dimsU.w, dimsU.h, upper.rotY.value);

      let requiredY = upper.y.value;

      for (let oj = 0; oj < oi; oj++) {
        const j = sortedIndices[oj];
        const lower = current[j];
        const dimsL = getDims(lower.id);
        const halfLX = rotatedHalfExtentX(dimsL.w, dimsL.h, lower.rotY.value);
        const halfLZ = rotatedHalfExtentZ(dimsL.w, dimsL.h, lower.rotY.value);

        const dx = Math.abs(upper.x.value - lower.x.value);
        const dz = Math.abs(upper.z.value - lower.z.value);

        // Tight physical overlap pad (0.025 < pull-out 0.075) prevents phantom upward launches!
        if (dx < halfUX + halfLX + 0.025 && dz < halfUZ + halfLZ + 0.025) {
          const lowerDrop = computeCornerVerticalDrop(
            lower.rotX.value,
            lower.rotZ.value,
            dimsL.w * 0.5,
            dimsL.h * 0.5,
          );
          const overlapsBentOuter =
            lower.bend.value > 0.02 &&
            lower.bendSide !== 0 &&
            (upper.x.value - lower.x.value) * lower.bendSide > -halfLX * 0.25;
          const lowerBendLift = overlapsBentOuter ? Math.max(0, lower.bend.value) * 0.14 : 0;

          const safeFloor = lower.y.value + minSepGap + upperDrop + lowerDrop + lowerBendLift;
          if (safeFloor > requiredY) {
            requiredY = safeFloor;
          }
        }
      }

      if (requiredY > upper.y.value + 1e-5) {
        current[i] = {
          ...upper,
          y: { value: requiredY, velocity: Math.max(0, upper.y.velocity) },
        };
      }
    }
  }

  return { nextStates: current, isSettled: allSettled };
}

export interface FlipbookLeafKinematics {
  openSpreadFactor: number;
  leftBendDeg: number;
  rightBendDeg: number;
  leafAngleDeg: number;
  /** World-space Z lift applied BEFORE rotateY so the turning leaf stays strictly in front of BOTH resting pages at all angles */
  leafWorldLiftZ: number;
  /** Exact deterministic face visibility (prevents any backface-visibility flicker around -90deg!) */
  showFrontFace: boolean;
  showBackFace: boolean;
  /** Smooth continuous shadow opacity swept onto the left & right resting pages (ZERO midpoint snap/trip!) */
  leftCastShadowOpacity: number;
  rightCastShadowOpacity: number;
  bookCenterShiftX: number;
  footprintLeft: number;
  footprintWidth: number;
}

/**
 * Pure 3D kinematics for the curved flipbook page turn.
 * Guarantees:
 *  1. `translateZ(leafWorldLiftZ) rotateY(leafAngleDeg)` puts the turning leaf STRICTLY in front
 *     of both `underLeftPage` and `underRightPage` for every `progress` in `[0, 1]` (zero Z-buffer burial!).
 *  2. Deterministic front/back face visibility switching cleanly at `-90deg` (zero old-page flash!).
 *  3. Continuous, smooth cross-faded cast shadows across BOTH pages (ZERO abrupt midpoint shadow jump/trip!).
 *  4. Continuous book centering & shadow footprint across cover open, spread turn, and back-cover close.
 */
export function computeFlipbookLeafKinematics(params: {
  isSpread: boolean;
  displayW: number;
  spineBendDeg: number;
  hasUnderLeft: boolean;
  hasUnderRight: boolean;
  isFlipping: boolean;
  curlNorm: number;
  isOpeningCover: boolean;
  isClosingCover: boolean;
  isClosingBack: boolean;
  isOpeningBack: boolean;
}): FlipbookLeafKinematics {
  const {
    isSpread,
    displayW,
    spineBendDeg,
    hasUnderLeft,
    hasUnderRight,
    isFlipping,
    curlNorm,
    isOpeningCover,
    isClosingCover,
    isClosingBack,
    isOpeningBack,
  } = params;

  const c = Math.max(0, Math.min(1, curlNorm));
  const curlLiftFactor = Math.sin(c * Math.PI);

  let openSpreadFactor = 1;
  if (isSpread) {
    if (isOpeningCover || isClosingCover) {
      openSpreadFactor = c;
    } else if (isClosingBack || isOpeningBack) {
      openSpreadFactor = 1 - c;
    } else if (!hasUnderLeft && hasUnderRight) {
      openSpreadFactor = 0;
    } else if (hasUnderLeft && !hasUnderRight) {
      openSpreadFactor = 0;
    }
  }

  const leftBendDeg = spineBendDeg * openSpreadFactor;
  const rightBendDeg = -spineBendDeg * openSpreadFactor;

  const leafStartAngle = isOpeningCover || isClosingCover ? 0 : -spineBendDeg;
  const leafEndAngle = isClosingBack || isOpeningBack ? -180 : -180 + spineBendDeg;
  const leafAngleDeg = leafStartAngle + (leafEndAngle - leafStartAngle) * c;

  // World-space Z lift (applied BEFORE rotateY in CSS transform list!) so Z_leaf > Z_static across [0..1]
  // Starts & ends at +1.0px so the handoff to the resting page is sub-pixel invisible with zero Z-fighting!
  const leafWorldLiftZ = isFlipping ? 1.0 + curlLiftFactor * 7.5 : 0;

  // Exact deterministic face selection at -90deg crossing -> ZERO old-page flash or backface glitch
  const showFrontFace = leafAngleDeg > -90;
  const showBackFace = leafAngleDeg <= -90;

  // Smooth trigonometric cast-shadow transfer across BOTH pages: ZERO abrupt jump at c = 0.5!
  const rightCastShadowOpacity = isFlipping
    ? curlLiftFactor * Math.pow(Math.cos(c * Math.PI * 0.5), 1.35) * 0.34
    : 0;
  const leftCastShadowOpacity = isFlipping
    ? curlLiftFactor * Math.pow(Math.sin(c * Math.PI * 0.5), 1.35) * 0.34
    : 0;

  let bookCenterShiftX = 0;
  if (isSpread) {
    if (isOpeningCover || isClosingCover) {
      bookCenterShiftX = -(displayW / 2) * (1 - c);
    } else if (isClosingBack || isOpeningBack) {
      bookCenterShiftX = (displayW / 2) * c;
    } else if (!hasUnderLeft && hasUnderRight) {
      bookCenterShiftX = -displayW / 2;
    } else if (hasUnderLeft && !hasUnderRight) {
      bookCenterShiftX = displayW / 2;
    }
  }

  let footprintLeft = 0;
  let footprintWidth = displayW * 2;
  if (isSpread) {
    // Track the ACTUAL projected edge of the turning page rather than a linear fade/stretch!
    const tipCos = Math.cos(c * Math.PI);
    if (isOpeningCover || isClosingCover) {
      const leftReach = Math.max(0, -tipCos);
      footprintLeft = displayW * (1 - leftReach);
      footprintWidth = displayW * (1 + leftReach);
    } else if (isClosingBack || isOpeningBack) {
      const rightReach = Math.max(0, tipCos);
      footprintLeft = 0;
      footprintWidth = displayW * (1 + rightReach);
    } else if (!hasUnderLeft && hasUnderRight) {
      footprintLeft = displayW;
      footprintWidth = displayW;
    } else if (hasUnderLeft && !hasUnderRight) {
      footprintLeft = 0;
      footprintWidth = displayW;
    }
  }

  return {
    openSpreadFactor,
    leftBendDeg,
    rightBendDeg,
    leafAngleDeg,
    leafWorldLiftZ,
    showFrontFace,
    showBackFace,
    leftCastShadowOpacity,
    rightCastShadowOpacity,
    bookCenterShiftX,
    footprintLeft,
    footprintWidth,
  };
}

export interface CurvedPageStrip {
  index: number;
  u0: number;
  u1: number;
  /** 3D world coords relative to spine (x=0, z=0) */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Midpoint depth for exact back-to-front painter sorting */
  zMid: number;
  /** Perspective-projected screen X relative to spine */
  sx0: number;
  sx1: number;
  /** Perspective vertical scale factor (> 1 as sheet lifts toward camera, creating curved top/bottom edges!) */
  scale0: number;
  scale1: number;
  /** Exact screen-space front/back visibility (sx1 >= sx0) */
  isFront: boolean;
  /** Continuous physically-based shadow darkening [0..0.38] (zero stripes!) */
  shadeAlpha: number;
  /** Continuous warm satin paper sheen [0..0.18] */
  sheenAlpha: number;
}

export interface CurvedPageProfile {
  strips: CurvedPageStrip[];
  /** Maximum height Z lifted toward viewer */
  maxZ: number;
  /** Projected screen X of the leading fold / curl crest */
  crestScreenX: number;
  /** Projected screen X of the outer paper tip */
  tipScreenX: number;
  /** Continuous shadow alpha cast onto right & left resting pages */
  rightShadowAlpha: number;
  leftShadowAlpha: number;
}

/**
 * Pure constant-arclength 3D parametric paper-curl profile (default 48 thin strips).
 * Guarantees:
 *  - Arc length === pageWidth at EVERY progress in [0..1] (zero rubbery stretching).
 *  - Dead-flat (`z === 0`) at `progress = 0` (right page) and `progress = 1` (left page).
 *  - `z >= 0` everywhere (never clips behind resting pages).
 *  - Smooth organic peel-up at takeoff, graceful cylindrical C-curl across center, and air-cushion landing.
 *  - Continuous surface-normal lighting (zero Venetian-blind stripes).
 */
export function computeCurvedPageProfile(params: {
  progress: number;
  direction: 'next' | 'prev';
  pageWidth: number;
  segments?: number;
  cameraDistance?: number;
}): CurvedPageProfile {
  const c = Math.max(0, Math.min(1, params.progress));
  const W = Math.max(10, params.pageWidth);
  const count = Math.max(12, Math.min(72, Math.round(params.segments ?? 48)));
  const camDist = Math.max(900, params.cameraDistance ?? 2200);
  const ds = W / count;

  const sinPi = Math.sin(Math.PI * c);
  const sin2Pi = Math.sin(2 * Math.PI * c);
  const dirSign = params.direction === 'next' ? 1 : -1;

  // Authentic flexible coated-paper curl (zero stiff-plank dead zone on early peel!):
  // - peelRad lifts the outer edge gracefully off the stack on takeoff & cushions it down on landing
  // - dragRad concentrates aerodynamic C-bow across the mid-air sweep without cancelling early peel
  const peelRad = 0.5 * sin2Pi * Math.pow(sinPi, 0.55);
  const dragRad = -dirSign * 0.54 * Math.pow(sinPi, 1.85);
  const totalBendRad = peelRad + dragRad;

  const baseTheta = c * Math.PI;
  const rootTheta = Math.max(0, Math.min(Math.PI, baseTheta - totalBendRad * 0.34));

  // Soft warm studio key light from upper-front-left in XZ plane (consistent with cast shadow angle!)
  const lx = -0.34;
  const lz = 0.94;

  const strips: CurvedPageStrip[] = [];
  let x = 0;
  let z = 0;
  let maxZ = 0;
  let crestScreenX = 0;

  for (let i = 0; i < count; i++) {
    const u0 = i / count;
    const u1 = (i + 1) / count;
    const uMid = (i + 0.5) / count;

    let theta: number;
    if (c <= 0.0001) {
      theta = 0;
    } else if (c >= 0.9999) {
      theta = Math.PI;
    } else {
      const rawTheta = rootTheta + totalBendRad * Math.pow(uMid, 1.25);
      theta = Math.max(0.0005, Math.min(Math.PI - 0.0005, rawTheta));
    }

    const x0 = x;
    const z0 = z;
    const x1 = x0 + ds * Math.cos(theta);
    const z1 = z0 + ds * Math.sin(theta);
    x = x1;
    z = z1;

    const zMid = (z0 + z1) * 0.5;
    const scale0 = camDist / Math.max(300, camDist - z0);
    const scale1 = camDist / Math.max(300, camDist - z1);
    const sx0 = x0 * scale0;
    const sx1 = x1 * scale1;

    if (zMid > maxZ) {
      maxZ = zMid;
      crestScreenX = (sx0 + sx1) * 0.5;
    }

    const isFront = sx1 >= sx0;

    // Outward visible surface normal in XZ plane; gentle grazing blend right at cos(theta)=0
    // keeps front-vs-back directional lighting vivid while staying C0-smooth across the curved fold!
    const nx = isFront ? -Math.sin(theta) : Math.sin(theta);
    const nz = Math.abs(Math.cos(theta));
    const horizWeight = Math.pow(nz, 0.45);
    const ndotl = Math.max(0, Math.min(1, nx * lx * horizWeight + nz * lz));

    const shadeAlpha = Number((sinPi * Math.pow(1 - ndotl, 1.25) * 0.34).toFixed(4));
    const sheenAlpha = Number((sinPi * Math.pow(ndotl, 7) * 0.16).toFixed(4));

    strips.push({
      index: i,
      u0,
      u1,
      x0,
      z0,
      x1,
      z1,
      zMid,
      sx0,
      sx1,
      scale0,
      scale1,
      isFront,
      shadeAlpha,
      sheenAlpha,
    });
  }

  const tipScreenX = strips.length > 0 ? strips[strips.length - 1].sx1 : 0;
  const rightShadowAlpha = Number((sinPi * Math.pow(Math.cos(c * Math.PI * 0.5), 1.25) * 0.32).toFixed(4));
  const leftShadowAlpha = Number((sinPi * Math.pow(Math.sin(c * Math.PI * 0.5), 1.25) * 0.32).toFixed(4));

  return {
    strips,
    maxZ,
    crestScreenX,
    tipScreenX,
    rightShadowAlpha,
    leftShadowAlpha,
  };
}

export interface PageCastShadowSample {
  /** Position along the resting book plane relative to spine (`>= 0` on right/bottom, `<= 0` on left/top) */
  pos: number;
  /** Normalized distance from spine in `[0..1]` */
  u: number;
  /** Exact Lambertian hemisphere ambient occlusion fraction in `[0..1]` */
  ao: number;
  /** Exact ray-cast soft-area key-light shadow fraction in `[0..1]` */
  keyShadow: number;
  /** Combined physical shadow darkening alpha in `[0..0.55]` */
  totalAlpha: number;
  /** Height Z of the 3D turning-sheet point defining the shadow horizon at `pos` */
  occluderZ: number;
}

export interface PageCastShadowProfile {
  /** Exact physical cast shadow samples across the positive resting page (`0 -> +pageSpan`) */
  positiveSamples: PageCastShadowSample[];
  /** Exact physical cast shadow samples across the negative resting page (`0 -> -pageSpan`) */
  negativeSamples: PageCastShadowSample[];
  /** Exact ray-projected shadow bounds on the z=0 plane relative to spine */
  projectedMinX: number;
  projectedMaxX: number;
  /** Height Z of the sheet vertices casting the min/max projected shadow boundaries */
  projectedMinZ: number;
  projectedMaxZ: number;
  /** Smooth contact-liftoff gate in `[0..1]` (0 at dead-flat rest, 1 as soon as sheet lifts >= 10px) */
  liftEnv: number;
}

/**
 * True physically-based Horizon-Based Ambient Occlusion (HBAO) + Soft Area-Light Ray-Cast
 * shadow profile computed directly from the 3D turning page's actual strip vertices `(x_k, z_k)`.
 *
 * Unlike a lazy opacity fade:
 *  - Every sample on the resting left/right (or top/bottom) page computes the exact angular horizon
 *    subtended by the 3D turning sheet as seen from that point on the paper!
 *  - Directional key-light shadow ONLY falls where the 3D sheet physically blocks the light ray.
 *  - Penumbra softness scales AUTOMATICALLY with the height `z` of the casting part of the sheet:
 *    razor-tight contact shadow when close to touchdown/takeoff, broad silky softbox penumbra mid-air!
 */
export function computePageCastShadowProfile(params: {
  profile: CurvedPageProfile;
  pageSpan: number;
  /** Elevation angle of the studio key softbox in the (axis, Z) plane (`PI/2` = overhead, `> PI/2` = from left/top) */
  lightAngleRad?: number;
  /** Angular half-width of the softbox area light (controls physical penumbra width per unit Z) */
  lightConeHalfRad?: number;
  samplesPerSide?: number;
}): PageCastShadowProfile {
  const { profile, pageSpan } = params;
  const W = Math.max(10, pageSpan);
  // Warm gallery softbox slightly left/above center (~15.5 deg left of overhead -> consistent with lx = -0.34, lz = 0.94!)
  const lightAngle = params.lightAngleRad ?? Math.atan2(0.94, -0.34); // ~1.918 rad (109.9 deg)
  const coneHalf = params.lightConeHalfRad ?? 0.36; // ~20.6 deg area softbox half-angle
  const sampleCount = Math.max(16, Math.min(80, Math.round(params.samplesPerSide ?? 48)));

  // Smooth contact-liftoff gate: strictly 0 when page is dead-flat (maxZ <= 0.01px), reaches 1.0 as soon as sheet lifts 10px!
  const liftEnv = profile.maxZ <= 0.01 ? 0 : smootherstep(Math.min(1, profile.maxZ / 10));

  // Extract the exact N+1 3D sheet vertices (x_k, z_k) from the curved strips
  const vertsX: number[] = [];
  const vertsZ: number[] = [];
  for (let i = 0; i < profile.strips.length; i++) {
    const s = profile.strips[i];
    if (i === 0) {
      vertsX.push(s.x0);
      vertsZ.push(s.z0);
    }
    vertsX.push(s.x1);
    vertsZ.push(s.z1);
  }

  // Exact ray projection along key light direction onto z=0 plane: projX = x - cot(lightAngle) * z
  const raySlope = -Math.cos(lightAngle) / Math.max(0.25, Math.sin(lightAngle)); // positive (+0.36) for light from left!
  let projectedMinX = 0;
  let projectedMaxX = 0;
  let projectedMinZ = 0;
  let projectedMaxZ = 0;

  for (let k = 0; k < vertsX.length; k++) {
    const px = vertsX[k] + raySlope * vertsZ[k];
    if (k === 0 || px < projectedMinX) {
      projectedMinX = px;
      projectedMinZ = vertsZ[k];
    }
    if (k === 0 || px > projectedMaxX) {
      projectedMaxX = px;
      projectedMaxZ = vertsZ[k];
    }
  }

  const positiveSamples: PageCastShadowSample[] = [];
  const negativeSamples: PageCastShadowSample[] = [];

  // Non-uniform sampling (denser near spine & mid-span, smooth all the way to outer edge)
  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const u = Math.pow(t, 1.15); // slight extra density near the spine & contact pocket

    // --- POSITIVE RESTING PAGE (Right page in horizontal spread, Bottom page in vertical spread) ---
    {
      const pos = u * W;
      let alphaMin = Math.PI;
      let occluderZ = 0;
      for (let k = 1; k < vertsX.length; k++) {
        const dz = vertsZ[k];
        if (dz <= 1e-4) continue;
        const dx = vertsX[k] - pos;
        const ang = Math.atan2(dz, dx);
        if (ang < alphaMin) {
          alphaMin = ang;
          occluderZ = dz;
        }
      }
      // Exact Lambertian hemisphere occlusion of [alphaMin, PI]
      const ao = 0.5 * (1 + Math.cos(alphaMin));
      // Soft-area directional key-light blockage (1 when alphaMin <= lightAngle - coneHalf, 0 when >= lightAngle + coneHalf)
      const keyShadow = smootherstep((lightAngle + coneHalf - alphaMin) / (2 * coneHalf));
      // Subtle near-contact darkening when the lifted sheet hovers closely above this pixel
      const contactBoost = occluderZ > 0 && occluderZ < 48 ? (1 - occluderZ / 48) * ao * 0.08 : 0;
      const totalAlpha = liftEnv * Math.min(0.54, ao * 0.21 + keyShadow * 0.27 + contactBoost);

      positiveSamples.push({
        pos,
        u,
        ao: Number(ao.toFixed(4)),
        keyShadow: Number(keyShadow.toFixed(4)),
        totalAlpha: Number(totalAlpha.toFixed(4)),
        occluderZ: Number(occluderZ.toFixed(2)),
      });
    }

    // --- NEGATIVE RESTING PAGE (Left page in horizontal spread, Top page in vertical spread) ---
    {
      const pos = -u * W;
      let alphaMax = 0;
      let occluderZ = 0;
      for (let k = 1; k < vertsX.length; k++) {
        const dz = vertsZ[k];
        if (dz <= 1e-4) continue;
        const dx = vertsX[k] - pos;
        const ang = Math.atan2(dz, dx);
        if (ang > alphaMax) {
          alphaMax = ang;
          occluderZ = dz;
        }
      }
      // Exact Lambertian hemisphere occlusion of [0, alphaMax]
      const ao = 0.5 * (1 - Math.cos(alphaMax));
      // Soft-area directional key-light blockage (1 when alphaMax >= lightAngle + coneHalf, 0 when <= lightAngle - coneHalf)
      const keyShadow = smootherstep((alphaMax - (lightAngle - coneHalf)) / (2 * coneHalf));
      const contactBoost = occluderZ > 0 && occluderZ < 48 ? (1 - occluderZ / 48) * ao * 0.08 : 0;
      const totalAlpha = liftEnv * Math.min(0.54, ao * 0.21 + keyShadow * 0.27 + contactBoost);

      negativeSamples.push({
        pos,
        u,
        ao: Number(ao.toFixed(4)),
        keyShadow: Number(keyShadow.toFixed(4)),
        totalAlpha: Number(totalAlpha.toFixed(4)),
        occluderZ: Number(occluderZ.toFixed(2)),
      });
    }
  }

  return {
    positiveSamples,
    negativeSamples,
    projectedMinX,
    projectedMaxX,
    projectedMinZ,
    projectedMaxZ,
    liftEnv,
  };
}

export type FolderStackTransitionMode = 'toss-on-top' | 'pull-from-under' | 'lay-on-top';

/**
 * Physical desk-stack manager for the `/folders` viewer:
 * - Selecting a new folder (not already beneath the current one in the stack) tosses/drops it ON TOP of the current folder.
 * - Going back to a folder that is ALREADY sitting underneath in the stack slides/pulls it cleanly OUT FROM UNDERNEATH!
 */
export function computeFolderStackTransition(
  currentStackOrder: string[],
  nextFolderId: string,
): { mode: FolderStackTransitionMode; nextStackOrder: string[]; underFolderId: string | null } {
  if (currentStackOrder.length === 0) {
    return { mode: 'toss-on-top', nextStackOrder: [nextFolderId], underFolderId: null };
  }
  const topId = currentStackOrder[currentStackOrder.length - 1];
  if (topId === nextFolderId) {
    return {
      mode: 'toss-on-top',
      nextStackOrder: currentStackOrder,
      underFolderId: currentStackOrder.length > 1 ? currentStackOrder[currentStackOrder.length - 2] : null,
    };
  }

  const existingIdx = currentStackOrder.indexOf(nextFolderId);
  if (existingIdx >= 0 && existingIdx < currentStackOrder.length - 1) {
    // Folder is ALREADY underneath in our physical desk stack -> pull it out from under the current top folder!
    const withoutNext = currentStackOrder.filter((id) => id !== nextFolderId);
    return {
      mode: 'pull-from-under',
      nextStackOrder: [...withoutNext, nextFolderId],
      underFolderId: topId,
    };
  }

  // Brand-new folder -> toss/drop it physically ON TOP of the current folder!
  return {
    mode: 'toss-on-top',
    nextStackOrder: [...currentStackOrder, nextFolderId],
    underFolderId: topId,
  };
}

export const PAGE_OVERLAY_SAMPLE_US = [
  0,
  0.005,
  0.012,
  0.022,
  0.036,
  0.055,
  0.08,
  0.115,
  0.16,
  0.22,
  0.3,
  0.42,
  0.56,
  0.72,
  0.86,
  0.94,
  0.985,
  1,
] as const;

export interface PageOverlaySample {
  /** Dark multiply-like ink/shadow alpha in [0..0.62] drawn with rgba(12, 8, 4, darkAlpha) */
  darkAlpha: number;
  /** Warm sunlit paper highlight alpha in [0..0.24] drawn with rgba(255, 253, 246, lightAlpha) */
  lightAlpha: number;
}

/**
 * SINGLE SOURCE OF TRUTH for center-line spine shadow, saddle-stitch crease occlusion,
 * warm sunlit paper arch highlight, and single-cover spine bevel.
 * Used identically by BOTH resting `CrispPageCanvas` (CSS gradients) AND turning `CurvedTurnCanvas`
 * (Canvas2D hardware gradient) so frame 0 and final frame of every page turn are mathematically
 * 100% pixel-identical with ZERO instantaneous center-line or contour jump!
 *
 * @param u Normalized distance from the book spine edge: `0` = inner spine crease, `1` = outer free edge.
 * @param spineStrength Continuous [0..1] openness factor (`0` = closed single cover, `1` = open 2-page spread).
 */
export function evaluatePageOverlayAtU(u: number, spineStrength: number): PageOverlaySample {
  const uc = Math.max(0, Math.min(1, u));
  const s = Math.max(0, Math.min(1, spineStrength));

  // Open-spread saddle-stitch gutter shadow (smooth continuous valley from u = 0 -> 0.24)
  const gutterProx = uc < 0.24 ? 1 - uc / 0.24 : 0;
  const openSpineDark =
    Math.pow(gutterProx, 2.4) * 0.36 +
    Math.pow(gutterProx, 8.5) * 0.16;

  // Delicate outer paper-edge micro-shading on open spread (u = 0.94 -> 1.0)
  const openOuterDark = uc > 0.94 ? Math.pow((uc - 0.94) / 0.06, 1.8) * 0.035 : 0;
  const openDark = openSpineDark + openOuterDark;

  // Warm sunlit arch highlight across open spread (peaks gently around u = 0.44)
  const openLight = Math.exp(-Math.pow((uc - 0.44) / 0.24, 2)) * 0.105;

  // Closed single-cover subtle folded-spine bevel (u = 0 -> 0.055) + gentle highlight at u = 0.06
  const coverSpineProx = uc < 0.055 ? 1 - uc / 0.055 : 0;
  const coverOuterProx = uc > 0.94 ? (uc - 0.94) / 0.06 : 0;
  const coverDark = Math.pow(coverSpineProx, 2.2) * 0.145 + Math.pow(coverOuterProx, 1.8) * 0.035;
  const coverLight = Math.exp(-Math.pow((uc - 0.065) / 0.055, 2)) * 0.075;

  // Linear blend across continuous `spineStrength` -> C1 smooth transition when opening/closing cover!
  const darkAlpha = coverDark * (1 - s) + openDark * s;
  const lightAlpha = coverLight * (1 - s) + openLight * s;

  return {
    darkAlpha: Number(darkAlpha.toFixed(4)),
    lightAlpha: Number(lightAlpha.toFixed(4)),
  };
}

/**
 * Generates exact CSS `linear-gradient(...)` strings for `CrispPageCanvas` directly from
 * `evaluatePageOverlayAtU`, guaranteeing pixel-exact parity with `CurvedTurnCanvas`.
 */
export function buildPageOverlayCssGradients(
  side: 'left' | 'right' | 'top' | 'bottom' | 'single' | 'single-top',
  spineStrength: number,
): { darkCss: string; lightCss: string } {
  const effectiveStrength =
    side === 'single' || side === 'single-top' ? 0 : Math.max(0, Math.min(1, spineStrength));
  const isVertical = side === 'top' || side === 'bottom' || side === 'single-top';
  const angle = isVertical ? '180deg' : '90deg';
  const reversed = side === 'left' || side === 'top';
  const darkStops: string[] = [];
  const lightStops: string[] = [];

  if (reversed) {
    // Left page (or top page of vertical spread): outer edge (u = 1) at 0% -> spine edge (u = 0) at 100%
    for (let i = PAGE_OVERLAY_SAMPLE_US.length - 1; i >= 0; i--) {
      const u = PAGE_OVERLAY_SAMPLE_US[i];
      const pct = ((1 - u) * 100).toFixed(2);
      const { darkAlpha, lightAlpha } = evaluatePageOverlayAtU(u, effectiveStrength);
      darkStops.push(`rgba(12, 8, 4, ${darkAlpha.toFixed(4)}) ${pct}%`);
      lightStops.push(`rgba(255, 253, 246, ${lightAlpha.toFixed(4)}) ${pct}%`);
    }
  } else {
    // Right page / bottom page / single cover: spine edge (u = 0) at 0% -> outer edge (u = 1) at 100%
    for (let i = 0; i < PAGE_OVERLAY_SAMPLE_US.length; i++) {
      const u = PAGE_OVERLAY_SAMPLE_US[i];
      const pct = (u * 100).toFixed(2);
      const { darkAlpha, lightAlpha } = evaluatePageOverlayAtU(u, effectiveStrength);
      darkStops.push(`rgba(12, 8, 4, ${darkAlpha.toFixed(4)}) ${pct}%`);
      lightStops.push(`rgba(255, 253, 246, ${lightAlpha.toFixed(4)}) ${pct}%`);
    }
  }

  return {
    darkCss: `linear-gradient(${angle}, ${darkStops.join(', ')})`,
    lightCss: `linear-gradient(${angle}, ${lightStops.join(', ')})`,
  };
}

export const RESTING_UNDER_PEEK = {
  x: -12,
  y: 8,
  scale: 0.976,
  rotate: -1.6,
  brightness: 0.93,
  opacity: 0.9,
} as const;

export interface DeskStackPose {
  activeX: number;
  activeY: number;
  activeScale: number;
  activeRotate: number;
  activeOpacity: number;
  activeBrightness: number;
  activeZIndex: number;
  activeShadowY: number;
  activeShadowBlur: number;
  activeShadowAlpha: number;
  /** Smooth [0..1] opacity for the resting studio ground shadow & reflection (ZERO snap at t=0 or t=1!) */
  groundShadowOpacity: number;
  underX: number;
  underY: number;
  underScale: number;
  underRotate: number;
  underOpacity: number;
  underBrightness: number;
  underZIndex: number;
}

export interface DeskStackPoseOptions {
  /** Visible viewport/stage width in CSS px so off-camera entrances start 100% outside camera view */
  stageWidth?: number;
  /** Visible viewport/stage height in CSS px so top-drop entrances start 100% above camera view */
  stageHeight?: number;
  /** Active brochure height in CSS px */
  pageHeight?: number;
  /** Off-camera entrance edge for `'lay-on-top'` ('left' | 'right' | 'top') */
  enterFrom?: 'top' | 'left' | 'right';
  /** Pull direction for `'pull-from-under'` (-1 = left, +1 = right) */
  pullSide?: -1 | 1;
  /** When true, resting desk stack stays centered at (0,0) with scale=1, rotate=0 instead of tilted peek */
  stayPutUnder?: boolean;
}

/**
 * Pure 60fps physical desk-stack choreography for switching brochures on `/folders-pagina`:
 * - `'lay-on-top'`: brand-new brochure enters 100% solid (`opacity: 1`) from COMPLETELY OUTSIDE the camera
 *   viewport (left, right, or top — NEVER fading in out of thin air!), sweeps/falls naturally onto the desk
 *   under gravity with smooth shadow handoff, while the underlying stack stays 100% motionless.
 * - `'pull-from-under'`: returning brochure ALREADY lying in the stack starts strictly underneath (`zIndex: 2`),
 *   pulls physically OUT horizontally past the stack while the stack gently shifts opposite for >100% air-gap
 *   clearance, swaps cleanly ABOVE (`zIndex: 34`) ONLY at peak separation (`t = 0.48`), and glides onto top.
 */
export function computeDeskStackPose(
  mode: FolderStackTransitionMode,
  tRaw: number,
  pageWidth = 420,
  options?: DeskStackPoseOptions,
): DeskStackPose {
  const t = Math.max(0, Math.min(1, tRaw));
  const w = Math.max(200, pageWidth);
  const h = Math.max(240, options?.pageHeight ?? w * 1.38);
  const rest = RESTING_UNDER_PEEK;

  if (mode === 'lay-on-top') {
    // True off-camera physical desk entrance: NEVER fades in from thin air (opacity = 1 always!).
    // Brochure enters cleanly from outside left, right, or top of camera viewport and settles onto the stack
    // while every underlying folder remains 100% motionless in its exact resting position.
    const enterFrom = options?.enterFrom ?? 'right';
    const stageW = Math.max(w * 2.2, options?.stageWidth ?? w * 2.6);
    const stageH = Math.max(h * 1.5, options?.stageHeight ?? h * 1.9);

    let startX = 0;
    let startY = 0;
    let startRotate = 0;

    if (enterFrom === 'right') {
      startX = stageW * 0.5 + w * 0.72;
      startY = -Math.min(132, stageH * 0.16);
      startRotate = 8.2;
    } else if (enterFrom === 'left') {
      startX = -(stageW * 0.5 + w * 0.72);
      startY = -Math.min(132, stageH * 0.16);
      startRotate = -8.2;
    } else {
      startX = 0;
      startY = -(stageH * 0.5 + h * 0.72);
      startRotate = 2.6;
    }

    // Immediate off-camera entry with silky gravity air-cushion deceleration onto (0, 0)
    const glide = 1 - Math.pow(1 - t, 3.2);
    const rotEase = 1 - Math.pow(1 - t, 2.8);
    const landBlend = smootherstep(Math.max(0, Math.min(1, (t - 0.62) / 0.38)));
    const underDim = smootherstep(Math.max(0, Math.min(1, (t - 0.18) / 0.82)));

    return {
      activeX: startX * (1 - glide),
      activeY: startY * (1 - glide),
      activeScale: 1 + (1 - glide) * 0.068,
      activeRotate: startRotate * (1 - rotEase),
      activeOpacity: 1,
      activeBrightness: 1,
      activeZIndex: 34,
      activeShadowY: 14 + (1 - glide) * 34,
      activeShadowBlur: 24 + (1 - glide) * 44,
      activeShadowAlpha: (0.24 + (1 - glide) * 0.08) * (1 - landBlend),
      groundShadowOpacity: landBlend,
      underX: 0,
      underY: 0,
      underScale: 1,
      underRotate: 0,
      underOpacity: 1,
      underBrightness: 1 - 0.07 * underDim,
      underZIndex: 10,
    };
  }

  if (mode === 'toss-on-top') {
    const glide = smootherstep(t);
    const settle = smootherstep(Math.max(0, Math.min(1, (t - 0.18) / 0.82)));
    const fadeIn = Math.min(1, t / 0.14);
    const airArc = Math.sin(glide * Math.PI);
    const landBlend = smootherstep(Math.max(0, Math.min(1, (t - 0.62) / 0.38)));

    return {
      activeX: (1 - glide) * Math.min(230, w * 0.52),
      activeY: -(1 - glide) * 34 - airArc * 10,
      activeScale: 1 + (1 - glide) * 0.045 + airArc * 0.012,
      activeRotate: (1 - glide) * 4.4,
      activeOpacity: fadeIn * fadeIn * (3 - 2 * fadeIn),
      activeBrightness: 1,
      activeZIndex: 34,
      activeShadowY: 14 + (1 - glide) * 28 + airArc * 10,
      activeShadowBlur: 24 + (1 - glide) * 38 + airArc * 12,
      activeShadowAlpha: (0.18 + (1 - glide) * 0.08) * (1 - landBlend),
      groundShadowOpacity: landBlend,
      underX: rest.x * settle,
      underY: rest.y * settle,
      underScale: 1 + (rest.scale - 1) * settle,
      underRotate: rest.rotate * settle,
      underOpacity: 1 + (rest.opacity - 1) * settle,
      underBrightness: 1 + (rest.brightness - 1) * settle,
      underZIndex: 8,
    };
  }

  // 'pull-from-under'
  // Pull returning brochure out from strictly underneath the stack (`zIndex: 2` < `underStack`)
  // while the stack yields opposite so combined separation (1.08 * w) ALWAYS exceeds full brochure width!
  const swapT = 0.48;
  const pullDir = options?.pullSide ?? -1;
  const stayPutUnder = Boolean(options?.stayPutUnder);
  const restX = stayPutUnder ? 0 : rest.x;
  const restY = stayPutUnder ? 0 : rest.y;
  const restScale = stayPutUnder ? 1 : rest.scale;
  const restRotate = stayPutUnder ? 0 : rest.rotate;
  const restOpacity = stayPutUnder ? 1 : rest.opacity;
  const restBrightness = rest.brightness;

  const pullDist = Math.max(220, w * 0.78);
  const yieldOppDist = Math.max(84, w * 0.3);
  const peakPullX = pullDir * pullDist;
  const peakYieldX = -pullDir * yieldOppDist;
  const peakPullRot = pullDir * 7.2;
  const peakYieldRot = -pullDir * 2.1;

  if (t <= swapT) {
    // Phase 1: Pull returning brochure cleanly out from underneath while stack yields opposite
    const u = smootherstep(t / swapT);
    const liftPre = Math.sin(u * Math.PI * 0.5);
    const takeoffBlend = smootherstep(Math.min(1, t / 0.18));
    return {
      activeX: restX + (peakPullX - restX) * u,
      activeY: restY + (-22 - restY) * u,
      activeScale: restScale + (1.032 - restScale) * u,
      activeRotate: restRotate + (peakPullRot - restRotate) * u,
      activeOpacity: restOpacity + (1 - restOpacity) * u,
      activeBrightness: restBrightness + (1 - restBrightness) * u,
      activeZIndex: 2,
      activeShadowY: 16 + liftPre * 14,
      activeShadowBlur: 26 + liftPre * 22,
      activeShadowAlpha: 0.22 * takeoffBlend,
      groundShadowOpacity: 1 - takeoffBlend,
      underX: peakYieldX * u,
      underY: -4 * u,
      underScale: 1 - 0.008 * u,
      underRotate: peakYieldRot * u,
      underOpacity: 1,
      underBrightness: 1 - 0.02 * u,
      underZIndex: 20,
    };
  }

  // Phase 2: Now cleanly above ALL underStack layers (`zIndex: 34`), sweep back over center & land flat!
  const v = smootherstep((t - swapT) / (1 - swapT));
  const arc = Math.sin(v * Math.PI);
  const landBlend = smootherstep(Math.max(0, Math.min(1, (t - 0.7) / 0.3)));
  return {
    activeX: peakPullX * (1 - v),
    activeY: -22 * (1 - v) - arc * 26,
    activeScale: 1.032 * (1 - v) + 1.0 * v + arc * 0.024,
    activeRotate: peakPullRot * (1 - v),
    activeOpacity: 1,
    activeBrightness: 1,
    activeZIndex: 34,
    activeShadowY: 14 + (1 - v) * 18 + arc * 16,
    activeShadowBlur: 24 + (1 - v) * 26 + arc * 18,
    activeShadowAlpha: (0.18 + arc * 0.09) * (1 - landBlend),
    groundShadowOpacity: landBlend,
    underX: peakYieldX + (restX - peakYieldX) * v,
    underY: -4 + (restY - -4) * v,
    underScale: 0.992 + (restScale - 0.992) * v,
    underRotate: peakYieldRot + (restRotate - peakYieldRot) * v,
    underOpacity: 1 + (restOpacity - 1) * v,
    underBrightness: 0.98 + (restBrightness - 0.98) * v,
    underZIndex: 8,
  };
}

/**
 * Adaptive high-DPI render metrics scaled cleanly per screen size:
 * - Mobile (< 640px): lightweight crisp backing cap (<= 1800px at 1x, <= 2400px zoomed) for fast rendering
 * - Standard Desktop / 1920x1080: exact 2.0x bilinear-optimal supersampling (<= 3600px zoomed)
 * - Large QHD / 4K+ Monitors (> 1920px or desktop HiDPI): full 4096px studio backing resolution
 */
export function computeCrispRenderMetrics(params: {
  containerWidth: number;
  containerHeight: number;
  devicePixelRatio: number;
  zoom: number;
  pageAspectRatio?: number;
  flipAxis?: FlipAxis;
  isSinglePage?: boolean;
}): CrispRenderMetrics {
  const aspect = params.pageAspectRatio ?? 210 / 297;
  const flipAxis = params.flipAxis ?? getFolderFlipAxis(aspect);
  const isSinglePage = Boolean(params.isSinglePage);

  const isSpread =
    flipAxis === 'vertical'
      ? !isSinglePage && params.containerHeight >= 460
      : !isSinglePage && params.containerWidth >= 820;

  const padX = flipAxis === 'vertical' ? 48 : isSpread ? 84 : 28;
  // Generous vertical headroom prevents top-edge clipping during 3D curved turns & desk-stack glides
  const padY = params.containerWidth >= 820 ? 124 : 92;

  const availW = Math.max(220, params.containerWidth - padX);
  const availH = Math.max(280, params.containerHeight - padY);

  const maxPageW = flipAxis === 'horizontal' && isSpread ? availW / 2 : availW;
  const maxPageH = flipAxis === 'vertical' && isSpread ? availH / 2 : availH;

  let pageCssWidth = Math.min(maxPageW, maxPageH * aspect);
  let pageCssHeight = pageCssWidth / aspect;

  if (pageCssHeight > maxPageH) {
    pageCssHeight = maxPageH;
    pageCssWidth = pageCssHeight * aspect;
  }

  pageCssWidth = Math.max(160, Math.floor(pageCssWidth / 2) * 2);
  pageCssHeight = Math.max(140, Math.floor(pageCssHeight / 2) * 2);

  const dpr = Math.max(1, Math.min(params.devicePixelRatio || 1, 3));
  const zoomClamped = Math.max(1, Math.min(params.zoom || 1, 3.2));

  let qualityTier: 'mobile' | 'desktop' | 'uhd' = 'desktop';
  let perDisplayCss = 2;
  let maxBackingDim = 3600;

  // Exact integer physical pixel ratios (1:1 on Retina/HiDPI or exact 2:1 SSAA on 1x/1.25x/1.5x displays)
  // Eliminates 1.5x / 1.6x fractional GPU bilinear resampling that makes brochure text look fuzzy or jagged!
  const exactDesktopScale =
    dpr <= 1.1
      ? 2
      : dpr <= 1.65
        ? Number((dpr * 2).toFixed(2))
        : Math.min(dpr, 3);

  if (params.containerWidth < 640) {
    qualityTier = 'mobile';
    perDisplayCss = Math.min(dpr, 2);
    maxBackingDim = zoomClamped > 1.05 ? 2400 : 1800;
  } else if (params.containerWidth > 1920 || (params.containerWidth >= 1280 && dpr >= 1.75)) {
    qualityTier = 'uhd';
    perDisplayCss = exactDesktopScale;
    maxBackingDim = 4096;
  } else {
    qualityTier = 'desktop';
    perDisplayCss = exactDesktopScale;
    maxBackingDim = 3600;
  }

  let effectiveScale = perDisplayCss * zoomClamped;
  const maxCssDim = Math.max(pageCssWidth, pageCssHeight);
  if (maxCssDim * effectiveScale > maxBackingDim) {
    effectiveScale = maxBackingDim / maxCssDim;
  }

  const backingWidth = Math.round(pageCssWidth * effectiveScale);
  const backingHeight = Math.round(pageCssHeight * effectiveScale);

  return {
    pageCssWidth,
    pageCssHeight,
    backingWidth,
    backingHeight,
    effectiveScale: Number(effectiveScale.toFixed(3)),
    isSpread,
    flipAxis,
    qualityTier,
  };
}
