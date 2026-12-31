import * as THREE from 'three';
import { Sky } from '../vendor/Sky.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { makeProjector, makeInverseProjector } from './proj.js';

// ============================================================================
// 1. MULTI-BIOME + SATELLITE HYBRID PBR TERRAIN SHADER (Cửu Long Quality)
// ============================================================================
const BIOME_PARS_VERT = `
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
`;

const BIOME_MAIN_VERT = `
#include <project_vertex>
vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
vWorldPos = wp4.xyz;
vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
`;

const BIOME_PARS_FRAG = `
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
uniform float uUseSat;
uniform float uWetness;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03;
    a *= 0.5;
  }
  return v;
}

float terrainMicroHeight(vec2 xz, float elev, float upN) {
  float nM = fbm(xz * 0.011);
  float nF = vnoise(xz * 0.095);
  float nMicro = vnoise(xz * 0.42);
  float nGrass = vnoise(xz * 2.35);
  float cliffMask = 1.0 - smoothstep(0.68, 0.90, upN);
  float strata = sin(elev * 1.25 + nM * 6.5) * 0.5 + 0.5;
  float rockRelief = (strata * 0.52 + nF * 0.30 + nMicro * 0.18) * 2.15;
  float soilRelief = (nF * 0.48 + nMicro * 0.36 + nGrass * 0.16) * 0.34;
  return mix(soilRelief, rockRelief, cliffMask);
}
`;

const BIOME_MAP_FRAG = `
#include <map_fragment>
float b_paddyWetMask = 0.0;
float b_cliffMask = 0.0;
{
  vec2 xz = vWorldPos.xz;
  float elev = vWorldPos.y;
  float upN = clamp(vWorldNorm.y, 0.0, 1.0);

  float nMacro = fbm(xz * 0.0005);
  float nMid   = fbm(xz * 0.0040);
  float nDetail= vnoise(xz * 0.022);
  float nFine  = vnoise(xz * 0.095);
  float nMicro = vnoise(xz * 0.42);

  // Steep stratified rocky cliffs (vách đá Hoành Sơn / Đèo Ngang & ta-luy đào cửa hầm)
  float strata = 0.5 + 0.5 * sin(elev * 0.95 + nMid * 7.2);
  float crack = smoothstep(0.32, 0.68, nFine) * 0.25;
  vec3 rockWarm = vec3(0.67, 0.54, 0.39);
  vec3 rockGrey = vec3(0.42, 0.38, 0.34);
  vec3 rockDark = vec3(0.24, 0.21, 0.18);
  vec3 rockCol = mix(rockGrey, rockWarm, strata) * (0.80 + 0.32 * nMicro) - vec3(crack * 0.22);
  rockCol = mix(rockCol, rockDark, smoothstep(0.72, 0.92, nFine) * 0.38);

  float cliffMask = 1.0 - smoothstep(0.66, 0.88, upN);
  b_cliffMask = cliffMask;

  if (uUseSat > 0.5) {
    // Real ArcGIS Aerial Satellite photo + Cửu Long Close-Up Multi-Octave Grass / Paddy-Row / Soil Micro-Detail Overlay!
    vec3 satCol = diffuseColor.rgb;
    float vegMask = clamp((satCol.g - max(satCol.r, satCol.b) * 0.92) * 8.5, 0.0, 1.0);
    satCol *= mix(1.0, 0.84 + 0.32 * nDetail, vegMask);
    satCol *= mix(1.0, 0.90 + 0.20 * nMid, 0.48);
    float grain = 0.88 + 0.24 * (nFine * 0.55 + nMicro * 0.45);
    satCol *= grain;

    // Close-up progressive procedural micro-detail (< 520m): eliminates any aerial pixelation down to street level!
    float camFragDist = length(cameraPosition - vWorldPos);
    float closeMix = 1.0 - smoothstep(110.0, 520.0, camFragDist);
    if (closeMix > 0.001) {
      float nTuft  = vnoise(xz * 1.65);
      float nBlade = vnoise(xz * 4.80);
      float furrow = 0.5 + 0.5 * sin(dot(xz, vec2(0.84, 0.54)) * 3.8 + nDetail * 2.4);
      float paddyFlat = smoothstep(0.92, 0.98, upN) * (1.0 - smoothstep(16.0, 30.0, elev));
      // Living grass & rice-stalk blade variation on green/agricultural areas
      vec3 grassTint = mix(vec3(0.84, 0.90, 0.78), vec3(1.14, 1.16, 0.98), nTuft * 0.55 + nBlade * 0.45);
      grassTint *= mix(1.0, 0.93 + 0.14 * furrow, paddyFlat * 0.65);
      // Fine sandy-loam courtyard & field dike earth texture on bare/soil pixels
      vec3 soilTint = vec3(0.88 + 0.24 * (nTuft * 0.5 + nBlade * 0.5));
      vec3 microMul = mix(soilTint, grassTint, clamp(vegMask * 1.35 + paddyFlat * 0.35, 0.0, 1.0));
      satCol *= mix(vec3(1.0), microMul, closeMix * 0.78);
    }

    // Crisp contrast/clarity micro-lift & exposed granite cliffs on steep slopes
    satCol = clamp((satCol - 0.5) * 1.07 + 0.5, 0.0, 1.0);
    satCol = mix(satCol, rockCol, cliffMask * 0.74);
    if (elev < 0.35) {
      vec3 colShallow = vec3(0.08, 0.39, 0.43);
      satCol = mix(colShallow, satCol, smoothstep(-0.3, 0.35, elev));
    }
    diffuseColor.rgb = satCol * (1.0 - uWetness * 0.20);
  } else {
    // High-detail fallback multi-biome shader before satellite tiles arrive
    vec3 colShallow = mix(vec3(0.08, 0.38, 0.42), vec3(0.76, 0.70, 0.54), clamp((elev + 1.8) / 2.1, 0.0, 1.0));
    vec3 colSand = mix(vec3(0.74, 0.67, 0.50), vec3(0.84, 0.78, 0.62), nFine * 0.6 + nMicro * 0.4);

    vec2 warpXZ = xz + vec2(nMacro * 52.0, (nMid - 0.5) * 32.0);
    mat2 pRot = mat2(0.92, -0.39, 0.39, 0.92);
    vec2 pGrid = (pRot * warpXZ) / vec2(66.0, 42.0);
    vec2 pId = floor(pGrid);
    vec2 pUv = fract(pGrid);
    float ph = h21(pId);
    float edgeDist = min(min(pUv.x, 1.0 - pUv.x) * 66.0, min(pUv.y, 1.0 - pUv.y) * 42.0);
    float isBund = 1.0 - smoothstep(0.55, 1.55, edgeDist);

    vec3 paddyEmerald = vec3(0.24, 0.46, 0.16);
    vec3 paddyRipen   = vec3(0.45, 0.54, 0.19);
    vec3 paddyStraw   = vec3(0.54, 0.47, 0.28);
    vec3 paddyWet     = vec3(0.19, 0.37, 0.28);
    vec3 plotCol = ph < 0.34 ? mix(paddyEmerald, paddyRipen, ph * 2.5)
                 : (ph < 0.68 ? mix(paddyRipen, paddyStraw, (ph - 0.34) * 2.2)
                 : mix(paddyEmerald, paddyWet, (ph - 0.68) * 2.8));
    plotCol *= (0.85 + 0.18 * nFine + 0.10 * nMicro);
    vec3 colPaddy = mix(plotCol, vec3(0.32, 0.28, 0.19), isBund * 0.85);

    vec3 colMeadow = mix(vec3(0.28, 0.46, 0.18), vec3(0.47, 0.50, 0.23), nMid * 0.6 + nDetail * 0.4);
    vec3 colForest = mix(vec3(0.14, 0.33, 0.12), vec3(0.27, 0.48, 0.19), nMid * 0.45 + nDetail * 0.35 + nFine * 0.20);
    colForest = mix(colForest, vec3(0.58, 0.40, 0.26), smoothstep(0.64, 0.86, nMacro) * 0.30);

    float wBeach = 1.0 - smoothstep(1.2, 2.8, elev);
    float wPaddy = (1.0 - smoothstep(14.0, 26.0, elev)) * smoothstep(0.89, 0.96, upN);
    b_paddyWetMask = wPaddy * (1.0 - isBund) * smoothstep(0.55, 0.85, ph);

    vec3 landCol = mix(colMeadow, colForest, smoothstep(18.0, 72.0, elev));
    landCol = mix(landCol, colPaddy, wPaddy);
    landCol = mix(landCol, colSand, wBeach * smoothstep(0.05, 0.5, elev));
    if (elev < 0.35) landCol = mix(colShallow, landCol, smoothstep(-0.3, 0.35, elev));

    float cm = max(cliffMask, smoothstep(180.0, 480.0, elev) * smoothstep(0.54, 0.76, nMid) * 0.55);
    b_cliffMask = cm;
    landCol = mix(landCol, rockCol, cm);
    landCol *= (0.88 + 0.18 * nMicro) * (1.0 - uWetness * 0.20);
    diffuseColor.rgb = landCol;
  }
}
`;

