import * as THREE from 'three';
import {
  getFontCssStack,
  hexToRgba,
  shiftHexLuminance,
  type PlaqueFontId,
  type PlaqueStyleId,
  type WoodTextureId,
} from '../types/theme';

export interface OakTextureSet {
  map: THREE.Texture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  updateWoodStyle: (woodId: WoodTextureId) => void;
  dispose: () => void;
}

export interface PlaqueStyleOptions {
  styleId: PlaqueStyleId;
  bgHex: string;
  borderHex: string;
  titleHex: string;
  subtitleHex: string;
  fontId: PlaqueFontId;
}

export interface BrassPlaqueTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  updateTitle: (title: string, subtitle: string) => void;
  updateStyle: (style: PlaqueStyleOptions) => void;
  dispose: () => void;
}

const OAK_PHOTO_URL = '/src/assets/images/european_oak_wood_seamless_1796998839129.jpg';

function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise2d(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2d(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += smoothNoise2d(x * freq, y * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

export interface ShowroomWallTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  updateColor: (wallHex: string) => void;
  dispose: () => void;
}

/**
 * Derives an anti-aliased 3x3 Gaussian-prefiltered Sobel tangent normalMap + calibrated roughnessMap
 * from any rendered albedo canvas so switching wood/stone materials stays crisp at 1080p and 4K.
 */
function buildNormalAndRoughFromAlbedo(
  sourceCanvas: HTMLCanvasElement,
  normalOutCtx: CanvasRenderingContext2D,
  roughOutCtx: CanvasRenderingContext2D,
  options: { strength: number; roughBase: number; roughSlope: number; roughMin: number; roughMax: number },
): void {
  const size = 1024;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = size;
  sampleCanvas.height = size;
  const sCtx = sampleCanvas.getContext('2d')!;
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.drawImage(sourceCanvas, 0, 0, size, size);
  const src = sCtx.getImageData(0, 0, size, size).data;

  const rawLum = new Float32Array(size * size);
  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    rawLum[p] = (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  }

  const lum = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) & (size - 1);
    const yp = (y + 1) & (size - 1);
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) & (size - 1);
      const xp = (x + 1) & (size - 1);
      lum[y * size + x] =
        (rawLum[ym * size + xm] +
          2 * rawLum[ym * size + x] +
          rawLum[ym * size + xp] +
          2 * rawLum[y * size + xm] +
          4 * rawLum[y * size + x] +
          2 * rawLum[y * size + xp] +
          rawLum[yp * size + xm] +
          2 * rawLum[yp * size + x] +
          rawLum[yp * size + xp]) /
        16;
    }
  }

  const nOut = normalOutCtx.createImageData(size, size);
  const rOut = roughOutCtx.createImageData(size, size);
  const { strength, roughBase, roughSlope, roughMin, roughMax } = options;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) & (size - 1);
    const yp = (y + 1) & (size - 1);
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) & (size - 1);
      const xp = (x + 1) & (size - 1);

      const tl = lum[ym * size + xm];
      const t = lum[ym * size + x];
      const tr = lum[ym * size + xp];
      const l = lum[y * size + xm];
      const r = lum[y * size + xp];
      const bl = lum[yp * size + xm];
      const b = lum[yp * size + x];
      const br = lum[yp * size + xp];

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      nOut.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nOut.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nOut.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nOut.data[idx + 3] = 255;

      const centerLum = lum[y * size + x];
      const rough = Math.max(
        roughMin,
        Math.min(roughMax, Math.round(roughBase - centerLum * roughSlope)),
      );
      rOut.data[idx] = rough;
      rOut.data[idx + 1] = rough;
      rOut.data[idx + 2] = rough;
      rOut.data[idx + 3] = 255;
    }
  }

  normalOutCtx.putImageData(nOut, 0, 0);
  roughOutCtx.putImageData(rOut, 0, 0);
}

/**
 * Generates high-detail 1024->2048 organic wood-grain or honed travertine stone albedo
 * for non-photo selectable tabletop finishes ('dark-walnut', 'ash-nordic', 'travertine-stone').
 */
