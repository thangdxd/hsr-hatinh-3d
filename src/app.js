import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { EffectComposer } from '../vendor/EffectComposer.js';
import { RenderPass } from '../vendor/RenderPass.js';
import { UnrealBloomPass } from '../vendor/UnrealBloomPass.js';
import { OutputPass } from '../vendor/OutputPass.js';
import { ShaderPass } from '../vendor/ShaderPass.js';
import { SMAAPass } from '../vendor/SMAAPass.js';
import { N8AOPass } from '../vendor/N8AO.js';

import { buildHsr } from './hsr.js';
import { makeProjector } from './proj.js';
import { createPBRTextureLibrary } from './textures.js';
import {
  createBiomeTerrainMaterial,
  buildRegionalTerrain,
  createSatelliteStreamer,
  createProgressiveHdTileSystem,
  buildSeaWater,
  buildForestAndVillages,
  createNearGrassSystem,
  createEnvironmentSystem,
  TIME_PRESETS,
  WEATHER_PRESETS,
} from './landscape.js?v=27';
import { buildInternationalStation, buildModernTodDistrict } from './station_intl.js';
import { loadGaHaTinhSkp } from './skp_loader.js?v=28';
import { buildTodInfluenceZones } from './tod_zones.js?v=27';
import { loadExistingOsmConditions } from './existing_osm.js?v=28';
import { createLivelyWorld } from './life.js?v=20';
import { createCinematicFxSystem } from './cinematic_fx.js?v=24';

const texLib = createPBRTextureLibrary();

const DATA = window.__HSR_DATA;
const REG_TERRAIN = window.__REGIONAL_TERRAIN;
const LANDMARKS = window.__HSR_LANDMARKS || [];
const CFG = structuredClone(DATA.defaultConfig);
if (typeof CFG.nat_rail_pull_pct !== 'number') CFG.nat_rail_pull_pct = 88;

const $ = (s) => document.querySelector(s);
const fmtSta = (s) => {
  const v = Math.max(0, Number(s) || 0);
  const km = Math.floor(v / 1000);
  const m = v - km * 1000;
  return `Km${km}+${m.toFixed(0).padStart(3, '0')}`;
};
const parseSta = (str) => {
  if (!str) return NaN;
  const s = String(str).trim().replace(/,/g, '.');
  const m = s.match(/(?:km)?\s*(\d+)\s*[+\s]\s*(\d+(?:\.\d+)?)/i);
  if (m) return Number(m[1]) * 1000 + Number(m[2]);
  const n = Number(s.replace(/[^\d.]/g, ''));
  return isFinite(n) ? (n < 1000 ? n * 1000 : n) : NaN;
};

// VN-2000 local (wx, wy, wz) <-> Three.js world (wx, wz, -wy)
const V = (wx, wy, wz) => new THREE.Vector3(wx, wz, -wy);
const W = (v3) => [v3.x, -v3.z, v3.y];

let _maxLoadPct = 0;
function setLoadProgress(pct, msg) {
  const cl = Math.max(0, Math.min(100, Math.round(pct)));
  if (cl > _maxLoadPct) _maxLoadPct = cl;
  const b = $('#ldBar'), t = $('#ldStat'), pEl = $('#ldPct'), btn = $('#btnEnter3D');
  if (b) b.style.width = `${_maxLoadPct}%`;
  if (pEl) pEl.textContent = `${_maxLoadPct}%`;
  if (t && msg) t.textContent = msg;
  if (btn && btn.disabled && _maxLoadPct < 100) btn.textContent = `Đang tải ${_maxLoadPct}%…`;
}

// ============================================================================
// 1. RENDERER, SCENE, LIGHTS & POST-PROCESSING
// ============================================================================
const cv = $('#cv');
const ov = $('#ov');
const og = ov.getContext('2d');
let DPR = Math.min(window.devicePixelRatio || 1, 2);

const renderer = new THREE.WebGLRenderer({
  canvas: cv,
  antialias: true,
  logarithmicDepthBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd4e4ec);
scene.fog = new THREE.FogExp2(0xd4e4ec, 0.000038);

const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 1.2, 240000);
const controls = new OrbitControls(camera, cv);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxPolarAngle = Math.PI * 0.495;
controls.screenSpacePanning = true;
controls.minDistance = 3;
controls.maxDistance = 68000;

const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x4c5e3b, 1.18);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.55);
sunLight.position.set(-550, 850, 450);
sunLight.castShadow = true;
const MAX_SH_SIZE = Math.min(4096, renderer.capabilities.maxTextureSize || 2048);
sunLight.shadow.mapSize.set(MAX_SH_SIZE, MAX_SH_SIZE);
sunLight.shadow.camera.near = 25;
sunLight.shadow.camera.far = 2600;
const shR = 260;
sunLight.shadow.camera.left = -shR;
sunLight.shadow.camera.right = shR;
sunLight.shadow.camera.top = shR;
sunLight.shadow.camera.bottom = -shR;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.04;
sunLight.shadow.radius = 2.6; // Soft realistic space-frame & viaduct architectural shadows
scene.add(sunLight);
scene.add(sunLight.target);
const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.52);
fillLight.position.set(600, 420, -600);
scene.add(fillLight);

const sharedUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
  uSunCol: { value: new THREE.Color(0xfff5e4) },
  uSkyCol: { value: new THREE.Color(0xd4e4ec) },
  uFogCol: { value: new THREE.Color(0xd4e4ec) },
  uFogDensity: { value: 0.000038 },
  uNight: { value: 0.0 },
  uWetness: { value: 0.0 },
};

const root = new THREE.Group(); scene.add(root);
const regTerrainG = new THREE.Group(); root.add(regTerrainG);
const terrainG    = new THREE.Group(); root.add(terrainG);
const hdSatG      = new THREE.Group(); root.add(hdSatG);
const tunnelCapG     = new THREE.Group(); root.add(tunnelCapG);
const tunnelCutawayG = new THREE.Group(); root.add(tunnelCutawayG);
const seaG        = new THREE.Group(); root.add(seaG);
const treeG       = new THREE.Group(); root.add(treeG);
const villageG    = new THREE.Group(); root.add(villageG);
const railG       = new THREE.Group(); root.add(railG);
const stnTodG     = new THREE.Group(); root.add(stnTodG);
const natRailG    = new THREE.Group(); root.add(natRailG);
const roadG       = new THREE.Group(); root.add(roadG);
const powerG      = new THREE.Group(); root.add(powerG);
const trainG      = new THREE.Group(); root.add(trainG);
const lifeG       = new THREE.Group(); root.add(lifeG);
const todZonesG   = new THREE.Group(); root.add(todZonesG);

const STATE = {
  quality: 'high', // 'fast' | 'high' | 'cinema'
  compareMode: 'hsr',
  layers: {
    rail: true,
    stnTod: true,
    train: true,
    life: true,
    tunnelCutaway: false, // Núi phủ tự nhiên nguyên vẹn trên 5 hầm xuyên núi (bật lớp này nếu muốn mở rãnh nhìn xuyên hầm)
    sat: true,
    natRail: true,
    roads: true,
    power: true,
    trees: true,
    villages: true,
    water: true,
    labels: true,
    todZones: true,
    xray: false,
  },
  curSta: 332231.7,
  fly: null,
  walk: null,
  tween: null,
  meas: null,
};

let composer = null;
let n8aoPass = null;
let sharpenPass = null;

// Architectural Visualization Post-Processing Pass:
// Unsharp micro-clarity + shadow-lift toe (keeps viaduct/concourse shadow detail)
// + modern cool-teal/warm-amber split-tone LUT + selective LED highlight pop!
const URDSharpenGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSharp: { value: 0.40 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uSharp;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 avg = 0.25 * (
        texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb
      );
      // 1) Crisp unsharp micro-clarity on space-frame steel, glass mullions & roof ribs
      c += clamp((c - avg) * uSharp, -0.09, 0.09);

      // 2) Shadow-lift toe curve (retains readable concrete & steel detail under viaducts & canopies)
      c = max(c, vec3(0.0));
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float shMask = 1.0 - smoothstep(0.0, 0.36, luma);
      c = mix(c, pow(c, vec3(0.90)) + vec3(0.012, 0.014, 0.018), shMask * 0.55);

      // 3) Modern ArchViz Split-Tone LUT: cool teal-slate shadows <-> warm golden sunlit highlights
      float hiMask = smoothstep(0.42, 0.92, luma);
      vec3 shTint = vec3(0.955, 0.990, 1.045);
      vec3 hiTint = vec3(1.038, 1.008, 0.952);
      c *= mix(vec3(1.0), shTint, shMask * 0.65);
      c *= mix(vec3(1.0), hiTint, hiMask * 0.70);

      // 4) Gentle filmic S-curve + selective vibrance / LED signboard highlight pop
      float satBoost = 1.09 + hiMask * 0.08;
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(g), c, satBoost);
      c = (c - 0.5) * 1.06 + 0.5;
      float ledMask = smoothstep(0.76, 1.0, max(c.r, max(c.g, c.b))) * smoothstep(0.25, 0.75, length(c - vec3(g)));
      c += c * ledMask * 0.10;

      // 5) Subtle optical vignette
      vec2 v = vUv - 0.5;
      c *= 1.0 - dot(v, v) * 0.13;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

const QUALITY_PRESETS = {
  ultra_low: { label: 'Siêu nhẹ',  dprCap: 1.0,  shadow: false, shSize: 512,         composer: false },
  low:       { label: 'Nhẹ',       dprCap: 1.25, shadow: true,  shSize: 1024,        composer: false },
  medium:    { label: 'Vừa',       dprCap: 1.5,  shadow: true,  shSize: 2048,        composer: false },
  high:      { label: 'Cao',       dprCap: 2.0,  shadow: true,  shSize: MAX_SH_SIZE, composer: true  },
  cinema:    { label: 'Điện ảnh',  dprCap: 2.0,  shadow: true,  shSize: MAX_SH_SIZE, composer: true  },
};

function detectRecommendedQuality() {
  const mem = Number(navigator.deviceMemory) || 0;
  const cores = Number(navigator.hardwareConcurrency) || 4;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  let gpuName = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpuName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
  } catch (_) {}
  const lowG = gpuName.toLowerCase();
  const isDiscrete = /(nvidia|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|arc a\d)/i.test(lowG);
  const isSoftware = /(swiftshader|llvmpipe|software|basic render)/i.test(lowG);
  let rec = 'medium';
  if (isSoftware) rec = 'ultra_low';
  else if (isMobile) rec = mem >= 6 ? 'medium' : 'low';
  else if (isDiscrete && (!mem || mem >= 8)) rec = 'high';
  else if (mem > 0 && mem <= 4) rec = 'low';
  else if (cores >= 8) rec = 'medium';
  else rec = 'low';
  const shortGpu = gpuName.replace(/^ANGLE\s*\([^,]*,\s*/i, '').replace(/Direct3D11.*$/i, '').replace(/\(0x[0-9a-f]+\)/ig, '').trim().slice(0, 48);
  return { rec, hint: shortGpu ? `Gợi ý tự động: ${QUALITY_PRESETS[rec].label} (${shortGpu}${mem ? ` · ${mem} GB RAM` : ''})` : `Gợi ý tự động: ${QUALITY_PRESETS[rec].label}` };
}

function applyQualityPreset(qKey, showToast = false) {
  const preset = QUALITY_PRESETS[qKey] || QUALITY_PRESETS.high;
  STATE.quality = QUALITY_PRESETS[qKey] ? qKey : 'high';
  DPR = Math.min(window.devicePixelRatio || 1, preset.dprCap);
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = preset.shadow;
  if (sunLight.shadow.mapSize.x !== preset.shSize) {
    sunLight.shadow.mapSize.set(preset.shSize, preset.shSize);
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
  }
  document.querySelectorAll('#ldQualGrid .ld-qcard').forEach((c) => {
    const active = c.dataset.q === STATE.quality;
    c.classList.toggle('active', active);
    c.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  document.querySelectorAll('#qualChips .chip').forEach((c) => c.classList.toggle('active', c.dataset.q === STATE.quality));
  rebuildPostProcessing();
  if (showToast) toast(`Chất lượng đồ họa: ${preset.label}`);
}

function rebuildPostProcessing() {
  if (composer) { composer.dispose(); composer = null; sharpenPass = null; n8aoPass = null; }
  const preset = QUALITY_PRESETS[STATE.quality] || QUALITY_PRESETS.high;
  if (!preset.composer) return;
  try {
    const rt = new THREE.WebGLRenderTarget(
      Math.max(2, Math.floor(innerWidth * DPR)),
      Math.max(2, Math.floor(innerHeight * DPR)),
      { type: THREE.HalfFloatType, samples: STATE.quality === 'cinema' ? 0 : 4 }
    );
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(DPR);
    composer.setSize(innerWidth, innerHeight);
    if (STATE.quality === 'cinema') {
      n8aoPass = new N8AOPass(scene, camera, innerWidth, innerHeight);
      n8aoPass.autosetGamma = false;
      n8aoPass.configuration.gammaCorrection = false;
      n8aoPass.configuration.halfRes = true;
      n8aoPass.configuration.aoSamples = 8;
      n8aoPass.configuration.denoiseSamples = 4;
      n8aoPass.configuration.denoiseRadius = 6;
      n8aoPass.configuration.aoRadius = 8.5;
      n8aoPass.configuration.distanceFalloff = 1.0;
      n8aoPass.configuration.intensity = 2.15;
      composer.addPass(n8aoPass);
    } else {
      composer.addPass(new RenderPass(scene, camera));
    }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.04, 0.22, 0.96));
    composer.addPass(new OutputPass());
    sharpenPass = new ShaderPass(URDSharpenGradeShader);
    sharpenPass.uniforms.uTexel.value.set(1 / Math.max(1, innerWidth * DPR), 1 / Math.max(1, innerHeight * DPR));
    composer.addPass(sharpenPass);
    if (STATE.quality === 'cinema') {
      composer.addPass(new SMAAPass(innerWidth * DPR, innerHeight * DPR));
    }
  } catch (err) {
    console.warn('Post-processing fallback:', err);
    composer = null; sharpenPass = null; n8aoPass = null;
    STATE.quality = 'fast';
  }
}

// ============================================================================
// 2. CORRIDOR ALIGNMENTS & MASTER LINE
// ============================================================================
const CORS = {};
for (const pkg of DATA.corridors) {
  const L = structuredClone(pkg.line);
  L._origFg = [...L.fg];
  L._origEg = [...L.eg];
  function idxAt(s) {
    const S = L.s; let lo = 0, hi = S.length - 1;
    if (s <= S[0]) return 0;
    if (s >= S[hi]) return hi - 1e-9;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
    return lo + (s - S[lo]) / ((S[hi] - S[lo]) || 1);
  }
  function at(s) {
    const f = idxAt(s), i = Math.min(Math.floor(f), L.s.length - 2), t = f - i;
    const lerp = (a, b) => a + (b - a) * t;
    const x = lerp(L.x[i], L.x[i + 1]), y = lerp(L.y[i], L.y[i + 1]);
    const eg = lerp(L.eg[i], L.eg[i + 1]), fg = lerp(L.fg[i], L.fg[i + 1]);
    let dx = L.x[i + 1] - L.x[i], dy = L.y[i + 1] - L.y[i];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    return { s, x, y, eg, fg, z: fg, tx: dx, ty: dy, nx: -dy, ny: dx, dir: Math.atan2(dy, dx) };
  }
  function dirAt(i) {
    const a = Math.max(0, i - 1), b = Math.min(L.s.length - 1, i + 1);
    let dx = L.x[b] - L.x[a], dy = L.y[b] - L.y[a];
    const d = Math.hypot(dx, dy) || 1;
    return { tx: dx / d, ty: dy / d, nx: -dy / d, ny: dx / d };
  }
  CORS[pkg.name] = { pkg, L, at, dirAt };
}

for (const st of CFG.stations) {
  const cor = CORS[st.corridor]; if (!cor) continue;
  const L = cor.L, sC = st.s;
  const sa = sC - 520, sb = sC + 520, s0 = sC - 1600, s1 = sC + 1600;
  const ds = Math.max(1, L.s[1] - L.s[0]);
  const idx0 = Math.max(0, Math.min(L.s.length - 1, Math.round((s0 - L.s[0]) / ds)));
  const idx1 = Math.max(0, Math.min(L.s.length - 1, Math.round((s1 - L.s[0]) / ds)));
  const za = L._origFg[idx0], zb = L._origFg[idx1], zPlat = Number(st.fg);
  for (let i = 0; i < L.s.length; i++) {
    const s = L.s[i];
    if (s >= sa && s <= sb) L.fg[i] = zPlat;
    else if (s >= s0 && s < sa) { const u = (s - s0) / (sa - s0); L.fg[i] = za + (zPlat - za) * (3 * u * u - 2 * u * u * u); }
    else if (s > sb && s <= s1) { const u = (s - sb) / (s1 - sb); L.fg[i] = zPlat + (zb - zPlat) * (3 * u * u - 2 * u * u * u); }
  }
}

const MASTER_LINE = (() => {
  const segs = [CORS.ha_tinh_ga, CORS.mid_corridor, CORS.deo_ngang].filter(Boolean);
  const s = [], x = [], y = [], eg = [], fg = [];
  let lastS = -1e9;
  for (const seg of segs) {
    const L = seg.L;
    for (let i = 0; i < L.s.length; i++) {
      if (L.s[i] <= lastS + 1.0) continue;
      lastS = L.s[i];
      s.push(L.s[i]); x.push(L.x[i]); y.push(L.y[i]); eg.push(L.eg[i]); fg.push(L.fg[i]);
    }
  }
  return { name: 'Tuyến chính ĐSTĐC Hà Tĩnh (82,1 km)', s, x, y, eg, fg };
})();

function masterAt(sta) {
  const S = MASTER_LINE.s;
  const cl = Math.max(S[0], Math.min(S[S.length - 1], sta));
  let lo = 0, hi = S.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= cl) lo = mid; else hi = mid; }
  const t = (cl - S[lo]) / ((S[hi] - S[lo]) || 1);
  const lerp = (a, b) => a + (b - a) * t;
  const x = lerp(MASTER_LINE.x[lo], MASTER_LINE.x[hi]);
  const y = lerp(MASTER_LINE.y[lo], MASTER_LINE.y[hi]);
  const eg = lerp(MASTER_LINE.eg[lo], MASTER_LINE.eg[hi]);
  const fg = lerp(MASTER_LINE.fg[lo], MASTER_LINE.fg[hi]);
  let dx = MASTER_LINE.x[hi] - MASTER_LINE.x[lo], dy = MASTER_LINE.y[hi] - MASTER_LINE.y[lo];
  const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  return { s: cl, x, y, eg, fg, z: fg, tx: dx, ty: dy, nx: -dy, ny: dx, dir: Math.atan2(dy, dx) };
}

function isInsideAnyTunnel(sta, margin = 0) {
  return DATA.allTunnels.some((tn) => sta >= tn.s0 + margin && sta <= tn.s1 - margin);
}

// ============================================================================
// 3. FAST O(1) HEIGHT GRID + CORRIDOR TERRAIN WITH SURGICAL TUNNEL CUTAWAY
// ============================================================================
const pickMeshes = [];
const allTerrainMats = [];
const tunnelCapMats = [];
const satMeshes = [];
let satStreamer = null;
let hdTileSys = null;
let existingOsmApi = null;
let todZonesApi = null;
let lastCutawayState = false;

const Z_CELL = 8.0;
const Z_HASH = new Map();
function stampHeight(wx, wy, wz) {
  const cx = Math.round(wx / Z_CELL), cy = Math.round(wy / Z_CELL);
  const key = cx * 131072 + cy;
  const prev = Z_HASH.get(key);
  if (prev === undefined) Z_HASH.set(key, [wz, 1]);
  else { prev[0] += wz; prev[1] += 1; }
}

