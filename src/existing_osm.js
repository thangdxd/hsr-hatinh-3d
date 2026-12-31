import * as THREE from 'three';

/**
 * Hệ thống Hiện trạng Đa Cấp Độ (Multi-LOD Spatial Chunking) phong cách duancuulong.com:
 * - Chia lưới không gian 900m x 900m trên toàn hành lang 82 km (15.820 nhà OpenBuildings, 1.531 đường OSM, kênh/hồ).
 * - Tầm xa (> 5.6 km): tự động ẩn toàn bộ chunk để xoay/kéo bản đồ siêu nhẹ.
 * - Tầm trung (<= 5.6 km, LOD1): nhà có hướng chuẩn OBB (Minimum Area Bounding Box), mái ngói/tôn 2 dốc (gable) có nóc & hồi nhà,
 *   mái 4 dốc (hip), mái bằng có gờ chắn (parapet), mái hiên nhô (eave overhang), shader cửa sổ/cửa cuốn/chân tường/nóc ngói rỉ nhẹ.
 * - Zoom gần (<= 920 m, LOD0 Progressive): dựng tăng dần (tối đa 2 chunk/frame, không giật lag) chi tiết kiến trúc Việt Nam:
 *   ban công đua, mái hiên tôn mặt tiền, tum sân thượng, bồn nước inox Sơn Hà + giá đỡ, máy nước nóng năng lượng mặt trời,
 *   tường rào sân, cộng thêm 9 mô hình 3D thật (dừa xiêm, cau vua, hoa giấy cổng nhà, bằng lăng, phượng vĩ, bàng Đài Loan, xà cừ,
 *   hàng rào cây cắt tỉa, cột điện bê tông + dây võng dọc đường làng!).
 */
const CHUNK_SIZE = 900;
const LOD1_MAX_DIST = 5600;
const LOD0_MAX_DIST = 960;
const SHADOW_MAX_DIST = 1150;

function hashB(i, s) {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Compute Minimum-Area Oriented Bounding Box (OBB) for a 2D polygon [x0,y0, x1,y1, ...]
function computePolygonOBB(pts) {
  const n = pts.length >> 1;
  let cx = 0, cy = 0;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const x0 = pts[i * 2], y0 = pts[i * 2 + 1];
    const j = (i + 1) % n;
    const x1 = pts[j * 2], y1 = pts[j * 2 + 1];
    cx += x0; cy += y0;
    area2 += x0 * y1 - x1 * y0;
  }
  cx /= n; cy /= n;
  const polyArea = Math.abs(area2) * 0.5;
  const ccw = area2 >= 0;

  let bestArea = Infinity;
  let best = { cx, cy, ux: 1, uy: 0, vx: 0, vy: 1, lenU: 4, lenV: 4, minU: -2, maxU: 2, minV: -2, maxV: 2, rectRatio: 0, polyArea, ccw };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let dx = pts[j * 2] - pts[i * 2], dy = pts[j * 2 + 1] - pts[i * 2 + 1];
    const dl = Math.hypot(dx, dy);
    if (dl < 0.2) continue;
    const ux = dx / dl, uy = dy / dl;
    const vx = -uy, vy = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let k = 0; k < n; k++) {
      const px = pts[k * 2] - cx, py = pts[k * 2 + 1] - cy;
      const u = px * ux + py * uy;
      const v = px * vx + py * vy;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const lenU = maxU - minU, lenV = maxV - minV;
    const a = lenU * lenV;
    if (a < bestArea) {
      bestArea = a;
      best = {
        cx, cy, ux, uy, vx, vy, lenU, lenV, minU, maxU, minV, maxV,
        rectRatio: a > 0.01 ? polyArea / a : 0,
        polyArea,
        ccw,
      };
    }
  }
  // Ensure U is the LONGER axis (ridge runs along U, slope drops along ±V)
  if (best.lenV > best.lenU) {
    const { ux, uy, vx, vy, lenU, lenV, minU, maxU, minV, maxV } = best;
    best.ux = vx; best.uy = vy;
    best.vx = -ux; best.vy = -uy;
    best.lenU = lenV; best.lenV = lenU;
    best.minU = minV; best.maxU = maxV;
    best.minV = -maxU; best.maxV = -minU;
  }
  // True OBB center in world XY
  const midU = (best.minU + best.maxU) * 0.5;
  const midV = (best.minV + best.maxV) * 0.5;
  best.ocx = best.cx + best.ux * midU + best.vx * midV;
  best.ocy = best.cy + best.uy * midU + best.vy * midV;
  best.hu = best.lenU * 0.5;
  best.hv = best.lenV * 0.5;
  return best;
}

function pushTri(pArr, nArr, cArr, a, b, c, col, hArr = null, ha = 0, hb = 0, hc = 0) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nArr.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  cArr.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  if (hArr) hArr.push(ha, hb, hc);
}

function pushQuad(pArr, nArr, cArr, a, b, c, d, col, hArr = null, ha = 0, hb = 0, hc = 0, hd = 0) {
  pushTri(pArr, nArr, cArr, a, b, c, col, hArr, ha, hb, hc);
  pushTri(pArr, nArr, cArr, a, c, d, col, hArr, ha, hc, hd);
}

// Push an oriented box in local (u, v, zUp) around OBB center
function pushObbBox(pArr, nArr, cArr, obb, V, u0, u1, v0, v1, z0, z1, col, hArr = null, relZ0 = 0, relZ1 = 0) {
  const pt = (u, v, z) => {
    const wx = obb.ocx + obb.ux * u + obb.vx * v;
    const wy = obb.ocy + obb.uy * u + obb.vy * v;
    const p = V(wx, wy, z);
    return [p.x, p.y, p.z];
  };
  const b00 = pt(u0, v0, z0), b10 = pt(u1, v0, z0), b11 = pt(u1, v1, z0), b01 = pt(u0, v1, z0);
  const t00 = pt(u0, v0, z1), t10 = pt(u1, v0, z1), t11 = pt(u1, v1, z1), t01 = pt(u0, v1, z1);
  // Top & Bottom
  pushQuad(pArr, nArr, cArr, t00, t10, t11, t01, col, hArr, relZ1, relZ1, relZ1, relZ1);
  pushQuad(pArr, nArr, cArr, b01, b11, b10, b00, col, hArr, relZ0, relZ0, relZ0, relZ0);
  // 4 Sides
  pushQuad(pArr, nArr, cArr, b00, b10, t10, t00, col, hArr, relZ0, relZ0, relZ1, relZ1);
  pushQuad(pArr, nArr, cArr, b10, b11, t11, t10, col, hArr, relZ0, relZ0, relZ1, relZ1);
  pushQuad(pArr, nArr, cArr, b11, b01, t01, t11, col, hArr, relZ0, relZ0, relZ1, relZ1);
  pushQuad(pArr, nArr, cArr, b01, b00, t00, t01, col, hArr, relZ0, relZ0, relZ1, relZ1);
}

