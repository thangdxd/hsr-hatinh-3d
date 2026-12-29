import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pickArr = (arr, t) => arr[Math.min(arr.length - 1, Math.floor(clamp(t, 0, 0.9999) * arr.length))];

// Deterministic pseudo-random from instance traits (matching test.html)
const hashTrait = (item, salt) => {
  const f = Math.sin((item.tint || 0.3) * 127.1 + (item.rider || 0.5) * 311.7 + (item.pair || 0.2) * 47.3 + salt * 74.7) * 43758.5453;
  return f - Math.floor(f);
};

const toRgbArr = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// Authentic Vietnamese vehicle & rider palettes (from test.html)
const APP_UNIFORMS = [
  { ao: 697936, tay: 697936, mu: 697936 },     // Grab green
  { ao: 16106496, tay: 1844278, mu: 16106496 }, // Be yellow / navy
  { ao: 570292, tay: 425094, mu: 570292 },     // Xanh SM teal
  { ao: 15620644, tay: 2764083, mu: 15620644 }, // ShopeeFood orange
  { ao: 697936, tay: 1316378, mu: 697936 },
];
const TAXI_STYLES = [
  { son: 888649, chu: 16777215, kieu: 1, den: 16777215 },   // Xanh SM cyan
  { son: 16053747, chu: 888649, kieu: 2, den: 8315023 },   // Mai Linh / white+cyan
  { son: 1026472, chu: 16777215, kieu: 1, den: 16777215 },  // Mai Linh green
  { son: 15974162, chu: 1513756, kieu: 2, den: 16769914 }, // Taxi yellow
  { son: 16053747, chu: 12720672, kieu: 1, den: 16777215 },
  { son: 16053747, chu: 1856932, kieu: 2, den: 16777215 },
];
const BUS_STYLES = [{ son: 6928430 }, { son: 15772438 }, { son: 12985643 }, { son: 2780596 }];
const VAN_STYLES = [
  { son: 16053747, chu: 14833695 },
  { son: 16053747, chu: 888649 },
  { son: 16053747, chu: 12720672 },
  { son: 15772438, chu: 1513756 },
  { son: 16053747, chu: 1856932 },
];
const JACKET_F = [15251396, 12177382, 15788760, 9415113, 13215687, 10336410, 7176091, 14258063];
const JACKET_M = [2303531, 2898514, 5922648, 3882821, 6969925, 8159622];
const MASK_PAL = [15659506, 12573162, 2500910, 15320012, 10467785];

const CAR_PAL   = [15921904, 15921904, 15330026, 11843771, 9278102, 4869714, 1776928, 1776928, 8131608, 10820895, 1914199, 2311534, 5917244, 3100479].map((c) => new THREE.Color(c));
const BIKE_PAL  = [1447963, 1447963, 15263972, 15263972, 9377049, 11739167, 2047859, 5988711, 10467251, 7035461].map((c) => new THREE.Color(c));
const HELM_PAL  = [15329766, 1842464, 1842464, 10230559, 2574982, 13082938, 8159622, 13994656].map((c) => new THREE.Color(c));
const TRUCK_PAL = [15921904, 2843560, 2843560, 10231583, 4160074, 14211542].map((c) => new THREE.Color(c));
const COACH_PAL = [15921904, 15921904, 14211542, 2843560, 10231583, 4160074, 14263361].map((c) => new THREE.Color(c));

const BODY_THAN = {
  hatchback: [-0.05, 2.35, 0.2, 1.7],
  sedan: [0.05, 2.35, 0.2, 1.7],
  bay: [0, 2.4, 0.25, 1.75],
  hang: [-0.75, 2.2, 0.45, 2.25],
  buyt: [0, 5.6, 0.25, 2.35],
};

function getRiderGarment(item, isCity, isFemale) {
  const app = hashTrait(item, 1) < (isCity ? 0.34 : 0.14) ? pickArr(APP_UNIFORMS, hashTrait(item, 2)) : null;
  const hasPair = (item.pair || 0.5) < 0.28;
  if (app) {
    return {
      app: true,
      box: !hasPair && hashTrait(item, 3) < 0.62,
      ao: app.ao,
      tay: app.tay,
      band: 1,
      face: hashTrait(item, 4) < 0.4 ? pickArr(MASK_PAL, hashTrait(item, 5)) : null,
      hat: app.mu,
      hat2: app.mu,
    };
  }
  const hasJacket = hashTrait(item, 6) < (isFemale ? 0.62 : 0.4);
  const jacket = hasJacket ? pickArr(isFemale ? JACKET_F : JACKET_M, hashTrait(item, 7)) : null;
  return {
    app: false,
    box: false,
    ao: jacket,
    tay: jacket,
    band: 0,
    face: hashTrait(item, 4) < (isFemale ? 0.62 : 0.25) ? pickArr(MASK_PAL, hashTrait(item, 5)) : null,
    hat: null,
    hat2: null,
  };
}

function getVehicleBrand(item, carId, isCity) {
  if (carId === 'buyt') return { ...pickArr(BUS_STYLES, hashTrait(item, 2)), chu: 16251126, kieu: 3, den: null };
  if (carId === 'hang') return hashTrait(item, 1) < 0.75 ? { ...pickArr(VAN_STYLES, hashTrait(item, 2)), kieu: 4, den: null } : null;
  if (['hatchback', 'sedan', 'bay'].includes(carId) && hashTrait(item, 1) < (isCity ? 0.42 : 0.22)) {
    return { ...pickArr(TAXI_STYLES, hashTrait(item, 2)) };
  }
  return null;
}

const wantsNonLa = (id, tint) => ['nu1', 'nu2', 'nu3', 'nam1', 'nam3'].includes(id) && tint < 0.22;