const COR_BOXES = Object.values(CORS).map((c) => {
  const G = c.pkg.terrain;
  let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18;
  for (let i = 0; i < G.x.length; i += 4) {
    if (G.x[i] < x0) x0 = G.x[i]; if (G.x[i] > x1) x1 = G.x[i];
    if (G.y[i] < y0) y0 = G.y[i]; if (G.y[i] > y1) y1 = G.y[i];
  }
  return { c, G, x0: x0 - 60, x1: x1 + 60, y0: y0 - 60, y1: y1 + 60 };
});

function sampleCorridorExact(wx, wy) {
  let bestZ = NaN, bestD2 = 1e18;
  for (const box of COR_BOXES) {
    if (wx < box.x0 || wx > box.x1 || wy < box.y0 || wy > box.y1) continue;
    const { c, G } = box;
    const L = c.L, rows = G.ns, cols = G.no;
    let bi = 0, bd2 = 1e18;
    for (let i = 0; i < L.s.length; i += 10) {
      const dx = wx - L.x[i], dy = wy - L.y[i], d2 = dx * dx + dy * dy;
      if (d2 < bd2) { bd2 = d2; bi = i; }
    }
    const i0 = Math.max(0, bi - 10), i1 = Math.min(L.s.length - 1, bi + 10);
    for (let i = i0; i <= i1; i++) {
      const dx = wx - L.x[i], dy = wy - L.y[i], d2 = dx * dx + dy * dy;
      if (d2 < bd2) { bd2 = d2; bi = i; }
    }
    const p = c.at(L.s[bi]);
    const sProj = L.s[bi] + (wx - p.x) * p.tx + (wy - p.y) * p.ty;
    if (sProj < G.s[0] || sProj > G.s[rows - 1]) continue;

    // Binary search row in G.s
    let rLo = 0, rHi = rows - 1;
    while (rHi - rLo > 1) { const m = (rLo + rHi) >> 1; if (G.s[m] <= sProj) rLo = m; else rHi = m; }
    const ft = (sProj - G.s[rLo]) / ((G.s[rHi] - G.s[rLo]) || 1);

    const kL = rLo * cols, kR = rLo * cols + cols - 1;
    const dX = G.x[kR] - G.x[kL], dY = G.y[kR] - G.y[kL];
    const uLat = ((wx - G.x[kL]) * dX + (wy - G.y[kL]) * dY) / ((dX * dX + dY * dY) || 1);
    if (uLat < 0 || uLat > 1) continue;

    const cPos = uLat * (cols - 1);
    const j0 = Math.min(cols - 2, Math.max(0, Math.floor(cPos)));
    const fj = cPos - j0;
    const z00 = G.z[rLo * cols + j0], z10 = G.z[rLo * cols + j0 + 1];
    const z01 = G.z[rHi * cols + j0], z11 = G.z[rHi * cols + j0 + 1];
    const z = (z00 * (1 - fj) + z10 * fj) * (1 - ft) + (z01 * (1 - fj) + z11 * fj) * ft;
    if (bd2 < bestD2) { bestD2 = bd2; bestZ = z; }
  }
  return bestZ;
}

function getTerrainZ(wx, wy) {
  const corZ = sampleCorridorExact(wx, wy);
  if (isFinite(corZ)) return corZ;
  const cx = Math.round(wx / Z_CELL), cy = Math.round(wy / Z_CELL);
  const exact = Z_HASH.get(cx * 131072 + cy);
  if (exact) return exact[0] / exact[1];
  let sum = 0, cnt = 0;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const v = Z_HASH.get((cx + dx) * 131072 + (cy + dy));
      if (v) { sum += v[0] / v[1]; cnt++; }
    }
  }
  if (cnt > 0) return sum / cnt;
  if (REG_TERRAIN) {
    const u = Math.max(0, Math.min(REG_TERRAIN.nx - 1.001, ((wx - REG_TERRAIN.wx0) / (REG_TERRAIN.wx1 - REG_TERRAIN.wx0)) * (REG_TERRAIN.nx - 1)));
    const v = Math.max(0, Math.min(REG_TERRAIN.ny - 1.001, ((wy - REG_TERRAIN.wy0) / (REG_TERRAIN.wy1 - REG_TERRAIN.wy0)) * (REG_TERRAIN.ny - 1)));
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, nx = REG_TERRAIN.nx;
    const z00 = REG_TERRAIN.z_dm[j * nx + i], z10 = REG_TERRAIN.z_dm[j * nx + i + 1];
    const z01 = REG_TERRAIN.z_dm[(j + 1) * nx + i], z11 = REG_TERRAIN.z_dm[(j + 1) * nx + i + 1];
    return ((z00 * (1 - fx) + z10 * fx) * (1 - fy) + (z01 * (1 - fx) + z11 * fx) * fy) * 0.1;
  }
  return 5.0;
}

function buildAllTerrain() {
  const originUtm = DATA.defaultConfig.origin_utm;
  const projLL = makeProjector(originUtm);
  const regMesh = buildRegionalTerrain(REG_TERRAIN, V, sharedUniforms, originUtm);
  if (regMesh) {
    regTerrainG.add(regMesh);
    pickMeshes.push(regMesh);
    allTerrainMats.push(regMesh.material);
    satMeshes.push(regMesh);
  }
  seaG.add(buildSeaWater(V, sharedUniforms));

  // Wide Vũng Áng coastal DEM (sunk cleanly inside deo_ngang corridor so it never pokes into cuts!)
  const Wg = DATA.railExtra?.wide_terrain_va;
  if (Wg) {
    const { rows: WR, cols: WC } = Wg;
    const pos = new Float32Array(WR * WC * 3);
    const ll = new Float64Array(WR * WC * 2);
    const inCor = new Uint8Array(WR * WC);
    let minLon = 1e9, maxLon = -1e9, minLat = 1e9, maxLat = -1e9;
    for (let r = 0; r < WR; r++) {
      for (let c = 0; c < WC; c++) {
        const k = r * WC + c;
        const wx = Wg.x[k], wy = Wg.y[k];
        let wz = Wg.z[k] - 0.5;
        // Check distance to deo_ngang centerline
        let minD = 1e9;
        const Ldn = CORS.deo_ngang?.L;
        if (Ldn) {
          for (let li = 0; li < Ldn.x.length; li += 8) {
            const d = Math.hypot(wx - Ldn.x[li], wy - Ldn.y[li]);
            if (d < minD) minD = d;
          }
        }
        if (minD < 1750) {
          inCor[k] = 1;
          wz -= 25.0;
        } else {
          stampHeight(wx, wy, wz);
        }
        pos[k * 3] = wx; pos[k * 3 + 1] = wz; pos[k * 3 + 2] = -wy;
        const [lon, lat] = projLL(wx + originUtm.x0, wy + originUtm.y0);
        ll[k * 2] = lon; ll[k * 2 + 1] = lat;
        if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
      }
    }
    const idx = [];
    for (let r = 0; r < WR - 1; r++) {
      for (let c = 0; c < WC - 1; c++) {
        const a = r * WC + c, b = a + 1, s = a + WC, t = s + 1;
        if (inCor[a] && inCor[b] && inCor[s] && inCor[t]) continue;
        idx.push(a, b, s, b, t, s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(WR * WC * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mat = createBiomeTerrainMaterial(sharedUniforms, false);
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData = { bbox: [minLon, minLat, maxLon, maxLat], ll, count: WR * WC, center: g.boundingSphere.center.clone(), satZoom: 13, zDone: 0, busy: false };
    terrainG.add(mesh); pickMeshes.push(mesh); allTerrainMats.push(mat); satMeshes.push(mesh);
  }

  // High-res surveyed corridor strips with:
  // 1) Open-cut approach carving right up to tunnel portals
  // 2) Portal mouth throat triangle removal so ZERO terrain triangles ever cover any tunnel entrance!
  // 3) Separate `tunnelCapMeshes` directly over the 5 tunnel tubes (+-24m) so `tunnelCutaway` opens a crystal-clear view into the illuminated tunnels!
  for (const c of Object.values(CORS)) {
    const G = c.pkg.terrain, halfW = G.halfWidth || 1250;
    const rows = G.ns, cols = G.no;
    const pos = new Float32Array(rows * cols * 3);
    const rowInTunnel = new Uint8Array(rows);
    const rowAtPortal = new Uint8Array(rows);
    const colAbsOff = new Float32Array(cols);

    for (let j = 0; j < cols; j++) {
      const off = G.offs ? G.offs[j] : (-halfW + (2 * halfW * j) / Math.max(1, cols - 1));
      colAbsOff[j] = Math.abs(off);
    }

    for (let r = 0; r < rows; r++) {
      const sGrid = G.s[r];
      const gradeVA = c.pkg.name === 'deo_ngang' && sGrid >= 390200 && sGrid <= 391580;
      const insideTun = c.pkg.tunnels.some((tn) => sGrid >= tn.s0 + 2.5 && sGrid <= tn.s1 - 2.5);
      const nearOrInTun = c.pkg.tunnels.some((tn) => sGrid >= tn.s0 - 3.0 && sGrid <= tn.s1 + 3.0);
      rowInTunnel[r] = insideTun ? 1 : 0;
      rowAtPortal[r] = c.pkg.tunnels.some(
        (tn) => (sGrid >= tn.s0 - 3.5 && sGrid <= tn.s0 + 3.5) || (sGrid >= tn.s1 - 3.5 && sGrid <= tn.s1 + 3.5)
      ) ? 1 : 0;
      const zDes = c.at(sGrid).fg;

      for (let j = 0; j < cols; j++) {
        const k = r * cols + j;
        const x = G.x[k], y = G.y[k];
        let z = G.z[k];
        const absO = colAbsOff[j];
        if (gradeVA) {
          const sFade = sGrid < 390400 ? (sGrid - 390200) / 200 : (sGrid > 391380 ? (391580 - sGrid) / 200 : 1.0);
          if (absO <= 360 && z > 23.0) z = z * (1 - sFade) + 23.0 * sFade;
          else if (absO <= 540 && z > 23.0) { const w = ((540 - absO) / 180) * sFade; z = z * (1 - w) + 23.0 * w; }
        }
        // Chỉ dọn cục bộ mỏm gồ trong lòng đường ray ở ngoài khu vực hầm; tuyệt đối KHÔNG đào mái taluy vào hầm/cửa hầm!
        if (!nearOrInTun && absO <= 16.0 && z > zDes - 0.25) {
          const cutFloor = zDes - 0.55;
          const maxCutZ = absO <= 10.5 ? cutFloor : cutFloor + (absO - 10.5) * 0.90;
          if (z > maxCutZ) { z = maxCutZ; G.z[k] = z; }
        }
        pos[k * 3] = x; pos[k * 3 + 1] = z; pos[k * 3 + 2] = -y;
        stampHeight(x, y, z);
      }
    }

    const sSpan = Math.max(1000, G.s[rows - 1] - G.s[0]);
    const nChunks = Math.max(6, Math.ceil(sSpan / 1450));
    const midCol = Math.floor((cols - 1) / 2);
    const colHalves = [
      [0, midCol],
      [midCol, cols - 1],
    ];
    const mainIdx = [];
    const chunkIdx = Array.from({ length: nChunks }, () => [[], []]);
    const capIdx = [];
    for (let r = 0; r < rows - 1; r++) {
      const s0 = G.s[r], s1 = G.s[r + 1];
      // Chỉ bỏ đúng hàng tam giác dốc đứng chắn ngay miệng vòm cửa hầm ([tn.s0..tn.s0+3] & [tn.s1-3..tn.s1], bề rộng +-10.5m)
      const spansPortalMouth = c.pkg.tunnels.some(
        (tn) => (s0 >= tn.s0 - 0.6 && s0 <= tn.s0 + 0.6 && s1 <= tn.s0 + 5.0)
             || (s1 >= tn.s1 - 0.6 && s1 <= tn.s1 + 0.6 && s0 >= tn.s1 - 5.0)
      );
      const isTunSpan = rowInTunnel[r] && rowInTunnel[r + 1];
      const ch = Math.min(nChunks - 1, Math.floor((r * nChunks) / Math.max(1, rows - 1)));

      for (let j = 0; j < cols - 1; j++) {
        const a = r * cols + j, q = a + 1, s = a + cols, t = s + 1;
        const maxOff = Math.max(colAbsOff[j], colAbsOff[j + 1]);

        // 1) Mở đúng miệng cửa hầm trong lòng vòm bê tông (+-10.5m), phần núi hai bên (+-10.5m trở ra) áp khít vào tường chắn cửa hầm!
        if (spansPortalMouth && maxOff <= 10.6) continue;

        // 2) Phần nóc núi trực tiếp trên thân hầm đưa vào `tunnelCapG` để chỉ mở khi bật lớp "Mở rãnh nhìn xuyên hầm"
        if (isTunSpan && maxOff <= 36.0) {
          capIdx.push(a, s, q, q, s, t);
        } else {
          mainIdx.push(a, s, q, q, s, t);
          chunkIdx[ch][j < midCol ? 0 : 1].push(a, s, q, q, s, t);
        }
      }
    }

    // Compute seamless vertex normals once across the full corridor strip, then slice into ~1.45km x 1.25km zoom-on-demand z17 chunks
    const gFullNorm = new THREE.BufferGeometry();
    gFullNorm.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    gFullNorm.setIndex(mainIdx);
    gFullNorm.computeVertexNormals();
    const fullNormals = gFullNorm.attributes.normal.array;

    for (let ch = 0; ch < nChunks; ch++) {
      const rStart = Math.floor((ch * (rows - 1)) / nChunks);
      const rEnd = Math.min(rows - 1, Math.ceil(((ch + 1) * (rows - 1)) / nChunks));
      const rCount = rEnd - rStart + 1;

      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const cIdx = chunkIdx[ch][hIdx];
        if (!cIdx.length) continue;
        const [c0, c1] = colHalves[hIdx];
        const cCols = c1 - c0 + 1;
        const vCnt = rCount * cCols;

        const cPos = new Float32Array(vCnt * 3);
        const cNorm = new Float32Array(vCnt * 3);
        const cLl = new Float64Array(vCnt * 2);
        let minLon = 1e9, maxLon = -1e9, minLat = 1e9, maxLat = -1e9;
        let ptr = 0;
        for (let rr = rStart; rr <= rEnd; rr++) {
          for (let jj = c0; jj <= c1; jj++) {
            const k = rr * cols + jj;
            cPos[ptr * 3] = pos[k * 3]; cPos[ptr * 3 + 1] = pos[k * 3 + 1]; cPos[ptr * 3 + 2] = pos[k * 3 + 2];
            cNorm[ptr * 3] = fullNormals[k * 3]; cNorm[ptr * 3 + 1] = fullNormals[k * 3 + 1]; cNorm[ptr * 3 + 2] = fullNormals[k * 3 + 2];
            const [lon, lat] = projLL(G.x[k] + originUtm.x0, G.y[k] + originUtm.y0);
            cLl[ptr * 2] = lon; cLl[ptr * 2 + 1] = lat;
            if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
            if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
            ptr++;
          }
        }
        const shiftedIdx = new Array(cIdx.length);
        for (let ii = 0; ii < cIdx.length; ii++) {
          const gi = cIdx[ii];
          const gr = Math.floor(gi / cols);
          const gj = gi - gr * cols;
          shiftedIdx[ii] = (gr - rStart) * cCols + (gj - c0);
        }

        const gChunk = new THREE.BufferGeometry();
        gChunk.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
        gChunk.setAttribute('normal', new THREE.BufferAttribute(cNorm, 3));
        gChunk.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCnt * 2), 2));
        gChunk.setIndex(shiftedIdx);
        gChunk.computeBoundingSphere();

        const matMain = createBiomeTerrainMaterial(sharedUniforms, false);
        const meshMain = new THREE.Mesh(gChunk, matMain);
        meshMain.userData = { bbox: [minLon, minLat, maxLon, maxLat], ll: cLl, count: vCnt, center: gChunk.boundingSphere.center.clone(), zDone: 0, busy: false };
        terrainG.add(meshMain); pickMeshes.push(meshMain); allTerrainMats.push(matMain); satMeshes.push(meshMain);
      }
    }
    gFullNorm.dispose();

    if (capIdx.length > 0) {
      const gCap = new THREE.BufferGeometry();
      gCap.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      gCap.setIndex(capIdx);
      gCap.computeVertexNormals();
      const matCap = createBiomeTerrainMaterial(sharedUniforms, false);
      const meshCap = new THREE.Mesh(gCap, matCap);
      tunnelCapG.add(meshCap);
      tunnelCapMats.push(matCap);
    }
  }
}

function applyTerrainLayerState() {
  for (const mat of allTerrainMats) {
    mat.transparent = STATE.layers.xray;
    mat.opacity = STATE.layers.xray ? 0.36 : 1.0;
    mat.depthWrite = !STATE.layers.xray;
    if (mat.userData?.uUseSat) {
      mat.userData.uUseSat.value = (STATE.layers.sat && !STATE.layers.xray && mat.map) ? 1.0 : 0.0;
    }
    mat.needsUpdate = true;
  }
  // Tunnel ridge cap & optional cutaway taluy benches: hidden unless user enables `tunnelCutaway`
  tunnelCapG.visible = !STATE.layers.tunnelCutaway && !STATE.layers.xray;
  tunnelCutawayG.visible = STATE.layers.tunnelCutaway && !STATE.layers.xray && STATE.compareMode === 'hsr';
  hdSatG.visible = STATE.layers.sat && !STATE.layers.xray;
  if (lastCutawayState !== STATE.layers.tunnelCutaway) {
    lastCutawayState = STATE.layers.tunnelCutaway;
    hdTileSys?.rebuildCutawayGeometry();
  }
  if (STATE.layers.sat && !STATE.layers.xray && satStreamer) satStreamer.pump(controls.target);
}

// ============================================================================
// 4. HSR STRUCTURES, FULL-LENGTH ILLUMINATED TUNNELS & INTERNATIONAL STATIONS
// ============================================================================
function ribbon(A, B, color, opts = {}) {
  const n = Math.min(A.length, B.length); if (n < 2) return null;
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), idx = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) dist += A[i].distanceTo(A[i - 1]);
    A[i].toArray(pos, i * 6); B[i].toArray(pos, i * 6 + 3);
    const u = dist * 0.1;
    uv[i * 4] = u; uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = u; uv[i * 4 + 3] = 1;
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.12, side: THREE.DoubleSide, ...opts }));
}

let NR_STATE = null;
let FR_PTS = null;
const NIGHT_GLOW_MATS = [];
const XRAY_TUNNEL_MESHES = [];

