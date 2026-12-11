import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { FolderDocument } from '../data/folders';
import {
  DEFAULT_SHOWROOM_THEME,
  shiftHexLuminance,
  type PlankGrooveStyle,
  type ShowroomTheme,
  type WoodTextureId,
} from '../types/theme';
import {
  computeAdaptiveWebGLConfig,
  computeFolderSlotTargets,
  createInitialFolderPhysics,
  createInitialSlotAssignment,
  smootherstep,
  stepFolderPhysics,
  swapActiveSlotAssignment,
  triggerFolderSelectPhysics,
  type FolderFootprint,
  type FolderPhysicsState,
} from '../utils/folderPhysics';
import { createFolderCoverTexture, refreshFolderCoverTexture } from '../utils/brochureRenderer';
import {
  createBrassPlaqueTextures,
  createContactShadowTexture,
  createOakPbrTextures,
  createPaperBlockEdgeTexture,
  createPlaquePocketShadowTexture,
  createShowroomWallTextures,
  type BrassPlaqueTextures,
  type OakTextureSet,
  type ShowroomWallTextures,
} from '../utils/pbrTextures';

export interface BrochureScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type TriggerOpen3DFn = (
  folderIndex: number,
  onReadyToCrossfade: () => void,
  onComplete: () => void,
) => void;

export interface HomeFolders3DSceneProps {
  folders: FolderDocument[];
  activeIndex: number;
  theme?: ShowroomTheme;
  onSelectFolder: (index: number) => void;
  onOpenFolder: (index: number) => void;
  onHoverChange?: (index: number | null) => void;
  triggerOpenRef?: MutableRefObject<TriggerOpen3DFn | null>;
}

interface DeformablePart {
  geom: THREE.BufferGeometry;
  basePos: Float32Array;
  offsetX: number;
  offsetY: number;
}

interface FolderRig {
  index: number;
  id: string;
  rigW: number;
  rigH: number;
  rigThick: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  coverTex: THREE.CanvasTexture;
  aoShadowMesh: THREE.Mesh;
  aoShadowMat: THREE.MeshBasicMaterial;
  castShadowMesh: THREE.Mesh;
  castShadowMat: THREE.MeshBasicMaterial;
  stackShadowMesh: THREE.Mesh;
  stackShadowMat: THREE.MeshBasicMaterial;
  deformParts: DeformablePart[];
  staples: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number }>;
  appliedBend: number;
  appliedBendSide: number;
}

const FOLDER_WIDTH = 1.44;
const FOLDER_HEIGHT = 2.04;
// Sleek glossy printed brochure thickness (real magazine/folder feel — NOT a thick hardcover book!)
const FOLDER_THICKNESS = 0.02;
const TABLE_TOP_Y = 0;
// Strict physical clearance above tabletop oak/veneer/wall-AO/shadow planes so NO table shadow ever slices into resting folders!
const FOLDER_FLOOR_Y = TABLE_TOP_Y + 0.0062;

// Unified calm architectural key-light vector (upper-left) -> consistent soft shadows
const KEY_LIGHT_POS = { x: -3.8, y: 5.2, z: 2.0 };
const SHADOW_PROJ_X = -KEY_LIGHT_POS.x / KEY_LIGHT_POS.y;
const SHADOW_PROJ_Z = -KEY_LIGHT_POS.z / KEY_LIGHT_POS.y;

/**
 * Evaluates flexible coated-paper outer-edge bend displacement.
 * - Inner half tucked beneath the center folder (`rawE <= 0.08`) has ZERO lift (stays dead-flat, zero clipping!).
 * - Exposed outer half (`rawE > 0.08`) curves smoothly upward with a subtle front-corner curl like a real printed brochure.
 */
function evalBrochureBend(
  worldLocalX: number,
  worldLocalZ: number,
  bend: number,
  bendSide: number,
  rigW = FOLDER_WIDTH,
  rigH = FOLDER_HEIGHT,
): { dx: number; dy: number; slopeZ: number } {
  if (Math.abs(bend) < 0.0005 || bendSide === 0) {
    return { dx: 0, dy: 0, slopeZ: 0 };
  }
  const halfW = rigW * 0.5;
  const rawE = (bendSide < 0 ? -worldLocalX : worldLocalX) / halfW;
  if (rawE <= 0.08) {
    return { dx: 0, dy: 0, slopeZ: 0 };
  }
  const u = Math.min(1, (rawE - 0.08) / 0.92);
  const curve = u * u * (1.25 - 0.25 * u);
  const dCurveDu = u * (2.5 - 0.75 * u);
  const zNorm = Math.max(0, Math.min(1, (worldLocalZ + rigH * 0.5) / rigH));
  const frontBias = 0.72 + 0.44 * zNorm;
  const maxLift = 0.165;
  const dy = bend * curve * frontBias * maxLift;
  const dx = -bendSide * bend * u * u * 0.015;
  const duDx = bendSide / (halfW * 0.92);
  const slopeZ = Math.atan(bend * dCurveDu * duDx * frontBias * maxLift);
  return { dx, dy, slopeZ };
}

function applyBrochureBend(rig: FolderRig, bend: number, bendSide: number) {
  if (
    Math.abs(bend - rig.appliedBend) < 0.0012 &&
    (Math.abs(bend) < 0.0012 || bendSide === rig.appliedBendSide)
  ) {
    return;
  }
  rig.appliedBend = bend;
  rig.appliedBendSide = bendSide;

  for (let p = 0; p < rig.deformParts.length; p++) {
    const part = rig.deformParts[p];
    const pos = part.geom.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const base = part.basePos;
    const offX = part.offsetX;

    if (Math.abs(bend) < 0.0012) {
      arr.set(base);
    } else {
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const bz = base[i + 2];
        const { dx, dy } = evalBrochureBend(bx + offX, bz, bend, bendSide, rig.rigW, rig.rigH);
        arr[i] = bx + dx;
        arr[i + 1] = by + dy;
        arr[i + 2] = bz;
      }
    }
    pos.needsUpdate = true;
    part.geom.computeVertexNormals();
  }

  for (let s = 0; s < rig.staples.length; s++) {
    const st = rig.staples[s];
    const { dx, dy, slopeZ } = evalBrochureBend(
      st.baseX,
      st.baseZ,
      bend,
      bendSide,
      rig.rigW,
      rig.rigH,
    );
    st.mesh.position.set(st.baseX + dx, st.baseY + dy, st.baseZ);
    st.mesh.rotation.z = slopeZ;
  }
}

/**
 * Flush subdivided glossy brochure front cover geometry (supports smooth vertex bend along X & Z).
 */
function createFlushCoverGeometry(width: number, height: number): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 18, 12);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const u = (x + width / 2) / width;
    const arch = Math.sin(u * Math.PI) * 0.0014;
    pos.setY(i, arch);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a single solid architectural oak plank with real 3D 45-degree V-groove chamfers
 * along its seams (so the grooves physically catch directional & rim light!).
 *
 * For the front-most plank (`isFrontPlank = true`), sculpts a broad, unmistakable 44-segment
 * ROUNDED WATERFALL-BULLNOSE FRONT EDGE (`R = 0.42`) curving generously from the flat tabletop
 * downward toward the camera and rolling cleanly underneath — with analytical cylindrical normals!
 */
function createSolidOakPlankGeometry(
  width: number,
  depth: number,
  thickness: number,
  isFrontPlank: boolean,
  bullnoseRadius: number,
  uvOffsetU: number,
  uvOffsetV: number,
): THREE.BufferGeometry {
  const halfD = depth / 2;
  const seamChamfer = 0.014;

  const shape = new THREE.Shape();
  if (isFrontPlank) {
    // Broad sculpted rounded waterfall-bullnose front edge curving gracefully toward the camera
    const arcCenterZ = halfD - bullnoseRadius;
    const arcCenterY = -bullnoseRadius;
    const arcSegments = 44;
    const maxAngle = Math.PI * 0.64; // Rolls smoothly from top (0°) -> front (90°) -> tucked underside (115°)

    shape.moveTo(-halfD, -thickness);
    const tuckZ = arcCenterZ + bullnoseRadius * Math.sin(maxAngle);
    const tuckY = Math.max(-thickness, arcCenterY + bullnoseRadius * Math.cos(maxAngle));
    shape.lineTo(tuckZ - 0.06, -thickness);
    shape.lineTo(tuckZ, tuckY);

    for (let i = arcSegments - 1; i >= 0; i--) {
      const theta = (i / arcSegments) * maxAngle;
      const pz = arcCenterZ + bullnoseRadius * Math.sin(theta);
      const py = arcCenterY + bullnoseRadius * Math.cos(theta);
      shape.lineTo(pz, py);
    }

    shape.lineTo(-halfD + seamChamfer, 0);
    shape.lineTo(-halfD, -seamChamfer);
    shape.closePath();
  } else {
    shape.moveTo(-halfD, -thickness);
    shape.lineTo(halfD, -thickness);
    shape.lineTo(halfD, -seamChamfer);
    shape.lineTo(halfD - seamChamfer, 0);
    shape.lineTo(-halfD + seamChamfer, 0);
    shape.lineTo(-halfD, -seamChamfer);
    shape.closePath();
  }

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });

  extrude.translate(0, 0, -width / 2);
  extrude.rotateY(-Math.PI / 2);
  extrude.computeVertexNormals();

  // Assign continuous arc-length UVs + smooth analytical cylindrical normals across the rounded bullnose!
  const pos = extrude.attributes.position;
  const norm = extrude.attributes.normal;
  const uv = extrude.attributes.uv;
  const arcCenterZ = halfD - bullnoseRadius;
  const arcCenterY = -bullnoseRadius;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);

    const u = ((px + width / 2) / width) * 1.65 + uvOffsetU;

    if (isFrontPlank && pz >= arcCenterZ - 0.002 && py > -thickness + 0.015) {
      const dz = pz - arcCenterZ;
      const dy = py - arcCenterY;
      const dist = Math.hypot(dz, dy);
      if (Math.abs(dist - bullnoseRadius) < 0.025 && Math.abs(norm.getX(i)) < 0.5) {
        const theta = Math.atan2(dz, dy); // 0 at flat top, pi/2 facing front camera
        norm.setXYZ(i, 0, Math.cos(theta), Math.sin(theta));
        const arcLen = theta * bullnoseRadius;
        const flatTopLen = Math.max(0, halfD - bullnoseRadius) + halfD;
        const v = ((flatTopLen + arcLen) / depth) * 0.3 + uvOffsetV;
        uv.setXY(i, u, v);
        continue;
      }
    }

    const ny = Math.abs(norm.getY(i));
    if (ny > 0.72) {
      const v = ((pz + halfD) / depth) * 0.25 + uvOffsetV;
      uv.setXY(i, u, v);
    } else {
      const v = uvOffsetV + Math.abs(py) * 0.6;
      uv.setXY(i, u, v);
    }
  }

  norm.needsUpdate = true;
  uv.needsUpdate = true;
  return extrude;
}

/**
 * Builds a smooth curved cylindrical-arc sheet hugging the rounded oak bullnose surface.
 */