function paintProceduralTabletopAlbedo(
  ctx: CanvasRenderingContext2D,
  woodId: Exclude<WoodTextureId, 'smoked-oak' | 'natural-oak'>,
): void {
  const workSize = 1024;
  const work = document.createElement('canvas');
  work.width = workSize;
  work.height = workSize;
  const wCtx = work.getContext('2d')!;
  const imgData = wCtx.createImageData(workSize, workSize);
  const d = imgData.data;

  if (woodId === 'travertine-stone') {
    for (let y = 0; y < workSize; y++) {
      const ny = y / workSize;
      for (let x = 0; x < workSize; x++) {
        const nx = x / workSize;
        const warp = fbm2d(nx * 3.5, ny * 6.5, 4) * 0.16;
        const strata =
          Math.sin((ny * 14 + warp * 9.5) * Math.PI) * 0.5 +
          Math.sin((ny * 29 + warp * 14.0 + nx * 1.4) * Math.PI) * 0.3 +
          fbm2d(nx * 5.2, ny * 18.0, 3) * 0.65;
        const poreNoise = fbm2d(nx * 24.0, ny * 64.0, 3);
        const micro = fbm2d(nx * 46.0, ny * 46.0, 2);
        const isPore = poreNoise < 0.28 ? (0.28 - poreNoise) * 2.2 : 0;

        const tone = Math.max(0, Math.min(1, 0.56 + strata * 0.14 + (micro - 0.5) * 0.08 - isPore * 0.38));
        const r = Math.round(166 + tone * 68);
        const g = Math.round(150 + tone * 66);
        const b = Math.round(126 + tone * 60);

        const idx = (y * workSize + x) * 4;
        d[idx] = Math.min(255, r);
        d[idx + 1] = Math.min(255, g);
        d[idx + 2] = Math.min(255, b);
        d[idx + 3] = 255;
      }
    }
  } else {
    const isWalnut = woodId === 'dark-walnut';
    // Palette endpoints [dark latewood/pore, mid heartwood, warm satin springwood]
    const cDark = isWalnut ? [42, 24, 15] : [168, 152, 130];
    const cMid = isWalnut ? [88, 55, 36] : [206, 192, 171];
    const cLight = isWalnut ? [124, 84, 56] : [229, 219, 201];

    for (let y = 0; y < workSize; y++) {
      const ny = y / workSize;
      for (let x = 0; x < workSize; x++) {
        const nx = x / workSize;
        // Flowing cathedral wood rings along X (plank length) with organic fiber waviness along Y
        const warp = fbm2d(nx * 2.6, ny * 5.4, 4);
        const cathedral =
          Math.sin((ny * (isWalnut ? 24 : 30) + warp * (isWalnut ? 6.8 : 5.4) + Math.sin(nx * Math.PI * 2) * 0.8) * Math.PI) *
            0.5 +
          0.5;
        const fineFibers =
          Math.sin((ny * 128 + fbm2d(nx * 6.0, ny * 22.0, 3) * 4.5) * Math.PI) * 0.5 + 0.5;
        const pores = fbm2d(nx * 14.0, ny * 84.0, 3);
        const poreDip = pores < 0.25 ? (0.25 - pores) * (isWalnut ? 1.55 : 1.15) : 0;

        // Sharp organic ring profile (wider bright springwood, crisp dark latewood)
        const ring = Math.pow(cathedral, isWalnut ? 1.55 : 1.35);
        const grain = Math.max(
          0,
          Math.min(1, ring * 0.68 + fineFibers * 0.18 + (warp - 0.5) * 0.26 - poreDip),
        );

        let r: number;
        let g: number;
        let b: number;
        if (grain < 0.5) {
          const t = grain * 2;
          r = cDark[0] + (cMid[0] - cDark[0]) * t;
          g = cDark[1] + (cMid[1] - cDark[1]) * t;
          b = cDark[2] + (cMid[2] - cDark[2]) * t;
        } else {
          const t = (grain - 0.5) * 2;
          r = cMid[0] + (cLight[0] - cMid[0]) * t;
          g = cMid[1] + (cLight[1] - cMid[1]) * t;
          b = cMid[2] + (cLight[2] - cMid[2]) * t;
        }

        const idx = (y * workSize + x) * 4;
        d[idx] = Math.max(0, Math.min(255, Math.round(r)));
        d[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        d[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        d[idx + 3] = 255;
      }
    }
  }

  wCtx.putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, 2048, 2048);
}

/**
 * Loads the real photographed smoked European oak texture tile at 2048x2048 resolution
 * and supports instant live switching across multiple photorealistic wood & stone tabletop textures
 * (each with anti-aliased Gaussian-prefiltered Sobel normalMap + calibrated roughnessMap).
 */
export function createOakPbrTextures(
  maxAnisotropy: number,
  onReady?: () => void,
  initialWoodId: WoodTextureId = 'smoked-oak',
): OakTextureSet {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = 2048;
  albedoCanvas.height = 2048;
  const aCtx = albedoCanvas.getContext('2d')!;
  aCtx.fillStyle = '#624327';
  aCtx.fillRect(0, 0, 2048, 2048);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = 1024;
  normalCanvas.height = 1024;
  const nCtx = normalCanvas.getContext('2d')!;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, 1024, 1024);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 1024;
  roughCanvas.height = 1024;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#bcbcbc';
  rCtx.fillRect(0, 0, 1024, 1024);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.generateMipmaps = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.generateMipmaps = true;

  let disposed = false;
  let currentWoodId: WoodTextureId = initialWoodId;
  let photoLoaded = false;

  // Per-material cache so switching back and forth in the Stijl drawer is instant (0ms)
  const cachedMaps = new Map<
    WoodTextureId,
    { albedo: HTMLCanvasElement; normal: HTMLCanvasElement; rough: HTMLCanvasElement }
  >();

  const img = new Image();
  img.crossOrigin = 'anonymous';

  const applyWoodStyle = (woodId: WoodTextureId) => {
    currentWoodId = woodId;
    if (disposed) return;

    const hit = cachedMaps.get(woodId);
    if (hit) {
      aCtx.drawImage(hit.albedo, 0, 0);
      nCtx.drawImage(hit.normal, 0, 0);
      rCtx.drawImage(hit.rough, 0, 0);
      map.needsUpdate = true;
      normalMap.needsUpdate = true;
      roughnessMap.needsUpdate = true;
      return;
    }

    if (woodId === 'smoked-oak' || woodId === 'natural-oak') {
      if (!photoLoaded) return; // Will run automatically as soon as OAK_PHOTO_URL finishes loading

      aCtx.imageSmoothingEnabled = true;
      aCtx.imageSmoothingQuality = 'high';
      aCtx.drawImage(img, 0, 0, 2048, 2048);

      if (woodId === 'smoked-oak') {
        aCtx.fillStyle = 'rgba(26, 15, 6, 0.2)';
        aCtx.fillRect(0, 0, 2048, 2048);
      } else {
        // Warm golden natural European oak finish
        aCtx.save();
        aCtx.globalCompositeOperation = 'screen';
        aCtx.fillStyle = 'rgba(92, 66, 36, 0.24)';
        aCtx.fillRect(0, 0, 2048, 2048);
        aCtx.restore();
      }

      buildNormalAndRoughFromAlbedo(albedoCanvas, nCtx, rCtx, {
        strength: woodId === 'smoked-oak' ? 1.75 : 1.55,
        roughBase: woodId === 'smoked-oak' ? 234 : 226,
        roughSlope: 96,
        roughMin: 132,
        roughMax: 242,
      });
    } else {
      paintProceduralTabletopAlbedo(aCtx, woodId);
      buildNormalAndRoughFromAlbedo(
        albedoCanvas,
        nCtx,
        rCtx,
        woodId === 'travertine-stone'
          ? { strength: 1.25, roughBase: 214, roughSlope: 74, roughMin: 120, roughMax: 235 }
          : woodId === 'dark-walnut'
            ? { strength: 1.85, roughBase: 222, roughSlope: 92, roughMin: 118, roughMax: 238 }
            : { strength: 1.45, roughBase: 238, roughSlope: 78, roughMin: 146, roughMax: 245 },
      );
    }

    // Snapshot into cache for 0ms repeat switching
    const cA = document.createElement('canvas');
    cA.width = 2048;
    cA.height = 2048;
    cA.getContext('2d')!.drawImage(albedoCanvas, 0, 0);

    const cN = document.createElement('canvas');
    cN.width = 1024;
    cN.height = 1024;
    cN.getContext('2d')!.drawImage(normalCanvas, 0, 0);

    const cR = document.createElement('canvas');
    cR.width = 1024;
    cR.height = 1024;
    cR.getContext('2d')!.drawImage(roughCanvas, 0, 0);

    cachedMaps.set(woodId, { albedo: cA, normal: cN, rough: cR });

    map.needsUpdate = true;
    normalMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  };

  img.onload = () => {
    if (disposed) return;
    photoLoaded = true;
    if (currentWoodId === 'smoked-oak' || currentWoodId === 'natural-oak') {
      applyWoodStyle(currentWoodId);
    }
    onReady?.();
  };
  img.src = OAK_PHOTO_URL;

  // If the user's saved theme already starts on a procedural wood/stone finish, paint immediately!
  if (initialWoodId !== 'smoked-oak' && initialWoodId !== 'natural-oak') {
    applyWoodStyle(initialWoodId);
    queueMicrotask(() => {
      if (!disposed) onReady?.();
    });
  }

  return {
    map,
    normalMap,
    roughnessMap,
    updateWoodStyle: applyWoodStyle,
    dispose: () => {
      disposed = true;
      cachedMaps.clear();
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates a realistic continuous European hand-troweled mineral stucco / kalkverf wall
 * texture set with authentic organic stucco blotches ("stuc vlekjes") and ZERO vertical seam lines.
 * Supports live in-place recoloring via `updateColor(wallHex)` without recreating WebGL resources.
 */
export function createShowroomWallTextures(
  maxAnisotropy: number,
  initialWallHex = '#f3ebd4',
): ShowroomWallTextures {
  const width = 1024;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps = true;

  // Build bump & roughness relief ONCE (authentic organic hand-troweled stucco plaster texture)
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, width, height);

  for (let i = 0; i < 260; i++) {
    const cx = hash2d(i * 1.9, 5.1) * width;
    const cy = hash2d(i * 3.3, 9.7) * height;
    const rx = 28 + hash2d(i * 4.7, 13.1) * 110;
    const ry = 18 + hash2d(i * 5.9, 17.3) * 68;
    const angle = (hash2d(i * 7.1, 21.7) - 0.5) * Math.PI;
    const raised = hash2d(i * 8.3, 29.1) > 0.48;

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(angle);
    bCtx.scale(1, ry / rx);
    const bGrad = bCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
    bGrad.addColorStop(0, raised ? 'rgba(176, 176, 176, 0.22)' : 'rgba(84, 84, 84, 0.22)');
    bGrad.addColorStop(0.65, raised ? 'rgba(150, 150, 150, 0.09)' : 'rgba(105, 105, 105, 0.09)');
    bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
    bCtx.fillStyle = bGrad;
    bCtx.beginPath();
    bCtx.arc(0, 0, rx, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();

    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(angle);
    rCtx.scale(1, ry / rx);
    const rGrad = rCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
    rGrad.addColorStop(0, raised ? 'rgba(202, 202, 202, 0.16)' : 'rgba(244, 244, 244, 0.16)');
    rGrad.addColorStop(1, 'rgba(220, 220, 220, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(0, 0, rx, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Fine mineral lime-sand plaster micro-grain in bumpMap
  for (let i = 0; i < 1400; i++) {
    const gx = hash2d(i * 2.13, 41.7) * width;
    const gy = hash2d(i * 3.71, 59.3) * height;
    const r = 0.8 + hash2d(i * 6.17, 71.1) * 1.8;
    const shade = hash2d(i * 9.31, 83.9) > 0.5 ? 'rgba(162,162,162,0.18)' : 'rgba(94,94,94,0.18)';
    bCtx.fillStyle = shade;
    bCtx.beginPath();
    bCtx.arc(gx, gy, r, 0, Math.PI * 2);
    bCtx.fill();
  }
  bumpMap.needsUpdate = true;
  roughnessMap.needsUpdate = true;

  const paintWallAlbedo = (wallHex: string) => {
    const topTone = shiftHexLuminance(wallHex, -0.04);
    const midTone = shiftHexLuminance(wallHex, 0.08);
    const lowTone = shiftHexLuminance(wallHex, -0.03);
    const baseShadowTone = shiftHexLuminance(wallHex, -0.15);
    const lightCloudHex = shiftHexLuminance(wallHex, 0.34);
    const darkCloudHex = shiftHexLuminance(wallHex, -0.28);

    // 1. Continuous sunlit mineral plaster base gradient (ZERO vertical lines!)
    const baseGrad = aCtx.createLinearGradient(0, 0, 0, height);
    baseGrad.addColorStop(0.0, topTone);
    baseGrad.addColorStop(0.42, midTone);
    baseGrad.addColorStop(0.84, lowTone);
    baseGrad.addColorStop(1.0, baseShadowTone);
    aCtx.fillStyle = baseGrad;
    aCtx.fillRect(0, 0, width, height);

    // 2. Broad soft limewash tonal clouds (organic hand-brushed wall movement)
    for (let i = 0; i < 95; i++) {
      const cx = hash2d(i * 1.7, 3.1) * width;
      const cy = hash2d(i * 2.9, 7.3) * height;
      const rx = 75 + hash2d(i * 4.1, 11.7) * 165;
      const ry = 42 + hash2d(i * 5.3, 19.3) * 95;
      const angle = (hash2d(i * 7.7, 13.9) - 0.5) * 1.4;
      const isLight = hash2d(i * 6.7, 23.1) > 0.46;

      aCtx.save();
      aCtx.translate(cx, cy);
      aCtx.rotate(angle);
      aCtx.scale(1, ry / rx);
      const grad = aCtx.createRadialGradient(0, 0, 4, 0, 0, rx);
      grad.addColorStop(
        0,
        isLight ? hexToRgba(lightCloudHex, 0.14) : hexToRgba(darkCloudHex, 0.11),
      );
      grad.addColorStop(
        0.58,
        isLight ? hexToRgba(lightCloudHex, 0.05) : hexToRgba(darkCloudHex, 0.04),
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(0, 0, rx, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();
    }

    // 3. Authentic medium-scale "stuc vlekjes" (irregular mottled plaster trowel blotches)
    for (let i = 0; i < 240; i++) {
      const cx = hash2d(i * 2.3, 17.9) * width;
      const cy = hash2d(i * 3.7, 29.3) * height;
      const rx = 18 + hash2d(i * 5.1, 41.1) * 58;
      const ry = 10 + hash2d(i * 6.3, 53.7) * 34;
      const angle = (hash2d(i * 8.9, 67.3) - 0.5) * Math.PI;
      const isLight = hash2d(i * 4.3, 73.1) > 0.52;

      aCtx.save();
      aCtx.translate(cx, cy);
      aCtx.rotate(angle);
      aCtx.scale(1, ry / rx);
      const grad = aCtx.createRadialGradient(0, 0, 2, 0, 0, rx);
      grad.addColorStop(
        0,
        isLight ? hexToRgba(lightCloudHex, 0.13) : hexToRgba(darkCloudHex, 0.105),
      );
      grad.addColorStop(
        0.65,
        isLight ? hexToRgba(lightCloudHex, 0.04) : hexToRgba(darkCloudHex, 0.035),
      );
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(0, 0, rx, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();
    }

    // 4. Subtle fine mineral stucco specks (gentle tactile plaster realism, zero harsh noise)
    for (let i = 0; i < 1600; i++) {
      const sx = hash2d(i * 3.17, 101.3) * width;
      const sy = hash2d(i * 4.91, 131.7) * height;
      const r = 0.8 + hash2d(i * 7.13, 157.9) * 2.2;
      const isLight = hash2d(i * 5.47, 173.1) > 0.52;
      aCtx.fillStyle = isLight ? hexToRgba(lightCloudHex, 0.08) : hexToRgba(darkCloudHex, 0.07);
      aCtx.beginPath();
      aCtx.arc(sx, sy, r, 0, Math.PI * 2);
      aCtx.fill();
    }

    // 5. Soft warm studio gallery wall-wash centered behind the brochure presentation
    const washGrad = aCtx.createRadialGradient(
      width * 0.48,
      height * 0.44,
      24,
      width * 0.48,
      height * 0.48,
      width * 0.48,
    );
    washGrad.addColorStop(0, hexToRgba(lightCloudHex, 0.22));
    washGrad.addColorStop(0.55, hexToRgba(lightCloudHex, 0.06));
    washGrad.addColorStop(1, hexToRgba(darkCloudHex, 0.12));
    aCtx.fillStyle = washGrad;
    aCtx.fillRect(0, 0, width, height);

    map.needsUpdate = true;
  };

  paintWallAlbedo(initialWallHex);

  return {
    map,
    bumpMap,
    roughnessMap,
    updateColor: paintWallAlbedo,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates realistic fine stacked paper edge texture for thin glossy printed folders.
 */
export function createPaperBlockEdgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f3eee2';
  ctx.fillRect(0, 0, 512, 128);

  for (let y = 0; y < 128; y += 6) {
    const shade = 234 + Math.floor(hash2d(y, 3.3) * 14);
    ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 9})`;
    ctx.fillRect(0, y, 512, 4);

    ctx.fillStyle = 'rgba(55, 42, 30, 0.11)';
    ctx.fillRect(0, y + 4, 512, 2);
  }

  const edgeGrad = ctx.createLinearGradient(0, 0, 0, 128);
  edgeGrad.addColorStop(0, 'rgba(18, 13, 8, 0.28)');
  edgeGrad.addColorStop(0.18, 'rgba(18, 13, 8, 0)');
  edgeGrad.addColorStop(0.82, 'rgba(18, 13, 8, 0)');
  edgeGrad.addColorStop(1, 'rgba(18, 13, 8, 0.3)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, 512, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

/**
 * Soft directional contact & penumbra shadow map rendered beneath each 3D brochure.
 */
export function createContactShadowTexture(isTightAo: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const layers = isTightAo ? 18 : 26;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const inset = isTightAo ? 18 + t * 22 : 12 + t * 44;
    const radius = isTightAo ? 14 - t * 9 : 42 - t * 28;
    const alpha = isTightAo ? 0.014 + t * t * 0.095 : 0.005 + t * t * 0.036;
    ctx.beginPath();
    ctx.roundRect(inset, inset, size - inset * 2, size - inset * 2, Math.max(2, radius));
    ctx.fillStyle = `rgba(10, 6, 2, ${alpha})`;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Soft recessed ambient-occlusion & directional drop shadow painted right onto the rounded
 * oak front curve around the inlaid nameplate cavity (matches the upper-left key light).
 */
export function createPlaquePocketShadowTexture(
  shape: boolean | 'rounded' | 'classic' | 'linen-olive' = 'classic',
): THREE.CanvasTexture {
  const mode = shape === true ? 'rounded' : shape === false ? 'classic' : shape;
  const width = 512;
  const height = 160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  if (mode === 'rounded' || mode === 'linen-olive') {
    const isLinen = mode === 'linen-olive';
    // Soft directional drop shadow shifted slightly lower-right (opposite upper-left key light)
    for (let i = 0; i < 20; i++) {
      const t = i / 19;
      const padX = 16 + t * 24;
      const padY = 14 + t * 18;
      const shiftX = (1 - t) * 7.5;
      const shiftY = (1 - t) * 9.5;
      const alpha = isLinen ? 0.012 + t * t * 0.044 : 0.016 + t * t * 0.055;
      const bigR = Math.max(18, 44 - t * 14);
      const smallR = Math.max(4, 10 - t * 4);
      const radii: number | [number, number, number, number] = isLinen
        ? [smallR, bigR, smallR, bigR]
        : bigR;
      ctx.beginPath();
      ctx.roundRect(
        padX + shiftX,
        padY + shiftY,
        width - padX * 2,
        height - padY * 2,
        radii,
      );
      ctx.fillStyle = `rgba(8, 4, 1, ${alpha})`;
      ctx.fill();
    }

    // Tight crisp ambient occlusion ring hugging the milled oak recess lip
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const padX = 36 + t * 5;
      const padY = 28 + t * 4;
      const radii: number | [number, number, number, number] = isLinen
        ? [6, 30, 6, 30]
        : 30;
      ctx.beginPath();
      ctx.roundRect(padX, padY, width - padX * 2, height - padY * 2, radii);
      ctx.fillStyle = `rgba(6, 3, 1, ${isLinen ? 0.032 + t * 0.045 : 0.04 + t * 0.055})`;
      ctx.fill();
    }
  } else {
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const padX = 20 + t * 18;
      const padY = 16 + t * 16;
      const alpha = 0.018 + t * 0.042;
      ctx.beginPath();
      ctx.roundRect(
        padX + (1 - t) * 3,
        padY + (1 - t) * 5,
        width - padX * 2,
        height - padY * 2,
        Math.max(4, 14 - t * 10),
      );
      ctx.fillStyle = `rgba(12, 7, 3, ${alpha})`;
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Ultra-crisp 4K+ (2048x480) curved showroom nameplate texture supporting both:
 *  - 'led-minimal': Sculpted matte obsidian rounded-pill tablet with recessed LED channel & RGB GPU-animated glow masks
 *  - 'classic-brass': Traditional museum-grade anodized forest-obsidian & satin-brass engraved plaque
 */
export function createBrassPlaqueTextures(
  initialTitle: string,
  initialSubtitle: string,
  maxAnisotropy: number,
  textureWidth = 2048,
  initialStyle: PlaqueStyleOptions = {
    styleId: 'led-minimal',
    bgHex: '#0f1312',
    borderHex: '#c6a064',
    titleHex: '#faf6ee',
    subtitleHex: '#ffcb6b',
    fontId: 'Plus Jakarta Sans',
  },
): BrassPlaqueTextures {
  const baseWidth = 2048;
  const baseHeight = 480;
  const scale = Math.max(0.5, Math.min(1.5, textureWidth / baseWidth));
  const width = Math.round(baseWidth * scale);
  const height = Math.round(baseHeight * scale);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = width;
  emissiveCanvas.height = height;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps = true;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;
  emissiveMap.minFilter = THREE.LinearMipmapLinearFilter;
  emissiveMap.magFilter = THREE.LinearFilter;
  emissiveMap.generateMipmaps = true;

  let curTitle = initialTitle;
  let curSubtitle = initialSubtitle;
  let curStyle: PlaqueStyleOptions = { ...initialStyle };

  const renderPlaque = () => {
    const title = curTitle;
    const subtitle = curSubtitle;
    const style = curStyle;

    aCtx.setTransform(scale, 0, 0, scale, 0, 0);
    bCtx.setTransform(scale, 0, 0, scale, 0, 0);
    rCtx.setTransform(scale, 0, 0, scale, 0, 0);
    eCtx.setTransform(scale, 0, 0, scale, 0, 0);

    const fontStack = getFontCssStack(style.fontId);
    const subText = subtitle.toUpperCase();

    if (style.styleId === 'led-minimal') {
      // =====================================================================
      // SCULPTED MATTE OBSIDIAN ROUNDED-PILL PLAQUE + GPU ANIMATED LED & TEXT GLOW
      // emissiveMap encodes 3 crisp linear masks:
      //   R = LED perimeter rim + soft optical diffuser aura
      //   G = Main title text + delicate letter glow halo
      //   B = Subtitle text + delicate glow halo
      // =====================================================================
      aCtx.clearRect(0, 0, baseWidth, baseHeight);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, baseWidth, baseHeight);

      // Base relief & anti-glare roughness maps
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, baseWidth, baseHeight);
      // Velvety matte anti-glare surface over the entire faceplate (zero reflection washout)
      rCtx.fillStyle = '#f2f2f2';
      rCtx.fillRect(0, 0, baseWidth, baseHeight);

      const pad = 20;
      const pillW = baseWidth - pad * 2;
      const pillH = baseHeight - pad * 2;
      const cornerR = 112;

      // 1. Richly shaded sculpted dark anodized obsidian faceplate
      aCtx.save();
      aCtx.beginPath();
      aCtx.roundRect(pad, pad, pillW, pillH, cornerR);
      aCtx.clip();

      // Subtle architectural directional shading (matching upper-left gallery light)
      const baseDiag = aCtx.createLinearGradient(pad, pad, pad + pillW * 0.38, pad + pillH);
      baseDiag.addColorStop(0.0, shiftHexLuminance(style.bgHex, 0.14));
      baseDiag.addColorStop(0.28, shiftHexLuminance(style.bgHex, 0.04));
      baseDiag.addColorStop(0.72, shiftHexLuminance(style.bgHex, -0.08));
      baseDiag.addColorStop(1.0, shiftHexLuminance(style.bgHex, -0.24));
      aCtx.fillStyle = baseDiag;
      aCtx.fillRect(pad, pad, pillW, pillH);

      // Subtle sculpted center radial lift so the plaque feels softly pillowed & deep
      const centerSculpt = aCtx.createRadialGradient(
        baseWidth * 0.44,
        baseHeight * 0.34,
        24,
        baseWidth * 0.5,
        baseHeight * 0.52,
        baseWidth * 0.54,
      );
      centerSculpt.addColorStop(0.0, 'rgba(255, 244, 224, 0.055)');
      centerSculpt.addColorStop(0.55, 'rgba(255, 232, 200, 0.015)');
      centerSculpt.addColorStop(1.0, 'rgba(0, 0, 0, 0.36)');
      aCtx.fillStyle = centerSculpt;
      aCtx.fillRect(pad, pad, pillW, pillH);

      // Fine horizontal brushed bead-blasted anodized micro-texture (tactile luxury depth)
      for (let y = pad; y < pad + pillH; y += 3) {
        const n = hash2d(y * 1.93, 17.4);
        const alpha = 0.008 + n * 0.016;
        aCtx.fillStyle = n > 0.5 ? `rgba(255,248,236,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
        aCtx.fillRect(pad, y, pillW, 1.6);

        const bVal = Math.round(128 + (n - 0.5) * 14);
        bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bCtx.fillRect(pad, y, pillW, 3);
      }

      // Recessed inner milled shadow trough along the top & left edges (3D inlaid depth!)
      const topInnerShadow = aCtx.createLinearGradient(0, pad, 0, pad + 68);
      topInnerShadow.addColorStop(0.0, 'rgba(0, 0, 0, 0.52)');
      topInnerShadow.addColorStop(0.45, 'rgba(0, 0, 0, 0.16)');
      topInnerShadow.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = topInnerShadow;
      aCtx.fillRect(pad, pad, pillW, 68);

      // Bottom inner bounce rim shadow
      const botInnerShadow = aCtx.createLinearGradient(0, pad + pillH - 58, 0, pad + pillH);
      botInnerShadow.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
      botInnerShadow.addColorStop(0.6, 'rgba(0, 0, 0, 0.24)');
      botInnerShadow.addColorStop(1.0, 'rgba(0, 0, 0, 0.62)');
      aCtx.fillStyle = botInnerShadow;
      aCtx.fillRect(pad, pad + pillH - 58, pillW, 58);

      // Recessed dark precision channel directly under the LED light guide
      aCtx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
      aCtx.lineWidth = 24;
      aCtx.beginPath();
      aCtx.roundRect(pad + 14, pad + 14, pillW - 28, pillH - 28, cornerR - 12);
      aCtx.stroke();

      // Delicate upper-left machined micro-bevel catchlight on the outer lip
      const bevelCatch = aCtx.createLinearGradient(pad, pad, pad + pillW * 0.45, pad + pillH);
      bevelCatch.addColorStop(0.0, 'rgba(255, 240, 212, 0.22)');
      bevelCatch.addColorStop(0.35, 'rgba(255, 224, 178, 0.06)');
      bevelCatch.addColorStop(1.0, 'rgba(0, 0, 0, 0.35)');
      aCtx.strokeStyle = bevelCatch;
      aCtx.lineWidth = 6;
      aCtx.beginPath();
      aCtx.roundRect(pad + 3, pad + 3, pillW - 6, pillH - 6, cornerR - 2);
      aCtx.stroke();

      // Inner stepped framing hairline (gives architectural watch-dial depth)
      aCtx.strokeStyle = 'rgba(255, 228, 186, 0.075)';
      aCtx.lineWidth = 2.5;
      aCtx.beginPath();
      aCtx.roundRect(pad + 30, pad + 30, pillW - 60, pillH - 60, cornerR - 26);
      aCtx.stroke();

      aCtx.restore();

      // Bump & Roughness sculpting for the chamfered lip + recessed LED trough
      bCtx.save();
      // Raised outer machined bezel lip
      bCtx.strokeStyle = '#c8c8c8';
      bCtx.lineWidth = 10;
      bCtx.beginPath();
      bCtx.roundRect(pad + 4, pad + 4, pillW - 8, pillH - 8, cornerR - 3);
      bCtx.stroke();
      // Recessed micro-groove housing the LED tube
      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 18;
      bCtx.beginPath();
      bCtx.roundRect(pad + 14, pad + 14, pillW - 28, pillH - 28, cornerR - 12);
      bCtx.stroke();
      // Subtle raised inner diffuser core inside the groove
      bCtx.strokeStyle = '#a8a8a8';
      bCtx.lineWidth = 6;
      bCtx.beginPath();
      bCtx.roundRect(pad + 14, pad + 14, pillW - 28, pillH - 28, cornerR - 12);
      bCtx.stroke();
      bCtx.restore();

      // Keep the tiny outer chamfer slightly smoother satin so it catches a refined architectural rim highlight
      rCtx.save();
      rCtx.strokeStyle = '#9c9c9c';
      rCtx.lineWidth = 10;
      rCtx.beginPath();
      rCtx.roundRect(pad + 4, pad + 4, pillW - 8, pillH - 8, cornerR - 3);
      rCtx.stroke();
      rCtx.restore();

      // 2. RED CHANNEL MASK: Continuous razor-thin LED perimeter + soft optical channel bloom
      // Clipped strictly inside the rounded pill silhouette so zero glow bleeds into transparent border pixels!
      eCtx.save();
      eCtx.beginPath();
      eCtx.roundRect(pad + 2, pad + 2, pillW - 4, pillH - 4, cornerR - 2);
      eCtx.clip();
      eCtx.globalCompositeOperation = 'lighter';
      // Soft ambient diffuser halo hugging the recessed LED channel
      eCtx.shadowColor = 'rgba(255, 0, 0, 0.92)';
      eCtx.shadowBlur = 22;
      eCtx.strokeStyle = 'rgba(130, 0, 0, 1.0)';
      eCtx.lineWidth = 11;
      eCtx.beginPath();
      eCtx.roundRect(pad + 14, pad + 14, pillW - 28, pillH - 28, cornerR - 12);
      eCtx.stroke();

      // Sharp glowing LED optical filament core
      eCtx.shadowBlur = 8;
      eCtx.strokeStyle = 'rgba(255, 0, 0, 1.0)';
      eCtx.lineWidth = 6.5;
      eCtx.beginPath();
      eCtx.roundRect(pad + 14, pad + 14, pillW - 28, pillH - 28, cornerR - 12);
      eCtx.stroke();
      eCtx.restore();

      // 3. Typography with recessed 3D drop shadow + GREEN/BLUE GPU animated gradient glow masks
      const fontSize = title.length > 26 ? 88 : title.length > 20 ? 100 : 114;
      const subFontSize = subText.length > 34 ? 42 : 48;
      const titleY = 186;
      const subY = 312;

      // Grounded dark recessed drop shadows on albedo so the illuminated letters float cleanly!
      aCtx.save();
      aCtx.textAlign = 'center';
      aCtx.textBaseline = 'middle';

      aCtx.font = `600 ${fontSize}px ${fontStack}`;
      aCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      aCtx.shadowBlur = 16;
      aCtx.shadowOffsetX = 4;
      aCtx.shadowOffsetY = 7;
      aCtx.fillStyle = 'rgba(14, 12, 10, 0.95)';
      aCtx.fillText(title, baseWidth / 2, titleY);

      aCtx.font = `500 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      aCtx.shadowBlur = 10;
      aCtx.shadowOffsetX = 2.5;
      aCtx.shadowOffsetY = 4.5;
      aCtx.fillStyle = 'rgba(14, 12, 10, 0.9)';
      aCtx.fillText(subText, baseWidth / 2, subY);
      aCtx.restore();

      // Subtle micro-embossed letter relief in bumpMap
      bCtx.save();
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.font = `600 ${fontSize}px ${fontStack}`;
      bCtx.fillStyle = '#c4c4c4';
      bCtx.fillText(title, baseWidth / 2, titleY);
      bCtx.font = `500 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillText(subText, baseWidth / 2, subY);
      bCtx.restore();

      // GREEN CHANNEL MASK: Title text (soft outer glow aura + razor-sharp 100% letter core)
      eCtx.save();
      eCtx.beginPath();
      eCtx.roundRect(pad + 2, pad + 2, pillW - 4, pillH - 4, cornerR - 2);
      eCtx.clip();
      eCtx.globalCompositeOperation = 'lighter';
      eCtx.textAlign = 'center';
      eCtx.textBaseline = 'middle';
      eCtx.font = `600 ${fontSize}px ${fontStack}`;

      // Soft warm bloom aura around the title letters
      eCtx.shadowColor = 'rgba(0, 255, 0, 0.88)';
      eCtx.shadowBlur = 24;
      eCtx.fillStyle = 'rgba(0, 118, 0, 1.0)';
      eCtx.fillText(title, baseWidth / 2, titleY);

      // Crisp sharp letter body
      eCtx.shadowBlur = 4;
      eCtx.fillStyle = 'rgba(0, 255, 0, 1.0)';
      eCtx.fillText(title, baseWidth / 2, titleY);

      // BLUE CHANNEL MASK: Subtitle text (delicate glow + crisp core)
      eCtx.font = `500 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      eCtx.shadowColor = 'rgba(0, 0, 255, 0.85)';
      eCtx.shadowBlur = 14;
      eCtx.fillStyle = 'rgba(0, 0, 110, 1.0)';
      eCtx.fillText(subText, baseWidth / 2, subY);

      eCtx.shadowBlur = 3;
      eCtx.fillStyle = 'rgba(0, 0, 255, 1.0)';
      eCtx.fillText(subText, baseWidth / 2, subY);
      eCtx.restore();

      map.needsUpdate = true;
      bumpMap.needsUpdate = true;
      roughnessMap.needsUpdate = true;
      emissiveMap.needsUpdate = true;
      return;
    }

    if (style.styleId === 'linen-olive') {
      // =====================================================================
      // LINNENGELUK BOTANICAL OLIVE-LINEN + CRISP FLOATING WHITE CARD PLAQUE
      // Signature asymmetric leaf silhouette: TL sharp, TR rounded, BR sharp, BL rounded
      // =====================================================================
      aCtx.clearRect(0, 0, baseWidth, baseHeight);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, baseWidth, baseHeight);

      // Matte organic woven-linen relief & anti-glare roughness
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, baseWidth, baseHeight);
      rCtx.fillStyle = '#efefef';
      rCtx.fillRect(0, 0, baseWidth, baseHeight);

      const pad = 20;
      const pillW = baseWidth - pad * 2;
      const pillH = baseHeight - pad * 2;
      // Signature diagonal asymmetric leaf corners: [TL sharp, TR rounded, BR sharp, BL rounded]
      const outerRadii: [number, number, number, number] = [18, 112, 18, 112];

      // 1. Matte olive-moss outer panel with subtle architectural daylight gradient & woven linen micro-grain
      aCtx.save();
      aCtx.beginPath();
      aCtx.roundRect(pad, pad, pillW, pillH, outerRadii);
      aCtx.clip();

      const oliveGrad = aCtx.createLinearGradient(pad, pad, pad + pillW * 0.45, pad + pillH);
      oliveGrad.addColorStop(0.0, shiftHexLuminance(style.bgHex, 0.08));
      oliveGrad.addColorStop(0.45, style.bgHex);
      oliveGrad.addColorStop(1.0, shiftHexLuminance(style.bgHex, -0.14));
      aCtx.fillStyle = oliveGrad;
      aCtx.fillRect(pad, pad, pillW, pillH);

      // Fine natural woven linen cross-weave texture across the olive frame
      for (let y = pad; y < pad + pillH; y += 4) {
        const n = hash2d(y * 2.17, 11.3);
        const alpha = 0.012 + n * 0.018;
        aCtx.fillStyle = n > 0.5 ? `rgba(255,250,242,${alpha})` : `rgba(18,24,14,${alpha * 1.2})`;
        aCtx.fillRect(pad, y, pillW, 1.8);

        const bVal = Math.round(128 + (n - 0.5) * 16);
        bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bCtx.fillRect(pad, y, pillW, 4);
      }
      for (let x = pad; x < pad + pillW; x += 6) {
        const n = hash2d(x * 1.61, 31.9);
        const alpha = 0.008 + n * 0.012;
        aCtx.fillStyle = n > 0.5 ? `rgba(255,250,242,${alpha})` : `rgba(18,24,14,${alpha})`;
        aCtx.fillRect(x, pad, 2, pillH);
      }

      // Delicate upper-left milled edge catchlight & subtle bottom depth vignette on olive border
      const outerLipGrad = aCtx.createLinearGradient(pad, pad, pad + pillW * 0.4, pad + pillH);
      outerLipGrad.addColorStop(0.0, 'rgba(255, 250, 240, 0.24)');
      outerLipGrad.addColorStop(0.42, 'rgba(255, 250, 240, 0.04)');
      outerLipGrad.addColorStop(1.0, 'rgba(18, 24, 14, 0.34)');
      aCtx.strokeStyle = outerLipGrad;
      aCtx.lineWidth = 6;
      aCtx.beginPath();
      aCtx.roundRect(pad + 3, pad + 3, pillW - 6, pillH - 6, [15, 109, 15, 109]);
      aCtx.stroke();

      // 2. Floating crisp pure-white inner card (matching exact Linnengeluk asymmetric card geometry!)
      const cardInsetX = 46;
      const cardInsetY = 36;
      const cardX = pad + cardInsetX;
      const cardY = pad + cardInsetY;
      const cardW = pillW - cardInsetX * 2;
      const cardH = pillH - cardInsetY * 2;
      const cardRadii: [number, number, number, number] = [10, 82, 10, 82];

      // Soft natural card elevation shadow cast onto the matte olive panel
      aCtx.save();
      aCtx.shadowColor = 'rgba(20, 28, 16, 0.42)';
      aCtx.shadowBlur = 24;
      aCtx.shadowOffsetX = 4;
      aCtx.shadowOffsetY = 9;
      aCtx.fillStyle = '#ffffff';
      aCtx.beginPath();
      aCtx.roundRect(cardX, cardY, cardW, cardH, cardRadii);
      aCtx.fill();
      aCtx.restore();

      // Crisp clean white-linen card surface with subtle warm editorial top-to-bottom depth
      aCtx.save();
      aCtx.beginPath();
      aCtx.roundRect(cardX, cardY, cardW, cardH, cardRadii);
      aCtx.clip();

      const cardGrad = aCtx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
      cardGrad.addColorStop(0.0, '#ffffff');
      cardGrad.addColorStop(0.75, '#fdfbf8');
      cardGrad.addColorStop(1.0, '#f5f0e8');
      aCtx.fillStyle = cardGrad;
      aCtx.fillRect(cardX, cardY, cardW, cardH);

      // Subtle warm sand-taupe botanical watermark ribbon + 3-leaf clover tucked in the bottom-left curve
      aCtx.save();
      aCtx.translate(cardX + 128, cardY + cardH * 0.52);
      // Soft oatmeal circular botanical emblem badge (echoes the avatar/emblem rhythm in the photo!)
      aCtx.fillStyle = hexToRgba(style.borderHex, 0.2);
      aCtx.beginPath();
      aCtx.arc(0, 0, 58, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.strokeStyle = hexToRgba(style.borderHex, 0.55);
      aCtx.lineWidth = 2.5;
      aCtx.stroke();

      // Minimal 3-leaf Linnengeluk clover flourish in sand-taupe & olive
      const drawCloverLeaf = (angle: number, dist: number, rx: number, ry: number, fill: string) => {
        aCtx.save();
        aCtx.rotate(angle);
        aCtx.translate(0, -dist);
        aCtx.fillStyle = fill;
        aCtx.beginPath();
        aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();
      };
      drawCloverLeaf(-0.88, 17, 13, 19, hexToRgba(style.borderHex, 0.92));
      drawCloverLeaf(0.88, 17, 13, 19, hexToRgba(style.borderHex, 0.92));
      drawCloverLeaf(0, 21, 13, 20, hexToRgba(style.bgHex, 0.88));
      // Flowing curved botanical stem
      aCtx.strokeStyle = hexToRgba(style.bgHex, 0.82);
      aCtx.lineWidth = 4.2;
      aCtx.lineCap = 'round';
      aCtx.beginPath();
      aCtx.moveTo(0, 4);
      aCtx.quadraticCurveTo(3, 22, -9, 32);
      aCtx.stroke();
      aCtx.restore();

      // Subtle warm sand-taupe inner hairline border around the white card
      aCtx.strokeStyle = hexToRgba(style.borderHex, 0.48);
      aCtx.lineWidth = 3;
      aCtx.beginPath();
      aCtx.roundRect(cardX + 1.5, cardY + 1.5, cardW - 3, cardH - 3, [9, 80, 9, 80]);
      aCtx.stroke();

      aCtx.restore(); // end white card clip
      aCtx.restore(); // end outer olive silhouette clip

      // Subtle raised relief for the floating white card in bumpMap & smooth matte paper roughness
      bCtx.save();
      bCtx.fillStyle = '#9c9c9c';
      bCtx.beginPath();
      bCtx.roundRect(cardX, cardY, cardW, cardH, cardRadii);
      bCtx.fill();
      bCtx.strokeStyle = '#c0c0c0';
      bCtx.lineWidth = 6;
      bCtx.stroke();
      bCtx.restore();

      rCtx.save();
      rCtx.fillStyle = '#dcdcdc';
      rCtx.beginPath();
      rCtx.roundRect(cardX, cardY, cardW, cardH, cardRadii);
      rCtx.fill();
      rCtx.restore();

      // 3. Crisp dark-olive editorial typography centered cleanly inside the white card
      const fontSize = title.length > 26 ? 82 : title.length > 20 ? 94 : 106;
      const subFontSize = subText.length > 34 ? 40 : 46;
      const textCenterX = cardX + cardW * 0.525;
      const titleY = cardY + cardH * 0.37;
      const dividerY = cardY + cardH * 0.56;
      const subY = cardY + cardH * 0.72;

      aCtx.save();
      aCtx.textAlign = 'center';
      aCtx.textBaseline = 'middle';

      // Crisp primary folder title
      aCtx.font = `600 ${fontSize}px ${fontStack}`;
      aCtx.fillStyle = style.titleHex;
      aCtx.fillText(title, textCenterX, titleY);

      // Refined warm sand-taupe editorial hairline rule between title & subtitle
      aCtx.fillStyle = hexToRgba(style.borderHex, 0.75);
      aCtx.fillRect(textCenterX - 96, dividerY - 1.5, 192, 3);

      // Muted sage-olive metadata subtitle
      aCtx.font = `600 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      aCtx.fillStyle = style.subtitleHex;
      aCtx.fillText(subText, textCenterX, subY);
      aCtx.restore();

      // Subtle gentle self-illuminated daylight bounce strictly inside the silhouette so the white card stays crisp & never muddy
      eCtx.setTransform(1, 0, 0, 1, 0, 0);
      eCtx.clearRect(0, 0, width, height);
      eCtx.globalAlpha = 0.24;
      eCtx.drawImage(albedoCanvas, 0, 0);
      eCtx.globalAlpha = 1;

      map.needsUpdate = true;
      bumpMap.needsUpdate = true;
      roughnessMap.needsUpdate = true;
      emissiveMap.needsUpdate = true;
      return;
    }

    // =====================================================================
    // CLASSIC MUSEUM BRASS PLAQUE (Original anodized obsidian + brass frame)
    // =====================================================================
    const grad = aCtx.createLinearGradient(0, 0, baseWidth, baseHeight);
    grad.addColorStop(0, shiftHexLuminance(style.bgHex, -0.18));
    grad.addColorStop(0.5, shiftHexLuminance(style.bgHex, 0.06));
    grad.addColorStop(1, shiftHexLuminance(style.bgHex, -0.2));
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, baseWidth, baseHeight);

    const vig = aCtx.createLinearGradient(0, 0, 0, baseHeight);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0.26)');
    vig.addColorStop(0.11, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.9, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    aCtx.fillStyle = vig;
    aCtx.fillRect(0, 0, baseWidth, baseHeight);

    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, 0, baseWidth, baseHeight);

    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, baseWidth, baseHeight);

    for (let y = 0; y < baseHeight; y += 4) {
      const streak = hash2d(y * 1.7, 13.7);
      const alpha = 0.012 + streak * 0.02;
      aCtx.fillStyle =
        streak > 0.5 ? `rgba(255, 255, 255, ${alpha})` : `rgba(0, 0, 0, ${alpha * 1.25})`;
      aCtx.fillRect(0, y, baseWidth, 2);

      const bShade = Math.floor(128 + (streak - 0.5) * 12);
      bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bCtx.fillRect(0, y, baseWidth, 4);
    }

    const drawFrame = (ctx: CanvasRenderingContext2D, stroke: string, lineWidth: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.strokeRect(42, 32, baseWidth - 84, baseHeight - 64);
    };
    drawFrame(aCtx, hexToRgba(style.borderHex, 0.78), 4);
    drawFrame(bCtx, '#bcbcbc', 4);
    drawFrame(rCtx, '#6a6a6a', 4);

    aCtx.fillStyle = hexToRgba(style.borderHex, 0.62);
    aCtx.fillRect(baseWidth / 2 - 120, 250, 240, 3);

    const fontSize = title.length > 26 ? 92 : title.length > 20 ? 104 : 116;
    const subFontSize = subText.length > 34 ? 50 : 60;

    const drawText = (
      ctx: CanvasRenderingContext2D,
      mainFill: string,
      subFill: string,
      shadow?: boolean,
    ) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (shadow) {
        ctx.font = `600 ${fontSize}px ${fontStack}`;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        ctx.fillText(title, baseWidth / 2, 168);

        ctx.font = `700 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
        ctx.fillText(subText, baseWidth / 2, 342);
      }

      ctx.font = `600 ${fontSize}px ${fontStack}`;
      ctx.fillStyle = mainFill;
      ctx.fillText(title, baseWidth / 2, 162);

      ctx.font = `700 ${subFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = subFill;
      ctx.fillText(subText, baseWidth / 2, 336);
    };

    drawText(aCtx, style.titleHex, style.subtitleHex, true);
    drawText(bCtx, '#dcdcdc', '#cccccc', false);
    drawText(rCtx, '#727272', '#7a7a7a', false);

    // Classic mode keeps soft uniform emissive readability matching original albedo
    eCtx.setTransform(1, 0, 0, 1, 0, 0);
    eCtx.clearRect(0, 0, width, height);
    eCtx.globalAlpha = 0.22;
    eCtx.drawImage(albedoCanvas, 0, 0);
    eCtx.globalAlpha = 1;

    map.needsUpdate = true;
    bumpMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
    emissiveMap.needsUpdate = true;
  };

  renderPlaque();

  return {
    map,
    bumpMap,
    roughnessMap,
    emissiveMap,
    updateTitle: (title: string, subtitle: string) => {
      curTitle = title;
      curSubtitle = subtitle;
      renderPlaque();
    },
    updateStyle: (style: PlaqueStyleOptions) => {
      curStyle = { ...style };
      renderPlaque();
    },
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
      emissiveMap.dispose();
    },
  };
}