function computeNatRailState() {
  const EX = DATA.railExtra, corVA = CORS.deo_ngang;
  if (!EX || !corVA || !EX.national_rail) return null;
  const stVA = CFG.stations.find((s) => s.id === 'ga_vung_ang') || { s: 390885.4, fg: 36.3, phia: -1 };
  const pVA = corVA.at(stVA.s), nrRaw = EX.national_rail;
  const pull = Math.max(0, Math.min(1, Number(CFG.nat_rail_pull_pct) / 100));
  const nrPts = nrRaw.x.map((x, i) => ({ x, y: nrRaw.y[i], s: nrRaw.s[i], fgOrig: nrRaw.fg[i], egOrig: nrRaw.eg ? nrRaw.eg[i] : 12 }));
  let bestI = 0, bestD = Infinity;
  for (let i = 0; i < nrPts.length; i++) {
    const d = Math.hypot(nrPts[i].x - pVA.x, nrPts[i].y - pVA.y);
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const sHub = nrPts[bestI].s;
  const hNext = nrPts[Math.min(nrPts.length - 1, bestI + 5)], hPrev = nrPts[Math.max(0, bestI - 5)];
  const dirS = (hNext.x - hPrev.x) * pVA.tx + (hNext.y - hPrev.y) * pVA.ty >= 0 ? 1 : -1;
  const origOff = (pVA.x - nrPts[bestI].x) * pVA.nx + (pVA.y - nrPts[bestI].y) * pVA.ny;
  const targetOff = Math.abs(origOff) * (1 - pull) + 54.0 * pull;
  const hubBaseX = pVA.x - pVA.nx * targetOff, hubBaseY = pVA.y - pVA.ny * targetOff;
  for (let i = 0; i < nrPts.length; i++) {
    const dS = nrPts[i].s - sHub, adS = Math.abs(dS);
    let w = adS <= 360 ? 1.0 : (adS < 1350 ? 0.5 * (1 + Math.cos(Math.PI * ((adS - 360) / 990))) : 0);
    if (w > 0) {
      nrPts[i].x = nrPts[i].x * (1 - w) + (hubBaseX + dirS * pVA.tx * dS) * w;
      nrPts[i].y = nrPts[i].y * (1 - w) + (hubBaseY + dirS * pVA.ty * dS) * w;
    }
  }
  let sCross = 392820.7, minCD = Infinity, crossNatIdx = 0;
  const Lva = corVA.L;
  for (let j = 0; j < nrPts.length; j++) {
    if (nrPts[j].s < sHub + 1000) continue;
    for (let i = 0; i < Lva.s.length; i++) {
      if (Lva.s[i] < 391000 || Lva.s[i] > 394800) continue;
      const d = Math.hypot(Lva.x[i] - nrPts[j].x, Lva.y[i] - nrPts[j].y);
      if (d < minCD) { minCD = d; sCross = Lva.s[i]; crossNatIdx = j; }
    }
  }
  return { nrPts, bestI, sHub, stVA, pVA, sCross, crossNatIdx };
}

function buildRailRibbonTrack(ptsLocal, zFn, targetGroup, isNational = false, dualAtFn = null) {
  if (!ptsLocal || ptsLocal.length < 2) return;
  const L1 = [], R1 = [], Lb = [], Rb = [], Lt1 = [], Rt1 = [], Lt2 = [], Rt2 = [];
  const Rail1L1 = [], Rail1L2 = [], Rail1R1 = [], Rail1R2 = [];
  const baseHw = isNational ? 4.2 : 4.6;
  for (let i = 0; i < ptsLocal.length; i++) {
    const a = ptsLocal[Math.max(0, i - 1)], b = ptsLocal[Math.min(ptsLocal.length - 1, i + 1)];
    let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const nx = -dy, ny = dx, z = zFn(ptsLocal[i], i);
    const isDual = dualAtFn ? dualAtFn(ptsLocal[i], i) : false, hw = isDual ? 6.2 : baseHw;
    ptsLocal[i].z = z; ptsLocal[i].tx = dx; ptsLocal[i].ty = dy; ptsLocal[i].nx = nx; ptsLocal[i].ny = ny;
    L1.push(V(ptsLocal[i].x + nx * hw, ptsLocal[i].y + ny * hw, z));
    R1.push(V(ptsLocal[i].x - nx * hw, ptsLocal[i].y - ny * hw, z));
    Lb.push(V(ptsLocal[i].x + nx * (hw + 4.2), ptsLocal[i].y + ny * (hw + 4.2), z - 3.4));
    Rb.push(V(ptsLocal[i].x - nx * (hw + 4.2), ptsLocal[i].y - ny * (hw + 4.2), z - 3.4));
    const tc = isDual ? 2.4 : 0.0, gHalf = 0.70;
    Lt1.push(V(ptsLocal[i].x + nx * (tc + 1.8), ptsLocal[i].y + ny * (tc + 1.8), z + 0.35));
    Rt1.push(V(ptsLocal[i].x + nx * (tc - 1.8), ptsLocal[i].y + ny * (tc - 1.8), z + 0.35));
    Rail1L1.push(V(ptsLocal[i].x + nx * (tc + gHalf + 0.13), ptsLocal[i].y + ny * (tc + gHalf + 0.13), z + 0.55));
    Rail1L2.push(V(ptsLocal[i].x + nx * (tc + gHalf - 0.13), ptsLocal[i].y + ny * (tc + gHalf - 0.13), z + 0.55));
    Rail1R1.push(V(ptsLocal[i].x + nx * (tc - gHalf + 0.13), ptsLocal[i].y + ny * (tc - gHalf + 0.13), z + 0.55));
    Rail1R2.push(V(ptsLocal[i].x + nx * (tc - gHalf - 0.13), ptsLocal[i].y + ny * (tc - gHalf - 0.13), z + 0.55));
    if (dualAtFn) {
      Lt2.push(V(ptsLocal[i].x + nx * (-2.4 + 1.8), ptsLocal[i].y + ny * (-2.4 + 1.8), z + 0.35));
      Rt2.push(V(ptsLocal[i].x + nx * (-2.4 - 1.8), ptsLocal[i].y + ny * (-2.4 - 1.8), z + 0.35));
    }
  }
  [
    ribbon(L1, R1, 0x8e887d), ribbon(Lb, L1, 0x4f6d3a), ribbon(R1, Rb, 0x4f6d3a),
    ribbon(Lt1, Rt1, 0x6b655c), ribbon(Rail1L1, Rail1L2, 0xdbe2e8), ribbon(Rail1R1, Rail1R2, 0xdbe2e8),
    dualAtFn ? ribbon(Lt2, Rt2, 0x6b655c) : null,
  ].forEach((m) => m && targetGroup.add(m));
}

function buildBalancedCantileverBridge(cor, sCross) {
  const { L, at } = cor, spanHalf = 102.0, pierOff = 48.0, hw = 6.9;
  const depthAt = (ds) => { const dP = Math.abs(Math.abs(ds) - pierOff); return dP >= pierOff ? 2.8 : 2.8 + 3.6 * (1.0 - dP / pierOff) ** 2; };
  const segs = 40, LT = [], RT = [], LB = [], RB = [];
  for (let k = 0; k <= segs; k++) {
    const ds = -spanHalf + (2 * spanHalf * k) / segs, s = sCross + ds;
    if (s < L.s[0] || s > L.s[L.s.length - 1]) continue;
    const p = at(s), dBox = depthAt(ds);
    LT.push(V(p.x + p.nx * hw, p.y + p.ny * hw, p.fg + 0.05));
    RT.push(V(p.x - p.nx * hw, p.y - p.ny * hw, p.fg + 0.05));
    LB.push(V(p.x + p.nx * (hw * 0.54), p.y + p.ny * (hw * 0.54), p.fg - dBox));
    RB.push(V(p.x - p.nx * (hw * 0.54), p.y - p.ny * (hw * 0.54), p.fg - dBox));
  }
  [ribbon(LT, RT, 0xe5dfd5), ribbon(LT, LB, 0xd2cabe), ribbon(RT, RB, 0xd2cabe), ribbon(LB, RB, 0xa8a096)].forEach((m) => m && railG.add(m));
  const matCantPier = new THREE.MeshStandardMaterial({ color: 0xdfd5c5, roughness: 0.74 });
  const matFoot = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.86 });
  for (const ds of [-spanHalf, -pierOff, +pierOff, +spanHalf]) {
    const p = at(sCross + ds), isMain = Math.abs(Math.abs(ds) - pierOff) < 1.0, dTop = depthAt(ds);
    const zBot = getTerrainZ(p.x, p.y) - 2.5, zTop = p.fg - dTop, h = Math.max(4.0, zTop - zBot), ang = Math.atan2(p.ty, p.tx);
    if (isMain) {
      for (const bOff of [-2.2, 2.2]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(2.1, h, 7.2), matCantPier);
        blade.position.copy(V(p.x + p.tx * bOff, p.y + p.ty * bOff, zBot + h * 0.5));
        blade.rotation.y = ang; railG.add(blade);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.8, 8.2), matCantPier);
      cap.position.copy(V(p.x, p.y, zTop - 0.6)); cap.rotation.y = ang; railG.add(cap);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(9.0, 2.6, 10.6), matFoot);
      foot.position.copy(V(p.x, p.y, zBot + 1.3)); foot.rotation.y = ang; railG.add(foot);
    } else {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, 6.2), matCantPier);
      pier.position.copy(V(p.x, p.y, zBot + h * 0.5)); pier.rotation.y = ang; railG.add(pier);
    }
  }
}

function buildTunnelPortal(x, y, zRail, tx, ty, outSign) {
  const grp = new THREE.Group();
  grp.position.copy(V(x, y, zRail));
  grp.rotation.y = Math.atan2(ty, tx) + (outSign < 0 ? Math.PI : 0);

  const matWall  = new THREE.MeshStandardMaterial({ map: texLib.concreteTex, color: 0xebe6dc, roughness: 0.62 });
  const matTrim  = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55 });
  const matBlue  = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.4 });

  // Grand Retaining Headwall Collar (38m wide x 17.5m tall) sealing the mountain cut face cleanly
  const hwW = 19.5, hwH = 17.6, aW = 6.9, aH = 10.2;
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-hwW, -2.5); wallShape.lineTo(hwW, -2.5);
  wallShape.lineTo(hwW, 7.5); wallShape.lineTo(12.5, hwH);
  wallShape.lineTo(-12.5, hwH); wallShape.lineTo(-hwW, 7.5); wallShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-aW, -0.2);
  for (let k = 0; k <= 18; k++) { const th = (Math.PI * k) / 18; hole.lineTo(-Math.cos(th) * aW, Math.sin(th) * aH); }
  hole.lineTo(aW, -0.2); hole.closePath();
  wallShape.holes.push(hole);
  const headGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 4.2, bevelEnabled: false });
  headGeo.rotateY(Math.PI / 2); headGeo.translate(-2.4, 0, 0);
  grp.add(new THREE.Mesh(headGeo, matWall));

  // Blue architectural crown trim bar
  const crown = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.55, 24.5), matBlue);
  crown.position.set(-0.3, hwH - 0.3, 0); grp.add(crown);

  // Sculpted Bamboo-Cut Sonic Boom Reduction Hood (+13.5m protruding arch)
  const hoodSeg = 18, hoodPos = [], hoodIdx = [];
  const R_in = 6.95, H_in = 10.25, R_out = 7.75, H_out = 11.15;
  for (let k = 0; k <= hoodSeg; k++) {
    const th = (Math.PI * k) / hoodSeg, sn = Math.sin(th), cs = Math.cos(th), xTip = 13.5 - 9.0 * sn;
    hoodPos.push(0, sn * H_in, -cs * R_in, xTip, sn * H_in, -cs * R_in, 0, sn * H_out, -cs * R_out, xTip, sn * H_out, -cs * R_out);
  }
  for (let k = 0; k < hoodSeg; k++) {
    const b0 = k * 4, b1 = (k + 1) * 4;
    hoodIdx.push(b0, b0 + 1, b1, b1, b0 + 1, b1 + 1, b0 + 2, b1 + 2, b0 + 3, b0 + 3, b1 + 2, b1 + 3, b0 + 1, b0 + 3, b1 + 1, b1 + 1, b0 + 3, b1 + 3);
  }
  const hoodGeo = new THREE.BufferGeometry();
  hoodGeo.setAttribute('position', new THREE.Float32BufferAttribute(hoodPos, 3));
  hoodGeo.setIndex(hoodIdx); hoodGeo.computeVertexNormals();
  grp.add(new THREE.Mesh(hoodGeo, matWall));

  // Flared Retaining Wingwalls
  for (const sd of [-1, 1]) {
    const wSh = new THREE.Shape();
    wSh.moveTo(0, -1.8); wSh.lineTo(18.5, -1.8); wSh.lineTo(18.5, 3.0); wSh.lineTo(8.5, 6.8); wSh.lineTo(0, 10.4); wSh.closePath();
    const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(wSh, { depth: 1.2, bevelEnabled: false }), matTrim);
    wing.position.set(0, 0, sd * 7.7); wing.rotation.y = -sd * 0.36; grp.add(wing);
  }
  railG.add(grp);
}

/**
 * Dựng Lòng hầm Bê tông Cốt thép & Hệ thống Đèn LED Chiếu sáng Xuyên suốt 100% Chiều dài 5 Hầm!
 * - Tường bên + lối đi cứu hộ 2 bên nhìn thấy rõ cả từ bên trong lẫn từ rãnh cắt bên trên.
 * - Vòm trần bê tông dùng `THREE.BackSide` để khi ngồi Buồng lái / bay trong hầm nhìn thấy vòm hầm kín 360° có đèn LED,
 *   còn khi nhìn từ trên cao xuống qua rãnh mở (`tunnelCutaway`) thì nhìn xuyên thẳng xuống thấy rõ 2 đường ray & đoàn tàu chạy trong hầm!
 */
function buildFullIlluminatedTunnelBore(cor, I) {
  const { L, dirAt } = cor;
  const off = (i, o, z) => { const d = dirAt(i); return V(L.x[i] + d.nx * o, L.y[i] + d.ny * o, z); };
  const aW = 6.9, aH = 10.15;

  // 1) Concrete Tunnel Invert Floor & Raised Emergency Walkways (+0.85m on both sides)
  const FL = I.map((i) => off(i, aW, L.fg[i] - 0.15));
  const FR = I.map((i) => off(i, -aW, L.fg[i] - 0.15));
  const floorM = ribbon(FL, FR, 0x64748b, { map: texLib.concreteTex, roughness: 0.88 });
  if (floorM) railG.add(floorM);

  for (const sg of [-1, 1]) {
    const W1 = I.map((i) => off(i, sg * 5.25, L.fg[i] + 0.82));
    const W2 = I.map((i) => off(i, sg * 6.85, L.fg[i] + 0.82));
    const walkM = ribbon(W1, W2, 0xb8c0cc, { map: texLib.concreteTex, roughness: 0.75 });
    if (walkM) railG.add(walkM);
  }

  // 2) Lower Concrete Tunnel Sidewalls (0..45 deg & 135..180 deg — DoubleSide so cutaway trough walls are solid!)
  const wallAngles = [
    [0, 0.24 * Math.PI],
    [0.76 * Math.PI, Math.PI],
  ];
  for (const [thA, thB] of wallAngles) {
    const steps = 4;
    const cols = [];
    for (let k = 0; k <= steps; k++) {
      const th = thA + ((thB - thA) * k) / steps;
      const o = Math.cos(th) * aW, z = Math.sin(th) * aH;
      cols.push(I.map((i) => off(i, o, L.fg[i] + z)));
    }
    for (let k = 0; k < steps; k++) {
      const m = ribbon(cols[k], cols[k + 1], 0x4b5563, { roughness: 0.82 });
      if (m) railG.add(m);
    }
  }

  // 3) Upper Vault Arch Ceiling (42..138 deg — BackSide so enclosed dark-concrete vault from INSIDE cab-ride, transparent from ABOVE!)
  const crownSteps = 8;
  const crownCols = [];
  for (let k = 0; k <= crownSteps; k++) {
    const th = (0.24 + (0.52 * k) / crownSteps) * Math.PI;
    const o = Math.cos(th) * aW, z = Math.sin(th) * aH;
    crownCols.push(I.map((i) => off(i, o, L.fg[i] + z)));
  }
  for (let k = 0; k < crownSteps; k++) {
    // Note: order (crownCols[k+1], crownCols[k]) + FrontSide faces INWARD toward the train!
    const m = ribbon(crownCols[k + 1], crownCols[k], 0x334155, { side: THREE.FrontSide, roughness: 0.85 });
    if (m) railG.add(m);
  }

  // 4) Continuous Dual Tunnel LED Lighting Ribbons along both tunnel walls (+4.4m height) & Crown LEDs (+9.6m)
  for (const sg of [-1, 1]) {
    const L1 = I.map((i) => off(i, sg * 6.05, L.fg[i] + 4.35));
    const L2 = I.map((i) => off(i, sg * 6.05, L.fg[i] + 4.62));
    const ledM = ribbon(L1, L2, 0xfef08a, { emissive: 0xfbbf24, emissiveIntensity: 1.65 });
    if (ledM) railG.add(ledM);
  }
  const CL1 = I.map((i) => off(i, -0.35, L.fg[i] + 9.75));
  const CL2 = I.map((i) => off(i, +0.35, L.fg[i] + 9.75));
  const cLed = ribbon(CL1, CL2, 0xe0f2fe, { emissive: 0x7dd3fc, emissiveIntensity: 1.45 });
  if (cLed) railG.add(cLed);

  // 5) Stepped Stratified Granite Rock Cutaway Benches (CHỈ hiển thị trong `tunnelCutawayG` khi bật "Mở rãnh nhìn xuyên hầm")
  const rockMat = createBiomeTerrainMaterial(sharedUniforms, false);
  for (const sg of [-1, 1]) {
    const R0 = I.map((i) => off(i, sg * 6.8, L.fg[i] + 4.4));
    const R1 = I.map((i) => off(i, sg * 14.5, Math.max(L.fg[i] + 8.5, (L.fg[i] + L.eg[i]) * 0.5)));
    const R2 = I.map((i) => off(i, sg * 18.0, Math.max(L.fg[i] + 8.6, (L.fg[i] + L.eg[i]) * 0.5 + 0.1)));
    const R3 = I.map((i) => off(i, sg * 35.5, Math.max(L.fg[i] + 12.0, L.eg[i])));
    for (const [A, B] of [[R0, R1], [R1, R2], [R2, R3]]) {
      const m = ribbon(A, B, 0xffffff);
      if (m) {
        m.material.dispose();
        m.material = rockMat;
        tunnelCutawayG.add(m);
      }
    }
  }

  // 6) Translucent cyan X-Ray envelope (visible when full X-Ray mode is toggled)
  const R = 13.5, seg = 8, ring = [];
  for (let k = 0; k <= seg; k++) { const a = (Math.PI * k) / seg; ring.push([Math.cos(a) * R, Math.sin(a) * R + 1.5]); }
  const colsX = ring.map(([o, z]) => I.map((i) => off(i, o, L.fg[i] + z)));
  for (let k = 0; k < colsX.length - 1; k++) {
    const m = ribbon(colsX[k], colsX[k + 1], 0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.6, transparent: true, opacity: 0.42, depthWrite: false });
    if (m) { m.visible = STATE.layers.xray; railG.add(m); XRAY_TUNNEL_MESHES.push(m); }
  }
}

