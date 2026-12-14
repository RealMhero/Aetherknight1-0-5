import * as THREE from 'three';
import type { DemonMonster } from './monster';
import type { QualityLevel } from './settings';
import type { ProceduralTexturePack } from './textures';
import type { InteractiveCrystal } from './world';

export type SkillSlot = 1 | 2 | 3 | 4;
export type SkillKitId = 'normal_sword' | 'normal_bow' | 'seraph_sword' | 'seraph_bow';

export interface SkillCallbacks {
  getSurfaceHeight: (x: number, z: number, curY?: number) => number;
  getLeftHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  spawnSparks: (origin: THREE.Vector3, dir: THREE.Vector3, count?: number, tintHex?: number) => void;
  spawnShockwave: (origin: THREE.Vector3, tintHex?: number) => void;
  onMonsterHit: (monster: DemonMonster, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCrystalHit?: (crystal: InteractiveCrystal, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCameraShake: (amount: number) => void;
  onShieldReturned?: () => void;
  onPlaySound?: (kind: 'lightning' | 'catch' | 'magic' | 'divine' | 'compress' | 'slash') => void;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp1 = new THREE.Vector3();
const _vPerp2 = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _lookQuat = new THREE.Quaternion();
const _sparkDummyMat = new THREE.Matrix4();
const _sparkPos = new THREE.Vector3();
const _sparkQuat = new THREE.Quaternion();
const _sparkScale = new THREE.Vector3();
const _sparkEuler = new THREE.Euler();
const _sparkColor = new THREE.Color();
const MAX_INSTANCED_SPARKS = 180;

// Static fixed capacity for dynamic bolt geometries (zero per-frame heap/VBO allocations)
const MAX_BOLT_SEGS = 14;
const MAX_BOLT_BRANCHES = 3;
const BRANCH_SEGS = 4;
const MAX_BOLT_VERTS = (MAX_BOLT_SEGS + 1) * 4 + MAX_BOLT_BRANCHES * (BRANCH_SEGS + 1) * 4; // 120
const MAX_BOLT_INDICES = MAX_BOLT_SEGS * 12 + MAX_BOLT_BRANCHES * BRANCH_SEGS * 12; // 312

const _mainX = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainY = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainZ = new Float32Array(MAX_BOLT_SEGS + 1);
const _brX = new Float32Array(BRANCH_SEGS + 1);
const _brY = new Float32Array(BRANCH_SEGS + 1);
const _brZ = new Float32Array(BRANCH_SEGS + 1);

function createDynamicBoltGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 2), 2);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const idxAttr = new THREE.BufferAttribute(new Uint16Array(MAX_BOLT_INDICES), 1);
  idxAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(idxAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 64);
  geo.setDrawRange(0, 0);
  return geo;
}

/**
 * Zero-allocation cross-ribbon 3D lightning geometry updater writing in-place to pre-allocated VBO/IBO.
 */
function populateBoltGeometry(
  geo: THREE.BufferGeometry,
  start: THREE.Vector3,
  end: THREE.Vector3,
  segmentsInput: number,
  jagAmount: number,
  width: number,
  branchCountInput: number,
  seedOffset: number,
): void {
  const segments = Math.max(2, Math.min(MAX_BOLT_SEGS, segmentsInput));
  const branchCount = Math.max(0, Math.min(MAX_BOLT_BRANCHES, branchCountInput));

  _vDir.subVectors(end, start);
  const totalLen = Math.max(0.05, _vDir.length());
  _vDir.divideScalar(totalLen);

  if (Math.abs(_vDir.y) < 0.92) {
    _vPerp1.crossVectors(_vDir, _up).normalize();
  } else {
    _vPerp1.set(1, 0, 0).cross(_vDir).normalize();
  }
  _vPerp2.crossVectors(_vDir, _vPerp1).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let px = start.x + (end.x - start.x) * t;
    let py = start.y + (end.y - start.y) * t;
    let pz = start.z + (end.z - start.z) * t;
    if (i > 0 && i < segments) {
      const env = Math.sin(t * Math.PI);
      const n1 = Math.sin(t * 17.3 + seedOffset * 1.7) * 0.6 + (Math.random() - 0.5) * 0.85;
      const n2 = Math.cos(t * 23.1 + seedOffset * 2.3) * 0.6 + (Math.random() - 0.5) * 0.85;
      const s1 = n1 * jagAmount * env;
      const s2 = n2 * jagAmount * env;
      px += _vPerp1.x * s1 + _vPerp2.x * s2;
      py += _vPerp1.y * s1 + _vPerp2.y * s2;
      pz += _vPerp1.z * s1 + _vPerp2.z * s2;
    }
    _mainX[i] = px;
    _mainY[i] = py;
    _mainZ[i] = pz;
  }

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const idxAttr = geo.index!;
  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr.array as Float32Array;
  const idxArr = idxAttr.array as Uint16Array;

  let vCursor = 0;
  let iCursor = 0;

  const appendPolyline = (
    xs: Float32Array,
    ys: Float32Array,
    zs: Float32Array,
    count: number,
    wScale: number,
  ) => {
    for (let p = 0; p < 2; p++) {
      const axis = p === 0 ? _vPerp1 : _vPerp2;
      const baseV = vCursor;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const taper = (0.38 + 0.62 * Math.sin(t * Math.PI * 0.85 + 0.15)) * width * wScale;
        const px = xs[i];
        const py = ys[i];
        const pz = zs[i];
        const ox = axis.x * taper;
        const oy = axis.y * taper;
        const oz = axis.z * taper;

        const v0 = vCursor * 3;
        posArr[v0] = px - ox;
        posArr[v0 + 1] = py - oy;
        posArr[v0 + 2] = pz - oz;
        posArr[v0 + 3] = px + ox;
        posArr[v0 + 4] = py + oy;
        posArr[v0 + 5] = pz + oz;

        const u0 = vCursor * 2;
        uvArr[u0] = t;
        uvArr[u0 + 1] = 0;
        uvArr[u0 + 2] = t;
        uvArr[u0 + 3] = 1;
        vCursor += 2;
      }

      for (let i = 0; i < count - 1; i++) {
        const a = baseV + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr[iCursor++] = a;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = c;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = d;
        idxArr[iCursor++] = c;
      }
    }
  };

  appendPolyline(_mainX, _mainY, _mainZ, segments + 1, 1.0);

  for (let b = 0; b < branchCount; b++) {
    const pickIdx = Math.max(
      1,
      Math.min(segments - 2, Math.floor((0.2 + (b / Math.max(1, branchCount)) * 0.62) * segments)),
    );
    const sx = _mainX[pickIdx];
    const sy = _mainY[pickIdx];
    const sz = _mainZ[pickIdx];
    const bAngle = seedOffset * 2.1 + b * 2.35 + (Math.random() - 0.5) * 0.9;
    const bLen = totalLen * (0.24 + Math.random() * 0.22);
    const branchDir = _vMid
      .copy(_vDir)
      .multiplyScalar(0.68)
      .addScaledVector(_vPerp1, Math.cos(bAngle) * 0.72)
      .addScaledVector(_vPerp2, Math.sin(bAngle) * 0.72)
      .normalize();

    _brX[0] = sx;
    _brY[0] = sy;
    _brZ[0] = sz;
    for (let s = 1; s <= BRANCH_SEGS; s++) {
      const bt = s / BRANCH_SEGS;
      const j1 = (Math.random() - 0.5) * jagAmount * 0.65;
      const j2 = (Math.random() - 0.5) * jagAmount * 0.65;
      _brX[s] = sx + branchDir.x * bLen * bt + _vPerp1.x * j1 + _vPerp2.x * j2;
      _brY[s] = sy + branchDir.y * bLen * bt + _vPerp1.y * j1 + _vPerp2.y * j2;
      _brZ[s] = sz + branchDir.z * bLen * bt + _vPerp1.z * j1 + _vPerp2.z * j2;
    }
    appendPolyline(_brX, _brY, _brZ, BRANCH_SEGS + 1, 0.52);
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  idxAttr.needsUpdate = true;
  geo.setDrawRange(0, iCursor);
}

function createSoftBoltGlowShader(glowHex = 0x38bdf8): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(glowHex) },
      uOpacity: { value: 0.9 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float dist = abs(vUv.y - 0.5) * 2.0;
        float crossFeather = pow(smoothstep(1.0, 0.0, dist), 1.65);
        float endFeather = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float alpha = crossFeather * endFeather * uOpacity;
        vec3 col = mix(uColor, vec3(1.55, 1.8, 2.05), crossFeather * 0.48);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createCrescentArcShader(
  colorHex: number,
  opacity: number,
  innerR: number,
  outerR: number,
  halfArcRad: number,
  useXZ: boolean,
  isCore = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uHalfArc: { value: halfArcRad },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uHalfArc;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = ${useXZ ? 'length(vLocalPos.xz)' : 'length(vLocalPos.xy)'};
        float ang = ${useXZ ? 'atan(-vLocalPos.z, vLocalPos.x)' : 'atan(vLocalPos.y, vLocalPos.x)'};
        float rNorm = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float radialBell = pow(sin(rNorm * 3.14159265), ${isCore ? '1.15' : '1.45'});
        float outerGlow = smoothstep(0.25, 0.85, rNorm);
        float angNorm = clamp(abs(ang) / max(0.001, uHalfArc), 0.0, 1.0);
        float tipFeather = pow(smoothstep(1.0, 0.04, angNorm), 1.35);
        float alpha = radialBell * tipFeather * uOpacity;
        vec3 hot = mix(uColor, vec3(1.6, 1.82, 2.05), radialBell * (1.0 - angNorm * 0.6) * ${isCore ? '0.68' : '0.42'} + outerGlow * 0.14);
        gl_FragColor = vec4(hot, alpha);
      }
    `,
  });
}

function createVortexBandShader(colorHex: number, phase: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.62 },
      uTime: { value: 0 },
      uPhase: { value: phase },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        float vFeather = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
        float swirl = 0.45 + 0.55 * sin(vUv.x * 18.84955 + vUv.y * 5.2 - uTime * 8.0 + uPhase);
        float fine = 0.72 + 0.28 * cos(vUv.x * 31.4159 - vUv.y * 7.0 + uTime * 11.0);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float edgeGlow = 0.55 + 0.45 * pow(1.0 - clamp(ndv, 0.0, 1.0), 1.3);
        float alpha = vFeather * swirl * fine * edgeGlow * uOpacity;
        vec3 col = mix(uColor, vec3(1.5, 1.7, 1.95), swirl * 0.35);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createSoftBeamShader(colorHex: number, opacity: number, widthPow = 1.9): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uWidthPow: { value: widthPow },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uWidthPow;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float lenFeather = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1.15);
        float widFeather = pow(sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), uWidthPow);
        float mask = lenFeather * widFeather;
        vec3 col = mix(uColor, vec3(1.55, 1.8, 2.0), pow(widFeather, 1.8) * 0.55);
        gl_FragColor = vec4(col, mask * uOpacity);
      }
    `,
  });
}

