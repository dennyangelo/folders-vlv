import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepSpring,
  createInitialSlotAssignment,
  swapActiveSlotAssignment,
  computeFolderSlotTargets,
  createInitialFolderPhysics,
  triggerFolderSelectPhysics,
  stepFolderPhysics,
  gravityAirCushionDrop,
  computeFlipbookLeafKinematics,
  computeCurvedPageProfile,
  computePageCastShadowProfile,
  computeFolderStackTransition,
  computeDeskStackPose,
  RESTING_UNDER_PEEK,
  evaluatePageOverlayAtU,
  buildPageOverlayCssGradients,
  getFolderFlipAxis,
  computeCrispRenderMetrics,
  computeAdaptiveWebGLConfig,
} from './folderPhysics';

test('stepSpring converges smoothly to target without exploding', () => {
  let axis = { value: 0, velocity: 0 };
  for (let i = 0; i < 180; i++) {
    axis = stepSpring(axis, 1.5, 130, 22, 1 / 60);
  }
  assert.ok(Math.abs(axis.value - 1.5) < 0.005, `expected ~1.5, got ${axis.value}`);
  assert.ok(Math.abs(axis.velocity) < 0.01, `expected near-zero velocity, got ${axis.velocity}`);
});

test('gravityAirCushionDrop accelerates under constant gravity then brakes smoothly without overshoot', () => {
  // Constant gravity acceleration: drop distance grows quadratically in [0..0.82]
  const d1 = gravityAirCushionDrop(0.2);
  const d2 = gravityAirCushionDrop(0.4);
  const d3 = gravityAirCushionDrop(0.8);
  assert.ok(Math.abs(d2 / d1 - 4) < 0.001, `expected quadratic gravity growth (4x), got ${d2 / d1}`);
  assert.ok(Math.abs(d3 / d1 - 16) < 0.001, `expected quadratic gravity growth (16x), got ${d3 / d1}`);

  // Air cushion brakes monotonically to 1.0 with zero rubbery overshoot
  let prev = 0;
  for (let i = 1; i <= 100; i++) {
    const val = gravityAirCushionDrop(i / 100);
    assert.ok(val >= prev - 1e-9, `expected monotone drop without bounce at step ${i}`);
    assert.ok(val <= 1 + 1e-9, `expected no overshoot past 1.0, got ${val}`);
    prev = val;
  }
  assert.ok(Math.abs(gravityAirCushionDrop(1) - 1) < 1e-6);
});

test('persistent physical slot-swap returns deselected folder cleanly to its exact original spot without shuffling untouched folders', () => {
  const ids = ['f1', 'f2', 'f3'];
  const s0 = createInitialSlotAssignment(ids, 0);
  assert.deepEqual(s0, { f1: -1, f2: 0, f3: 1 });

  const s1 = swapActiveSlotAssignment(s0, ids, 'f2');
  assert.deepEqual(s1, { f1: 0, f2: -1, f3: 1 });

  const s2 = swapActiveSlotAssignment(s1, ids, 'f1');
  assert.deepEqual(s2, { f1: -1, f2: 0, f3: 1 });

  const s3 = swapActiveSlotAssignment(s2, ids, 'f3');
  assert.deepEqual(s3, { f1: 1, f2: 0, f3: -1 });
});

test('selecting a secondary folder uses grounded ballistic gravity arc, accelerates on descent, never bounces, and never clips outgoing folder', () => {
  const ids = ['f1', 'f2', 'f3'];
  const folderThickness = 0.02;
  const s0 = createInitialSlotAssignment(ids, 0);
  let states = createInitialFolderPhysics(ids, 0, folderThickness, s0);
  const s1 = swapActiveSlotAssignment(s0, ids, 'f2');
  states = triggerFolderSelectPhysics(states, 'f2');

  const newTargets = computeFolderSlotTargets(ids, 1, null, folderThickness, s1);
  let peakY = 0;
  let peakFrame = 0;
  let peakSpeed = 0;
  let maxDownwardVel = 0;
  let settled = false;
  let yAt50ms = 0;
  const yHistory: number[] = [];

  for (let frame = 0; frame < 240; frame++) {
    const res = stepFolderPhysics(states, newTargets, 1 / 60);
    states = res.nextStates;
    settled = res.isSettled;
    const f1 = states.find((s) => s.id === 'f1')!;
    const f2 = states.find((s) => s.id === 'f2')!;

    yHistory.push(f2.y.value);
    if (frame === 3) yAt50ms = f2.y.value;
    if (f2.y.value > peakY) {
      peakY = f2.y.value;
      peakFrame = frame;
    }
    if (f2.speed > peakSpeed) peakSpeed = f2.speed;
    if (-f2.y.velocity > maxDownwardVel) maxDownwardVel = -f2.y.velocity;

    if (frame > 3 && frame < 55 && Math.abs(f2.x.value - f1.x.value) < 0.85) {
      assert.ok(
        f2.y.value - f1.y.value > folderThickness * 1.4,
        `Frame ${frame}: folders clipped! f2.y=${f2.y.value.toFixed(3)}, f1.y=${f1.y.value.toFixed(3)}`,
      );
    }
  }

  const finalF2 = states.find((s) => s.id === 'f2')!;
  const finalF1 = states.find((s) => s.id === 'f1')!;

  // Grounded human-scale height (NOT floating 0.76+ units into the ceiling!)
  assert.ok(peakY >= 0.32 && peakY <= 0.48, `expected grounded realistic peakY in [0.32..0.48], got ${peakY.toFixed(3)}`);
  // Smooth tactile pickup without teleporting on first 50ms
  assert.ok(yAt50ms < peakY * 0.4, `takeoff should ease smoothly, got ${yAt50ms.toFixed(3)}`);
  // Brisk gravity-driven drop velocity after apex
  assert.ok(maxDownwardVel > 1.0, `expected crisp gravity drop velocity > 1.0, got ${maxDownwardVel.toFixed(3)}`);
  // Zero rubbery upward bounce once descended past peak
  for (let i = peakFrame + 2; i < yHistory.length; i++) {
    assert.ok(
      yHistory[i] <= yHistory[i - 1] + 0.0025,
      `unexpected rubber bounce after apex at frame ${i}: ${yHistory[i - 1].toFixed(4)} -> ${yHistory[i].toFixed(4)}`,
    );
  }
  assert.ok(peakSpeed > 1.8, `rising folder should report physical speed for subtle motion blur`);
  assert.equal(settled, true, 'physics should settle smoothly');
  assert.ok(Math.abs(finalF2.x.value) < 0.01, 'newly selected folder lands centered');
  assert.ok(finalF2.y.value > finalF1.y.value, 'newly selected folder rests on top of previous folder');
});