function buildAllStructures() {
  NR_STATE = computeNatRailState();
  const sCantCenter = NR_STATE ? NR_STATE.sCross : null;
  const hw = 6.8, DECK_D = 2.6;
  const matPier = new THREE.MeshStandardMaterial({ map: texLib.concreteTex, color: 0xe6ddd0, roughness: 0.78 });
  const matFoot = new THREE.MeshStandardMaterial({ map: texLib.concreteTex, color: 0xb0b8c4, roughness: 0.88 });

  for (const cor of Object.values(CORS)) {
    const { pkg, L, at, dirAt } = cor;
    const off = (i, o, z) => { const d = dirAt(i); return V(L.x[i] + d.nx * o, L.y[i] + d.ny * o, z); };
    const bridges = structuredClone(pkg.bridges);
    for (const st of CFG.stations) if (st.corridor === pkg.name && st.elevation_mode === 'TREN_CAO') bridges.push({ s0: st.s - 1000, s1: st.s + 1000, L: 2000 });
    const ty = new Array(L.s.length).fill('ew');
    for (let i = 0; i < L.s.length; i++) {
      const s = L.s[i];
      for (const b of bridges) if (s >= b.s0 && s <= b.s1) { ty[i] = 'br'; break; }
      for (const tn of pkg.tunnels) if (s >= tn.s0 && s <= tn.s1) { ty[i] = 'tn'; break; }
    }
    const runs = [];
    for (let i = 0; i < L.s.length; i++) {
      if (runs.length && runs[runs.length - 1].t === ty[i]) runs[runs.length - 1].i1 = i;
      else runs.push({ t: ty[i], i0: i, i1: i });
    }
    for (const r of runs) {
      const i0 = Math.max(0, r.i0 - (r.i0 > 0 ? 1 : 0)), i1 = r.i1, I = [];
      for (let i = i0; i <= i1; i++) I.push(i);
      if (I.length < 2) continue;
      if (r.t === 'br') {
        const LT = I.map((i) => off(i, hw, L.fg[i])), RT = I.map((i) => off(i, -hw, L.fg[i]));
        const LB = I.map((i) => off(i, hw * 0.56, L.fg[i] - DECK_D)), RB = I.map((i) => off(i, -hw * 0.56, L.fg[i] - DECK_D));
        [ribbon(LT, RT, 0xebe6dc, { map: texLib.concreteTex }), ribbon(LT, LB, 0xd8d1c5, { map: texLib.concreteTex }), ribbon(RT, RB, 0xd8d1c5, { map: texLib.concreteTex }), ribbon(LB, RB, 0xb8b1a5, { map: texLib.concreteTex })].forEach((m) => { if (m) { railG.add(m); pickMeshes.push(m); } });
        const s0 = L.s[r.i0], s1 = L.s[r.i1], Lb = s1 - s0, spanStep = pkg.name === 'mid_corridor' ? 48 : 32;
        const nSpan = Math.max(1, Math.round(Lb / spanStep)), sp = Lb / nSpan, piers = [];
        for (let k = 1; k < nSpan; k++) {
          const ps = s0 + k * sp;
          // Skip regular piers inside station hall footprint where hammerhead station piers stand
          const inStation = CFG.stations.some((st) => st.corridor === pkg.name && Math.abs(ps - st.s) < 210);
          if (inStation) continue;
          if (pkg.name === 'deo_ngang' && sCantCenter !== null && Math.abs(ps - sCantCenter) < 96.0) continue;
          piers.push(ps);
        }
        const box = new THREE.BoxGeometry(1, 1, 1);
        const pierIM = new THREE.InstancedMesh(box, matPier, Math.max(1, piers.length));
        const footIM = new THREE.InstancedMesh(box, matFoot, Math.max(1, piers.length));
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);
        let cnt = 0;
        piers.forEach((s) => {
          const p = at(s), h = Math.max(4.0, p.fg - DECK_D - p.eg + 2.0), baseZ = p.fg - DECK_D - h;
          q.setFromAxisAngle(yAx, Math.atan2(p.ty, p.tx));
          m4.compose(V(p.x, p.y, baseZ + h / 2), q, sc.set(2.4, h, 5.5)); pierIM.setMatrixAt(cnt, m4);
          m4.compose(V(p.x, p.y, baseZ + 1.2), q, sc.set(5.5, 2.4, 8.8)); footIM.setMatrixAt(cnt, m4);
          cnt++;
        });
        pierIM.count = cnt; footIM.count = cnt;
        pierIM.instanceMatrix.needsUpdate = footIM.instanceMatrix.needsUpdate = true;
        railG.add(pierIM, footIM);
      } else if (r.t === 'tn') {
        buildFullIlluminatedTunnelBore(cor, I);
        [[I[0], -1], [I[I.length - 1], 1]].forEach(([pi, outSign]) => {
          const d = dirAt(pi);
          buildTunnelPortal(L.x[pi], L.y[pi], L.fg[pi], d.tx, d.ty, outSign);
        });
      } else {
        const LT = I.map((i) => off(i, hw, L.fg[i])), RT = I.map((i) => off(i, -hw, L.fg[i]));
        const sub = ribbon(LT, RT, 0x9e988e); if (sub) { railG.add(sub); pickMeshes.push(sub); }
        const out = (i) => hw + Math.min(18, Math.max(3, Math.abs(L.fg[i] - L.eg[i]) * 1.45));
        const LO = I.map((i) => off(i, out(i), L.eg[i] - 0.6)), RO = I.map((i) => off(i, -out(i), L.eg[i] - 0.6));
        [ribbon(LT, LO, 0x5c7c42), ribbon(RT, RO, 0x5c7c42)].forEach((m) => m && railG.add(m));
      }
    }
    if (pkg.name === 'deo_ngang' && sCantCenter !== null) buildBalancedCantileverBridge(cor, sCantCenter);
    const stns = CFG.stations.filter((st) => st.corridor === pkg.name).map((st) => ({ loai: 'ga', kieu: st.kieu, ten: st.ten, s: st.s, phia: st.phia }));
    const groups = buildHsr({ L, at, V, runs, hw, isHSR: true, concreteTex: texLib.concreteTex, layers: { slab: true, ocs: pkg.name !== 'mid_corridor', noise: true, fence: true, subst: false, stn: stns.length > 0 }, points: stns, addLabel: () => null });
    Object.values(groups).forEach((g) => railG.add(g));

    // Build International High-Speed Rail Station & Platforms!
    for (const st of CFG.stations) {
      if (st.corridor === pkg.name) {
        buildInternationalStation({ cor, st, getTerrainZ, V, targetGroup: stnTodG, nightGlowList: NIGHT_GLOW_MATS, texLib });
      }
    }
  }

  // National Rail, Skybridge & Freight Branch at Vũng Áng
  const EX = DATA.railExtra, corVA = CORS.deo_ngang;
  if (EX && corVA) {
    const brRaw = EX.freight_branch;
    if (brRaw && brRaw.x.length > 2) {
      const startIdx = Math.max(0, brRaw.s.findIndex((sv) => sv >= 730));
      const brPts = brRaw.x.slice(startIdx).map((x, k) => ({ x, y: brRaw.y[startIdx + k], s: brRaw.s[startIdx + k] }));
      const sSplit = 880.0, sRampEnd = 2080.0;
      const pSplitHsr = corVA.at(392425.0), zSplitTop = pSplitHsr ? pSplitHsr.fg : 28.3;
      const pMergePt = brPts.find((pt) => pt.s >= sRampEnd) || brPts[brPts.length - 1];
      const zMergeTarget = Math.max(getTerrainZ(pMergePt.x, pMergePt.y) + 2.2, 13.5);
      buildRailRibbonTrack(brPts, (pt) => {
        const zTer = getTerrainZ(pt.x, pt.y); pt.eg = zTer;
        if (pt.s <= sSplit) return Math.max(zTer + 2.0, zSplitTop);
        if (pt.s <= sRampEnd) { const u = (pt.s - sSplit) / (sRampEnd - sSplit); return Math.max(zTer + 2.0, zSplitTop + (zMergeTarget - zSplitTop) * (3 * u * u - 2 * u * u * u)); }
        return Math.max(zTer + 2.0, 11.2);
      }, natRailG, false, null);
      FR_PTS = brPts;
    }
    if (NR_STATE) {
      const { nrPts, bestI, sHub, stVA, pVA, crossNatIdx } = NR_STATE;
      const hub0 = nrPts[bestI];
      const zHubDeck = getTerrainZ(hub0.x, hub0.y) + 5.2;
      const zCrossMax = nrPts[crossNatIdx] ? Math.max(getTerrainZ(nrPts[crossNatIdx].x, nrPts[crossNatIdx].y) + 1.4, 13.5) : 15.0;
      buildRailRibbonTrack(nrPts, (pt) => {
        const zTer = getTerrainZ(pt.x, pt.y); pt.eg = zTer;
        const dHub = Math.abs(pt.s - sHub), dCross = Math.abs(pt.s - nrPts[crossNatIdx].s);
        let zTrack = Math.max(zTer + 1.6, 12.5);
        if (dHub <= 145) zTrack = zHubDeck;
        else if (dHub <= 620) { const u = 1.0 - (dHub - 145) / 475, sm = 3 * u * u - 2 * u * u * u; zTrack = zTrack * (1 - sm) + zHubDeck * sm; }
        if (dCross < 180) { const capZ = Math.min(zCrossMax + 1.5, corVA.at(NR_STATE.sCross).fg - 11.5); zTrack = Math.min(zTrack, Math.max(zTer + 1.1, capZ)); }
        return zTrack;
      }, natRailG, true, (pt) => Math.abs(pt.s - sHub) <= 230);

      const hubPt = nrPts[bestI], hubGrp = new THREE.Group();
      hubGrp.position.copy(V(hubPt.x, hubPt.y, 0)); hubGrp.rotation.y = Math.atan2(hubPt.ty, hubPt.tx);
      const zNat = hubPt.z;
      const addNBox = (lx, ly, lz, sx, sy, sz, col, r = 0.45) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color: col, roughness: r }));
        mesh.position.set(lx, ly, lz); hubGrp.add(mesh);
      };
      addNBox(0, zNat - 3.0, 0, 260, 6.2, 26.0, 0xcbd5e1, 0.78);
      addNBox(0, zNat + 0.65, 7.2, 250, 1.3, 5.8, 0xf1ede4, 0.65);
      addNBox(0, zNat + 0.65, -7.2, 250, 1.3, 5.8, 0xf1ede4, 0.65);
      addNBox(0, zNat + 7.2, 6.8, 224, 0.55, 8.2, 0xf8fafc, 0.28);
      addNBox(0, zNat + 7.2, -6.8, 224, 0.55, 8.2, 0xf8fafc, 0.28);
      addNBox(0, zNat + 4.4, -15.0, 112, 7.8, 12.0, 0x1e6091, 0.16);
      natRailG.add(hubGrp);

      // Sleek Glazed Pedestrian Transfer Skybridge
      const pStart = V(hubPt.x, hubPt.y, zNat + 7.4);
      const pEnd = V(pVA.x - pVA.nx * 15.0, pVA.y - pVA.ny * 15.0, stVA.fg + 2.6);
      const bVec = pEnd.clone().sub(pStart), bLen = bVec.length();
      if (bLen > 8 && bLen < 750) {
        const bridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(bLen, 4.2, 8.2), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.72, transparent: true, opacity: 0.76 }));
        bridgeMesh.position.copy(pStart.clone().addScaledVector(bVec, 0.5));
        bridgeMesh.lookAt(pEnd); bridgeMesh.rotateY(Math.PI / 2);
        natRailG.add(bridgeMesh);
        const roofM = new THREE.Mesh(new THREE.BoxGeometry(bLen + 2, 0.55, 9.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 }));
        roofM.position.copy(bridgeMesh.position).add(new THREE.Vector3(0, 2.35, 0));
        roofM.rotation.copy(bridgeMesh.rotation);
        natRailG.add(roofM);
      }
      NR_STATE.hubPt = hubPt;
    }
  }
}

function buildConnectingRoads() {
  const lampList = [];
  for (const rd of CFG.roads) {
    if (!rd.points || rd.points.length < 2) continue;
    const dense = [];
    let cumD = 0;
    for (let k = 0; k < rd.points.length - 1; k++) {
      const [ax, ay] = rd.points[k], [bx, by] = rd.points[k + 1];
      const steps = Math.max(4, Math.ceil(Math.hypot(bx - ax, by - ay) / 5.5));
      for (let m = (k === 0 ? 0 : 1); m <= steps; m++) {
        const t = m / steps, wx = ax + (bx - ax) * t, wy = ay + (by - ay) * t;
        if (dense.length) cumD += Math.hypot(wx - dense[dense.length - 1].wx, wy - dense[dense.length - 1].wy);
        let z = getTerrainZ(wx, wy) + 1.1;
        if (typeof rd._zStart === 'number') {
          const u = Math.min(1, cumD / (rd._zBlendLen || 110));
          const sm = u * u * (3 - 2 * u);
          z = rd._zStart + (z - rd._zStart) * sm;
        }
        dense.push({ wx, wy, z });
      }
    }
    const hw = (rd.width || 14) * 0.5;
    const L1 = [], R1 = [], Le = [], Le2 = [], Re = [], Re2 = [];
    const Lc1 = [], Lc2 = [], Rc1 = [], Rc2 = [], Ls1 = [], Ls2 = [], Rs1 = [], Rs2 = [], Lt = [], Rt = [];
    let accLen = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 1)], b = dense[Math.min(dense.length - 1, i + 1)];
      let dx = b.wx - a.wx, dy = b.wy - a.wy; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const nx = -dy, ny = dx;
      const { wx, wy, z } = dense[i];
      if (i > 0) accLen += Math.hypot(wx - dense[i - 1].wx, wy - dense[i - 1].wy);

      // Asphalt carriageway
      L1.push(V(wx + nx * hw, wy + ny * hw, z));
      R1.push(V(wx - nx * hw, wy - ny * hw, z));
      // Continuous crisp white edge lines (+-hw - 0.35m)
      Le.push(V(wx + nx * (hw - 0.25), wy + ny * (hw - 0.25), z + 0.05));
      Le2.push(V(wx + nx * (hw - 0.45), wy + ny * (hw - 0.45), z + 0.05));
      Re.push(V(wx - nx * (hw - 0.45), wy - ny * (hw - 0.45), z + 0.05));
      Re2.push(V(wx - nx * (hw - 0.25), wy - ny * (hw - 0.25), z + 0.05));
      // Raised concrete curbs + brick sidewalks (+2.2m) + grassed embankment slopes
      Lc1.push(V(wx + nx * hw, wy + ny * hw, z + 0.16));
      Lc2.push(V(wx + nx * (hw + 0.26), wy + ny * (hw + 0.26), z + 0.16));
      Rc1.push(V(wx - nx * (hw + 0.26), wy - ny * (hw + 0.26), z + 0.16));
      Rc2.push(V(wx - nx * hw, wy - ny * hw, z + 0.16));
      Ls1.push(V(wx + nx * (hw + 0.26), wy + ny * (hw + 0.26), z + 0.15));
      Ls2.push(V(wx + nx * (hw + 2.45), wy + ny * (hw + 2.45), z + 0.12));
      Rs1.push(V(wx - nx * (hw + 2.45), wy - ny * (hw + 2.45), z + 0.12));
      Rs2.push(V(wx - nx * (hw + 0.26), wy - ny * (hw + 0.26), z + 0.15));
      Lt.push(V(wx + nx * (hw + 5.2), wy + ny * (hw + 5.2), getTerrainZ(wx + nx * (hw + 5.2), wy + ny * (hw + 5.2)) - 0.25));
      Rt.push(V(wx - nx * (hw + 5.2), wy - ny * (hw + 5.2), getTerrainZ(wx - nx * (hw + 5.2), wy - ny * (hw + 5.2)) - 0.25));

      if (Math.floor(accLen / 44) !== Math.floor((accLen - 5.5) / 44)) {
        const yaw = Math.atan2(dy, dx);
        lampList.push({ wx: wx + nx * (hw + 0.75), wy: wy + ny * (hw + 0.75), z: z + 0.15, yaw: yaw + Math.PI / 2 });
        lampList.push({ wx: wx - nx * (hw + 0.75), wy: wy - ny * (hw + 0.75), z: z + 0.15, yaw: yaw - Math.PI / 2 });
      }
    }
    const rm = ribbon(L1, R1, 0xffffff, { map: texLib.asphaltTex, roughness: 0.84, metalness: 0.05 }); if (rm) roadG.add(rm);
    [ribbon(Le, Le2, 0xf8fafc, { roughness: 0.55 }), ribbon(Re, Re2, 0xf8fafc, { roughness: 0.55 })].forEach((m) => m && roadG.add(m));
    [ribbon(Lc1, Lc2, 0xdad4c8, { map: texLib.concreteTex, roughness: 0.72 }), ribbon(Rc1, Rc2, 0xdad4c8, { map: texLib.concreteTex, roughness: 0.72 })].forEach((m) => m && roadG.add(m));
    [ribbon(Ls1, Ls2, 0xf0ebe0, { map: texLib.curbBrickTex, roughness: 0.78 }), ribbon(Rs1, Rs2, 0xf0ebe0, { map: texLib.curbBrickTex, roughness: 0.78 })].forEach((m) => m && roadG.add(m));
    [ribbon(Ls2, Lt, 0x5c7c42, { roughness: 0.90 }), ribbon(Rs1, Rt, 0x5c7c42, { roughness: 0.90 })].forEach((m) => m && roadG.add(m));

    // Dashed centerline (4.5m paint / 5.5m gap)
    let segStart = 0;
    for (let i = 1; i < dense.length; i++) {
      segStart += Math.hypot(dense[i].wx - dense[i - 1].wx, dense[i].wy - dense[i - 1].wy);
      if ((segStart % 11.0) < 5.5) {
        const a = dense[i - 1], b = dense[i];
        let dx = b.wx - a.wx, dy = b.wy - a.wy; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const nx = -dy, ny = dx;
        const dm = ribbon(
          [V(a.wx + nx * 0.16, a.wy + ny * 0.16, a.z + 0.05), V(b.wx + nx * 0.16, b.wy + ny * 0.16, b.z + 0.05)],
          [V(a.wx - nx * 0.16, a.wy - ny * 0.16, a.z + 0.05), V(b.wx - nx * 0.16, b.wy - ny * 0.16, b.z + 0.05)],
          0xfacc15
        );
        if (dm) roadG.add(dm);
      }
    }
  }
  if (lampList.length) {
    const poleG = new THREE.CylinderGeometry(0.08, 0.14, 7.6, 7); poleG.translate(0, 3.8, 0);
    const armG = new THREE.BoxGeometry(0.10, 0.10, 1.5); armG.translate(0, 7.55, 0.7);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.35 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.25, roughness: 0.2 });
    NIGHT_GLOW_MATS.push({ mat: bulbMat, base: 0.22, night: 2.8 });
    const bulbG = new THREE.BoxGeometry(0.32, 0.12, 0.62); bulbG.translate(0, 7.48, 1.25);

    const poleIM = new THREE.InstancedMesh(poleG, lampMat, lampList.length);
    const armIM = new THREE.InstancedMesh(armG, lampMat, lampList.length);
    const bulbIM = new THREE.InstancedMesh(bulbG, bulbMat, lampList.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), yAx = new THREE.Vector3(0, 1, 0);
    lampList.forEach((lp, i) => {
      q.setFromAxisAngle(yAx, lp.yaw);
      m4.compose(V(lp.wx, lp.wy, lp.z), q, sc);
      poleIM.setMatrixAt(i, m4); armIM.setMatrixAt(i, m4); bulbIM.setMatrixAt(i, m4);
    });
    poleIM.instanceMatrix.needsUpdate = armIM.instanceMatrix.needsUpdate = bulbIM.instanceMatrix.needsUpdate = true;
    roadG.add(poleIM, armIM, bulbIM);
  }
}

function buildPowerInfrastructure() {
  const PI = DATA.powerInfra; if (!PI || !PI.lines) return;
  const makeTower = (kv) => {
    const b = kv === 500 ? 4.0 : 2.6, hP = kv === 500 ? 43.0 : (kv === 220 ? 32.0 : 23.0);
    const geo = new THREE.CylinderGeometry(0.65, b, hP, 4);
    geo.translate(0, hP * 0.5, 0);
    return { geo, hP };
  };
  const spec = {
    500: { ...makeTower(500), col: 0xdbe2ea, wCol: 0xd9534f, list: [], wires: [] },
    220: { ...makeTower(220), col: 0xcbd5e1, wCol: 0x9b6bcc, list: [], wires: [] },
    110: { ...makeTower(110), col: 0xb8c4d0, wCol: 0x3b82a6, list: [], wires: [] },
  };
  for (const ln of PI.lines) {
    const sp = spec[ln.kv] || spec[110], pts = ln.pts; if (pts.length < 2) continue;
    const tws = pts.map(([wx, wy]) => ({ wx, wy, z: getTerrainZ(wx, wy) }));
    tws.forEach((t) => sp.list.push(t));
    for (let i = 0; i < tws.length - 1; i++) {
      const A = tws[i], B = tws[i + 1], sag = Math.min(7.5, Math.hypot(B.wx - A.wx, B.wy - A.wy) * 0.014);
      for (let k = 0; k < 6; k++) {
        const t0 = k / 6, t1 = (k + 1) / 6;
        const p0 = V(A.wx + (B.wx - A.wx) * t0, A.wy + (B.wy - A.wy) * t0, A.z + sp.hP * 0.88 + (B.z - A.z) * t0 - 4 * sag * t0 * (1 - t0));
        const p1 = V(A.wx + (B.wx - A.wx) * t1, A.wy + (B.wy - A.wy) * t1, A.z + sp.hP * 0.88 + (B.z - A.z) * t1 - 4 * sag * t1 * (1 - t1));
        sp.wires.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }
  }
  const m4 = new THREE.Matrix4();
  for (const kv of [500, 220, 110]) {
    const sp = spec[kv];
    if (sp.list.length) {
      const im = new THREE.InstancedMesh(sp.geo, new THREE.MeshStandardMaterial({ color: sp.col, metalness: 0.6, roughness: 0.4, wireframe: true }), sp.list.length);
      sp.list.forEach((t, i) => { m4.makeTranslation(t.wx, t.z, -t.wy); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
      powerG.add(im);
    }
    if (sp.wires.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(sp.wires, 3));
      powerG.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: sp.wCol, transparent: true, opacity: 0.72 })));
    }
  }
}