const BIOME_ROUGHNESS_FRAG = `
#include <roughnessmap_fragment>
roughnessFactor = mix(0.86, 0.96, b_cliffMask);
roughnessFactor = mix(roughnessFactor, 0.28, b_paddyWetMask);
roughnessFactor *= (1.0 - uWetness * 0.45);
`;

const BIOME_NORMAL_FRAG = `
#include <normal_fragment_maps>
{
  float hB = terrainMicroHeight(vWorldPos.xz, vWorldPos.y, clamp(vWorldNorm.y, 0.0, 1.0));
  vec3 dPosX = dFdx(vViewPosition);
  vec3 dPosY = dFdy(vViewPosition);
  float dHx = dFdx(hB);
  float dHy = dFdy(hB);
  vec3 r1 = cross(dPosY, normal);
  vec3 r2 = cross(normal, dPosX);
  float det = dot(dPosX, r1);
  if (abs(det) > 1e-6) {
    vec3 surfGrad = sign(det) * (dHx * r1 + dHy * r2);
    float distFade = 1.0 / (1.0 + length(vViewPosition) * 0.00018);
    normal = normalize(abs(det) * normal - surfGrad * (1.55 * distFade));
  }
}
`;

export function createBiomeTerrainMaterial(sharedUniforms, useVertexColors = false) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    vertexColors: useVertexColors,
    side: THREE.DoubleSide,
  });
  mat.userData.uUseSat = { value: 0.0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uUseSat = mat.userData.uUseSat;
    shader.uniforms.uWetness = sharedUniforms.uWetness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BIOME_PARS_VERT)
      .replace('#include <project_vertex>', BIOME_MAIN_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + BIOME_PARS_FRAG)
      .replace('#include <map_fragment>', BIOME_MAP_FRAG)
      .replace('#include <roughnessmap_fragment>', BIOME_ROUGHNESS_FRAG)
      .replace('#include <normal_fragment_maps>', BIOME_NORMAL_FRAG);
  };
  mat.customProgramCacheKey = () => 'hsr-biome-v3-satbump-' + (useVertexColors ? 'vc' : 'novc');
  return mat;
}

// ============================================================================
// 2. REGIONAL DEM MESH + BACKGROUND ARCGIS AERIAL SATELLITE STREAMER
// ============================================================================
const mx = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z;
const my = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256 * 2 ** z;
};

export function buildRegionalTerrain(reg, V, sharedUniforms, originUtm) {
  if (!reg) return null;
  const { wx0, wx1, wy0, wy1, nx, ny, z_dm, cor_pct } = reg;
  const pos = new Float32Array(nx * ny * 3);
  const ll = new Float64Array(nx * ny * 2);
  const dx = (wx1 - wx0) / (nx - 1);
  const dy = (wy1 - wy0) / (ny - 1);
  const proj = makeProjector(originUtm);
  let minLon = 1e9, maxLon = -1e9, minLat = 1e9, maxLat = -1e9;

  for (let j = 0; j < ny; j++) {
    const wy = wy0 + j * dy;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const wx = wx0 + i * dx;
      const cp = cor_pct ? cor_pct[k] : 200;
      const extraSink = cp < 92 ? (92 - cp) * 0.65 : 0.0;
      // Render RegionalTerrain 1.8m below z_dm (without altering z_dm used by getTerrainZ!) so HD z15/z17/z18 patches NEVER z-fight
      const wz = z_dm[k] * 0.1 - extraSink - 1.8;
      pos[k * 3] = wx;
      pos[k * 3 + 1] = wz;
      pos[k * 3 + 2] = -wy;

      const [lon, lat] = proj(wx + originUtm.x0, wy + originUtm.y0);
      ll[k * 2] = lon; ll[k * 2 + 1] = lat;
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
  }

  const idxList = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (cor_pct && cor_pct[a] < 76 && cor_pct[b] < 76 && cor_pct[c] < 76 && cor_pct[d] < 76) continue;
      idxList.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nx * ny * 2), 2));
  geo.setIndex(idxList);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = createBiomeTerrainMaterial(sharedUniforms, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = { bbox: [minLon, minLat, maxLon, maxLat], ll, count: nx * ny, center: geo.boundingSphere.center.clone(), satZoom: 11, zDone: 0, busy: false };
  mesh.name = 'RegionalTerrain';
  return mesh;
}

const SAT_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SAT_CACHE = new Map();

function fetchSatTile(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (SAT_CACHE.has(k)) return SAT_CACHE.get(k);
  const p = fetch(SAT_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x))
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b && b.size !== 2521 ? createImageBitmap(b) : null))
    .catch(() => null);
  SAT_CACHE.set(k, p);
  return p;
}

export function createSatelliteStreamer(meshes, getEnabled, onStatus = null) {
  let active = 0;
  let lastTarget = new THREE.Vector3();

  function evictFar(targetVec) {
    const hiRes = meshes.filter((m) => !m.userData.busy && m.userData.zDone >= 15 && !m.userData.satZoom && m.material.map);
    if (hiRes.length <= 24) return;
    hiRes.sort((a, b) => b.userData.center.distanceTo(targetVec) - a.userData.center.distanceTo(targetVec));
    for (let i = 0; i < hiRes.length - 18; i++) {
      const m = hiRes[i];
      if (m.userData.center.distanceTo(targetVec) < 16000) break;
      m.material.map.dispose();
      m.material.map = null;
      m.material.userData.uUseSat.value = 0.0;
      m.material.needsUpdate = true;
      m.userData.zDone = 0;
    }
  }

  async function loadMeshSat(m, z) {
    m.userData.busy = true;
    active++;
    onStatus?.(active, z);
    try {
      const [a, b, c, d] = m.userData.bbox;
      const x0 = Math.floor(mx(a, z) / 256), x1 = Math.floor(mx(c, z) / 256);
      const y0 = Math.floor(my(d, z) / 256), y1 = Math.floor(my(b, z) / 256);
      const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
      if (nx * ny > 120) { m.userData.zDone = z; return; }

      const jobs = [];
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          jobs.push(fetchSatTile(z, tx, ty).then((im) => ({ im, tx, ty })));
        }
      }
      const res = await Promise.all(jobs);
      if (!res.some((r) => r.im)) return;

      const c2 = document.createElement('canvas');
      c2.width = Math.min(2048, nx * 256);
      c2.height = Math.min(2048, ny * 256);
      const sx = c2.width / (nx * 256), sy = c2.height / (ny * 256);
      const g2 = c2.getContext('2d');
      g2.fillStyle = '#364f2c';
      g2.fillRect(0, 0, c2.width, c2.height);
      for (const r of res) {
        if (r.im) g2.drawImage(r.im, (r.tx - x0) * 256 * sx, (r.ty - y0) * 256 * sy, 256 * sx, 256 * sy);
      }

      const { ll, count } = m.userData;
      const uv = m.geometry.attributes.uv;
      const fullW = nx * 256, fullH = ny * 256;
      const px0 = x0 * 256, py0 = y0 * 256;
      for (let v = 0; v < count; v++) {
        uv.setXY(v, (mx(ll[v * 2], z) - px0) / fullW, 1 - (my(ll[v * 2 + 1], z) - py0) / fullH);
      }
      uv.needsUpdate = true;

      const tex = new THREE.CanvasTexture(c2);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      m.material.map?.dispose();
      m.material.map = tex;
      m.material.userData.uUseSat.value = getEnabled() ? 1.0 : 0.0;
      m.material.needsUpdate = true;
      m.userData.zDone = z;
    } finally {
      m.userData.busy = false;
      active--;
      onStatus?.(active, z);
    }
  }

  function pump(targetVec) {
    if (!getEnabled()) return;
    if (targetVec) lastTarget.copy(targetVec);
    evictFar(lastTarget);
    const todo = meshes
      .filter((m) => !m.userData.busy && m.userData.bbox)
      .map((m) => {
        const d = m.userData.center.distanceTo(lastTarget);
        // Base corridor meshes cap at lightweight z16 (z17 & z18 stream dynamically via Progressive HD Sub-Tile Patches!)
        const wantZ = m.userData.satZoom
          ? m.userData.satZoom
          : (d < 2800 ? 16 : d < 7800 ? 15 : d < 18500 ? 14 : 13);
        return { m, d, wantZ };
      })
      .filter((x) => x.wantZ > x.m.userData.zDone && (x.m.userData.zDone === 0 || x.d < 22000))
      .sort((a, b) => (a.m.userData.zDone > 0) - (b.m.userData.zDone > 0) || a.d - b.d);

    for (const item of todo) {
      if (active >= 4) break;
      const zd = item.m.userData.zDone;
      const nextZ = zd === 0 ? Math.min(13, item.wantZ) : (zd < 15 ? Math.min(15, item.wantZ) : item.wantZ);
      loadMeshSat(item.m, nextZ).then(() => pump(lastTarget));
    }
  }

  return { pump };
}

