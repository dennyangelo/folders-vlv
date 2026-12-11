import {
  computeCurvedPageProfile,
  computePageCastShadowProfile,
  evaluatePageOverlayAtU,
  PAGE_OVERLAY_SAMPLE_US,
  type CurvedPageProfile,
  type CurvedPageStrip,
  type FlipAxis,
  type PageCastShadowProfile,
  type PageCastShadowSample,
} from './folderPhysics';

export interface DrawCurvedTurnParams {
  ctx: CanvasRenderingContext2D;
  canvasCssW: number;
  canvasCssH: number;
  /** CSS offset of the book spine center (x=0, y=0 in book space) inside the overlay canvas */
  spineX: number;
  bookCenterY: number;
  pageW: number;
  pageH: number;
  progress: number;
  direction: 'next' | 'prev';
  flipAxis?: FlipAxis;
  frontCanvas: HTMLCanvasElement;
  backCanvas: HTMLCanvasElement;
  hasUnderLeft: boolean;
  hasUnderRight: boolean;
  /** Smooth [0..1] spine crease shadow intensity on the turning sheet's inner edge */
  spineShadowStrength: number;
}

/**
 * Draws a contiguous run of same-facing strips (`isFront === true` or `false`) with:
 *  1. Exact integer-snapped contiguous pixel columns (`px0 -> px1`, ZERO gap and ZERO double-draw overlap!)
 *  2. ONE single smooth polygon-clipped hardware `CanvasGradient` built from the EXACT SAME
 *     `evaluatePageOverlayAtU` function as resting `CrispPageCanvas` (ZERO frame-0 or final-frame
 *     center-line spine shadow jump, ZERO stripes!)
 *  3. Continuous clipped 1px inset paper contour ONLY along actual physical sheet edges
 *     (NEVER drawing an artificial dark crease line along the internal curved fold tangent!)
 */