// ============================================================================
// 5. BUILD ENTIRE WORLD, STATIONS, TOD & LIVELY ANIMATION ENGINE
// ============================================================================
setLoadProgress(12, 'Đang dựng địa hình Hà Tĩnh – Hoành Sơn & mặt biển Vũng Áng…');
buildAllTerrain();
applyTerrainLayerState();

setLoadProgress(22, 'Đang dựng cầu cạn, lòng hầm LED & hạ tầng tuyến…');
buildAllStructures();

// Align Ga Hà Tĩnh connecting roads seamlessly onto PA2's built-in 15m boulevard wings
// (lx = +-357.24m, lz = +28.50m, Y = 4.24m) so no road cuts through the semicircular plaza!
{
  const stHT = CFG.stations.find((s) => s.id === 'ga_ha_tinh');
  const corHT = stHT && CORS[stHT.corridor];
  if (stHT && corHT) {
    const pHT = corHT.at(stHT.s);
    const toVN = (lx, lz) => [pHT.x + pHT.tx * lx - pHT.nx * lz, pHT.y + pHT.ty * lx - pHT.ny * lz];
    const oldIdx = CFG.roads.findIndex((r) => r.id === 'road_1798027813093');
    if (oldIdx >= 0) CFG.roads.splice(oldIdx, 1);
    CFG.roads.push(
      {
        id: 'pa2_wing_nw',
        corridor: 'ha_tinh_ga',
        station_id: 'ga_ha_tinh',
        name: 'Đường kết nối Tây Bắc Ga Hà Tĩnh PA2',
        width: 15,
        _zStart: 4.24,
        _zBlendLen: 110,
        _skipAutoTraffic: true,
        points: [toVN(-357.24, 28.5), toVN(-530, 28.5), toVN(-702.22, 28.5)],
      },
      {
        id: 'pa2_wing_se',
        corridor: 'ha_tinh_ga',
        station_id: 'ga_ha_tinh',
        name: 'Đường kết nối Đông Nam Ga Hà Tĩnh PA2',
        width: 15,
        _zStart: 4.24,
        _zBlendLen: 110,
        _skipAutoTraffic: true,
        points: [toVN(357.24, 28.5), toVN(580, 28.5), toVN(820, 28.5)],
      }
    );
  }
}

buildConnectingRoads();
buildModernTodDistrict({ CFG, getTerrainZ, V, targetGroup: stnTodG, nightGlowList: NIGHT_GLOW_MATS, texLib });
buildPowerInfrastructure();

// Load Ga Ha Tinh PA2 ("Những trang sách đang mở") & Depot / Bãi đỗ tàu (SKP -> instanced WebP packs)
// Note: tod_hatinh_skp.bin removed per user request ("xóa mấy cái nhà TOD mới lod")
// Hide the old procedural Ga Hà Tĩnh shell IMMEDIATELY so it NEVER flashes before PA2 finishes loading!
let _loadReadyPromise = Promise.resolve();
{
  const stHT = CFG.stations.find((s) => s.id === 'ga_ha_tinh');
  const corHT = stHT && CORS[stHT.corridor];
  if (stHT) {
    if (stHT._grp) stHT._grp.visible = false;
    else if (stHT._procShellGrp) stHT._procShellGrp.visible = false;
  }
  const progState = { pa2: 0, depot: 0, osm: 0 };
  const updateDlProgress = (statusText) => {
    const frac = progState.pa2 * 0.58 + progState.depot * 0.20 + progState.osm * 0.22;
    setLoadProgress(32 + frac * 62, statusText);
  };
  const fmtMB = (b) => (b / 1048576).toFixed(1).replace('.', ',');
  const pending = [];

  if (stHT && corHT) {
    const pHT = corHT.at(stHT.s);
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const angHT = Math.atan2(pHT.ty, pHT.tx);

    // Hide the 2 overlapping procedural Hà Tĩnh TOD blocks around Ga Hà Tĩnh PA2
    for (const td of CFG.tods) {
      if (td._grp && (td.id === 'tod_1797990350848' || td.id === 'tod_1798027972318')) {
        td._grp.visible = false;
      }
    }

    pending.push(
      loadGaHaTinhSkp(stnTodG, {
        url: './data/ga_hatinh_pa2.bin',
        name: 'GaHaTinh_PA2_SKP',
        anchorPos: V(pHT.x, pHT.y, 0),
        alongShift: 0,
        latShift: 0,
        elevOffset: 0,
        rotY: angHT,
        tx: pHT.tx,
        ty: pHT.ty,
        anisotropy: aniso,
        onProgress: (loaded, total) => {
          const est = total || 4370000;
          progState.pa2 = Math.min(1, loaded / est);
          updateDlProgress(`Đang tải Ga Hà Tĩnh PA2 (${fmtMB(loaded)} / ${fmtMB(est)} MB)…`);
        },
        onReady: (pa2Root) => {
          progState.pa2 = 1;
          updateDlProgress('Đang dựng kiến trúc & vật liệu Ga Hà Tĩnh PA2…');
          if (stHT._grp) stHT._grp.visible = false;
          else if (stHT._procShellGrp) stHT._procShellGrp.visible = false;

          // Grounded foundation skirt beneath PA2 raised podium (eg ~2.5m -> podium ~4.35m)
          const skirtMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.86, metalness: 0.04 });
          const frontSkirt = new THREE.Mesh(new THREE.CylinderGeometry(144.8, 147.2, 3.0, 48, 1, false, -Math.PI * 0.5, Math.PI), skirtMat);
          frontSkirt.position.set(0, 2.85, 0.5);
          frontSkirt.receiveShadow = true;
          pa2Root.add(frontSkirt);
          const rearSkirt = new THREE.Mesh(new THREE.CylinderGeometry(96.0, 98.2, 3.0, 40, 1, false, Math.PI * 0.5, Math.PI), skirtMat);
          rearSkirt.position.set(0, 2.85, -1.5);
          rearSkirt.receiveShadow = true;
          pa2Root.add(rearSkirt);
        },
      }).catch((err) => {
        console.warn('Ga Ha Tinh PA2 SKP pack load failed, revealing procedural fallback:', err);
        progState.pa2 = 1;
        if (stHT._grp) stHT._grp.visible = true;
        else if (stHT._procShellGrp) stHT._procShellGrp.visible = true;
      })
    );

    pending.push(
      loadGaHaTinhSkp(stnTodG, {
        url: './data/depot_hatinh_skp.bin',
        name: 'DepotHaTinh_SKP',
        anchorPos: V(pHT.x, pHT.y, 0),
        alongShift: 30.18,
        latShift: 4.35,
        tx: pHT.tx,
        ty: pHT.ty,
        anisotropy: aniso,
        onProgress: (loaded, total) => {
          const est = total || 1400000;
          progState.depot = Math.min(1, loaded / est);
          updateDlProgress(`Đang tải bãi đỗ tàu Depot Hà Tĩnh (${Math.round(progState.depot * 100)}%)…`);
        },
        onReady: () => { progState.depot = 1; updateDlProgress('Đã tải xong Depot & bãi đỗ tàu…'); },
      }).catch((err) => {
        progState.depot = 1;
        console.warn('Depot Ha Tinh SKP pack load failed:', err);
      })
    );
  }

  pending.push(
    loadExistingOsmConditions({
      url: './data/existing_osm.bin',
      propsUrl: './data/viet_flora_props.bin',
      targetGroup: villageG,
      getTerrainZ,
      V,
      texLib,
      sharedUniforms,
      excludeBuilding: (wx, wy) => {
        const stHT2 = CFG.stations.find((s) => s.id === 'ga_ha_tinh');
        const corHT2 = stHT2 && CORS[stHT2.corridor];
        if (!stHT2 || !corHT2) return false;
        const pHT2 = corHT2.at(stHT2.s);
        const dx = wx - pHT2.x, dy = wy - pHT2.y;
        const lx = dx * pHT2.tx + dy * pHT2.ty;
        const lz = -(dx * pHT2.nx + dy * pHT2.ny);
        if (lz >= -20 && Math.hypot(lx, lz - 5) < 176) return true;
        if (lz < -20 && Math.hypot(lx, lz + 5) < 116) return true;
        if (Math.abs(lx) < 365 && Math.abs(lz) < 30) return true;
        if (lx >= -718 && lx <= 835 && lz >= 14 && lz <= 44) return true;
        return false;
      },
      onProgress: (_tag, loaded, total) => {
        const est = total || 520000;
        progState.osm = Math.min(1, loaded / est);
        updateDlProgress(`Đang tải 15.820 nhà dân & cây 3D hiện trạng (${Math.round(progState.osm * 100)}%)…`);
      },
      onReady: (_grp, _data, api) => {
        progState.osm = 1;
        existingOsmApi = api;
        updateDlProgress('Đã nạp xong hiện trạng 418 chunk Multi-LOD…');
      },
    }).catch((err) => {
      progState.osm = 1;
      console.warn('Existing OSM conditions pack load failed:', err);
    })
  );

  _loadReadyPromise = Promise.allSettled(pending);
}

todZonesApi = buildTodInfluenceZones({ CFG, CORS, getTerrainZ, V, targetGroup: todZonesG });
todZonesG.visible = STATE.layers.todZones;

setLoadProgress(28, 'Đang khởi tạo 8 đoàn tàu chạy liên tục, 720 người đi bộ & rừng cây…');
const { groupTrees, groupVillages, houseWallMat, updateForestLod } = buildForestAndVillages({
  MASTER_LINE, CORS, reg: REG_TERRAIN, CFG, NR_STATE, FR_PTS, V, texLib, sharedUniforms,
});
const nearGrass = createNearGrassSystem({
  CORS, CFG, getTerrainZ, V, grassAtlasTex: texLib.grassAtlasTex, sharedUniforms,
});
const satBadgeEl = $('#satBadge');
let baseSatActive = 0, baseSatZ = 14, hdSatActive = 0, hdSatZ = 17;
const syncSatBadge = () => {
  if (!satBadgeEl) return;
  if (hdSatActive > 0) {
    satBadgeEl.textContent = `Đang làm nét ảnh vệ tinh HD (z${hdSatZ})…`;
    satBadgeEl.classList.add('show');
  } else if (baseSatActive > 0) {
    satBadgeEl.textContent = `Đang tải ảnh vệ tinh vùng đang xem (z${baseSatZ})…`;
    satBadgeEl.classList.add('show');
  } else {
    satBadgeEl.classList.remove('show');
  }
};
satStreamer = createSatelliteStreamer(
  satMeshes,
  () => STATE.layers.sat && !STATE.layers.xray,
  (activeCnt, z) => { baseSatActive = activeCnt; baseSatZ = z; syncSatBadge(); }
);
hdTileSys = createProgressiveHdTileSystem({
  originUtm: DATA.defaultConfig.origin_utm,
  getTerrainZ,
  V,
  sharedUniforms,
  anisotropy: renderer.capabilities.getMaxAnisotropy(),
  getEnabled: () => STATE.layers.sat && !STATE.layers.xray,
  skipPointFn: (wx, wy) => {
    if (!STATE.layers.tunnelCutaway) return false;
    for (const cor of Object.values(CORS)) {
      const L = cor.L;
      for (const tn of cor.pkg.tunnels) {
        const pMid = cor.at((tn.s0 + tn.s1) * 0.5);
        if (Math.hypot(wx - pMid.x, wy - pMid.y) > (tn.s1 - tn.s0) * 0.6 + 120) continue;
        for (let i = 0; i < L.s.length; i += 2) {
          if (L.s[i] < tn.s0 || L.s[i] > tn.s1) continue;
          if (Math.hypot(wx - L.x[i], wy - L.y[i]) < 42) return true;
        }
      }
    }
    return false;
  },
  onStatus: (activeCnt, z) => { hdSatActive = activeCnt; hdSatZ = z; syncSatBadge(); },
});
hdSatG.add(hdTileSys.group);
treeG.add(groupTrees, nearGrass.group);
villageG.add(groupVillages);

const livelyWorld = createLivelyWorld({
  MASTER_LINE,
  masterAt,
  CFG,
  CORS,
  NR_STATE,
  FR_PTS,
  tunnels: DATA.allTunnels,
  getTerrainZ,
  V,
  trainGroup: trainG,
  lifeGroup: lifeG,
  nightGlowList: NIGHT_GLOW_MATS,
  renderer,
  onReady: (eng) => {
    eng.setEnv(scene.environment, scene.environmentIntensity || 0.72);
    eng.setNight((TIME_PRESETS[envSys.getTime()]?.night || 0) > 0.4);
  },
});

const cinematicFx = createCinematicFxSystem({
  scene, MASTER_LINE, masterAt, CORS, CFG, V, sharedUniforms,
});

const envSys = createEnvironmentSystem({
  scene, renderer, sun: sunLight, hemi: hemiLight, fill: fillLight, sharedUniforms, houseWallMat,
});

// Enable crisp dynamic shadows across terrain, stations, viaducts, trains, trees & villages
function enableSceneShadows() {
  for (const g of [regTerrainG, terrainG, tunnelCapG]) {
    g.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  }
  for (const g of [railG, stnTodG, natRailG, roadG, trainG, lifeG]) {
    g.traverse((o) => {
      if (!o.isMesh) return;
      const mat = o.material;
      const isTrans = mat && mat.transparent;
      const isEmissiveOnly = mat && mat.isMeshBasicMaterial;
      o.castShadow = !isTrans && !isEmissiveOnly;
      o.receiveShadow = !isEmissiveOnly;
    });
  }
}
enableSceneShadows();

rebuildPostProcessing();

// ============================================================================
// 6. CURATED VIEWPOINTS CATALOG
// ============================================================================
const pHT = masterAt(332231.7);
const pCant = masterAt(NR_STATE ? NR_STATE.sCross : 392821);
const pH3N = masterAt(398899);
const pValley = masterAt(403180);
const pH4S = masterAt(408300);
const yawInH3 = (Math.atan2(pH3N.ty, -pH3N.tx) * 180) / Math.PI;
const yawOutH4 = (Math.atan2(-pH4S.ty, pH4S.tx) * 180) / Math.PI;

const VIEWPOINT_CATEGORIES = [
  {
    title: 'Toàn cảnh & Vùng địa lý',
    items: [
      { id: 'ov_all',   name: 'Toàn tuyến 82 km',         tag: 'Hà Tĩnh – Đèo Ngang', wx: 26500, wy: -21000, wz: 40, dist: 42000, yaw: -115, pitch: 44 },
      { id: 'ov_plain', name: 'Đồng bằng Hà Tĩnh',        tag: 'Thạch Hà – Cẩm Xuyên', s: 334500, dist: 2400, yaw: -125, pitch: 30 },
      { id: 'ov_bay',   name: 'Vịnh Vũng Áng & Tàu biển', tag: 'Cảng Sơn Dương',      wx: 49200, wy: -28200, wz: 22, dist: 5600, yaw: -145, pitch: 28 },
      { id: 'ov_hs',    name: 'Dãy Hoành Sơn hùng vĩ',    tag: 'Đỉnh 722m sát biển',  wx: 51500, wy: -38500, wz: 380, dist: 6400, yaw: -155, pitch: 26 },
      { id: 'ov_hthub', name: 'Tổ hợp TOD Ga Hà Tĩnh',    tag: 'Km332+232',           s: 332231.7, dist: 1150, yaw: -122, pitch: 32 },
      { id: 'tod_ht_r', name: 'Vòng tròn TOD Ga Hà Tĩnh', tag: 'S = 319 Ha · R=1–3km', s: 332231.7, dist: 6400, yaw: -138, pitch: 66 },
      { id: 'tod_va_r', name: 'Vòng tròn TOD Ga Vũng Áng',tag: 'S = 187 Ha · R=1–3km', s: 390885.4, dist: 6400, yaw: -108, pitch: 66 },
      { id: 'ov_vahub', name: 'Nút giao liên hợp Vũng Áng',tag: 'Km390 – Km393',       s: 391400, dist: 2100, yaw: 128, pitch: 33 },
    ],
  },
  {
    title: 'Nhà ga Quốc tế & Sân ga',
    items: [
      { id: 'st_ht',    name: 'Ga Hà Tĩnh (PA2 – Trang sách mở)',tag: 'Km332+232 · +11,5m',  s: 332231.7, dist: 430, yaw: -128, pitch: 24 },
      { id: 'st_htdep', name: 'Bãi đỗ tàu / Depot Hà Tĩnh',tag: 'Nhà xưởng & Bãi tàu SKP', wx: pHT.x - 1228, wy: pHT.y + 1476, wz: 8, dist: 560, yaw: -125, pitch: 29 },
      { id: 'st_htplat',name: 'Sân ke PSD & Khách đón tàu',tag: 'Cận cảnh ke ga 410m', wx: pHT.x - pHT.nx * 14.5 - pHT.tx * 35, wy: pHT.y - pHT.ny * 14.5 - pHT.ty * 35, wz: 14.5, dist: 34, yaw: (-pHT.dir * 180) / Math.PI + 162, pitch: 12 },
      { id: 'st_htplz', name: 'Quảng trường bán nguyệt PA2',tag: 'Mặt đứng & Trục chính', wx: pHT.x - pHT.nx * 105, wy: pHT.y - pHT.ny * 105, wz: 6.5, dist: 210, yaw: (-pHT.dir * 180) / Math.PI - 90, pitch: 21 },
      { id: 'st_va',    name: 'Ga Vũng Áng & Skybridge',  tag: 'Km390+885 · +36,3m',  s: 390885.4, dist: 460, yaw: 132, pitch: 22 },
      { id: 'st_vanat', name: 'Ga ĐS Quốc gia Vũng Áng',  tag: 'Hành khách chuyển tàu', wx: NR_STATE?.hubPt?.x || 46340, wy: NR_STATE?.hubPt?.y || -30620, wz: 28, dist: 290, yaw: 125, pitch: 21 },
      { id: 'st_vafgt', name: 'Tháp kính TOD & Ga Hàng',  tag: 'Bãi Container & Cẩu', wx: 49751, wy: -28470, wz: 18, dist: 480, yaw: -125, pitch: 27 },
    ],
  },
  {
    title: 'Cầu cạn & Nút giao kỹ thuật',
    items: [
      { id: 'br_plain', name: 'Cầu cạn vượt đồng lúa',    tag: 'Km336+200 · Tàu 2 chiều', s: 336200, dist: 300, yaw: -52, pitch: 20 },
      { id: 'br_cant',  name: 'Cầu Đúc hẫng 54+96+54m',   tag: 'Km392+821 vượt ĐSQG', s: pCant.s, dist: 260, yaw: -54, pitch: 21 },
      { id: 'br_branch',name: 'Cầu tách nhánh Ga Hàng',   tag: 'Km392+430 hạ cao độ', s: 392430, dist: 360, yaw: 48, pitch: 24 },
      { id: 'br_camx',  name: 'Cầu cạn dài 16,8 km',      tag: 'Km362+000 Cẩm Xuyên', s: 362000, dist: 500, yaw: -65, pitch: 24 },
      { id: 'br_app',   name: 'Cầu dẫn chân núi Hoành Sơn',tag: 'Km397+800',          s: 397800, dist: 440, yaw: -45, pitch: 22 },
      { id: 'br_500kv', name: 'Giao cắt lưới điện 500kV', tag: 'Tĩnh không an toàn',  s: 389600, dist: 420, yaw: -75, pitch: 23 },
    ],
  },
  {
    title: 'Hầm xuyên núi Hoành Sơn',
    items: [
      { id: 'tn_h3n',   name: 'Cửa Bắc Hầm Đèo Ngang 3',  tag: 'Km398+900 · Cửa hầm xuyên núi', s: 398892, dist: 72, yaw: yawInH3 + 5, pitch: 12 },
      { id: 'tn_inside',name: 'Tàu chạy trong lòng Hầm 3',tag: 'Km400+500 · Mở rãnh nhìn hầm', s: 400500, dist: 240, yaw: yawInH3 + 28, pitch: 38, cutaway: true },
      { id: 'tn_val',   name: 'Khe núi giữa Hầm 3 & Hầm 4',tag: 'Km403+180 · Hoành Sơn',  s: pValley.s, dist: 340, yaw: -45, pitch: 26 },
      { id: 'tn_h4s',   name: 'Cửa Nam Hầm Đèo Ngang 4',  tag: 'Km408+300 · Ra Quảng Bình', s: 408306, dist: 76, yaw: yawOutH4 - 5, pitch: 12 },
      { id: 'tn_kyanh', name: 'Cụm hầm Kỳ Anh 1 & 2',     tag: 'Km375+600 · Mở rãnh nhìn hầm', s: 375600, dist: 320, yaw: -55, pitch: 36, cutaway: true },
      { id: 'tn_xray',  name: 'Toàn cảnh 8,8 km hầm Hoành Sơn',tag: 'Xuyên thấu dãy núi 722m', s: 403200, dist: 3400, yaw: -135, pitch: 32, xray: true },
    ],
  },
  {
    title: 'Chạng vạng & Đêm trăng',
    items: [
      { id: 'at_gold',  name: 'Hoàng hôn Ga Vũng Áng',    tag: 'Nắng chiều trên cầu', s: 390885.4, dist: 490, yaw: 132, pitch: 21, time: 'golden', weather: 'clear' },
      { id: 'at_night', name: 'Ga Hà Tĩnh rực sáng đêm',  tag: 'Sảnh kính & TOD lên đèn', s: 332231.7, dist: 380, yaw: -126, pitch: 21, time: 'night', weather: 'clear' },
      { id: 'at_mist',  name: 'Sương sớm cửa hầm Đèo Ngang',tag: 'Bình minh mờ sương', s: 398870, dist: 140, yaw: yawInH3 + 12, pitch: 16, time: 'dawn', weather: 'mist' },
      { id: 'at_rain',  name: 'Tàu vượt mưa rào miền Trung',tag: 'Cầu đúc hẫng Km392', s: pCant.s, dist: 250, yaw: -52, pitch: 19, time: 'dusk', weather: 'rain' },
    ],
  },
];