// Push a slanted thin awning/panel facing along ±V
function pushObbSlope(pArr, nArr, cArr, obb, V, u0, u1, v0, v1, z0, z1, col, thick = 0.08) {
  const pt = (u, v, z) => {
    const wx = obb.ocx + obb.ux * u + obb.vx * v;
    const wy = obb.ocy + obb.uy * u + obb.vy * v;
    const p = V(wx, wy, z);
    return [p.x, p.y, p.z];
  };
  const a = pt(u0, v0, z0), b = pt(u1, v0, z0), c = pt(u1, v1, z1), d = pt(u0, v1, z1);
  const a2 = pt(u0, v0, z0 - thick), b2 = pt(u1, v0, z0 - thick), c2 = pt(u1, v1, z1 - thick), d2 = pt(u0, v1, z1 - thick);
  pushQuad(pArr, nArr, cArr, a, b, c, d, col);
  pushQuad(pArr, nArr, cArr, d2, c2, b2, a2, col);
  pushQuad(pArr, nArr, cArr, a2, b2, b, a, col);
  pushQuad(pArr, nArr, cArr, b2, c2, c, b, col);
  pushQuad(pArr, nArr, cArr, c2, d2, d, c, col);
  pushQuad(pArr, nArr, cArr, d2, a2, a, d, col);
}

// Decode compressed viet_flora_props.bin into Three.js BufferGeometries
async function loadFloraPropsPack(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const gzBytes = new Uint8Array(await res.arrayBuffer());
    const buf = await new Response(
      new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).arrayBuffer();
    const dv = new DataView(buf);
    const hlen = dv.getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hlen)));
    const dataStart = 4 + hlen;
    const out = {};
    const cTmp = new THREE.Color();

    for (const m of meta.models) {
      const vq = new Uint16Array(buf, dataStart + m.vOff, m.vCount * 3);
      const cb = new Uint8Array(buf, dataStart + m.cOff, m.vCount * 3);
      const id = new Uint16Array(buf, dataStart + m.iOff, m.iCount);

      const pos = new Float32Array(m.vCount * 3);
      const col = new Float32Array(m.vCount * 3);
      const [mnx, mny, mnz] = m.min;
      const [spx, spy, spz] = m.span;
      const inv = 1 / 65535;
      for (let i = 0; i < m.vCount; i++) {
        pos[i * 3] = mnx + vq[i * 3] * inv * spx;
        pos[i * 3 + 1] = mny + vq[i * 3 + 1] * inv * spy;
        pos[i * 3 + 2] = mnz + vq[i * 3 + 2] * inv * spz;
        cTmp.setRGB(cb[i * 3] / 255, cb[i * 3 + 1] / 255, cb[i * 3 + 2] / 255, THREE.SRGBColorSpace);
        col[i * 3] = cTmp.r;
        col[i * 3 + 1] = cTmp.g;
        col[i * 3 + 2] = cTmp.b;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(new THREE.BufferAttribute(id.slice(), 1));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      out[m.name] = geo;
    }
    return out;
  } catch (err) {
    console.warn('[OSM] Could not load viet_flora_props.bin:', err);
    return null;
  }
}