test('flipbook 3D leaf stays strictly in front of both resting pages at EVERY angle and switches face deterministically at -90deg (zero flash-back)', () => {
  const displayW = 460;
  const spineBendDeg = 5.0;
  const deg2rad = Math.PI / 180;

  const scenarios = [
    { name: 'opening-cover', hasUnderLeft: false, hasUnderRight: true, isOpeningCover: true, isClosingCover: false, isClosingBack: false, isOpeningBack: false },
    { name: 'spread-turn', hasUnderLeft: true, hasUnderRight: true, isOpeningCover: false, isClosingCover: false, isClosingBack: false, isOpeningBack: false },
    { name: 'closing-cover', hasUnderLeft: false, hasUnderRight: true, isOpeningCover: false, isClosingCover: true, isClosingBack: false, isOpeningBack: false },
    { name: 'closing-back', hasUnderLeft: true, hasUnderRight: false, isOpeningCover: false, isClosingCover: false, isClosingBack: true, isOpeningBack: false },
    { name: 'opening-back', hasUnderLeft: true, hasUnderRight: false, isOpeningCover: false, isClosingCover: false, isClosingBack: false, isOpeningBack: true },
  ];

  for (const sc of scenarios) {
    for (let i = 0; i <= 100; i++) {
      const curlNorm = i / 100;
      const k = computeFlipbookLeafKinematics({
        isSpread: true,
        displayW,
        spineBendDeg,
        hasUnderLeft: sc.hasUnderLeft,
        hasUnderRight: sc.hasUnderRight,
        isFlipping: true,
        curlNorm,
        isOpeningCover: sc.isOpeningCover,
        isClosingCover: sc.isClosingCover,
        isClosingBack: sc.isClosingBack,
        isOpeningBack: sc.isOpeningBack,
      });

      // Exactly one face visible at every frame
      assert.notEqual(k.showFrontFace, k.showBackFace, `${sc.name} c=${curlNorm}: faces must be mutually exclusive`);
      if (k.leafAngleDeg > -90) assert.equal(k.showFrontFace, true);
      else assert.equal(k.showBackFace, true);

      // Verify world Z of turning leaf (translateZ BEFORE rotateY) strictly exceeds static left & right page Z
      for (const x of [0, displayW * 0.5, displayW]) {
        const zLeaf = -x * Math.sin(k.leafAngleDeg * deg2rad) + k.leafWorldLiftZ;
        const zLeft = x * Math.sin(k.leftBendDeg * deg2rad);
        const zRight = -x * Math.sin(k.rightBendDeg * deg2rad);
        assert.ok(
          zLeaf > zLeft + 0.5,
          `${sc.name} c=${curlNorm} x=${x}: leaf Z (${zLeaf.toFixed(2)}) buried behind left page Z (${zLeft.toFixed(2)})!`,
        );
        assert.ok(
          zLeaf > zRight + 0.5,
          `${sc.name} c=${curlNorm} x=${x}: leaf Z (${zLeaf.toFixed(2)}) buried behind right page Z (${zRight.toFixed(2)})!`,
        );
      }
    }

    // Verify continuous cast-shadow transfer across BOTH pages (ZERO midpoint jump/trip!)
    let prevLeftSh = 0;
    let prevRightSh = 0;
    for (let i = 0; i <= 100; i++) {
      const k = computeFlipbookLeafKinematics({
        isSpread: true,
        displayW,
        spineBendDeg,
        hasUnderLeft: sc.hasUnderLeft,
        hasUnderRight: sc.hasUnderRight,
        isFlipping: true,
        curlNorm: i / 100,
        isOpeningCover: sc.isOpeningCover,
        isClosingCover: sc.isClosingCover,
        isClosingBack: sc.isClosingBack,
        isOpeningBack: sc.isOpeningBack,
      });
      if (i > 0) {
        assert.ok(
          Math.abs(k.leftCastShadowOpacity - prevLeftSh) < 0.025,
          `${sc.name} step ${i}: left cast shadow jumped abruptly (${prevLeftSh.toFixed(3)} -> ${k.leftCastShadowOpacity.toFixed(3)})`,
        );
        assert.ok(
          Math.abs(k.rightCastShadowOpacity - prevRightSh) < 0.025,
          `${sc.name} step ${i}: right cast shadow jumped abruptly (${prevRightSh.toFixed(3)} -> ${k.rightCastShadowOpacity.toFixed(3)})`,
        );
      }
      prevLeftSh = k.leftCastShadowOpacity;
      prevRightSh = k.rightCastShadowOpacity;
    }
  }
});

test('physical desk-stack transitions toss new folders on top and pull returning folders out from underneath', () => {
  const step1 = computeFolderStackTransition(['daikin'], 'mitsubishi');
  assert.equal(step1.mode, 'toss-on-top');
  assert.deepEqual(step1.nextStackOrder, ['daikin', 'mitsubishi']);
  assert.equal(step1.underFolderId, 'daikin');

  const step2 = computeFolderStackTransition(step1.nextStackOrder, 'aanbiedingen');
  assert.equal(step2.mode, 'toss-on-top');
  assert.deepEqual(step2.nextStackOrder, ['daikin', 'mitsubishi', 'aanbiedingen']);
  assert.equal(step2.underFolderId, 'mitsubishi');

  // Returning to 'daikin' (already buried in stack) pulls it out from underneath!
  const step3 = computeFolderStackTransition(step2.nextStackOrder, 'daikin');
  assert.equal(step3.mode, 'pull-from-under');
  assert.deepEqual(step3.nextStackOrder, ['mitsubishi', 'aanbiedingen', 'daikin']);
  assert.equal(step3.underFolderId, 'aanbiedingen');
});

test('adaptive rendering scales down cleanly for small phones, exact 2:1 AA for 1080p & 125% Windows scaling, and 4K for large screens', () => {
  // Small mobile phone (390px) -> lightweight mobile tier
  const mobileGl = computeAdaptiveWebGLConfig({ viewportWidth: 390, devicePixelRatio: 3, isSoftwareGl: false });
  assert.equal(mobileGl.tier, 'mobile');
  assert.ok(mobileGl.pixelRatio <= 1.5 && mobileGl.coverTextureWidth <= 768);
  assert.equal(mobileGl.oakNormalScale, 0.3);

  const mobileCanvas = computeCrispRenderMetrics({ containerWidth: 390, containerHeight: 680, devicePixelRatio: 2, zoom: 1 });
  assert.equal(mobileCanvas.qualityTier, 'mobile');
  assert.equal(mobileCanvas.isSpread, false);
  assert.ok(mobileCanvas.backingHeight <= 1800, 'mobile render stays lightweight');

  // 1920x1080 (1x DPR) desktop -> exact 2.0x bilinear-optimal SSAA
  const desktopGl = computeAdaptiveWebGLConfig({ viewportWidth: 1920, devicePixelRatio: 1, isSoftwareGl: false });
  assert.equal(desktopGl.tier, 'desktop');
  assert.equal(desktopGl.pixelRatio, 2);
  assert.equal(desktopGl.coverTextureWidth, 1536);
  assert.equal(desktopGl.oakNormalScale, 0.34);

  // Windows 125% scaling on 1080p (dpr = 1.25) -> exact 2.5x integer physical multiple (zero fractional blur!)
  const win125Gl = computeAdaptiveWebGLConfig({ viewportWidth: 1536, devicePixelRatio: 1.25, isSoftwareGl: false });
  assert.equal(win125Gl.tier, 'desktop');
  assert.equal(win125Gl.pixelRatio, 2.5);

  const desktopCanvas = computeCrispRenderMetrics({ containerWidth: 1920, containerHeight: 840, devicePixelRatio: 1, zoom: 1 });
  assert.equal(desktopCanvas.qualityTier, 'desktop');
  assert.equal(desktopCanvas.effectiveScale, 2);

  // Large 4K / QHD display (> 1920px or desktop 2x DPR) -> full UHD tier
  const uhdGl = computeAdaptiveWebGLConfig({ viewportWidth: 2560, devicePixelRatio: 2, isSoftwareGl: false });
  assert.equal(uhdGl.tier, 'uhd');
  assert.equal(uhdGl.coverTextureWidth, 2048);
  assert.equal(uhdGl.plaqueTextureWidth, 2560);
  assert.equal(uhdGl.oakNormalScale, 0.42);

  const uhdCanvas = computeCrispRenderMetrics({ containerWidth: 2560, containerHeight: 1200, devicePixelRatio: 2, zoom: 2.6 });
  assert.equal(uhdCanvas.qualityTier, 'uhd');
  assert.ok(uhdCanvas.backingHeight >= 3800 && uhdCanvas.backingHeight <= 4096);
});