const SIGN_SLICE = 192 / 1024;
function buildVehicleSignAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  const fnt = (w, sz) => `${w} ${sz}px "Segoe UI", Arial, "Helvetica Neue", sans-serif`;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = (str, x, y, sz, w = 800, maxW) => {
    g.font = fnt(w, sz);
    if (maxW) g.fillText(str, x, y, maxW);
    else g.fillText(str, x, y);
  };
  g.fillRect(40, 150, 944, 9);
  g.fillRect(40, 164, 944, 4);
  text('TAXI', 512, 118, 48);

  g.save();
  g.translate(0, 192);
  g.beginPath(); g.moveTo(150, 176); g.lineTo(330, 60); g.lineTo(420, 60); g.lineTo(240, 176); g.fill();
  g.beginPath(); g.moveTo(262, 176); g.lineTo(442, 60); g.lineTo(462, 60); g.lineTo(282, 176); g.fill();
  text('TAXI', 600, 116, 46);
  for (let a = 0; a < 24; a++) g.fillRect(330 + a * 22, 146 + (a % 2) * 10, 22, 10);
  g.restore();

  g.save();
  g.translate(0, 384);
  text('XE BUÝT', 652, 150, 30, 700);
  g.fillRect(292, 146, 190, 5);
  g.fillRect(292, 156, 130, 5);
  g.restore();

  g.save();
  g.translate(0, 576);
  text('GIAO HÀNG', 470, 84, 58, 800);
  g.fillRect(150, 126, 640, 12);
  g.fillRect(150, 144, 460, 6);
  g.restore();

  const plate = (a, b, fn) => {
    g.save();
    g.fillStyle = '#fff';
    g.fillRect(a * 1024 - 6, 0.77 * 1024 - 6, (b - a) * 1024 + 12, 0.21 * 1024 + 12);
    g.fillStyle = '#16181b';
    fn();
    g.restore();
  };
  plate(0.02, 0.48, () => {
    text('GIAO HÀNG', 256, 860, 78, 800, 440);
    text('NHANH, GỌN', 256, 940, 50, 600, 400);
  });
  plate(0.52, 0.98, () => text('TAXI', 768, 902, 170, 900, 430));
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 8, 8);
  return c;
}

// ============================================================================
// GLSL Shader Snippets (exact match to Three.js r170 Standard/Lambert/Depth)
// ============================================================================
const SHADER_DITHER = 'if ( vMo < 0.995 && fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) >= vMo ) discard;\n';
const injectMain = (src, head, body) => src.replace('void main() {', head + '\nvoid main() {\n' + body);

const BONE_DECL = `attribute vec4 aXuong;
attribute vec4 aNang;
attribute vec2 aDat;
varying float vMo;
uniform vec4 uQ;
uniform highp sampler2D uDang;
uniform vec2 uCo;
mat4 xuong( int x, int y ) {
  return transpose( mat4( texelFetch( uDang, ivec2( x, y ), 0 ), texelFetch( uDang, ivec2( x + 1, y ), 0 ), texelFetch( uDang, ivec2( x + 2, y ), 0 ), vec4( 0.0, 0.0, 0.0, 1.0 ) ) );
}`;

const BONE_BODY = `vMo = aDat.y;
float khung = fract( aDat.x ) * uCo.y;
int k0 = int( khung ), k1 = ( k0 + 1 ) % int( uCo.y );
float kt = fract( khung );
mat4 dang = mat4( 0.0 );
for ( int i = 0; i < 4; i ++ ) {
  if ( aNang[ i ] <= 0.0 ) continue;
  int x = int( aXuong[ i ] ) * 3;
  dang += aNang[ i ] * ( xuong( x, k0 ) * ( 1.0 - kt ) + xuong( x, k1 ) * kt );
}`;

const VEH_DECL = `attribute vec4 aMau;
attribute vec4 aBong;
attribute vec3 aSon;
attribute vec4 aHieu;
attribute vec2 aDat;
varying float vMo;
varying vec4 vHieu;
varying vec4 vVat;
uniform vec4 uQ;
uniform vec3 uTruc[ 4 ];`;

const VEH_BODY = `vMo = aDat.y;
int banh = int( aBong.z + 0.5 );
float gocLan = banh > 0 ? aDat.x / uTruc[ banh - 1 ].z : 0.0;
mat2 lan = mat2( cos( gocLan ), - sin( gocLan ), sin( gocLan ), cos( gocLan ) );
vHieu = aHieu;
vVat = vec4( position * uQ.w + uQ.xyz, normal.x );`;

const VEH_VERT = `vec3 transformed = position * uQ.w + uQ.xyz;
if ( banh > 0 ) transformed.yz = lan * ( transformed.yz - uTruc[ banh - 1 ].xy ) + uTruc[ banh - 1 ].xy;`;

const SIGN_FN = `uniform sampler2D uChu;
uniform vec4 uThan;
varying vec4 vHieu;
varying vec4 vVat;
float hieu() {
  if ( vHieu.a < 0.5 || abs( vVat.w ) < 0.72 ) return 0.0;
  vec2 q = vec2( 0.5 + sign( vVat.w ) * ( vVat.y - uThan.x ) / ( 2.0 * uThan.y ), ( uThan.w - vVat.z ) / ( uThan.w - uThan.z ) );
  if ( q.x < 0.01 || q.x > 0.99 || q.y < 0.02 || q.y > 0.98 ) return 0.0;
  return texture2D( uChu, vec2( q.x, ( vHieu.a - 1.0 + q.y ) * ${SIGN_SLICE.toFixed(5)} ) ).r;
}`;

const RIDER_FRAG_PARS = `uniform vec3 uMieng;
uniform float uNguc;
varying vec4 vAo;
varying vec4 vTay;
varying vec4 vKhau;
varying vec2 vPhan;
varying vec3 vVat;`;