function makeMaterials(sharedUniforms, texLib) {
  const uNightRef = sharedUniforms?.uNight || { value: 0.0 };
  const uTimeRef = sharedUniforms?.uTime || { value: 0.0 };

  // 1) Wall Shader: weathered plaster grain, concrete plinth, AO, floor bands, framed anti-aliased windows, doors & night glow
  const matWall = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.86, metalness: 0.03, side: THREE.DoubleSide,
  });
  matWall.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNightRef;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aRelH;\nvarying vec3 vOBPos;\nvarying vec3 vOBNorm;\nvarying float vRelH;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOBPos = position;\nvOBNorm = normal;\nvRelH = aRelH;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight;\nvarying vec3 vOBPos;\nvarying vec3 vOBNorm;\nvarying float vRelH;\nfloat obHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float obLit = 0.0;
         if (abs(vOBNorm.y) < 0.45) {
           float sideU = abs(vOBNorm.x) > abs(vOBNorm.z) ? vOBPos.z : vOBPos.x;
           float grain = obHash(floor(vec2(sideU * 2.2, vRelH * 2.2)));
           float obPatch = obHash(floor(vec2(sideU * 0.35, vRelH * 0.35)));
           diffuseColor.rgb *= (0.91 + 0.12 * grain) * (0.94 + 0.10 * obPatch);

           // Damp moss & darker weathered concrete plinth (0 .. 0.7m)
           float plinth = 1.0 - smoothstep(0.55, 0.78, vRelH);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, plinth);
           float baseAO = smoothstep(-0.2, 1.25, vRelH);
           diffuseColor.rgb *= (0.72 + 0.28 * baseAO);

           // Floor slab cornice bands every 3.15m
           float floorH = 3.15;
           float fy = mod(max(0.0, vRelH), floorH);
           float band = (1.0 - smoothstep(0.0, 0.14, fy)) * smoothstep(0.8, 1.2, vRelH);
           diffuseColor.rgb *= (1.0 - 0.14 * band);

           // Procedural Vietnamese windows with wooden/white frames, louvers & ground shopfront doors
           vec2 wg = vec2(sideU / 2.85, vRelH / floorH);
           vec2 wf = fract(wg);
           vec2 wid = floor(wg);
           float cellSeed = obHash(wid + floor(vOBPos.xz * 0.09));
           float hasWin = step(0.26, cellSeed) * step(0.85, vRelH);
           vec2 fw = fwidth(wg) * 0.85 + 1e-4;
           vec2 dOut = abs(wf - vec2(0.50, 0.54)) - vec2(0.29, 0.27);
           vec2 dIn  = abs(wf - vec2(0.50, 0.54)) - vec2(0.23, 0.22);
           float frameM = (1.0 - smoothstep(-fw.x, fw.x, dOut.x)) * (1.0 - smoothstep(-fw.y, fw.y, dOut.y));
           float glassM = (1.0 - smoothstep(-fw.x, fw.x, dIn.x))  * (1.0 - smoothstep(-fw.y, fw.y, dIn.y));
           float isDoor = step(vRelH, 2.35) * step(0.05, vRelH) * step(0.58, cellSeed)
                        * (1.0 - smoothstep(-fw.x, fw.x, abs(wf.x - 0.50) - 0.27));
           float roller = 0.5 + 0.5 * sin(vRelH * 28.0);
           vec3 doorCol = mix(vec3(0.11, 0.08, 0.055), vec3(0.28, 0.32, 0.36) * (0.85 + 0.25 * roller), step(0.76, cellSeed));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.67), frameM * hasWin * 0.66);
           vec3 winGlass = mix(vec3(0.032, 0.052, 0.092), vec3(0.09, 0.14, 0.22), wf.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, winGlass, glassM * hasWin * 0.94);
           diffuseColor.rgb = mix(diffuseColor.rgb, doorCol, isDoor * 0.88);
           obLit = step(0.58, cellSeed) * glassM * hasWin;
         }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vec3(1.0, 0.74, 0.38) * obLit * (0.04 + uNight * 1.15);`
      );
  };
  matWall.customProgramCacheKey = () => 'hsr-osm-walls-v2';

  // 2) Roof Shader: realistic corrugated metal ribs, clay tile courses, ridge caps & subtle Vietnamese weathered rust/repair sheets!
  const matRoof = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.72, metalness: 0.18, side: THREE.DoubleSide,
  });
  matRoof.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRPos;\nvarying vec3 vRNorm;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRPos = position;\nvRNorm = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRPos;
         varying vec3 vRNorm;
         float obRHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec2 rUv = vRPos.xz;
         float tileWave = 0.5 + 0.5 * sin((rUv.x * 1.0 + rUv.y * 0.25) * 10.5);
         float course   = 0.5 + 0.5 * sin(vRPos.y * 18.0);
         float seam     = 1.0 - smoothstep(0.0, 0.08, abs(fract(rUv.x * 0.32 + rUv.y * 0.12) - 0.5));
         float weather  = obRHash(floor(rUv * 0.55));
         float patchH   = obRHash(floor(rUv * 0.22));
         float detail   = mix(0.84, 1.09, tileWave * 0.62 + course * 0.38);
         diffuseColor.rgb *= detail * (0.89 + 0.20 * weather) * (1.0 - 0.08 * seam);
         // Subtle weathered rust / mossy patch on older pitched roofs
         vec3 rustTint = vec3(0.42, 0.24, 0.16);
         float rustMask = smoothstep(0.76, 0.94, patchH) * smoothstep(0.35, 0.90, vRNorm.y);
         diffuseColor.rgb = mix(diffuseColor.rgb, rustTint, rustMask * 0.30);
         diffuseColor.rgb *= mix(0.90, 1.06, clamp(vRNorm.y, 0.0, 1.0));`
      );
  };
  matRoof.customProgramCacheKey = () => 'hsr-osm-roofs-v2';

  // 3) Stainless Steel / Solar Tank / Metal Detail Material
  const matMetal = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.30, metalness: 0.78, side: THREE.DoubleSide,
  });

  // 4) Flora Vertex-Color Material with gentle breeze sway (for real 3D Vietnamese trees from viet_flora_props.bin!)
  const matFlora = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.80, metalness: 0.02, side: THREE.DoubleSide,
  });
  matFlora.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTimeRef;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float hSw = clamp((position.y - 1.2) * 0.22, 0.0, 1.0);
         vec4 wm = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float ph = dot(wm.xz, vec2(0.11, 0.13));
         transformed.x += sin(uTime * 1.45 + ph) * 0.12 * hSw;
         transformed.z += cos(uTime * 1.15 + ph * 1.3) * 0.09 * hSw;`
      );
  };
  matFlora.customProgramCacheKey = () => 'hsr-osm-flora-sway-v1';

  // 5) Concrete Rural Utility Pole Material
  const matPole = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.78, metalness: 0.12,
  });

  // 6) Rural Concrete & Asphalt Road Shader (with expansion slab joints & faded edges)
  const matRoad = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: texLib?.asphaltTex || null,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -3,
  });
  matRoad.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRdUv;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvRdUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRdUv;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Crisp concrete slab expansion joints + soft dusty grass shoulders + subtle dashed center divider on wider roads
         float edgeD = min(vRdUv.x, 1.0 - vRdUv.x);
         float shoulder = 1.0 - smoothstep(0.02, 0.13, edgeD);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.44, 0.34), shoulder * 0.55);
         float slab = 1.0 - smoothstep(0.0, 0.035, abs(fract(vRdUv.y * 0.85) - 0.5));
         diffuseColor.rgb *= (1.0 - 0.10 * slab);
         float dash = step(0.48, fract(vRdUv.y * 0.42)) * (1.0 - smoothstep(0.014, 0.028, abs(vRdUv.x - 0.5)));
         float isWide = step(0.05, 0.5 - diffuseColor.r); // dark asphalt roads get center dash
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.85, 0.78), dash * isWide * 0.55);`
      );
  };
  matRoad.customProgramCacheKey = () => 'hsr-osm-roads-v2';

  return { matWall, matRoof, matMetal, matFlora, matPole, matRoad };
}