function createRadialRingShader(colorHex: number, opacity: number, innerR: number, outerR: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uInnerR;
      uniform float uOuterR;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = length(vLocalPos.xz);
        float rNorm = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float band = pow(sin(rNorm * 3.14159265), 1.45);
        vec3 col = mix(uColor, vec3(1.55, 1.75, 1.95), band * 0.48);
        gl_FragColor = vec4(col, band * uOpacity);
      }
    `,
  });
}

interface TransientBolt {
  meshCore: THREE.Mesh;
  meshGlow: THREE.Mesh;
  matCore: THREE.MeshBasicMaterial;
  matGlow: THREE.ShaderMaterial;
  age: number;
  maxAge: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  jag: number;
  width: number;
  branches: number;
  segments: number;
  reseedTimer: number;
}

export interface SkillSpawnContextOpts {
  visualOnly?: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface BoomerangShield {
  group: THREE.Group;
  tetherA: TransientBolt;
  tetherB: TransientBolt;
  pos: THREE.Vector3;
  startPos: THREE.Vector3;
  apexPos: THREE.Vector3;
  age: number;
  outboundDur: number;
  returnDur: number;
  outboundHitSet: Set<DemonMonster>;
  returnHitSet: Set<DemonMonster>;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface SwordEnergyWave {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitSet: Set<DemonMonster>;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
  customOuterMat?: THREE.ShaderMaterial;
  customCoreMat?: THREE.ShaderMaterial;
}

interface SkyArrowRain {
  runeMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  targetMonster: DemonMonster | null;
  center: THREE.Vector3;
  age: number;
  maxAge: number;
  shotsFired: number;
  fallingArrows: Array<{
    mesh: THREE.Group;
    pos: THREE.Vector3;
    velY: number;
    done: boolean;
  }>;
  visualOnly: boolean;
}

interface GroundEruptionSpear {
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  maxHeight: number;
  delay: number;
  age: number;
  maxAge: number;
  erupted: boolean;
}

interface GodSwordDrop {
  group: THREE.Group;
  runeMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  targetPos: THREE.Vector3;
  startY: number;
  age: number;
  impactAge: number;
  maxAge: number;
  impacted: boolean;
  isArrow: boolean;
  visualOnly: boolean;
}

interface WingBurstEffect {
  group: THREE.Group;
  matSky: THREE.MeshBasicMaterial;
  matGold: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface LightningCageEffect {
  groundRune: THREE.Mesh;
  skyRune: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  pillars: TransientBolt[];
  center: THREE.Vector3;
  groundY: number;
  age: number;
  compressStart: number;
  detonateAge: number;
  maxAge: number;
  tickCount: number;
  compressSoundPlayed: boolean;
  detonated: boolean;
  visualOnly: boolean;
}

interface HandAuraEffect {
  group: THREE.Group;
  orbMat: THREE.SpriteMaterial;
  bolt: TransientBolt;
  useBothHands: boolean;
  age: number;
  maxAge: number;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
}

export class SkillVFXManager {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;
  private quality: QualityLevel = 'high';

  private bolts: TransientBolt[] = [];
  private boltPool: TransientBolt[] = [];

  private boomerangs: BoomerangShield[] = [];
  private swordWaves: SwordEnergyWave[] = [];
  private arrowRains: SkyArrowRain[] = [];
  private groundSpears: GroundEruptionSpear[] = [];
  private godDrops: GodSwordDrop[] = [];
  private wingBursts: WingBurstEffect[] = [];
  private cages: LightningCageEffect[] = [];
  private handAuras: HandAuraEffect[] = [];

  // Pooled 3D Tilted Crescent Slash Arcs
  private slashArcs: Array<{
    group: THREE.Group;
    outerMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    outerMat: THREE.ShaderMaterial;
    coreMat: THREE.ShaderMaterial;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    sweepSpeed: number;
    baseZ: number;
  }> = [];
  private slashArcPool: Array<{
    group: THREE.Group;
    outerMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    outerMat: THREE.ShaderMaterial;
    coreMat: THREE.ShaderMaterial;
  }> = [];

  // Pooled 3D Cyclone / Tornado Vortexes
  private vortexCyclones: Array<{
    group: THREE.Group;
    bandMeshes: THREE.Mesh[];
    bandMats: THREE.ShaderMaterial[];
    runeMesh: THREE.Mesh;
    runeMat: THREE.MeshBasicMaterial;
    center: THREE.Vector3;
    groundY: number;
    age: number;
    maxAge: number;
    targetScale: number;
    spinDir: number;
    sparkTimer: number;
    sparkHex: number;
  }> = [];
  private vortexPool: Array<{
    group: THREE.Group;
    bandMeshes: THREE.Mesh[];
    bandMats: THREE.ShaderMaterial[];
    runeMesh: THREE.Mesh;
    runeMat: THREE.MeshBasicMaterial;
  }> = [];

  // Pooled Ground-Hugging Fissure Cracks
  private groundFissures: Array<{
    group: THREE.Group;
    mainMat: THREE.ShaderMaterial;
    edgeMat: THREE.MeshBasicMaterial;
    runeMesh: THREE.Mesh;
    age: number;
    maxAge: number;
    targetScale: number;
  }> = [];
  private fissurePool: Array<{
    group: THREE.Group;
    mainMat: THREE.ShaderMaterial;
    edgeMat: THREE.MeshBasicMaterial;
    runeMesh: THREE.Mesh;
  }> = [];

  // Pooled Dual-Swords Ring / Cross / Slash Bursts (zero mid-combat allocations)
  private dsBursts: Array<{
    group: THREE.Group;
    ringMesh: THREE.Mesh;
    ringMat: THREE.ShaderMaterial;
    crossMesh: THREE.Mesh;
    crossMat: THREE.ShaderMaterial;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    spinSpeed: number;
    baseOpacity: number;
  }> = [];
  private dsBurstPool: Array<{
    group: THREE.Group;
    ringMesh: THREE.Mesh;
    ringMat: THREE.ShaderMaterial;
    crossMesh: THREE.Mesh;
    crossMat: THREE.ShaderMaterial;
  }> = [];

  // InstancedMesh High-FPS Spark / Shard Emitter (single draw call!)
  private instSparkGeo: THREE.OctahedronGeometry;
  private instSparkMat: THREE.MeshBasicMaterial;
  private instSparkMesh: THREE.InstancedMesh;
  private sparkActive = new Uint8Array(MAX_INSTANCED_SPARKS);
  private sparkPx = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkPy = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkPz = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVx = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVy = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVz = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkAge = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkMaxAge = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkSize = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkCursor = 0;

  // Dual-Swords & Advanced Skill pooled shared geometries
  private dsRingGeo: THREE.RingGeometry;
  private dsCrossGeo: THREE.PlaneGeometry;
  private slashCrescentOuterGeo: THREE.RingGeometry;
  private slashCrescentCoreGeo: THREE.RingGeometry;
  private vortexBandGeo: THREE.CylinderGeometry;
  private fissureBeamGeo: THREE.PlaneGeometry;

  // Static pre-allocated PointLights (prevents ALL Three.js shader recompilation freezes!)
  private skillLights: THREE.PointLight[] = [];
  private skillLightDecay: number[] = [0, 0, 0, 0];
  private lightCursor = 0;

  // Shared cached geometries (created ONCE at startup — zero mid-combat geometry building!)
  private unitRunePlaneGeo: THREE.PlaneGeometry;
  private unitQuadGeo: THREE.PlaneGeometry;
  private spearShaftGeo: THREE.CylinderGeometry;
  private spearHeadGeo: THREE.ConeGeometry;
  private skyArrowShaftGeo: THREE.CylinderGeometry;
  private skyArrowHeadGeo: THREE.ConeGeometry;
  private shieldBackGeo: THREE.ExtrudeGeometry;
  private shieldFaceGeo: THREE.BoxGeometry;
  private shieldCrossVGeo: THREE.BoxGeometry;
  private shieldCrossHGeo: THREE.BoxGeometry;
  private waveOuterGeo: THREE.RingGeometry;
  private waveCoreGeo: THREE.RingGeometry;
  private godBladeGeo: THREE.ConeGeometry;
  private godRidgeGeo: THREE.BoxGeometry;
  private godGuardGeo: THREE.BoxGeometry;
  private godHiltGeo: THREE.CylinderGeometry;
  private godPommelGeo: THREE.OctahedronGeometry;
  private godArrowHeadGeo: THREE.ConeGeometry;
  private godArrowCollarGeo: THREE.CylinderGeometry;
  private godArrowShaftGeo: THREE.CylinderGeometry;
  private godArrowFletchGeo: THREE.BoxGeometry;

  // Shared reusable materials
  private waveMat: THREE.ShaderMaterial;
  private waveOuterMat: THREE.ShaderMaterial;
  private spearShaftMat: THREE.MeshStandardMaterial;
  private spearHeadMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private silverMat: THREE.MeshStandardMaterial;
  private divineBladeMat: THREE.MeshStandardMaterial;
  private shieldWoodMat: THREE.MeshStandardMaterial;
  private shieldSteelMat: THREE.MeshStandardMaterial;
  private shieldBronzeMat: THREE.MeshStandardMaterial;
  private prewarmGroup: THREE.Group;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.textures = textures;

    // 4 permanent zero-shadow PointLights for simultaneous soft skill VFX lighting (never added/removed mid-game)
    for (let i = 0; i < 4; i++) {
      const pt = new THREE.PointLight(0x38bdf8, 0, 16, 2);
      pt.castShadow = false;
      this.scene.add(pt);
      this.skillLights.push(pt);
    }

    // Shared geometries
    this.unitRunePlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.unitRunePlaneGeo.rotateX(-Math.PI * 0.5);

    this.unitQuadGeo = new THREE.PlaneGeometry(1, 1);

    this.spearShaftGeo = new THREE.CylinderGeometry(0.032, 0.045, 2.2, 8);
    this.spearHeadGeo = new THREE.ConeGeometry(0.11, 0.42, 4);

    this.skyArrowShaftGeo = new THREE.CylinderGeometry(0.032, 0.038, 1.45, 8);
    this.skyArrowHeadGeo = new THREE.ConeGeometry(0.11, 0.36, 4);

    const shieldShape = new THREE.Shape();
    const hw = 0.26;
    const hh = 0.38;
    shieldShape.moveTo(-hw, hh * 0.85);
    shieldShape.quadraticCurveTo(0, hh * 1.05, hw, hh * 0.85);
    shieldShape.lineTo(hw * 0.96, hh * 0.1);
    shieldShape.quadraticCurveTo(hw * 0.82, -hh * 0.55, 0, -hh);
    shieldShape.quadraticCurveTo(-hw * 0.82, -hh * 0.55, -hw * 0.96, hh * 0.1);
    shieldShape.closePath();
    this.shieldBackGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
    });
    this.shieldFaceGeo = new THREE.BoxGeometry(0.4, 0.56, 0.032);
    this.shieldCrossVGeo = new THREE.BoxGeometry(0.065, 0.52, 0.045);
    this.shieldCrossHGeo = new THREE.BoxGeometry(0.34, 0.065, 0.045);

    this.waveOuterGeo = new THREE.RingGeometry(0.95, 1.95, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.waveCoreGeo = new THREE.RingGeometry(1.18, 1.72, 24, 1, -Math.PI * 0.36, Math.PI * 0.72);

    this.godBladeGeo = new THREE.ConeGeometry(0.56, 6.2, 4);
    this.godBladeGeo.scale(1.4, 1, 0.28);
    this.godBladeGeo.rotateX(Math.PI);
    this.godRidgeGeo = new THREE.BoxGeometry(0.22, 5.2, 0.14);
    this.godGuardGeo = new THREE.BoxGeometry(2.6, 0.34, 0.48);
    this.godHiltGeo = new THREE.CylinderGeometry(0.14, 0.17, 1.55, 10);
    this.godPommelGeo = new THREE.OctahedronGeometry(0.32, 0);

    this.godArrowHeadGeo = new THREE.ConeGeometry(0.62, 1.65, 4);
    this.godArrowHeadGeo.scale(1.25, 1, 0.55);
    this.godArrowHeadGeo.rotateX(Math.PI);
    this.godArrowCollarGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.35, 8);
    this.godArrowShaftGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.6, 10);
    this.godArrowFletchGeo = new THREE.BoxGeometry(0.06, 1.35, 0.52);

    // Shared luminous crescent materials
    this.waveMat = createCrescentArcShader(0xe0f2fe, 0.96, 1.18, 1.72, Math.PI * 0.36, false, true);
    this.waveOuterMat = createCrescentArcShader(0x38bdf8, 0.78, 0.95, 1.95, Math.PI * 0.42, false, false);
    this.spearShaftMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.8,
    });
    this.spearHeadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.9,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c96a,
      emissive: 0xb45309,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.9,
    });
    this.silverMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.92,
    });
    this.divineBladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.75,
      roughness: 0.12,
      metalness: 0.88,
    });
    this.shieldWoodMat = new THREE.MeshStandardMaterial({
      map: textures.shieldWood,
      color: 0x9e714c,
      roughness: 0.75,
    });
    this.shieldSteelMat = new THREE.MeshStandardMaterial({
      map: textures.shieldFiligree,
      color: 0xaab4c0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.8,
    });
    this.shieldBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a654,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.85,
    });

    this.dsRingGeo = new THREE.RingGeometry(0.62, 1.0, 28);
    this.dsRingGeo.rotateX(-Math.PI * 0.5);
    this.dsCrossGeo = new THREE.PlaneGeometry(1.8, 0.22);

    this.slashCrescentOuterGeo = new THREE.RingGeometry(0.92, 1.88, 28, 1, -Math.PI * 0.52, Math.PI * 1.04);
    this.slashCrescentOuterGeo.rotateX(-Math.PI * 0.5);
    this.slashCrescentCoreGeo = new THREE.RingGeometry(1.16, 1.62, 28, 1, -Math.PI * 0.44, Math.PI * 0.88);
    this.slashCrescentCoreGeo.rotateX(-Math.PI * 0.5);

    this.vortexBandGeo = new THREE.CylinderGeometry(1.08, 0.72, 0.75, 24, 1, true);
    this.fissureBeamGeo = new THREE.PlaneGeometry(2.8, 0.34);
    this.fissureBeamGeo.rotateX(-Math.PI * 0.5);

    this.instSparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.instSparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.instSparkMesh = new THREE.InstancedMesh(
      this.instSparkGeo,
      this.instSparkMat,
      MAX_INSTANCED_SPARKS,
    );
    this.instSparkMesh.frustumCulled = false;
    this.instSparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _sparkDummyMat.makeScale(0, 0, 0);
    _sparkColor.setHex(0xfbbf24);
    for (let i = 0; i < MAX_INSTANCED_SPARKS; i++) {
      this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
      this.instSparkMesh.setColorAt(i, _sparkColor);
    }
    this.instSparkMesh.instanceMatrix.needsUpdate = true;
    if (this.instSparkMesh.instanceColor) {
      this.instSparkMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.instSparkMesh);

    for (let i = 0; i < 12; i++) {
      this.dsBurstPool.push(this.createDsBurstInstance());
      this.slashArcPool.push(this.createSlashArcInstance());
    }
    for (let i = 0; i < 6; i++) {
      this.vortexPool.push(this.createVortexInstance());
      this.fissurePool.push(this.createFissureInstance());
    }

    // Pre-populate lightning bolt pool so first cast uses ready VBOs/materials!
    for (let i = 0; i < 16; i++) {
      this.boltPool.push(this.createBoltInstance());
    }

    // Tiny hidden warmup cluster so renderer.compile compiles all skill shader variants at startup
    this.prewarmGroup = new THREE.Group();
    this.prewarmGroup.scale.setScalar(0.0001);
    this.prewarmGroup.position.set(0, -50, 0);
    const dummyMatRune = new THREE.MeshBasicMaterial({
      map: textures.magicRuneRing,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummyMatFeather = new THREE.MeshBasicMaterial({
      map: textures.featherVane,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummySpriteMat = new THREE.SpriteMaterial({
      map: textures.sparkSprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.prewarmGroup.add(
      new THREE.Mesh(this.unitQuadGeo, this.waveMat),
      new THREE.Mesh(this.unitQuadGeo, this.waveOuterMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearShaftMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearHeadMat),
      new THREE.Mesh(this.unitQuadGeo, this.goldMat),
      new THREE.Mesh(this.unitQuadGeo, this.silverMat),
      new THREE.Mesh(this.unitQuadGeo, this.divineBladeMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldWoodMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldSteelMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldBronzeMat),
      new THREE.Mesh(this.dsRingGeo, this.instSparkMat),
      new THREE.Mesh(this.unitRunePlaneGeo, dummyMatRune),
      new THREE.Mesh(this.unitQuadGeo, dummyMatFeather),
      new THREE.Mesh(this.unitQuadGeo, this.boltPool[0].matGlow),
      new THREE.Mesh(this.slashCrescentOuterGeo, this.slashArcPool[0].outerMat),
      new THREE.Mesh(this.vortexBandGeo, this.vortexPool[0].bandMats[0]),
      new THREE.Mesh(this.fissureBeamGeo, this.fissurePool[0].mainMat),
      new THREE.Mesh(this.dsRingGeo, this.dsBurstPool[0].ringMat),
      new THREE.Mesh(this.dsCrossGeo, this.dsBurstPool[0].crossMat),
      new THREE.Sprite(dummySpriteMat),
    );
    this.scene.add(this.prewarmGroup);
  }

  public finishPrewarm(): void {
    if (this.prewarmGroup.parent) {
      this.scene.remove(this.prewarmGroup);
      this.prewarmGroup.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Sprite) && o.material instanceof THREE.Material) {
          if (
            o.material !== this.waveMat &&
            o.material !== this.waveOuterMat &&
            o.material !== this.spearShaftMat &&
            o.material !== this.spearHeadMat &&
            o.material !== this.goldMat &&
            o.material !== this.silverMat &&
            o.material !== this.divineBladeMat &&
            o.material !== this.shieldWoodMat &&
            o.material !== this.shieldSteelMat &&
            o.material !== this.shieldBronzeMat &&
            o.material !== this.instSparkMat &&
            o.material !== this.boltPool[0]?.matGlow &&
            o.material !== this.slashArcPool[0]?.outerMat &&
            o.material !== this.vortexPool[0]?.bandMats[0] &&
            o.material !== this.fissurePool[0]?.mainMat &&
            o.material !== this.dsBurstPool[0]?.ringMat &&
            o.material !== this.dsBurstPool[0]?.crossMat
          ) {
            o.material.dispose();
          }
        }
      });
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private flashSkillLight(pos: THREE.Vector3, colorHex: number, intensity: number, distance = 15): void {
    if (this.quality === 'low') return;
    const idx = this.lightCursor;
    this.lightCursor = (this.lightCursor + 1) % this.skillLights.length;
    const pt = this.skillLights[idx];
    pt.position.copy(pos);
    pt.color.setHex(colorHex);
    pt.distance = distance;
    pt.intensity = intensity;
    this.skillLightDecay[idx] = intensity * 3.4;
  }

  private createBoltInstance(): TransientBolt {
    const geoCore = createDynamicBoltGeometry();
    const geoGlow = createDynamicBoltGeometry();
    const matCore = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGlow = createSoftBoltGlowShader(0x38bdf8);
    const meshCore = new THREE.Mesh(geoCore, matCore);
    const meshGlow = new THREE.Mesh(geoGlow, matGlow);
    meshCore.frustumCulled = false;
    meshGlow.frustumCulled = false;

    return {
      meshCore,
      meshGlow,
      matCore,
      matGlow,
      age: 0,
      maxAge: 0.26,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      jag: 0.34,
      width: 0.045,
      branches: 2,
      segments: 10,
      reseedTimer: 0.05,
    };
  }

  private acquireBoltInstance(): TransientBolt {
    return this.boltPool.pop() ?? this.createBoltInstance();
  }

  private recycleBolt(b: TransientBolt): void {
    this.scene.remove(b.meshCore, b.meshGlow);
    b.meshCore.visible = true;
    b.meshGlow.visible = true;
    if (this.boltPool.length < 60) {
      this.boltPool.push(b);
    } else {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
  }

  public spawnLightningBolt(
    start: THREE.Vector3,
    end: THREE.Vector3,
    opts?: {
      maxAge?: number;
      jag?: number;
      width?: number;
      branches?: number;
      glowHex?: number;
      withLight?: boolean;
      segments?: number;
    },
  ): void {
    const maxBolts = this.quality === 'low' ? 12 : this.quality === 'medium' ? 22 : 36;
    if (this.bolts.length >= maxBolts) {
      const oldest = this.bolts.shift();
      if (oldest) this.recycleBolt(oldest);
    }

    const b = this.boltPool.pop() ?? this.createBoltInstance();
    const maxAge = opts?.maxAge ?? 0.26;
    const jag = opts?.jag ?? 0.34;
    const width = opts?.width ?? 0.045;
    const rawBranches = opts?.branches ?? 2;
    const branches =
      this.quality === 'low' ? 0 : this.quality === 'medium' ? Math.min(1, rawBranches) : rawBranches;
    const glowHex = opts?.glowHex ?? 0x38bdf8;
    const rawSegs = opts?.segments ?? 12;
    const segments =
      this.quality === 'low'
        ? Math.max(5, Math.round(rawSegs * 0.5))
        : this.quality === 'medium'
          ? Math.max(7, Math.round(rawSegs * 0.75))
          : rawSegs;

    b.age = 0;
    b.maxAge = maxAge;
    b.start.copy(start);
    b.end.copy(end);
    b.jag = jag;
    b.width = width;
    b.branches = branches;
    b.segments = segments;
    b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
    b.matCore.opacity = 1.0;
    b.matGlow.uniforms.uColor.value.setHex(glowHex);
    b.matGlow.uniforms.uOpacity.value = 0.92;

    const seed = Math.random() * 100;
    populateBoltGeometry(b.meshCore.geometry, start, end, segments, jag, width * 0.52, branches, seed);
    populateBoltGeometry(b.meshGlow.geometry, start, end, segments, jag, width * 1.65, branches, seed);

    this.scene.add(b.meshGlow, b.meshCore);

    if (opts?.withLight) {
      _vMid.lerpVectors(start, end, 0.72);
      this.flashSkillLight(_vMid, glowHex, 8.5, 13);
    }

    this.bolts.push(b);
  }

  public spawnRadialLightningBurst(
    center: THREE.Vector3,
    radius: number,
    boltCount = 10,
    glowHex = 0x38bdf8,
  ): void {
    const scaledBolts =
      this.quality === 'low'
        ? Math.max(3, Math.round(boltCount * 0.45))
        : this.quality === 'medium'
          ? Math.max(5, Math.round(boltCount * 0.7))
          : boltCount;
    for (let i = 0; i < scaledBolts; i++) {
      const ang = (i / scaledBolts) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const elev = (Math.random() - 0.25) * 0.55;
      const r = radius * (0.72 + Math.random() * 0.38);
      _vEnd.set(
        center.x + Math.cos(ang) * r,
        Math.max(center.y - 0.5, center.y + elev * radius * 0.45),
        center.z + Math.sin(ang) * r,
      );
      this.spawnLightningBolt(center, _vEnd, {
        maxAge: 0.34,
        jag: 0.38,
        width: 0.052,
        branches: 2,
        glowHex,
        withLight: i === 0,
      });
    }
  }

  /** Normal Sword Skill 2: Throw Phantom Lightning Blade Vortex + Live Tether Pull */
  public launchShieldBoomerang(
    startPos: THREE.Vector3,
    apexPos: THREE.Vector3,
    opts?: SkillSpawnContextOpts,
  ): void {
    const group = new THREE.Group();
    const bladeContainer = new THREE.Group();
    bladeContainer.scale.setScalar(0.16);
    bladeContainer.rotation.x = Math.PI * 0.5;
    bladeContainer.position.z = -0.35;
    const blade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
    blade.position.y = 3.1;
    const coreRidge = new THREE.Mesh(this.godRidgeGeo, this.silverMat);
    coreRidge.position.y = 3.5;
    const guard = new THREE.Mesh(this.godGuardGeo, this.goldMat);
    guard.position.y = 6.25;
    const hilt = new THREE.Mesh(this.godHiltGeo, this.goldMat);
    hilt.position.y = 7.1;
    const pommel = new THREE.Mesh(this.godPommelGeo, this.spearHeadMat);
    pommel.position.y = 7.95;
    bladeContainer.add(blade, coreRidge, guard, hilt, pommel);
    const spinRing = new THREE.Mesh(this.waveCoreGeo, this.waveMat);
    spinRing.rotation.x = Math.PI * 0.5;
    spinRing.scale.setScalar(0.55);
    group.add(bladeContainer, spinRing);
    group.position.copy(startPos);
    this.scene.add(group);

    const tetherA = this.acquireBoltInstance();
    tetherA.matCore.opacity = 0.95;
    tetherA.matGlow.uniforms.uColor.value.setHex(0x38bdf8);
    tetherA.matGlow.uniforms.uOpacity.value = 0.85;
    tetherA.meshCore.geometry.setDrawRange(0, 0);
    tetherA.meshGlow.geometry.setDrawRange(0, 0);

    const tetherB = this.acquireBoltInstance();
    tetherB.matCore.opacity = 0.85;
    tetherB.matGlow.uniforms.uColor.value.setHex(0xbae6fd);
    tetherB.matGlow.uniforms.uOpacity.value = 0.62;
    tetherB.meshCore.geometry.setDrawRange(0, 0);
    tetherB.meshGlow.geometry.setDrawRange(0, 0);

    this.scene.add(tetherA.meshGlow, tetherA.meshCore, tetherB.meshCore);

    this.flashSkillLight(startPos, 0x7dd3fc, 6.5, 11);

    this.boomerangs.push({
      group,
      tetherA,
      tetherB,
      pos: startPos.clone(),
      startPos: startPos.clone(),
      apexPos: apexPos.clone(),
      age: 0,
      outboundDur: 0.38,
      returnDur: 0.46,
      outboundHitSet: new Set(),
      returnHitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
      getLeftHandPos: opts?.getLeftHandPos,
      onReturned: opts?.onReturned,
    });
  }

  /** Giant Flying Sword Energy Wave (supports custom crimson-gold or azure colors) */
  public launchSwordWave(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    opts?: { visualOnly?: boolean; outerHex?: number; coreHex?: number },
  ): void {
    const hasCustomTint = opts?.outerHex !== undefined || opts?.coreHex !== undefined;
    const outerMat = hasCustomTint
      ? createCrescentArcShader(opts?.outerHex ?? 0x38bdf8, 0.82, 0.95, 1.95, Math.PI * 0.42, false, false)
      : this.waveOuterMat;
    const coreMat = hasCustomTint
      ? createCrescentArcShader(opts?.coreHex ?? 0xe0f2fe, 0.98, 1.18, 1.72, Math.PI * 0.36, false, true)
      : this.waveMat;

    const group = new THREE.Group();
    const crescentOuter = new THREE.Mesh(this.waveOuterGeo, outerMat);
    crescentOuter.rotation.x = Math.PI * 0.5;
    crescentOuter.rotation.z = -Math.PI * 0.5;
    group.add(crescentOuter);

    const crescentCore = new THREE.Mesh(this.waveCoreGeo, coreMat);
    crescentCore.rotation.x = Math.PI * 0.5;
    crescentCore.rotation.z = -Math.PI * 0.5;
    group.add(crescentCore);

    const fin = new THREE.Mesh(this.waveCoreGeo, outerMat);
    fin.rotation.set(Math.PI * 0.32, 0, -Math.PI * 0.5);
    fin.scale.setScalar(0.82);
    group.add(fin);

    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    group.position.copy(origin);
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);

    this.scene.add(group);
    this.flashSkillLight(origin, opts?.outerHex ?? 0x38bdf8, 6.5, 11);

    this.swordWaves.push({
      group,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(23.5),
      age: 0,
      maxAge: 0.92,
      hitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
      customOuterMat: hasCustomTint ? outerMat : undefined,
      customCoreMat: hasCustomTint ? coreMat : undefined,
    });
  }

  /** Normal Bow Skill 2: Overhead Spinning Rune Circle + 3 Sky Lightning Arrows */
  public spawnSkyArrowRain(
    center: THREE.Vector3,
    targetMonster: DemonMonster | null,
    opts?: { visualOnly?: boolean },
  ): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(4.4, 1, 4.4);
    runeMesh.position.set(center.x, center.y + 6.6, center.z);
    runeMesh.frustumCulled = false;
    this.scene.add(runeMesh);

    this.arrowRains.push({
      runeMesh,
      runeMat,
      targetMonster,
      center: center.clone(),
      age: 0,
      maxAge: 1.55,
      shotsFired: 0,
      fallingArrows: [],
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Normal Bow Skill 3: Ground-Erupting Lightning Arrows */
  public spawnGroundArrowEruption(center: THREE.Vector3, getSurfaceHeight: (x: number, z: number) => number): void {
    const count = this.quality === 'low' ? 6 : this.quality === 'medium' ? 9 : 12;
    const innerRingCount = Math.max(2, Math.floor(count * 0.42));
    for (let i = 0; i < count; i++) {
      const ring = i < innerRingCount ? 0 : 1;
      const idxInRing = ring === 0 ? i : i - innerRingCount;
      const ringCount = ring === 0 ? innerRingCount : count - innerRingCount;
      const ang = (idxInRing / ringCount) * Math.PI * 2 + ring * 0.45;
      const rad = ring === 0 ? 1.75 : 3.75;
      const sx = center.x + Math.cos(ang) * rad;
      const sz = center.z + Math.sin(ang) * rad;
      const sy = getSurfaceHeight(sx, sz);

      const spear = new THREE.Group();
      const shaft = new THREE.Mesh(this.spearShaftGeo, this.spearShaftMat);
      shaft.position.y = 1.1;
      const head = new THREE.Mesh(this.spearHeadGeo, this.spearHeadMat);
      head.position.y = 2.32;
      spear.add(shaft, head);
      spear.position.set(sx, sy - 2.3, sz);
      spear.rotation.z = -Math.cos(ang) * 0.16;
      spear.rotation.x = Math.sin(ang) * 0.16;
      this.scene.add(spear);

      this.groundSpears.push({
        mesh: spear,
        basePos: new THREE.Vector3(sx, sy, sz),
        maxHeight: 2.1 + (i % 3) * 0.25,
        delay: ring * 0.08 + (idxInRing % 3) * 0.03,
        age: 0,
        maxAge: 0.95,
        erupted: false,
      });
    }
  }

  /** Seraph Sword Skill 4 (Beat 5) & Seraph Bow Skill 2: Colossal Sky God-Sword or Giant Magic Arrow Drop */
  public spawnGodDrop(targetPos: THREE.Vector3, isArrow: boolean, opts?: { visualOnly?: boolean }): void {
    const group = new THREE.Group();
    const skyY = targetPos.y + 16.5;

    if (!isArrow) {
      const blade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
      blade.position.y = 3.1;
      const coreRidge = new THREE.Mesh(this.godRidgeGeo, this.silverMat);
      coreRidge.position.y = 3.5;
      const guard = new THREE.Mesh(this.godGuardGeo, this.goldMat);
      guard.position.y = 6.25;
      const hilt = new THREE.Mesh(this.godHiltGeo, this.goldMat);
      hilt.position.y = 7.1;
      const pommel = new THREE.Mesh(this.godPommelGeo, this.spearHeadMat);
      pommel.position.y = 7.95;
      group.add(blade, coreRidge, guard, hilt, pommel);
    } else {
      const head = new THREE.Mesh(this.godArrowHeadGeo, this.spearHeadMat);
      head.position.y = 0.85;
      const collar = new THREE.Mesh(this.godArrowCollarGeo, this.goldMat);
      collar.position.y = 1.7;
      const shaft = new THREE.Mesh(this.godArrowShaftGeo, this.divineBladeMat);
      shaft.position.y = 4.05;
      for (let f = 0; f < 3; f++) {
        const a = (f / 3) * Math.PI * 2;
        const fletch = new THREE.Mesh(this.godArrowFletchGeo, this.goldMat);
        fletch.rotation.y = a;
        fletch.position.set(Math.sin(a) * 0.24, 5.85, Math.cos(a) * 0.24);
        group.add(fletch);
      }
      group.add(head, collar, shaft);
    }

    group.position.set(targetPos.x, skyY, targetPos.z);
    this.scene.add(group);

    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: isArrow ? 0x7dd3fc : 0xfef08a,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeSize = isArrow ? 5.6 : 6.8;
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(runeSize, 1, runeSize);
    runeMesh.position.set(targetPos.x, targetPos.y + 13.5, targetPos.z);
    runeMesh.frustumCulled = false;
    this.scene.add(runeMesh);

    this.flashSkillLight(group.position, isArrow ? 0x38bdf8 : 0xbae6fd, 8.5, 18);

    this.godDrops.push({
      group,
      runeMesh,
      runeMat,
      targetPos: targetPos.clone(),
      startY: skyY,
      age: 0,
      impactAge: 0.28,
      maxAge: 1.45,
      impacted: false,
      isArrow,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Radiant Avian / Phoenix Wing Projection behind arrow strike */
  public spawnWingBurst(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    primaryHex = 0xbae6fd,
    secondaryHex = 0xfef08a,
    scale = 1.0,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);
    group.scale.setScalar(scale);

    const matSky = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: primaryHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGold = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: secondaryHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    for (const side of [-1, 1]) {
      for (let f = 0; f < 6; f++) {
        const feather = new THREE.Mesh(this.unitQuadGeo, f % 2 === 0 ? matSky : matGold);
        feather.scale.set(0.95 - f * 0.08, 2.9 - f * 0.22, 1);
        feather.position.set(side * (1.25 + f * 0.42), 0.35 + f * 0.14, -0.35 - f * 0.12);
        feather.rotation.z = side * (-0.52 - f * 0.16);
        feather.rotation.y = side * -0.22;
        feather.frustumCulled = false;
        group.add(feather);
      }
    }

    this.scene.add(group);
    this.wingBursts.push({
      group,
      matSky,
      matGold,
      age: 0,
      maxAge: 0.72,
    });
  }

  /** Seraph Bow Skill 4: Ground + Sky Rune Circles & Compressing Lightning Prison Cage */
  public spawnLightningCage(center: THREE.Vector3, groundY: number, opts?: { visualOnly?: boolean }): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const groundRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    groundRune.scale.set(11.2, 1, 11.2);
    groundRune.position.set(center.x, groundY + 0.12, center.z);
    groundRune.frustumCulled = false;

    const skyRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    skyRune.scale.set(11.2, 1, 11.2);
    skyRune.position.set(center.x, groundY + 7.4, center.z);
    skyRune.frustumCulled = false;

    this.scene.add(groundRune, skyRune);

    const pillarCount = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
    const pillars: TransientBolt[] = [];
    for (let i = 0; i < pillarCount; i++) {
      const pl = this.acquireBoltInstance();
      pl.matCore.opacity = 0.95;
      pl.matGlow.uniforms.uColor.value.setHex(0x38bdf8);
      pl.matGlow.uniforms.uOpacity.value = 0.86;
      pl.meshCore.geometry.setDrawRange(0, 0);
      pl.meshGlow.geometry.setDrawRange(0, 0);
      this.scene.add(pl.meshGlow, pl.meshCore);
      pillars.push(pl);
    }

    _vMid.set(center.x, groundY + 3.5, center.z);
    this.flashSkillLight(_vMid, 0x38bdf8, 8.5, 18);

    this.cages.push({
      groundRune,
      skyRune,
      runeMat,
      pillars,
      center: center.clone(),
      groundY,
      age: 0,
      compressStart: 1.02,
      detonateAge: 1.62,
      maxAge: 2.1,
      tickCount: 0,
      compressSoundPlayed: false,
      detonated: false,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Glowing Lightning Hand Aura while character raises weapons skyward */
  public spawnHandChargeAura(
    duration: number,
    useBothHands: boolean,
    opts?: Pick<SkillSpawnContextOpts, 'getLeftHandPos' | 'getRightHandPos'>,
  ): void {
    const group = new THREE.Group();
    const orbMat = new THREE.SpriteMaterial({
      map: this.textures.sparkSprite,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const orb = new THREE.Sprite(orbMat);
    orb.scale.setScalar(1.25);
    group.add(orb);

    const bolt = this.acquireBoltInstance();
    bolt.matCore.opacity = 0.95;
    bolt.matGlow.uniforms.uColor.value.setHex(0x38bdf8);
    bolt.matGlow.uniforms.uOpacity.value = 0.88;
    bolt.meshCore.geometry.setDrawRange(0, 0);
    bolt.meshGlow.geometry.setDrawRange(0, 0);
    this.scene.add(group, bolt.meshGlow, bolt.meshCore);

    this.handAuras.push({
      group,
      orbMat,
      bolt,
      useBothHands,
      age: 0,
      maxAge: duration,
      getLeftHandPos: opts?.getLeftHandPos,
      getRightHandPos: opts?.getRightHandPos,
    });
  }

  private createSlashArcInstance() {
    const group = new THREE.Group();
    const outerMat = createCrescentArcShader(0x38bdf8, 0.92, 0.92, 1.88, Math.PI * 0.52, true, false);
    const coreMat = createCrescentArcShader(0xffffff, 0.98, 1.16, 1.62, Math.PI * 0.44, true, true);
    const outerMesh = new THREE.Mesh(this.slashCrescentOuterGeo, outerMat);
    const coreMesh = new THREE.Mesh(this.slashCrescentCoreGeo, coreMat);
    coreMesh.position.y = 0.02;
    group.add(outerMesh, coreMesh);
    group.frustumCulled = false;
    return { group, outerMesh, coreMesh, outerMat, coreMat };
  }

  private createVortexInstance() {
    const group = new THREE.Group();
    const bandMeshes: THREE.Mesh[] = [];
    const bandMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const mat = createVortexBandShader(i % 2 === 0 ? 0xfbbf24 : 0xfffbeb, i * 1.35);
      const mesh = new THREE.Mesh(this.vortexBandGeo, mat);
      const t = i / 3;
      const rad = 0.7 + t * 0.72;
      mesh.scale.set(rad, 0.85 + t * 0.45, rad);
      mesh.position.y = 0.45 + i * 0.68;
      mesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      mesh.frustumCulled = false;
      group.add(mesh);
      bandMeshes.push(mesh);
      bandMats.push(mat);
    }
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(3.2, 1, 3.2);
    runeMesh.position.y = 0.07;
    runeMesh.frustumCulled = false;
    group.add(runeMesh);
    group.frustumCulled = false;
    return { group, bandMeshes, bandMats, runeMesh, runeMat };
  }

  private createFissureInstance() {
    const group = new THREE.Group();
    const mainMat = createSoftBeamShader(0xf43f5e, 0.94, 1.9);
    const edgeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamA = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamA.rotation.y = Math.PI * 0.25;
    beamA.position.y = 0.05;
    const beamB = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamB.rotation.y = -Math.PI * 0.25;
    beamB.position.y = 0.055;
    const beamC = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamC.scale.set(0.75, 1, 0.75);
    beamC.position.y = 0.052;
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, edgeMat);
    runeMesh.scale.set(2.8, 1, 2.8);
    runeMesh.position.y = 0.04;
    group.add(beamA, beamB, beamC, runeMesh);
    group.frustumCulled = false;
    return { group, mainMat, edgeMat, runeMesh };
  }

  public spawnSlashCrescentBurst(
    origin: THREE.Vector3,
    yaw: number,
    pitch: number,
    roll: number,
    outerHex: number,
    coreHex: number,
    startScale = 0.78,
    endScale = 1.65,
    maxAge = 0.28,
    sweepSpeed = 7.5,
  ): void {
    const inst = this.slashArcPool.pop() ?? this.createSlashArcInstance();
    inst.outerMat.uniforms.uColor.value.setHex(outerHex);
    inst.coreMat.uniforms.uColor.value.setHex(coreHex);
    inst.outerMat.uniforms.uOpacity.value = 0.95;
    inst.coreMat.uniforms.uOpacity.value = 1.0;
    inst.group.position.copy(origin);
    inst.group.rotation.set(pitch, yaw, roll, 'YXZ');
    inst.group.scale.setScalar(startScale);
    inst.outerMesh.rotation.y = -0.55;
    inst.coreMesh.rotation.y = -0.55;
    this.scene.add(inst.group);

    this.slashArcs.push({
      ...inst,
      age: 0,
      maxAge,
      startScale,
      endScale,
      sweepSpeed,
      baseZ: roll,
    });
  }

  public spawnVortexCyclone(
    center: THREE.Vector3,
    groundY: number,
    outerHex: number,
    coreHex: number,
    radius = 2.4,
    height = 1.15,
    spinDir = 1,
    maxAge = 0.72,
  ): void {
    const inst = this.vortexPool.pop() ?? this.createVortexInstance();
    for (let i = 0; i < inst.bandMats.length; i++) {
      inst.bandMats[i].uniforms.uColor.value.setHex(i % 2 === 0 ? outerHex : coreHex);
      inst.bandMats[i].uniforms.uOpacity.value = 0.72;
      inst.bandMats[i].uniforms.uTime.value = 0;
    }
    inst.runeMat.color.setHex(outerHex);
    inst.runeMat.opacity = 0.88;
    inst.group.position.set(center.x, groundY + 0.06, center.z);
    inst.group.scale.set(radius * 0.55, height, radius * 0.55);
    this.scene.add(inst.group);

    this.vortexCyclones.push({
      ...inst,
      center: center.clone(),
      groundY,
      age: 0,
      maxAge,
      targetScale: radius * 0.72,
      spinDir,
      sparkTimer: 0,
      sparkHex: coreHex,
    });
  }

  public spawnGroundFissure(
    center: THREE.Vector3,
    yaw: number,
    groundY: number,
    mainHex: number,
    edgeHex: number,
    targetScale = 1.65,
    maxAge = 0.62,
  ): void {
    const inst = this.fissurePool.pop() ?? this.createFissureInstance();
    inst.mainMat.uniforms.uColor.value.setHex(mainHex);
    inst.edgeMat.color.setHex(edgeHex);
    inst.mainMat.uniforms.uOpacity.value = 0.96;
    inst.edgeMat.opacity = 0.88;
    inst.group.position.set(center.x, groundY + 0.05, center.z);
    inst.group.rotation.set(0, yaw, 0);
    inst.group.scale.setScalar(0.35);
    this.scene.add(inst.group);

    this.groundFissures.push({
      ...inst,
      age: 0,
      maxAge,
      targetScale,
    });
  }

  public spawnStarlightBurst(center: THREE.Vector3, groundY: number, _forwardDir: THREE.Vector3): void {
    _vMid.set(center.x, groundY, center.z);
    this.spawnGroundFissure(center, Math.random() * Math.PI, groundY, 0xe0f2fe, 0x38bdf8, 1.85, 0.68);
    this.spawnSlashCrescentBurst(
      _vA.set(center.x, center.y + 0.45, center.z),
      Math.random() * Math.PI,
      0.35,
      0.65,
      0x7dd3fc,
      0xffffff,
      0.7,
      2.3,
      0.36,
      9.0,
    );
    this.spawnSlashCrescentBurst(
      _vA,
      Math.random() * Math.PI,
      -0.35,
      -0.65,
      0xfef08a,
      0xe0f2fe,
      0.7,
      2.1,
      0.36,
      -9.0,
    );
    this.spawnRadialLightningBurst(center, 5.4, 8, 0xe0f2fe);
    this.spawnInstancedSparks(center, 34, 0xfef08a, 10.2, 1.35);
    this.flashSkillLight(center, 0xe0f2fe, 10.5, 16);
  }

  private createDsBurstInstance() {
    const group = new THREE.Group();
    const ringMat = createRadialRingShader(0xfbbf24, 0.92, 0.62, 1.0);
    const crossMat = createSoftBeamShader(0xe2e8f0, 0.92, 2.2);
    const ringMesh = new THREE.Mesh(this.dsRingGeo, ringMat);
    const crossMesh = new THREE.Mesh(this.dsCrossGeo, crossMat);
    const crossMeshB = new THREE.Mesh(this.dsCrossGeo, crossMat);
    crossMeshB.rotation.z = Math.PI * 0.5;
    crossMesh.add(crossMeshB);
    crossMesh.rotation.x = -Math.PI * 0.5;
    crossMesh.position.y = 0.04;
    group.add(ringMesh, crossMesh);
    group.frustumCulled = false;
    return { group, ringMesh, ringMat, crossMesh, crossMat };
  }

  public spawnInstancedSparks(
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    speed = 7.5,
    sizeScale = 1.0,
  ): void {
    const scaledCount =
      this.quality === 'low'
        ? Math.max(4, Math.round(count * 0.4))
        : this.quality === 'medium'
          ? Math.max(7, Math.round(count * 0.7))
          : count;
    _sparkColor.setHex(colorHex);
    for (let i = 0; i < scaledCount; i++) {
      const slot = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_INSTANCED_SPARKS;
      const ang = Math.random() * Math.PI * 2;
      const elev = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.sparkActive[slot] = 1;
      this.sparkPx[slot] = origin.x + (Math.random() - 0.5) * 0.35;
      this.sparkPy[slot] = origin.y + Math.random() * 0.4;
      this.sparkPz[slot] = origin.z + (Math.random() - 0.5) * 0.35;
      this.sparkVx[slot] = Math.cos(ang) * spd;
      this.sparkVy[slot] = elev * spd * 0.65;
      this.sparkVz[slot] = Math.sin(ang) * spd;
      this.sparkAge[slot] = 0;
      this.sparkMaxAge[slot] = 0.28 + Math.random() * 0.26;
      this.sparkSize[slot] = (0.7 + Math.random() * 0.75) * sizeScale;
      this.instSparkMesh.setColorAt(slot, _sparkColor);
    }
    if (this.instSparkMesh.instanceColor) {
      this.instSparkMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnDualSwordSkillVfx(
    preset: string,
    beat: string,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    opts?: { visualOnly?: boolean; groundY?: number; beatIndex?: number },
  ): void {
    const groundY = opts?.groundY ?? origin.y - 1.15;
    const yaw = Math.atan2(forwardDir.x, forwardDir.z);
    const beatIdx = opts?.beatIndex ?? 0;

    let ringHex = 0xe2e8f0;
    let crossHex = 0xfbbf24;
    let sparkHex = 0xfde047;
    let endScale = 3.1;
    let duration = 0.38;

    if (preset.includes('crimson')) {
      ringHex = 0xf43f5e;
      crossHex = 0xfbbf24;
      sparkHex = 0xf43f5e;
      endScale = 4.2;
      duration = 0.44;
    } else if (preset.includes('gold')) {
      ringHex = 0xfbbf24;
      crossHex = 0xfffbeb;
      sparkHex = 0xfde047;
      endScale = 3.7;
      duration = 0.4;
    } else {
      ringHex = 0x94a3b8;
      crossHex = 0x7dd3fc;
      sparkHex = 0xe2e8f0;
    }

    const burst = this.dsBurstPool.pop() ?? this.createDsBurstInstance();
    burst.ringMat.uniforms.uColor.value.setHex(ringHex);
    burst.crossMat.uniforms.uColor.value.setHex(crossHex);
    burst.ringMat.uniforms.uOpacity.value = 0.92;
    burst.crossMat.uniforms.uOpacity.value = 0.88;
    burst.group.position.set(origin.x, groundY + 0.08, origin.z);
    burst.group.scale.setScalar(0.5);
    burst.group.rotation.y = yaw;
    this.scene.add(burst.group);

    this.dsBursts.push({
      ...burst,
      age: 0,
      maxAge: duration,
      startScale: 0.5,
      endScale,
      spinSpeed: preset.includes('cyclone') || preset.includes('vortex') ? 9.2 : 3.0,
      baseOpacity: 0.88,
    });

    const strikePos = _vA.copy(origin).addScaledVector(forwardDir, 0.85);
    strikePos.y = Math.max(groundY + 1.18, origin.y);

    if (preset === 'steel_cross_cleave') {
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.25, 0.62, 0x38bdf8, 0xf8fafc, 0.72, 1.65, 0.26, 8.5);
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.25, -0.62, 0xfbbf24, 0xffffff, 0.72, 1.65, 0.26, -8.5);
    } else if (preset === 'gold_cyclone_ring') {
      if (beat === 'ds_spin') {
        this.spawnVortexCyclone(origin, groundY, 0xfbbf24, 0xfffbeb, 2.25, 1.05, 1, 0.62);
      }
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.08, 0.14, 0xfbbf24, 0xfffbeb, 0.85, 2.15, 0.32, 11.5);
    } else if (preset === 'steel_gold_pierce') {
      if (beat === 'ds_lunge') {
        this.spawnLightningBolt(origin, _vB.copy(origin).addScaledVector(forwardDir, 4.2), {
          maxAge: 0.22,
          jag: 0.22,
          width: 0.048,
          branches: 2,
          glowHex: 0xfde047,
        });
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.0, Math.PI * 0.5, 0x7dd3fc, 0xffffff, 0.55, 1.45, 0.22, 10.0);
      } else {
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.18, 0.45, 0xfbbf24, 0xffffff, 0.8, 1.85, 0.28, 9.0);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.18, -0.45, 0x94a3b8, 0xe0f2fe, 0.8, 1.85, 0.28, -9.0);
      }
    } else if (preset === 'gold_crimson_flurry') {
      const sideSign = beatIdx % 2 === 0 ? 1 : -1;
      this.spawnSlashCrescentBurst(
        strikePos,
        yaw,
        0.15,
        sideSign * 0.55,
        beat === 'ds_impact' ? 0xf43f5e : 0xfbbf24,
        0xfffbeb,
        0.75,
        beat === 'ds_impact' ? 2.1 : 1.55,
        0.24,
        sideSign * 11.0,
      );
    } else if (preset === 'crimson_x_fissure') {
      if (beat === 'ds_charge') {
        this.spawnHandChargeAura(0.38, true);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xf43f5e, 0xfbbf24, 1.85, 0.65);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.35, 0.72, 0xf43f5e, 0xfef08a, 0.8, 2.15, 0.32, 9.0);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.35, -0.72, 0xfbbf24, 0xffffff, 0.8, 2.15, 0.32, -9.0);
        this.spawnRadialLightningBurst(strikePos, 4.4, 6, 0xf43f5e);
      }
    } else if (preset === 'gold_tempest_vortex') {
      if (beat === 'ds_vortex') {
        this.spawnVortexCyclone(origin, groundY, 0xfbbf24, 0xf43f5e, 2.75, 1.25, beatIdx % 2 === 0 ? 1 : -1, 0.55);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xfbbf24, 0xf43f5e, 1.75, 0.52);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.1, 0.12, 0xfde047, 0xffffff, 0.9, 2.45, 0.34, 12.0);
      }
    } else if (preset === 'steel_gold_ascension') {
      if (beat === 'ds_upper') {
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.15, Math.PI * 0.48, 0x38bdf8, 0xffffff, 0.78, 1.9, 0.28, 10.5);
        this.spawnSlashCrescentBurst(strikePos, yaw, -0.15, -Math.PI * 0.48, 0xfbbf24, 0xfffbeb, 0.78, 1.9, 0.28, -10.5);
      } else if (beat === 'ds_jump') {
        this.spawnVortexCyclone(origin, groundY, 0x7dd3fc, 0xfbbf24, 1.65, 1.4, 1, 0.45);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xfbbf24, 0x38bdf8, 1.8, 0.62);
        this.spawnRadialLightningBurst(strikePos, 4.6, 7, 0xfde047);
      }
    } else if (preset === 'crimson_phantom_barrage') {
      if (beat === 'ds_wave') {
        this.launchSwordWave(strikePos, forwardDir, {
          visualOnly: opts?.visualOnly,
          outerHex: 0xf43f5e,
          coreHex: 0xfef08a,
        });
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.12, 0.3, 0xf43f5e, 0xfef08a, 0.9, 2.15, 0.3, 9.5);
      } else {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.2, sgn * 0.58, 0xe11d48, 0xfde047, 0.72, 1.72, 0.22, sgn * 12.0);
      }
    } else if (preset === 'crimson_gold_judgement') {
      if (beat === 'ds_judgement_cast') {
        this.spawnVortexCyclone(origin, groundY, 0xf43f5e, 0xfbbf24, 3.0, 1.45, 1, 0.72);
        this.spawnHandChargeAura(0.45, true);
      } else if (beat === 'ds_judgement_flurry') {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.14, sgn * 0.45, 0xf43f5e, 0xfef08a, 0.95, 2.35, 0.28, sgn * 12.5);
      } else if (beat === 'ds_judgement_finish') {
        this.spawnGroundFissure(origin, yaw, groundY, 0xf43f5e, 0xfbbf24, 2.35, 0.85);
        this.spawnGodDrop(_vB.set(origin.x, groundY, origin.z), false, { visualOnly: true });
        this.spawnRadialLightningBurst(strikePos, 6.2, 10, 0xf43f5e);
        this.spawnInstancedSparks(strikePos, 44, 0xfbbf24, 11.4, 1.55);
      }
    }

    this.spawnInstancedSparks(
      strikePos,
      preset.includes('judgement') ? 32 : 18,
      sparkHex,
      8.8,
      preset.includes('judgement') ? 1.35 : 1.0,
    );
    this.flashSkillLight(strikePos, ringHex, preset.includes('judgement') ? 10 : 6.5, 13);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    monsters: DemonMonster[],
    crystals: InteractiveCrystal[],
    cb: SkillCallbacks,
  ): void {
    // Decay static skill point lights
    for (let i = 0; i < this.skillLights.length; i++) {
      const pt = this.skillLights[i];
      if (pt.intensity > 0) {
        pt.intensity = Math.max(0, pt.intensity - this.skillLightDecay[i] * dt);
      }
    }

    // 1. Transient Jagged Lightning Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const p = b.age / b.maxAge;
      if (p >= 1) {
        this.recycleBolt(b);
        this.bolts.splice(i, 1);
        continue;
      }

      b.reseedTimer -= dt;
      if (b.reseedTimer <= 0) {
        b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
        const seed = Math.random() * 100;
        populateBoltGeometry(b.meshCore.geometry, b.start, b.end, b.segments, b.jag, b.width * 0.52, b.branches, seed);
        populateBoltGeometry(b.meshGlow.geometry, b.start, b.end, b.segments, b.jag, b.width * 1.65, b.branches, seed);
      }

      const fade = Math.pow(1 - p, 1.35);
      b.matCore.opacity = fade;
      b.matGlow.uniforms.uOpacity.value = fade * 0.92;
    }

    // 2. Throwing Boomerang Shield + Live Hand Lightning Tether
    for (let i = this.boomerangs.length - 1; i >= 0; i--) {
      const bm = this.boomerangs[i];
      bm.age += dt;
      if (bm.getLeftHandPos) {
        bm.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }

      let finished = false;
      if (bm.age <= bm.outboundDur) {
        const t = bm.age / bm.outboundDur;
        const ease = 1 - Math.pow(1 - t, 2);
        bm.pos.lerpVectors(bm.startPos, bm.apexPos, ease);
        bm.pos.y += Math.sin(t * Math.PI) * 0.35;
      } else {
        const rt = (bm.age - bm.outboundDur) / bm.returnDur;
        if (rt >= 1) {
          finished = true;
        } else {
          const ease = rt * rt * (3 - 2 * rt);
          bm.pos.lerpVectors(bm.apexPos, _vA, ease);
          bm.pos.y += Math.sin(rt * Math.PI) * 0.28;
        }
      }

      bm.group.position.copy(bm.pos);
      bm.group.rotation.y += dt * 26;
      if (this.quality !== 'low') {
        this.skillLights[0].position.copy(bm.pos);
        this.skillLights[0].intensity = 5.5;
      }

      // Live natural lightning tether pulling between hand & spinning shield
      const seed = bm.age * 35;
      const tetherSegs = this.quality === 'low' ? 6 : 10;
      const tetherBranches = this.quality === 'low' ? 0 : 1;
      populateBoltGeometry(bm.tetherA.meshCore.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.028, tetherBranches, seed);
      populateBoltGeometry(bm.tetherA.meshGlow.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.078, tetherBranches, seed);
      populateBoltGeometry(bm.tetherB.meshCore.geometry, _vA, bm.pos, Math.max(5, tetherSegs - 2), 0.34, 0.022, 0, seed + 19.4);

      bm.sparkTimer -= dt;
      if (bm.sparkTimer <= 0) {
        bm.sparkTimer = this.quality === 'low' ? 0.08 : 0.045;
        cb.spawnSparks(bm.pos, _up, 4, 0x7dd3fc);
      }

      const isReturning = bm.age > bm.outboundDur;
      const hitSet = isReturning ? bm.returnHitSet : bm.outboundHitSet;
      for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
        const m = monsters[mIdx];
        if (m.state === 'dead') continue;
        if (Math.abs(m.position.y - bm.pos.y) > 6.2) continue;
        if (hitSet.has(m)) continue;
        const mY = m.position.y + m.stats.hpBarHeight * 0.48;
        const d = Math.hypot(m.position.x - bm.pos.x, (mY - bm.pos.y) * 0.75, m.position.z - bm.pos.z);
        if (d < 1.65 + m.stats.bodyRadius * 0.7) {
          hitSet.add(m);
          if (!bm.visualOnly) {
            _vDir.subVectors(m.position, playerPos).normalize();
            cb.onMonsterHit(m, isReturning ? 44 : 50, bm.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(bm.pos, _up, 20, 0x7dd3fc);
          this.spawnLightningBolt(_vA, bm.pos, { maxAge: 0.22, jag: 0.28, width: 0.04, branches: 2 });
        }
      }

      if (finished) {
        this.scene.remove(bm.group);
        this.recycleBolt(bm.tetherA);
        this.recycleBolt(bm.tetherB);
        this.boomerangs.splice(i, 1);
        if (bm.onReturned) {
          bm.onReturned();
        } else {
          cb.onShieldReturned?.();
        }
        if (!bm.visualOnly) {
          cb.onPlaySound?.('catch');
        }
      }
    }

    // 3. Giant Sword Energy Waves
    for (let i = this.swordWaves.length - 1; i >= 0; i--) {
      const w = this.swordWaves[i];
      w.age += dt;
      w.pos.addScaledVector(w.vel, dt);
      const gy = cb.getSurfaceHeight(w.pos.x, w.pos.z, w.pos.y);
      w.pos.y = Math.max(gy + 1.15, w.pos.y);
      w.group.position.copy(w.pos);

      const scaleBoost = 1 + (w.age / w.maxAge) * 0.45;
      w.group.scale.setScalar(scaleBoost);
      if (w.customOuterMat && w.customCoreMat) {
        const wFade = Math.max(0, 1 - Math.pow(w.age / w.maxAge, 2.4));
        w.customOuterMat.uniforms.uOpacity.value = wFade * 0.85;
        w.customCoreMat.uniforms.uOpacity.value = wFade * 0.98;
      }

      w.sparkTimer -= dt;
      if (w.sparkTimer <= 0) {
        w.sparkTimer = this.quality === 'low' ? 0.075 : 0.04;
        cb.spawnSparks(w.pos, _up, 4, 0x7dd3fc);
      }

      for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
        const m = monsters[mIdx];
        if (m.state === 'dead' || w.hitSet.has(m)) continue;
        if (Math.abs(m.position.y - w.pos.y) > 6.2) continue;
        const d = Math.hypot(m.position.x - w.pos.x, m.position.z - w.pos.z);
        if (d < 2.25 + m.stats.bodyRadius * 0.75) {
          w.hitSet.add(m);
          if (!w.visualOnly) {
            _vDir.copy(w.vel).normalize();
            cb.onMonsterHit(m, 76, w.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(w.pos, _up, 24, 0xfde047);
          _vA.set(m.position.x, m.position.y + 3.2, m.position.z);
          _vB.set(m.position.x, m.position.y + 0.3, m.position.z);
          this.spawnLightningBolt(_vA, _vB, { maxAge: 0.25, jag: 0.28, width: 0.048, branches: 2 });
        }
      }

      if (w.age >= w.maxAge) {
        this.scene.remove(w.group);
        w.customOuterMat?.dispose();
        w.customCoreMat?.dispose();
        this.swordWaves.splice(i, 1);
      }
    }

    // 4. Overhead Magic Rune + 3 Blue-Lightning Sky Arrows
    for (let i = this.arrowRains.length - 1; i >= 0; i--) {
      const ar = this.arrowRains[i];
      ar.age += dt;
      if (ar.targetMonster && ar.targetMonster.state !== 'dead') {
        ar.center.lerp(ar.targetMonster.position, Math.min(1, dt * 6));
      }
      ar.runeMesh.position.set(ar.center.x, ar.center.y + 6.8, ar.center.z);
      ar.runeMesh.rotation.y += dt * 2.8;

      const fadeIn = Math.min(1, ar.age / 0.2);
      const fadeOut = ar.age > ar.maxAge - 0.35 ? Math.max(0, (ar.maxAge - ar.age) / 0.35) : 1;
      ar.runeMat.opacity = fadeIn * fadeOut * 0.92;
      const runeScale = 4.4 * (0.85 + Math.sin(ar.age * 6) * 0.06);
      ar.runeMesh.scale.set(runeScale, 1, runeScale);

      const dropTimes = [0.28, 0.5, 0.72];
      while (ar.shotsFired < dropTimes.length && ar.age >= dropTimes[ar.shotsFired]) {
        const idx = ar.shotsFired;
        ar.shotsFired++;
        const offsetX = (idx - 1) * 0.72;
        const offsetZ = idx === 1 ? -0.45 : 0.38;
        const dropStart = new THREE.Vector3(ar.center.x + offsetX, ar.center.y + 6.7, ar.center.z + offsetZ);

        const arrowGrp = new THREE.Group();
        const shaft = new THREE.Mesh(this.skyArrowShaftGeo, this.spearShaftMat);
        const head = new THREE.Mesh(this.skyArrowHeadGeo, this.spearHeadMat);
        head.rotation.x = Math.PI;
        head.position.y = -0.82;
        arrowGrp.add(shaft, head);
        arrowGrp.position.copy(dropStart);
        this.scene.add(arrowGrp);

        ar.fallingArrows.push({
          mesh: arrowGrp,
          pos: dropStart,
          velY: -29,
          done: false,
        });
        cb.onPlaySound?.('lightning');
      }

      for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
        const fa = ar.fallingArrows[fIdx];
        if (fa.done) continue;
        fa.pos.y += fa.velY * dt;
        fa.mesh.position.copy(fa.pos);
        const gy = cb.getSurfaceHeight(fa.pos.x, fa.pos.z, fa.pos.y);
        if (fa.pos.y <= gy + 0.35) {
          fa.done = true;
          fa.pos.y = gy;
          this.scene.remove(fa.mesh);

          _vA.set(fa.pos.x, gy + 6.7, fa.pos.z);
          this.spawnLightningBolt(_vA, fa.pos, { maxAge: 0.28, jag: 0.32, width: 0.055, branches: 2, withLight: true });
          cb.spawnShockwave(fa.pos, 0x38bdf8);
          cb.spawnSparks(fa.pos, _up, 20, 0x7dd3fc);
          if (!ar.visualOnly) {
            cb.onCameraShake(0.12);
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.abs(m.position.y - fa.pos.y) > 6.2) continue;
              if (Math.hypot(m.position.x - fa.pos.x, m.position.z - fa.pos.z) < 3.2 + m.stats.bodyRadius * 0.7) {
                cb.onMonsterHit(m, 54, fa.pos, _up);
              }
            }
          }
        }
      }

      if (ar.age >= ar.maxAge) {
        this.scene.remove(ar.runeMesh);
        ar.runeMat.dispose();
        for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
          const fa = ar.fallingArrows[fIdx];
          if (!fa.done) this.scene.remove(fa.mesh);
        }
        this.arrowRains.splice(i, 1);
      }
    }

    // 5. Ground-Erupting Lightning Spears (Normal Bow 3)
    for (let i = this.groundSpears.length - 1; i >= 0; i--) {
      const gs = this.groundSpears[i];
      gs.age += dt;
      if (gs.age < gs.delay) continue;
      const t = (gs.age - gs.delay) / (gs.maxAge - gs.delay);
      if (t >= 1) {
        this.scene.remove(gs.mesh);
        this.groundSpears.splice(i, 1);
        continue;
      }
      if (!gs.erupted) {
        gs.erupted = true;
        _vA.set(gs.basePos.x, gs.basePos.y + gs.maxHeight + 0.5, gs.basePos.z);
        this.spawnLightningBolt(gs.basePos, _vA, { maxAge: 0.28, jag: 0.24, width: 0.036, branches: 1 });
        cb.spawnSparks(gs.basePos, _up, 7, 0x7dd3fc);
      }
      const rise = t < 0.16 ? t / 0.16 : t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      gs.mesh.position.y = gs.basePos.y - 2.3 + rise * (gs.maxHeight + 0.1);
    }

    // 6. Colossal God Sword / Giant Celestial Sky-Arrow Drops
    for (let i = this.godDrops.length - 1; i >= 0; i--) {
      const gd = this.godDrops[i];
      gd.age += dt;
      gd.runeMesh.rotation.y += dt * 2.2;

      if (!gd.impacted) {
        const dropT = Math.min(1, gd.age / gd.impactAge);
        const ease = dropT * dropT * dropT;
        gd.group.position.y = THREE.MathUtils.lerp(gd.startY, gd.targetPos.y - 0.45, ease);

        if (dropT >= 1) {
          gd.impacted = true;
          if (!gd.visualOnly) {
            cb.onPlaySound?.('divine');
            cb.onCameraShake(gd.isArrow ? 0.32 : 0.42);
          }
          cb.spawnShockwave(gd.targetPos, gd.isArrow ? 0x38bdf8 : 0xfef08a);
          cb.spawnShockwave(gd.targetPos, 0xbae6fd);
          cb.spawnSparks(gd.targetPos, _up, 42, gd.isArrow ? 0x7dd3fc : 0xfef08a);
          this.flashSkillLight(gd.targetPos, gd.isArrow ? 0x38bdf8 : 0xfef08a, 10, 18);

          const dropBoltCount = this.quality === 'low' ? 3 : this.quality === 'medium' ? 4 : 6;
          for (let b = 0; b < dropBoltCount; b++) {
            const ang = (b / dropBoltCount) * Math.PI * 2 + Math.random() * 0.35;
            const r = 1.6 + Math.random() * 2.6;
            _vA.set(gd.targetPos.x + Math.cos(ang) * r * 0.55, gd.targetPos.y + 13.5, gd.targetPos.z + Math.sin(ang) * r * 0.55);
            _vB.set(gd.targetPos.x + Math.cos(ang) * r, gd.targetPos.y, gd.targetPos.z + Math.sin(ang) * r);
            this.spawnLightningBolt(_vA, _vB, {
              maxAge: 0.42,
              jag: 0.48,
              width: 0.068,
              branches: 3,
              glowHex: gd.isArrow ? 0x38bdf8 : 0x7dd3fc,
              withLight: false,
            });
          }

          if (!gd.visualOnly) {
            const radius = gd.isArrow ? 6.5 : 7.2;
            const dmg = gd.isArrow ? 125 : 140;
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.abs(m.position.y - gd.targetPos.y) > 6.2) continue;
              if (Math.hypot(m.position.x - gd.targetPos.x, m.position.z - gd.targetPos.z) < radius + m.stats.bodyRadius * 0.7) {
                _vDir.subVectors(m.position, gd.targetPos).normalize();
                cb.onMonsterHit(m, dmg, gd.targetPos, _vDir);
              }
            }
          }
        }
      } else {
        const postT = (gd.age - gd.impactAge) / (gd.maxAge - gd.impactAge);
        const fade = Math.max(0, 1 - Math.max(0, postT - 0.45) / 0.55);
        gd.runeMat.opacity = fade * 0.85;
        gd.group.scale.y = Math.max(0.01, fade);
        if (gd.age >= gd.maxAge) {
          this.scene.remove(gd.group, gd.runeMesh);
          gd.runeMat.dispose();
          this.godDrops.splice(i, 1);
        }
      }
    }

    // 7. Giant Radiant Avian Wing Burst (Seraph Bow 1)
    for (let i = this.wingBursts.length - 1; i >= 0; i--) {
      const wb = this.wingBursts[i];
      wb.age += dt;
      const p = wb.age / wb.maxAge;
      if (p >= 1) {
        this.scene.remove(wb.group);
        wb.matSky.dispose();
        wb.matGold.dispose();
        this.wingBursts.splice(i, 1);
        continue;
      }
      const expand = 0.72 + p * 1.18;
      wb.group.scale.set(expand, expand, 1);
      const alpha = Math.sin(p * Math.PI) * 0.92;
      wb.matSky.opacity = alpha;
      wb.matGold.opacity = alpha;
    }

    // 8. Dual Magic Rune + Compressing Lightning Prison Cage (Seraph Bow 4)
    for (let i = this.cages.length - 1; i >= 0; i--) {
      const cg = this.cages[i];
      cg.age += dt;
      const p = cg.age / cg.maxAge;

      if (p >= 1) {
        this.scene.remove(cg.groundRune, cg.skyRune);
        cg.runeMat.dispose();
        for (let k = 0; k < cg.pillars.length; k++) {
          this.recycleBolt(cg.pillars[k]);
        }
        this.cages.splice(i, 1);
        continue;
      }

      cg.groundRune.rotation.y += dt * 1.8;
      cg.skyRune.rotation.y -= dt * 2.2;

      let cageRadius = 5.2;
      if (cg.age >= cg.compressStart && cg.age < cg.detonateAge) {
        if (!cg.compressSoundPlayed) {
          cg.compressSoundPlayed = true;
          cb.onPlaySound?.('compress');
        }
        const ct = (cg.age - cg.compressStart) / (cg.detonateAge - cg.compressStart);
        const ease = ct * ct;
        cageRadius = THREE.MathUtils.lerp(5.2, 0.42, ease);
        cg.skyRune.position.y = THREE.MathUtils.lerp(cg.groundY + 7.4, cg.groundY + 2.2, ease);
      } else if (cg.age >= cg.detonateAge) {
        cageRadius = 0.42;
      }

      const ringWorldSize = Math.max(0.06, cageRadius / 5.2) * 11.2;
      cg.groundRune.scale.set(ringWorldSize, 1, ringWorldSize);
      cg.skyRune.scale.set(ringWorldSize, 1, ringWorldSize);

      const runeAlpha =
        cg.age < 0.25
          ? (cg.age / 0.25) * 0.92
          : cg.age >= cg.detonateAge
            ? Math.max(0, 1 - (cg.age - cg.detonateAge) / (cg.maxAge - cg.detonateAge)) * 0.85
            : 0.92;
      cg.runeMat.opacity = runeAlpha;

      const pillarVisible = cg.age < cg.detonateAge + 0.12;
      const pillarSegs = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
      const pillarBranches = this.quality === 'low' ? 0 : 1;
      for (let k = 0; k < cg.pillars.length; k++) {
        const pl = cg.pillars[k];
        pl.meshCore.visible = pillarVisible;
        pl.meshGlow.visible = pillarVisible;
        if (!pillarVisible) continue;
        const ang = (k / cg.pillars.length) * Math.PI * 2 + cg.age * 0.85;
        const px = cg.center.x + Math.cos(ang) * cageRadius;
        const pz = cg.center.z + Math.sin(ang) * cageRadius;
        _vA.set(px, cg.groundY + 0.1, pz);
        _vB.set(px, cg.skyRune.position.y, pz);
        const seed = cg.age * 42 + k * 7.3;
        populateBoltGeometry(pl.meshCore.geometry, _vA, _vB, pillarSegs, 0.26, 0.036, pillarBranches, seed);
        populateBoltGeometry(pl.meshGlow.geometry, _vA, _vB, pillarSegs, 0.26, 0.11, pillarBranches, seed);
      }

      const tickInterval = 0.36;
      if (cg.age < cg.detonateAge && cg.age >= (cg.tickCount + 1) * tickInterval) {
        cg.tickCount++;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('lightning');
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.abs(m.position.y - cg.groundY) > 6.2) continue;
            const dist = Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z);
            if (dist < cageRadius + 0.8 + m.stats.bodyRadius * 0.7) {
              const pull = m.isBoss ? 0.14 : 0.35;
              m.position.x = THREE.MathUtils.lerp(m.position.x, cg.center.x, pull);
              m.position.z = THREE.MathUtils.lerp(m.position.z, cg.center.z, pull);
              cb.onMonsterHit(m, 20, m.position, _up);
            }
          }
        }
      }

      if (!cg.detonated && cg.age >= cg.detonateAge) {
        cg.detonated = true;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('divine');
          cb.onCameraShake(0.45);
        }
        _vMid.set(cg.center.x, cg.groundY + 0.15, cg.center.z);
        cb.spawnShockwave(_vMid, 0x38bdf8);
        cb.spawnShockwave(_vMid, 0xfef08a);
        cb.spawnSparks(_vMid, _up, 48, 0xbae6fd);
        this.flashSkillLight(_vMid, 0x38bdf8, 12, 18);
        _vA.set(cg.center.x, cg.groundY + 1.4, cg.center.z);
        this.spawnRadialLightningBurst(_vA, 7.8, 12, 0x38bdf8);

        if (!cg.visualOnly) {
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.abs(m.position.y - cg.groundY) > 6.2) continue;
              if (Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z) < 6.8 + m.stats.bodyRadius * 0.7) {
                _vDir.subVectors(m.position, _vMid).normalize();
                cb.onMonsterHit(m, 155, _vMid, _vDir);
              }
            }
          }
      }
    }

    // 9. Hand Lightning Charge Aura
    for (let i = this.handAuras.length - 1; i >= 0; i--) {
      const ha = this.handAuras[i];
      ha.age += dt;
      if (ha.age >= ha.maxAge) {
        this.scene.remove(ha.group);
        ha.orbMat.dispose();
        this.recycleBolt(ha.bolt);
        this.handAuras.splice(i, 1);
        continue;
      }

      if (ha.getLeftHandPos) {
        ha.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }
      if (ha.useBothHands) {
        if (ha.getRightHandPos) {
          ha.getRightHandPos(_vB);
        } else {
          cb.getRightHandWorldPos(_vB);
        }
        ha.group.position.lerpVectors(_vA, _vB, 0.5);
      } else {
        ha.group.position.copy(_vA);
        _vC.set(0, 1.35, 0);
        _vB.copy(_vA).add(_vC);
      }
      const pulse = 0.9 + Math.sin(ha.age * 24) * 0.25;
      ha.group.scale.setScalar(pulse);
      const fade = ha.age > ha.maxAge - 0.25 ? (ha.maxAge - ha.age) / 0.25 : 1;
      ha.orbMat.opacity = fade * 0.88;

      const seed = ha.age * 45;
      const segs = this.quality === 'low' ? 5 : 8;
      populateBoltGeometry(ha.bolt.meshCore.geometry, _vA, _vB, segs, 0.22, 0.025, 1, seed);
      populateBoltGeometry(ha.bolt.meshGlow.geometry, _vA, _vB, segs, 0.22, 0.068, 1, seed);
    }

    // 10. Pooled Dual-Swords Expanding Ring / Cross Bursts
    for (let i = this.dsBursts.length - 1; i >= 0; i--) {
      const db = this.dsBursts[i];
      db.age += dt;
      const p = db.age / db.maxAge;
      if (p >= 1) {
        this.scene.remove(db.group);
        if (this.dsBurstPool.length < 24) {
          this.dsBurstPool.push({
            group: db.group,
            ringMesh: db.ringMesh,
            ringMat: db.ringMat,
            crossMesh: db.crossMesh,
            crossMat: db.crossMat,
          });
        } else {
          db.ringMat.dispose();
          db.crossMat.dispose();
        }
        this.dsBursts.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const scale = THREE.MathUtils.lerp(db.startScale, db.endScale, easeOut);
      db.group.scale.setScalar(scale);
      db.group.rotation.y += db.spinSpeed * dt;
      const alpha = (1 - p) * db.baseOpacity;
      db.ringMat.uniforms.uOpacity.value = alpha;
      db.crossMat.uniforms.uOpacity.value = alpha * 0.92;
    }

    // 10b. Pooled 3D Crescent Slash Arcs
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const sa = this.slashArcs[i];
      sa.age += dt;
      const p = sa.age / sa.maxAge;
      if (p >= 1) {
        this.scene.remove(sa.group);
        if (this.slashArcPool.length < 28) {
          this.slashArcPool.push({
            group: sa.group,
            outerMesh: sa.outerMesh,
            coreMesh: sa.coreMesh,
            outerMat: sa.outerMat,
            coreMat: sa.coreMat,
          });
        } else {
          sa.outerMat.dispose();
          sa.coreMat.dispose();
        }
        this.slashArcs.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.3);
      const scale = THREE.MathUtils.lerp(sa.startScale, sa.endScale, easeOut);
      sa.group.scale.setScalar(scale);
      sa.outerMesh.rotation.y += sa.sweepSpeed * dt;
      sa.coreMesh.rotation.y += sa.sweepSpeed * dt;
      const alpha = Math.pow(1 - p, 1.35);
      sa.outerMat.uniforms.uOpacity.value = alpha * 0.92;
      sa.coreMat.uniforms.uOpacity.value = alpha * 1.0;
    }

    // 10c. Pooled 3D Vortex Cyclones
    for (let i = this.vortexCyclones.length - 1; i >= 0; i--) {
      const vc = this.vortexCyclones[i];
      vc.age += dt;
      const p = vc.age / vc.maxAge;
      if (p >= 1) {
        this.scene.remove(vc.group);
        if (this.vortexPool.length < 12) {
          this.vortexPool.push({
            group: vc.group,
            bandMeshes: vc.bandMeshes,
            bandMats: vc.bandMats,
            runeMesh: vc.runeMesh,
            runeMat: vc.runeMat,
          });
        } else {
          vc.bandMats.forEach((m) => m.dispose());
          vc.runeMat.dispose();
        }
        this.vortexCyclones.splice(i, 1);
        continue;
      }
      const fade = p < 0.16 ? p / 0.16 : 1 - Math.pow((p - 0.16) / 0.84, 1.5);
      const grow = THREE.MathUtils.lerp(0.65, vc.targetScale, 1 - Math.pow(1 - p, 2));
      vc.group.scale.set(grow, vc.group.scale.y * (1 + dt * 0.28), grow);
      vc.runeMesh.rotation.y += vc.spinDir * dt * 4.5;
      vc.runeMat.opacity = fade * 0.82;
      for (let b = 0; b < vc.bandMeshes.length; b++) {
        vc.bandMeshes[b].rotation.y += vc.spinDir * (7.5 + b * 2.4) * dt;
        vc.bandMats[b].uniforms.uTime.value = vc.age;
        vc.bandMats[b].uniforms.uOpacity.value = fade * (0.72 - b * 0.08);
      }
      vc.sparkTimer -= dt;
      if (vc.sparkTimer <= 0) {
        vc.sparkTimer = this.quality === 'low' ? 0.12 : 0.065;
        _vA.set(vc.center.x, vc.groundY + 0.55, vc.center.z);
        this.spawnInstancedSparks(_vA, 4, vc.sparkHex, 6.2, 0.9);
      }
    }

    // 10d. Pooled Ground Fissure Cracks
    for (let i = this.groundFissures.length - 1; i >= 0; i--) {
      const gf = this.groundFissures[i];
      gf.age += dt;
      const p = gf.age / gf.maxAge;
      if (p >= 1) {
        this.scene.remove(gf.group);
        if (this.fissurePool.length < 12) {
          this.fissurePool.push({
            group: gf.group,
            mainMat: gf.mainMat,
            edgeMat: gf.edgeMat,
            runeMesh: gf.runeMesh,
          });
        } else {
          gf.mainMat.dispose();
          gf.edgeMat.dispose();
        }
        this.groundFissures.splice(i, 1);
        continue;
      }
      const expand = THREE.MathUtils.lerp(0.45, gf.targetScale, 1 - Math.pow(1 - Math.min(1, p * 2.4), 2.5));
      gf.group.scale.set(expand, 1, expand);
      gf.runeMesh.rotation.y += dt * 2.2;
      const fade = p < 0.25 ? 1 : Math.max(0, 1 - (p - 0.25) / 0.75);
      gf.mainMat.uniforms.uOpacity.value = fade * 0.96;
      gf.edgeMat.opacity = fade * 0.84;
    }

    // 11. InstancedMesh Zero-Allocation Spark Shards
    let anySparkUpdated = false;
    for (let i = 0; i < MAX_INSTANCED_SPARKS; i++) {
      if (!this.sparkActive[i]) continue;
      anySparkUpdated = true;
      this.sparkAge[i] += dt;
      const p = this.sparkAge[i] / this.sparkMaxAge[i];
      if (p >= 1) {
        this.sparkActive[i] = 0;
        _sparkDummyMat.makeScale(0, 0, 0);
        this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
        continue;
      }
      this.sparkVy[i] -= 13.5 * dt;
      this.sparkPx[i] += this.sparkVx[i] * dt;
      this.sparkPy[i] += this.sparkVy[i] * dt;
      this.sparkPz[i] += this.sparkVz[i] * dt;
      const s = this.sparkSize[i] * (1 - p);
      _sparkPos.set(this.sparkPx[i], this.sparkPy[i], this.sparkPz[i]);
      _sparkEuler.set(p * 6.0 + i, p * 4.5, 0);
      _sparkQuat.setFromEuler(_sparkEuler);
      _sparkScale.set(s * 0.65, s * 2.1, s * 0.65);
      _sparkDummyMat.compose(_sparkPos, _sparkQuat, _sparkScale);
      this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
    }
    if (anySparkUpdated) {
      this.instSparkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.finishPrewarm();
    for (const b of this.bolts) {
      this.scene.remove(b.meshCore, b.meshGlow);
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.bolts.length = 0;

    for (const b of this.boltPool) {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.boltPool.length = 0;

    for (const pt of this.skillLights) {
      this.scene.remove(pt);
    }
    this.skillLights.length = 0;

    for (const bm of this.boomerangs) {
      this.scene.remove(bm.group);
      this.recycleBolt(bm.tetherA);
      this.recycleBolt(bm.tetherB);
    }
    this.boomerangs.length = 0;

    for (const w of this.swordWaves) {
      this.scene.remove(w.group);
      w.customOuterMat?.dispose();
      w.customCoreMat?.dispose();
    }
    this.swordWaves.length = 0;

    for (const ar of this.arrowRains) {
      this.scene.remove(ar.runeMesh);
      ar.runeMat.dispose();
      for (const fa of ar.fallingArrows) {
        if (!fa.done) this.scene.remove(fa.mesh);
      }
    }
    this.arrowRains.length = 0;

    for (const gs of this.groundSpears) {
      this.scene.remove(gs.mesh);
    }
    this.groundSpears.length = 0;

    for (const gd of this.godDrops) {
      this.scene.remove(gd.group, gd.runeMesh);
      gd.runeMat.dispose();
    }
    this.godDrops.length = 0;

    for (const wb of this.wingBursts) {
      this.scene.remove(wb.group);
      wb.matSky.dispose();
      wb.matGold.dispose();
    }
    this.wingBursts.length = 0;

    for (const cg of this.cages) {
      this.scene.remove(cg.groundRune, cg.skyRune);
      cg.runeMat.dispose();
      for (let k = 0; k < cg.pillars.length; k++) {
        this.recycleBolt(cg.pillars[k]);
      }
    }
    this.cages.length = 0;

    for (const ha of this.handAuras) {
      this.scene.remove(ha.group);
      ha.orbMat.dispose();
      this.recycleBolt(ha.bolt);
    }
    this.handAuras.length = 0;

    for (const db of this.dsBursts) {
      this.scene.remove(db.group);
      db.ringMat.dispose();
      db.crossMat.dispose();
    }
    this.dsBursts.length = 0;
    for (const db of this.dsBurstPool) {
      db.ringMat.dispose();
      db.crossMat.dispose();
    }
    this.dsBurstPool.length = 0;

    for (const sa of this.slashArcs) {
      this.scene.remove(sa.group);
      sa.outerMat.dispose();
      sa.coreMat.dispose();
    }
    this.slashArcs.length = 0;
    for (const sa of this.slashArcPool) {
      sa.outerMat.dispose();
      sa.coreMat.dispose();
    }
    this.slashArcPool.length = 0;

    for (const vc of this.vortexCyclones) {
      this.scene.remove(vc.group);
      vc.bandMats.forEach((m) => m.dispose());
      vc.runeMat.dispose();
    }
    this.vortexCyclones.length = 0;
    for (const vc of this.vortexPool) {
      vc.bandMats.forEach((m) => m.dispose());
      vc.runeMat.dispose();
    }
    this.vortexPool.length = 0;

    for (const gf of this.groundFissures) {
      this.scene.remove(gf.group);
      gf.mainMat.dispose();
      gf.edgeMat.dispose();
    }
    this.groundFissures.length = 0;
    for (const gf of this.fissurePool) {
      gf.mainMat.dispose();
      gf.edgeMat.dispose();
    }
    this.fissurePool.length = 0;

    this.scene.remove(this.instSparkMesh);
    this.instSparkMesh.dispose();
    this.instSparkGeo.dispose();
    this.instSparkMat.dispose();
    this.dsRingGeo.dispose();
    this.dsCrossGeo.dispose();
    this.slashCrescentOuterGeo.dispose();
    this.slashCrescentCoreGeo.dispose();
    this.vortexBandGeo.dispose();
    this.fissureBeamGeo.dispose();

    this.unitRunePlaneGeo.dispose();
    this.unitQuadGeo.dispose();
    this.spearShaftGeo.dispose();
    this.spearHeadGeo.dispose();
    this.skyArrowShaftGeo.dispose();
    this.skyArrowHeadGeo.dispose();
    this.shieldBackGeo.dispose();
    this.shieldFaceGeo.dispose();
    this.shieldCrossVGeo.dispose();
    this.shieldCrossHGeo.dispose();
    this.waveOuterGeo.dispose();
    this.waveCoreGeo.dispose();
    this.godBladeGeo.dispose();
    this.godRidgeGeo.dispose();
    this.godGuardGeo.dispose();
    this.godHiltGeo.dispose();
    this.godPommelGeo.dispose();
    this.godArrowHeadGeo.dispose();
    this.godArrowCollarGeo.dispose();
    this.godArrowShaftGeo.dispose();
    this.godArrowFletchGeo.dispose();

    this.waveMat.dispose();
    this.waveOuterMat.dispose();
    this.spearShaftMat.dispose();
    this.spearHeadMat.dispose();
    this.goldMat.dispose();
    this.silverMat.dispose();
    this.divineBladeMat.dispose();
    this.shieldWoodMat.dispose();
    this.shieldSteelMat.dispose();
    this.shieldBronzeMat.dispose();
  }
}