const RIDER_FRAG_BODY = `if ( vAo.a > 0.5 && vMapUv.x < 0.6667 && vPhan.x > 0.02 ) {
  vec3 nen = textureLod( map, vMapUv, 5.0 ).rgb;
  float gan = clamp( dot( diffuseColor.rgb, vec3( 0.35, 0.5, 0.15 ) ) / max( dot( nen, vec3( 0.35, 0.5, 0.15 ) ), 0.015 ), 0.5, 1.45 );
  vec3 ao = mix( vAo.rgb, vTay.rgb, smoothstep( 0.4, 0.6, vPhan.y ) );
  ao = mix( ao, vec3( 0.72, 0.75, 0.74 ), vTay.a * smoothstep( 0.021, 0.017, abs( vVat.z - uNguc ) ) * smoothstep( 0.6, 0.4, vPhan.y ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, ao * ( 0.25 + 0.75 * gan ), smoothstep( 0.3, 0.6, vPhan.x ) );
}
if ( vKhau.a > 0.5 && vMapUv.x > 0.6667 && vMapUv.y < 0.5 ) {
  vec3 m = vVat - uMieng;
  float e = pow( abs( m.x ) / 0.082, 2.6 ) + pow( abs( m.z ) / 0.058, 2.6 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vKhau.rgb * ( 0.86 + 0.14 * smoothstep( -0.05, 0.05, m.z ) ), smoothstep( 1.08, 0.92, e ) * step( -0.095, m.y ) );
}`;

function createDepthMaterial(vtxPatch, uniforms, mapTex) {
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: mapTex ?? null,
    alphaTest: mapTex ? 0.4 : 0,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vtxPatch(shader.vertexShader);
    shader.fragmentShader = injectMain(shader.fragmentShader, 'varying float vMo;\n', SHADER_DITHER);
  };
  mat.customProgramCacheKey = () => 'ngx_dep_' + vtxPatch.key + (mapTex ? '_a' : '');
  return mat;
}

class InstancedPool {
  constructor(parent, geo, mat, depthMat, extraSpec, cap = 32) {
    this.parent = parent;
    this.geo = geo;
    this.mat = mat;
    this.depth = depthMat;
    this.extra = extraSpec;
    this.n = 0;
    this.cap = cap;
    this.at = {};
    this.mesh = null;
    this.make(cap);
  }

  make(cap) {
    const old = this.mesh;
    if (old) {
      this.parent.remove(old);
      old.geometry.dispose();
    }
    const bg = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(this.geo.att)) bg.setAttribute(k, a);
    bg.setIndex(this.geo.index);
    this.at = {};
    for (const [k, sz] of Object.entries(this.extra)) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * sz), sz);
      attr.setUsage(THREE.DynamicDrawUsage);
      if (old) attr.array.set(old.geometry.attributes[k].array);
      bg.setAttribute(k, attr);
      this.at[k] = attr;
    }
    const im = new THREE.InstancedMesh(bg, this.mat, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) im.instanceMatrix.array.set(old.instanceMatrix.array);
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.receiveShadow = true;
    if (this.depth) {
      im.castShadow = true;
      im.customDepthMaterial = this.depth;
    }
    this.cap = cap;
    this.mesh = im;
    this.parent.add(im);
  }

  add(mat4, extras) {
    if (this.n >= this.cap) this.make(this.cap * 2);
    mat4.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    for (const [k, vals] of Object.entries(extras)) {
      const attr = this.at[k];
      if (attr) attr.array.set(vals, this.n * attr.itemSize);
    }
    this.n++;
  }

  flush() {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n > 0) {
      m.instanceMatrix.needsUpdate = true;
      for (const a of Object.values(this.at)) a.needsUpdate = true;
    }
    this.n = 0;
  }
}

const calcScreenScale = (fovDeg, viewH) => Math.min(1, (Math.tan((fovDeg * Math.PI) / 360) / Math.tan(Math.PI / 6)) * 950 / Math.max(1, viewH));
const pickLod = (d) => (d < 22 ? 0 : d < 65 ? 1 : 2);

async function unpackNguoiXeGzipBytes(bytes) {
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const metaLen = new DataView(buf).getInt32(0, true);
  const d = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, metaLen)));
  return { d, base: 4 + metaLen, buf };
}

export async function unpackNguoiXeBase64(b64) {
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binStr.charCodeAt(i);
  return unpackNguoiXeGzipBytes(bytes);
}

export async function ensureNguoiXeBase64() {
  if (typeof window !== 'undefined' && window.__NGUOIXE_BIN_URL) {
    const res = await fetch(window.__NGUOIXE_BIN_URL);
    if (!res.ok) throw new Error('Failed to load crowd pack');
    const u8 = new Uint8Array(await res.arrayBuffer());
    const key = window.__PACK_KEY;
    if (key && key.length) {
      for (let i = 0; i < u8.length; i++) u8[i] ^= key[i % key.length];
    }
    return { __rawBytes: u8 };
  }
  const inlineEl = typeof document !== 'undefined' ? document.getElementById('nguoixe') : null;
  if (inlineEl && inlineEl.textContent && inlineEl.textContent.trim().length > 100) {
    return inlineEl.textContent.trim();
  }
  if (typeof window !== 'undefined' && window.__NGUOIXE_B64) {
    return window.__NGUOIXE_B64;
  }
  if (typeof document !== 'undefined') {
    await new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = './data/nguoixe_pack.js';
      sc.async = true;
      sc.onload = resolve;
      sc.onerror = () => reject(new Error('Failed to load ./data/nguoixe_pack.js'));
      document.head.appendChild(sc);
    });
    if (window.__NGUOIXE_B64) return window.__NGUOIXE_B64;
  }
  throw new Error('NguoiXe binary pack not found');
}

export class NguoiXeEngine {
  static async create(parentGroup, payload, anisotropy = 8) {
    const raw = payload && payload.__rawBytes
      ? await unpackNguoiXeGzipBytes(payload.__rawBytes)
      : await unpackNguoiXeBase64(payload);
    const eng = new NguoiXeEngine();
    await eng.build(parentGroup, raw, anisotropy);
    return eng;
  }