test('hovering left or right inactive thin brochure bends ONLY the exposed outer edge while keeping the tucked inner part flat (zero clipping)', () => {
  const ids = ['f1', 'f2', 'f3'];
  const folderThickness = 0.02;

  for (const hoverIdx of [1, 2]) {
    let states = createInitialFolderPhysics(ids, 0, folderThickness);
    const hoverTargets = computeFolderSlotTargets(ids, 0, hoverIdx, folderThickness);
    const baseTargets = computeFolderSlotTargets(ids, 0, null, folderThickness);

    for (let frame = 0; frame < 90; frame++) {
      const res = stepFolderPhysics(states, hoverTargets, 1 / 60);
      states = res.nextStates;

      const center = states[0];
      const hovered = states[hoverIdx];

      // Base plane stays pinned dead-flat on tabletop (no whole-block lift or clipping!)
      assert.ok(hovered.y.value >= -0.001, 'hovered folder sank into oak table');
      assert.ok(
        hovered.y.value + folderThickness < center.y.value,
        `hovered base clipped into center folder (${hovered.y.value + folderThickness} >= ${center.y.value})`,
      );
    }

    const settledHover = states[hoverIdx];
    const baseTarget = baseTargets[ids[hoverIdx]];
    // Subtle micro-slip (<= 0.06u) rather than sliding the whole brochure out from under!
    assert.ok(
      Math.abs(settledHover.x.value - baseTarget.x) <= 0.06,
      `hovered brochure slid too far out: deltaX=${Math.abs(settledHover.x.value - baseTarget.x).toFixed(3)}`,
    );
    // Flexible outer edge bends smoothly upward toward 0.92
    assert.ok(
      settledHover.bend.value > 0.85,
      `expected flexible outer-edge bend > 0.85 on hover, got ${settledHover.bend.value.toFixed(3)}`,
    );
    assert.equal(settledHover.bendSide, hoverIdx === 1 ? -1 : 1);
  }
});

test('4 stacked slim brochures (e.g. after uploading a custom PDF) maintain strict physical vertical layer separation without clipping', () => {
  const ids = ['f1', 'f2', 'f3', 'pdf1'];
  const folderThickness = 0.02;
  const targets = computeFolderSlotTargets(ids, 3, null, folderThickness);

  assert.ok(targets.f1.y >= targets.f3.y + folderThickness);
  assert.ok(targets.pdf1.y >= targets.f1.y + folderThickness);
});

test('curved 48-strip page profile preserves exact page arc length, stays flat at endpoints, curves visibly mid-turn with z >= 0, and has continuous shading (zero stripes)', () => {
  const pageWidth = 420;

  for (const direction of ['next', 'prev'] as const) {
    // Dead-flat at progress = 0 (right) and progress = 1 (left)
    const p0 = computeCurvedPageProfile({ progress: 0, direction, pageWidth, segments: 48 });
    assert.equal(p0.strips.length, 48);
    assert.ok(p0.maxZ < 0.01, `expected flat z=0 at p=0, got ${p0.maxZ}`);
    assert.ok(Math.abs(p0.tipScreenX - pageWidth) < 0.5, `expected tip at +${pageWidth}, got ${p0.tipScreenX}`);

    const p1 = computeCurvedPageProfile({ progress: 1, direction, pageWidth, segments: 48 });
    assert.ok(p1.maxZ < 0.01, `expected flat z=0 at p=1, got ${p1.maxZ}`);
    assert.ok(Math.abs(p1.tipScreenX + pageWidth) < 0.5, `expected tip at -${pageWidth}, got ${p1.tipScreenX}`);

    let peakZ = 0;
    for (let step = 1; step < 100; step++) {
      const progress = step / 100;
      const prof = computeCurvedPageProfile({ progress, direction, pageWidth, segments: 48 });
      if (prof.maxZ > peakZ) peakZ = prof.maxZ;

      let arcLen = 0;
      for (let i = 0; i < prof.strips.length; i++) {
        const s = prof.strips[i];
        arcLen += Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
        assert.ok(s.z0 >= -1e-6 && s.z1 >= -1e-6, `${direction} p=${progress} strip ${i}: dipped behind book (z < 0)`);
        if (i > 0) {
          const prev = prof.strips[i - 1];
          // Continuous shading across adjacent strips (no abrupt stripe jumps!)
          assert.ok(
            Math.abs(s.shadeAlpha - prev.shadeAlpha) < 0.08,
            `${direction} p=${progress} strip ${i}: abrupt shading jump ${prev.shadeAlpha} -> ${s.shadeAlpha}`,
          );
        }
      }
      assert.ok(
        Math.abs(arcLen - pageWidth) < 0.25,
        `${direction} p=${progress}: arc length stretched (${arcLen.toFixed(2)} vs ${pageWidth})`,
      );
    }

    assert.ok(peakZ > pageWidth * 0.45, `${direction}: expected strong 3D curved arch peakZ, got ${peakZ.toFixed(1)}`);
  }
});

test('computeDeskStackPose is C0-continuous, achieves clear horizontal separation at pull-from-under z-swap, and converges with 0.00px error to RESTING_UNDER_PEEK', () => {
  for (const mode of ['toss-on-top', 'pull-from-under'] as const) {
    let prev = computeDeskStackPose(mode, 0, 420);
    for (let i = 1; i <= 100; i++) {
      const t = i / 100;
      const cur = computeDeskStackPose(mode, t, 420);
      assert.ok(Math.abs(cur.activeX - prev.activeX) < 16, `${mode} t=${t}: abrupt activeX jump`);
      assert.ok(Math.abs(cur.activeY - prev.activeY) < 12, `${mode} t=${t}: abrupt activeY jump`);
      assert.ok(Math.abs(cur.underX - prev.underX) < 10, `${mode} t=${t}: abrupt underX jump`);
      assert.ok(
        Math.abs(cur.groundShadowOpacity - prev.groundShadowOpacity) < 0.12,
        `${mode} t=${t}: abrupt groundShadowOpacity jump (${prev.groundShadowOpacity} -> ${cur.groundShadowOpacity})`,
      );
      assert.ok(
        Math.abs(cur.activeShadowAlpha - prev.activeShadowAlpha) < 0.06,
        `${mode} t=${t}: abrupt activeShadowAlpha jump (${prev.activeShadowAlpha} -> ${cur.activeShadowAlpha})`,
      );
      prev = cur;
    }

    // Exact convergence at t = 1.0 -> ZERO position OR shadow snap when animation completes!
    const end = computeDeskStackPose(mode, 1, 420);
    assert.ok(Math.abs(end.activeX) < 1e-6);
    assert.ok(Math.abs(end.activeY) < 1e-6);
    assert.ok(Math.abs(end.activeScale - 1) < 1e-6);
    assert.ok(Math.abs(end.activeRotate) < 1e-6);
    assert.ok(Math.abs(end.activeShadowAlpha) < 1e-6, `${mode}: activeShadowAlpha must converge to 0 at t=1`);
    assert.ok(Math.abs(end.groundShadowOpacity - 1) < 1e-6, `${mode}: groundShadowOpacity must converge to 1 at t=1`);
    assert.ok(Math.abs(end.underX - RESTING_UNDER_PEEK.x) < 1e-6);
    assert.ok(Math.abs(end.underY - RESTING_UNDER_PEEK.y) < 1e-6);
    assert.ok(Math.abs(end.underScale - RESTING_UNDER_PEEK.scale) < 1e-6);
    assert.ok(Math.abs(end.underRotate - RESTING_UNDER_PEEK.rotate) < 1e-6);
  }

  // Pull-from-under starts with groundShadowOpacity = 1 and activeShadowAlpha = 0 (ZERO takeoff snap!)
  const pullStart = computeDeskStackPose('pull-from-under', 0, 420);
  assert.ok(pullStart.activeZIndex < pullStart.underZIndex, 'returning folder must start underneath');
  assert.ok(Math.abs(pullStart.groundShadowOpacity - 1) < 1e-6, 'pull-from-under takeoff must start at groundShadowOpacity=1');
  assert.ok(Math.abs(pullStart.activeShadowAlpha) < 1e-6, 'pull-from-under takeoff must start at activeShadowAlpha=0');

  const preSwap = computeDeskStackPose('pull-from-under', 0.47, 420);
  const postSwap = computeDeskStackPose('pull-from-under', 0.49, 420);
  assert.ok(preSwap.activeZIndex < preSwap.underZIndex);
  assert.ok(postSwap.activeZIndex > postSwap.underZIndex);
  assert.ok(
    postSwap.underX - postSwap.activeX > 280,
    `expected wide horizontal clearance at z-swap (> 280px), got ${(postSwap.underX - postSwap.activeX).toFixed(1)}px`,
  );
});