// ============================================================================
// 2B. ZOOM-ON-DEMAND PROGRESSIVE HD SATELLITE SUB-TILE LENS (z17 & z18 — 0.55m/px!)
//     Streams crisp 2x2 WebMercator patches around camera target on ALL terrain
//     (including RegionalTerrain & Vũng Áng outside 1.25km), fades in smoothly,
//     and evicts distant patches automatically via LRU cache (duancuulong.com style).
// ============================================================================
function invMx(px, z) {
  return (px / (256 * 2 ** z)) * 360 - 180;
}
function invMy(py, z) {
  const n = Math.PI * (1 - (2 * py) / (256 * 2 ** z));
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

function createHdPatchMaterial(sharedUniforms, tex, zLevel, uTargetXZ, rInner, rOuter) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: zLevel === 18 ? -3 : (zLevel === 17 ? -2 : -1),
    polygonOffsetUnits: zLevel === 18 ? -6 : (zLevel === 17 ? -4 : -2),
  });
  mat.userData.uUseSat = { value: 1.0 };
  mat.userData.uPatchAlpha = { value: 0.0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uUseSat = mat.userData.uUseSat;
    shader.uniforms.uWetness = sharedUniforms.uWetness;
    shader.uniforms.uPatchAlpha = mat.userData.uPatchAlpha;
    shader.uniforms.uTargetXZ = uTargetXZ;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BIOME_PARS_VERT)
      .replace('#include <project_vertex>', BIOME_MAIN_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uPatchAlpha;
         uniform vec2 uTargetXZ;
         ` + BIOME_PARS_FRAG
      )
      .replace(
        '#include <map_fragment>',
        BIOME_MAP_FRAG + `
        {
          float dT = length(vWorldPos.xz - uTargetXZ);
          float rim = 1.0 - smoothstep(${rInner.toFixed(1)}, ${rOuter.toFixed(1)}, dT);
          diffuseColor.a *= uPatchAlpha * rim;
          if (diffuseColor.a < 0.012) discard;
        }`
      )
      .replace('#include <roughnessmap_fragment>', BIOME_ROUGHNESS_FRAG)
      .replace('#include <normal_fragment_maps>', BIOME_NORMAL_FRAG);
  };
  mat.customProgramCacheKey = () => 'hsr-hd-patch-v1-z' + zLevel;
  return mat;
}

export function createProgressiveHdTileSystem({
  originUtm,
  getTerrainZ,
  V,
  sharedUniforms,
  anisotropy = 8,
  skipPointFn = null,
  getEnabled = () => true,
  onStatus = null,
}) {
  const group = new THREE.Group();
  group.name = 'ProgressiveHdSatellitePatches';
  const projLL = makeProjector(originUtm);
  const invProj = makeInverseProjector(originUtm);
  const uTargetXZ = { value: new THREE.Vector2(0, 0) };

  // Patch cache: key = `${z}/${bx}/${by}` where bx = floor(tx/2)*2, by = floor(ty/2)*2
  const patches = new Map();
  let activeFetches = 0;
  let maxLoadingZ = 17;
  let lastScanAt = 0;
  const lastScanPos = new THREE.Vector3(1e9, 1e9, 1e9);
  let lastScanDist = 1e9;

  async function fetchTileWithFallback(z, tx, ty) {
    const im = await fetchSatTile(z, tx, ty);
    if (im) return { im, sx: 0, sy: 0, sw: im.width, sh: im.height };
    if (z === 18) {
      // Seamless fallback to parent z17 quadrant if ArcGIS lacks z18 at a spot
      const pim = await fetchSatTile(17, tx >> 1, ty >> 1);
      if (pim) {
        const hw = pim.width * 0.5, hh = pim.height * 0.5;
        return { im: pim, sx: (tx & 1) * hw, sy: (ty & 1) * hh, sw: hw, sh: hh };
      }
    }
    return null;
  }

  function buildPatchMesh(z, tx0, ty0, tex) {
    const N = z === 18 ? 22 : (z === 17 ? 24 : 18);
    const vCnt = (N + 1) * (N + 1);
    const pos = new Float32Array(vCnt * 3);
    const uv = new Float32Array(vCnt * 2);
    const skipV = new Uint8Array(vCnt);
    const zLift = z === 18 ? 0.16 : (z === 17 ? 0.10 : 0.05);
    const px0 = tx0 * 256, py0 = ty0 * 256;
    const spanPx = 512;

    for (let iy = 0; iy <= N; iy++) {
      const v = iy / N; // 0 = South (bottom of canvas), 1 = North (top of canvas)
      const py = py0 + (1 - v) * spanPx;
      const lat = invMy(py, z);
      for (let ix = 0; ix <= N; ix++) {
        const u = ix / N;
        const px = px0 + u * spanPx;
        const lon = invMx(px, z);
        const [E, Nn] = invProj(lon, lat);
        const wx = E - originUtm.x0;
        const wy = Nn - originUtm.y0;
        const wz = getTerrainZ(wx, wy) + zLift;
        const k = iy * (N + 1) + ix;
        const p3 = V(wx, wy, wz);
        pos[k * 3] = p3.x;
        pos[k * 3 + 1] = p3.y;
        pos[k * 3 + 2] = p3.z;
        uv[k * 2] = u;
        uv[k * 2 + 1] = v;
        if (skipPointFn && skipPointFn(wx, wy)) skipV[k] = 1;
      }
    }

    const idx = [];
    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iy * (N + 1) + ix;
        const b = a + 1;
        const c = a + (N + 1);
        const d = c + 1;
        if (skipV[a] || skipV[b] || skipV[c] || skipV[d]) continue;
        idx.push(a, b, c, b, d, c);
      }
    }
    if (!idx.length) return null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const rInner = z === 18 ? 720 : (z === 17 ? 2150 : 5400);
    const rOuter = z === 18 ? 1020 : (z === 17 ? 2750 : 7200);
    const mat = createHdPatchMaterial(sharedUniforms, tex, z, uTargetXZ, rInner, rOuter);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = z === 18 ? 3 : (z === 17 ? 2 : 1);
    return mesh;
  }

  const queue = [];

  function pumpQueue() {
    while (activeFetches < 5 && queue.length > 0) {
      const job = queue.shift();
      if (patches.has(job.key)) continue;
      const entry = {
        key: job.key,
        z: job.z,
        tx0: job.tx0,
        ty0: job.ty0,
        cx: job.cx,
        cz: job.cz,
        loading: true,
        alpha: 0,
        mesh: null,
        lastUsed: performance.now(),
      };
      patches.set(job.key, entry);
      activeFetches++;
      maxLoadingZ = Math.max(maxLoadingZ, job.z);
      onStatus?.(activeFetches, maxLoadingZ);

      const subJobs = [];
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          subJobs.push(fetchTileWithFallback(job.z, job.tx0 + dx, job.ty0 + dy).then((r) => ({ r, dx, dy })));
        }
      }
      Promise.all(subJobs)
        .then((res) => {
          if (!patches.has(job.key) || !res.some((x) => x.r)) {
            patches.delete(job.key);
            return;
          }
          const cv = document.createElement('canvas');
          cv.width = 512;
          cv.height = 512;
          const g = cv.getContext('2d');
          g.fillStyle = '#364f2c';
          g.fillRect(0, 0, 512, 512);
          for (const { r, dx, dy } of res) {
            if (r && r.im) {
              g.drawImage(r.im, r.sx, r.sy, r.sw, r.sh, dx * 256, dy * 256, 256, 256);
            }
          }
          const tex = new THREE.CanvasTexture(cv);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(16, anisotropy);
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;

          const mesh = buildPatchMesh(job.z, job.tx0, job.ty0, tex);
          if (!mesh) {
            tex.dispose();
            patches.delete(job.key);
            return;
          }
          entry.mesh = mesh;
          entry.loading = false;
          entry.alpha = 0.02;
          group.add(mesh);
        })
        .catch(() => {
          patches.delete(job.key);
        })
        .finally(() => {
          activeFetches--;
          if (activeFetches <= 0) maxLoadingZ = 17;
          onStatus?.(activeFetches, maxLoadingZ);
          pumpQueue();
        });
    }
  }

  function evictLRU(tx, tz) {
    if (patches.size <= 54) return;
    const removable = [];
    for (const e of patches.values()) {
      if (e.loading) continue;
      const d = Math.hypot(e.cx - tx, e.cz - tz);
      const keepR = e.z === 18 ? 1450 : (e.z === 17 ? 3400 : 8800);
      if (d > keepR) removable.push({ e, d });
    }
    removable.sort((a, b) => b.d - a.d);
    const needDrop = Math.min(removable.length, Math.max(0, patches.size - 44));
    for (let i = 0; i < needDrop; i++) {
      const e = removable[i].e;
      if (e.mesh) {
        group.remove(e.mesh);
        e.mesh.geometry.dispose();
        e.mesh.material.map?.dispose();
        e.mesh.material.dispose();
      }
      patches.delete(e.key);
    }
  }

  function scheduleAround(targetPos, camDist) {
    queue.length = 0;
    if (!getEnabled() || camDist > 12500) return;

    const wx = targetPos.x, wy = -targetPos.z;
    const [lonC, latC] = projLL(wx + originUtm.x0, wy + originUtm.y0);
    const candidates = [];

    const enqueueTier = (z, radiusM) => {
      const cTx = Math.floor(mx(lonC, z) / 256);
      const cTy = Math.floor(my(latC, z) / 256);
      const cBx = cTx & ~1;
      const cBy = cTy & ~1;
      const approxPatchM = z === 18 ? 285 : (z === 17 ? 570 : 2280);
      const ring = Math.min(5, Math.ceil(radiusM / approxPatchM));

      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          const tx0 = cBx + dx * 2;
          const ty0 = cBy + dy * 2;
          const key = `${z}/${tx0}/${ty0}`;
          const midLon = invMx((tx0 + 1) * 256, z);
          const midLat = invMy((ty0 + 1) * 256, z);
          const [Em, Nm] = invProj(midLon, midLat);
          const pWx = Em - originUtm.x0;
          const pCz = -(Nm - originUtm.y0);
          const dist = Math.hypot(pWx - targetPos.x, pCz - targetPos.z);
          if (dist > radiusM) continue;
          const existing = patches.get(key);
          if (existing) {
            existing.lastUsed = performance.now();
            continue;
          }
          // Prioritize z18 dead-center first when zoomed in very close, else closest distance!
          const prio = dist + (z === 18 && camDist < 850 ? -180 : 0);
          candidates.push({ key, z, tx0, ty0, cx: pWx, cz: pCz, prio });
        }
      }
    };

    if (camDist < 12000) enqueueTier(15, Math.min(6800, Math.max(3200, camDist * 0.72)));
    if (camDist < 3450) enqueueTier(17, Math.min(2550, Math.max(1150, camDist * 0.92)));
    if (camDist < 1420) enqueueTier(18, Math.min(920, Math.max(460, camDist * 0.85)));

    candidates.sort((a, b) => a.prio - b.prio);
    for (let i = 0; i < Math.min(24, candidates.length); i++) queue.push(candidates[i]);
    evictLRU(targetPos.x, targetPos.z);
    pumpQueue();
  }

  function rebuildCutawayGeometry() {
    // Called only when user toggles tunnelCutaway so patches over tunnel mouths update cleanly
    for (const e of patches.values()) {
      if (e.mesh) {
        group.remove(e.mesh);
        e.mesh.geometry.dispose();
        e.mesh.material.map?.dispose();
        e.mesh.material.dispose();
      }
    }
    patches.clear();
    lastScanDist = 1e9;
  }

  function update(dt, cameraPos, targetPos) {
    const enabled = getEnabled();
    const camDist = cameraPos.distanceTo(targetPos);
    if (!enabled || camDist > 13000) {
      group.visible = false;
      return;
    }
    group.visible = true;
    uTargetXZ.value.set(targetPos.x, targetPos.z);

    const now = performance.now();
    const moved = targetPos.distanceTo(lastScanPos);
    const zoomChanged = Math.abs(camDist - lastScanDist) > Math.max(45, lastScanDist * 0.16);
    if (now - lastScanAt > 260 && (moved > 55 || zoomChanged)) {
      lastScanAt = now;
      lastScanPos.copy(targetPos);
      lastScanDist = camDist;
      scheduleAround(targetPos, camDist);
    }

    // Smooth progressive sharpening fade-in & tier visibility
    const showZ18 = camDist < 1650;
    const showZ17 = camDist < 3650;
    for (const e of patches.values()) {
      if (!e.mesh) continue;
      const tierVis = e.z === 18 ? showZ18 : (e.z === 17 ? showZ17 : (camDist >= 2200 && camDist < 12800));
      if (!tierVis) {
        e.mesh.visible = false;
        continue;
      }
      const d = Math.hypot(e.cx - targetPos.x, e.cz - targetPos.z);
      const maxR = e.z === 18 ? 1050 : (e.z === 17 ? 2800 : 7500);
      if (d > maxR) {
        e.mesh.visible = false;
        continue;
      }
      e.mesh.visible = true;
      if (e.alpha < 1.0) {
        e.alpha = Math.min(1.0, e.alpha + dt * 2.5);
        e.mesh.material.userData.uPatchAlpha.value = e.alpha;
      }
    }
  }

  return { group, update, rebuildCutawayGeometry };
}

// ============================================================================
// 3. ANIMATED TURQUOISE EAST SEA & ESTUARY WATER SHADER
// ============================================================================
export function buildSeaWater(V, sharedUniforms) {
  const geo = new THREE.PlaneGeometry(115000, 96000, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uSunCol: sharedUniforms.uSunCol,
      uSkyCol: sharedUniforms.uSkyCol,
      uFogCol: sharedUniforms.uFogCol,
      uFogDensity: sharedUniforms.uFogDensity,
      uNight: sharedUniforms.uNight,
    },
    vertexShader: `
      varying vec3 vWPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWPos;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uSkyCol;
      uniform vec3 uFogCol;
      uniform float uFogDensity;
      uniform float uNight;

      float wave(vec2 p, vec2 dir, float freq, float spd) {
        return sin(dot(p, dir) * freq + uTime * spd);
      }

      void main() {
        vec2 p = vWPos.xz;
        float w1 = wave(p, normalize(vec2(0.8, 0.6)), 0.035, 1.15);
        float w2 = wave(p, normalize(vec2(-0.5, 0.86)), 0.072, 1.65);
        float w3 = wave(p, normalize(vec2(0.3, -0.95)), 0.18, 2.3);
        vec3 n = normalize(vec3((w1 * 0.025 + w2 * 0.018 + w3 * 0.012), 1.0, (w1 * 0.020 - w2 * 0.022 + w3 * 0.014)));

        vec3 Vdir = normalize(cameraPosition - vWPos);
        float fresnel = pow(1.0 - max(dot(Vdir, n), 0.0), 4.0);
        fresnel = clamp(0.08 + 0.78 * fresnel, 0.0, 0.92);

        float offshore = clamp((vWPos.x - 42000.0) * 0.00005, 0.0, 1.0);
        vec3 shallowTurq = vec3(0.08, 0.52, 0.51);
        vec3 deepOcean   = vec3(0.04, 0.24, 0.36);
        vec3 baseWater = mix(shallowTurq, deepOcean, offshore) * mix(1.0, 0.22, uNight);

        vec3 col = mix(baseWater, uSkyCol * 0.94, fresnel * 0.68);
        vec3 H = normalize(normalize(uSunDir) + Vdir);
        float spec = pow(max(dot(n, H), 0.0), 210.0) * 1.55 + pow(max(dot(n, H), 0.0), 32.0) * 0.18;
        col += uSunCol * spec * mix(1.0, 0.35, uNight);

        float dist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(- (uFogDensity * dist) * (uFogDensity * dist));
        col = mix(col, uFogCol, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(28000, 0.12, 21000);
  mesh.name = 'EastSeaWater';
  return mesh;
}

// ============================================================================
// 4. BOTANICAL ALPHA-TESTED TROPICAL TREES (48,000+) & VIETNAMESE VILLAGES
// ============================================================================
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeMergeVerts(list) {
  const clean = list.map((geo) => {
    const g2 = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g2.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color' && k !== 'uv') g2.deleteAttribute(k);
    }
    if (!g2.attributes.normal) g2.computeVertexNormals();
    if (!g2.attributes.uv) {
      g2.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g2.attributes.position.count * 2), 2));
    }
    return g2;
  });
  return mergeGeometries(clean, false);
}