// ============================================================================
// 7. CAMERA NAVIGATION, SMART TUNNEL FLY-THROUGH, CAB-RIDE & WALK MODE
// ============================================================================
function toast(msg) {
  const el = $('#toast'); if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

function updateStaUI(sta) {
  STATE.curSta = sta;
  const lbl = $('#lblSta'); if (lbl) lbl.textContent = fmtSta(sta);
  const sl = $('#sSta'); if (sl && document.activeElement !== sl) sl.value = Math.round(sta);
  if (document.body.classList.contains('pf-open')) {
    drawProfile();
    drawCrossSection();
  }
}

const playerAvatar = livelyWorld.createPlayerAvatar();
playerAvatar.visible = false;
scene.add(playerAvatar);

function exitSpecialModes() {
  if (STATE.fly) {
    STATE.fly = null;
    $('#btnFly').textContent = '▶ Hành trình dọc tuyến';
    $('#featCab')?.classList.remove('active');
  }
  if (STATE.walk) {
    STATE.walk = null;
    playerAvatar.visible = false;
    controls.enabled = true;
    document.body.classList.remove('walk-mode');
    $('#btnWalk').classList.remove('active');
    $('#featWalk')?.classList.remove('active');
  }
  $('#modeHud').classList.remove('show');
}

function flyToTarget(wx, wy, wz, dist = 420, yawDeg = -120, pitchDeg = 23, instant = false) {
  exitSpecialModes();
  const yaw = (yawDeg * Math.PI) / 180, pitch = (pitchDeg * Math.PI) / 180;
  const tgt = V(wx, wy, wz);
  const eye = tgt.clone().add(new THREE.Vector3(
    Math.cos(pitch) * Math.cos(yaw) * dist,
    Math.sin(pitch) * dist,
    Math.cos(pitch) * Math.sin(yaw) * dist
  ));
  if (instant) {
    controls.target.copy(tgt);
    camera.position.copy(eye);
    controls.update();
    return;
  }
  STATE.tween = {
    p0: camera.position.clone(),
    p1: eye,
    t0: controls.target.clone(),
    t1: tgt,
    start: performance.now(),
    dur: 1000,
  };
}

function activateViewpoint(vp) {
  document.querySelectorAll('.vp-card').forEach((b) => b.classList.toggle('active', b.dataset.id === vp.id));
  if (vp.time) setTimePreset(vp.time);
  if (vp.weather) setWeatherPreset(vp.weather);

  const wantCut = !!vp.cutaway;
  const wantXray = !!vp.xray;
  if (STATE.layers.tunnelCutaway !== wantCut || STATE.layers.xray !== wantXray) {
    STATE.layers.tunnelCutaway = wantCut;
    STATE.layers.xray = wantXray;
    const cbCut = document.querySelector('#layerList input[data-k="tunnelCutaway"]');
    if (cbCut) cbCut.checked = wantCut;
    const cbXray = document.querySelector('#layerList input[data-k="xray"]');
    if (cbXray) cbXray.checked = wantXray;
    XRAY_TUNNEL_MESHES.forEach((m) => (m.visible = wantXray));
    applyTerrainLayerState();
  }

  if (vp.s != null) {
    const p = masterAt(vp.s);
    updateStaUI(p.s);
    const yawDeg = vp.yaw != null ? vp.yaw : ((-p.dir * 180) / Math.PI - 120);
    flyToTarget(p.x, p.y, p.z, vp.dist || 400, yawDeg, vp.pitch || 23);
  } else {
    flyToTarget(vp.wx, vp.wy, vp.wz || 20, vp.dist || 1200, vp.yaw || -120, vp.pitch || 28);
  }
}

function startJourney(cabMode = false) {
  if (STATE.walk) exitSpecialModes();
  STATE.tween = null;
  if (STATE.compareMode === 'before') setCompareMode('hsr');
  let sta = STATE.curSta;
  if (sta >= MASTER_LINE.s[MASTER_LINE.s.length - 1] - 300) sta = MASTER_LINE.s[0] + 200;
  STATE.fly = { sta, cab: cabMode, tunnelBlend: isInsideAnyTunnel(sta, -40) ? 1 : 0 };
  $('#btnFly').textContent = '⏸ Tạm dừng';
  $('#featCab')?.classList.toggle('active', cabMode);
  if (cabMode) {
    $('#modeHudText').textContent = '🚄 Buồng lái Tàu cao tốc 350 km/h · Đang chạy xuyên tuyến & hầm LED';
    $('#modeHud').classList.add('show');
    toast('🚄 Đang ngồi buồng lái đoàn tàu 350 km/h!');
  } else {
    $('#modeHud').classList.remove('show');
    toast('▶ Đang bay dọc tuyến (tự động hạ camera xuyên vào lòng hầm LED khi qua núi!)');
  }
}

function toggleWalkMode() {
  if (STATE.walk) { exitSpecialModes(); return; }
  exitSpecialModes();
  STATE.tween = null;
  const dHT = Math.abs(STATE.curSta - 332231.7), dVA = Math.abs(STATE.curSta - 390885.4);
  let wx, wy, wz, yaw, onSt = null;
  if (Math.min(dHT, dVA) < 12000) {
    const st = dHT <= dVA ? CFG.stations[0] : CFG.stations[1];
    onSt = st;
    const p = masterAt(st.s - 45);
    const sideOff = (st.phia === -1 ? -1 : 1) * 14.5;
    wx = p.x - p.nx * sideOff;
    wy = p.y - p.ny * sideOff;
    wz = st.fg + 1.30;
    yaw = -p.dir;
    updateStaUI(st.s);
    toast(`🚶 Đang đi bộ cùng hành khách trên sân ke ${st.ten} · Phím W A S D để đi, kéo chuột để xoay`);
  } else {
    const tw = W(controls.target);
    wx = tw[0]; wy = tw[1]; wz = Math.max(1.5, getTerrainZ(wx, wy));
    yaw = 0;
    toast('🚶 Đã xuống mặt đất · Dùng W A S D di chuyển, kéo chuột xoay góc nhìn');
  }
  controls.enabled = false;
  document.body.classList.add('walk-mode');
  $('#btnWalk').classList.add('active');
  $('#featWalk')?.classList.add('active');
  $('#modeHudText').textContent = '🚶 Chế độ Đi bộ góc nhìn thứ 3 (W A S D di chuyển · Shift chạy · Kéo chuột xoay)';
  $('#modeHud').classList.add('show');
  playerAvatar.position.copy(V(wx, wy, wz));
  playerAvatar.rotation.y = yaw;
  playerAvatar.visible = true;
  STATE.walk = { yaw, pitch: 0.16, onStationPlatform: onSt, pos: playerAvatar.position.clone() };
}

let walkDrag = false, lastMX = 0, lastMY = 0;
cv.addEventListener('pointerdown', (e) => {
  if (STATE.walk) { walkDrag = true; lastMX = e.clientX; lastMY = e.clientY; }
});
window.addEventListener('pointermove', (e) => {
  if (STATE.walk && walkDrag) {
    STATE.walk.yaw -= (e.clientX - lastMX) * 0.0032;
    STATE.walk.pitch = Math.max(-1.1, Math.min(1.1, STATE.walk.pitch - (e.clientY - lastMY) * 0.0028));
    lastMX = e.clientX; lastMY = e.clientY;
  }
});
window.addEventListener('pointerup', () => { walkDrag = false; });

const KEYS = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  KEYS.add(e.code);
  if (e.code === 'Escape') { exitSpecialModes(); STATE.meas = null; closeAllPopovers(); }
  if (e.code === 'Space' && !STATE.walk) {
    e.preventDefault();
    if (STATE.fly) exitSpecialModes(); else startJourney(false);
  }
});
window.addEventListener('keyup', (e) => KEYS.delete(e.code));