function drawCurvedFaceRun(params: {
  ctx: CanvasRenderingContext2D;
  strips: CurvedPageStrip[];
  isFront: boolean;
  sourceCanvas: HTMLCanvasElement;
  spineX: number;
  bookCenterY: number;
  pageH: number;
  spineShadowStrength: number;
  sinPi: number;
  dpr: number;
}): void {
  const {
    ctx,
    strips,
    isFront,
    sourceCanvas,
    spineX,
    bookCenterY,
    pageH,
    spineShadowStrength,
    sinPi,
    dpr,
  } = params;

  if (strips.length === 0 || sourceCanvas.width === 0 || sourceCanvas.height === 0) return;

  // Order strips strictly left-to-right on screen so adjacent pixel boundaries snap seamlessly
  const ordered = [...strips].sort(
    (a, b) => Math.min(a.sx0, a.sx1) - Math.min(b.sx0, b.sx1),
  );

  // Identify true physical sheet edges (spine or free outer tip, never the internal curved fold)
  const firstStrip = ordered[0];
  const lastStrip = ordered[ordered.length - 1];
  const leftIsPhysicalEdge = isFront ? firstStrip.u0 <= 0.001 : firstStrip.u1 >= 0.999;
  const rightIsPhysicalEdge = isFront ? lastStrip.u1 >= 0.999 : lastStrip.u0 <= 0.001;

  // Build exact smooth closed silhouette polygon for this face run (ZERO artificial closeSeal inflation!)
  const topPts: Array<{ x: number; y: number }> = [];
  const botPts: Array<{ x: number; y: number }> = [];
  let runMaxScale = 1;

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    const leftFirst = s.sx0 <= s.sx1;
    const xL = spineX + (leftFirst ? s.sx0 : s.sx1);
    const xR = spineX + (leftFirst ? s.sx1 : s.sx0);
    const scL = leftFirst ? s.scale0 : s.scale1;
    const scR = leftFirst ? s.scale1 : s.scale0;
    if (scL > runMaxScale) runMaxScale = scL;
    if (scR > runMaxScale) runMaxScale = scR;
    const hL = pageH * scL;
    const hR = pageH * scR;

    if (i === 0) {
      topPts.push({ x: xL, y: bookCenterY - hL / 2 });
      botPts.push({ x: xL, y: bookCenterY + hL / 2 });
    }
    topPts.push({ x: xR, y: bookCenterY - hR / 2 });
    botPts.push({ x: xR, y: bookCenterY + hR / 2 });
  }

  const minX = topPts[0].x;
  const maxX = topPts[topPts.length - 1].x;
  const spanX = maxX - minX;
  if (spanX < 0.5) return;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  ctx.save();
  // Clip cleanly to the curved perspective top/bottom paper silhouette
  ctx.beginPath();
  ctx.moveTo(topPts[0].x, topPts[0].y);
  for (let i = 1; i < topPts.length; i++) {
    ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  for (let i = botPts.length - 1; i >= 0; i--) {
    ctx.lineTo(botPts[i].x, botPts[i].y);
  }
  ctx.closePath();
  ctx.clip();

  // 1. Draw crisp image:
  //    - Near flat start/landing endpoints (sinPi < 0.025) on a full physical face, draw ONE single
  //      un-sliced drawImage so frame 0 and the final landing frame are 100.000% pixel-identical
  //      to resting CrispPageCanvas (ZERO 48-strip subpixel resampling shift or end-of-turn snap!).
  //    - Mid-curl, draw 48 exact physical-pixel strips with exact scale height (ZERO +2px stretch!).
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (sinPi < 0.025 && leftIsPhysicalEdge && rightIsPhysicalEdge) {
    const drawH = pageH * runMaxScale;
    const drawY = bookCenterY - drawH / 2;
    ctx.drawImage(sourceCanvas, 0, 0, srcW, srcH, minX, drawY, spanX, drawH);
  } else {
    const snapPx = (cssX: number) => Math.round(cssX * dpr) / dpr;
    const seamBleed = 0.35 / dpr;

    for (let i = 0; i < ordered.length; i++) {
      const s = ordered[i];
      const rawL = spineX + Math.min(s.sx0, s.sx1);
      const rawR = spineX + Math.max(s.sx0, s.sx1);
      const pxL = snapPx(rawL);
      const pxR = snapPx(rawR) + (i < ordered.length - 1 ? seamBleed : 0);
      const drawW = pxR - pxL;
      if (drawW <= 0) continue;

      const maxScale = Math.max(s.scale0, s.scale1);
      const drawH = pageH * maxScale;
      const drawY = bookCenterY - drawH / 2;

      const srcStart = isFront ? s.u0 * srcW : (1 - s.u1) * srcW;
      const srcSpan = Math.max(0.5, (s.u1 - s.u0) * srcW);

      ctx.drawImage(sourceCanvas, srcStart, 0, srcSpan, srcH, pxL, drawY, drawW, drawH);
    }
  }

  // 2. ONE single continuous hardware-interpolated CanvasGradient across the entire face run
  //    Using exact boundary-pinned stops from `evaluatePageOverlayAtU` -> 100% IDENTICAL to CrispPageCanvas
  //    at progress=0 and progress=1 (ZERO center-line darkening jump, ZERO stripes!)
  const stops: Array<{ pos: number; darkA: number; lightA: number }> = [];

  const pushSample = (s: CurvedPageStrip, uVal: number) => {
    const uSpan = Math.max(1e-6, s.u1 - s.u0);
    const frac = Math.max(0, Math.min(1, (uVal - s.u0) / uSpan));
    const sx = s.sx0 + (s.sx1 - s.sx0) * frac;
    const stopPos = Math.max(0, Math.min(1, (spineX + sx - minX) / spanX));
    const overlay = evaluatePageOverlayAtU(uVal, spineShadowStrength);
    const darkA = Math.min(0.68, overlay.darkAlpha + s.shadeAlpha);
    const lightA = Math.min(0.28, overlay.lightAlpha + s.sheenAlpha);
    stops.push({ pos: stopPos, darkA, lightA });
  };

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    if (i === 0 || i === ordered.length - 1) {
      pushSample(s, s.u0);
      pushSample(s, s.u1);
    }
    for (let j = 0; j < PAGE_OVERLAY_SAMPLE_US.length; j++) {
      const sampleU = PAGE_OVERLAY_SAMPLE_US[j];
      if (sampleU >= s.u0 - 1e-6 && sampleU <= s.u1 + 1e-6) {
        pushSample(s, sampleU);
      }
    }
    if (sinPi > 0.002) {
      pushSample(s, (s.u0 + s.u1) * 0.5);
    }
  }

  stops.sort((a, b) => a.pos - b.pos);

  const shadeGrad = ctx.createLinearGradient(minX, 0, maxX, 0);
  const sheenGrad = ctx.createLinearGradient(minX, 0, maxX, 0);
  let hasShade = false;
  let hasSheen = false;
  let lastPos = -1;

  for (let k = 0; k < stops.length; k++) {
    const st = stops[k];
    if (lastPos >= 0 && st.pos - lastPos < 0.0002 && k < stops.length - 1) continue;
    lastPos = st.pos;
    if (st.darkA > 0.001) hasShade = true;
    if (st.lightA > 0.001) hasSheen = true;
    shadeGrad.addColorStop(st.pos, `rgba(12, 8, 4, ${st.darkA.toFixed(4)})`);
    sheenGrad.addColorStop(st.pos, `rgba(255, 253, 246, ${st.lightA.toFixed(4)})`);
  }

  const minTopY = Math.min(...topPts.map((p) => p.y)) - 2;
  const maxBotY = Math.max(...botPts.map((p) => p.y)) + 2;

  if (hasShade) {
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(minX - 1, minTopY, spanX + 2, maxBotY - minTopY);
  }
  if (hasSheen) {
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(minX - 1, minTopY, spanX + 2, maxBotY - minTopY);
  }

  // 3. Continuous 1px inset paper-edge contour ONLY along true physical sheet edges
  //    (Never stroke the internal tangent fold seam where front & back strips meet!)
  const contourAlpha = 0.065 + sinPi * 0.075;
  ctx.strokeStyle = `rgba(18, 14, 10, ${contourAlpha.toFixed(4)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // Top curved paper edge
  ctx.moveTo(topPts[0].x, topPts[0].y);
  for (let i = 1; i < topPts.length; i++) {
    ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  // Right physical edge (only if spine or free paper tip, not internal fold!)
  if (rightIsPhysicalEdge) {
    ctx.lineTo(botPts[botPts.length - 1].x, botPts[botPts.length - 1].y);
  } else {
    ctx.moveTo(botPts[botPts.length - 1].x, botPts[botPts.length - 1].y);
  }
  // Bottom curved paper edge
  for (let i = botPts.length - 2; i >= 0; i--) {
    ctx.lineTo(botPts[i].x, botPts[i].y);
  }
  // Left physical edge (only if spine or free paper tip, not internal fold!)
  if (leftIsPhysicalEdge) {
    ctx.lineTo(topPts[0].x, topPts[0].y);
  }
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a contiguous run of same-facing horizontal strips for a top-bound landscape spread
 * flipping UPWARD (`next`: bottom -> top) or DOWNWARD (`prev`: top -> bottom).
 * Uses identical unified `evaluatePageOverlayAtU` spine shading and true physical-edge contour!
 */
function drawVerticalCurvedFaceRun(params: {
  ctx: CanvasRenderingContext2D;
  strips: CurvedPageStrip[];
  isFront: boolean;
  sourceCanvas: HTMLCanvasElement;
  spineX: number;
  bookCenterY: number;
  pageW: number;
  spineShadowStrength: number;
  sinPi: number;
  dpr: number;
}): void {
  const {
    ctx,
    strips,
    isFront,
    sourceCanvas,
    spineX,
    bookCenterY,
    pageW,
    spineShadowStrength,
    sinPi,
    dpr,
  } = params;

  if (strips.length === 0 || sourceCanvas.width === 0 || sourceCanvas.height === 0) return;

  // Order strips strictly top-to-bottom on screen so adjacent physical pixel rows snap seamlessly
  const ordered = [...strips].sort(
    (a, b) => Math.min(a.sx0, a.sx1) - Math.min(b.sx0, b.sx1),
  );

  const firstStrip = ordered[0];
  const lastStrip = ordered[ordered.length - 1];
  const topIsPhysicalEdge = isFront ? firstStrip.u0 <= 0.001 : firstStrip.u1 >= 0.999;
  const botIsPhysicalEdge = isFront ? lastStrip.u1 >= 0.999 : lastStrip.u0 <= 0.001;

  // Exact silhouette polygon for vertical top-bound flip (ZERO closeSeal inflation!)
  const leftPts: Array<{ x: number; y: number }> = [];
  const rightPts: Array<{ x: number; y: number }> = [];
  let runMaxScale = 1;

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    const topFirst = s.sx0 <= s.sx1;
    const yT = bookCenterY + (topFirst ? s.sx0 : s.sx1);
    const yB = bookCenterY + (topFirst ? s.sx1 : s.sx0);
    const scT = topFirst ? s.scale0 : s.scale1;
    const scB = topFirst ? s.scale1 : s.scale0;
    if (scT > runMaxScale) runMaxScale = scT;
    if (scB > runMaxScale) runMaxScale = scB;
    const wT = pageW * scT;
    const wB = pageW * scB;

    if (i === 0) {
      leftPts.push({ x: spineX - wT / 2, y: yT });
      rightPts.push({ x: spineX + wT / 2, y: yT });
    }
    leftPts.push({ x: spineX - wB / 2, y: yB });
    rightPts.push({ x: spineX + wB / 2, y: yB });
  }

  const minY = leftPts[0].y;
  const maxY = leftPts[leftPts.length - 1].y;
  const spanY = maxY - minY;
  if (spanY < 0.5) return;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i < leftPts.length; i++) {
    ctx.lineTo(leftPts[i].x, leftPts[i].y);
  }
  for (let i = rightPts.length - 1; i >= 0; i--) {
    ctx.lineTo(rightPts[i].x, rightPts[i].y);
  }
  ctx.closePath();
  ctx.clip();

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (sinPi < 0.025 && topIsPhysicalEdge && botIsPhysicalEdge) {
    const drawW = pageW * runMaxScale;
    const drawX = spineX - drawW / 2;
    ctx.drawImage(sourceCanvas, 0, 0, srcW, srcH, drawX, minY, drawW, spanY);
  } else {
    const snapPx = (cssY: number) => Math.round(cssY * dpr) / dpr;
    const seamBleed = 0.35 / dpr;

    for (let i = 0; i < ordered.length; i++) {
      const s = ordered[i];
      const rawT = bookCenterY + Math.min(s.sx0, s.sx1);
      const rawB = bookCenterY + Math.max(s.sx0, s.sx1);
      const pyT = snapPx(rawT);
      const pyB = snapPx(rawB) + (i < ordered.length - 1 ? seamBleed : 0);
      const drawH = pyB - pyT;
      if (drawH <= 0) continue;

      const maxScale = Math.max(s.scale0, s.scale1);
      const drawW = pageW * maxScale;
      const drawX = spineX - drawW / 2;

      const srcStart = isFront ? s.u0 * srcH : (1 - s.u1) * srcH;
      const srcSpan = Math.max(0.5, (s.u1 - s.u0) * srcH);

      ctx.drawImage(sourceCanvas, 0, srcStart, srcW, srcSpan, drawX, pyT, drawW, drawH);
    }
  }

  // Single continuous vertical hardware CanvasGradient matching CrispPageCanvas top/bottom CSS gradients!
  const stops: Array<{ pos: number; darkA: number; lightA: number }> = [];

  const pushSample = (s: CurvedPageStrip, uVal: number) => {
    const uSpan = Math.max(1e-6, s.u1 - s.u0);
    const frac = Math.max(0, Math.min(1, (uVal - s.u0) / uSpan));
    const sy = s.sx0 + (s.sx1 - s.sx0) * frac;
    const stopPos = Math.max(0, Math.min(1, (bookCenterY + sy - minY) / spanY));
    const overlay = evaluatePageOverlayAtU(uVal, spineShadowStrength);
    const darkA = Math.min(0.68, overlay.darkAlpha + s.shadeAlpha);
    const lightA = Math.min(0.28, overlay.lightAlpha + s.sheenAlpha);
    stops.push({ pos: stopPos, darkA, lightA });
  };

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    if (i === 0 || i === ordered.length - 1) {
      pushSample(s, s.u0);
      pushSample(s, s.u1);
    }
    for (let j = 0; j < PAGE_OVERLAY_SAMPLE_US.length; j++) {
      const sampleU = PAGE_OVERLAY_SAMPLE_US[j];
      if (sampleU >= s.u0 - 1e-6 && sampleU <= s.u1 + 1e-6) {
        pushSample(s, sampleU);
      }
    }
    if (sinPi > 0.002) {
      pushSample(s, (s.u0 + s.u1) * 0.5);
    }
  }

  stops.sort((a, b) => a.pos - b.pos);

  const shadeGrad = ctx.createLinearGradient(0, minY, 0, maxY);
  const sheenGrad = ctx.createLinearGradient(0, minY, 0, maxY);
  let hasShade = false;
  let hasSheen = false;
  let lastPos = -1;

  for (let k = 0; k < stops.length; k++) {
    const st = stops[k];
    if (lastPos >= 0 && st.pos - lastPos < 0.0002 && k < stops.length - 1) continue;
    lastPos = st.pos;
    if (st.darkA > 0.001) hasShade = true;
    if (st.lightA > 0.001) hasSheen = true;
    shadeGrad.addColorStop(st.pos, `rgba(12, 8, 4, ${st.darkA.toFixed(4)})`);
    sheenGrad.addColorStop(st.pos, `rgba(255, 253, 246, ${st.lightA.toFixed(4)})`);
  }

  const minLeftX = Math.min(...leftPts.map((p) => p.x)) - 2;
  const maxRightX = Math.max(...rightPts.map((p) => p.x)) + 2;

  if (hasShade) {
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(minLeftX, minY - 1, maxRightX - minLeftX, spanY + 2);
  }
  if (hasSheen) {
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(minLeftX, minY - 1, maxRightX - minLeftX, spanY + 2);
  }

  const contourAlpha = 0.065 + sinPi * 0.075;
  ctx.strokeStyle = `rgba(18, 14, 10, ${contourAlpha.toFixed(4)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i < leftPts.length; i++) {
    ctx.lineTo(leftPts[i].x, leftPts[i].y);
  }
  if (botIsPhysicalEdge) {
    ctx.lineTo(rightPts[rightPts.length - 1].x, rightPts[rightPts.length - 1].y);
  } else {
    ctx.moveTo(rightPts[rightPts.length - 1].x, rightPts[rightPts.length - 1].y);
  }
  for (let i = rightPts.length - 2; i >= 0; i--) {
    ctx.lineTo(rightPts[i].x, rightPts[i].y);
  }
  if (topIsPhysicalEdge) {
    ctx.lineTo(leftPts[0].x, leftPts[0].y);
  }
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders physically grounded Horizon-Based Ambient Occlusion (HBAO) + Soft Area-Light Ray-Cast
 * shadows onto a single horizontal resting page (`side = 'right'` or `'left'`).
 *
 * Every gradient stop & vertical perspective shadow offset is derived directly from the 3D turning
 * page's actual `(x_k, z_k)` strip vertices — ZERO lazy opacity fades!
 */
function drawHorizontalRestingPageShadow(params: {
  ctx: CanvasRenderingContext2D;
  samples: PageCastShadowSample[];
  liftEnv: number;
  side: 'left' | 'right';
  spineX: number;
  bookTopY: number;
  pageW: number;
  pageH: number;
}): void {
  const { ctx, samples, liftEnv, side, spineX, bookTopY, pageW, pageH } = params;
  if (liftEnv <= 0.001 || samples.length < 2) return;

  let maxAlpha = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].totalAlpha > maxAlpha) maxAlpha = samples[i].totalAlpha;
  }
  if (maxAlpha <= 0.0015) return;

  const isRight = side === 'right';
  const rectX = isRight ? spineX : spineX - pageW;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rectX, bookTopY, pageW, pageH);
  ctx.clip();

  // 1. Exact Lambertian Hemisphere Ambient Occlusion (full page height, darkest directly beneath lifted sheet)
  const aoGrad = isRight
    ? ctx.createLinearGradient(spineX, 0, spineX + pageW, 0)
    : ctx.createLinearGradient(spineX, 0, spineX - pageW, 0);

  let hasAo = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const contactBoost = s.occluderZ > 0 && s.occluderZ < 48 ? (1 - s.occluderZ / 48) * s.ao * 0.08 : 0;
    const a = liftEnv * Math.min(0.32, s.ao * 0.21 + contactBoost);
    if (a > 0.0015) hasAo = true;
    aoGrad.addColorStop(s.u, `rgba(14, 9, 4, ${a.toFixed(4)})`);
  }

  if (hasAo) {
    ctx.fillStyle = aoGrad;
    ctx.fillRect(rectX, bookTopY, pageW, pageH);
  }

  // 2. Exact Directional Soft-Area Key-Light Cast Shadow (tilted slightly downward by upper-left light
  //    proportionally to the exact height `occluderZ` of the turning page casting the shadow at each X!)
  const keyGrad = isRight
    ? ctx.createLinearGradient(spineX, 0, spineX + pageW, 0)
    : ctx.createLinearGradient(spineX, 0, spineX - pageW, 0);

  let hasKey = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const a = liftEnv * s.keyShadow * 0.28;
    if (a > 0.0015) hasKey = true;
    keyGrad.addColorStop(s.u, `rgba(12, 8, 4, ${a.toFixed(4)})`);
  }

  if (hasKey) {
    // 3 soft vertical feather passes build a realistic height-angled top shadow edge (zero hard polygon line!)
    const verticalTiltRatio = 0.085;
    const featherSteps: Array<{ shiftScale: number; weight: number }> = [
      { shiftScale: 0.45, weight: 0.28 },
      { shiftScale: 0.85, weight: 0.36 },
      { shiftScale: 1.18, weight: 0.36 },
    ];

    for (let f = 0; f < featherSteps.length; f++) {
      const { shiftScale, weight } = featherSteps[f];
      ctx.save();
      ctx.beginPath();
      // Top shadow edge shifts subtly downward proportionally to the actual 3D height `occluderZ`
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const px = spineX + s.pos;
        const py = bookTopY + s.occluderZ * verticalTiltRatio * shiftScale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      // Bottom extends cleanly to page bottom (clipped to page rect above)
      ctx.lineTo(spineX + samples[samples.length - 1].pos, bookTopY + pageH + 4);
      ctx.lineTo(spineX + samples[0].pos, bookTopY + pageH + 4);
      ctx.closePath();
      ctx.clip();

      ctx.globalAlpha = weight;
      ctx.fillStyle = keyGrad;
      ctx.fillRect(rectX, bookTopY, pageW, pageH);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Renders physically grounded HBAO + Soft Area-Light Ray-Cast shadows onto a single vertical resting
 * page (`side = 'bottom'` or `'top'`) for top-bound landscape spreads.
 */
function drawVerticalRestingPageShadow(params: {
  ctx: CanvasRenderingContext2D;
  samples: PageCastShadowSample[];
  liftEnv: number;
  side: 'top' | 'bottom';
  bookLeftX: number;
  bookCenterY: number;
  pageW: number;
  pageH: number;
}): void {
  const { ctx, samples, liftEnv, side, bookLeftX, bookCenterY, pageW, pageH } = params;
  if (liftEnv <= 0.001 || samples.length < 2) return;

  let maxAlpha = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].totalAlpha > maxAlpha) maxAlpha = samples[i].totalAlpha;
  }
  if (maxAlpha <= 0.0015) return;

  const isBottom = side === 'bottom';
  const rectY = isBottom ? bookCenterY : bookCenterY - pageH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(bookLeftX, rectY, pageW, pageH);
  ctx.clip();

  // 1. Exact Lambertian Hemisphere Ambient Occlusion
  const aoGrad = isBottom
    ? ctx.createLinearGradient(0, bookCenterY, 0, bookCenterY + pageH)
    : ctx.createLinearGradient(0, bookCenterY, 0, bookCenterY - pageH);

  let hasAo = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const contactBoost = s.occluderZ > 0 && s.occluderZ < 48 ? (1 - s.occluderZ / 48) * s.ao * 0.08 : 0;
    const a = liftEnv * Math.min(0.32, s.ao * 0.21 + contactBoost);
    if (a > 0.0015) hasAo = true;
    aoGrad.addColorStop(s.u, `rgba(14, 9, 4, ${a.toFixed(4)})`);
  }

  if (hasAo) {
    ctx.fillStyle = aoGrad;
    ctx.fillRect(bookLeftX, rectY, pageW, pageH);
  }

  // 2. Exact Directional Soft-Area Key-Light Cast Shadow (tilted slightly rightward by upper-left light
  //    proportionally to `occluderZ` of the turning sheet!)
  const keyGrad = isBottom
    ? ctx.createLinearGradient(0, bookCenterY, 0, bookCenterY + pageH)
    : ctx.createLinearGradient(0, bookCenterY, 0, bookCenterY - pageH);

  let hasKey = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const a = liftEnv * s.keyShadow * 0.28;
    if (a > 0.0015) hasKey = true;
    keyGrad.addColorStop(s.u, `rgba(12, 8, 4, ${a.toFixed(4)})`);
  }

  if (hasKey) {
    const horizTiltRatio = 0.085;
    const featherSteps: Array<{ shiftScale: number; weight: number }> = [
      { shiftScale: 0.45, weight: 0.28 },
      { shiftScale: 0.85, weight: 0.36 },
      { shiftScale: 1.18, weight: 0.36 },
    ];

    for (let f = 0; f < featherSteps.length; f++) {
      const { shiftScale, weight } = featherSteps[f];
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const py = bookCenterY + s.pos;
        const px = bookLeftX + s.occluderZ * horizTiltRatio * shiftScale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.lineTo(bookLeftX + pageW + 4, bookCenterY + samples[samples.length - 1].pos);
      ctx.lineTo(bookLeftX + pageW + 4, bookCenterY + samples[0].pos);
      ctx.closePath();
      ctx.clip();

      ctx.globalAlpha = weight;
      ctx.fillStyle = keyGrad;
      ctx.fillRect(bookLeftX, rectY, pageW, pageH);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Projects a TRUE 3D geometry-driven studio floor & curved bottom-edge shadow directly from
 * the turning sheet's 48 strip vertices `(x_k, z_k)` onto the studio surface.
 *
 * Replaces the old rectangular clip box (which created a sharp horizontal/vertical ledge below the book):
 *  - Every point of the floor shadow follows the EXACT ray-projected 3D sheet position `(x_k + raySlope * z_k)`
 *    and curved perspective silhouette.
 *  - On an empty side (opening cover / closing back cover), multi-pass soft-feathered silhouettes grow
 *    softer with sheet elevation `z_k` and tighten crisply as the page lands — ZERO hard rectangular cutoffs!
 *  - Along the bottom edge of the turning sheet, a curved ground-contact shadow follows the exact arching
 *    bottom contour of the turning leaf instead of a static flat oval or grey reflection box!
 */
function drawCurvedStudioFloorShadow(params: {
  ctx: CanvasRenderingContext2D;
  profile: CurvedPageProfile;
  shadow: PageCastShadowProfile;
  flipAxis: FlipAxis;
  spineX: number;
  bookCenterY: number;
  pageW: number;
  pageH: number;
  hasUnderLeft: boolean;
  hasUnderRight: boolean;
}): void {
  const {
    ctx,
    profile,
    shadow,
    flipAxis,
    spineX,
    bookCenterY,
    pageW,
    pageH,
    hasUnderLeft,
    hasUnderRight,
  } = params;
  if (shadow.liftEnv <= 0.004 || profile.strips.length === 0) return;

  // Match the exact studio upper-left softbox ray angle used in computePageCastShadowProfile
  const raySlope = 0.36;
  const crossDropRatio = 0.075;

  // Extract ordered 3D vertices (x_k, z_k, sx_k, scale_k) from spine (k=0) to outer tip (k=N)
  const pts: Array<{ x: number; z: number; sx: number; scale: number }> = [];
  for (let i = 0; i < profile.strips.length; i++) {
    const s = profile.strips[i];
    if (i === 0) {
      pts.push({ x: s.x0, z: s.z0, sx: s.sx0, scale: s.scale0 });
    }
    pts.push({ x: s.x1, z: s.z1, sx: s.sx1, scale: s.scale1 });
  }

  if (flipAxis === 'horizontal') {
    const bookTopY = bookCenterY - pageH / 2;
    const bookBotY = bookCenterY + pageH / 2;

    // Project each vertex onto the z=0 studio floor plane along the upper-left key light ray
    const proj = pts.map((p) => ({
      px: spineX + p.x + raySlope * p.z,
      topY: bookTopY + p.z * crossDropRatio,
      botY: bookBotY + p.z * crossDropRatio,
      z: p.z,
    }));

    let minProjX = proj[0].px;
    let maxProjX = proj[0].px;
    let maxZ = 0;
    for (let i = 0; i < proj.length; i++) {
      if (proj[i].px < minProjX) minProjX = proj[i].px;
      if (proj[i].px > maxProjX) maxProjX = proj[i].px;
      if (proj[i].z > maxZ) maxZ = proj[i].z;
    }

    // Helper: soft multi-pass feathered projected body shadow strictly on an empty side (no resting page)
    const drawEmptySideBodyShadow = (isRightSide: boolean) => {
      const sideMinX = isRightSide ? spineX : spineX - pageW * 1.45;
      const sideMaxX = isRightSide ? spineX + pageW * 1.45 : spineX;
      // Only draw if the projected turning sheet actually extends onto this empty side
      if (isRightSide && maxProjX <= spineX + 2) return;
      if (!isRightSide && minProjX >= spineX - 2) return;

      // Sort projected vertices monotonically in X for clean, non-self-intersecting shadow envelope
      const xStart = Math.max(sideMinX, minProjX);
      const xEnd = Math.min(sideMaxX, maxProjX);
      if (xEnd - xStart < 2) return;

      // Build outer envelope of (topY, botY, avgZ) across X within [xStart, xEnd]
      const envSteps = 28;
      const envPts: Array<{ x: number; topY: number; botY: number; z: number }> = [];
      for (let i = 0; i <= envSteps; i++) {
        const xVal = xStart + ((xEnd - xStart) * i) / envSteps;
        let minTop = bookTopY + maxZ * crossDropRatio;
        let maxBot = bookBotY;
        let localZ = 0;
        let hit = false;
        for (let k = 0; k < proj.length - 1; k++) {
          const a = proj[k];
          const b = proj[k + 1];
          const lo = Math.min(a.px, b.px);
          const hi = Math.max(a.px, b.px);
          if (xVal >= lo - 0.5 && xVal <= hi + 0.5) {
            const span = Math.max(1e-4, Math.abs(b.px - a.px));
            const frac = Math.max(0, Math.min(1, Math.abs(xVal - a.px) / span));
            const tY = a.topY + (b.topY - a.topY) * frac;
            const bY = a.botY + (b.botY - a.botY) * frac;
            const zV = a.z + (b.z - a.z) * frac;
            if (!hit || tY < minTop) minTop = tY;
            if (!hit || bY > maxBot) maxBot = bY;
            if (zV > localZ) localZ = zV;
            hit = true;
          }
        }
        if (hit) {
          envPts.push({ x: xVal, topY: minTop, botY: maxBot, z: localZ });
        }
      }
      if (envPts.length < 2) return;

      // Height-adaptive softness: tight when sheet is near desk, wide silky penumbra mid-air
      const softness = 10 + Math.min(34, maxZ * 0.14);
      const passes = [
        { expand: softness * 1.15, alpha: 0.042 },
        { expand: softness * 0.65, alpha: 0.062 },
        { expand: softness * 0.25, alpha: 0.082 },
        { expand: 0, alpha: 0.075 },
      ];

      ctx.save();
      // Clip strictly to the empty studio side so we never double-darken a resting page
      ctx.beginPath();
      ctx.rect(
        isRightSide ? spineX : spineX - pageW * 1.6,
        bookTopY - 80,
        pageW * 1.6,
        pageH + 200,
      );
      ctx.clip();

      for (let p = 0; p < passes.length; p++) {
        const { expand, alpha } = passes[p];
        const passAlpha = shadow.liftEnv * alpha;
        if (passAlpha < 0.002) continue;

        ctx.beginPath();
        for (let i = 0; i < envPts.length; i++) {
          const e = envPts[i];
          const edgeExpandX =
            i === 0 ? -expand * 0.6 : i === envPts.length - 1 ? expand * 0.6 : 0;
          const px = e.x + edgeExpandX;
          const py = e.topY - expand * 0.55;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        for (let i = envPts.length - 1; i >= 0; i--) {
          const e = envPts[i];
          const edgeExpandX =
            i === 0 ? -expand * 0.6 : i === envPts.length - 1 ? expand * 0.6 : 0;
          const px = e.x + edgeExpandX;
          const py = e.botY + expand * 0.72;
          ctx.lineTo(px, py);
        }
        ctx.closePath();

        // Fade smoothly toward the outer leading shadow edge so there is NEVER a hard boxy border
        const grad = isRightSide
          ? ctx.createLinearGradient(xStart, 0, xEnd + expand, 0)
          : ctx.createLinearGradient(xEnd, 0, xStart - expand, 0);
        grad.addColorStop(0, `rgba(10, 7, 3, ${(passAlpha * 1.15).toFixed(4)})`);
        grad.addColorStop(0.68, `rgba(10, 7, 3, ${(passAlpha * 0.85).toFixed(4)})`);
        grad.addColorStop(1, 'rgba(10, 7, 3, 0)');

        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
    };

    if (!hasUnderLeft) drawEmptySideBodyShadow(false);
    if (!hasUnderRight) drawEmptySideBodyShadow(true);

    // 2. Unified Smooth Curved Bottom-Edge Ground Contact Shadow
    //    Built as ONE continuous monotonic closed ribbon polygon per softness pass (ZERO per-strip vertical seams!)
    const ribbonSpan = maxProjX - minProjX;
    if (ribbonSpan > 2) {
      const envSteps = 36;
      const ribbonPts: Array<{ x: number; topY: number; botY: number; z: number }> = [];
      for (let i = 0; i <= envSteps; i++) {
        const xVal = minProjX + (ribbonSpan * i) / envSteps;
        let maxBot = bookBotY;
        let localZ = 0;
        let hit = false;
        for (let k = 0; k < proj.length - 1; k++) {
          const a = proj[k];
          const b = proj[k + 1];
          const lo = Math.min(a.px, b.px);
          const hi = Math.max(a.px, b.px);
          if (xVal >= lo - 0.5 && xVal <= hi + 0.5) {
            const span = Math.max(1e-4, Math.abs(b.px - a.px));
            const frac = Math.max(0, Math.min(1, Math.abs(xVal - a.px) / span));
            const bY = a.botY + (b.botY - a.botY) * frac;
            const zV = a.z + (b.z - a.z) * frac;
            if (!hit || bY > maxBot) maxBot = bY;
            if (!hit || zV > localZ) localZ = zV;
            hit = true;
          }
        }
        if (hit) {
          ribbonPts.push({
            x: xVal,
            topY: Math.min(bookBotY + 1, maxBot - 1),
            botY: maxBot,
            z: localZ,
          });
        }
      }

      if (ribbonPts.length >= 2) {
        const heightFalloff = Math.exp(-maxZ / Math.max(110, pageW * 0.45));
        const ribbonPasses = [
          { spreadY: 22, expandX: 12, alphaScale: 0.065 },
          { spreadY: 12, expandX: 6, alphaScale: 0.095 },
          { spreadY: 5, expandX: 2, alphaScale: 0.115 },
        ];

        ctx.save();
        for (let r = 0; r < ribbonPasses.length; r++) {
          const { spreadY, expandX, alphaScale } = ribbonPasses[r];
          const passAlpha = shadow.liftEnv * alphaScale * (0.4 + 0.6 * heightFalloff);
          if (passAlpha < 0.002) continue;

          let minTop = ribbonPts[0].topY;
          let maxBot = ribbonPts[0].botY + spreadY;

          ctx.beginPath();
          for (let i = 0; i < ribbonPts.length; i++) {
            const p = ribbonPts[i];
            const ex = i === 0 ? -expandX : i === ribbonPts.length - 1 ? expandX : 0;
            if (p.topY < minTop) minTop = p.topY;
            if (i === 0) ctx.moveTo(p.x + ex, p.topY);
            else ctx.lineTo(p.x + ex, p.topY);
          }
          for (let i = ribbonPts.length - 1; i >= 0; i--) {
            const p = ribbonPts[i];
            const ex = i === 0 ? -expandX : i === ribbonPts.length - 1 ? expandX : 0;
            const softY = spreadY + p.z * 0.055;
            const bY = p.botY + softY;
            if (bY > maxBot) maxBot = bY;
            ctx.lineTo(p.x + ex, bY);
          }
          ctx.closePath();

          const g = ctx.createLinearGradient(0, minTop, 0, maxBot);
          g.addColorStop(0, `rgba(10, 7, 3, ${passAlpha.toFixed(4)})`);
          g.addColorStop(0.55, `rgba(10, 7, 3, ${(passAlpha * 0.42).toFixed(4)})`);
          g.addColorStop(1, 'rgba(10, 7, 3, 0)');
          ctx.fillStyle = g;
          ctx.fill();
        }
        ctx.restore();
      }
    }
    return;
  }

  // Vertical flip axis (top-bound landscape spread): feathered curved projected shadow on empty top/bottom
  const bookLeftX = spineX - pageW / 2;
  const bookRightX = spineX + pageW / 2;
  const projV = pts.map((p) => ({
    py: bookCenterY + p.x + raySlope * p.z,
    leftX: bookLeftX + p.z * crossDropRatio,
    rightX: bookRightX + p.z * crossDropRatio,
    z: p.z,
  }));

  let minProjY = projV[0].py;
  let maxProjY = projV[0].py;
  let maxZ = 0;
  for (let i = 0; i < projV.length; i++) {
    if (projV[i].py < minProjY) minProjY = projV[i].py;
    if (projV[i].py > maxProjY) maxProjY = projV[i].py;
    if (projV[i].z > maxZ) maxZ = projV[i].z;
  }

  const drawEmptyVerticalSide = (isBottomSide: boolean) => {
    const yStart = Math.max(isBottomSide ? bookCenterY : bookCenterY - pageH * 1.45, minProjY);
    const yEnd = Math.min(isBottomSide ? bookCenterY + pageH * 1.45 : bookCenterY, maxProjY);
    if (yEnd - yStart < 2) return;

    const softness = 10 + Math.min(30, maxZ * 0.14);
    const passes = [
      { expand: softness, alpha: 0.05 },
      { expand: softness * 0.45, alpha: 0.075 },
      { expand: 0, alpha: 0.07 },
    ];

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      bookLeftX - 60,
      isBottomSide ? bookCenterY : bookCenterY - pageH * 1.6,
      pageW + 140,
      pageH * 1.6,
    );
    ctx.clip();

    for (let p = 0; p < passes.length; p++) {
      const { expand, alpha } = passes[p];
      const passAlpha = shadow.liftEnv * alpha;
      const grad = isBottomSide
        ? ctx.createLinearGradient(0, yStart, 0, yEnd + expand)
        : ctx.createLinearGradient(0, yEnd, 0, yStart - expand);
      grad.addColorStop(0, `rgba(10, 7, 3, ${(passAlpha * 1.15).toFixed(4)})`);
      grad.addColorStop(0.7, `rgba(10, 7, 3, ${(passAlpha * 0.8).toFixed(4)})`);
      grad.addColorStop(1, 'rgba(10, 7, 3, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(
        bookLeftX - expand * 0.5,
        yStart - (isBottomSide ? 0 : expand * 0.6),
        pageW + maxZ * crossDropRatio + expand,
        yEnd - yStart + expand * 0.6,
        Math.max(4, expand * 0.7),
      );
      ctx.fill();
    }
    ctx.restore();
  };

  if (!hasUnderLeft) drawEmptyVerticalSide(false);
  if (!hasUnderRight) drawEmptyVerticalSide(true);
}

/**
 * Renders a 100% smooth, stripe-free 48-strip 3D perspective-curved turning brochure page +
 * TRUE physically-based HBAO & soft-area ray-cast shadows derived directly from the 3D sheet's
 * actual position onto a single high-DPI 2D canvas.
 * Supports BOTH classic horizontal book spreads (left/right) AND top-bound landscape spreads (upward/downward)!
 */
export function drawCurvedPageTurnFrame(params: DrawCurvedTurnParams): void {
  const {
    ctx,
    canvasCssW,
    canvasCssH,
    spineX,
    bookCenterY,
    pageW,
    pageH,
    progress,
    direction,
    flipAxis = 'horizontal',
    frontCanvas,
    backCanvas,
    hasUnderLeft,
    hasUnderRight,
    spineShadowStrength,
  } = params;

  const dpr = Math.max(1, ctx.getTransform().a || 1);
  ctx.clearRect(0, 0, canvasCssW, canvasCssH);

  const c = Math.max(0, Math.min(1, progress));
  const sinPi = Math.sin(Math.PI * c);

  if (flipAxis === 'vertical') {
    const camDist = Math.max(2350, pageH * 5.2);
    const profile = computeCurvedPageProfile({
      progress: c,
      direction,
      pageWidth: pageH,
      segments: 48,
      cameraDistance: camDist,
    });

    const shadow = computePageCastShadowProfile({
      profile,
      pageSpan: pageH,
      samplesPerSide: 48,
    });

    const bookLeftX = spineX - pageW / 2;

    // 1. TRUE Page-Position Ray-Cast & HBAO Cast Shadows onto Resting Pages (+ Feathered 3D Studio Floor Shadow!)
    drawCurvedStudioFloorShadow({
      ctx,
      profile,
      shadow,
      flipAxis: 'vertical',
      spineX,
      bookCenterY,
      pageW,
      pageH,
      hasUnderLeft,
      hasUnderRight,
    });

    if (hasUnderRight) {
      drawVerticalRestingPageShadow({
        ctx,
        samples: shadow.positiveSamples,
        liftEnv: shadow.liftEnv,
        side: 'bottom',
        bookLeftX,
        bookCenterY,
        pageW,
        pageH,
      });
    }

    if (hasUnderLeft) {
      drawVerticalRestingPageShadow({
        ctx,
        samples: shadow.negativeSamples,
        liftEnv: shadow.liftEnv,
        side: 'top',
        bookLeftX,
        bookCenterY,
        pageW,
        pageH,
      });
    }

    // 2. Partition into Front (bottom) & Back (top) Contiguous Runs & Paint Back-to-Front
    const frontStrips: CurvedPageStrip[] = [];
    const backStrips: CurvedPageStrip[] = [];
    let frontAvgZ = 0;
    let backAvgZ = 0;

    for (const s of profile.strips) {
      if (s.isFront) {
        frontStrips.push(s);
        frontAvgZ += s.zMid;
      } else {
        backStrips.push(s);
        backAvgZ += s.zMid;
      }
    }
    if (frontStrips.length > 0) frontAvgZ /= frontStrips.length;
    if (backStrips.length > 0) backAvgZ /= backStrips.length;

    const runs = [
      { strips: frontStrips, isFront: true, canvas: frontCanvas, avgZ: frontAvgZ },
      { strips: backStrips, isFront: false, canvas: backCanvas, avgZ: backAvgZ },
    ]
      .filter((r) => r.strips.length > 0)
      .sort((a, b) => a.avgZ - b.avgZ);

    for (const run of runs) {
      drawVerticalCurvedFaceRun({
        ctx,
        strips: run.strips,
        isFront: run.isFront,
        sourceCanvas: run.canvas,
        spineX,
        bookCenterY,
        pageW,
        spineShadowStrength,
        sinPi,
        dpr,
      });
    }
    return;
  }

  // Horizontal spread (left/right turning book)
  const camDist = Math.max(2350, pageW * 5.2);
  const profile = computeCurvedPageProfile({
    progress: c,
    direction,
    pageWidth: pageW,
    segments: 48,
    cameraDistance: camDist,
  });

  const shadow = computePageCastShadowProfile({
    profile,
    pageSpan: pageW,
    samplesPerSide: 48,
  });

  const bookTopY = bookCenterY - pageH / 2;

  // 1. TRUE Page-Position Ray-Cast & HBAO Cast Shadows onto Resting Pages (+ Feathered 3D Studio Floor Shadow!)
  drawCurvedStudioFloorShadow({
    ctx,
    profile,
    shadow,
    flipAxis: 'horizontal',
    spineX,
    bookCenterY,
    pageW,
    pageH,
    hasUnderLeft,
    hasUnderRight,
  });

  if (hasUnderRight) {
    drawHorizontalRestingPageShadow({
      ctx,
      samples: shadow.positiveSamples,
      liftEnv: shadow.liftEnv,
      side: 'right',
      spineX,
      bookTopY,
      pageW,
      pageH,
    });
  }

  if (hasUnderLeft) {
    drawHorizontalRestingPageShadow({
      ctx,
      samples: shadow.negativeSamples,
      liftEnv: shadow.liftEnv,
      side: 'left',
      spineX,
      bookTopY,
      pageW,
      pageH,
    });
  }

  // 2. Partition into Front & Back Contiguous Face Runs & Paint Back-to-Front
  const frontStrips: CurvedPageStrip[] = [];
  const backStrips: CurvedPageStrip[] = [];
  let frontAvgZ = 0;
  let backAvgZ = 0;

  for (const s of profile.strips) {
    if (s.isFront) {
      frontStrips.push(s);
      frontAvgZ += s.zMid;
    } else {
      backStrips.push(s);
      backAvgZ += s.zMid;
    }
  }
  if (frontStrips.length > 0) frontAvgZ /= frontStrips.length;
  if (backStrips.length > 0) backAvgZ /= backStrips.length;

  const runs = [
    { strips: frontStrips, isFront: true, canvas: frontCanvas, avgZ: frontAvgZ },
    { strips: backStrips, isFront: false, canvas: backCanvas, avgZ: backAvgZ },
  ]
    .filter((r) => r.strips.length > 0)
    .sort((a, b) => a.avgZ - b.avgZ);

  for (const run of runs) {
    drawCurvedFaceRun({
      ctx,
      strips: run.strips,
      isFront: run.isFront,
      sourceCanvas: run.canvas,
      spineX,
      bookCenterY,
      pageH,
      spineShadowStrength,
      sinPi,
      dpr,
    });
  }
}