function makeBotanicalTreeGeos(quadIdx = 0) {
  // Multi-limb organic trunk + 10 alpha-tested botanical atlas cards (URD.Map leafAtlas quadrants)
  const trunkParts = [];
  const t0 = new THREE.CylinderGeometry(0.16, 0.44, 3.6, 5);
  t0.translate(0, 1.8, 0);
  trunkParts.push(t0);
  for (const [ang, tilt, h] of [[0.3, 0.56, 2.3], [1.9, 0.48, 2.1], [3.4, 0.58, 2.2], [4.9, 0.50, 2.0]]) {
    const br = new THREE.CylinderGeometry(0.07, 0.15, h, 4);
    br.translate(0, h * 0.5, 0);
    br.rotateZ(tilt);
    br.rotateY(ang);
    br.translate(0, 2.6, 0);
    trunkParts.push(br);
  }
  const trunkGeo = safeMergeVerts(trunkParts);

  const cardParts = [];
  const uBase = (quadIdx % 2) * 0.5;
  const vBase = quadIdx >= 2 ? 0.0 : 0.5; // Canvas top half maps to v = 0.5..1.0
  const paintCard = (g, r, gC, b) => {
    const g2 = g.index ? g.toNonIndexed() : g;
    const n = g2.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = r; col[i * 3 + 1] = gC; col[i * 3 + 2] = b;
    }
    g2.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uvAttr = g2.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i), v = uvAttr.getY(i);
      uvAttr.setXY(i, uBase + 0.01 + u * 0.48, vBase + 0.01 + v * 0.48);
    }
    return g2;
  };

  const clusters = [
    [0, 4.5, 0, 5.4, 4.8, 0.0, 0.25, 0.88, 0.94, 0.84],
    [0, 4.5, 0, 5.4, 4.8, Math.PI * 0.35, -0.22, 0.85, 0.90, 0.80],
    [0, 4.5, 0, 5.4, 4.8, Math.PI * 0.70, 0.20, 0.90, 0.95, 0.85],
    [1.4, 3.9, 0.7, 4.1, 3.6, 0.5, 0.35, 0.82, 0.88, 0.78],
    [-1.3, 4.1, 0.8, 4.0, 3.5, 1.9, -0.32, 0.84, 0.90, 0.79],
    [0.2, 4.0, -1.3, 4.2, 3.6, 2.7, 0.30, 0.80, 0.86, 0.76],
    [0.0, 5.7, 0.0, 4.5, 4.4, 0.2, 1.38, 1.04, 1.06, 0.96],
    [0.4, 5.0, 0.3, 4.6, 4.2, 1.4, 1.25, 1.00, 1.02, 0.92],
  ];
  for (const [tx, ty, tz, w, h, ry, rx, cr, cg, cb] of clusters) {
    const p = new THREE.PlaneGeometry(w, h);
    p.rotateX(rx);
    p.rotateY(ry);
    p.translate(tx, ty, tz);
    cardParts.push(paintCard(p, cr, cg, cb));
  }
  const crownGeo = safeMergeVerts(cardParts);
  return { trunkGeo, crownGeo };
}