function createCurvedArcFaceGeometry(
  width: number,
  radius: number,
  thetaStart: number,
  thetaEnd: number,
  arcSegments = 44,
  widthSegments = 8,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const cols = widthSegments + 1;
  const rows = arcSegments + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  let pIdx = 0;
  let uvIdx = 0;

  for (let r = 0; r <= arcSegments; r++) {
    const tNorm = r / arcSegments;
    const theta = thetaStart + (thetaEnd - thetaStart) * tNorm;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const y = radius * cosT;
    const z = radius * sinT;
    const v = 1 - tNorm;

    for (let c = 0; c <= widthSegments; c++) {
      const u = c / widthSegments;
      const x = (u - 0.5) * width;

      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = z;

      normals[pIdx] = 0;
      normals[pIdx + 1] = cosT;
      normals[pIdx + 2] = sinT;
      pIdx += 3;

      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = v;
      uvIdx += 2;
    }
  }

  for (let r = 0; r < arcSegments; r++) {
    for (let c = 0; c < widthSegments; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const cIdx = (r + 1) * cols + c;
      const d = cIdx + 1;
      indices.push(a, cIdx, b, b, cIdx, d);
    }
  }

  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Builds a solid 3D curved cylindrical-arc bezel with smooth curved outer & inner surfaces.
 */
function createCurvedSolidBezelGeometry(
  width: number,
  innerRadius: number,
  outerRadius: number,
  thetaStart: number,
  thetaEnd: number,
  arcSegments = 44,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();

  for (let i = 0; i <= arcSegments; i++) {
    const theta = thetaStart + ((thetaEnd - thetaStart) * i) / arcSegments;
    const z = outerRadius * Math.sin(theta);
    const y = outerRadius * Math.cos(theta);
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  for (let i = arcSegments; i >= 0; i--) {
    const theta = thetaStart + ((thetaEnd - thetaStart) * i) / arcSegments;
    const z = innerRadius * Math.sin(theta);
    const y = innerRadius * Math.cos(theta);
    shape.lineTo(z, y);
  }
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });
  extrude.translate(0, 0, -width / 2);
  extrude.rotateY(-Math.PI / 2);
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Builds a real solid CNC-machined 3D curved rounded-pill housing with a 45-degree beveled
 * outer chamfer that wraps seamlessly around the R = 0.42 oak waterfall bullnose.
 * Gives genuine 3D physical thickness, specular rim catchlights, and grounded shadow depth.
 */
function createCurvedRoundedPillHousingGeometry(
  pillWidth: number,
  innerRadius: number,
  outerRadius: number,
  thetaStart: number,
  thetaEnd: number,
  cornerRadius: number | [number, number, number, number],
  cornerSegments = 14,
): THREE.BufferGeometry {
  const thetaMid = (thetaStart + thetaEnd) * 0.5;
  const arcHalfH = ((thetaEnd - thetaStart) * 0.5) * outerRadius;
  const halfW = pillWidth * 0.5;
  const radiiTuple: [number, number, number, number] = Array.isArray(cornerRadius)
    ? cornerRadius
    : [cornerRadius, cornerRadius, cornerRadius, cornerRadius];

  // Build 2D contour points in tangent (x, arcY) space supporting both uniform pill and
  // diagonal asymmetric leaf silhouettes ([rTR, rTL, rBL, rBR]) with dense edge subdivision.
  const buildRing = (margin: number, r: number): Array<[number, number, number]> => {
    const hw = halfW + margin;
    const hh = arcHalfH + margin;
    const clampR = (raw: number) => Math.max(0.002, Math.min(raw + margin, hw - 0.002, hh - 0.002));
    const rTR = clampR(radiiTuple[0]);
    const rTL = clampR(radiiTuple[1]);
    const rBL = clampR(radiiTuple[2]);
    const rBR = clampR(radiiTuple[3]);

    const corners: Array<[number, number, number, number, number]> = [
      [hw - rTR, hh - rTR, 0, Math.PI * 0.5, rTR],
      [-(hw - rTL), hh - rTL, Math.PI * 0.5, Math.PI, rTL],
      [-(hw - rBL), -(hh - rBL), Math.PI, Math.PI * 1.5, rBL],
      [hw - rBR, -(hh - rBR), Math.PI * 1.5, Math.PI * 2, rBR],
    ];
    const pts2D: Array<[number, number]> = [];
    for (let c = 0; c < 4; c++) {
      const [cx, cy, a0, a1, cr] = corners[c];
      for (let s = 0; s <= cornerSegments; s++) {
        const ang = a0 + ((a1 - a0) * s) / cornerSegments;
        pts2D.push([cx + Math.cos(ang) * cr, cy + Math.sin(ang) * cr]);
      }
      // Subdivide straight segment between this corner's end and the next corner's start
      const [ncx, ncy, na0, , ncr] = corners[(c + 1) % 4];
      const pEnd = pts2D[pts2D.length - 1];
      const nStart: [number, number] = [ncx + Math.cos(na0) * ncr, ncy + Math.sin(na0) * ncr];
      const edgeSegs = c % 2 === 0 ? 12 : 4;
      for (let e = 1; e < edgeSegs; e++) {
        const t = e / edgeSegs;
        pts2D.push([pEnd[0] + (nStart[0] - pEnd[0]) * t, pEnd[1] + (nStart[1] - pEnd[1]) * t]);
      }
    }

    return pts2D.map(([px, arcS]) => {
      const theta = thetaMid - arcS / outerRadius;
      return [px, r * Math.cos(theta), r * Math.sin(theta)] as [number, number, number];
    });
  };

  // 3 concentric sculpted radial profiles: recessed oak seat -> vertical wall -> machined 45deg chamfer lip
  const ringBase = buildRing(0.011, innerRadius);
  const ringShoulder = buildRing(0.011, outerRadius - 0.0032);
  const ringLip = buildRing(0.0015, outerRadius);
  const ringInner = buildRing(-0.008, outerRadius - 0.0032);

  const rings = [ringBase, ringShoulder, ringLip, ringInner];
  const n = ringBase.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    for (let i = 0; i < n; i++) {
      const p = rings[r][i];
      positions.push(p[0], p[1], p[2]);
    }
  }

  // Connect adjacent rings into watertight smooth beveled 3D sidewalls & chamfer (outward CCW winding)
  for (let r = 0; r < rings.length - 1; r++) {
    const rowA = r * n;
    const rowB = (r + 1) * n;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const a = rowA + i;
      const b = rowA + next;
      const c = rowB + i;
      const d = rowB + next;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Solid recessed interior cap strictly behind the faceplate so there is zero poke-through or hollow gap
  const centerIdx = rings.length * n;
  const capR = outerRadius - 0.0038;
  positions.push(0, capR * Math.cos(thetaMid), capR * Math.sin(thetaMid));
  const innerRow = (rings.length - 1) * n;
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(innerRow + i, innerRow + next, centerIdx);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function HomeFolders3DScene({
  folders,
  activeIndex,
  theme = DEFAULT_SHOWROOM_THEME,
  onSelectFolder,
  onOpenFolder,
  onHoverChange,
  triggerOpenRef,
}: HomeFolders3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isSceneReady, setIsSceneReady] = useState(false);

  const callbacksRef = useRef({ onSelectFolder, onOpenFolder, onHoverChange });
  callbacksRef.current = { onSelectFolder, onOpenFolder, onHoverChange };

  const themeRef = useRef<ShowroomTheme>(theme);
  themeRef.current = theme;

  const activeIndexRef = useRef(activeIndex);
  const hoveredIndexRef = useRef<number | null>(null);

  const liveSceneRef = useRef<{
    scene: THREE.Scene;
    oakTextures: OakTextureSet;
    oakPlankMaterials: THREE.MeshPhysicalMaterial[];
    plankEntries: Array<{ mesh: THREE.Mesh; baseZ: number; isFront: boolean }>;
    seamBridgeMesh: THREE.Mesh;
    seamBridgeMat: THREE.MeshPhysicalMaterial;
    coreMat: THREE.MeshStandardMaterial;
    wallTextures: ShowroomWallTextures;
    skirtMat: THREE.MeshStandardMaterial;
    revealMat: THREE.MeshStandardMaterial;
    bezelMesh: THREE.Mesh;
    bezelMat: THREE.MeshPhysicalMaterial;
    minimalHousingMesh: THREE.Mesh;
    minimalHousingMat: THREE.MeshPhysicalMaterial;
    linenHousingMesh: THREE.Mesh;
    linenHousingMat: THREE.MeshPhysicalMaterial;
    pocketShadowMat: THREE.MeshBasicMaterial;
    pocketShadowRoundedTex: THREE.CanvasTexture;
    pocketShadowLinenTex: THREE.CanvasTexture;
    pocketShadowClassicTex: THREE.CanvasTexture;
    plateFaceMat: THREE.MeshStandardMaterial;
    plaqueShaderUniforms: {
      uTime: { value: number };
      uIsLedMinimal: { value: number };
      uLedColorA: { value: THREE.Color };
      uLedColorB: { value: THREE.Color };
    };
    pinMat: THREE.MeshStandardMaterial;
    pinGroup: THREE.Group;
    ledGlowMesh: THREE.Mesh;
    plaqueTextures: BrassPlaqueTextures;
    hemiLight: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    gallerySpot: THREE.SpotLight;
    bullnoseGrazeLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    softbox: THREE.RectAreaLight | null;
    applyTableMaterialAndGrooves: (
      woodTexture: WoodTextureId,
      grooveStyle: PlankGrooveStyle,
      grooveColor: string,
      tableTint: string,
    ) => void;
  } | null>(null);

  // Persistent physical resting slot map so untouched folders NEVER shuffle randomly,
  // and deselecting puts the outgoing folder right back into its exact original spot!
  const slotAssignmentRef = useRef<Record<string, number>>(
    createInitialSlotAssignment(
      folders.map((f) => f.id),
      activeIndex,
    ),
  );
  const physicsStatesRef = useRef<FolderPhysicsState[]>(
    createInitialFolderPhysics(
      folders.map((f) => f.id),
      activeIndex,
      FOLDER_THICKNESS,
      slotAssignmentRef.current,
    ),
  );
  const plaqueTexturesRef = useRef<BrassPlaqueTextures | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const currentIds = physicsStatesRef.current.map((s) => s.id).join('|');
    const nextIds = folders.map((f) => f.id).join('|');
    if (currentIds !== nextIds) {
      slotAssignmentRef.current = createInitialSlotAssignment(
        folders.map((f) => f.id),
        activeIndex,
      );
      physicsStatesRef.current = createInitialFolderPhysics(
        folders.map((f) => f.id),
        activeIndex,
        FOLDER_THICKNESS,
        slotAssignmentRef.current,
      );
    }
  }, [folders, activeIndex]);

  useEffect(() => {
    const prev = activeIndexRef.current;
    activeIndexRef.current = activeIndex;
    const activeFolder = folders[activeIndex];

    if (prev !== activeIndex && activeFolder) {
      // Swap ONLY the selected folder with the previous center folder (original spots preserved!)
      slotAssignmentRef.current = swapActiveSlotAssignment(
        slotAssignmentRef.current,
        folders.map((f) => f.id),
        activeFolder.id,
      );
      physicsStatesRef.current = triggerFolderSelectPhysics(
        physicsStatesRef.current,
        activeFolder.id,
      );
    }

    if (plaqueTexturesRef.current && activeFolder) {
      plaqueTexturesRef.current.updateTitle(
        activeFolder.title,
        `${activeFolder.edition} · ${activeFolder.pageCount} ${activeFolder.pageCount === 1 ? 'pagina' : "pagina's"}`,
      );
    }

    requestRenderRef.current?.();
  }, [activeIndex, folders]);

  // Live in-place theme customization (ZERO WebGL teardown or flicker!)
  useEffect(() => {
    const live = liveSceneRef.current;
    if (!live) return;

    const wallColor = new THREE.Color(theme.wallColor);
    live.scene.background = wallColor;
    if (live.scene.fog instanceof THREE.Fog) {
      live.scene.fog.color.copy(wallColor);
    }
    live.wallTextures.updateColor(theme.wallColor);

    live.applyTableMaterialAndGrooves(
      theme.woodTexture,
      theme.plankGrooveStyle,
      theme.plankGrooveColor,
      theme.tableTint,
    );

    live.skirtMat.color.set(theme.skirtingColor);
    live.revealMat.color.set(shiftHexLuminance(theme.skirtingColor, -0.45));

    const isLedMinimal = theme.plaqueStyle === 'led-minimal';
    const isLinenOlive = theme.plaqueStyle === 'linen-olive';
    const isClassicBrass = theme.plaqueStyle === 'classic-brass';
    live.bezelMesh.visible = isClassicBrass;
    live.minimalHousingMesh.visible = isLedMinimal;
    live.linenHousingMesh.visible = isLinenOlive;
    live.pinGroup.visible = isClassicBrass;
    live.ledGlowMesh.visible = isLedMinimal;
    live.plaqueShaderUniforms.uIsLedMinimal.value = isLedMinimal ? 1.0 : 0.0;
    live.plaqueShaderUniforms.uLedColorA.value.set(theme.plaqueLedStart);
    live.plaqueShaderUniforms.uLedColorB.value.set(theme.plaqueLedEnd);
    live.minimalHousingMat.color.set(shiftHexLuminance(theme.plaqueBg, 0.08));
    live.linenHousingMat.color.set(shiftHexLuminance(theme.plaqueBg, -0.06));
    live.pocketShadowMat.map = isLedMinimal
      ? live.pocketShadowRoundedTex
      : isLinenOlive
        ? live.pocketShadowLinenTex
        : live.pocketShadowClassicTex;
    live.pocketShadowMat.opacity = isLedMinimal ? 0.82 : isLinenOlive ? 0.64 : 0.68;
    live.pocketShadowMat.needsUpdate = true;

    if (isLedMinimal) {
      live.plateFaceMat.transparent = true;
      live.plateFaceMat.alphaTest = 0.02;
      live.plateFaceMat.depthWrite = false;
      live.plateFaceMat.roughness = 0.94;
      live.plateFaceMat.metalness = 0.04;
      live.plateFaceMat.envMapIntensity = 0.08;
      live.plateFaceMat.emissiveIntensity = 1.0;
      live.plateFaceMat.bumpScale = 0.0026;
    } else if (isLinenOlive) {
      live.plateFaceMat.transparent = true;
      live.plateFaceMat.alphaTest = 0.02;
      live.plateFaceMat.depthWrite = false;
      live.plateFaceMat.roughness = 0.9;
      live.plateFaceMat.metalness = 0.02;
      live.plateFaceMat.envMapIntensity = 0.06;
      live.plateFaceMat.emissiveIntensity = 0.42;
      live.plateFaceMat.bumpScale = 0.0022;
    } else {
      live.bezelMat.color.set(theme.plaqueBorder);
      live.bezelMat.metalness = 0.76;
      live.bezelMat.roughness = 0.36;
      live.bezelMat.envMapIntensity = 0.38;
      live.bezelMat.needsUpdate = true;
      live.plateFaceMat.transparent = false;
      live.plateFaceMat.alphaTest = 0;
      live.plateFaceMat.depthWrite = true;
      live.plateFaceMat.roughness = 0.84;
      live.plateFaceMat.metalness = 0.05;
      live.plateFaceMat.envMapIntensity = 0.06;
      live.plateFaceMat.emissiveIntensity = 0.65;
      live.plateFaceMat.bumpScale = 0.0018;
    }
    live.plateFaceMat.needsUpdate = true;
    live.pinMat.color.set(shiftHexLuminance(theme.plaqueBorder, 0.14));

    live.plaqueTextures.updateStyle({
      styleId: theme.plaqueStyle,
      bgHex: theme.plaqueBg,
      borderHex: theme.plaqueBorder,
      titleHex: theme.plaqueText,
      subtitleHex: theme.plaqueSubText,
      fontId: theme.plaqueFont,
    });

    live.hemiLight.color.set(shiftHexLuminance(theme.lightColor, 0.28));
    live.keyLight.color.set(theme.lightColor);
    live.gallerySpot.color.set(shiftHexLuminance(theme.lightColor, 0.12));
    live.bullnoseGrazeLight.color.set(shiftHexLuminance(theme.lightColor, 0.16));
    live.fillLight.color.set(shiftHexLuminance(theme.lightColor, 0.2));
    live.rimLight.color.set(shiftHexLuminance(theme.lightColor, -0.08));
    if (live.softbox) {
      live.softbox.color.set(shiftHexLuminance(theme.lightColor, 0.1));
    }

    // Re-render plaque once font finishes loading if the user switched fonts
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (liveSceneRef.current === live) {
          live.plaqueTextures.updateStyle({
            styleId: themeRef.current.plaqueStyle,
            bgHex: themeRef.current.plaqueBg,
            borderHex: themeRef.current.plaqueBorder,
            titleHex: themeRef.current.plaqueText,
            subtitleHex: themeRef.current.plaqueSubText,
            fontId: themeRef.current.plaqueFont,
          });
          requestRenderRef.current?.();
        }
      });
    }

    requestRenderRef.current?.();
  }, [theme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) {
        setWebglUnavailable(true);
        return;
      }
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param) ?? '');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    const renderCfg = computeAdaptiveWebGLConfig({
      viewportWidth: width,
      devicePixelRatio: window.devicePixelRatio || 1,
      isSoftwareGl,
    });

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.setPixelRatio(renderCfg.pixelRatio);
    // All brochure, table, wall, and plaque shadows are smooth analytical/contact maps —
    // disabling PCF shadow maps eliminates 100% of moving-light texel crawling & plank self-shadow acne!
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(renderer.domElement);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), renderCfg.anisotropyCap);

    setIsSceneReady(false);
    const initialTheme = themeRef.current;

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(initialTheme.wallColor);
    scene.background = bgColor;
    scene.fog = new THREE.Fog(bgColor, 13.5, 24.0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.25;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Tight near/far clip (0.5..32) gives 5x higher 24-bit depth buffer precision across the tabletop!
    const camera = new THREE.PerspectiveCamera(29, width / height, 0.5, 32);

    // Camera angled slightly lower/more frontal so the BROAD ROUNDED OAK EDGE & CURVED PLAQUE
    // are unmistakably sculpted and visible while keeping all brochures crystal-clear!
    const getBaseCameraPose = (aspect: number) => {
      if (aspect < 0.85) {
        return { pos: new THREE.Vector3(0, 3.2, 6.2), look: new THREE.Vector3(0, -0.2, 0.14) };
      }
      if (aspect < 1.25) {
        return { pos: new THREE.Vector3(0, 2.7, 5.38), look: new THREE.Vector3(0, -0.21, 0.14) };
      }
      return { pos: new THREE.Vector3(0, 2.38, 4.94), look: new THREE.Vector3(0, -0.22, 0.14) };
    };

    let baseCam = getBaseCameraPose(width / height);
    camera.position.copy(baseCam.pos);
    camera.lookAt(baseCam.look);

    // -------------------------------------------------------------------------
    // Warm Sunlit Golden-Beige Gallery Lighting Rig (Carves the Rounded Edge!)
    // -------------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(
      shiftHexLuminance(initialTheme.lightColor, 0.28),
      0x2e1c0c,
      0.34,
    );
    hemiLight.position.set(0, 8, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialTheme.lightColor, 1.36);
    keyLight.position.set(KEY_LIGHT_POS.x, KEY_LIGHT_POS.y, KEY_LIGHT_POS.z);
    keyLight.castShadow = false;
    scene.add(keyLight);

    // Wide soft overhead golden-warm gallery pool light (zero white glare hotspot)
    const gallerySpot = new THREE.SpotLight(
      shiftHexLuminance(initialTheme.lightColor, 0.12),
      2.85,
      16,
      Math.PI / 2.65,
      0.94,
      1.45,
    );
    gallerySpot.position.set(-1.3, 5.4, 1.85);
    gallerySpot.target.position.set(0, -0.05, 0.25);
    scene.add(gallerySpot, gallerySpot.target);

    // Warm golden satin grazing light reflecting smoothly across the broad rounded oak curvature
    const bullnoseGrazeLight = new THREE.DirectionalLight(
      shiftHexLuminance(initialTheme.lightColor, 0.16),
      0.62,
    );
    bullnoseGrazeLight.position.set(0.4, 2.1, 4.8);
    scene.add(bullnoseGrazeLight);

    // Soft warm champagne shadow-side fill (keeps oak & wall reflections naturally golden-warm)
    const fillLight = new THREE.DirectionalLight(
      shiftHexLuminance(initialTheme.lightColor, 0.2),
      0.26,
    );
    fillLight.position.set(4.8, 2.9, 1.6);
    scene.add(fillLight);

    // Warm golden-amber rim light catching the real 3D plank V-grooves & folder spines
    const rimLight = new THREE.DirectionalLight(
      shiftHexLuminance(initialTheme.lightColor, -0.08),
      1.04,
    );
    rimLight.position.set(1.4, 3.1, -4.6);
    scene.add(rimLight);

    let softbox: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softbox = new THREE.RectAreaLight(
        shiftHexLuminance(initialTheme.lightColor, 0.1),
        0.86,
        5.4,
        1.5,
      );
      softbox.position.set(-0.8, 3.8, 2.2);
      softbox.lookAt(0, -0.1, 0.85);
      scene.add(softbox);
    }

    // -------------------------------------------------------------------------
    // Multi-Plank Solid Smoked Oak Table with BROAD ROUNDED WATERFALL BULLNOSE!
    // -------------------------------------------------------------------------
    const disposables: Array<{ dispose: () => void }> = [];

    let requestRenderFn: (() => void) | null = null;
    let oakTextureReady = false;
    let revealDone = false;
    let markReadyIfRendered: (() => void) | null = null;
    const oakTextures = createOakPbrTextures(
      maxAniso,
      () => {
        oakTextureReady = true;
        requestRenderFn?.();
        markReadyIfRendered?.();
      },
      initialTheme.woodTexture,
    );
    disposables.push(oakTextures);

    const tableWidth = 14.8;
    const tableDepth = 3.36;
    const tableThickness = 0.48;
    const bullnoseRadius = 0.42; // Bold, unmistakable sculpted rounded oak front curve!

    const plankCount = 5;
    const seamGap = 0.008;
    // Make the front bullnose plank slightly deeper so its flat top + broad 0.42 curved nose fit naturally
    const frontPlankDepth = 0.84;
    const rearPlankDepth =
      (tableDepth - frontPlankDepth - seamGap * (plankCount - 1)) / (plankCount - 1);
    const plankUvOffsets: Array<[number, number]> = [
      [0.08, 0.04],
      [0.41, 0.26],
      [0.19, 0.52],
      [0.63, 0.74],
      [0.31, 0.14],
    ];

    // Dark recessed shadow sub-core tucked underneath the 3D plank V-grooves (customizable groove color!)
    const coreGeom = new THREE.BoxGeometry(
      tableWidth - 0.12,
      tableThickness - 0.08,
      tableDepth - bullnoseRadius - 0.16,
    );
    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialTheme.plankGrooveColor),
      roughness: 0.95,
      metalness: 0.0,
    });
    const coreMesh = new THREE.Mesh(coreGeom, coreMat);
    coreMesh.position.set(0, TABLE_TOP_Y - tableThickness / 2 - 0.02, -bullnoseRadius * 0.55);
    scene.add(coreMesh);
    disposables.push(coreGeom, coreMat);

    // Soft grounded overhang studio shadow beneath the rounded front lip
    const underShadowCanvas = document.createElement('canvas');
    underShadowCanvas.width = 64;
    underShadowCanvas.height = 256;
    const uCtx = underShadowCanvas.getContext('2d')!;
    const uGrad = uCtx.createLinearGradient(0, 0, 0, 256);
    uGrad.addColorStop(0.0, 'rgba(18, 12, 6, 0.0)');
    uGrad.addColorStop(0.28, 'rgba(18, 12, 6, 0.24)');
    uGrad.addColorStop(0.56, 'rgba(18, 12, 6, 0.14)');
    uGrad.addColorStop(0.84, 'rgba(18, 12, 6, 0.03)');
    uGrad.addColorStop(1.0, 'rgba(18, 12, 6, 0.0)');
    uCtx.fillStyle = uGrad;
    uCtx.fillRect(0, 0, 64, 256);
    const underShadowTex = new THREE.CanvasTexture(underShadowCanvas);
    underShadowTex.colorSpace = THREE.SRGBColorSpace;
    const underShadowGeom = new THREE.PlaneGeometry(tableWidth + 1.2, 1.45);
    underShadowGeom.rotateX(-Math.PI / 2);
    const underShadowMat = new THREE.MeshBasicMaterial({
      map: underShadowTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    const underShadowMesh = new THREE.Mesh(underShadowGeom, underShadowMat);
    underShadowMesh.position.set(0, TABLE_TOP_Y - tableThickness - 0.01, tableDepth / 2 - 0.34);
    scene.add(underShadowMesh);
    disposables.push(underShadowTex, underShadowGeom, underShadowMat);

    // -------------------------------------------------------------------------
    // Realistic Continuous Hand-Troweled Stucco Showroom Wall (Zero Vertical Lines!)
    // -------------------------------------------------------------------------
    const wallTextures = createShowroomWallTextures(maxAniso, initialTheme.wallColor);
    disposables.push(wallTextures);

    const wallZ = -tableDepth / 2 - 0.04;
    const wallGeom = new THREE.PlaneGeometry(18.5, 5.4);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTextures.map,
      bumpMap: wallTextures.bumpMap,
      bumpScale: 0.011,
      roughnessMap: wallTextures.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.08,
    });
    const wallMesh = new THREE.Mesh(wallGeom, wallMat);
    wallMesh.position.set(0, TABLE_TOP_Y + 2.1, wallZ);
    wallMesh.receiveShadow = !isSoftwareGl;
    scene.add(wallMesh);
    disposables.push(wallGeom, wallMat);

    // Customizable architectural skirting & recessed shadow-gap reveal along wall-to-table seam
    const skirtGeom = new THREE.BoxGeometry(18.5, 0.11, 0.055);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialTheme.skirtingColor),
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.16,
    });
    const skirtMesh = new THREE.Mesh(skirtGeom, skirtMat);
    skirtMesh.position.set(0, TABLE_TOP_Y + 0.05, wallZ + 0.026);
    skirtMesh.receiveShadow = !isSoftwareGl;
    scene.add(skirtMesh);

    const revealGeom = new THREE.BoxGeometry(18.5, 0.018, 0.042);
    const revealMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(shiftHexLuminance(initialTheme.skirtingColor, -0.45)),
      roughness: 0.95,
      metalness: 0.0,
    });
    const revealMesh = new THREE.Mesh(revealGeom, revealMat);
    revealMesh.position.set(0, TABLE_TOP_Y + 0.112, wallZ + 0.018);
    scene.add(revealMesh);

    // Soft ambient occlusion shadow gradient along the back tabletop-to-wall junction
    const wallAoCanvas = document.createElement('canvas');
    wallAoCanvas.width = 32;
    wallAoCanvas.height = 128;
    const wAoCtx = wallAoCanvas.getContext('2d')!;
    const wAoGrad = wAoCtx.createLinearGradient(0, 0, 0, 128);
    wAoGrad.addColorStop(0.0, 'rgba(18, 12, 6, 0.34)');
    wAoGrad.addColorStop(0.35, 'rgba(18, 12, 6, 0.12)');
    wAoGrad.addColorStop(1.0, 'rgba(18, 12, 6, 0.0)');
    wAoCtx.fillStyle = wAoGrad;
    wAoCtx.fillRect(0, 0, 32, 128);
    const wallAoTex = new THREE.CanvasTexture(wallAoCanvas);
    wallAoTex.colorSpace = THREE.SRGBColorSpace;
    const wallAoGeom = new THREE.PlaneGeometry(tableWidth, 0.52);
    wallAoGeom.rotateX(-Math.PI / 2);
    const wallAoMat = new THREE.MeshBasicMaterial({
      map: wallAoTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const wallAoMesh = new THREE.Mesh(wallAoGeom, wallAoMat);
    wallAoMesh.position.set(0, TABLE_TOP_Y + 0.0014, -tableDepth / 2 + 0.26);
    wallAoMesh.renderOrder = 1;
    scene.add(wallAoMesh);
    disposables.push(skirtGeom, skirtMat, revealGeom, revealMat, wallAoTex, wallAoGeom, wallAoMat);

    // Build 5 individual real 3D chamfered solid wood planks (front plank has broad rounded bullnose!)
    const oakPlankMaterials: THREE.MeshPhysicalMaterial[] = [];
    const plankEntries: Array<{ mesh: THREE.Mesh; baseZ: number; isFront: boolean }> = [];
    const baseTableColor = new THREE.Color(initialTheme.tableTint);
    let cursorZ = -tableDepth / 2;
    let frontPlankCenterZ = 0;
    for (let p = 0; p < plankCount; p++) {
      const isFrontPlank = p === plankCount - 1;
      const pDepth = isFrontPlank ? frontPlankDepth : rearPlankDepth;
      const plankZ = cursorZ + pDepth / 2;
      if (isFrontPlank) frontPlankCenterZ = plankZ;
      cursorZ += pDepth + seamGap;

      const [offU, offV] = plankUvOffsets[p];
      const plankGeom = createSolidOakPlankGeometry(
        tableWidth,
        pDepth,
        tableThickness,
        isFrontPlank,
        bullnoseRadius,
        offU,
        offV,
      );

      const plankMat = new THREE.MeshPhysicalMaterial({
        color: baseTableColor.clone(),
        map: oakTextures.map,
        normalMap: oakTextures.normalMap,
        normalScale: new THREE.Vector2(renderCfg.oakNormalScale, renderCfg.oakNormalScale),
        roughnessMap: oakTextures.roughnessMap,
        roughness: isFrontPlank ? 0.56 : 0.68,
        metalness: 0.01,
        clearcoat: isFrontPlank ? 0.2 : 0.08,
        clearcoatRoughness: isFrontPlank ? 0.3 : 0.44,
        envMapIntensity: isFrontPlank ? 0.32 : 0.26,
      });
      oakPlankMaterials.push(plankMat);

      const plankMesh = new THREE.Mesh(plankGeom, plankMat);
      plankMesh.position.set(0, TABLE_TOP_Y, plankZ);
      plankMesh.receiveShadow = false;
      plankMesh.castShadow = false;
      scene.add(plankMesh);
      plankEntries.push({ mesh: plankMesh, baseZ: plankZ, isFront: isFrontPlank });
      disposables.push(plankGeom, plankMat);
    }

    // Continuous top-slab veneer bridge shown ONLY when user picks 'seamless' ("Naadloos blad")
    const seamlessSpanZ = frontPlankCenterZ + frontPlankDepth / 2 - bullnoseRadius + 0.01 - -tableDepth / 2;
    const seamBridgeGeom = new THREE.PlaneGeometry(tableWidth, seamlessSpanZ);
    seamBridgeGeom.rotateX(-Math.PI / 2);
    const sbUv = seamBridgeGeom.attributes.uv;
    for (let i = 0; i < sbUv.count; i++) {
      sbUv.setXY(i, sbUv.getX(i) * 1.65 + 0.14, sbUv.getY(i) * 0.92 + 0.04);
    }
    sbUv.needsUpdate = true;
    const seamBridgeMat = new THREE.MeshPhysicalMaterial({
      color: baseTableColor.clone(),
      map: oakTextures.map,
      normalMap: oakTextures.normalMap,
      normalScale: new THREE.Vector2(renderCfg.oakNormalScale, renderCfg.oakNormalScale),
      roughnessMap: oakTextures.roughnessMap,
      roughness: 0.66,
      metalness: 0.01,
      clearcoat: 0.1,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.26,
      polygonOffset: true,
      polygonOffsetFactor: -0.5,
      polygonOffsetUnits: -0.5,
    });
    const seamBridgeMesh = new THREE.Mesh(seamBridgeGeom, seamBridgeMat);
    seamBridgeMesh.position.set(0, TABLE_TOP_Y + 0.0004, -tableDepth / 2 + seamlessSpanZ / 2);
    seamBridgeMesh.receiveShadow = !isSoftwareGl;
    seamBridgeMesh.renderOrder = 0;
    seamBridgeMesh.visible = false;
    scene.add(seamBridgeMesh);
    disposables.push(seamBridgeGeom, seamBridgeMat);

    const applyTableMaterialAndGrooves = (
      woodTexture: WoodTextureId,
      grooveStyle: PlankGrooveStyle,
      grooveColor: string,
      tableTint: string,
    ) => {
      oakTextures.updateWoodStyle(woodTexture);
      coreMat.color.set(grooveColor);

      const isStone = woodTexture === 'travertine-stone';
      const isSeamless = grooveStyle === 'seamless';
      const plankScales = isSeamless
        ? [1.0, 1.0, 1.0, 1.0, 1.0]
        : grooveStyle === 'deep'
          ? [0.94, 1.0, 0.91, 0.985, 0.95]
          : grooveStyle === 'subtle'
            ? [0.985, 1.0, 0.972, 0.994, 0.982]
            : [0.97, 1.0, 0.94, 0.99, 0.96];

      const tint = new THREE.Color(tableTint);
      oakPlankMaterials.forEach((mat, idx) => {
        const isFront = idx === plankCount - 1;
        mat.color.copy(tint).multiplyScalar(plankScales[idx % plankScales.length]);
        mat.roughness = isStone ? (isFront ? 0.5 : 0.6) : isFront ? 0.56 : 0.68;
        mat.clearcoat = isStone ? (isFront ? 0.28 : 0.16) : isFront ? 0.2 : 0.08;
      });
      seamBridgeMat.color.copy(tint);
      seamBridgeMat.roughness = isStone ? 0.58 : 0.66;
      seamBridgeMat.clearcoat = isStone ? 0.16 : 0.1;

      // Physically adjust rear plank groove gap & chamfer reveal while keeping front bullnose + plaque stationary!
      const rearScaleZ =
        grooveStyle === 'deep' ? 0.952 : grooveStyle === 'subtle' ? 1.022 : grooveStyle === 'seamless' ? 1.03 : 1.0;
      const rearShiftStep = grooveStyle === 'deep' ? -0.012 : grooveStyle === 'subtle' ? 0.005 : 0;

      plankEntries.forEach((entry, idx) => {
        if (entry.isFront) {
          entry.mesh.scale.z = 1.0;
          entry.mesh.position.z = entry.baseZ;
        } else {
          entry.mesh.scale.z = rearScaleZ;
          entry.mesh.position.z = entry.baseZ + (3 - idx) * rearShiftStep * 0.35;
        }
      });

      seamBridgeMesh.visible = isSeamless;
    };

    applyTableMaterialAndGrooves(
      initialTheme.woodTexture,
      initialTheme.plankGrooveStyle,
      initialTheme.plankGrooveColor,
      initialTheme.tableTint,
    );

    // -------------------------------------------------------------------------
    // 100%-ON-CURVE Inlaid Nameplate (Strictly inside the rounded front curve!)
    // Supports sleek minimal orange->yellow LED style (default) & classic brass
    // -------------------------------------------------------------------------
    const activeFolder = folders[activeIndexRef.current] ?? folders[0];
    const initialIsLed = initialTheme.plaqueStyle === 'led-minimal';
    const initialIsLinen = initialTheme.plaqueStyle === 'linen-olive';
    const initialIsClassic = initialTheme.plaqueStyle === 'classic-brass';
    const plaqueTextures = createBrassPlaqueTextures(
      activeFolder.title,
      `${activeFolder.edition} · ${activeFolder.pageCount} ${activeFolder.pageCount === 1 ? 'pagina' : "pagina's"}`,
      maxAniso,
      renderCfg.plaqueTextureWidth,
      {
        styleId: initialTheme.plaqueStyle,
        bgHex: initialTheme.plaqueBg,
        borderHex: initialTheme.plaqueBorder,
        titleHex: initialTheme.plaqueText,
        subtitleHex: initialTheme.plaqueSubText,
        fontId: initialTheme.plaqueFont,
      },
    );
    plaqueTexturesRef.current = plaqueTextures;
    disposables.push(plaqueTextures);

    const pocketShadowRoundedTex = createPlaquePocketShadowTexture('rounded');
    const pocketShadowLinenTex = createPlaquePocketShadowTexture('linen-olive');
    const pocketShadowClassicTex = createPlaquePocketShadowTexture('classic');
    disposables.push(pocketShadowRoundedTex, pocketShadowLinenTex, pocketShadowClassicTex);

    // Shared real-time GLSL uniforms driving the flowing customizable LED & text gradient glow
    const plaqueShaderUniforms = {
      uTime: { value: 0 },
      uIsLedMinimal: { value: initialIsLed ? 1.0 : 0.0 },
      uLedColorA: { value: new THREE.Color(initialTheme.plaqueLedStart) },
      uLedColorB: { value: new THREE.Color(initialTheme.plaqueLedEnd) },
    };

    // Exact cylindrical center of the R = 0.42 front oak bullnose curve!
    const bullnoseCenterZ = frontPlankCenterZ + frontPlankDepth / 2 - bullnoseRadius;
    const bullnoseCenterY = TABLE_TOP_Y - bullnoseRadius;

    const plaqueGroup = new THREE.Group();
    plaqueGroup.position.set(0, bullnoseCenterY, bullnoseCenterZ);

    const plaqueW = 1.14;
    // Matched 4.24:1 arc aspect ratio (same as 2048x480 canvas) so rounded pill corners are 100% circular!
    const thetaStart = Math.PI * 0.238;
    const thetaEnd = Math.PI * 0.442;

    // 0. Curved recessed AO & directional drop shadow hugging the milled oak recess
    const pocketShadowGeom = createCurvedArcFaceGeometry(
      plaqueW + 0.18,
      bullnoseRadius + 0.0012,
      thetaStart - 0.044,
      thetaEnd + 0.044,
      36,
      6,
    );
    const pocketShadowMat = new THREE.MeshBasicMaterial({
      map: initialIsLed
        ? pocketShadowRoundedTex
        : initialIsLinen
          ? pocketShadowLinenTex
          : pocketShadowClassicTex,
      transparent: true,
      opacity: initialIsLed ? 0.82 : initialIsLinen ? 0.64 : 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pocketShadowMesh = new THREE.Mesh(pocketShadowGeom, pocketShadowMat);
    pocketShadowMesh.renderOrder = 1;
    plaqueGroup.add(pocketShadowMesh);
    disposables.push(pocketShadowGeom, pocketShadowMat);

    // 0b. Synchronized GPU-animated backlit customizable LED halo peeking around the 3D beveled housing
    const ledGlowGeom = createCurvedArcFaceGeometry(
      plaqueW + 0.24,
      bullnoseRadius + 0.0024,
      thetaStart - 0.056,
      thetaEnd + 0.056,
      40,
      10,
    );
    const ledGlowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: plaqueShaderUniforms.uTime,
        uLedColorA: plaqueShaderUniforms.uLedColorA,
        uLedColorB: plaqueShaderUniforms.uLedColorB,
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uLedColorA;
        uniform vec3 uLedColorB;
        varying vec2 vUv;

        vec3 evalLedGlow(float p, vec3 colA, vec3 colB) {
          float w = 0.5 + 0.5 * sin(p * 6.2831853);
          float w2 = 0.5 + 0.5 * sin(p * 6.2831853 + 1.15);
          // Pure chromatic interpolation (warm orange -> rich amber -> golden yellow, ZERO white wash!)
          vec3 cMid  = mix(colA, colB, 0.52) * 1.05;
          vec3 cPeak = colB * 1.12;
          vec3 col = mix(colA, cMid, smoothstep(0.0, 0.52, w));
          col = mix(col, colB, smoothstep(0.42, 0.86, w));
          col = mix(col, cPeak, smoothstep(0.76, 1.0, w) * 0.45 + smoothstep(0.84, 1.0, w2) * 0.2);
          return col;
        }

        void main() {
          // Exact rounded-pill SDF matching the 3D machined housing proportions
          vec2 p = (vUv - 0.5) * vec2(4.24, 1.0);
          vec2 b = vec2(1.52, 0.145);
          float r = 0.185;
          vec2 q = abs(p) - b;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;

          // Keep interior strictly dark so warm light only spills softly from behind the 3D bezel
          float outerMask = smoothstep(-0.015, 0.018, d);
          float tightAura = exp(-max(d, 0.0) * 18.0) * 0.56;
          float wideSoft  = exp(-max(d, 0.0) * 6.8) * 0.24;
          float edgeFade  = smoothstep(0.32, 0.08, max(d, 0.0));
          float alpha = outerMask * (tightAura + wideSoft) * edgeFade;

          float phase = vUv.x * 0.78 - vUv.y * 0.16 - uTime * 0.24;
          float crest = pow(0.5 + 0.5 * sin((vUv.x * 1.05 - uTime * 0.36) * 6.2831853), 4.0);
          vec3 col = evalLedGlow(phase, uLedColorA, uLedColorB) * (0.88 + crest * 0.28);

          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ledGlowMesh = new THREE.Mesh(ledGlowGeom, ledGlowMat);
    ledGlowMesh.visible = initialIsLed;
    ledGlowMesh.renderOrder = 2;
    plaqueGroup.add(ledGlowMesh);
    disposables.push(ledGlowGeom, ledGlowMat);

    // 1a. Classic satin antique-brass bezel (shown ONLY in classic-brass mode)
    const bezelGeom = createCurvedSolidBezelGeometry(
      plaqueW + 0.024,
      bullnoseRadius - 0.004,
      bullnoseRadius + 0.0096,
      thetaStart - 0.011,
      thetaEnd + 0.011,
      44,
    );
    const bezelMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialTheme.plaqueBorder),
      metalness: 0.76,
      roughness: 0.36,
      envMapIntensity: 0.38,
    });
    const bezelMesh = new THREE.Mesh(bezelGeom, bezelMat);
    bezelMesh.receiveShadow = !isSoftwareGl;
    bezelMesh.renderOrder = 3;
    bezelMesh.visible = initialIsClassic;
    plaqueGroup.add(bezelMesh);
    disposables.push(bezelGeom, bezelMat);

    // 1b. Solid CNC-machined 3D curved beveled rounded-pill dark anodized housing (led-minimal mode)
    const pillPhysW = plaqueW * (2008 / 2048);
    const pillArcH = (thetaEnd - thetaStart) * (bullnoseRadius + 0.0098) * (440 / 480);
    const pillPhysCornerR = pillArcH * (112 / 440);
    const pillThetaMargin = ((thetaEnd - thetaStart) * 20) / 480;
    const minimalHousingGeom = createCurvedRoundedPillHousingGeometry(
      pillPhysW,
      bullnoseRadius - 0.0025,
      bullnoseRadius + 0.0096,
      thetaStart + pillThetaMargin,
      thetaEnd - pillThetaMargin,
      pillPhysCornerR,
      14,
    );
    const minimalHousingMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(shiftHexLuminance(initialTheme.plaqueBg, 0.08)),
      metalness: 0.74,
      roughness: 0.34,
      clearcoat: 0.36,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.54,
    });
    const minimalHousingMesh = new THREE.Mesh(minimalHousingGeom, minimalHousingMat);
    minimalHousingMesh.receiveShadow = !isSoftwareGl;
    minimalHousingMesh.renderOrder = 3;
    minimalHousingMesh.visible = initialIsLed;
    plaqueGroup.add(minimalHousingMesh);
    disposables.push(minimalHousingGeom, minimalHousingMat);

    // 1c. Solid 3D curved diagonal-asymmetric leaf housing in matte olive-linen (linen-olive mode)
    // Corners [rTR rounded, rTL sharp, rBL rounded, rBR sharp] matching exact Linnengeluk card geometry!
    const linenSmallR = pillArcH * (18 / 440);
    const linenHousingGeom = createCurvedRoundedPillHousingGeometry(
      pillPhysW,
      bullnoseRadius - 0.0025,
      bullnoseRadius + 0.0096,
      thetaStart + pillThetaMargin,
      thetaEnd - pillThetaMargin,
      [pillPhysCornerR, linenSmallR, pillPhysCornerR, linenSmallR],
      14,
    );
    const linenHousingMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(shiftHexLuminance(initialTheme.plaqueBg, -0.06)),
      metalness: 0.06,
      roughness: 0.74,
      clearcoat: 0.06,
      clearcoatRoughness: 0.55,
      envMapIntensity: 0.24,
    });
    const linenHousingMesh = new THREE.Mesh(linenHousingGeom, linenHousingMat);
    linenHousingMesh.receiveShadow = !isSoftwareGl;
    linenHousingMesh.renderOrder = 3;
    linenHousingMesh.visible = initialIsLinen;
    plaqueGroup.add(linenHousingMesh);
    disposables.push(linenHousingGeom, linenHousingMat);

    // 2. Curved matte anti-glare sculpted faceplate with GPU-animated customizable LED & text glow
    const curvedFaceGeom = createCurvedArcFaceGeometry(
      plaqueW,
      bullnoseRadius + 0.0108,
      thetaStart,
      thetaEnd,
      44,
      8,
    );
    const plateFaceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plaqueTextures.map,
      transparent: initialIsLed || initialIsLinen,
      alphaTest: initialIsLed || initialIsLinen ? 0.02 : 0,
      depthWrite: initialIsClassic,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      bumpMap: plaqueTextures.bumpMap,
      bumpScale: initialIsLed ? 0.0026 : initialIsLinen ? 0.0022 : 0.0018,
      roughnessMap: plaqueTextures.roughnessMap,
      roughness: initialIsLed ? 0.94 : initialIsLinen ? 0.9 : 0.84,
      metalness: initialIsLed ? 0.04 : initialIsLinen ? 0.02 : 0.05,
      envMapIntensity: initialIsLed ? 0.08 : 0.06,
      emissive: 0xffffff,
      emissiveMap: plaqueTextures.emissiveMap,
      emissiveIntensity: initialIsLed ? 1.0 : initialIsLinen ? 0.42 : 0.65,
    });

    plateFaceMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = plaqueShaderUniforms.uTime;
      shader.uniforms.uIsLedMinimal = plaqueShaderUniforms.uIsLedMinimal;
      shader.uniforms.uLedColorA = plaqueShaderUniforms.uLedColorA;
      shader.uniforms.uLedColorB = plaqueShaderUniforms.uLedColorB;

      shader.vertexShader =
        `varying vec2 vPlaqueUv;\n` +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\n  vPlaqueUv = uv;`,
        );

      shader.fragmentShader =
        `uniform float uTime;\nuniform float uIsLedMinimal;\nuniform vec3 uLedColorA;\nuniform vec3 uLedColorB;\nvarying vec2 vPlaqueUv;\n