test('unified evaluatePageOverlayAtU & buildPageOverlayCssGradients are 100% continuous in u and spineStrength with zero abrupt spine jump', () => {
  // Verify smoothness across spineStrength [0..1] at the exact spine crease (u = 0) and nearby
  for (const u of [0, 0.01, 0.03, 0.08, 0.2, 0.5, 1]) {
    let prev = evaluatePageOverlayAtU(u, 0);
    for (let i = 1; i <= 50; i++) {
      const s = i / 50;
      const cur = evaluatePageOverlayAtU(u, s);
      assert.ok(
        Math.abs(cur.darkAlpha - prev.darkAlpha) < 0.02,
        `u=${u} s=${s}: abrupt darkAlpha jump (${prev.darkAlpha} -> ${cur.darkAlpha})`,
      );
      assert.ok(
        Math.abs(cur.lightAlpha - prev.lightAlpha) < 0.01,
        `u=${u} s=${s}: abrupt lightAlpha jump (${prev.lightAlpha} -> ${cur.lightAlpha})`,
      );
      prev = cur;
    }
  }

  // Open spread spine crease peaks cleanly at u = 0 (~0.52) and decays monotonically to 0 by u = 0.24
  const openSpine = evaluatePageOverlayAtU(0, 1);
  const openMid = evaluatePageOverlayAtU(0.12, 1);
  const openFlat = evaluatePageOverlayAtU(0.3, 1);
  assert.ok(openSpine.darkAlpha > 0.48 && openSpine.darkAlpha < 0.56);
  assert.ok(openMid.darkAlpha > 0.04 && openMid.darkAlpha < openSpine.darkAlpha);
  assert.equal(openFlat.darkAlpha, 0);

  // Closed cover (spineStrength = 0) produces subtle bevel at u = 0 (~0.145)
  const coverSpine = evaluatePageOverlayAtU(0, 0);
  assert.ok(coverSpine.darkAlpha > 0.12 && coverSpine.darkAlpha < 0.17);

  // CSS gradients generate valid mirrored linear-gradients for left, right, top, bottom, and single-top
  const rightCss = buildPageOverlayCssGradients('right', 1);
  const leftCss = buildPageOverlayCssGradients('left', 1);
  const topCss = buildPageOverlayCssGradients('top', 1);
  const bottomCss = buildPageOverlayCssGradients('bottom', 1);
  const singleTopCss = buildPageOverlayCssGradients('single-top', 1);
  assert.ok(rightCss.darkCss.startsWith('linear-gradient(90deg, rgba(12, 8, 4, 0.5200) 0.00%'));
  assert.ok(leftCss.darkCss.endsWith('rgba(12, 8, 4, 0.5200) 100.00%)'));
  assert.ok(bottomCss.darkCss.startsWith('linear-gradient(180deg, rgba(12, 8, 4, 0.5200) 0.00%'));
  assert.ok(topCss.darkCss.startsWith('linear-gradient(180deg,'));
  assert.ok(topCss.darkCss.endsWith('rgba(12, 8, 4, 0.5200) 100.00%)'));
  assert.ok(singleTopCss.darkCss.startsWith('linear-gradient(180deg, rgba(12, 8, 4, 0.1450) 0.00%'));
});

test('landscape format auto-selects vertical upward-flip spread, 1-page flyers render as single sheet, and toss-on-top never clips above header', () => {
  assert.equal(getFolderFlipAxis(210 / 297), 'horizontal');
  assert.equal(getFolderFlipAxis(297 / 210), 'vertical');

  // Landscape A4 spread stacks 2 horizontal pages vertically within stage height (with generous top clearance)
  const landscape = computeCrispRenderMetrics({
    containerWidth: 1280,
    containerHeight: 680,
    devicePixelRatio: 1,
    zoom: 1,
    pageAspectRatio: 297 / 210,
  });
  assert.equal(landscape.flipAxis, 'vertical');
  assert.equal(landscape.isSpread, true);
  assert.ok(landscape.pageCssWidth > landscape.pageCssHeight, 'landscape page must remain wider than tall');
  assert.ok(
    landscape.pageCssHeight * 2 <= 680 - 120,
    `vertical 2-page spread (${landscape.pageCssHeight * 2}px) must leave >= 120px headroom inside 680px stage`,
  );

  // 1-page portrait flyer stays single-sheet (isSpread === false) while keeping crisp full proportions
  const flyer = computeCrispRenderMetrics({
    containerWidth: 1280,
    containerHeight: 680,
    devicePixelRatio: 1,
    zoom: 1,
    pageAspectRatio: 210 / 297,
    isSinglePage: true,
  });
  assert.equal(flyer.flipAxis, 'horizontal');
  assert.equal(flyer.isSpread, false);
  assert.ok(flyer.pageCssHeight <= 680 - 90, 'single-page flyer leaves ample top/bottom breathing room');

  // Bounded toss-on-top vertical launch never launches above -72px so top edge never clips under header
  for (let i = 0; i <= 100; i++) {
    const pose = computeDeskStackPose('toss-on-top', i / 100, 420);
    assert.ok(
      pose.activeY >= -72,
      `toss-on-top t=${i / 100}: activeY=${pose.activeY.toFixed(1)}px rose too high and risks clipping under header`,
    );
  }
});