function makeVietHouseGeos() {
  const wall = new THREE.BoxGeometry(1, 1, 1);
  wall.translate(0, 0.5, 0);

  const sh = new THREE.Shape();
  sh.moveTo(-0.58, 0);
  sh.lineTo(0.58, 0);
  sh.lineTo(0, 0.46);
  sh.closePath();
  const roof = new THREE.ExtrudeGeometry(sh, { depth: 1.12, bevelEnabled: false });
  roof.translate(0, 1.0, -0.56);
  roof.computeVertexNormals();
  return { wall, roof };
}

export function buildForestAndVillages({ MASTER_LINE, CORS, reg, CFG, NR_STATE, FR_PTS, V, texLib, sharedUniforms }) {
  const rand = mulberry32(20261229);
  const groupTrees = new THREE.Group();
  const groupVillages = new THREE.Group();

  const CELL = 60.0;
  const blocked = new Set();
  const markCircle = (wx, wy, rad) => {
    const r = Math.ceil(rad / CELL);
    const cx = Math.floor(wx / CELL), cy = Math.floor(wy / CELL);
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        blocked.add(((cx + dx) << 16) ^ ((cy + dy) & 0xffff));
      }
    }
  };
  const isBlocked = (wx, wy) => {
    const cx = Math.floor(wx / CELL), cy = Math.floor(wy / CELL);
    return blocked.has((cx << 16) ^ (cy & 0xffff));
  };

  for (let i = 0; i < MASTER_LINE.x.length; i++) markCircle(MASTER_LINE.x[i], MASTER_LINE.y[i], 52);
  if (NR_STATE && NR_STATE.nrPts) NR_STATE.nrPts.forEach((p) => markCircle(p.x, p.y, 32));
  if (FR_PTS) FR_PTS.forEach((p) => markCircle(p.x, p.y, 32));
  for (const st of CFG.stations) {
    const cor = CORS[st.corridor];
    if (cor) {
      const ph = st.phia === -1 ? -1 : 1;
      for (let ds = -360; ds <= 360; ds += 30) {
        const p = cor.at(st.s + ds);
        // Clear both trackside and wide station forecourt plaza!
        markCircle(p.x, p.y, 85);
        markCircle(p.x - p.nx * (ph * 75), p.y - p.ny * (ph * 75), 90);
      }
    }
  }
  for (const td of CFG.tods) markCircle(td.cx, td.cy, Math.max(td.len, td.wid) * 0.68 + 30);
  for (const rd of CFG.roads) {
    if (!rd.points) continue;
    for (let k = 0; k < rd.points.length - 1; k++) {
      const [ax, ay] = rd.points[k], [bx, by] = rd.points[k + 1];
      const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 20));
      for (let m = 0; m <= n; m++) markCircle(ax + (bx - ax) * (m / n), ay + (by - ay) * (m / n), (rd.width || 14) * 0.5 + 26);
    }
  }

  const sampleReg = (wx, wy) => {
    if (!reg) return 5.0;
    const u = ((wx - reg.wx0) / (reg.wx1 - reg.wx0)) * (reg.nx - 1);
    const v = ((wy - reg.wy0) / (reg.wy1 - reg.wy0)) * (reg.ny - 1);
    if (u < 1 || u >= reg.nx - 2 || v < 1 || v >= reg.ny - 2) return -10;
    const i0 = Math.floor(u), j0 = Math.floor(v);
    const fx = u - i0, fy = v - j0;
    const k00 = j0 * reg.nx + i0;
    const z00 = reg.z_dm[k00] * 0.1, z10 = reg.z_dm[k00 + 1] * 0.1;
    const z01 = reg.z_dm[k00 + reg.nx] * 0.1, z11 = reg.z_dm[k00 + reg.nx + 1] * 0.1;
    return (z00 * (1 - fx) + z10 * fx) * (1 - fy) + (z01 * (1 - fx) + z11 * fx) * fy;
  };

  const treeCandidates = [];
  const houseCandidates = [];

  for (const cor of Object.values(CORS)) {
    const G = cor.pkg.terrain;
    const stepR = 2;
    for (let r = 1; r < G.ns - 1; r += stepR) {
      for (let j = 1; j < G.no - 1; j += 1) {
        const k = r * G.no + j;
        const wx = G.x[k], wy = G.y[k], wz = G.z[k];
        if (wz < 0.8 || isBlocked(wx, wy)) continue;

        const dz = Math.abs(G.z[k + 1] - G.z[k - 1]) * 0.5;
        const isMountain = wz > 20.0 || dz > 1.8;

        if (isMountain) {
          const nTrees = wz > 35 ? 4 : 3;
          for (let t = 0; t < nTrees; t++) {
            const jx = wx + (rand() - 0.5) * 60;
            const jy = wy + (rand() - 0.5) * 60;
            if (!isBlocked(jx, jy)) {
              treeCandidates.push([jx, jy, wz - 0.45, 1.8 + rand() * 1.6, rand()]);
            }
          }
        } else {
          // Real satellite-matched buildings across the entire 82 km corridor come from data/existing_osm.bin (OpenBuildings + OSM).
          // Keep natural shade trees & hamlet groves here — NO random fake houses touching station plazas or approach roads!
          const hamletWave = Math.sin(wx * 0.0021) * Math.cos(wy * 0.0024) + Math.sin((wx + wy) * 0.0045) * 0.5;
          if (hamletWave > 0.22 && dz < 1.3 && wz >= 1.1 && wz < 26.0) {
            if (rand() < 0.42) {
              const tx = wx + (rand() - 0.5) * 38;
              const ty = wy + (rand() - 0.5) * 38;
              if (!isBlocked(tx, ty)) {
                treeCandidates.push([tx, ty, wz - 0.28, 1.4 + rand() * 0.95, rand()]);
              }
            }
          } else if (rand() < 0.36) {
            const tx = wx + (rand() - 0.5) * 42;
            const ty = wy + (rand() - 0.5) * 42;
            if (!isBlocked(tx, ty)) {
              treeCandidates.push([tx, ty, wz - 0.3, 1.4 + rand() * 1.0, rand()]);
            }
          }
        }
      }
    }
  }

  if (reg) {
    for (let k = 0; k < 15000; k++) {
      const wx = reg.wx0 + rand() * (reg.wx1 - reg.wx0);
      const wy = reg.wy0 + rand() * (reg.wy1 - reg.wy0);
      const wz = sampleReg(wx, wy);
      if (wz > 22.0 && !isBlocked(wx, wy)) {
        const u = Math.round(((wx - reg.wx0) / (reg.wx1 - reg.wx0)) * (reg.nx - 1));
        const v = Math.round(((wy - reg.wy0) / (reg.wy1 - reg.wy0)) * (reg.ny - 1));
        const corPct = reg.cor_pct[v * reg.nx + u] || 200;
        if (corPct >= 96) {
          treeCandidates.push([wx, wy, wz - 0.8, 2.2 + rand() * 1.8, rand()]);
        }
      }
    }
  }

  // Build Botanical Alpha-Tested Leaf Trees (4 species variants from URD.Map 4-quadrant leafAtlas + wind sway!)
  const maxTrees = Math.min(48000, treeCandidates.length);
  const crownMat = new THREE.MeshStandardMaterial({
    map: texLib.leafAtlasTex || texLib.leafCrownTex,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.0,
  });
  if (sharedUniforms) {
    crownMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hSway = clamp((position.y - 2.2) * 0.22, 0.0, 1.0);
           vec4 wM = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float ph = dot(wM.xz, vec2(0.09, 0.11));
           transformed.x += sin(uTime * 1.45 + ph) * 0.18 * hSway;
           transformed.z += cos(uTime * 1.15 + ph * 1.3) * 0.14 * hSway;`
        );
    };
    crownMat.customProgramCacheKey = () => 'hsr-leaf-sway-v1';
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f3828, roughness: 0.92 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);
  const cTmp = new THREE.Color();
  const treePalette = [0xc2dc9c, 0xcce4a8, 0xb4d08c, 0xd8ebaf, 0xbdd898, 0xe2f0b8];

  // Spatial-chunked Botanical Alpha-Tested Leaf Trees (~3.2km grid cells with frustum & distance LOD culling!)
  const TREE_CELL = 3200.0;
  const cellMap = new Map();
  for (let i = 0; i < maxTrees; i++) {
    const cand = treeCandidates[i];
    const key = `${Math.floor(cand[0] / TREE_CELL)}_${Math.floor(cand[1] / TREE_CELL)}`;
    let bucket = cellMap.get(key);
    if (!bucket) { bucket = []; cellMap.set(key, bucket); }
    bucket.push(cand);
  }

  const spGeos = [0, 1, 2, 3].map((sp) => makeBotanicalTreeGeos(sp));
  const trunkGeo = spGeos[0].trunkGeo;
  const forestChunks = [];

  for (const cands of cellMap.values()) {
    const chGrp = new THREE.Group();
    const spBuckets = [[], [], [], []];
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      const p3 = V(c[0], c[1], c[2]);
      sx += p3.x; sy += p3.y; sz += p3.z;
      const spIdx = c[4] > 0.91 ? 2 : (c[4] > 0.65 ? 3 : (c[4] > 0.35 ? 1 : 0));
      spBuckets[spIdx].push(c);
    }
    const center = new THREE.Vector3(sx / cands.length, sy / cands.length, sz / cands.length);
    let maxR2 = 0;
    for (let i = 0; i < cands.length; i++) {
      const p3 = V(cands[i][0], cands[i][1], cands[i][2]);
      const d2 = p3.distanceToSquared(center);
      if (d2 > maxR2) maxR2 = d2;
    }
    const radius = Math.sqrt(maxR2) + 25.0;

    const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, cands.length);
    trunkIM.boundingSphere = new THREE.Sphere(center.clone(), radius);
    let tCur = 0;
    const crownMeshes = [];

    for (let sp = 0; sp < 4; sp++) {
      const list = spBuckets[sp];
      if (!list.length) continue;
      const crownIM = new THREE.InstancedMesh(spGeos[sp].crownGeo, crownMat, list.length);
      crownIM.receiveShadow = true;
      crownIM.boundingSphere = new THREE.Sphere(center.clone(), radius);
      for (let j = 0; j < list.length; j++) {
        const [wx, wy, wz, s, h] = list[j];
        q.setFromAxisAngle(yAx, h * Math.PI * 2);
        sc.set(s * (0.9 + 0.25 * h), s * (0.88 + 0.32 * h), s * (0.9 + 0.25 * h));
        m4.compose(V(wx, wy, wz), q, sc);
        trunkIM.setMatrixAt(tCur++, m4);
        crownIM.setMatrixAt(j, m4);
        cTmp.setHex(sp === 2 ? 0xffffff : treePalette[(j + sp) % treePalette.length]);
        crownIM.setColorAt(j, cTmp);
      }
      crownIM.instanceMatrix.needsUpdate = true;
      if (crownIM.instanceColor) crownIM.instanceColor.needsUpdate = true;
      chGrp.add(crownIM);
      crownMeshes.push(crownIM);
    }
    trunkIM.count = tCur;
    trunkIM.instanceMatrix.needsUpdate = true;
    chGrp.add(trunkIM);
    groupTrees.add(chGrp);
    forestChunks.push({ chGrp, center, radius, trunkIM, crownMeshes });
  }

  function updateForestLod(cameraPos, targetPos) {
    const camDist = cameraPos.distanceTo(targetPos);
    const maxDrawDist = camDist > 18000 ? 11500 : 14500;
    for (let i = 0; i < forestChunks.length; i++) {
      const fc = forestChunks[i];
      const dTarget = Math.max(0, fc.center.distanceTo(targetPos) - fc.radius);
      const dCam = Math.max(0, fc.center.distanceTo(cameraPos) - fc.radius);
      const d = Math.min(dTarget, dCam);
      if (d > maxDrawDist) {
        fc.chGrp.visible = false;
        continue;
      }
      fc.chGrp.visible = true;
      // Thin trunks only visible within 2,500m; crisp tree shadows only within 1,300m of focus!
      const nearTrunk = dTarget < 2500;
      const castSh = dTarget < 1300 && camDist < 1900;
      fc.trunkIM.visible = nearTrunk;
      fc.trunkIM.castShadow = castSh;
      for (let k = 0; k < fc.crownMeshes.length; k++) {
        fc.crownMeshes[k].castShadow = castSh;
      }
    }
  }

  // Build Vietnamese Village Houses with URD.Map Crisp Procedural Windows + Night Window Lights!
  const maxHouses = Math.min(4400, houseCandidates.length);
  const { wall: wallGeo, roof: roofGeo } = makeVietHouseGeos();
  const houseWallMat = new THREE.MeshStandardMaterial({
    map: texLib.plazaStone,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.04,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 0.0,
  });
  if (sharedUniforms) {
    houseWallMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = sharedUniforms.uNight;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHWPos;\nvarying vec3 vHWNorm;')
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 hWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
           vHWPos = hWp.xyz;
           vHWNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec3 vHWPos;\nvarying vec3 vHWNorm;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float hWinMask = 0.0;
           float hLitWin = 0.0;
           if (abs(vHWNorm.y) < 0.45) {
             float sideU = abs(vHWNorm.x) > abs(vHWNorm.z) ? vHWPos.z : vHWPos.x;
             vec2 wg = vec2(sideU / 2.8, vHWPos.y / 3.2);
             vec2 wf = fract(wg);
             vec2 wid = floor(wg);
             vec2 fw = fwidth(wg) * 0.9 + 1e-4;
             vec2 d = abs(wf - vec2(0.5, 0.55)) - vec2(0.27, 0.25);
             vec2 k = 1.0 - smoothstep(-fw, fw, d);
             hWinMask = k.x * k.y;
             float hSeed = fract(sin(dot(wid, vec2(12.9898, 78.233)) + vHWPos.x * 0.07) * 43758.5453);
             hLitWin = step(0.62, hSeed) * hWinMask;
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.14, 0.20), hWinMask * 0.85);
           }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * hLitWin * (0.20 + uNight * 1.35);`
        );
    };
    houseWallMat.customProgramCacheKey = () => 'hsr-urd-housewin-v1';
  }
  const houseRoofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.70,
    metalness: 0.08,
  });

  const wallIM = new THREE.InstancedMesh(wallGeo, houseWallMat, maxHouses);
  const roofIM = new THREE.InstancedMesh(roofGeo, houseRoofMat, maxHouses);
  wallIM.castShadow = true; wallIM.receiveShadow = true;
  roofIM.castShadow = true; roofIM.receiveShadow = true;
  const wallPalette = [0xf5efe0, 0xefe3c8, 0xfaf7f0, 0xe8dec8, 0xf3e5ab, 0xe2e8f0];
  const roofPalette = [0xa8422b, 0x963822, 0xb54d32, 0x8c3b2b, 0x3b5368, 0x6b442a];

  for (let i = 0; i < maxHouses; i++) {
    const [wx, wy, wz, r1, r2] = houseCandidates[i];
    const isTube = r1 > 0.68;
    const bw = isTube ? (4.6 + r2 * 1.8) : (7.5 + r2 * 4.5);
    const bd = isTube ? (12.0 + r1 * 5.0) : (6.2 + r1 * 3.2);
    const bh = isTube ? (6.8 + Math.floor(r2 * 2) * 3.2) : (3.6 + r2 * 1.2);
    const yaw = (Math.floor(r1 * 8) * Math.PI) / 4 + (r2 - 0.5) * 0.22;

    q.setFromAxisAngle(yAx, yaw);
    m4.compose(V(wx, wy, wz - 0.4), q, sc.set(bw, bh + 0.4, bd));
    wallIM.setMatrixAt(i, m4);
    cTmp.setHex(wallPalette[i % wallPalette.length]);
    wallIM.setColorAt(i, cTmp);

    m4.compose(V(wx, wy, wz - 0.4), q, sc.set(bw, bh + 0.4, bd));
    roofIM.setMatrixAt(i, m4);
    cTmp.setHex(roofPalette[(i * 3) % roofPalette.length]);
    roofIM.setColorAt(i, cTmp);
  }
  wallIM.instanceMatrix.needsUpdate = true;
  roofIM.instanceMatrix.needsUpdate = true;
  if (wallIM.instanceColor) wallIM.instanceColor.needsUpdate = true;
  if (roofIM.instanceColor) roofIM.instanceColor.needsUpdate = true;
  groupVillages.add(wallIM, roofIM);

  return { groupTrees, groupVillages, houseWallMat, updateForestLod };
}

