import * as THREE from 'three';

/**
 * Nạp mô hình kiến trúc Ga Hà Tĩnh (tối ưu từ 261225_Ga HaTinh.skp 84.75 MB -> 3.81 MB gzip)
 * - Giải nén trực tiếp trong trình duyệt bằng DecompressionStream('gzip')
 * - GPU Instancing (204 draw calls) + Texture WebP nét (flipY = true theo chuẩn SketchUp STQ)
 * - Tái tạo bóng đổ sắc nét chỉ trên kết cấu lớn, giữ 60fps trên web & điện thoại
 */
export async function loadGaHaTinhSkp(targetGroup, {
  url = './data/ga_hatinh_skp.bin',
  name = 'GaHaTinh_SKP',
  anchorPos,
  alongShift = 30.18,
  latShift = 4.35,
  elevOffset = 0,
  rotY = 0,
  tx = 1,
  ty = 0,
  anisotropy = 8,
  onProgress,
  onReady,
}) {
  const resUrl = (typeof window !== 'undefined' && window.__GA_HT_BIN_URL) ? window.__GA_HT_BIN_URL : url;
  const resp = await fetch(resUrl);
  if (!resp.ok) throw new Error('Failed to load Ga Ha Tinh SKP pack: ' + resp.status);

  let gzBytes;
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
      onProgress(received, total);
    }
    gzBytes = new Uint8Array(received);
    let off = 0;
    for (const c of chunks) { gzBytes.set(c, off); off += c.byteLength; }
  } else {
    gzBytes = new Uint8Array(await resp.arrayBuffer());
    onProgress?.(gzBytes.byteLength, gzBytes.byteLength);
  }
  if (typeof window !== 'undefined' && window.__PACK_KEY && window.__GA_HT_BIN_URL) {
    const key = window.__PACK_KEY;
    for (let i = 0; i < gzBytes.length; i++) gzBytes[i] ^= key[i % key.length];
  }

  const rawBuf = await new Response(
    new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).arrayBuffer();

  const dv = new DataView(rawBuf);
  const metaLen = dv.getUint32(0, true);
  const pad = (4 - ((4 + metaLen) % 4)) % 4;
  const base = 4 + metaLen + pad;
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(rawBuf, 4, metaLen)));

  // 1. Decode embedded WebP textures in parallel (SketchUp STQ UVs are bottom-up -> flipY: true)
  const textures = await Promise.all(
    meta.tex.map(async ([off, len]) => {
      const slice = new Uint8Array(rawBuf, base + off, len);
      const bmp = await createImageBitmap(new Blob([slice], { type: 'image/webp' }), {
        imageOrientation: 'flipY',
      });
      const tex = new THREE.Texture(bmp);
      tex.flipY = false; // imageOrientation: 'flipY' already flipped rows into GL bottom-up orientation
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(8, anisotropy);
      tex.needsUpdate = true;
      return tex;
    })
  );

  // 2. Build ArchViz PBR materials faithfully matched to Ga Hà Tĩnh PA2 PDF renders
  //    (20261412-GA HA TINH Hoàng.pdf: champagne-white aluminum "Trang sách mở" canopy,
  //     reflective low-E blue-grey curtain walls & oval skylight, warm travertine plaza,
  //     calligraphy dark-silver perforated mural, cedar timber kiosks, rich matte green trees!)
  const isPA2 = name === 'GaHaTinh_PA2_SKP';
  const materials = meta.mats.map((mt) => {
    const [r, g, b, a] = mt.rgba;
    const col = new THREE.Color(r / 255, g / 255, b / 255);
    const rawName = mt.name || '';
    const low = rawName.toLowerCase();

    // Fix SketchUp leaf cutouts mistakenly flagged as transparent glass (e.g. Celtis_australis_s cópia!)
    const isFoliage = low.includes('hedge') || low.includes('branch') || low.includes('celtis') || low.includes('leaf') || low.includes('tree') || (isPA2 && rawName === '*3');
    const isGlass = !isFoliage && (!!mt.glass || (isPA2 && (rawName === '*1' || rawName === '*7' || rawName === '*22' || rawName === '*23')));
    const isMetal = low.includes('steel') || low.includes('metal') || low.includes('alum') || low.includes('shiny') || low.includes('escalator') || low.includes('track') || (isPA2 && rawName === '*29');
    const isMarble = low.includes('marble') || low.includes('granite') || low.includes('terrazzo') || low.includes('tile') || low.includes('430001') || low.includes('430002') || (isPA2 && rawName === '*25');
    const isMembrane = low.includes('membrane') || low.includes('poly') || low.includes('cladding') || low.includes('fabric') || (isPA2 && (rawName === '*8' || rawName === 'DEFAULT'));
    const isAsphalt = low.includes('430120') || low.includes('asphalt');
    const isMatteInfra = !isGlass && !isMetal && !isMarble && !isMembrane && !isFoliage;
    const op = a / 255;

    let roughness = isGlass ? 0.04 : isMetal ? 0.28 : isMarble ? 0.30 : isMembrane ? 0.30 : isFoliage ? 0.84 : isAsphalt ? 0.88 : (mt.tex >= 0 ? 0.66 : 0.78);
    let metalness = isGlass ? 0.38 : isMetal ? 0.76 : isMarble ? 0.06 : isMembrane ? 0.26 : isFoliage ? 0.0 : 0.05;
    let clearcoat = isGlass ? 1.0 : isMarble ? 0.42 : isMembrane ? 0.38 : 0.0;
    let clearcoatRoughness = isGlass ? 0.03 : isMarble ? 0.20 : 0.24;
    let envMapIntensity = isGlass ? 1.95 : isMetal ? 1.32 : isMembrane ? 1.25 : isMarble ? 1.08 : 0.85;
    let emissiveHex = 0x000000;
    let emissiveIntensity = 0.0;
    let finalOpacity = isGlass && op < 0.96 ? Math.max(0.46, op) : 1.0;

    // Exact PA2 PDF render material tuning (page_07..page_11.webp)
    if (isPA2) {
      if (rawName === 'DEFAULT' || rawName === '*8') {
        // Soaring "Những trang sách đang mở" & calligraphy-brush roof: warm satin champagne-ivory aluminum!
        col.setHex(rawName === '*8' ? 0xf2ede4 : 0xebe6dc);
        roughness = rawName === '*8' ? 0.26 : 0.32;
        metalness = rawName === '*8' ? 0.30 : 0.22;
        clearcoat = 0.46;
        clearcoatRoughness = 0.20;
        envMapIntensity = 1.35;
      } else if (rawName === '*7') {
        // Central oval skylight glazing: cool sky-blue-silver reflective glass!
        col.setHex(0x8bb6cf);
        roughness = 0.03; metalness = 0.38; clearcoat = 1.0; envMapIntensity = 2.0; finalOpacity = 0.68;
      } else if (rawName === '*1' || rawName === '*23' || low.includes('gray glass')) {
        // Main terminal curtain wall low-E glazing: deep slate-blue reflective glass + subtle warm interior glow!
        col.setHex(0x365066);
        roughness = 0.03; metalness = 0.46; clearcoat = 1.0; envMapIntensity = 2.05; finalOpacity = 0.78;
        emissiveHex = 0xffdfa8; emissiveIntensity = 0.09;
      } else if (rawName === '*22') {
        // Plaza reflective water mirror feature
        col.setHex(0x1f6b80);
        roughness = 0.02; metalness = 0.36; clearcoat = 1.0; envMapIntensity = 2.1; finalOpacity = 0.88;
      } else if (rawName === '*29') {
        // Signature perforated calligraphy mural screens (front facade art panels in page_09.webp)
        col.setHex(0xb4b1a9);
        roughness = 0.38; metalness = 0.62; envMapIntensity = 1.25;
      } else if (rawName === '*4') {
        // Crisp warm limestone-concrete station walls & structural fins
        col.setHex(0xded9cf); roughness = 0.64; metalness = 0.06;
      } else if (rawName === '*2') {
        // Raised semicircular podium concrete apron
        col.setHex(0xd4cfc5); roughness = 0.76; metalness = 0.04;
      } else if (rawName === '<Gray6>2') {
        // Recessed architectural concrete / structural piers
        col.setHex(0x9ea2a6); roughness = 0.74; metalness = 0.12;
      } else if (rawName === '*3') {
        // Rich manicured emerald lawn panels on semicircular plaza
        col.setHex(0x558442); roughness = 0.92; metalness = 0.0;
      } else if (rawName === 'Celtis_australis_s cópia') {
        // Fix glass-flagged plaza tree leaves -> rich natural sunlit foliage!
        col.setHex(0x4f7d38); roughness = 0.84; metalness = 0.0; clearcoat = 0.0; finalOpacity = 1.0;
      } else if (rawName === '430120') {
        // Asphalt semicircular ring road & straight wings (matches connecting road asphalt seamlessly)
        col.setHex(0x6e747c); roughness = 0.88; metalness = 0.04;
      } else if (rawName === '430001__Marble' || rawName === '430002__Marble' || rawName === '*25') {
        // Honed warm travertine / granite plaza paving
        col.setHex(0xe8e2d7); roughness = 0.36; clearcoat = 0.35; envMapIntensity = 1.05;
      } else if (rawName === '[Color_A12]1') {
        // Terracotta timber pavilion roofs on semicircular plaza (page_07.webp)
        col.setHex(0x8e4c3a); roughness = 0.58; metalness = 0.08;
      } else if (rawName === '<Brown>1') {
        col.setHex(0x744f34); roughness = 0.58; metalness = 0.05;
      } else if (rawName === '<Brown>11') {
        col.setHex(0xa37a49); roughness = 0.54; metalness = 0.06;
      }
    }

    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      map: mt.tex >= 0 ? textures[mt.tex] : null,
      emissive: emissiveHex,
      emissiveIntensity,
      roughness,
      metalness,
      clearcoat,
      clearcoatRoughness,
      ior: isGlass ? 1.52 : 1.45,
      reflectivity: isGlass ? 0.96 : isMarble ? 0.70 : 0.50,
      envMapIntensity,
      transparent: isGlass && finalOpacity < 0.96,
      opacity: finalOpacity,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    });
    if (isGlass) {
      mat.depthWrite = false;
    }

    // Procedural noise + aluminum panel seams (roofs/concrete/asphalt) OR subtle SSS translucency (membrane/foliage)
    if (isMatteInfra || isMembrane || isFoliage) {
      const modeFlag = isFoliage ? 2 : isMembrane ? 1 : 0;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSkpWPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkpWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vSkpWPos;
             float skpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             ${modeFlag === 0 ? `
             // Subtle concrete / asphalt procedural noise to eliminate plastic flatness
             float nCoarse = skpHash(floor(vSkpWPos.xz * 0.35 + vSkpWPos.y * 0.2));
             float nFine   = skpHash(floor(vSkpWPos.xz * 2.1 + vSkpWPos.y * 1.6));
             diffuseColor.rgb *= (0.93 + 0.08 * nCoarse + 0.04 * nFine);
             ` : modeFlag === 1 ? `
             // Standing-seam champagne-aluminum / translucent canopy subtle panel cadence
             float seam = smoothstep(0.0, 0.08, abs(fract(vSkpWPos.x / 6.0) - 0.5) * 2.0);
             diffuseColor.rgb *= mix(0.955, 1.02, seam);
             ` : `
             // Foliage organic shade variation
             float nLf = skpHash(floor(vSkpWPos.xz * 1.4));
             diffuseColor.rgb *= (0.86 + 0.24 * nLf);
             `}`
          );
        if (modeFlag === 1 || modeFlag === 2) {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             // Soft Subsurface Scattering (SSS) wrap approximation for sunlit canopy & foliage
             totalEmissiveRadiance += diffuseColor.rgb * ${modeFlag === 1 ? '0.06' : '0.045'};`
          );
        }
      };
      mat.customProgramCacheKey = () => 'hsr-skp-pbr-v2-' + modeFlag;
    }
    return mat;
  });

  // 3. Build GPU InstancedMeshes shifted cleanly onto the HSR Ga Ha Tinh track centerline
  const root = new THREE.Group();
  root.name = name;
  const shiftX = tx * alongShift + ty * latShift;
  const shiftY = ty * alongShift - tx * latShift;
  // Convert UTM XY shift into Three.js Y-up (wx, z, -wy)
  root.position.set(anchorPos.x + shiftX, anchorPos.y + elevOffset, anchorPos.z - shiftY);
  if (rotY) root.rotation.y = rotY;

  const tmpMat = new THREE.Matrix4();
  for (const mm of meta.meshes) {
    const [pOff, pLen] = mm.p;
    const [nOff, nLen] = mm.n;
    const [iOff, iLen] = mm.i;
    const [mOff, mLen] = mm.inst;

    const qp = new Int16Array(rawBuf, base + pOff, pLen / 2);
    const qn = new Int8Array(rawBuf, base + nOff, nLen);
    const q = mm.q;
    const [cx, cy, cz] = mm.c;
    const nv = qp.length / 3;

    const posF = new Float32Array(qp.length);
    for (let k = 0; k < nv; k++) {
      const k3 = k * 3;
      posF[k3]     = qp[k3]     * q + cx;
      posF[k3 + 1] = qp[k3 + 1] * q + cy;
      posF[k3 + 2] = qp[k3 + 2] * q + cz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posF, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(qn), 3, true));
    if (mm.uv) {
      const [uOff, uLen] = mm.uv;
      const uvF = new Float32Array(rawBuf, base + uOff, uLen / 4);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvF.slice(), 2));
    }
    const idxArr = mm.u32
      ? new Uint32Array(rawBuf, base + iOff, iLen / 4).slice()
      : new Uint16Array(rawBuf, base + iOff, iLen / 2).slice();
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geo.computeBoundingSphere();

    const mat = materials[mm.m];
    const im = new THREE.InstancedMesh(geo, mat, mm.ni);
    const mArr = new Float32Array(rawBuf, base + mOff, mLen / 4);
    for (let k = 0; k < mm.ni; k++) {
      tmpMat.fromArray(mArr, k * 16);
      im.setMatrixAt(k, tmpMat);
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;

    const isGlass = !!meta.mats[mm.m].glass;
    const radius = geo.boundingSphere ? geo.boundingSphere.radius : 1;
    // Enable crisp shadows on primary building elements without hammering shadow pass with tiny bolts
    im.castShadow = !isGlass && radius >= 0.8 && mm.nt >= 12;
    im.receiveShadow = !isGlass;
    root.add(im);
  }

  targetGroup.add(root);
  if (onReady) onReady(root, meta);
  return root;
}