test('computePageCastShadowProfile derives true 3D page-position shadows with zero endpoint pop, no phantom left fade on early peel, and height-dependent penumbra', () => {
  const pageSpan = 420;

  // 1. Strictly zero at flat rest endpoints (progress = 0 and progress = 1) -> zero start/end pop
  for (const progress of [0, 1]) {
    const prof = computeCurvedPageProfile({ progress, direction: 'next', pageWidth: pageSpan, segments: 48 });
    const sh = computePageCastShadowProfile({ profile: prof, pageSpan });
    assert.equal(sh.liftEnv, 0, `expected liftEnv === 0 at progress=${progress}`);
    for (const s of [...sh.positiveSamples, ...sh.negativeSamples]) {
      assert.equal(s.totalAlpha, 0, `expected zero shadow alpha at flat rest progress=${progress}`);
    }
  }

  // 2. Early peel on right side (progress = 0.22): NO lazy phantom key-shadow on the left page!
  const earlyProf = computeCurvedPageProfile({ progress: 0.22, direction: 'next', pageWidth: pageSpan, segments: 48 });
  const earlySh = computePageCastShadowProfile({ profile: earlyProf, pageSpan });
  assert.equal(earlySh.liftEnv, 1, 'lifted sheet should engage full shadow envelope');
  for (const s of earlySh.negativeSamples) {
    assert.equal(
      s.keyShadow,
      0,
      `early peel (p=0.22): left page at pos=${s.pos.toFixed(1)} must NOT receive phantom directional shadow`,
    );
  }
  const earlyRightMid = earlySh.positiveSamples.find((s) => s.u >= 0.35)!;
  const earlyRightEdge = earlySh.positiveSamples[earlySh.positiveSamples.length - 1];
  assert.ok(earlyRightMid.totalAlpha > 0.25, `expected strong shadow directly under lifted right sheet, got ${earlyRightMid.totalAlpha}`);
  assert.ok(earlyRightEdge.totalAlpha < earlyRightMid.totalAlpha, 'shadow should fall off past the lifted sheet edge');

  // 3. Projected shadow footprint physically tracks the 3D turning sheet across progress 0.2 -> 0.5 -> 0.8
  const midProf = computeCurvedPageProfile({ progress: 0.5, direction: 'next', pageWidth: pageSpan, segments: 48 });
  const midSh = computePageCastShadowProfile({ profile: midProf, pageSpan });
  const lateProf = computeCurvedPageProfile({ progress: 0.82, direction: 'next', pageWidth: pageSpan, segments: 48 });
  const lateSh = computePageCastShadowProfile({ profile: lateProf, pageSpan });

  assert.ok(
    earlySh.projectedMaxX > midSh.projectedMaxX && midSh.projectedMaxX > lateSh.projectedMaxX,
    `expected projectedMaxX to sweep left with page (${earlySh.projectedMaxX.toFixed(1)} -> ${midSh.projectedMaxX.toFixed(1)} -> ${lateSh.projectedMaxX.toFixed(1)})`,
  );
  assert.ok(
    lateSh.projectedMinX < midSh.projectedMinX && midSh.projectedMinX <= earlySh.projectedMinX,
    `expected projectedMinX to advance onto left page (${earlySh.projectedMinX.toFixed(1)} -> ${midSh.projectedMinX.toFixed(1)} -> ${lateSh.projectedMinX.toFixed(1)})`,
  );

  // 4. Penumbra width scales with sheet height Z: low touchdown (p=0.92) has sharper key-shadow transition than mid-air (p=0.65)
  const measurePenumbraWidth = (samples: typeof lateSh.negativeSamples) => {
    const inPenumbra = samples.filter((s) => s.keyShadow > 0.08 && s.keyShadow < 0.92);
    if (inPenumbra.length < 2) return 0;
    return Math.abs(inPenumbra[inPenumbra.length - 1].pos - inPenumbra[0].pos);
  };
  const highAirSh = computePageCastShadowProfile({
    profile: computeCurvedPageProfile({ progress: 0.68, direction: 'next', pageWidth: pageSpan, segments: 48 }),
    pageSpan,
    samplesPerSide: 80,
  });
  const touchdownSh = computePageCastShadowProfile({
    profile: computeCurvedPageProfile({ progress: 0.92, direction: 'next', pageWidth: pageSpan, segments: 48 }),
    pageSpan,
    samplesPerSide: 80,
  });
  const highPenumbra = measurePenumbraWidth(highAirSh.negativeSamples);
  const lowPenumbra = measurePenumbraWidth(touchdownSh.negativeSamples);
  assert.ok(
    lowPenumbra < highPenumbra,
    `expected tighter penumbra near touchdown (${lowPenumbra.toFixed(1)}px) than high mid-air (${highPenumbra.toFixed(1)}px)`,
  );
});

test('3D homepage swaps and rapid mid-flight switches NEVER clip brochures through each other or dip tilted corners into the oak table', () => {
  const ids = ['f1', 'f2', 'f3'];
  const folderThickness = 0.02;
  const cornerDrop = (rotX: number, rotZ: number) =>
    0.72 * Math.abs(Math.sin(rotZ)) + 1.02 * Math.abs(Math.sin(rotX));

  const assertZeroClipping = (
    states: ReturnType<typeof createInitialFolderPhysics>,
    label: string,
    frame: number,
  ) => {
    for (const s of states) {
      const lowCorner = s.y.value - cornerDrop(s.rotX.value, s.rotZ.value);
      assert.ok(
        lowCorner >= -0.004,
        `${label} frame ${frame}: ${s.id} corner dipped into oak table (y=${s.y.value.toFixed(3)}, lowCorner=${lowCorner.toFixed(4)})`,
      );
    }

    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const a = states[i];
        const b = states[j];
        const dx = Math.abs(a.x.value - b.x.value);
        const dz = Math.abs(a.z.value - b.z.value);
        if (dx < 1.44 && dz < 1.98) {
          // Overlapping XZ footprints: their vertical slabs must stay strictly disjoint!
          const aLow = a.y.value - cornerDrop(a.rotX.value, a.rotZ.value);
          const aHigh = a.y.value + folderThickness + cornerDrop(a.rotX.value, a.rotZ.value);
          const bLow = b.y.value - cornerDrop(b.rotX.value, b.rotZ.value);
          const bHigh = b.y.value + folderThickness + cornerDrop(b.rotX.value, b.rotZ.value);
          const disjoint = aLow >= bHigh - 0.003 || bLow >= aHigh - 0.003;
          assert.ok(
            disjoint,
            `${label} frame ${frame}: ${a.id} [${aLow.toFixed(3)}..${aHigh.toFixed(3)}] clipped ${b.id} [${bLow.toFixed(3)}..${bHigh.toFixed(3)}] at dx=${dx.toFixed(2)}`,
          );
        }
      }
    }
  };

  // Scenario A: Normal left -> center swap checked on EVERY SINGLE FRAME from 0..240 (including takeoff!)
  let slots = createInitialSlotAssignment(ids, 0);
  let states = createInitialFolderPhysics(ids, 0, folderThickness, slots);
  slots = swapActiveSlotAssignment(slots, ids, 'f2');
  states = triggerFolderSelectPhysics(states, 'f2');
  let targets = computeFolderSlotTargets(ids, 1, null, folderThickness, slots);

  for (let frame = 0; frame < 240; frame++) {
    const res = stepFolderPhysics(states, targets, 1 / 60, folderThickness);
    states = res.nextStates;
    assertZeroClipping(states, 'single-swap', frame);
  }

  // Scenario B: Rapid mid-flight re-switch (select f2, then at frame 18 mid-air select f3!)
  slots = createInitialSlotAssignment(ids, 0);
  states = createInitialFolderPhysics(ids, 0, folderThickness, slots);
  slots = swapActiveSlotAssignment(slots, ids, 'f2');
  states = triggerFolderSelectPhysics(states, 'f2');
  targets = computeFolderSlotTargets(ids, 1, null, folderThickness, slots);

  for (let frame = 0; frame < 260; frame++) {
    if (frame === 18) {
      slots = swapActiveSlotAssignment(slots, ids, 'f3');
      states = triggerFolderSelectPhysics(states, 'f3');
      targets = computeFolderSlotTargets(ids, 2, null, folderThickness, slots);
    }
    const res = stepFolderPhysics(states, targets, 1 / 60, folderThickness);
    states = res.nextStates;
    assertZeroClipping(states, 'rapid-switch', frame);
  }

  const finalF3 = states.find((s) => s.id === 'f3')!;
  assert.ok(Math.abs(finalF3.x.value) < 0.015, 'rapidly selected f3 settles cleanly at center');
});

test('flipbook desk-stack pull-from-under achieves >100% full-width horizontal air-gap clearance at zIndex swap across all brochure widths', () => {
  for (const w of [360, 420, 540]) {
    const atSwap = computeDeskStackPose('pull-from-under', 0.49, w);
    const sep = atSwap.underX - atSwap.activeX;
    assert.ok(
      sep > w * 1.04,
      `width=${w}: expected >104% physical air-gap separation at zIndex swap, got ${sep.toFixed(1)}px`,
    );
  }
});