// ============================================================================
// 5. ATMOSPHERE, PHYSICAL SKY, STARFIELD, TIME-OF-DAY & WEATHER ENGINE
// ============================================================================
export const TIME_PRESETS = {
  dawn:    { label: 'Bình minh',   elev: 7.5,  azim: 84,  turb: 6.5, ray: 2.2, exp: 0.94, sunI: 1.95, sunC: 0xffb27a, hemiI: 0.72, fogC: 0xe6c3a8, night: 0.15 },
  morning: { label: 'Nắng sớm',    elev: 31.0, azim: 108, turb: 3.0, ray: 1.2, exp: 0.96, sunI: 2.95, sunC: 0xfff5e4, hemiI: 0.84, fogC: 0xd4e4ec, night: 0.0 },
  noon:    { label: 'Giữa trưa',   elev: 62.0, azim: 155, turb: 2.6, ray: 1.0, exp: 0.98, sunI: 3.10, sunC: 0xffffff, hemiI: 0.88, fogC: 0xd8e8f2, night: 0.0 },
  golden:  { label: 'Hoàng hôn',   elev: 9.5,  azim: 262, turb: 7.5, ray: 2.6, exp: 0.96, sunI: 2.35, sunC: 0xff9e5e, hemiI: 0.72, fogC: 0xe5bfa0, night: 0.12 },
  dusk:    { label: 'Chạng vạng',  elev: 1.4,  azim: 274, turb: 9.0, ray: 3.0, exp: 0.88, sunI: 0.70, sunC: 0xff7b54, hemiI: 0.48, fogC: 0x6d6875, night: 0.58 },
  night:   { label: 'Đêm trăng',   elev: 34.0, azim: 130, turb: 2.0, ray: 0.4, exp: 0.82, sunI: 0.48, sunC: 0x9ec5ff, hemiI: 0.34, fogC: 0x0f1a2c, night: 1.0 },
};