  async build(parentGroup, { d, base, buf }, anisotropy) {
    this.d = d;
    this.group = new THREE.Group();
    this.walkers = new THREE.Group();
    this.traffic = new THREE.Group();
    this.group.add(this.walkers, this.traffic);
    parentGroup.add(this.group);

    this.sets = [];
    this.shiny = [];

    const arr = (this.arr = (TypedArr, seg) => new TypedArr(buf, base + seg[0], seg[1]));
    const decodeWebp = async (seg) => createImageBitmap(new Blob([arr(Uint8Array, seg)], { type: 'image/webp' }));
    const rasterAlpha = async (seg, w, h) => {
      const bmp = await decodeWebp(seg);
      const cv = document.createElement('canvas');
      cv.width = w ?? bmp.width;
      cv.height = h ?? bmp.height;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      return ctx.getImageData(0, 0, cv.width, cv.height);
    };
    const cfgTex = (tex, isSrgb) => {
      tex.flipY = false;
      tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
      return tex;
    };
    const texCache = new Map();
    const loadTex = (seg, isSrgb = true) => {
      const k = seg[0];
      if (!texCache.has(k)) {
        texCache.set(k, decodeWebp(seg).then((bmp) => cfgTex(new THREE.Texture(bmp), isSrgb)));
      }
      return texCache.get(k);
    };
    const loadPersonTex = async (p) => {
      if (!p.a) return loadTex(p.img);
      const colData = await rasterAlpha(p.img);
      const w = colData.width, h = colData.height, halfH = h / 2;
      const alphaData = await rasterAlpha(p.a, halfH, halfH);
      for (let y = 0; y < halfH; y++) {
        for (let x = 0; x < halfH; x++) {
          colData.data[((y + halfH) * w + x + w - halfH) * 4 + 3] = alphaData.data[(y * halfH + x) * 4];
        }
      }
      return cfgTex(new THREE.DataTexture(new Uint8Array(colData.data.buffer), w, h, THREE.RGBAFormat), true);
    };

    const makeGeo = (m, lodIdx, extraNames) => {
      if (!m.att) {
        m.att = {
          position: new THREE.BufferAttribute(arr(Int16Array, m.p), 4),
          normal: new THREE.BufferAttribute(arr(Int8Array, m.n), 4, true),
          uv: new THREE.BufferAttribute(arr(Uint16Array, m.uv), 2, true),
          [extraNames[0]]: new THREE.BufferAttribute(arr(Uint8Array, m.x), 4, extraNames[2]),
          [extraNames[1]]: new THREE.BufferAttribute(arr(Uint8Array, m.y), 4, extraNames[3]),
        };
      }
      return {
        att: m.att,
        index: new THREE.BufferAttribute(arr(Uint16Array, m.i[Math.min(lodIdx, m.i.length - 1)]), 1),
      };
    };

    const regPools = (count, factory) => Array.from({ length: count }, (_, i) => {
      const p = factory(i);
      this.sets.push(p);
      return p;
    });

    // 1. Decode 11 Skeletal People Textures & Build 3-LOD Pools
    this.photos = await Promise.all(d.people.map(loadPersonTex));
    this.people = d.people.map((m, idx) => {
      const texW = d.bones * 3;
      const animTex = new THREE.DataTexture(arr(Float32Array, m.anim), texW, d.frames, THREE.RGBAFormat, THREE.FloatType);
      animTex.needsUpdate = true;
      const uniforms = {
        uQ: { value: new THREE.Vector4(...m.c, m.q) },
        uDang: { value: animTex },
        uCo: { value: new THREE.Vector2(d.bones, d.frames) },
      };
      const photoTex = this.photos[idx];
      const vtxPatch = (src) => injectMain(src, BONE_DECL, BONE_BODY)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mat3( dang ) * normal );\n')
        .replace('#include <begin_vertex>', 'vec3 transformed = ( dang * vec4( position * uQ.w + uQ.xyz, 1.0 ) ).xyz;\n');
      vtxPatch.key = 'nguoi';

      const mat = new THREE.MeshLambertMaterial({ map: photoTex, side: THREE.DoubleSide, alphaTest: m.a ? 0.4 : 0 });
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = vtxPatch(shader.vertexShader);
        shader.fragmentShader = injectMain(shader.fragmentShader, 'varying float vMo;\n', SHADER_DITHER);
      };
      mat.customProgramCacheKey = () => 'ngx_nguoi';
      const depth = createDepthMaterial(vtxPatch, uniforms, m.a ? photoTex : null);
      return regPools(3, (lodIdx) => new InstancedPool(this.walkers, makeGeo(m, lodIdx, ['aXuong', 'aNang', false, true]), mat, depth, { aDat: 2 }, 16));
    });

    this.dem = { value: 0 };
    this.city = true;
    const signCanvas = buildVehicleSignAtlas();
    const signTex = cfgTex(new THREE.CanvasTexture(signCanvas), false);
    this.chu = signTex;

    // 2. Build Vehicle Shader Material Factory
    const buildVehMat = (m, axles, opt = {}) => {
      const uAxles = Array.from({ length: 4 }, (_, i) => new THREE.Vector3(...(axles[i] ?? [0, 0, 1])));
      const uniforms = {
        uQ: { value: new THREE.Vector4(...m.c, m.q) },
        uTruc: { value: uAxles },
        uChu: { value: signTex },
        uThan: { value: new THREE.Vector4(...(opt.than ?? [0, 1, 0, 1])) },
        uDem: this.dem,
        ...(opt.mask ? { uSonKinh: { value: opt.mask } } : {}),
      };
      const vtxPatch = (src) => injectMain(
        src,
        VEH_DECL + (opt.map ? '' : '\nvarying vec4 vMau;\nvarying vec2 vBong;\n') + (opt.sign ? 'varying vec2 vChu;\n' : '') + 'varying vec3 vSon;\n',
        VEH_BODY + '\nvSon = aSon;\n' + (opt.map ? '' : 'vMau = aMau;\nvBong = aBong.xy / 255.0;\n') + (opt.sign ? 'vChu = uv;\n' : '')
      )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;\nif ( banh > 0 ) objectNormal.yz = lan * objectNormal.yz;\n')
        .replace('#include <begin_vertex>', VEH_VERT);
      vtxPatch.key = 'xe' + (opt.map ? (opt.mask ? 2 : 1) : opt.sign ? 3 : 0);

      const mat = new THREE.MeshStandardMaterial({ map: opt.map ?? null, side: opt.map ? THREE.FrontSide : THREE.DoubleSide });
      this.shiny.push(mat);
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = vtxPatch(shader.vertexShader);
        const colorBlock = opt.map
          ? (opt.mask
            ? `vec3 son = texture2D( uSonKinh, vMapUv ).rgb;
diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vSon, vHieu.rgb, hieu() ), son.r );
float bongNham = mix( mix( 0.62, 0.3, son.r ), 0.05, son.g ), bongKim = mix( 0.0, 0.35, son.g );`
            : 'float bongNham = 0.5, bongKim = 0.1;')
          : (opt.sign
            ? `diffuseColor.rgb = vMau.rgb * vMau.rgb * mix( vec3( 1.0 ), vSon, vMau.a ) * texture2D( uChu, vChu ).r;
float bongNham = vBong.x, bongKim = vBong.y;`
            : `diffuseColor.rgb = vMau.rgb * vMau.rgb * mix( vec3( 1.0 ), vSon, vMau.a );
if ( vBong.x > 0.25 && vMau.g > 0.8 ) diffuseColor.rgb = mix( diffuseColor.rgb, vHieu.rgb, hieu() );
float bongNham = vBong.x, bongKim = vBong.y;`);

        shader.fragmentShader = injectMain(
          shader.fragmentShader,
          `varying float vMo;\nvarying vec3 vSon;\nuniform float uDem;\n${opt.sign ? 'varying vec2 vChu;\n' : ''}${SIGN_FN}\n${opt.map ? 'uniform sampler2D uSonKinh;\n' : 'varying vec4 vMau;\nvarying vec2 vBong;\n'}`,
          SHADER_DITHER
        )
          .replace('#include <color_fragment>', colorBlock)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bongNham;\n')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bongKim;\n')
          .replace('#include <emissivemap_fragment>', opt.lit ? 'totalEmissiveRadiance = diffuseColor.rgb * vMau.a * ( 0.12 + uDem );\n' : '')
          .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(/iblIrradiance \+= [^;]+;/, ''));
      };
      mat.customProgramCacheKey = () => vtxPatch.key + (opt.lit ? '_lit' : '');
      return { mat, dep: createDepthMaterial(vtxPatch, uniforms, null) };
    };

    const vehAttrs = ['aMau', 'aBong', true, false];
    const vehExtra = { aDat: 2, aSon: 3, aHieu: 4 };

    this.cars = {};
    for (const c of d.cars) {
      const entry = { d: c, parts: [] };
      if (!this.cars[c.kind]) this.cars[c.kind] = [];
      this.cars[c.kind].push(entry);
      if (c.body) {
        const bodyTex = await loadTex(c.img);
        const maskTex = await loadTex(c.mask, false);
        const wheelTex = await loadTex(c.wheelImg);
        for (const [sub, opt] of [
          [c.body, { map: bodyTex, mask: maskTex, than: BODY_THAN[c.id] }],
          [c.wheel, { map: wheelTex }],
        ]) {
          const vm = buildVehMat(sub, c.axle, opt);
          entry.parts.push(regPools(1, () => new InstancedPool(this.traffic, makeGeo(sub, 0, vehAttrs), vm.mat, vm.dep, vehExtra, 12)));
        }
      } else {
        const vm = buildVehMat(c, c.axle, { than: BODY_THAN[c.id] });
        entry.parts.push(regPools(2, (lodIdx) => new InstancedPool(this.traffic, makeGeo(c, lodIdx, vehAttrs), vm.mat, vm.dep, vehExtra, 8)));
      }
    }

    // Motorbikes, helmets, delivery crates, taxi rooftop signs, non la
    const regSingle = (geoMeta, opt, cap, container = this.traffic) => {
      const vm = buildVehMat(geoMeta, geoMeta.axle ?? [], opt);
      return regPools(1, () => new InstancedPool(container, makeGeo(geoMeta, 0, vehAttrs), vm.mat, vm.dep, vehExtra, cap))[0];
    };
    const scooterM = buildVehMat(d.scooter, d.scooter.axle);
    this.bike = { d: d.scooter, parts: [regPools(2, (lodIdx) => new InstancedPool(this.traffic, makeGeo(d.scooter, lodIdx, vehAttrs), scooterM.mat, scooterM.dep, vehExtra, 32))] };
    const waveM = buildVehMat(d.wave, d.wave.axle);
    this.wave = regPools(2, (lodIdx) => new InstancedPool(this.traffic, makeGeo(d.wave, lodIdx, vehAttrs), waveM.mat, waveM.dep, vehExtra, 24));
    this.hat = regSingle(d.helmet, {}, 64);
    this.crate = regSingle(d.crate, { sign: true }, 16);
    this.sign = regSingle(d.sign, { sign: true, lit: true }, 16);
    this.nonla = regSingle(d.nonla, {}, 12, this.walkers);

    // 3. Motorbike Riders
    this.riders = d.riders.map((r) => {
      const uniforms = {
        uQ: { value: new THREE.Vector4(...r.c, r.q) },
        uMieng: { value: new THREE.Vector3(...r.mouth) },
        uNguc: { value: r.mouth[2] - 0.36 },
      };
      const photoTex = this.photos[r.who];
      const vtxPatch = (src) => injectMain(
        src,
        `attribute vec4 aX;\nattribute vec4 aAo;\nattribute vec4 aTay;\nattribute vec4 aKhau;\nattribute vec2 aDat;\nvarying float vMo;\nvarying vec4 vAo;\nvarying vec4 vTay;\nvarying vec4 vKhau;\nvarying vec2 vPhan;\nvarying vec3 vVat;\nuniform vec4 uQ;\n`,
        `vMo = aDat.y;\nvAo = aAo;\nvTay = aTay;\nvKhau = aKhau;\nvPhan = aX.xy;\nvVat = position * uQ.w + uQ.xyz;\n`
      ).replace('#include <begin_vertex>', 'vec3 transformed = position * uQ.w + uQ.xyz;\n');
      vtxPatch.key = 'ngoi';

      const mat = new THREE.MeshLambertMaterial({ map: photoTex, side: THREE.DoubleSide, alphaTest: d.people[r.who].a ? 0.4 : 0 });
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = vtxPatch(shader.vertexShader);
        shader.fragmentShader = injectMain(shader.fragmentShader, 'varying float vMo;\n' + RIDER_FRAG_PARS, SHADER_DITHER)
          .replace('#include <map_fragment>', '#include <map_fragment>\n' + RIDER_FRAG_BODY);
      };
      mat.customProgramCacheKey = () => 'ngx_ngoi';
      const dep = createDepthMaterial(vtxPatch, uniforms, d.people[r.who].a ? photoTex : null);
      return {
        d: r,
        lod: regPools(3, (lodIdx) => new InstancedPool(this.traffic, makeGeo(r, lodIdx, ['aX', 'aY', true, true]), mat, dep, { aDat: 2, aAo: 4, aTay: 4, aKhau: 4 }, 16)),
      };
    });
    this.front = this.riders.filter((r) => !r.d.back && !r.d.low);
    this.low = this.riders.filter((r) => r.d.low);
    this.back = this.riders.filter((r) => r.d.back);
    this.anim = d.people.map((p) => arr(Float32Array, p.anim));

    // 4. Soft Contact Shadow Quads
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const blobMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      uniforms: {},
      vertexShader: `attribute vec2 aDat;
varying vec2 vO;
varying float vD;
void main() {
  vO = position.xy;
  vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  vD = aDat.x * aDat.y * smoothstep( 260.0, 90.0, - p.z );
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: `varying vec2 vO;
varying float vD;
void main() {
  vec2 q = max( abs( vO ) - 0.35, 0.0 ) / 0.65;
  float a = 1.0 - smoothstep( 0.0, 1.0, length( q ) );
  gl_FragColor = vec4( 0.0, 0.0, 0.0, a * vD );
}`,
    });
    this.blob = new InstancedPool(this.group, { att: { position: quadGeo.attributes.position }, index: quadGeo.index }, blobMat, null, { aDat: 2 }, 128);
    this.blob.mesh.receiveShadow = false;
    this.sets.push(this.blob);

    this._mTmp = new THREE.Matrix4();
    this._mSub = new THREE.Matrix4();
    this._rTmp = new THREE.Vector3();
    this._uTmp = new THREE.Vector3();
    this._dTmp = new THREE.Vector3();
    this._sph = new THREE.Sphere();
    this._frust = new THREE.Frustum();
    this._projMat = new THREE.Matrix4();
    this._eye = new THREE.Vector3();
  }

  setNight(isNight) {
    this.dem.value = isNight ? 1.6 : 0;
  }

  setEnv(envTex, intensity = 1.0) {
    for (const m of this.shiny) {
      m.envMap = envTex;
      m.envMapIntensity = intensity;
      m.needsUpdate = true;
    }
  }

  begin(camera, checkAll = false, viewH = 950) {
    this.all = checkAll;
    this.k = calcScreenScale(camera.fov || 48, viewH);
    this._projMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frust.setFromProjectionMatrix(this._projMat);
    this._eye.copy(camera.position);
  }

  seen(x, y, z, radius) {
    this._sph.center.set(x, y, z);
    this._sph.radius = radius;
    if (!this.all && !this._frust.intersectsSphere(this._sph)) return -1;
    return this._sph.center.distanceTo(this._eye) * this.k;
  }

  // Maps Z-up nguoixe local space (+X=right, +Y=fwd, +Z=up) into World Y-up space via orthogonal basis!
  frame(pos, dir, up, scale = 1) {
    this._rTmp.crossVectors(dir, up).normalize();
    this._uTmp.crossVectors(this._rTmp, dir).normalize();
    this._dTmp.copy(dir).normalize();
    this._rTmp.multiplyScalar(scale);
    this._dTmp.multiplyScalar(scale);
    this._uTmp.multiplyScalar(scale);
    return new THREE.Matrix4().makeBasis(this._rTmp, this._dTmp, this._uTmp).setPosition(pos);
  }

  ground(pos, dir, up, sx, sy, alpha, fade) {
    const m = this.frame(pos, dir, up);
    m.scale(new THREE.Vector3(sx, sy, 1));
    m.elements[12] += up.x * 0.035;
    m.elements[13] += up.y * 0.035;
    m.elements[14] += up.z * 0.035;
    this.blob.add(m, { aDat: [alpha, fade] });
  }

  headMatrix(typeIdx, normPhase) {
    const anim = this.anim[typeIdx];
    const frames = this.d.frames;
    const f = (normPhase - Math.floor(normPhase)) * frames;
    const f0 = Math.floor(f) % frames;
    const f1 = (f0 + 1) % frames;
    const t = f - Math.floor(f);
    const off0 = (f0 * this.d.bones + 5) * 12;
    const off1 = (f1 * this.d.bones + 5) * 12;
    const row = new Array(12);
    for (let i = 0; i < 12; i++) row[i] = anim[off0 + i] * (1 - t) + anim[off1 + i] * t;
    return new THREE.Matrix4().set(...row, 0, 0, 0, 1);
  }

  person(pState, worldPos, dirV3, upV3) {
    // Notice Y-up: center of person is worldPos.y + 0.9!
    const dist = this.seen(worldPos.x, worldPos.y + 0.9, worldPos.z, 3.5);
    if (dist < 0 || dist > 320) return;
    const pIdx = clamp(pState.type | 0, 0, this.d.people.length - 1);
    const meta = this.d.people[pIdx];
    const size = pState.size ?? 1.0;
    const mat = this.frame(worldPos, dirV3, upV3, size);
    const fade = pState.fade ?? clamp((320 - dist) / 28, 0, 1);
    const phase = (pState.beat ?? 0) / (meta.step * size);
    this.people[pIdx][pickLod(dist)].add(mat, { aDat: [phase, fade] });
    this.ground(worldPos, dirV3, upV3, 0.30, 0.34, 0.40, fade);
    if (dist < 180 && wantsNonLa(meta.id, pState.tint ?? 0.5)) {
      this._mTmp.copy(mat).multiply(this.headMatrix(pIdx, phase)).multiply(this._mSub.makeTranslation(...meta.top));
      this.nonla.add(this._mTmp, { aDat: [0, fade], aSon: [1, 1, 1], aHieu: [0, 0, 0, 0] });
    }
  }

  resolveVehicleLook(vState) {
    if (vState._ngLook) return vState._ngLook;
    const look = {};
    if (vState.kind === 'bike') {
      look.low = hashTrait(vState, 8) < 0.5;
      const pool = look.low ? this.low : this.front;
      const getId = (r) => this.d.people[r.d.who].id;
      const mainR = pool[Math.floor((vState.rider || 0.2) * pool.length) % pool.length];
      const isApp = getRiderGarment(vState, this.city, false).app;
      const malePool = pool.filter((r) => getId(r).startsWith('nam'));
      look.rider = isApp && hashTrait(vState, 9) < 0.86 && malePool.length
        ? malePool[Math.floor((vState.rider || 0.2) * malePool.length) % malePool.length]
        : mainR;
      const w = getRiderGarment(vState, this.city, !getId(look.rider).startsWith('nam'));
      look.wear = w;
      if ((vState.pair ?? 0.5) < 0.28 && this.back.length) {
        look.back = this.back[Math.floor((vState.pair / 0.28) * this.back.length) % this.back.length];
      }
      look.paint = pickArr(BIKE_PAL, vState.tint || 0).toArray();
      const col = (hex, flag) => (hex == null ? [0, 0, 0, 0] : [...toRgbArr(hex), flag]);
      look.ao = col(w.ao, 1);
      look.tay = w.ao === null ? [0, 0, 0, 0] : [...toRgbArr(w.tay), w.band];
      look.khau = col(w.face, 1);
      look.box = w.box ? toRgbArr(w.ao) : null;
      look.hats = [0, 1].map((h) => (w.hat === null ? pickArr(HELM_PAL, ((vState.tint || 0.3) * 7.3 + h * 0.37) % 1).toArray() : toRgbArr(w.hat)));
    } else {
      const cat = this.cars[vState.kind] || this.cars.con;
      const cEntry = cat[vState.type % cat.length];
      const id = cEntry.d.id;
      const brand = getVehicleBrand(vState, id, this.city);
      look.id = id;
      look.cEntry = cEntry;
      look.son = brand
        ? toRgbArr(brand.son)
        : pickArr(id === 'tai' ? TRUCK_PAL : id === 'khach' ? COACH_PAL : id === 'hang' ? [CAR_PAL[0]] : CAR_PAL, vState.tint || 0).toArray();
      look.hieu = brand ? [...toRgbArr(brand.chu), brand.kieu] : [0, 0, 0, 0];
      look.den = brand?.den ? toRgbArr(brand.den) : null;
      look.roof = cEntry.d.roof;
    }
    vState._ngLook = look;
    return look;
  }

  vehicle(vState, worldPos, dirV3, upV3) {
    const isBike = vState.kind === 'bike';
    const dist = this.seen(worldPos.x, worldPos.y + 1.0, worldPos.z, isBike ? 4 : 10);
    if (dist < 0 || dist > 950) return;
    const mat = this.frame(worldPos, dirV3, upV3);
    const fade = vState.show ?? clamp((950 - dist) / 45, 0, 1);
    const dat = [(vState.roll ?? 0) % 10000, fade];
    const look = this.resolveVehicleLook(vState);
    const zero4 = [0, 0, 0, 0];

    if (isBike) {
      const bLod = dist < 28 ? 0 : 1;
      const rLod = pickLod(dist);
      (look.low ? this.wave : this.bike.parts[0])[bLod].add(mat, { aDat: dat, aSon: look.paint, aHieu: zero4 });
      const addHelmet = (riderObj, baseMat, hIdx) => {
        if (dist > 220) return;
        const hm = this._mTmp.copy(baseMat).multiply(this._mSub.makeScale(riderObj.d.cap, riderObj.d.cap, riderObj.d.cap).setPosition(...riderObj.d.head));
        this.hat.add(hm, { aDat: dat, aSon: look.hats[hIdx], aHieu: zero4 });
      };
      look.rider.lod[rLod].add(mat, { aDat: dat, aAo: look.ao, aTay: look.tay, aKhau: look.khau });
      addHelmet(look.rider, mat, 0);
      if (look.back) {
        const bm = look.low ? mat.clone().multiply(this._mSub.makeTranslation(0, 0.08, -0.045)) : mat;
        look.back.lod[rLod].add(bm, { aDat: dat, aAo: zero4, aTay: zero4, aKhau: zero4 });
        addHelmet(look.back, bm, 1);
      }
      if (look.box && dist < 240) {
        const cm = mat.clone().multiply(this._mSub.makeTranslation(0, look.low ? 0.02 : -0.06, look.low ? -0.005 : 0.05));
        this.crate.add(cm, { aDat: dat, aSon: look.box, aHieu: zero4 });
      }
      this.ground(worldPos, dirV3, upV3, 0.42, 1.1, 0.48, fade);
      return;
    }

    const cEntry = look.cEntry;
    const box = cEntry.d.box;
    for (const partLods of cEntry.parts) {
      partLods[partLods.length > 1 && dist > 40 ? 1 : 0].add(mat, { aDat: dat, aSon: look.son, aHieu: look.hieu });
    }
    if (look.den && dist < 280) {
      const sm = mat.clone().multiply(this._mSub.makeTranslation(0, ...look.roof));
      this.sign.add(sm, { aDat: dat, aSon: look.den, aHieu: zero4 });
    }
    this.ground(worldPos, dirV3, upV3, (box[1][0] - box[0][0]) * 0.52, (box[1][1] - box[0][1]) * 0.52, 0.70, fade);
  }

  end() {
    for (const s of this.sets) s.flush();
  }

  // Create skeletal 22-bone Hero Avatar (from Yl in test.html) oriented +X forward / +Y up in Y-up parent group!
  createHeroAvatar(avatarId = 'nam4') {
    const idx = Math.max(0, this.d.people.findIndex((p) => p.id === avatarId && p.hero));
    const pMeta = this.d.people[idx];
    const hero = pMeta.hero;
    const bones = this.d.bones;
    const data = new Float32Array(bones * 12);
    const animTex = new THREE.DataTexture(data, bones * 3, 1, THREE.RGBAFormat, THREE.FloatType);
    const srcGeo = this.people[idx][0].mesh.geometry;
    const geo = new THREE.BufferGeometry();
    for (const attrName of ['position', 'normal', 'uv', 'aXuong', 'aNang']) {
      geo.setAttribute(attrName, srcGeo.attributes[attrName]);
    }
    geo.setIndex(new THREE.BufferAttribute(this.arr(Uint16Array, hero.i), 1));

    const uniforms = {
      uQ: { value: new THREE.Vector4(...pMeta.c, pMeta.q) },
      uDang: { value: animTex },
      uCo: { value: new THREE.Vector2(bones, 1) },
    };
    const bodyExpr = BONE_BODY.replace(/aDat\.y/g, '1.0').replace(/aDat\.x/g, '0.0');
    const vtxPatch = (src) => injectMain(src, BONE_DECL.replace('attribute vec2 aDat;\n', ''), bodyExpr)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mat3( dang ) * normal );\n')
      .replace('#include <begin_vertex>', 'vec3 transformed = ( dang * vec4( position * uQ.w + uQ.xyz, 1.0 ) ).xyz;\n');
    vtxPatch.key = 'hero';

    const photoTex = this.photos[idx];
    const mat = new THREE.MeshLambertMaterial({ map: photoTex, side: THREE.DoubleSide, alphaTest: pMeta.a ? 0.4 : 0 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = vtxPatch(shader.vertexShader);
      shader.fragmentShader = injectMain(shader.fragmentShader, 'varying float vMo;\n', SHADER_DITHER);
    };
    mat.customProgramCacheKey = () => 'ngx_hero';

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = createDepthMaterial(vtxPatch, uniforms, pMeta.a ? photoTex : null);

    // Orient Z-up avatar mesh (+Y fwd, +Z up) so parent group faces +X fwd, +Y up!
    const root = new THREE.Group();
    const rotGrp = new THREE.Group();
    rotGrp.matrixAutoUpdate = false;
    rotGrp.matrix.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
    rotGrp.add(mesh);
    root.add(rotGrp);

    const sets = {};
    for (const k of ['idle', 'walk', 'run', 'jump']) {
      sets[k] = { ...hero[k], v: this.arr(Float32Array, hero[k].v) };
    }
    const invArr = this.arr(Float32Array, hero.inv);
    const bind = Array.from({ length: bones }, (_, b) => new THREE.Matrix4().set(...invArr.slice(b * 12, b * 12 + 12), 0, 0, 0, 1));
    const off = Array.from({ length: bones }, (_, b) => new THREE.Vector3(...hero.off.slice(b * 3, b * 3 + 3)));
    const upParent = hero.up;
    const boneMats = Array.from({ length: bones }, () => new THREE.Matrix4());
    const boneQuats = Array.from({ length: bones }, () => new THREE.Quaternion());
    const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
    const scale1 = new THREE.Vector3(1, 1, 1);

    let idleT = 0, walkPhase = 0;

    const blendClip = (clip, normP, w, state) => {
      if (w <= 0.001) return;
      const nF = clip.n;
      const f = (normP - Math.floor(normP)) * nF;
      const f0 = Math.floor(f) % nF;
      const f1 = clip.step || clip.time ? (f0 + 1) % nF : f0;
      const s = f - Math.floor(f);
      const stride = 3 + bones * 4;
      const o0 = f0 * stride, o1 = f1 * stride;
      state.sum += w;
      const frac = w / state.sum;
      for (let i = 0; i < 3; i++) state.p[i] += (clip.v[o0 + i] * (1 - s) + clip.v[o1 + i] * s - state.p[i]) * frac;
      for (let b = 0; b < bones; b++) {
        qA.fromArray(clip.v, o0 + 3 + b * 4);
        if (s > 0) {
          qB.fromArray(clip.v, o1 + 3 + b * 4);
          qA.slerp(qB, s);
        }
        if (frac > 0.999) boneQuats[b].copy(qA);
        else boneQuats[b].slerp(qA, frac);
      }
    };

    root.updatePose = (dt, movingSpd) => {
      idleT += dt;
      const isFast = clamp((movingSpd - 3.2) / 5.5, 0, 1);
      const isMoving = movingSpd > 0.25 ? 1 : 0;
      const still = 1 - isMoving;
      if (isMoving) walkPhase += (dt * movingSpd) / (sets.walk.step + (sets.run.step - sets.walk.step) * isFast);

      const st = { p: [0, 0, 0], sum: 0 };
      blendClip(sets.idle, idleT / sets.idle.time, still, st);
      blendClip(sets.walk, walkPhase, (1 - still) * (1 - isFast), st);
      blendClip(sets.run, walkPhase, (1 - still) * isFast, st);

      for (let b = 0; b < bones; b++) {
        const trans = b === 0 ? new THREE.Vector3(st.p[0], st.p[1], st.p[2] - hero.low) : off[b];
        boneMats[b].compose(trans, boneQuats[b], scale1);
        if (upParent[b] >= 0) boneMats[b].premultiply(boneMats[upParent[b]]);
      }
      for (let b = 0; b < bones; b++) {
        const el = new THREE.Matrix4().multiplyMatrices(boneMats[b], bind[b]).elements;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) data[b * 12 + r * 4 + c] = el[c * 4 + r];
        }
      }
      animTex.needsUpdate = true;
    };
    root.updatePose(0.016, 0);
    return root;
  }
}