function stepCameraModes(dt) {
  if (STATE.tween) {
    const u = Math.min(1, (performance.now() - STATE.tween.start) / STATE.tween.dur);
    const e = 1 - (1 - u) ** 3;
    camera.position.lerpVectors(STATE.tween.p0, STATE.tween.p1, e);
    controls.target.lerpVectors(STATE.tween.t0, STATE.tween.t1, e);
    controls.update();
    if (u >= 1) {
      STATE.tween = null;
      satStreamer?.pump(controls.target);
    }
    return;
  }

  if (STATE.fly) {
    const spd = Number($('#selSpd').value) || 220;
    STATE.fly.sta += spd * dt;
    const sEnd = MASTER_LINE.s[MASTER_LINE.s.length - 1] - 100;
    if (STATE.fly.sta >= sEnd) {
      STATE.fly.sta = sEnd;
      exitSpecialModes();
      toast('🏁 Đã tới điểm cuối đoạn nghiên cứu Km410+000 (Nam Đèo Ngang)');
      return;
    }
    updateStaUI(STATE.fly.sta);
    if (STATE.fly.cab) {
      // First-person cockpit windshield view at +3.42m above rail (flies straight through lit LED tunnels!)
      const a = masterAt(STATE.fly.sta + 13.5);
      const b = masterAt(STATE.fly.sta + 160);
      camera.position.copy(V(a.x + a.nx * 2.5, a.y + a.ny * 2.5, a.z + 3.42));
      camera.lookAt(V(b.x + b.nx * 2.5, b.y + b.ny * 2.5, b.z + 3.12));
    } else {
      // Smart Fly-Along: smoothly ducks inside the 10.2m-high LED-illuminated tunnel vault when approaching/inside a tunnel so the mountain NEVER blocks the camera!
      const nearTun = isInsideAnyTunnel(STATE.fly.sta + 45, -75);
      const targetBlend = nearTun ? 1.0 : 0.0;
      STATE.fly.tunnelBlend += (targetBlend - STATE.fly.tunnelBlend) * Math.min(1, dt * 3.8);
      const tb = STATE.fly.tunnelBlend;

      const backDist = 78 * (1 - tb) + 28 * tb;
      const latOff   = 34 * (1 - tb) + 0.0 * tb;
      const camH     = 30 * (1 - tb) + 5.4 * tb;
      const lookH    =  4 * (1 - tb) + 3.6 * tb;

      const a = masterAt(STATE.fly.sta);
      const b = masterAt(STATE.fly.sta + (165 * (1 - tb) + 110 * tb));
      camera.position.copy(V(a.x - a.tx * backDist + a.nx * latOff, a.y - a.ty * backDist + a.ny * latOff, a.z + camH));
      controls.target.copy(V(b.x, b.y, b.z + lookH));
      controls.update();
    }
    return;
  }

  if (STATE.walk) {
    const baseSp = KEYS.has('ShiftLeft') || KEYS.has('ShiftRight') ? 9.5 : 3.2;
    const fwd = new THREE.Vector3(Math.cos(STATE.walk.yaw), 0, Math.sin(STATE.walk.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const move = new THREE.Vector3();
    if (KEYS.has('KeyW') || KEYS.has('ArrowUp')) move.add(fwd);
    if (KEYS.has('KeyS') || KEYS.has('ArrowDown')) move.sub(fwd);
    if (KEYS.has('KeyD') || KEYS.has('ArrowRight')) move.add(right);
    if (KEYS.has('KeyA') || KEYS.has('ArrowLeft')) move.sub(right);

    let movingSpd = 0;
    if (move.lengthSq() > 0.001) {
      move.normalize();
      movingSpd = baseSp;
      STATE.walk.pos.addScaledVector(move, baseSp * dt);
      const targetRot = Math.atan2(-move.z, move.x);
      let diff = targetRot - playerAvatar.rotation.y;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      playerAvatar.rotation.y += diff * Math.min(1, dt * 12);
    }

    const [wx, wy] = W(STATE.walk.pos);
    let floorZ = getTerrainZ(wx, wy);
    if (STATE.walk.onStationPlatform) {
      const st = STATE.walk.onStationPlatform;
      const pSt = masterAt(st.s);
      if (Math.hypot(wx - pSt.x, wy - pSt.y) < 250) floorZ = Math.max(floorZ, st.fg + 1.30);
    }
    STATE.walk.pos.y += (floorZ - STATE.walk.pos.y) * Math.min(1, dt * 14);
    playerAvatar.position.copy(STATE.walk.pos);
    playerAvatar.updatePose(dt, movingSpd);

    // Smooth 3rd-person follow camera behind traveler's shoulder (giống duancuulong.com!)
    const camDist = 5.4;
    const pPitch = Math.max(-0.25, Math.min(0.85, STATE.walk.pitch));
    const camEye = new THREE.Vector3(
      STATE.walk.pos.x - Math.cos(pPitch) * Math.cos(STATE.walk.yaw) * camDist,
      STATE.walk.pos.y + 1.65 + Math.sin(pPitch) * camDist,
      STATE.walk.pos.z - Math.cos(pPitch) * Math.sin(STATE.walk.yaw) * camDist
    );
    camera.position.lerp(camEye, Math.min(1, dt * 12));
    const lookTgt = new THREE.Vector3(STATE.walk.pos.x, STATE.walk.pos.y + 1.45, STATE.walk.pos.z);
    camera.lookAt(lookTgt);
    controls.target.copy(lookTgt);
    return;
  }

  if (KEYS.size > 0) {
    const d = Math.max(20, camera.position.distanceTo(controls.target));
    const step = d * 0.55 * dt;
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    if (KEYS.has('KeyW')) move.addScaledVector(fwd, step);
    if (KEYS.has('KeyS')) move.addScaledVector(fwd, -step);
    if (KEYS.has('KeyD')) move.addScaledVector(right, step);
    if (KEYS.has('KeyA')) move.addScaledVector(right, -step);
    if (KEYS.has('KeyE')) move.y += step * 0.65;
    if (KEYS.has('KeyQ')) move.y -= step * 0.65;
    if (move.lengthSq() > 0) { camera.position.add(move); controls.target.add(move); }
  }
  controls.update();
}

// ============================================================================
// 8. OVERLAY LABELS (#ov)
// ============================================================================
const PINS = [];
function buildPins() {
  for (const st of CFG.stations) {
    const p = masterAt(st.s);
    PINS.push({ kind: 'station', s: st.s, pos: V(p.x, p.y, p.fg + 21), title: st.ten, sub: `${fmtSta(st.s)} · Chuẩn Quốc tế +${st.fg}m` });
  }
  if (NR_STATE && NR_STATE.hubPt) {
    PINS.push({ kind: 'struct', s: NR_STATE.stVA.s, pos: V(NR_STATE.hubPt.x, NR_STATE.hubPt.y, NR_STATE.hubPt.z + 15), title: 'Ga ĐS Quốc gia Vũng Áng', sub: 'Kết nối cầu bộ hành Skybridge' });
    const cp = masterAt(NR_STATE.sCross);
    PINS.push({ kind: 'struct', s: NR_STATE.sCross, pos: V(cp.x, cp.y, cp.fg + 14), title: 'Cầu Đúc hẫng 54+96+54m', sub: `${fmtSta(NR_STATE.sCross)} · Vượt ĐSQG` });
  }
  for (const tn of DATA.allTunnels) {
    const pm = masterAt((tn.s0 + tn.s1) * 0.5);
    PINS.push({ kind: 'tunnel', s: pm.s, pos: V(pm.x, pm.y, pm.fg + 16), title: tn.ten, sub: `${fmtSta(tn.s0)} – ${fmtSta(tn.s1)}` });
  }
  for (let sk = 330000; sk <= 410000; sk += 2000) {
    const p = masterAt(sk);
    PINS.push({ kind: 'km', s: sk, pos: V(p.x, p.y, p.fg + 3.0), title: `Km${sk / 1000}` });
  }
  for (const lm of LANDMARKS) {
    PINS.push({ kind: lm.kind, pos: V(lm.wx, lm.wy, Math.max(2, lm.wz) + (lm.kind === 'peak' ? 28 : 16)), title: lm.name });
  }
}
buildPins();

function proj2D(v3, w, h) {
  const p = v3.clone().project(camera);
  if (p.z < -1 || p.z > 1) return null;
  return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h, camera.position.distanceTo(v3)];
}

function drawOverlay() {
  const w = innerWidth, h = innerHeight;
  if (ov.width !== Math.round(w * DPR) || ov.height !== Math.round(h * DPR)) {
    ov.width = Math.round(w * DPR); ov.height = Math.round(h * DPR);
  }
  og.setTransform(DPR, 0, 0, DPR, 0, 0);
  og.clearRect(0, 0, w, h);

  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const headingRad = Math.atan2(dir.x, -dir.z);
  const cSvg = $('#compassSvg');
  if (cSvg) cSvg.style.transform = `rotate(${(-headingRad * 180) / Math.PI}deg)`;

  if (STATE.layers.labels && !(STATE.fly && STATE.fly.cab)) {
    const sbOpen = !document.body.classList.contains('sidebar-closed');
    const pfOpen = document.body.classList.contains('pf-open');
    const minX = sbOpen ? 330 : 40;
    const maxY = pfOpen ? h - 235 : h - 68;
    const vis = [];
    for (const lb of PINS) {
      if (STATE.compareMode === 'before' && (lb.kind === 'station' || lb.kind === 'struct' || lb.kind === 'tunnel' || lb.kind === 'km')) continue;
      const s = proj2D(lb.pos, w, h);
      if (!s || s[0] < minX || s[0] > w - 45 || s[1] < 86 || s[1] > maxY) continue;
      const maxD = lb.kind === 'station' || lb.kind === 'city' || lb.kind === 'sea' || lb.kind === 'peak' || lb.kind === 'heritage' ? 52000
        : (lb.kind === 'km' ? 4800 : 18000);
      if (s[2] > maxD) continue;
      vis.push({ x: s[0], y: s[1], d: s[2], lb });
    }
    const prio = (k) => (k === 'station' ? 0 : k === 'heritage' || k === 'city' ? 1 : k === 'struct' || k === 'tunnel' ? 2 : k === 'peak' || k === 'sea' || k === 'port' ? 3 : 4);
    vis.sort((a, b) => prio(a.lb.kind) - prio(b.lb.kind) || a.d - b.d);

    const boxes = [];
    for (const item of vis) {
      const { x, y, lb } = item;
      const isMajor = lb.kind === 'station' || lb.kind === 'heritage';
      const isGeo = lb.kind === 'city' || lb.kind === 'town' || lb.kind === 'village' || lb.kind === 'water' || lb.kind === 'sea' || lb.kind === 'peak' || lb.kind === 'port';
      const bw = isMajor ? 165 : (lb.kind === 'km' ? 54 : 125), bh = lb.sub ? 36 : 22;
      if (boxes.some((b) => Math.abs(b.x - x) < (b.w + bw) * 0.5 && Math.abs(b.y - y) < (b.h + bh) * 0.5)) continue;
      boxes.push({ x, y, w: bw, h: bh });

      if (isMajor || lb.kind === 'struct' || lb.kind === 'tunnel') {
        const stem = isMajor ? 34 : 24;
        og.strokeStyle = 'rgba(43,36,29,0.75)'; og.lineWidth = 1.6;
        og.beginPath(); og.moveTo(x, y); og.lineTo(x, y - stem); og.stroke();
        og.fillStyle = isMajor ? '#8f2d22' : '#b88328';
        og.beginPath(); og.arc(x, y, 3.5, 0, Math.PI * 2); og.fill();

        og.font = isMajor ? '600 13px "Palatino Linotype", "Times New Roman", serif' : '600 11.5px "Segoe UI", sans-serif';
        const tw = Math.max(og.measureText(lb.title).width, lb.sub ? og.measureText(lb.sub).width * 0.94 : 0) + 18;
        const th = lb.sub ? 34 : 22;
        const bx = x - tw / 2, by = y - stem - th;
        og.fillStyle = 'rgba(248, 242, 230, 0.94)';
        og.strokeStyle = isMajor ? '#8f2d22' : '#4a3f33';
        og.lineWidth = isMajor ? 1.5 : 1.1;
        og.beginPath(); og.roundRect(bx, by, tw, th, 4); og.fill(); og.stroke();

        og.fillStyle = '#2b241d'; og.textAlign = 'center'; og.textBaseline = 'top';
        og.fillText(lb.title, x, by + 3.5);
        if (lb.sub) {
          og.font = 'italic 10.5px "Palatino Linotype", "Times New Roman", serif';
          og.fillStyle = '#8f2d22';
          og.fillText(lb.sub, x, by + 18.5);
        }
      } else if (isGeo) {
        og.font = (lb.kind === 'sea' || lb.kind === 'water' ? 'italic 600 12.5px' : '600 12px') + ' "Palatino Linotype", "Times New Roman", serif';
        og.textAlign = 'center'; og.textBaseline = 'middle';
        og.lineWidth = 3.2; og.strokeStyle = 'rgba(250, 245, 235, 0.86)';
        og.fillStyle = (lb.kind === 'sea' || lb.kind === 'water') ? '#125664' : (lb.kind === 'peak' ? '#3a4f26' : '#2b241d');
        og.strokeText(lb.title, x, y);
        og.fillText(lb.title, x, y);
      } else {
        og.font = '600 10.5px "Segoe UI", sans-serif';
        og.textAlign = 'center'; og.textBaseline = 'bottom';
        og.lineWidth = 2.8; og.strokeStyle = 'rgba(30,24,18,0.8)';
        og.fillStyle = '#fde68a';
        og.strokeText(lb.title, x, y - 4);
        og.fillText(lb.title, x, y - 4);
      }
    }
  }

  if (STATE.meas && STATE.meas.pts.length) {
    const S = STATE.meas.pts.map((p) => proj2D(V(p[0], p[1], p[2]), w, h));
    og.strokeStyle = '#8f2d22'; og.fillStyle = '#ffd24c'; og.lineWidth = 2.5;
    og.beginPath();
    S.forEach((s, i) => { if (s) (i ? og.lineTo(s[0], s[1]) : og.moveTo(s[0], s[1])); });
    og.stroke();
    S.forEach((s) => { if (s) { og.beginPath(); og.arc(s[0], s[1], 4.5, 0, Math.PI * 2); og.fill(); og.stroke(); } });
  }
}

// ============================================================================
// 9. TEDI LONGITUDINAL PROFILE (#pfc) & LIVE CROSS-SECTION (#xsc)
// ============================================================================
const PFS = { v0: 328500, v1: 410590, sync: true };
const PROF_CACHE = (() => {
  const s0 = MASTER_LINE.s[0], s1 = MASTER_LINE.s[MASTER_LINE.s.length - 1], ds = 100;
  const N = Math.floor((s1 - s0) / ds) + 1;
  const zD = [], zN = [];
  for (let i = 0; i < N; i++) {
    const p = masterAt(Math.min(s1, s0 + i * ds));
    zD.push(p.fg); zN.push(p.eg);
  }
  return { s0, s1, ds, zD, zN };
})();

function drawProfile() {
  const c = $('#pfc'); if (!c || !document.body.classList.contains('pf-open')) return;
  const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  if (c.width !== Math.round(w * DPR) || c.height !== Math.round(h * DPR)) { c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); }
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, w, h);

  if (PFS.sync) {
    const span = 18000;
    let a = STATE.curSta - span * 0.5, b = STATE.curSta + span * 0.5;
    if (a < PROF_CACHE.s0) { b += PROF_CACHE.s0 - a; a = PROF_CACHE.s0; }
    if (b > PROF_CACHE.s1) { a -= b - PROF_CACHE.s1; b = PROF_CACHE.s1; }
    PFS.v0 = Math.max(PROF_CACHE.s0, a); PFS.v1 = Math.min(PROF_CACHE.s1, b);
  }

  const L = 52, R = 14, T = 36, B = 36, gw = w - L - R, gh = h - T - B;
  const i0 = Math.max(0, Math.floor((PFS.v0 - PROF_CACHE.s0) / PROF_CACHE.ds));
  const i1 = Math.min(PROF_CACHE.zD.length - 1, Math.ceil((PFS.v1 - PROF_CACHE.s0) / PROF_CACHE.ds));
  let zMin = 0, zMax = 60;
  for (let i = i0; i <= i1; i++) {
    zMax = Math.max(zMax, PROF_CACHE.zD[i], PROF_CACHE.zN[i]);
    zMin = Math.min(zMin, PROF_CACHE.zD[i], PROF_CACHE.zN[i]);
  }
  zMax += 18; zMin = Math.min(0, zMin - 6);
  const X = (s) => L + ((s - PFS.v0) / Math.max(1, PFS.v1 - PFS.v0)) * gw;
  const Y = (z) => T + ((zMax - z) / Math.max(1, zMax - zMin)) * gh;
  c._mapS = (px) => PFS.v0 + ((px - L) / Math.max(1, gw)) * (PFS.v1 - PFS.v0);

  g.strokeStyle = 'rgba(74,63,51,0.14)'; g.fillStyle = '#635749'; g.font = '10.5px "Segoe UI", sans-serif'; g.textAlign = 'right';
  const zStep = zMax > 250 ? 100 : (zMax > 90 ? 25 : 10);
  for (let zz = 0; zz <= zMax; zz += zStep) {
    const yy = Y(zz);
    g.beginPath(); g.moveTo(L, yy); g.lineTo(w - R, yy); g.stroke();
    g.fillText(`${zz}m`, L - 6, yy + 3);
  }

  DATA.allBridges.forEach((b) => {
    if (b.s1 < PFS.v0 || b.s0 > PFS.v1) return;
    const x0 = X(Math.max(PFS.v0, b.s0)), x1 = X(Math.min(PFS.v1, b.s1));
    g.fillStyle = 'rgba(27, 105, 98, 0.14)'; g.fillRect(x0, T, x1 - x0, gh);
  });
  DATA.allTunnels.forEach((t) => {
    if (t.s1 < PFS.v0 || t.s0 > PFS.v1) return;
    const x0 = X(Math.max(PFS.v0, t.s0)), x1 = X(Math.min(PFS.v1, t.s1));
    g.fillStyle = 'rgba(152, 71, 38, 0.20)'; g.fillRect(x0, T, x1 - x0, gh);
    if (x1 - x0 > 68) { g.fillStyle = '#8f2d22'; g.textAlign = 'left'; g.fillText(t.ten.replace(/\s*\(.*?\)/, ''), x0 + 4, T + 12); }
  });

  g.save(); g.beginPath(); g.rect(L, T, gw, gh); g.clip();
  g.beginPath();
  for (let i = i0; i <= i1; i++) {
    const xx = X(PROF_CACHE.s0 + i * PROF_CACHE.ds), yy = Y(PROF_CACHE.zN[i]);
    if (i === i0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
  }
  g.strokeStyle = '#4e7329'; g.lineWidth = 1.6; g.stroke();
  g.lineTo(X(PROF_CACHE.s0 + i1 * PROF_CACHE.ds), T + gh);
  g.lineTo(X(PROF_CACHE.s0 + i0 * PROF_CACHE.ds), T + gh);
  g.closePath(); g.fillStyle = 'rgba(92, 122, 36, 0.15)'; g.fill();

  g.beginPath();
  for (let i = i0; i <= i1; i++) {
    const xx = X(PROF_CACHE.s0 + i * PROF_CACHE.ds), yy = Y(PROF_CACHE.zD[i]);
    if (i === i0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
  }
  g.strokeStyle = '#8f2d22'; g.lineWidth = 2.2; g.stroke();
  g.restore();

  CFG.stations.forEach((st) => {
    if (st.s < PFS.v0 || st.s > PFS.v1) return;
    const xs = X(st.s), ys = Y(st.fg);
    g.fillStyle = '#8f2d22'; g.beginPath(); g.arc(xs, ys, 4, 0, Math.PI * 2); g.fill();
    g.font = '600 11px "Palatino Linotype", "Times New Roman", serif'; g.textAlign = 'center'; g.fillText(st.ten, xs, T - 4);
  });

  const kmStep = PFS.v1 - PFS.v0 > 40000 ? 5000 : 2000;
  g.fillStyle = '#4a3f33'; g.font = '10.5px "Segoe UI", sans-serif'; g.textAlign = 'center';
  for (let sk = Math.ceil(PFS.v0 / kmStep) * kmStep; sk <= PFS.v1; sk += kmStep) {
    const xk = X(sk);
    g.fillText(`Km${sk / 1000}`, xk, h - 18);
    const pt = masterAt(sk);
    g.fillStyle = '#8f2d22'; g.fillText(`TK ${pt.fg.toFixed(1)}`, xk, h - 5);
    g.fillStyle = '#4a3f33';
  }

  if (STATE.curSta >= PFS.v0 && STATE.curSta <= PFS.v1) {
    const xc = X(STATE.curSta), pt = masterAt(STATE.curSta);
    g.strokeStyle = '#b88328'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(xc, T); g.lineTo(xc, h - B); g.stroke();
    g.fillStyle = '#2b241d'; g.font = '600 11.5px "Palatino Linotype", "Times New Roman", serif'; g.textAlign = 'left';
    g.fillText(`${fmtSta(STATE.curSta)} · CĐTK ${pt.fg.toFixed(1)}m · CĐTN ${pt.eg.toFixed(1)}m`, L + 4, 15);
  }
}

function drawCrossSection() {
  const c = $('#xsc'); if (!c || !document.body.classList.contains('pf-open')) return;
  const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  if (c.width !== Math.round(w * DPR) || c.height !== Math.round(h * DPR)) { c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); }
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, w, h);

  const a = masterAt(STATE.curSta);
  const isBr = DATA.allBridges.some((b) => a.s >= b.s0 && a.s <= b.s1);
  const isTn = DATA.allTunnels.some((t) => a.s >= t.s0 && a.s <= t.s1);
  const onSt = CFG.stations.find((st) => Math.abs(a.s - st.s) <= 250);

  g.fillStyle = '#2b241d'; g.font = '600 12px "Palatino Linotype", "Times New Roman", serif'; g.fillText(`Mặt cắt ${fmtSta(a.s)}`, 10, 18);
  g.fillStyle = '#8f2d22'; g.font = '11px "Segoe UI", sans-serif';
  const kindTxt = onSt ? `${onSt.ten} (4 ray · PSD)` : (isTn ? 'Hầm vòm bê tông LED (R=6,9m)' : (isBr ? `Cầu cạn dầm hộp (+${(a.fg - a.eg).toFixed(1)}m)` : 'Nền đường sắt'));
  g.fillText(kindTxt, 10, 34);

  const cx = w * 0.5, cy = h * 0.62, sc = 4.2;
  const X = (o) => cx + o * sc, Y = (dz) => cy - dz * sc;
  const dzGround = Math.max(-16, Math.min(16, a.eg - a.fg));
  g.strokeStyle = '#4e7329'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(12, Y(dzGround)); g.lineTo(w - 12, Y(dzGround)); g.stroke();

  if (isTn) {
    g.strokeStyle = '#8f2d22'; g.fillStyle = 'rgba(143,45,34,0.14)'; g.lineWidth = 2.2;
    g.beginPath(); g.arc(X(0), Y(0), 10 * sc, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
  } else if (isBr || onSt) {
    const hw = onSt ? 18 : 6.8;
    g.fillStyle = '#cfc7b8'; g.strokeStyle = '#4a3f33'; g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(X(-hw), Y(0)); g.lineTo(X(hw), Y(0));
    g.lineTo(X(hw * 0.65), Y(-2.6)); g.lineTo(X(-hw * 0.65), Y(-2.6)); g.closePath();
    g.fill(); g.stroke();
    if (dzGround < -3) {
      g.fillRect(X(-1.6), Y(-2.6), 3.2 * sc, (-2.6 - dzGround) * sc);
      g.strokeRect(X(-1.6), Y(-2.6), 3.2 * sc, (-2.6 - dzGround) * sc);
    }
  } else {
    g.fillStyle = 'rgba(143,45,34,0.18)'; g.strokeStyle = '#8f2d22'; g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(X(-14), Y(dzGround)); g.lineTo(X(-6.8), Y(0)); g.lineTo(X(6.8), Y(0)); g.lineTo(X(14), Y(dzGround));
    g.fill(); g.stroke();
  }
  g.fillStyle = '#8f2d22';
  g.fillRect(X(-3.6), Y(0.5), 2.2 * sc, 2.5);
  g.fillRect(X(1.4), Y(0.5), 2.2 * sc, 2.5);
}

// ============================================================================
// 10. UI WIRING
// ============================================================================
function setTimePreset(k) {
  envSys.setTime(k);
  const nightAmt = TIME_PRESETS[k]?.night || 0;
  for (const it of NIGHT_GLOW_MATS) it.mat.emissiveIntensity = it.base + (it.night - it.base) * nightAmt;
  livelyWorld.setNight(nightAmt > 0.4);
  livelyWorld.setEnv(scene.environment, scene.environmentIntensity || 0.72);
  document.querySelectorAll('#timeChips .chip').forEach((b) => b.classList.toggle('active', b.dataset.t === k));
}

function setWeatherPreset(k) {
  envSys.setWeather(k);
  livelyWorld.setEnv(scene.environment, scene.environmentIntensity || 0.72);
  document.querySelectorAll('#weatherChips .chip').forEach((b) => b.classList.toggle('active', b.dataset.w === k));
}

function setCompareMode(mode) {
  STATE.compareMode = mode;
  const showHsr = mode === 'hsr';
  railG.visible = showHsr && STATE.layers.rail;
  stnTodG.visible = showHsr && STATE.layers.stnTod;
  trainG.visible = showHsr && STATE.layers.train;
  lifeG.visible = showHsr && STATE.layers.life;
  roadG.visible = showHsr && STATE.layers.roads;
  applyTerrainLayerState();
  document.querySelectorAll('#compareChips .chip').forEach((b) => b.classList.toggle('active', b.dataset.cmp === mode));
  $('#featCompare')?.classList.toggle('active', mode === 'before');
  toast(showHsr ? '🚄 Đang hiển thị: Tuyến ĐSTĐC 350 km/h, Nhà ga Quốc tế & Hoạt cảnh đô thị' : '🌿 Đang hiển thị: Cảnh quan Hiện trạng tự nhiên trước dự án');
}

function buildSidebarUI() {
  const host = $('#vpCatalog');
  host.innerHTML = '';
  for (const cat of VIEWPOINT_CATEGORIES) {
    const grp = document.createElement('div');
    grp.className = 'cat-group';
    const head = document.createElement('div');
    head.className = 'cat-head';
    head.innerHTML = `<span><i class="caret">▾</i>${cat.title}</span><span class="cnt">${cat.items.length}</span>`;
    head.onclick = () => grp.classList.toggle('collapsed');
    const grid = document.createElement('div');
    grid.className = 'cat-grid';
    for (const vp of cat.items) {
      const btn = document.createElement('button');
      btn.className = 'vp-card';
      btn.dataset.id = vp.id;
      btn.innerHTML = `<span>${vp.name}</span><span class="km-tag">${vp.tag}</span>`;
      btn.onclick = () => activateViewpoint(vp);
      grid.appendChild(btn);
    }
    grp.append(head, grid);
    host.appendChild(grp);
  }

  const feat = document.createElement('div');
  feat.className = 'feature-cards';
  feat.innerHTML = `
    <button class="feat-card teal" id="featCab">
      <div>
        <div class="ft-title">Ngồi buồng lái Tàu 350 km/h</div>
        <div class="ft-sub">Trải nghiệm lái tàu xuyên cầu cạn & lòng hầm Đèo Ngang sáng đèn</div>
      </div>
      <svg class="ft-ico" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="5" width="22" height="22" rx="5"/><path d="M7 16h22M12 27l-3 5M24 27l3 5"/><circle cx="13" cy="21.5" r="1.6" fill="currentColor"/><circle cx="23" cy="21.5" r="1.6" fill="currentColor"/></svg>
    </button>
    <button class="feat-card olive" id="featWalk">
      <div>
        <div class="ft-title">Đi bộ cùng hành khách trên Ga</div>
        <div class="ft-sub">Dạo bước bên cửa kính PSD, bảng LED & sảnh nhà ga quốc tế</div>
      </div>
      <svg class="ft-ico" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="18" cy="8" r="3"/><path d="M15 31l2-9.5-3.5-2.5v-5.5l4.5-1.5 5 3.5 3 1.5M20 21.5L23.5 31"/></svg>
    </button>
    <button class="feat-card terra" id="featCompare">
      <div>
        <div class="ft-title">Hiện trạng ↔ Khi có ĐSTĐC</div>
        <div class="ft-sub">So sánh cảnh quan Hà Tĩnh – Hoành Sơn trước & sau dự án</div>
      </div>
      <svg class="ft-ico" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 5v26M6 13l6-5 6 5M30 23l-6 5-6-5"/></svg>
    </button>
  `;
  host.appendChild(feat);

  $('#featCab').onclick = () => (STATE.fly && STATE.fly.cab ? exitSpecialModes() : startJourney(true));
  $('#featWalk').onclick = () => toggleWalkMode();
  $('#featCompare').onclick = () => setCompareMode(STATE.compareMode === 'hsr' ? 'before' : 'hsr');
}