export async function loadExistingOsmConditions({
  url = './data/existing_osm.bin',
  propsUrl = './data/viet_flora_props.bin',
  targetGroup,
  getTerrainZ,
  V,
  texLib,
  sharedUniforms,
  excludeBuilding,
  onProgress,
  onReady,
}) {
  const readBytes = async (resp, tag) => {
    if (resp.body && typeof resp.body.getReader === 'function' && onProgress) {
      const total = Number(resp.headers.get('content-length')) || 0;
      const reader = resp.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        onProgress(tag, received, total);
      }
      const out = new Uint8Array(received);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.byteLength; }
      return out;
    }
    const buf = new Uint8Array(await resp.arrayBuffer());
    onProgress?.(tag, buf.byteLength, buf.byteLength);
    return buf;
  };
  const [osmRes, floraGeos] = await Promise.all([
    fetch(url),
    loadFloraPropsPack(propsUrl),
  ]);
  if (!osmRes.ok) throw new Error('Failed to load existing OSM conditions: ' + osmRes.status);
  const gzBytes = await readBytes(osmRes, 'osm');
  const text = await new Response(
    new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).text();
  const data = JSON.parse(text);

  const grp = new THREE.Group();
  grp.name = 'Existing_OSM_Conditions';
  const mats = makeMaterials(sharedUniforms, texLib);
  const tmpC = new THREE.Color();

  // Authentic Central Vietnam (Hà Tĩnh) muted sun-weathered architectural palettes
  const wallPalette = [0xd3cbbd, 0xc8bfa9, 0xd7ccb6, 0xc4c9cb, 0xd1c4ac, 0xc8c2b6, 0xc9d0c8, 0xcfc0ae];
  const roofPalette = [0x8b4431, 0x7a3d2d, 0x965137, 0x485866, 0x566470, 0x3f4d59, 0x5f5d58, 0x3e5a52];
  const commWallPalette = [0xc9cfd4, 0xc4c7c9, 0xd0ccc2];
  const commRoofPalette = [0x4c5863, 0x5c646b, 0x625e57];
  const awningPalette = [0x355c7d, 0x7f392c, 0x3b6352, 0x556470, 0x8f5b34];

  // Bucket buildings into 900m x 900m spatial chunks
  const chunkMap = new Map();
  const getChunk = (wx, wy) => {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cy = Math.floor(wy / CHUNK_SIZE);
    const key = `${cx}_${cy}`;
    let ch = chunkMap.get(key);
    if (!ch) {
      ch = {
        key,
        cx,
        cy,
        buildings: [],
        poles: [],
        wires: [],
        center: null,
        radius: 500,
        lod1Grp: null,
        lod0Grp: null,
        lod0Built: false,
      };
      chunkMap.set(key, ch);
    }
    return ch;
  };

  for (let bi = 0; bi < data.buildings.length; bi++) {
    const [pts, h, kind] = data.buildings[bi];
    if (!pts || pts.length < 6) continue;
    const n = pts.length >> 1;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; }
    cx /= n; cy /= n;
    if (excludeBuilding && excludeBuilding(cx, cy)) continue;
    getChunk(cx, cy).buildings.push({ bi, pts, h, kind, cx, cy });
  }

  // Extract roadside utility poles (`CotDien`) + catenary wires along OSM village/collector roads
  const poleSpacing = 58.0;
  for (const [pts, w, cls] of (data.roads || [])) {
    if (!pts || pts.length < 4) continue;
    const n = pts.length >> 1;
    // Place poles along cls >= 2 (district/collector) & 35% of longer local roads for natural village silhouettes
    let totLen = 0;
    for (let i = 1; i < n; i++) totLen += Math.hypot(pts[i * 2] - pts[(i - 1) * 2], pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]);
    if (cls < 2 && totLen < 120) continue;
    let acc = 0;
    let nextP = 24;
    let prevPoleTop = null;
    for (let i = 1; i < n; i++) {
      const x0 = pts[(i - 1) * 2], y0 = pts[(i - 1) * 2 + 1];
      const x1 = pts[i * 2], y1 = pts[i * 2 + 1];
      const segL = Math.hypot(x1 - x0, y1 - y0);
      if (segL < 0.5) continue;
      const dx = (x1 - x0) / segL, dy = (y1 - y0) / segL;
      const nx = -dy, ny = dx;
      while (acc + segL >= nextP) {
        const t = (nextP - acc) / segL;
        const px = x0 + (x1 - x0) * t + nx * (w * 0.5 + 1.35);
        const py = y0 + (y1 - y0) * t + ny * (w * 0.5 + 1.35);
        if (!(excludeBuilding && excludeBuilding(px, py))) {
          const pz = getTerrainZ(px, py);
          const yaw = Math.atan2(dy, dx);
          const ch = getChunk(px, py);
          ch.poles.push({ wx: px, wy: py, z: pz, yaw });
          const curTop = V(px, py, pz + 9.2);
          if (prevPoleTop && prevPoleTop.distanceTo(curTop) < 95) {
            // Subtle sagging overhead power line between adjacent poles
            const mid = prevPoleTop.clone().lerp(curTop, 0.5);
            mid.y -= 0.95;
            ch.wires.push(prevPoleTop.x, prevPoleTop.y, prevPoleTop.z, mid.x, mid.y, mid.z);
            ch.wires.push(mid.x, mid.y, mid.z, curTop.x, curTop.y, curTop.z);
          }
          prevPoleTop = curTop;
        } else {
          prevPoleTop = null;
        }
        nextP += poleSpacing;
      }
      acc += segL;
    }
  }

  // Build lightweight LOD1 geometry immediately for every chunk (only rendered <= 5.6 km!)
  const chunks = [];
  for (const ch of chunkMap.values()) {
    const midWx = (ch.cx + 0.5) * CHUNK_SIZE;
    const midWy = (ch.cy + 0.5) * CHUNK_SIZE;
    const midZ = getTerrainZ(midWx, midWy);
    ch.center = V(midWx, midWy, midZ + 4);
    ch.radius = CHUNK_SIZE * 0.78;

    const lod1Grp = new THREE.Group();
    lod1Grp.name = `OSM_Chunk_${ch.key}`;
    lod1Grp.visible = false; // Hidden until camera comes within LOD1_MAX_DIST

    const bPos = [], bNorm = [], bCol = [], bRelH = [];
    const rPos = [], rNorm = [], rCol = [];
    ch._cachedObbs = [];

    for (let idx = 0; idx < ch.buildings.length; idx++) {
      const b = ch.buildings[idx];
      const { bi, pts, h, kind, cx, cy } = b;
      const n = pts.length >> 1;
      const r1 = hashB(bi, 1), r2 = hashB(bi, 2), r3 = hashB(bi, 3);
      const zGround = getTerrainZ(cx, cy);
      const footSink = 1.05;
      const bldgH = kind === 1 ? Math.max(5.5, h || 7.5) : Math.max(3.9, (h || 5.6) * (0.94 + r3 * 0.22));
      const zBase = zGround - footSink;
      const zTop = zGround + bldgH;

      const wHex = kind === 1 ? commWallPalette[bi % commWallPalette.length] : wallPalette[Math.floor(r1 * wallPalette.length)];
      const rHex = kind === 1 ? commRoofPalette[bi % commRoofPalette.length] : roofPalette[Math.floor(r2 * roofPalette.length)];
      const wallColor = tmpC.setHex(wHex).clone().multiplyScalar(0.88 + r3 * 0.20);
      const roofColor = tmpC.setHex(rHex).clone().multiplyScalar(0.86 + r1 * 0.24);
      const fasciaColor = roofColor.clone().multiplyScalar(0.60);
      const ridgeColor = roofColor.clone().multiplyScalar(0.80);

      const obb = computePolygonOBB(pts);
      obb.zGround = zGround;
      obb.bldgH = bldgH;
      obb.zTop = zTop;
      obb.r1 = r1; obb.r2 = r2; obb.r3 = r3;
      obb.kind = kind;
      obb.roofHex = rHex;
      obb.wallColor = wallColor;
      obb.roofColor = roofColor;
      obb.isFlat = (kind === 1) || (bldgH >= 8.2 && r2 > 0.35) || (bldgH >= 11.2);
      ch._cachedObbs.push(obb);

      // 1) Extrude real polygon footprint walls
      const baseV = [], topV = [];
      for (let i = 0; i < n; i++) {
        const vb = V(pts[i * 2], pts[i * 2 + 1], zBase);
        const vt = V(pts[i * 2], pts[i * 2 + 1], zTop);
        baseV.push([vb.x, vb.y, vb.z]);
        topV.push([vt.x, vt.y, vt.z]);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (obb.ccw) {
          pushQuad(bPos, bNorm, bCol, baseV[i], baseV[j], topV[j], topV[i], wallColor, bRelH, -footSink, -footSink, bldgH, bldgH);
        } else {
          pushQuad(bPos, bNorm, bCol, baseV[j], baseV[i], topV[i], topV[j], wallColor, bRelH, -footSink, -footSink, bldgH, bldgH);
        }
      }

      // 2) Authentic Roof Geometry (Gable 2-slope / Flat parapet / Hipped overhang)
      if (obb.isFlat) {
        // Recessed flat concrete slab + raised perimeter parapet walls
        const capZ = zTop + 0.12;
        const pC = V(cx, cy, capZ);
        const cPt = [pC.x, pC.y, pC.z];
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          if (obb.ccw) pushTri(rPos, rNorm, rCol, topV[i], topV[j], cPt, roofColor);
          else pushTri(rPos, rNorm, rCol, topV[j], topV[i], cPt, roofColor);
        }
        // Parapet rim
        const parH = 0.58;
        const parCol = wallColor.clone().multiplyScalar(0.92);
        const parTopV = [];
        for (let i = 0; i < n; i++) {
          const vt = V(pts[i * 2], pts[i * 2 + 1], zTop + parH);
          parTopV.push([vt.x, vt.y, vt.z]);
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          if (obb.ccw) pushQuad(bPos, bNorm, bCol, topV[i], topV[j], parTopV[j], parTopV[i], parCol, bRelH, bldgH, bldgH, bldgH + parH, bldgH + parH);
          else pushQuad(bPos, bNorm, bCol, topV[j], topV[i], parTopV[i], parTopV[j], parCol, bRelH, bldgH, bldgH, bldgH + parH, bldgH + parH);
        }
      } else if (obb.rectRatio >= 0.72 && obb.hu >= 1.6 && obb.hv >= 1.4 && obb.hv <= 9.0) {
        // TRUE 2-slope Vietnamese Gable Roof fitted to the house's OBB with overhanging eaves & triangular gable walls!
        const ovU = Math.min(0.45, obb.hu * 0.12);
        const ovV = Math.min(0.55, obb.hv * 0.18);
        const roofRise = Math.min(3.2, Math.max(1.25, obb.hv * (0.48 + r2 * 0.22)));
        const eaveZ = zTop - 0.14;
        const peakZ = zTop + roofRise;
        const pt = (u, v, z) => {
          const p = V(obb.ocx + obb.ux * u + obb.vx * v, obb.ocy + obb.uy * u + obb.vy * v, z);
          return [p.x, p.y, p.z];
        };
        // Ridge endpoints along U
        const rA = pt(-obb.hu - ovU, 0, peakZ);
        const rB = pt(obb.hu + ovU, 0, peakZ);
        // Eave corners
        const e00 = pt(-obb.hu - ovU, -obb.hv - ovV, eaveZ);
        const e10 = pt(obb.hu + ovU, -obb.hv - ovV, eaveZ);
        const e11 = pt(obb.hu + ovU, obb.hv + ovV, eaveZ);
        const e01 = pt(-obb.hu - ovU, obb.hv + ovV, eaveZ);
        // Two crisp roof slopes
        pushQuad(rPos, rNorm, rCol, e00, e10, rB, rA, roofColor);
        pushQuad(rPos, rNorm, rCol, e11, e01, rA, rB, roofColor);
        // Raised ridge cap bar
        const rHalfW = 0.18;
        pushQuad(
          rPos, rNorm, rCol,
          pt(-obb.hu - ovU, -rHalfW, peakZ + 0.08),
          pt(obb.hu + ovU, -rHalfW, peakZ + 0.08),
          pt(obb.hu + ovU, rHalfW, peakZ + 0.08),
          pt(-obb.hu - ovU, rHalfW, peakZ + 0.08),
          ridgeColor
        );
        // Fascia boards along eaves
        const fLo = eaveZ - 0.18;
        pushQuad(rPos, rNorm, rCol, pt(-obb.hu - ovU, -obb.hv - ovV, fLo), pt(obb.hu + ovU, -obb.hv - ovV, fLo), e10, e00, fasciaColor);
        pushQuad(rPos, rNorm, rCol, pt(obb.hu + ovU, obb.hv + ovV, fLo), pt(-obb.hu - ovU, obb.hv + ovV, fLo), e01, e11, fasciaColor);
        // Triangular gable end walls (fill space between zTop and ridge!)
        pushTri(bPos, bNorm, bCol, pt(-obb.hu, -obb.hv, zTop), pt(-obb.hu, obb.hv, zTop), pt(-obb.hu, 0, peakZ - 0.06), wallColor, bRelH, bldgH, bldgH, bldgH + roofRise);
        pushTri(bPos, bNorm, bCol, pt(obb.hu, obb.hv, zTop), pt(obb.hu, -obb.hv, zTop), pt(obb.hu, 0, peakZ - 0.06), wallColor, bRelH, bldgH, bldgH, bldgH + roofRise);
      } else {
        // Clean hipped / multi-facet roof with overhanging eaves & fascia skirt for L-shaped / wide footprints
        const eaveV = [], eaveLoV = [];
        const eaveZ = zTop - 0.14;
        const eaveLoZ = eaveZ - 0.18;
        for (let i = 0; i < n; i++) {
          const wx = pts[i * 2], wy = pts[i * 2 + 1];
          const dx = wx - cx, dy = wy - cy, dl = Math.hypot(dx, dy) || 1;
          const ov = Math.min(0.48, dl * 0.14);
          const ve = V(wx + (dx / dl) * ov, wy + (dy / dl) * ov, eaveZ);
          const vel = V(wx + (dx / dl) * ov, wy + (dy / dl) * ov, eaveLoZ);
          eaveV.push([ve.x, ve.y, ve.z]);
          eaveLoV.push([vel.x, vel.y, vel.z]);
        }
        const vc = V(cx, cy, zTop + Math.min(2.6, 1.05 + r2 * 0.95));
        const pC = [vc.x, vc.y, vc.z];
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          if (obb.ccw) {
            pushTri(rPos, rNorm, rCol, eaveV[i], eaveV[j], pC, roofColor);
            pushQuad(rPos, rNorm, rCol, eaveLoV[i], eaveLoV[j], eaveV[j], eaveV[i], fasciaColor);
          } else {
            pushTri(rPos, rNorm, rCol, eaveV[j], eaveV[i], pC, roofColor);
            pushQuad(rPos, rNorm, rCol, eaveLoV[j], eaveLoV[i], eaveV[i], eaveV[j], fasciaColor);
          }
        }
      }
    }

    if (bPos.length) {
      const gW = new THREE.BufferGeometry();
      gW.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
      gW.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
      gW.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
      gW.setAttribute('aRelH', new THREE.Float32BufferAttribute(bRelH, 1));
      const mW = new THREE.Mesh(gW, mats.matWall);
      mW.receiveShadow = true;
      ch._wallMesh = mW;
      lod1Grp.add(mW);
    }
    if (rPos.length) {
      const gR = new THREE.BufferGeometry();
      gR.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
      gR.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3));
      gR.setAttribute('color', new THREE.Float32BufferAttribute(rCol, 3));
      const mR = new THREE.Mesh(gR, mats.matRoof);
      mR.receiveShadow = true;
      ch._roofMesh = mR;
      lod1Grp.add(mR);
    }
    ch.lod1Grp = lod1Grp;
    grp.add(lod1Grp);
    chunks.push(ch);
  }

  // Lazy LOD0 builder for close-up inspection (< 960m):
  // Architectural micro-details (balconies, corrugated awnings, tum sân thượng, inox water tanks, solar heaters)
  // + real 3D Vietnamese botanical trees & bougainvillea shrubs + roadside concrete utility poles & sagging wires!
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), yAx = new THREE.Vector3(0, 1, 0);
  const inoxCol = new THREE.Color(0xcfd8df);
  const frameDark = new THREE.Color(0x3a4048);
  const solarCol = new THREE.Color(0x1e3552);

  function buildChunkLod0(ch) {
    if (ch.lod0Built) return;
    ch.lod0Built = true;
    const dGrp = new THREE.Group();
    dGrp.name = `OSM_Detail_${ch.key}`;

    const dwPos = [], dwNorm = [], dwCol = [], dwRelH = []; // walls / concrete details
    const drPos = [], drNorm = [], drCol = [];              // awnings / sloped covers
    const dmPos = [], dmNorm = [], dmCol = [];              // stainless steel tanks / railings / solar heaters

    const floraBuckets = {
      DuaXiem: [],
      CauVua: [],
      HoaGiay: [],
      BangLang: [],
      PhuongVi: [],
      BangDaiLoan: [],
      XaCu: [],
      HangRao: [],
    };

    const obbs = ch._cachedObbs || [];
    for (let i = 0; i < obbs.length; i++) {
      const obb = obbs[i];
      const { r1, r2, r3, bldgH, zTop, zGround, hu, hv, wallColor } = obb;
      if (hu < 1.8 || hv < 1.5) continue;

      const sideSign = r1 > 0.5 ? 1 : -1;
      const vFront = sideSign * hv;

      // 1) Ground-floor corrugated metal street awning ("mái hiên tôn") on ~62% of homes/shophouses
      if (obb.kind === 0 && r2 > 0.34 && hu >= 2.2) {
        const awCol = tmpC.setHex(awningPalette[Math.floor(r3 * awningPalette.length)]).clone();
        const awLen = Math.min(hu * 0.85, 5.2);
        const awOffU = (r1 - 0.5) * Math.max(0, hu - awLen) * 0.6;
        const awZ = zGround + Math.min(3.05, bldgH * 0.68);
        const vOut = vFront + sideSign * 1.45;
        pushObbSlope(
          drPos, drNorm, drCol, obb, V,
          awOffU - awLen, awOffU + awLen,
          sideSign > 0 ? vFront : vOut,
          sideSign > 0 ? vOut : vFront,
          sideSign > 0 ? awZ : awZ - 0.42,
          sideSign > 0 ? awZ - 0.42 : awZ,
          awCol, 0.06
        );
      }

      // 2) Cantilevered concrete balcony + metal railing on 2+ story houses (h >= 6.8m)
      if (bldgH >= 6.8 && hu >= 2.3) {
        const nFloors = Math.min(3, Math.floor((bldgH - 1.2) / 3.15));
        for (let fl = 1; fl <= nFloors; fl++) {
          const zF = zGround + fl * 3.15;
          if (zF > zTop - 1.5) continue;
          const bLen = Math.min(hu * 0.65, 3.8);
          const vOut = vFront + sideSign * 0.95;
          const vA = sideSign > 0 ? vFront : vOut;
          const vB = sideSign > 0 ? vOut : vFront;
          pushObbBox(dwPos, dwNorm, dwCol, obb, V, -bLen, bLen, vA, vB, zF - 0.14, zF + 0.06, wallColor, dwRelH, fl * 3.15, fl * 3.15);
          // Railing top bar
          const rV = sideSign > 0 ? vOut - 0.08 : vOut + 0.08;
          pushObbBox(dmPos, dmNorm, dmCol, obb, V, -bLen, bLen, rV - 0.06, rV + 0.06, zF + 0.88, zF + 0.96, frameDark);
        }
      }

      // 3) Modern flat-roof rooftop penthouse ("tum sân thượng"), inox water tank & solar heater
      if (obb.isFlat) {
        if (hu >= 3.2 && hv >= 2.4 && r3 > 0.30) {
          const tU = Math.min(hu * 0.42, 2.8);
          const tV = Math.min(hv * 0.48, 2.2);
          const uShift = (r1 - 0.5) * (hu - tU) * 0.9;
          const tumCol = wallColor.clone().multiplyScalar(0.95);
          pushObbBox(dwPos, dwNorm, dwCol, obb, V, uShift - tU, uShift + tU, -tV, tV, zTop, zTop + 2.45, tumCol, dwRelH, bldgH, bldgH + 2.45);
          // Tum overhang cap
          pushObbBox(drPos, drNorm, drCol, obb, V, uShift - tU - 0.3, uShift + tU + 0.3, -tV - 0.3, tV + 0.3, zTop + 2.45, zTop + 2.62, obb.roofColor);
        }
        // Horizontal stainless steel water tank ("bồn nước inox Sơn Hà") on steel frame
        if (r2 > 0.25) {
          const tu = (r3 - 0.5) * hu * 0.6;
          const tv = (r1 - 0.5) * hv * 0.55;
          pushObbBox(dmPos, dmNorm, dmCol, obb, V, tu - 0.48, tu + 0.48, tv - 0.48, tv + 0.48, zTop + 0.05, zTop + 0.95, frameDark);
          pushObbBox(dmPos, dmNorm, dmCol, obb, V, tu - 0.92, tu + 0.92, tv - 0.46, tv + 0.46, zTop + 0.95, zTop + 1.82, inoxCol);
        }
        // Angled solar water heater panel
        if (r1 > 0.52 && hu >= 2.8) {
          const su = (r2 - 0.5) * hu * 0.55;
          const sv = (r3 - 0.5) * hv * 0.5;
          pushObbSlope(dmPos, dmNorm, dmCol, obb, V, su - 0.85, su + 0.85, sv - 0.72, sv + 0.72, zTop + 0.45, zTop + 1.15, solarCol, 0.08);
        }
      }

      // 4) Authentic 3D Vietnamese flora around yards & porches (from viet_flora_props.bin!)
      if (floraGeos && obb.kind === 0) {
        // Bougainvillea ("hoa giấy") vibrant magenta shrub right beside front corner of ~26% of village houses
        if (r3 > 0.74) {
          const fx = obb.ocx + obb.ux * (hu * 0.72) + obb.vx * (vFront + sideSign * 1.65);
          const fy = obb.ocy + obb.uy * (hu * 0.72) + obb.vy * (vFront + sideSign * 1.65);
          floraBuckets.HoaGiay.push([fx, fy, getTerrainZ(fx, fy) - 0.08, 0.78 + r1 * 0.45, r2 * Math.PI * 2]);
        }
        // Courtyard shade tree / palm tucked slightly behind or beside ~40% of rural houses
        if (r1 > 0.60) {
          const sideT = r2 > 0.5 ? 1 : -1;
          const tx = obb.ocx + obb.ux * (sideT * (hu + 2.8 + r3 * 2.2)) - obb.vx * (sideSign * (hv * 0.3));
          const ty = obb.ocy + obb.uy * (sideT * (hu + 2.8 + r3 * 2.2)) - obb.vy * (sideSign * (hv * 0.3));
          if (!(excludeBuilding && excludeBuilding(tx, ty))) {
            const tz = getTerrainZ(tx, ty) - 0.12;
            const yaw = r3 * Math.PI * 2;
            const scMul = 0.72 + r2 * 0.42;
            if (r3 < 0.24) floraBuckets.DuaXiem.push([tx, ty, tz, scMul, yaw]);
            else if (r3 < 0.38) floraBuckets.CauVua.push([tx, ty, tz, scMul * 0.85, yaw]);
            else if (r3 < 0.52) floraBuckets.BangLang.push([tx, ty, tz, scMul * 0.9, yaw]);
            else if (r3 < 0.62) floraBuckets.PhuongVi.push([tx, ty, tz, scMul * 0.85, yaw]);
            else if (r3 < 0.82) floraBuckets.BangDaiLoan.push([tx, ty, tz, scMul * 0.82, yaw]);
            else floraBuckets.XaCu.push([tx, ty, tz, scMul * 0.72, yaw]);
          }
        }
        // Trimmed front hedge accent on larger rural plots (~22%)
        if (r2 > 0.78 && hu >= 3.2) {
          const hx = obb.ocx - obb.ux * (hu * 0.45) + obb.vx * (vFront + sideSign * 2.2);
          const hy = obb.ocy - obb.uy * (hu * 0.45) + obb.vy * (vFront + sideSign * 2.2);
          floraBuckets.HangRao.push([hx, hy, getTerrainZ(hx, hy) - 0.05, 1.35 + r1 * 0.8, Math.atan2(obb.uy, obb.ux)]);
        }
      }
    }

    if (dwPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(dwPos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(dwNorm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(dwCol, 3));
      g.setAttribute('aRelH', new THREE.Float32BufferAttribute(dwRelH, 1));
      const m = new THREE.Mesh(g, mats.matWall);
      m.castShadow = true; m.receiveShadow = true;
      dGrp.add(m);
    }
    if (drPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(drPos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(drNorm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(drCol, 3));
      const m = new THREE.Mesh(g, mats.matRoof);
      m.castShadow = true; m.receiveShadow = true;
      dGrp.add(m);
    }
    if (dmPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(dmPos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(dmNorm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(dmCol, 3));
      const m = new THREE.Mesh(g, mats.matMetal);
      m.castShadow = true; m.receiveShadow = true;
      dGrp.add(m);
    }

    if (floraGeos) {
      for (const [spName, list] of Object.entries(floraBuckets)) {
        if (!list.length || !floraGeos[spName]) continue;
        const im = new THREE.InstancedMesh(floraGeos[spName], mats.matFlora, list.length);
        im.castShadow = true;
        im.receiveShadow = true;
        for (let i = 0; i < list.length; i++) {
          const [wx, wy, wz, s, yaw] = list[i];
          q.setFromAxisAngle(yAx, yaw);
          sc.set(spName === 'HangRao' ? s * 1.4 : s, spName === 'HangRao' ? 1.0 : s, s);
          m4.compose(V(wx, wy, wz), q, sc);
          im.setMatrixAt(i, m4);
        }
        im.instanceMatrix.needsUpdate = true;
        dGrp.add(im);
      }
      if (ch.poles.length && floraGeos.CotDien) {
        const imP = new THREE.InstancedMesh(floraGeos.CotDien, mats.matPole, ch.poles.length);
        imP.castShadow = true;
        imP.receiveShadow = true;
        for (let i = 0; i < ch.poles.length; i++) {
          const p = ch.poles[i];
          q.setFromAxisAngle(yAx, p.yaw);
          sc.set(1, 1, 1);
          m4.compose(V(p.wx, p.wy, p.z - 0.15), q, sc);
          imP.setMatrixAt(i, m4);
        }
        imP.instanceMatrix.needsUpdate = true;
        dGrp.add(imP);
      }
      if (ch.wires.length) {
        const wg = new THREE.BufferGeometry();
        wg.setAttribute('position', new THREE.Float32BufferAttribute(ch.wires, 3));
        dGrp.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.65 })));
      }
    }

    ch.lod0Grp = dGrp;
    ch.lod1Grp.add(dGrp);
  }

  // 2. Existing Roads (ribbon strips draped cleanly with slab joints, shoulders & dashed centerlines)
  const rdPos = [], rdCol = [], rdUv = [];
  for (const [pts, w, cls] of (data.roads || [])) {
    if (!pts || pts.length < 4) continue;
    const n = pts.length >> 1;
    const hw = w * 0.5;
    const colHex = cls >= 3 ? 0x3b4252 : (cls === 2 ? 0x525b68 : 0xa3a296);
    tmpC.setHex(colHex);
    const zLift = cls >= 3 ? 0.56 : (cls === 2 ? 0.44 : 0.32);
    let dist = 0;
    let prevL = null, prevR = null, prevU = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      const nx = -dy, ny = dx;
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      if (i > 0) dist += Math.hypot(wx - pts[(i - 1) * 2], wy - pts[(i - 1) * 2 + 1]);
      const pL = V(wx + nx * hw, wy + ny * hw, getTerrainZ(wx + nx * hw, wy + ny * hw) + zLift);
      const pR = V(wx - nx * hw, wy - ny * hw, getTerrainZ(wx - nx * hw, wy - ny * hw) + zLift);
      if (prevL) {
        const u1 = dist * 0.14;
        rdPos.push(
          prevL.x, prevL.y, prevL.z, prevR.x, prevR.y, prevR.z, pL.x, pL.y, pL.z,
          prevR.x, prevR.y, prevR.z, pR.x, pR.y, pR.z, pL.x, pL.y, pL.z
        );
        rdUv.push(0, prevU, 1, prevU, 0, u1, 1, prevU, 1, u1, 0, u1);
        for (let k = 0; k < 6; k++) rdCol.push(tmpC.r, tmpC.g, tmpC.b);
        prevU = u1;
      }
      prevL = pL; prevR = pR;
    }
  }
  if (rdPos.length) {
    const gRd = new THREE.BufferGeometry();
    gRd.setAttribute('position', new THREE.Float32BufferAttribute(rdPos, 3));
    gRd.setAttribute('uv', new THREE.Float32BufferAttribute(rdUv, 2));
    gRd.setAttribute('color', new THREE.Float32BufferAttribute(rdCol, 3));
    gRd.computeVertexNormals();
    const mRd = new THREE.Mesh(gRd, mats.matRoad);
    mRd.receiveShadow = true;
    grp.add(mRd);
  }

  // 3. Existing Waterways (rivers, canals, streams) & Lakes/Ponds with realistic Mekong/Central VN greenish-brown sheen
  const wtPos = [];
  for (const [pts, w] of (data.waterways || [])) {
    if (!pts || pts.length < 4) continue;
    const n = pts.length >> 1;
    const hw = w * 0.5;
    let prevL = null, prevR = null;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const nx = -dy, ny = dx;
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      const zW = getTerrainZ(wx, wy) + 0.22;
      const pL = V(wx + nx * hw, wy + ny * hw, zW);
      const pR = V(wx - nx * hw, wy - ny * hw, zW);
      if (prevL) {
        wtPos.push(
          prevL.x, prevL.y, prevL.z, prevR.x, prevR.y, prevR.z, pL.x, pL.y, pL.z,
          prevR.x, prevR.y, prevR.z, pR.x, pR.y, pR.z, pL.x, pL.y, pL.z
        );
      }
      prevL = pL; prevR = pR;
    }
  }
  for (const pts of (data.lakes || [])) {
    if (!pts || pts.length < 6) continue;
    const n = pts.length >> 1;
    const shape = new THREE.Shape();
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      cx += wx; cy += wy;
      if (i === 0) shape.moveTo(wx, wy); else shape.lineTo(wx, wy);
    }
    shape.closePath();
    cx /= n; cy /= n;
    const zW = getTerrainZ(cx, cy) + 0.25;
    const sg = new THREE.ShapeGeometry(shape);
    const pa = sg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const v = V(pa.getX(i), pa.getY(i), zW);
      pa.setXYZ(i, v.x, v.y, v.z);
    }
    pa.needsUpdate = true;
    const posArr = sg.index ? sg.toNonIndexed().attributes.position.array : pa.array;
    for (let i = 0; i < posArr.length; i++) wtPos.push(posArr[i]);
    sg.dispose();
  }
  if (wtPos.length) {
    const gW = new THREE.BufferGeometry();
    gW.setAttribute('position', new THREE.Float32BufferAttribute(wtPos, 3));
    gW.computeVertexNormals();
    const mW = new THREE.Mesh(gW, new THREE.MeshStandardMaterial({
      color: 0x2f5f5e,
      emissive: 0x102f33,
      emissiveIntensity: 0.08,
      roughness: 0.14,
      metalness: 0.68,
      transparent: true,
      opacity: 0.90,
      side: THREE.DoubleSide,
    }));
    grp.add(mW);
  }

  // Per-frame spatial LOD update (super fast: only ~70 chunk sphere checks per frame!)
  function update(cameraPos, targetPos, camDist) {
    if (!grp.visible) return;
    let builtThisFrame = 0;
    const lod1Cutoff = camDist > 16000 ? 4000 : LOD1_MAX_DIST;
    const wantShadows = camDist < 1950;

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const dTarget = Math.max(0, ch.center.distanceTo(targetPos) - ch.radius);
      const dCam = Math.max(0, ch.center.distanceTo(cameraPos) - ch.radius);
      const d = Math.min(dTarget, dCam);

      if (d > lod1Cutoff) {
        ch.lod1Grp.visible = false;
        continue;
      }
      ch.lod1Grp.visible = true;

      const castSh = wantShadows && dTarget < SHADOW_MAX_DIST;
      if (ch._wallMesh) ch._wallMesh.castShadow = castSh;
      if (ch._roofMesh) ch._roofMesh.castShadow = castSh;

      const wantLod0 = camDist < 1650 && dTarget < LOD0_MAX_DIST;
      if (wantLod0 && !ch.lod0Built && builtThisFrame < 2) {
        buildChunkLod0(ch);
        builtThisFrame++;
      }
      if (ch.lod0Grp) ch.lod0Grp.visible = wantLod0;
    }
  }

  targetGroup.add(grp);
  console.info(
    '[OSM Multi-LOD]', data.buildings.length, 'buildings in', chunks.length, 'spatial chunks,',
    (data.roads || []).length, 'roads,', floraGeos ? Object.keys(floraGeos).length + ' real 3D flora/pole props' : 'no flora pack'
  );
  const api = { group: grp, data, update };
  if (onReady) onReady(grp, data, api);
  return api;
}