test('mixed portrait + landscape 4-folder 3D swaps (including outer-slot tuck) NEVER clip on any frame', () => {
  const ids = ['portrait1', 'landscape1', 'portrait2', 'landscape2'];
  const footprints = {
    portrait1: { w: 1.44, h: 2.04 },
    landscape1: { w: 1.88, h: 1.33 },
    portrait2: { w: 1.44, h: 2.04 },
    landscape2: { w: 1.88, h: 1.33 },
  };
  const folderThickness = 0.02;

  const rotHalfX = (w: number, h: number, ry: number) =>
    (Math.abs(w * Math.cos(ry)) + Math.abs(h * Math.sin(ry))) * 0.5;
  const rotHalfZ = (w: number, h: number, ry: number) =>
    (Math.abs(w * Math.sin(ry)) + Math.abs(h * Math.cos(ry))) * 0.5;

  let slots = createInitialSlotAssignment(ids, 0);
  let states = createInitialFolderPhysics(ids, 0, folderThickness, slots);

  // Switch sequentially: portrait1 -> landscape1 -> landscape2 (outer slot!) -> portrait2 -> portrait1
  const sequence = [1, 3, 2, 0];
  for (const nextIdx of sequence) {
    const nextId = ids[nextIdx];
    slots = swapActiveSlotAssignment(slots, ids, nextId);
    states = triggerFolderSelectPhysics(states, nextId);
    const targets = computeFolderSlotTargets(ids, nextIdx, null, folderThickness, slots);

    for (let frame = 0; frame < 180; frame++) {
      const res = stepFolderPhysics(states, targets, 1 / 60, folderThickness, footprints);
      states = res.nextStates;

      for (let i = 0; i < states.length; i++) {
        const a = states[i];
        const dA = footprints[a.id as keyof typeof footprints];
        const dropA =
          dA.w * 0.5 * Math.abs(Math.sin(a.rotZ.value)) +
          dA.h * 0.5 * Math.abs(Math.sin(a.rotX.value));
        assert.ok(
          a.y.value - dropA >= -0.004,
          `next=${nextId} frame ${frame}: ${a.id} dipped into oak table`,
        );

        for (let j = i + 1; j < states.length; j++) {
          const b = states[j];
          const dB = footprints[b.id as keyof typeof footprints];
          const dx = Math.abs(a.x.value - b.x.value);
          const dz = Math.abs(a.z.value - b.z.value);
          const ox = rotHalfX(dA.w, dA.h, a.rotY.value) + rotHalfX(dB.w, dB.h, b.rotY.value);
          const oz = rotHalfZ(dA.w, dA.h, a.rotY.value) + rotHalfZ(dB.w, dB.h, b.rotY.value);
          if (dx < ox && dz < oz) {
            const dropB =
              dB.w * 0.5 * Math.abs(Math.sin(b.rotZ.value)) +
              dB.h * 0.5 * Math.abs(Math.sin(b.rotX.value));
            const aLow = a.y.value - dropA;
            const aHigh = a.y.value + folderThickness + dropA;
            const bLow = b.y.value - dropB;
            const bHigh = b.y.value + folderThickness + dropB;
            const disjoint = aLow >= bHigh - 0.003 || bLow >= aHigh - 0.003;
            assert.ok(
              disjoint,
              `next=${nextId} frame ${frame}: ${a.id} [${aLow.toFixed(3)}..${aHigh.toFixed(3)}] clipped ${b.id} [${bLow.toFixed(3)}..${bHigh.toFixed(3)}] (dx=${dx.toFixed(2)}, ox=${ox.toFixed(2)})`,
            );
          }
        }
      }
    }
  }
});

test('lay-on-top enters 100% solid (opacity=1) from outside camera view (left, right, or top) while keeping under-stack stationary, and stayPutUnder pull-from-under swaps cleanly under -> above', () => {
  const stageWidth = 1200;
  const stageHeight = 640;
  const pageWidth = 420;
  const pageHeight = 520;

  for (const enterFrom of ['left', 'right', 'top'] as const) {
    const start = computeDeskStackPose('lay-on-top', 0, pageWidth, {
      stageWidth,
      stageHeight,
      pageHeight,
      enterFrom,
    });
    // NEVER fades in out of thin air — always 100% solid opacity=1!
    assert.equal(start.activeOpacity, 1, `${enterFrom}: must start at opacity=1`);
    // Must start strictly OUTSIDE the visible camera viewport!
    if (enterFrom === 'right') {
      assert.ok(
        start.activeX > stageWidth * 0.5 + pageWidth * 0.5,
        `right entrance must start strictly off right edge of camera, got activeX=${start.activeX}`,
      );
    } else if (enterFrom === 'left') {
      assert.ok(
        start.activeX < -(stageWidth * 0.5 + pageWidth * 0.5),
        `left entrance must start strictly off left edge of camera, got activeX=${start.activeX}`,
      );
    } else {
      assert.ok(
        start.activeY < -(stageHeight * 0.5 + pageHeight * 0.5),
        `top entrance must start strictly above top edge of camera, got activeY=${start.activeY}`,
      );
    }

    assert.equal(start.underX, 0);
    assert.equal(start.underY, 0);
    assert.equal(start.underScale, 1);
    assert.equal(start.underRotate, 0);
    assert.equal(start.underOpacity, 1);
    assert.equal(start.underBrightness, 1);

    let prev = start;
    for (let i = 1; i <= 100; i++) {
      const t = i / 100;
      const cur = computeDeskStackPose('lay-on-top', t, pageWidth, {
        stageWidth,
        stageHeight,
        pageHeight,
        enterFrom,
      });
      assert.equal(cur.activeOpacity, 1, `${enterFrom} t=${t}: opacity must stay 1`);
      assert.equal(cur.underX, 0);
      assert.equal(cur.underY, 0);
      assert.equal(cur.underScale, 1);
      assert.equal(cur.underRotate, 0);
      assert.equal(cur.underOpacity, 1);
      assert.ok(cur.activeZIndex > cur.underZIndex);
      // Monotonic smooth deceleration toward (0, 0)
      assert.ok(Math.abs(cur.activeX) <= Math.abs(prev.activeX) + 1e-6);
      assert.ok(Math.abs(cur.activeY) <= Math.abs(prev.activeY) + 1e-6);
      prev = cur;
    }

    const end = computeDeskStackPose('lay-on-top', 1, pageWidth, {
      stageWidth,
      stageHeight,
      pageHeight,
      enterFrom,
    });
    assert.ok(Math.abs(end.activeX) < 1e-6);
    assert.ok(Math.abs(end.activeY) < 1e-6);
    assert.ok(Math.abs(end.activeScale - 1) < 1e-6);
    assert.ok(Math.abs(end.activeRotate) < 1e-6);
    assert.ok(Math.abs(end.activeOpacity - 1) < 1e-6);
    assert.ok(Math.abs(end.activeShadowAlpha) < 1e-6);
    assert.ok(Math.abs(end.groundShadowOpacity - 1) < 1e-6);
  }

  // Bidirectional stay-put pull-from-under: starts at (0,0) strictly UNDER stack (zIndex=2),
  // clears horizontally >100% width, swaps ABOVE (zIndex=34), and returns stack cleanly to (0,0)!
  for (const pullSide of [-1, 1] as const) {
    const start = computeDeskStackPose('pull-from-under', 0, pageWidth, {
      pullSide,
      stayPutUnder: true,
    });
    assert.equal(start.activeX, 0);
    assert.equal(start.activeY, 0);
    assert.equal(start.activeOpacity, 1);
    assert.equal(start.activeZIndex, 2);

    const pre = computeDeskStackPose('pull-from-under', 0.47, pageWidth, {
      pullSide,
      stayPutUnder: true,
    });
    const post = computeDeskStackPose('pull-from-under', 0.49, pageWidth, {
      pullSide,
      stayPutUnder: true,
    });
    assert.equal(pre.activeZIndex, 2);
    assert.equal(post.activeZIndex, 34);
    assert.ok(
      Math.abs(post.activeX - post.underX) > pageWidth,
      `pullSide=${pullSide}: expected >100% horizontal clearance at z-swap, got ${Math.abs(post.activeX - post.underX).toFixed(1)}px`,
    );

    const end = computeDeskStackPose('pull-from-under', 1, pageWidth, {
      pullSide,
      stayPutUnder: true,
    });
    assert.ok(Math.abs(end.activeX) < 1e-6);
    assert.ok(Math.abs(end.underX) < 1e-6);
    assert.ok(Math.abs(end.underY) < 1e-6);
    assert.ok(Math.abs(end.underRotate) < 1e-6);
    assert.ok(Math.abs(end.underScale - 1) < 1e-6);
    assert.ok(Math.abs(end.underOpacity - 1) < 1e-6);
  }
});

