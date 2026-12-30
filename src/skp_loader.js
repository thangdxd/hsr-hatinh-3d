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
  onReady,
}) {
  const resUrl = (typeof window !== 'undefined' && window.__GA_HT_BIN_URL) ? window.__GA_HT_BIN_URL : url;
  const resp = await fetch(resUrl);
  if (!resp.ok) throw new Error('Failed to load Ga Ha Tinh SKP pack: ' + resp.status);

  const gzBytes = new Uint8Array(await resp.arrayBuffer());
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

  // 2. Build ArchViz PBR materials (MeshPhysicalMaterial clearcoat glass/curtain walls,
  //    polished marble sheen, procedural concrete/asphalt micro-noise, & tensile canopy/foliage SSS!)
  const materials = meta.mats.map((mt) => {
    const [r, g, b, a] = mt.rgba;
    const col = new THREE.Color(r / 255, g / 255, b / 255);
    const low = (mt.name || '').toLowerCase();
    const isGlass = !!mt.glass;
    const isMetal = low.includes('steel') || low.includes('metal') || low.includes('alum') || low.includes('shiny') || low.includes('escalator') || low.includes('track');
    const isMarble = low.includes('marble') || low.includes('granite') || low.includes('terrazzo') || low.includes('tile') || low.includes('430001') || low.includes('430002');
    const isMembrane = low.includes('membrane') || low.includes('poly') || low.includes('cladding') || low.includes('fabric') || low === '*8' || low === '*7';
    const isFoliage = low.includes('hedge') || low.includes('branch') || low.includes('celtis') || low.includes('leaf') || low.includes('tree');
    const isMatteInfra = !isGlass && !isMetal && !isMarble && !isMembrane && !isFoliage;
    const op = a / 255;

    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      map: mt.tex >= 0 ? textures[mt.tex] : null,
      roughness: isGlass ? 0.05 : isMetal ? 0.28 : isMarble ? 0.24 : isMembrane ? 0.38 : isFoliage ? 0.72 : (mt.tex >= 0 ? 0.66 : 0.78),
      metalness: isGlass ? 0.22 : isMetal ? 0.78 : isMarble ? 0.08 : 0.04,
      clearcoat: isGlass ? 1.0 : isMarble ? 0.48 : isMembrane ? 0.22 : 0.0,
      clearcoatRoughness: isGlass ? 0.04 : isMarble ? 0.18 : 0.28,
      ior: isGlass ? 1.52 : 1.45,
      reflectivity: isGlass ? 0.96 : isMarble ? 0.70 : 0.50,
      envMapIntensity: isGlass ? 1.75 : isMetal ? 1.28 : isMarble ? 1.15 : 0.90,
      transparent: isGlass && op < 0.96,
      opacity: isGlass && op < 0.96 ? Math.max(0.46, op) : 1.0,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    });
    if (isGlass) {
      mat.depthWrite = false;
    }

    // Procedural noise + panel seams (concrete/asphalt) OR subtle SSS translucency (membrane/foliage)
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
             // Tensile membrane / polycarbonate soft sunlit translucency lift
             diffuseColor.rgb *= 1.03;
             ` : `
             // Foliage organic shade variation
             float nLf = skpHash(floor(vSkpWPos.xz * 1.4));
             diffuseColor.rgb *= (0.88 + 0.22 * nLf);
             `}`
          );
        if (modeFlag === 1 || modeFlag === 2) {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             // Soft Subsurface Scattering (SSS) wrap approximation for sunlit canopy & foliage
             totalEmissiveRadiance += diffuseColor.rgb * ${modeFlag === 1 ? '0.075' : '0.055'};`
          );
        }
      };
      mat.customProgramCacheKey = () => 'hsr-skp-pbr-' + modeFlag;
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