export const WEATHER_PRESETS = {
  clear:   { label: 'Quang đãng',   fogMul: 1.0,  sunMul: 1.0,  wet: 0.0, rain: false },
  mist:    { label: 'Sương núi',    fogMul: 3.0,  sunMul: 0.72, wet: 0.15,rain: false },
  cloudy:  { label: 'U ám',         fogMul: 1.85, sunMul: 0.52, wet: 0.25,rain: false },
  rain:    { label: 'Mưa rào',      fogMul: 2.35, sunMul: 0.45, wet: 1.0, rain: true  },
};

export function createEnvironmentSystem({ scene, renderer, sun, hemi, fill, sharedUniforms, houseWallMat }) {
  const sky = new Sky();
  sky.scale.setScalar(260000);
  scene.add(sky);

  const starCount = 2200;
  const starPos = new Float32Array(starCount * 3);
  const rand = mulberry32(998877);
  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(rand() * 0.88 + 0.08);
    const R = 120000;
    starPos[i * 3] = R * Math.sin(phi) * Math.cos(theta) + 25000;
    starPos[i * 3 + 1] = R * Math.cos(phi);
    starPos[i * 3 + 2] = R * Math.sin(phi) * Math.sin(theta) + 20000;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xfff8e7, size: 220, sizeAttenuation: true, transparent: true, opacity: 0.0, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  const rainCount = 3200;
  const rainPos = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = (rand() - 0.5) * 320, ry = rand() * 180, rz = (rand() - 0.5) * 320;
    rainPos[i * 6] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
    rainPos[i * 6 + 3] = rx - 1.2; rainPos[i * 6 + 4] = ry - 8.5; rainPos[i * 6 + 5] = rz - 0.6;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xcbe4f8, transparent: true, opacity: 0.42 }));
  rainLines.visible = false;
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  let curTime = 'morning';
  let curWeather = 'clear';
  const curSunDir = new THREE.Vector3(-0.5, 0.8, 0.4).normalize();
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(10000);
  envScene.add(envSky);
  let envRT = null;

  function apply() {
    const tp = TIME_PRESETS[curTime] || TIME_PRESETS.morning;
    const wp = WEATHER_PRESETS[curWeather] || WEATHER_PRESETS.clear;

    const phi = THREE.MathUtils.degToRad(90 - tp.elev);
    const theta = THREE.MathUtils.degToRad(tp.azim);
    curSunDir.setFromSphericalCoords(1, phi, theta).normalize();

    sun.position.copy(curSunDir).multiplyScalar(1000);
    sun.color.setHex(tp.sunC);
    sun.intensity = tp.sunI * wp.sunMul;
    hemi.intensity = tp.hemiI * (0.7 + 0.3 * wp.sunMul);
    fill.intensity = 0.45 * (1.0 - tp.night * 0.6);

    const su = sky.material.uniforms;
    su.turbidity.value = tp.turb + (wp.fogMul - 1.0) * 3.5;
    su.rayleigh.value = tp.ray;
    su.mieCoefficient.value = 0.005 * wp.fogMul;
    su.mieDirectionalG.value = 0.82;
    su.sunPosition.value.copy(tp.night > 0.8 ? new THREE.Vector3(0, -0.35, 1) : curSunDir);
    sky.visible = tp.night < 0.85;

    const esu = envSky.material.uniforms;
    esu.turbidity.value = su.turbidity.value;
    esu.rayleigh.value = su.rayleigh.value;
    esu.mieCoefficient.value = su.mieCoefficient.value;
    esu.mieDirectionalG.value = su.mieDirectionalG.value;
    esu.sunPosition.value.copy(su.sunPosition.value);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0.02);
    scene.environment = envRT.texture;
    scene.environmentIntensity = tp.night > 0.8 ? 0.25 : 0.72 * (0.55 + 0.45 * wp.sunMul);

    const fogCol = new THREE.Color(tp.fogC);
    if (wp.rain || curWeather === 'cloudy') fogCol.lerp(new THREE.Color(0x8896a4), 0.42);
    if (curWeather === 'mist') fogCol.lerp(new THREE.Color(0xeef3f7), 0.38);

    scene.background = fogCol.clone();
    const baseDensity = 0.000016 * wp.fogMul;
    scene.fog.color.copy(fogCol);
    scene.fog.density = baseDensity;
    renderer.toneMappingExposure = tp.exp;

    sharedUniforms.uSunDir.value.copy(curSunDir);
    sharedUniforms.uSunCol.value.setHex(tp.sunC);
    sharedUniforms.uSkyCol.value.copy(fogCol);
    sharedUniforms.uFogCol.value.copy(fogCol);
    sharedUniforms.uFogDensity.value = baseDensity;
    sharedUniforms.uNight.value = tp.night;
    sharedUniforms.uWetness.value = wp.wet;

    starMat.opacity = tp.night > 0.4 ? Math.min(0.95, (tp.night - 0.35) * 1.4) : 0.0;
    rainLines.visible = wp.rain;

    if (houseWallMat) {
      houseWallMat.emissiveIntensity = tp.night > 0.4 ? (tp.night * 0.22) : 0.0;
    }
  }

  function update(dt, cameraPos) {
    sharedUniforms.uTime.value += dt;
    if (rainLines.visible) {
      const arr = rainGeo.attributes.position.array;
      const fall = 145 * dt;
      for (let i = 0; i < rainCount; i++) {
        let y0 = arr[i * 6 + 1] - fall;
        if (y0 < -40) y0 += 200;
        arr[i * 6 + 1] = y0;
        arr[i * 6 + 4] = y0 - 8.5;
      }
      rainGeo.attributes.position.needsUpdate = true;
      rainLines.position.set(cameraPos.x, cameraPos.y - 45, cameraPos.z);
    }
  }

  apply();
  return {
    setTime(k) { curTime = k; apply(); },
    setWeather(k) { curWeather = k; apply(); },
    getTime: () => curTime,
    getWeather: () => curWeather,
    getSunDir: () => curSunDir,
    update,
  };
}