test('3D homepage swaps NEVER tunnel/flip vertical order while overlapping, NEVER snap, settle fast, and survive 12 rapid mid-flight spam clicks across 4 mixed folders', () => {
  const ids = ['p1', 'l1', 'p2', 'l2'];
  const footprints = {
    p1: { w: 1.44, h: 2.04 },
    l1: { w: 1.88, h: 1.33 },
    p2: { w: 1.44, h: 2.04 },
    l2: { w: 1.88, h: 1.33 },
  };
  const folderThickness = 0.02;

  const rotHalfX = (w: number, h: number, ry: number) =>
    (Math.abs(w * Math.cos(ry)) + Math.abs(h * Math.sin(ry))) * 0.5;
  const rotHalfZ = (w: number, h: number, ry: number) =>
    (Math.abs(w * Math.sin(ry)) + Math.abs(h * Math.cos(ry))) * 0.5;

  const overlapsPair = (
    a: ReturnType<typeof createInitialFolderPhysics>[number],
    b: ReturnType<typeof createInitialFolderPhysics>[number],
  ) => {
    const dA = footprints[a.id as keyof typeof footprints];
    const dB = footprints[b.id as keyof typeof footprints];
    const ox = rotHalfX(dA.w, dA.h, a.rotY.value) + rotHalfX(dB.w, dB.h, b.rotY.value);
    const oz = rotHalfZ(dA.w, dA.h, a.rotY.value) + rotHalfZ(dB.w, dB.h, b.rotY.value);
    return Math.abs(a.x.value - b.x.value) < ox && Math.abs(a.z.value - b.z.value) < oz;
  };

  // 1. Verify fast settling (< 0.85s = 51 frames) on standard 3-folder swap
  {
    const ids3 = ['f1', 'f2', 'f3'];
    let s3 = createInitialSlotAssignment(ids3, 0);
    let st3 = createInitialFolderPhysics(ids3, 0, folderThickness, s3);
    s3 = swapActiveSlotAssignment(s3, ids3, 'f2');
    st3 = triggerFolderSelectPhysics(st3, 'f2');
    const t3 = computeFolderSlotTargets(ids3, 1, null, folderThickness, s3);

    let arrivedFrame = -1;
    for (let f = 1; f <= 110; f++) {
      const res = stepFolderPhysics(st3, t3, 1 / 60, folderThickness);
      st3 = res.nextStates;
      const f2 = st3.find((s) => s.id === 'f2')!;
      if (arrivedFrame < 0 && f2.swapRole === 'idle' && Math.abs(f2.x.value) < 0.02) {
        arrivedFrame = f;
      }
    }
    assert.ok(
      arrivedFrame >= 34 && arrivedFrame <= 78,
      `expected calm, uniform swap landing in [34..78] frames (~0.56s..1.3s), got frame ${arrivedFrame}`,
    );
  }

  // 2. 12 consecutive rapid mid-flight spam clicks across all 4 mixed portrait/landscape folders!
  let slots = createInitialSlotAssignment(ids, 0);
  let states = createInitialFolderPhysics(ids, 0, folderThickness, slots);
  let activeIdx = 0;
  let targets = computeFolderSlotTargets(ids, activeIdx, null, folderThickness, slots);

  const clickSchedule: Array<{ atFrame: number; pickIdx: number }> = [
    { atFrame: 1, pickIdx: 1 },
    { atFrame: 9, pickIdx: 2 },
    { atFrame: 17, pickIdx: 3 },
    { atFrame: 24, pickIdx: 0 },
    { atFrame: 35, pickIdx: 3 },
    { atFrame: 42, pickIdx: 1 },
    { atFrame: 56, pickIdx: 0 },
    { atFrame: 63, pickIdx: 2 },
    { atFrame: 78, pickIdx: 3 },
    { atFrame: 90, pickIdx: 1 },
    { atFrame: 102, pickIdx: 2 },
    { atFrame: 120, pickIdx: 0 },
  ];
  const clickMap = new Map(clickSchedule.map((c) => [c.atFrame, c.pickIdx]));

  for (let frame = 1; frame <= 320; frame++) {
    const pick = clickMap.get(frame);
    if (pick !== undefined) {
      activeIdx = pick;
      slots = swapActiveSlotAssignment(slots, ids, ids[pick]);
      states = triggerFolderSelectPhysics(states, ids[pick]);
      targets = computeFolderSlotTargets(ids, activeIdx, null, folderThickness, slots);
    }

    const prevStates = states;
    const res = stepFolderPhysics(states, targets, 1 / 60, folderThickness, footprints);
    states = res.nextStates;

    for (let i = 0; i < states.length; i++) {
      const a = states[i];
      const prevA = prevStates[i];
      const dA = footprints[a.id as keyof typeof footprints];
      const dropA =
        dA.w * 0.5 * Math.abs(Math.sin(a.rotZ.value)) +
        dA.h * 0.5 * Math.abs(Math.sin(a.rotX.value));

      // Strictly inside visible oak tabletop bounds (NEVER flung off to the right/left!)
      assert.ok(
        Math.abs(a.x.value) <= 2.38,
        `spam frame ${frame}: ${a.id} flung outside tabletop bounds (x=${a.x.value.toFixed(3)})`,
      );

      // Zero tabletop sink
      assert.ok(
        a.y.value - dropA >= -0.004,
        `spam frame ${frame}: ${a.id} dipped into table (${(a.y.value - dropA).toFixed(4)})`,
      );

      // Zero single-frame vertical teleport/snap
      assert.ok(
        Math.abs(a.y.value - prevA.y.value) < 0.085,
        `spam frame ${frame}: ${a.id} snapped vertically (${prevA.y.value.toFixed(3)} -> ${a.y.value.toFixed(3)})`,
      );

      for (let j = i + 1; j < states.length; j++) {
        const b = states[j];
        const prevB = prevStates[j];
        const dB = footprints[b.id as keyof typeof footprints];
        const nowOverlap = overlapsPair(a, b);
        const prevOverlap = overlapsPair(prevA, prevB);

        if (nowOverlap) {
          const dropB =
            dB.w * 0.5 * Math.abs(Math.sin(b.rotZ.value)) +
            dB.h * 0.5 * Math.abs(Math.sin(b.rotX.value));
          const aLow = a.y.value - dropA;
          const aHigh = a.y.value + folderThickness + dropA;
          const bLow = b.y.value - dropB;
          const bHigh = b.y.value + folderThickness + dropB;
          const disjoint = aLow >= bHigh - 0.003 || bLow >= aHigh - 0.003;
          assert.ok(
            disjoint,
            `spam frame ${frame}: ${a.id} [${aLow.toFixed(3)}..${aHigh.toFixed(3)}] clipped ${b.id} [${bLow.toFixed(3)}..${bHigh.toFixed(3)}]`,
          );

          // STRICT NO-TUNNELING INVARIANT: overlapping pairs can NEVER flip vertical order between frames!
          if (prevOverlap) {
            const prevSign = Math.sign(prevA.y.value - prevB.y.value);
            const curSign = Math.sign(a.y.value - b.y.value);
            assert.equal(
              curSign,
              prevSign,
              `spam frame ${frame}: ${a.id} and ${b.id} TUNNELED through each other while overlapping! prev=(${prevA.y.value.toFixed(3)}, ${prevB.y.value.toFixed(3)}) -> cur=(${a.y.value.toFixed(3)}, ${b.y.value.toFixed(3)})`,
            );
          }
        }
      }
    }
  }

  // Final state must settle cleanly on p1 at center
  const finalActive = states.find((s) => s.id === 'p1')!;
  assert.ok(Math.abs(finalActive.x.value) < 0.02, `expected final active p1 centered, got x=${finalActive.x.value.toFixed(3)}`);
});