vec3 evalLedGradient(float p, vec3 colA, vec3 colB) {
  float w = 0.5 + 0.5 * sin(p * 6.2831853);
  float w2 = 0.5 + 0.5 * sin(p * 6.2831853 + 1.15);
  // Pure saturated orange -> warm amber -> golden yellow wave (ZERO white desaturation under ACES!)
  vec3 cMid  = mix(colA, colB, 0.52) * 1.05;
  vec3 cPeak = colB * 1.12;
  vec3 col = mix(colA, cMid, smoothstep(0.0, 0.52, w));
  col = mix(col, colB, smoothstep(0.42, 0.86, w));
  col = mix(col, cPeak, smoothstep(0.76, 1.0, w) * 0.46 + smoothstep(0.84, 1.0, w2) * 0.2);
  return col;
}\n` +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uIsLedMinimal > 0.5) {
            vec3 mask = totalEmissiveRadiance;

            // Continuously flowing customizable LED gradient waves
            float flowRim  = vPlaqueUv.x * 0.78 - vPlaqueUv.y * 0.16 - uTime * 0.24;
            float flowText = vPlaqueUv.x * 0.68 - vPlaqueUv.y * 0.12 - uTime * 0.21 + 0.14;

            // Smooth traveling luminous shimmer crest across LED rim and illuminated text
            float crestRim  = pow(0.5 + 0.5 * sin((vPlaqueUv.x * 1.05 - uTime * 0.36) * 6.2831853), 4.0);
            float crestText = pow(0.5 + 0.5 * sin((vPlaqueUv.x * 0.92 - uTime * 0.31 + 0.16) * 6.2831853), 4.0);

            vec3 rimGrad  = evalLedGradient(flowRim, uLedColorA, uLedColorB);
            vec3 textGrad = evalLedGradient(flowText, uLedColorA, uLedColorB);
            vec3 subGrad  = evalLedGradient(flowText + 0.18, uLedColorA, uLedColorB);

            float rimCore   = smoothstep(0.32, 0.88, mask.r);
            float titleCore = smoothstep(0.28, 0.84, mask.g);
            float subCore   = smoothstep(0.26, 0.82, mask.b);

            // Chromatic LED perimeter filament kept strictly inside ACES saturation sweet spot (ZERO white core!)
            vec3 rimCol = rimGrad * (0.92 + crestRim * 0.24) * mask.r
                        + mix(uLedColorA, rimGrad, 0.55) * rimCore * (0.26 + crestRim * 0.12);

            // Main folder title: deeply anchored in vibrant orange (uLedColorA) with a flowing warm amber wave
            vec3 titleGrad = mix(uLedColorA, textGrad, 0.42);
            vec3 titleCol = titleGrad * (0.82 + crestText * 0.20) * mask.g
                          + mix(uLedColorA, titleGrad, 0.35) * titleCore * (0.34 + crestText * 0.12);

            // Subtitle text: warm matching flowing orange-amber gradient glow
            vec3 subGradRich = mix(uLedColorA, subGrad, 0.62);
            vec3 subCol = subGradRich * (0.72 + crestText * 0.18) * mask.b
                        + mix(uLedColorA, subGradRich, 0.5) * subCore * 0.28;

            // Subtle real-time light bounce from the glowing LED channel onto the dark inner bevel
            vec2 pUv = (vPlaqueUv - 0.5) * vec2(4.266, 1.0);
            vec2 qBox = abs(pUv) - vec2(1.81, 0.21);
            float sdfPill = length(max(qBox, 0.0)) + min(max(qBox.x, qBox.y), 0.0) - 0.215;
            float innerSpill = exp(-abs(sdfPill) * 24.0) * smoothstep(0.04, -0.02, sdfPill);
            vec3 rimBounce = rimGrad * innerSpill * (0.14 + crestRim * 0.07);

            // Mask emissive cleanly inside opaque pill alpha so ZERO glow bleeds at transparent borders
            float pillAlphaMask = smoothstep(0.05, 0.35, diffuseColor.a);
            totalEmissiveRadiance = (rimCol + titleCol + subCol + rimBounce) * pillAlphaMask;
          }`,
        );
    };
    plateFaceMat.customProgramCacheKey = () => 'led-minimal-animated-plaque-v5';

    const curvedFaceMesh = new THREE.Mesh(curvedFaceGeom, plateFaceMat);
    curvedFaceMesh.receiveShadow = false;
    curvedFaceMesh.renderOrder = 4;
    plaqueGroup.add(curvedFaceMesh);
    disposables.push(curvedFaceGeom, plateFaceMat);

    // 3. Four miniature flush satin-brass corner rivets (shown ONLY in classic-brass mode!)
    const pinGroup = new THREE.Group();
    pinGroup.visible = initialIsClassic;
    const pinGeom = new THREE.CylinderGeometry(0.0085, 0.0085, 0.003, 14);
    const pinMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(shiftHexLuminance(initialTheme.plaqueBorder, 0.14)),
      metalness: 0.86,
      roughness: 0.28,
    });
    const sx = plaqueW / 2 - 0.044;
    const tTop = thetaStart + 0.026;
    const tBot = thetaEnd - 0.026;
    const rivetR = bullnoseRadius + 0.0122;
    const pinSpecs: Array<[number, number]> = [
      [-sx, tTop],
      [sx, tTop],
      [-sx, tBot],
      [sx, tBot],
    ];
    pinSpecs.forEach(([x, theta]) => {
      const pin = new THREE.Mesh(pinGeom, pinMat);
      pin.position.set(x, rivetR * Math.cos(theta), rivetR * Math.sin(theta));
      pin.rotation.x = theta;
      pin.renderOrder = 5;
      pinGroup.add(pin);
    });
    plaqueGroup.add(pinGroup);
    disposables.push(pinGeom, pinMat);
    scene.add(plaqueGroup);

    liveSceneRef.current = {
      scene,
      oakTextures,
      oakPlankMaterials,
      plankEntries,
      seamBridgeMesh,
      seamBridgeMat,
      coreMat,
      wallTextures,
      skirtMat,
      revealMat,
      bezelMesh,
      bezelMat,
      minimalHousingMesh,
      minimalHousingMat,
      linenHousingMesh,
      linenHousingMat,
      pocketShadowMat,
      pocketShadowRoundedTex,
      pocketShadowLinenTex,
      pocketShadowClassicTex,
      plateFaceMat,
      plaqueShaderUniforms,
      pinMat,
      pinGroup,
      ledGlowMesh,
      plaqueTextures,
      hemiLight,
      keyLight,
      gallerySpot,
      bullnoseGrazeLight,
      fillLight,
      rimLight,
      softbox,
      applyTableMaterialAndGrooves,
    };

    // -------------------------------------------------------------------------
    // Slim Flexible Printed 3D Brochures + Flicker-Free Lit Motion Blur Trails
    // -------------------------------------------------------------------------
    const paperEdgeTex = createPaperBlockEdgeTexture(maxAniso);
    const tightAoTex = createContactShadowTexture(true);
    const softCastTex = createContactShadowTexture(false);
    disposables.push(paperEdgeTex, tightAoTex, softCastTex);

    const stapleGeom = new THREE.BoxGeometry(0.006, 0.004, 0.068);
    const stapleMat = new THREE.MeshStandardMaterial({
      color: 0xd0d5d9,
      metalness: 0.92,
      roughness: 0.22,
    });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const paperEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: paperEdgeTex,
      roughness: 0.88,
      metalness: 0.0,
    });
    const paperFlatMat = new THREE.MeshStandardMaterial({
      color: 0xefe9db,
      roughness: 0.9,
      metalness: 0.0,
    });

    disposables.push(stapleGeom, stapleMat, hitMat, paperEdgeMat, paperFlatMat);

    const rigs: FolderRig[] = [];
    const hitMeshes: THREE.Mesh[] = [];

    folders.forEach((folder, idx) => {
      const folderGroup = new THREE.Group();
      folderGroup.userData.folderIndex = idx;

      const aspect = folder.pageAspectRatio ?? 210 / 297;
      const isLandscape = aspect > 1.05;
      const isFlyer = folder.pages.length <= 1;
      const rigW = isLandscape ? 1.88 : FOLDER_WIDTH;
      const rigH = Number((rigW / aspect).toFixed(3));
      const rigThick = isFlyer ? 0.007 : FOLDER_THICKNESS;

      // Strictly non-overlapping vertical sub-layers (ZERO internal Z-fighting even on thin 0.007 flyers!)
      const backThick = isFlyer ? 0.0018 : 0.0024;
      const backCenterY = backThick * 0.5;
      const paperBot = backThick + 0.0006;
      const paperTop = rigThick - 0.0018;
      const paperH = Math.max(0.0016, paperTop - paperBot);
      const paperCenterY = (paperBot + paperTop) * 0.5;
      const coverY = rigThick;

      // Per-rig flexible vertex-deformable brochure geometry sized to each document's true aspect ratio!
      const rigCoverGeom = createFlushCoverGeometry(rigW, rigH);
      const rigPaperBlockGeom = new THREE.BoxGeometry(
        rigW - 0.008,
        paperH,
        rigH - 0.008,
        18,
        1,
        12,
      );
      const rigBackCoverGeom = new THREE.BoxGeometry(rigW, backThick, rigH, 18, 1, 12);
      const rigHitGeom = new THREE.BoxGeometry(rigW + 0.06, FOLDER_THICKNESS + 0.14, rigH + 0.06);
      const rigAoShadowGeom = new THREE.PlaneGeometry(rigW * 1.11, rigH * 1.08);
      rigAoShadowGeom.rotateX(-Math.PI / 2);
      const rigCastShadowGeom = new THREE.PlaneGeometry(rigW * 1.32, rigH * 1.24);
      rigCastShadowGeom.rotateX(-Math.PI / 2);

      const deformParts: DeformablePart[] = [
        {
          geom: rigCoverGeom,
          basePos: new Float32Array(rigCoverGeom.attributes.position.array),
          offsetX: 0,
          offsetY: coverY,
        },
        {
          geom: rigPaperBlockGeom,
          basePos: new Float32Array(rigPaperBlockGeom.attributes.position.array),
          offsetX: isLandscape || isFlyer ? 0 : 0.002,
          offsetY: paperCenterY,
        },
        {
          geom: rigBackCoverGeom,
          basePos: new Float32Array(rigBackCoverGeom.attributes.position.array),
          offsetX: 0,
          offsetY: backCenterY,
        },
      ];

      const coverTex = createFolderCoverTexture(folder, maxAniso, renderCfg.coverTextureWidth);
      coverTex.minFilter = THREE.LinearMipmapLinearFilter;
      coverTex.magFilter = THREE.LinearFilter;
      coverTex.generateMipmaps = true;
      const coverMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: coverTex,
        roughness: 0.58,
        metalness: 0.0,
        clearcoat: 0.06,
        clearcoatRoughness: 0.44,
        envMapIntensity: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const coverMesh = new THREE.Mesh(rigCoverGeom, coverMat);
      coverMesh.position.y = coverY;
      // Brochures use dedicated analytical soft contact/cast shadows below -> disable PCF shadow-map self-shadowing (ZERO acne!)
      coverMesh.castShadow = false;
      coverMesh.receiveShadow = false;
      folderGroup.add(coverMesh);
      disposables.push(
        rigCoverGeom,
        rigPaperBlockGeom,
        rigBackCoverGeom,
        rigHitGeom,
        rigAoShadowGeom,
        rigCastShadowGeom,
        coverTex,
        coverMat,
      );

      const pageBlockMesh = new THREE.Mesh(rigPaperBlockGeom, [
        paperEdgeMat,
        paperFlatMat,
        paperFlatMat,
        paperFlatMat,
        paperEdgeMat,
        paperEdgeMat,
      ]);
      pageBlockMesh.position.set(isLandscape || isFlyer ? 0 : 0.002, paperCenterY, 0);
      pageBlockMesh.castShadow = false;
      pageBlockMesh.receiveShadow = false;
      folderGroup.add(pageBlockMesh);

      const backMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(folder.coverBg),
        roughness: 0.54,
        metalness: 0.02,
      });
      const backMesh = new THREE.Mesh(rigBackCoverGeom, backMat);
      backMesh.position.y = backCenterY;
      backMesh.castShadow = false;
      backMesh.receiveShadow = false;
      folderGroup.add(backMesh);
      disposables.push(backMat);

      const staples: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number }> = [];

      if (!isFlyer) {
        if (isLandscape) {
          // Top-bound landscape brochure: spine & staples along the upper edge (-rigH / 2)
          const rigSpineGeom = new THREE.CylinderGeometry(
            rigThick / 2,
            rigThick / 2,
            rigW,
            12,
            12,
            false,
            Math.PI,
            Math.PI,
          );
          rigSpineGeom.rotateZ(Math.PI / 2);
          rigSpineGeom.rotateX(-Math.PI / 2);
          const spineMesh = new THREE.Mesh(rigSpineGeom, backMat);
          spineMesh.position.set(0, rigThick / 2, -rigH / 2 + 0.001);
          spineMesh.castShadow = false;
          folderGroup.add(spineMesh);
          disposables.push(rigSpineGeom);
          deformParts.push({
            geom: rigSpineGeom,
            basePos: new Float32Array(rigSpineGeom.attributes.position.array),
            offsetX: 0,
            offsetY: rigThick / 2,
          });

          [-0.48, 0.48].forEach((sxPos) => {
            const staple = new THREE.Mesh(stapleGeom, stapleMat);
            const bz = -rigH / 2 - rigThick / 2 + 0.0015;
            const by = rigThick / 2;
            staple.rotation.y = Math.PI / 2;
            staple.position.set(sxPos, by, bz);
            folderGroup.add(staple);
            staples.push({ mesh: staple, baseX: sxPos, baseY: by, baseZ: bz });
          });
        } else {
          // Classic portrait booklet: spine & staples along the left edge (-rigW / 2)
          const rigSpineGeom = new THREE.CylinderGeometry(
            rigThick / 2,
            rigThick / 2,
            rigH,
            12,
            12,
            false,
            Math.PI,
            Math.PI,
          );
          rigSpineGeom.rotateX(Math.PI / 2);
          const spineMesh = new THREE.Mesh(rigSpineGeom, backMat);
          spineMesh.position.set(-rigW / 2 + 0.001, rigThick / 2, 0);
          spineMesh.castShadow = false;
          folderGroup.add(spineMesh);
          disposables.push(rigSpineGeom);
          deformParts.push({
            geom: rigSpineGeom,
            basePos: new Float32Array(rigSpineGeom.attributes.position.array),
            offsetX: -rigW / 2 + 0.001,
            offsetY: rigThick / 2,
          });

          [-0.56, 0.56].forEach((sz) => {
            const staple = new THREE.Mesh(stapleGeom, stapleMat);
            const bx = -rigW / 2 - rigThick / 2 + 0.0015;
            const by = rigThick / 2;
            staple.position.set(bx, by, sz);
            folderGroup.add(staple);
            staples.push({ mesh: staple, baseX: bx, baseY: by, baseZ: sz });
          });
        }
      }

      const hitMesh = new THREE.Mesh(rigHitGeom, hitMat);
      hitMesh.position.y = rigThick / 2;
      hitMesh.userData.folderIndex = idx;
      folderGroup.add(hitMesh);
      hitMeshes.push(hitMesh);

      // Tabletop analytical shadows sit strictly in [0.0020 .. 0.0048] (BELOW FOLDER_FLOOR_Y = 0.0062)
      // with NO negative polygonOffset so they NEVER poke through or Z-fight resting brochures!
      const aoShadowMat = new THREE.MeshBasicMaterial({
        map: tightAoTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      const aoShadowMesh = new THREE.Mesh(rigAoShadowGeom, aoShadowMat);
      aoShadowMesh.renderOrder = 3 + idx * 2;
      scene.add(aoShadowMesh);

      const castShadowMat = new THREE.MeshBasicMaterial({
        map: softCastTex,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const castShadowMesh = new THREE.Mesh(rigCastShadowGeom, castShadowMat);
      castShadowMesh.renderOrder = 2 + idx * 2;
      scene.add(castShadowMesh);

      // Soft brochure-on-brochure underside contact shadow (active ONLY when stacked cleanly above another folder)
      const rigStackShadowGeom = new THREE.PlaneGeometry(rigW * 1.07, rigH * 1.05);
      rigStackShadowGeom.rotateX(-Math.PI / 2);
      const stackShadowMat = new THREE.MeshBasicMaterial({
        map: tightAoTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const stackShadowMesh = new THREE.Mesh(rigStackShadowGeom, stackShadowMat);
      stackShadowMesh.position.set(SHADOW_PROJ_X * 0.018, -0.0022, SHADOW_PROJ_Z * 0.018);
      stackShadowMesh.renderOrder = 14 + idx;
      folderGroup.add(stackShadowMesh);

      disposables.push(aoShadowMat, castShadowMat, rigStackShadowGeom, stackShadowMat);
      scene.add(folderGroup);

      rigs.push({
        index: idx,
        id: folder.id,
        rigW,
        rigH,
        rigThick,
        group: folderGroup,
        hitMesh,
        coverTex,
        aoShadowMesh,
        aoShadowMat,
        castShadowMesh,
        castShadowMat,
        stackShadowMesh,
        stackShadowMat,
        deformParts,
        staples,
        appliedBend: 0,
        appliedBendSide: 0,
      });
    });

    const folderFootprints: Record<string, FolderFootprint> = {};
    for (const rig of rigs) {
      folderFootprints[rig.id] = { w: rig.rigW, h: rig.rigH };
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // -------------------------------------------------------------------------
    // Render Loop: True Real-Time dt + Smooth Flicker-Free Lighting
    // -------------------------------------------------------------------------
    const folderIds = folders.map((f) => f.id);
    const pointerNdc = new THREE.Vector2(0, 0);
    const smoothParallax = new THREE.Vector2(0, 0);
    const targetParallax = new THREE.Vector2(0, 0);
    const raycaster = new THREE.Raycaster();
    const _camPos = new THREE.Vector3();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let isIdle = true;
    let disposed = false;
    let lastTime = performance.now();
    const startTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 75);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    // Reusable rank array to dynamically sort table shadow layers bottom-to-top with zero GC
    const heightRankOrder: number[] = rigs.map((_, idx) => idx);
    const heightRankByRig: number[] = rigs.map((_, idx) => idx);

    function applyPhysicsToMeshes(states: FolderPhysicsState[]) {
      // Dynamically rank folders bottom-to-top by current Y so overlapping table shadows
      // ALWAYS layer cleanly in true physical height order without Z-fighting!
      heightRankOrder.sort((a, b) => {
        const ya = states[a]?.y.value ?? 0;
        const yb = states[b]?.y.value ?? 0;
        if (Math.abs(ya - yb) > 0.0005) return ya - yb;
        return a - b;
      });
      for (let rank = 0; rank < heightRankOrder.length; rank++) {
        heightRankByRig[heightRankOrder[rank]] = rank;
      }

      const maxRankSpan = Math.max(1, rigs.length);
      const shadowSlotStep = Math.min(0.00042, 0.0024 / maxRankSpan);

      for (let i = 0; i < rigs.length; i++) {
        const rig = rigs[i];
        const st = states[i];
        if (!st) continue;

        const rank = heightRankByRig[i];
        rig.group.position.set(st.x.value, FOLDER_FLOOR_Y + st.y.value, st.z.value);
        rig.group.rotation.set(st.rotX.value, st.rotY.value, st.rotZ.value);
        applyBrochureBend(rig, st.bend.value, st.bendSide);

        const bendElev = Math.max(0, st.bend.value) * 0.065;
        const h = Math.max(0, st.y.value);
        // Strictly inside [0.0020 .. 0.0048] — well above oak/wallAo (<= 0.0014) and strictly below FOLDER_FLOOR_Y (0.0062)!
        const baseShadowY = TABLE_TOP_Y + 0.0021 + rank * shadowSlotStep;

        rig.aoShadowMesh.position.set(
          st.x.value + SHADOW_PROJ_X * (0.022 + h * 0.22) - st.bendSide * bendElev * 0.28,
          baseShadowY + shadowSlotStep * 0.45,
          st.z.value + SHADOW_PROJ_Z * (0.022 + h * 0.22),
        );
        rig.aoShadowMesh.rotation.y = st.rotY.value;
        rig.aoShadowMesh.renderOrder = 3 + rank * 2;
        const aoSpread = 1 + h * 0.26 + bendElev * 0.5;
        rig.aoShadowMesh.scale.set(aoSpread, 1, aoSpread);
        rig.aoShadowMat.opacity = Math.max(0.0, (0.6 - bendElev * 1.2) * Math.exp(-h * 5.8));

        const castHeight = h + rig.rigThick * 0.85 + bendElev * 1.2;
        rig.castShadowMesh.position.set(
          st.x.value + SHADOW_PROJ_X * castHeight,
          baseShadowY,
          st.z.value + SHADOW_PROJ_Z * castHeight,
        );
        rig.castShadowMesh.rotation.y = st.rotY.value;
        rig.castShadowMesh.renderOrder = 2 + rank * 2;
        const castSpread = 1 + h * 0.62 + bendElev * 0.85;
        rig.castShadowMesh.scale.set(castSpread, 1, castSpread);
        rig.castShadowMat.opacity = Math.max(0.08, 0.36 * Math.exp(-h * 2.1));

        // Subtle underside contact shadow ONLY when stacked closely above lower folders (h in [0.02..0.11])
        const stackEngage = smootherstep(Math.max(0, Math.min(1, (h - 0.014) / 0.018)));
        const airborneFade = 1 - smootherstep(Math.max(0, Math.min(1, (h - 0.085) / 0.065)));
        rig.stackShadowMat.opacity = 0.42 * stackEngage * airborneFade * (1 - Math.min(1, bendElev * 4));
        rig.stackShadowMesh.renderOrder = 14 + rank;
      }
    }

    applyPhysicsToMeshes(physicsStatesRef.current);

    const _camLook = new THREE.Vector3();

    // Real-3D cinematic brochure pickup transition state (actual 3D mesh lifts off table & stands upright!)
    let openAnim: {
      folderIdx: number;
      startTime: number;
      durationMs: number;
      startPos: THREE.Vector3;
      startRot: THREE.Euler;
      fadeTriggered: boolean;
      onReadyToCrossfade: () => void;
      onComplete: () => void;
    } | null = null;

    const startOpenTransition: TriggerOpen3DFn = (folderIdx, onReadyToCrossfade, onComplete) => {
      const rig = rigs[folderIdx];
      if (!rig || disposed) {
        onReadyToCrossfade();
        onComplete();
        return;
      }
      openAnim = {
        folderIdx,
        startTime: performance.now(),
        durationMs: 620,
        startPos: rig.group.position.clone(),
        startRot: rig.group.rotation.clone(),
        fadeTriggered: false,
        onReadyToCrossfade,
        onComplete,
      };
      requestRender();
    };

    if (triggerOpenRef) {
      triggerOpenRef.current = startOpenTransition;
    }

    function stepAndRender() {
      if (disposed) return;
      renderDirty = false;

      const now = performance.now();
      const maxDt = isSoftwareGl ? 0.12 : 0.05;
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), maxDt);
      const elapsedSec = (now - startTime) / 1000;
      lastTime = now;

      const targets = computeFolderSlotTargets(
        folderIds,
        activeIndexRef.current,
        hoveredIndexRef.current,
        FOLDER_THICKNESS,
        slotAssignmentRef.current,
      );
      const { nextStates, isSettled } = stepFolderPhysics(
        physicsStatesRef.current,
        targets,
        dt,
        FOLDER_THICKNESS,
        folderFootprints,
      );
      physicsStatesRef.current = nextStates;
      applyPhysicsToMeshes(nextStates);

      // Override active 3D brochure with realistic upright pickup motion during Homepage -> /folders transition
      let openCamProgress = 0;
      if (openAnim) {
        const rawT = Math.min(1, (now - openAnim.startTime) / openAnim.durationMs);
        const eased = smootherstep(rawT);
        openCamProgress = eased;

        const rig = rigs[openAnim.folderIdx];
        if (rig) {
          // Lift gracefully off the oak surface & pitch upright (+1.06 rad around X faces camera squarely!)
          const liftY = openAnim.startPos.y + eased * 1.02 + Math.sin(eased * Math.PI) * 0.12;
          const liftZ = openAnim.startPos.z + eased * 0.86;
          const liftX = openAnim.startPos.x * (1 - eased);
          const targetPitchX = 1.08; // Stands brochure cleanly upright toward the camera lens
          rig.group.position.set(liftX, liftY, liftZ);
          rig.group.rotation.set(
            openAnim.startRot.x + (targetPitchX - openAnim.startRot.x) * eased,
            openAnim.startRot.y * (1 - eased),
            openAnim.startRot.z * (1 - eased),
          );
          applyBrochureBend(rig, Math.sin(rawT * Math.PI) * 0.18, 1);

          // Real soft receding shadow on the oak planks as the 3D brochure rises into the air
          const h = Math.max(0, liftY - FOLDER_FLOOR_Y);
          rig.aoShadowMat.opacity = Math.max(0, 0.6 * Math.exp(-h * 5.8));
          rig.stackShadowMat.opacity = 0;
          rig.castShadowMesh.position.set(
            liftX + SHADOW_PROJ_X * (h * 0.85),
            TABLE_TOP_Y + 0.0028,
            liftZ + SHADOW_PROJ_Z * (h * 0.85),
          );
          const spread = 1 + h * 0.72;
          rig.castShadowMesh.scale.set(spread, 1, spread * Math.max(0.55, Math.cos(targetPitchX * eased * 0.65)));
          rig.castShadowMat.opacity = Math.max(0.03, 0.36 * (1 - eased * 0.86));
        }

        if (!openAnim.fadeTriggered && rawT >= 0.44) {
          openAnim.fadeTriggered = true;
          openAnim.onReadyToCrossfade();
        }

        if (rawT >= 1) {
          const finish = openAnim.onComplete;
          openAnim = null;
          finish();
        }
      }

      const damp = 1 - Math.exp(-5.8 * dt);
      smoothParallax.x += (targetParallax.x - smoothParallax.x) * damp;
      smoothParallax.y += (targetParallax.y - smoothParallax.y) * damp;

      // Advance smooth GPU-animated orange->yellow LED & text gradient wave
      plaqueShaderUniforms.uTime.value = elapsedSec;

      // Very gentle, continuous ambient daylight drift (zero flickering or abrupt jumps)
      const sunWave = Math.sin(elapsedSec * 0.36);
      const sunWave2 = Math.cos(elapsedSec * 0.24);
      if (!isSoftwareGl) {
        keyLight.position.x = KEY_LIGHT_POS.x + sunWave * 0.24;
        rimLight.intensity = 0.94 + sunWave2 * 0.08;
        gallerySpot.position.x = -1.3 + sunWave * 0.28;
      }

      _camPos.copy(baseCam.pos);
      _camPos.x += (smoothParallax.x * 0.26 + (!isSoftwareGl ? sunWave2 * 0.014 : 0)) * (1 - openCamProgress);
      _camPos.y += (smoothParallax.y * 0.09 + (!isSoftwareGl ? sunWave * 0.007 : 0)) * (1 - openCamProgress);
      _camLook.copy(baseCam.look);

      if (openCamProgress > 0) {
        // Subtle cinematic camera dolly following the rising 3D brochure upright
        _camPos.y += -0.18 * openCamProgress;
        _camPos.z += -0.68 * openCamProgress;
        _camLook.y += 1.06 * openCamProgress;
        _camLook.z += 0.64 * openCamProgress;
      }

      camera.position.copy(_camPos);
      camera.lookAt(_camLook);

      const parallaxMoving =
        Math.abs(targetParallax.x - smoothParallax.x) > 0.003 ||
        Math.abs(targetParallax.y - smoothParallax.y) > 0.003;

      renderer.render(scene, camera);

      if (!revealDone && oakTextureReady) {
        revealDone = true;
        setIsSceneReady(true);
      }

      const needsMoreFrames = !isSettled || parallaxMoving || Boolean(openAnim) || !isSoftwareGl;
      const done = () => {
        if (disposed) return;
        renderBusy = false;
        if (renderDirty || needsMoreFrames) {
          requestRender();
        } else {
          isIdle = true;
        }
      };

      if (isSoftwareGl) {
        afterDraw(done);
      } else {
        done();
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      if (isIdle) {
        lastTime = performance.now() - 8;
        isIdle = false;
      }
      frameId = requestAnimationFrame(stepAndRender);
    }

    markReadyIfRendered = () => {
      if (!disposed && !revealDone) {
        requestRender();
      }
    };
    const readyFallbackTimer = window.setTimeout(() => {
      if (!disposed && !revealDone) {
        revealDone = true;
        setIsSceneReady(true);
      }
    }, 1500);

    requestRenderFn = requestRender;
    requestRenderRef.current = requestRender;
    requestRender();

    const dom = renderer.domElement;
    let lastRaycastMs = 0;

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return true;
    };

    const pickFolderIndex = (): number | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length === 0) return null;
      const idx = hits[0].object.userData.folderIndex;
      return typeof idx === 'number' ? idx : null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (openAnim) return;
      if (!updateNdc(e.clientX, e.clientY)) return;

      targetParallax.set(
        THREE.MathUtils.clamp(pointerNdc.x, -1, 1),
        THREE.MathUtils.clamp(pointerNdc.y, -1, 1),
      );

      const now = performance.now();
      if (now - lastRaycastMs > 28) {
        lastRaycastMs = now;
        const hitIdx = pickFolderIndex();
        if (hitIdx !== hoveredIndexRef.current) {
          hoveredIndexRef.current = hitIdx;
          dom.style.cursor = hitIdx !== null ? 'pointer' : 'default';
          callbacksRef.current.onHoverChange?.(hitIdx);
        }
      }
      requestRender();
    };

    const onPointerLeave = () => {
      targetParallax.set(0, 0);
      if (hoveredIndexRef.current !== null) {
        hoveredIndexRef.current = null;
        dom.style.cursor = 'default';
        callbacksRef.current.onHoverChange?.(null);
      }
      requestRender();
    };

    const onClick = (e: MouseEvent) => {
      if (openAnim) return;
      if (!updateNdc(e.clientX, e.clientY)) return;
      const hitIdx = pickFolderIndex();
      if (hitIdx === null) return;

      if (hitIdx === activeIndexRef.current) {
        callbacksRef.current.onOpenFolder(hitIdx);
      } else {
        callbacksRef.current.onSelectFolder(hitIdx);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };

    dom.addEventListener('pointermove', onPointerMove, { passive: true });
    dom.addEventListener('pointerleave', onPointerLeave);
    dom.addEventListener('click', onClick);
    dom.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 280);
        const h = Math.max(Math.floor(entry.contentRect.height), 320);
        const nextCfg = computeAdaptiveWebGLConfig({
          viewportWidth: w,
          devicePixelRatio: window.devicePixelRatio || 1,
          isSoftwareGl,
        });
        renderer.setPixelRatio(nextCfg.pixelRatio);
        for (let m = 0; m < oakPlankMaterials.length; m++) {
          oakPlankMaterials[m].normalScale.set(nextCfg.oakNormalScale, nextCfg.oakNormalScale);
        }
        seamBridgeMat.normalScale.set(nextCfg.oakNormalScale, nextCfg.oakNormalScale);
        camera.aspect = w / h;
        baseCam = getBaseCameraPose(w / h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      }
    });
    resizeObserver.observe(container);
    renderer.setSize(width, height, false);

    // Once Google Fonts finish loading, re-render procedural 3D brochure covers & plaque with crisp real typography
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (disposed) return;
        for (let i = 0; i < rigs.length; i++) {
          if (folders[i]) {
            refreshFolderCoverTexture(rigs[i].coverTex, folders[i], renderCfg.coverTextureWidth);
          }
        }
        plaqueTextures.updateStyle({
          styleId: themeRef.current.plaqueStyle,
          bgHex: themeRef.current.plaqueBg,
          borderHex: themeRef.current.plaqueBorder,
          titleHex: themeRef.current.plaqueText,
          subtitleHex: themeRef.current.plaqueSubText,
          fontId: themeRef.current.plaqueFont,
        });
        requestRender();
      });
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(readyFallbackTimer);
      resizeObserver.disconnect();
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
      dom.removeEventListener('click', onClick);
      dom.removeEventListener('webglcontextlost', onContextLost);
      envTarget.dispose();
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
      if (triggerOpenRef) {
        triggerOpenRef.current = null;
      }
      liveSceneRef.current = null;
      requestRenderRef.current = null;
      plaqueTexturesRef.current = null;
    };
  }, [folders, triggerOpenRef]);

  if (webglUnavailable) {
    const active = folders[activeIndex] ?? folders[0];
    return (
      <div
        className="flex h-full w-full items-center justify-center px-6 py-12 text-center"
        style={{ backgroundColor: theme.pageBg }}
      >
        <div className="max-w-md space-y-3">
          <p className="font-display text-2xl font-semibold" style={{ color: theme.pageText }}>
            {active.title}
          </p>
          <p className="text-sm opacity-75" style={{ color: theme.pageText }}>
            {active.summary}
          </p>
          <button
            type="button"
            onClick={() => onOpenFolder(activeIndex)}
            className="mt-2 inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold"
            style={{ backgroundColor: theme.pageText, color: theme.pageBg }}
          >
            Open folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full select-none overflow-hidden"
      style={{ backgroundColor: theme.pageBg }}
    >
      <div
        ref={mountRef}
        data-testid="home-folders-3d-canvas"
        data-active-folder={folders[activeIndex]?.id ?? ''}
        data-scene-ready={isSceneReady ? 'true' : 'false'}
        className={`h-full w-full transition-opacity duration-500 ease-out ${
          isSceneReady ? 'opacity-100' : 'opacity-0'
        }`}
        aria-label="Interactieve 3D houten presentatietafel met folders"
      />

      {/* Refined pre-reveal showroom loader: eliminates any low-res polygon flash on startup! */}
      <div
        aria-hidden={isSceneReady}
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 transition-opacity duration-400 ease-out ${
          isSceneReady ? 'opacity-0' : 'opacity-100'
        }`}
        style={{ backgroundColor: theme.pageBg }}
      >
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-transparent"
          style={{
            borderTopColor: theme.accentColor,
            borderRightColor: theme.accentColor,
          }}
        />
        <span
          className="text-xs font-medium tracking-[0.14em] uppercase opacity-70"
          style={{ color: theme.pageText }}
        >
          Showroom voorbereiden
        </span>
      </div>
    </div>
  );
}