const LAYER_DEFS = [
  ['rail',          'Tuyến, Cầu cạn & Lòng hầm LED',     () => (railG.visible = STATE.layers.rail && STATE.compareMode === 'hsr')],
  ['tunnelCutaway', 'Mở rãnh nhìn xuyên hầm (Không che)', () => applyTerrainLayerState()],
  ['sat',           'Ảnh vệ tinh thực tế (ArcGIS)',      () => applyTerrainLayerState()],
  ['stnTod',        'Nhà ga Quốc tế, PSD & Tháp kính TOD',() => (stnTodG.visible = STATE.layers.stnTod && STATE.compareMode === 'hsr')],
  ['train',         '6 Đoàn tàu cao tốc 350 km/h (2 chiều)',() => (trainG.visible = STATE.layers.train && STATE.compareMode === 'hsr')],
  ['life',          'Người đi bộ, Ô tô, Tàu biển & Chim', () => (lifeG.visible = STATE.layers.life && STATE.compareMode === 'hsr')],
  ['natRail',       'ĐS Quốc gia & Nhánh Ga hàng',        () => (natRailG.visible = STATE.layers.natRail)],
  ['roads',         'Đường bộ kết nối Ga',                () => (roadG.visible = STATE.layers.roads && STATE.compareMode === 'hsr')],
  ['power',         'Lưới điện cao thế 110–500kV',        () => (powerG.visible = STATE.layers.power)],
  ['trees',         'Rừng Hoành Sơn & Cây xanh',          () => (treeG.visible = STATE.layers.trees)],
  ['villages',      'Làng mạc & Nhà dân 3D',              () => (villageG.visible = STATE.layers.villages)],
  ['water',         'Mặt biển Vũng Áng & Sông hồ',        () => (seaG.visible = STATE.layers.water)],
  ['labels',        'Nhãn địa danh & Cọc Lý trình',       () => {}],
  ['todZones',      'Vòng tròn & Ranh giới TOD (R=1–3km)',() => (todZonesG.visible = STATE.layers.todZones)],
  ['xray',          'Xuyên thấu toàn bộ địa hình (X-Ray)',() => { XRAY_TUNNEL_MESHES.forEach((m) => (m.visible = STATE.layers.xray)); applyTerrainLayerState(); }],
];

function closeAllPopovers(exceptId = null) {
  ['popSearch', 'popLayers', 'popEnv', 'popHelp'].forEach((id) => {
    if (id !== exceptId) $('#' + id)?.classList.remove('open');
  });
  ['btnSearch', 'btnLayers', 'btnEnv', 'btnHelp'].forEach((id) => $('#' + id)?.classList.remove('active'));
}

function togglePopover(popId, btnId) {
  const pop = $('#' + popId);
  const willOpen = !pop.classList.contains('open');
  closeAllPopovers();
  if (willOpen) {
    pop.classList.add('open');
    $('#' + btnId)?.classList.add('active');
    if (popId === 'popSearch') setTimeout(() => $('#inpSearch').focus(), 40);
  }
}

function initUI() {
  buildSidebarUI();

  $('#btnSidebar').onclick = () => document.body.classList.toggle('sidebar-closed');
  $('#btnExitMode').onclick = () => exitSpecialModes();
  $('#btnSearch').onclick = () => togglePopover('popSearch', 'btnSearch');
  $('#btnLayers').onclick = () => togglePopover('popLayers', 'btnLayers');
  $('#btnEnv').onclick = () => togglePopover('popEnv', 'btnEnv');
  $('#btnHelp').onclick = () => togglePopover('popHelp', 'btnHelp');
  $('#attrPill').onclick = () => togglePopover('popHelp', 'btnHelp');
  $('#btnWalk').onclick = () => toggleWalkMode();

  // PA2 Architectural Storytelling Modal (20261412-GA HA TINH Hoàng.pdf)
  const PA2_SLIDES = [
    ['page_01.webp', 'Trang 01 · Bìa phương án – Ga Hà Tĩnh (Phần nhà ga hành khách)'],
    ['page_02.webp', 'Trang 02 · Mặt bằng tổng thể Tầng 1 (Sảnh đón, bán vé, VIP, dịch vụ, kỹ thuật)'],
    ['page_03.webp', 'Trang 03 · Mặt bằng Tầng 2 (Khối văn phòng, hành chính, quản lý điều hành)'],
    ['page_04.webp', 'Trang 04 · Mặt bằng tổng thể & Quảng trường bán nguyệt'],
    ['page_05.webp', 'Trang 05 · Mặt đứng hướng tiếp cận chính, phụ và hai mặt bên'],
    ['page_06.webp', 'Trang 06 · Mặt cắt kỹ thuật A-A & B-B'],
    ['page_07.webp', 'Trang 07 · Phối cảnh tổng thể – Ý tưởng Những trang sách đang mở'],
    ['page_08.webp', 'Trang 08 · Phối cảnh góc chim bay – Giao điểm hành trình & Mái ngòi bút'],
    ['page_09.webp', 'Trang 09 · Mặt đứng chính từ quảng trường bán nguyệt'],
    ['page_10.webp', 'Trang 10 · Phối cảnh không gian tiếp cận & mảng phù điêu thư pháp'],
    ['page_11.webp', 'Trang 11 · Mặt đứng hướng tiếp cận phụ & mái cầu vượt đường sắt'],
  ];
  const storyModal = $('#storyModal');
  const storyImg = $('#storyImg');
  const storyCounter = $('#storyCounter');
  const storyCaption = $('#storyCaption');
  const storyThumbs = $('#storyThumbs');
  let storyIdx = 6; // Default right on hero concept render (Trang 07)!
  let thumbsBuilt = false;
  function renderStorySlide(idx) {
    storyIdx = (idx + PA2_SLIDES.length) % PA2_SLIDES.length;
    const [fn, cap] = PA2_SLIDES[storyIdx];
    storyImg.src = `./assets/pa2_story/${fn}`;
    storyCounter.textContent = `${String(storyIdx + 1).padStart(2, '0')} / ${PA2_SLIDES.length}`;
    storyCaption.textContent = cap;
    storyThumbs?.querySelectorAll('.story-thumb').forEach((el, i) => el.classList.toggle('active', i === storyIdx));
  }
  function openStory(idx) {
    closeAllPopovers();
    if (!thumbsBuilt && storyThumbs) {
      PA2_SLIDES.forEach(([fn, cap], i) => {
        const b = document.createElement('button');
        b.className = 'story-thumb';
        b.title = cap;
        b.innerHTML = `<img src="./assets/pa2_story/${fn}" alt="${cap}" loading="lazy">`;
        b.onclick = () => renderStorySlide(i);
        storyThumbs.appendChild(b);
      });
      thumbsBuilt = true;
    }
    renderStorySlide(typeof idx === 'number' ? idx : storyIdx);
    storyModal?.classList.add('open');
    storyModal?.setAttribute('aria-hidden', 'false');
    $('#btnStory')?.classList.add('active');
  }
  function closeStory() {
    storyModal?.classList.remove('open');
    storyModal?.setAttribute('aria-hidden', 'true');
    $('#btnStory')?.classList.remove('active');
  }
  $('#btnStory')?.addEventListener('click', () => (storyModal?.classList.contains('open') ? closeStory() : openStory()));
  $('#btnStoryClose')?.addEventListener('click', closeStory);
  $('#btnStoryPrev')?.addEventListener('click', () => renderStorySlide(storyIdx - 1));
  $('#btnStoryNext')?.addEventListener('click', () => renderStorySlide(storyIdx + 1));
  $('#btnStoryFly')?.addEventListener('click', () => {
    closeStory();
    flyToTarget(pHT.x, pHT.y, pHT.z, 430, -128, 24);
  });
  storyModal?.addEventListener('click', (e) => { if (e.target === storyModal) closeStory(); });
  window.addEventListener('keydown', (e) => {
    if (!storyModal?.classList.contains('open')) return;
    if (e.key === 'Escape') { closeStory(); e.stopPropagation(); }
    else if (e.key === 'ArrowLeft') renderStorySlide(storyIdx - 1);
    else if (e.key === 'ArrowRight') renderStorySlide(storyIdx + 1);
  });

  const lHost = $('#layerList');
  lHost.innerHTML = '';
  for (const [k, label, fn] of LAYER_DEFS) {
    const lbl = document.createElement('label');
    lbl.innerHTML = `<input type="checkbox" data-k="${k}" ${STATE.layers[k] ? 'checked' : ''}><span>${label}</span>`;
    lbl.querySelector('input').onchange = (e) => { STATE.layers[k] = e.target.checked; fn(); };
    lHost.appendChild(lbl);
  }

  const tHost = $('#timeChips');
  tHost.innerHTML = '';
  for (const [k, v] of Object.entries(TIME_PRESETS)) {
    const b = document.createElement('button');
    b.className = 'chip' + (k === 'morning' ? ' active' : '');
    b.dataset.t = k; b.textContent = v.label;
    b.onclick = () => setTimePreset(k);
    tHost.appendChild(b);
  }
  const wHost = $('#weatherChips');
  wHost.innerHTML = '';
  for (const [k, v] of Object.entries(WEATHER_PRESETS)) {
    const b = document.createElement('button');
    b.className = 'chip' + (k === 'clear' ? ' active' : '');
    b.dataset.w = k; b.textContent = v.label;
    b.onclick = () => setWeatherPreset(k);
    wHost.appendChild(b);
  }
  document.querySelectorAll('#compareChips .chip').forEach((b) => (b.onclick = () => setCompareMode(b.dataset.cmp)));
  document.querySelectorAll('#qualChips .chip').forEach((b) => {
    b.onclick = () => applyQualityPreset(b.dataset.q, true);
  });
  document.querySelectorAll('#ldQualGrid .ld-qcard').forEach((c) => {
    c.onclick = () => applyQualityPreset(c.dataset.q, false);
  });

  const searchEntries = [
    ...CFG.stations.map((st) => ({ name: st.ten, tag: fmtSta(st.s), s: st.s, dist: 380 })),
    ...DATA.allTunnels.map((t) => ({ name: t.ten, tag: fmtSta(t.s0), s: (t.s0 + t.s1) * 0.5, dist: 320 })),
    ...DATA.allBridges.map((b) => ({ name: b.ten, tag: fmtSta(b.s0), s: Math.max(329000, (b.s0 + b.s1) * 0.5), dist: 580 })),
    ...LANDMARKS.map((lm) => ({ name: lm.name, tag: 'Địa danh', wx: lm.wx, wy: lm.wy, wz: lm.wz, dist: 1600 })),
  ];
  function renderSearch(q) {
    const host = $('#searchList'); host.innerHTML = '';
    const ql = (q || '').trim().toLowerCase();
    const staParsed = parseSta(ql);
    if (isFinite(staParsed) && staParsed >= 328000 && staParsed <= 411000) {
      const div = document.createElement('div');
      div.className = 'search-item';
      div.innerHTML = `<span>Tới Lý trình <b>${fmtSta(staParsed)}</b></span><small>Bay tới</small>`;
      div.onclick = () => {
        const p = masterAt(staParsed); updateStaUI(p.s);
        flyToTarget(p.x, p.y, p.z, 360, (-p.dir * 180) / Math.PI - 120, 24);
        closeAllPopovers();
      };
      host.appendChild(div);
    }
    const matches = searchEntries.filter((e) => !ql || e.name.toLowerCase().includes(ql) || e.tag.toLowerCase().includes(ql)).slice(0, 14);
    for (const m of matches) {
      const div = document.createElement('div');
      div.className = 'search-item';
      div.innerHTML = `<span>${m.name}</span><small>${m.tag}</small>`;
      div.onclick = () => {
        if (m.s != null) {
          const p = masterAt(m.s); updateStaUI(p.s);
          flyToTarget(p.x, p.y, p.z, m.dist, (-p.dir * 180) / Math.PI - 120, 25);
        } else {
          flyToTarget(m.wx, m.wy, m.wz || 15, m.dist, -120, 28);
        }
        closeAllPopovers();
      };
      host.appendChild(div);
    }
  }
  $('#inpSearch').oninput = (e) => renderSearch(e.target.value);
  renderSearch('');

  $('#btnFly').onclick = () => (STATE.fly ? exitSpecialModes() : startJourney(false));
  $('#btnCab').onclick = () => (STATE.fly && STATE.fly.cab ? exitSpecialModes() : startJourney(true));
  $('#sSta').oninput = (e) => {
    const sv = Number(e.target.value);
    const p = masterAt(sv);
    updateStaUI(p.s);
    flyToTarget(p.x, p.y, p.z, 360, (-p.dir * 180) / Math.PI - 120, 24, true);
  };

  $('#btnPf').onclick = () => {
    const open = document.body.classList.toggle('pf-open');
    $('#btnPf').classList.toggle('active', open);
    if (open) { drawProfile(); drawCrossSection(); }
  };
  $('#btnPfClose').onclick = () => { document.body.classList.remove('pf-open'); $('#btnPf').classList.remove('active'); };
  $('#btnPfSync').onclick = () => { PFS.sync = !PFS.sync; $('#btnPfSync').classList.toggle('active', PFS.sync); drawProfile(); };
  $('#btnPfAll').onclick = () => { PFS.sync = false; $('#btnPfSync').classList.remove('active'); PFS.v0 = PROF_CACHE.s0; PFS.v1 = PROF_CACHE.s1; drawProfile(); };
  $('#pfc').onclick = (e) => {
    const c = $('#pfc'); if (!c._mapS) return;
    const r = c.getBoundingClientRect();
    const sv = c._mapS(e.clientX - r.left);
    if (isFinite(sv)) {
      const p = masterAt(sv); updateStaUI(p.s);
      flyToTarget(p.x, p.y, p.z, 360, (-p.dir * 180) / Math.PI - 120, 24);
    }
  };

  $('#btnMeas').onclick = () => {
    if (STATE.meas) {
      STATE.meas = null; $('#btnMeas').classList.remove('active'); toast('Đã tắt thước đo 3D');
    } else {
      STATE.meas = { pts: [] }; $('#btnMeas').classList.add('active'); toast('📏 Bấm lên mô hình 3D để đo khoảng cách & chênh cao (Esc để thoát)');
    }
  };

  $('#btnCompass').onclick = () => {
    const d = camera.position.distanceTo(controls.target);
    const [tx, ty, tz] = W(controls.target);
    flyToTarget(tx, ty, tz, d, -90, 32);
  };

  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const pickAtEvent = (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / innerHeight) * 2 + 1;
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(pickMeshes, false);
    return hits.length ? hits[0].point : null;
  };
  cv.addEventListener('click', (e) => {
    if (!STATE.meas) return;
    const pt = pickAtEvent(e); if (!pt) return;
    const wpt = W(pt);
    STATE.meas.pts.push(wpt);
    if (STATE.meas.pts.length >= 2) {
      let tot = 0;
      for (let i = 1; i < STATE.meas.pts.length; i++) {
        const a = STATE.meas.pts[i - 1], b = STATE.meas.pts[i];
        tot += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      }
      const dz = wpt[2] - STATE.meas.pts[0][2];
      toast(`📏 Tổng dài: ${tot >= 1000 ? (tot / 1000).toFixed(2) + ' km' : tot.toFixed(1) + ' m'} · Chênh cao ΔH: ${dz >= 0 ? '+' : ''}${dz.toFixed(1)} m`);
    }
  });
  cv.addEventListener('dblclick', (e) => {
    if (STATE.walk || STATE.meas) return;
    const pt = pickAtEvent(e); if (!pt) return;
    const [wx, wy, wz] = W(pt);
    const d = Math.max(100, camera.position.distanceTo(pt) * 0.45);
    flyToTarget(wx, wy, wz, d, -115, 24);
  });
}

initUI();

// Auto-detect recommended machine configuration like duancuulong.com
{
  const { rec, hint } = detectRecommendedQuality();
  const hintEl = $('#ldGpuHint');
  if (hintEl) hintEl.textContent = hint;
  document.querySelectorAll('#ldQualGrid .ld-qcard').forEach((c) => {
    c.classList.toggle('rec', c.dataset.q === rec);
  });
  applyQualityPreset(rec, false);
}

// Open right on Ga Hà Tĩnh PA2 ("Những trang sách đang mở") & semicircular plaza!
flyToTarget(pHT.x, pHT.y, pHT.z, 430, -128, 24, true);
updateStaUI(332231.7);
document.querySelector('.vp-card[data-id="st_ht"]')?.classList.add('active');

let _entered3D = false;
const enter3D = () => {
  if (_entered3D) return;
  _entered3D = true;
  applyQualityPreset(STATE.quality, false);
  $('#loading')?.classList.add('done');
  satStreamer?.pump(controls.target);
};
$('#btnEnter3D')?.addEventListener('click', enter3D);
window.addEventListener('keydown', (e) => {
  if (!_entered3D && e.key === 'Enter' && !$('#btnEnter3D')?.disabled) enter3D();
});

_loadReadyPromise.finally(() => {
  setLoadProgress(100, 'Sẵn sàng! Chọn cấu hình máy bên trên rồi bấm vào xem.');
  const btn = $('#btnEnter3D');
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Vào mô hình 3D →';
  }
  satStreamer?.pump(controls.target);
  window.__APP_READY = true;
});

let lastSatPump = 0;
controls.addEventListener('change', () => {
  const now = performance.now();
  if (now - lastSatPump > 360) {
    lastSatPump = now;
    satStreamer?.pump(controls.target);
  }
});

window.addEventListener('resize', () => {
  const preset = QUALITY_PRESETS[STATE.quality] || QUALITY_PRESETS.high;
  DPR = Math.min(window.devicePixelRatio || 1, preset.dprCap);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  if (composer) {
    composer.setPixelRatio(DPR);
    composer.setSize(innerWidth, innerHeight);
    if (sharpenPass) sharpenPass.uniforms.uTexel.value.set(1 / Math.max(1, innerWidth * DPR), 1 / Math.max(1, innerHeight * DPR));
    if (n8aoPass) n8aoPass.setSize(innerWidth, innerHeight);
  }
  drawProfile();
  drawCrossSection();
});

let lastNow = performance.now();
let lastDynShR = shR;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;

  stepCameraModes(dt);
  if (STATE.fly || STATE.walk) {
    if (now - lastSatPump > 900) {
      lastSatPump = now;
      satStreamer?.pump(controls.target);
    }
  }
  nearGrass.update(camera.position, controls.target, STATE.layers.trees && STATE.compareMode === 'hsr');
  if (STATE.compareMode === 'hsr') {
    livelyWorld.update(dt, STATE.fly && STATE.fly.cab ? STATE.fly : null, camera, innerHeight);
  }
  envSys.update(dt, camera.position);

  // Dynamic Shadow Frustum (modeled on URD.Map R = clamp(dist*1.15, 55, 900) on 4096x4096!)
  const camDist = camera.position.distanceTo(controls.target);
  hdTileSys?.update(dt, camera.position, controls.target);
  if (STATE.layers.trees) updateForestLod(camera.position, controls.target);
  if (STATE.layers.villages) existingOsmApi?.update(camera.position, controls.target, camDist);
  if (STATE.layers.todZones) todZonesApi?.update(camDist);
  cinematicFx.fxGroup.visible = STATE.compareMode === 'hsr' && STATE.layers.rail;
  if (cinematicFx.fxGroup.visible) {
    const sunElev = Math.max(0, envSys.getSunDir().y);
    cinematicFx.update(dt, camDist, livelyWorld.trains, sunElev * 1.45);
  }
  const dynR = Math.max(55, Math.min(900, camDist * 1.15));
  if (Math.abs(dynR - lastDynShR) > lastDynShR * 0.12) {
    lastDynShR = dynR;
    sunLight.shadow.camera.left = -dynR;
    sunLight.shadow.camera.right = dynR;
    sunLight.shadow.camera.top = dynR;
    sunLight.shadow.camera.bottom = -dynR;
    sunLight.shadow.camera.updateProjectionMatrix();
  }
  const shSnap = Math.max(0.5, (lastDynShR * 2.0) / MAX_SH_SIZE * 2.0);
  const stx = Math.round(controls.target.x / shSnap) * shSnap;
  const sty = Math.round(controls.target.y / shSnap) * shSnap;
  const stz = Math.round(controls.target.z / shSnap) * shSnap;
  sunLight.target.position.set(stx, sty, stz);
  sunLight.target.updateMatrixWorld();
  sunLight.position.set(stx, sty, stz).addScaledVector(envSys.getSunDir(), 1100);

  if (composer && _entered3D && (QUALITY_PRESETS[STATE.quality]?.composer)) {
    composer.render(dt);
  } else {
    renderer.render(scene, camera);
  }
  drawOverlay();
});

window.__HSR_APP = {
  STATE, CFG, MASTER_LINE, VIEWPOINT_CATEGORIES, livelyWorld, applyQualityPreset, enter3D,
  activateViewpoint, startJourney, toggleWalkMode, setTimePreset, setWeatherPreset, setCompareMode,
};