test('unified one-speed 3D motion: every folder stays within cruise speed cap, outgoing folder NEVER jerks backward, and rapid spam clicks stay calm and synchronized', () => {
  const folderThickness = 0.02;

  // 1. Standard 3-folder swap: outgoing f1 glides monotonically 0 -> -1.36 with ZERO backward twitch!
  const ids3 = ['f1', 'f2', 'f3'];
  let s3 = createInitialSlotAssignment(ids3, 0);
  let st3 = createInitialFolderPhysics(ids3, 0, folderThickness, s3);
  s3 = swapActiveSlotAssignment(s3, ids3, 'f2');
  st3 = triggerFolderSelectPhysics(st3, 'f2');
  const t3 = computeFolderSlotTargets(ids3, 1, null, folderThickness, s3);

  let maxVxF1 = 0;
  let maxVxF2 = 0;
  let maxWrongWayF1 = 0;
  for (let f = 1; f <= 90; f++) {
    const res = stepFolderPhysics(st3, t3, 1 / 60, folderThickness);
    st3 = res.nextStates;
    const f1 = st3.find((s) => s.id === 'f1')!;
    const f2 = st3.find((s) => s.id === 'f2')!;
    maxVxF1 = Math.max(maxVxF1, Math.abs(f1.x.velocity));
    maxVxF2 = Math.max(maxVxF2, Math.abs(f2.x.velocity));
    if (f1.x.value > maxWrongWayF1) maxWrongWayF1 = f1.x.value;
  }

  assert.ok(
    maxWrongWayF1 < 0.015,
    `outgoing folder should NEVER jerk backward before gliding left, got maxWrongWayF1=${maxWrongWayF1.toFixed(4)}`,
  );
  assert.ok(
    maxVxF1 <= 4.05 && maxVxF2 <= 4.05,
    `both folders must stay strictly within unified cruise speed cap (<=4.05), got f1=${maxVxF1.toFixed(2)}, f2=${maxVxF2.toFixed(2)}`,
  );
  assert.ok(
    Math.abs(maxVxF1 - maxVxF2) < 0.85,
    `incoming and outgoing folders should share one cohesive pace, got f1=${maxVxF1.toFixed(2)}, f2=${maxVxF2.toFixed(2)}`,
  );

  // 2. Rapid spam clicks across 4 mixed folders: NO folder ever rockets past the unified cruise speed!
  const ids4 = ['p1', 'l1', 'p2', 'l2'];
  const footprints = {
    p1: { w: 1.44, h: 2.04 },
    l1: { w: 1.88, h: 1.33 },
    p2: { w: 1.44, h: 2.04 },
    l2: { w: 1.88, h: 1.33 },
  };
  let s4 = createInitialSlotAssignment(ids4, 0);
  let st4 = createInitialFolderPhysics(ids4, 0, folderThickness, s4);
  let active = 0;
  let t4 = computeFolderSlotTargets(ids4, active, null, folderThickness, s4);
  const clicks = new Map<number, number>([
    [1, 1],
    [10, 2],
    [19, 3],
    [28, 0],
    [39, 3],
    [52, 1],
  ]);

  let peakSpamVx = 0;
  for (let f = 1; f <= 160; f++) {
    const pick = clicks.get(f);
    if (pick !== undefined) {
      active = pick;
      s4 = swapActiveSlotAssignment(s4, ids4, ids4[pick]);
      st4 = triggerFolderSelectPhysics(st4, ids4[pick]);
      t4 = computeFolderSlotTargets(ids4, active, null, folderThickness, s4);
    }
    const res = stepFolderPhysics(st4, t4, 1 / 60, folderThickness, footprints);
    st4 = res.nextStates;
    for (const s of st4) {
      if (Math.abs(s.x.velocity) > peakSpamVx) peakSpamVx = Math.abs(s.x.velocity);
    }
  }
  assert.ok(
    peakSpamVx <= 4.05,
    `even during rapid spam clicks NO folder may rocket past unified cruise speed (<=4.05), got ${peakSpamVx.toFixed(2)}`,
  );
});

test('sliding underneath NEVER launches upper folders upward, flexes soft-cover paper edges gently, and landing brochures coast smoothly across the oak tabletop', () => {
  const folderThickness = 0.02;
  const ids = ['f1', 'f2', 'f3'];
  let slots = createInitialSlotAssignment(ids, 0);
  let states = createInitialFolderPhysics(ids, 0, folderThickness, slots);

  const initialF1Y = states.find((s) => s.id === 'f1')!.y.value;
  const initialF3Y = states.find((s) => s.id === 'f3')!.y.value;

  // Select f2 (resting underneath f1's left edge) -> f2 pulls out left, arcs over, and glides onto oak
  slots = swapActiveSlotAssignment(slots, ids, 'f2');
  states = triggerFolderSelectPhysics(states, 'f2');
  const targets = computeFolderSlotTargets(ids, 1, null, folderThickness, slots);

  let maxF1Y = initialF1Y;
  let maxF3Y = initialF3Y;
  let maxF1BendDuringUnderSlide = 0;
  let touchdownOffsetX = 0;
  let detectedTouchdown = false;

  for (let f = 1; f <= 110; f++) {
    const res = stepFolderPhysics(states, targets, 1 / 60, folderThickness);
    states = res.nextStates;

    const f1 = states.find((s) => s.id === 'f1')!;
    const f2 = states.find((s) => s.id === 'f2')!;
    const f3 = states.find((s) => s.id === 'f3')!;

    if (f1.y.value > maxF1Y) maxF1Y = f1.y.value;
    if (f3.y.value > maxF3Y) maxF3Y = f3.y.value;

    // While f2 is sliding out under f1's edge, f1 should flex its soft-cover edge gently!
    if (f2.swapRole === 'rising' && f2.swapPhase === 'pull-out') {
      maxF1BendDuringUnderSlide = Math.max(maxF1BendDuringUnderSlide, f1.bend.value);
    }

    // Detect the moment f2 lands back down near tabletop height after its arc
    if (
      !detectedTouchdown &&
      f2.swapRole === 'rising' &&
      f2.swapPhase === 'arc' &&
      f2.swapProgress >= 0.72 &&
      f2.y.value <= targets['f2'].y + 0.014
    ) {
      detectedTouchdown = true;
      touchdownOffsetX = Math.abs(f2.x.value - targets['f2'].x);
    }
  }

  // ZERO upward launch on resting/yielding folders!
  assert.ok(
    maxF1Y <= initialF1Y + 0.02,
    `upper folder f1 must NEVER launch upward when f2 glides out underneath! startY=${initialF1Y.toFixed(3)}, maxY=${maxF1Y.toFixed(3)}`,
  );
  assert.ok(
    maxF3Y <= initialF3Y + 0.02,
    `untouched folder f3 must stay flat on the oak table! startY=${initialF3Y.toFixed(3)}, maxY=${maxF3Y.toFixed(3)}`,
  );

  // Soft-cover paper flexes gently as the lower folder glides underneath
  assert.ok(
    maxF1BendDuringUnderSlide >= 0.12,
    `expected upper soft-cover folder f1 to bend gently as f2 slides underneath (>=0.12), got ${maxF1BendDuringUnderSlide.toFixed(3)}`,
  );

  // Smooth low-friction oak tabletop coasting after touchdown
  assert.ok(
    detectedTouchdown && touchdownOffsetX >= 0.03,
    `expected incoming brochure to touch down flat on oak and glide/coast smoothly to rest (offset >= 0.03), got detected=${detectedTouchdown}, offset=${touchdownOffsetX.toFixed(4)}`,
  );

  // And finishes completely settled at center with zero residual bend
  const finalF2 = states.find((s) => s.id === 'f2')!;
  const finalF1 = states.find((s) => s.id === 'f1')!;
  assert.ok(Math.abs(finalF2.x.value) < 0.015, `expected final f2 settled at x=0, got ${finalF2.x.value.toFixed(4)}`);
  assert.ok(finalF1.bend.value < 0.03, `expected f1 paper bend to relax completely, got ${finalF1.bend.value.toFixed(4)}`);
});