// ============================================================================
// 6. ZOOM-ON-DEMAND CLOSE-UP GRASS, REEDS & WILDFLOWERS (Ported from URD.Map)
// ============================================================================
export function createNearGrassSystem({ CORS, CFG, getTerrainZ, V, grassAtlasTex, sharedUniforms }) {
  const grp = new THREE.Group();
  grp.name = 'NearGrassWildflowers';

  function makeCrossTuftGeo(quadIdx) {
    const u0 = (quadIdx % 2) * 0.5 + 0.008;
    const v0 = (quadIdx >= 2 ? 0.0 : 0.5) + 0.006;
    const uw = 0.484, vh = 0.488;
    const planes = [];
    for (const rotY of [0, Math.PI * 0.5, Math.PI * 0.25]) {
      const p = new THREE.PlaneGeometry(1.0, 1.0);
      p.translate(0, 0.48, 0);
      p.rotateY(rotY);
      const g2 = p.toNonIndexed();
      const uv = g2.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, u0 + uv.getX(i) * uw, v0 + uv.getY(i) * vh);
      }
      planes.push(g2);
    }
    return safeMergeVerts(planes);
  }

  const grassMat = new THREE.MeshStandardMaterial({
    map: grassAtlasTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
  });
  if (sharedUniforms) {
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float tip = clamp(position.y, 0.0, 1.0);
           vec4 wM = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float ph = dot(wM.xz, vec2(0.31, 0.27));
           transformed.x += sin(uTime * 2.1 + ph) * 0.09 * tip * tip;
           transformed.z += cos(uTime * 1.7 + ph * 1.3) * 0.07 * tip * tip;`
        );
    };
    grassMat.customProgramCacheKey = () => 'hsr-near-grass-v1';
  }

  const caps = [1800, 550, 400, 400];
  const meshes = caps.map((cap, qi) => {
    const im = new THREE.InstancedMesh(makeCrossTuftGeo(qi), grassMat, cap);
    im.frustumCulled = false;
    im.count = 0;
    im.receiveShadow = true;
    grp.add(im);
    return im;
  });

  const lastCenter = new THREE.Vector3(1e9, 0, 1e9);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);
  const hash2 = (x, y) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  function inStationHardscape(wx, wy) {
    for (const st of CFG.stations) {
      const cor = CORS[st.corridor]; if (!cor) continue;
      const pC = cor.at(st.s);
      const dx = wx - pC.x, dy = wy - pC.y;
      if (Math.abs(dx) > 260 || Math.abs(dy) > 260) continue;
      const along = Math.abs(dx * pC.tx + dy * pC.ty);
      const lat = Math.abs((dx * pC.nx + dy * pC.ny));
      if (along < 225 && lat < (st._frontW || 90)) return true;
    }
    return false;
  }

  function update(cameraPos, targetPos, enabled = true) {
    if (!enabled) { grp.visible = false; return; }
    const camDist = cameraPos.distanceTo(targetPos);
    if (camDist > 420) { grp.visible = false; return; }
    grp.visible = true;

    const dx = targetPos.x - lastCenter.x, dz = targetPos.z - lastCenter.z;
    if (dx * dx + dz * dz < 16 * 16) return;
    lastCenter.copy(targetPos);

    const cx = targetPos.x, cy = -targetPos.z;
    const step = 2.6, R = 88;
    const ix0 = Math.floor((cx - R) / step), ix1 = Math.ceil((cx + R) / step);
    const iy0 = Math.floor((cy - R) / step), iy1 = Math.ceil((cy + R) / step);
    const counts = [0, 0, 0, 0];

    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const h1 = hash2(ix, iy);
        if (h1 < 0.36) continue;
        const h2 = hash2(ix + 19.3, iy - 7.1);
        const h3 = hash2(ix - 5.7, iy + 31.4);
        const wx = (ix + 0.15 + h2 * 0.7) * step;
        const wy = (iy + 0.15 + h3 * 0.7) * step;
        if ((wx - cx) ** 2 + (wy - cy) ** 2 > R * R) continue;
        const wz = getTerrainZ(wx, wy);
        if (!isFinite(wz) || wz < 0.75 || wz > 380) continue;
        if (inStationHardscape(wx, wy)) continue;

        const kind = h1 > 0.96 ? 3 : (h1 > 0.91 ? 2 : (h1 > 0.80 ? 1 : 0));
        if (counts[kind] >= caps[kind]) continue;
        const sz = kind === 1 ? (0.55 + h2 * 0.42) : (kind >= 2 ? (0.34 + h2 * 0.22) : (0.32 + h2 * 0.30));
        q.setFromAxisAngle(yAx, h3 * Math.PI * 2);
        sc.set(sz * 1.15, sz, sz * 1.15);
        m4.compose(V(wx, wy, wz - 0.03), q, sc);
        meshes[kind].setMatrixAt(counts[kind]++, m4);
      }
    }
    for (let k = 0; k < 4; k++) {
      meshes[k].count = counts[k];
      meshes[k].instanceMatrix.needsUpdate = true;
    }
  }

  return { group: grp, update };
}
