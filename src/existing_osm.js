import * as THREE from 'three';

/**
 * Dựng Hiện trạng phạm vi nghiên cứu (nhà dân/công trình, đường giao thông, sông/kênh/hồ)
 * trích xuất từ dữ liệu thực tế OpenStreetMap (tương đương nguồn dữ liệu của HienTrang_Plugin_1.0.0)
 * phủ toàn vùng R=3km quanh Ga Hà Tĩnh & Ga Vũng Áng, bám cao độ địa hình `getTerrainZ`.
 */
export async function loadExistingOsmConditions({
  url = './data/existing_osm.bin',
  targetGroup,
  getTerrainZ,
  V,
  texLib,
  sharedUniforms,
  excludeBuilding,
  onReady,
}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load existing OSM conditions: ' + res.status);
  const gzBytes = new Uint8Array(await res.arrayBuffer());
  const text = await new Response(
    new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).text();
  const data = JSON.parse(text);

  const grp = new THREE.Group();
  grp.name = 'Existing_OSM_Conditions';

  // 1. Existing Buildings — Realistic Vietnamese architecture (warm weathered plaster, eaves/overhangs,
  //    terracotta clay & muted metal roofs, GLSL procedural windows/doors/cornices/AO & night glow, 0 extra draw calls!)
  const bPos = [], bNorm = [], bCol = [], bRelH = [];
  const rPos = [], rNorm = [], rCol = [];
  const tmpC = new THREE.Color();
  // Authentic Central Vietnam (Hà Tĩnh) muted sun-weathered architectural palettes (never harsh white/neon blue!)
  const wallPalette = [
    0xd3cbbd, // kem vôi ấm
    0xc8bfa9, // vàng đất nhạt
    0xd7ccb6, // trắng ngà cũ
    0xc4c9cb, // xám xi măng nhạt
    0xd1c4ac, // cát ấm
    0xc8c2b6, // ghi be
    0xc9d0c8, // xanh rêu rất nhạt
    0xcfc0ae, // hồng phấn đất rất nhạt
  ];
  const roofPalette = [
    0x8b4431, // ngói đỏ đất nung
    0x7a3d2d, // ngói đỏ sẫm rêu
    0x965137, // ngói cam đất cũ
    0x485866, // tôn lạnh xanh xám
    0x566470, // tôn ghi xanh
    0x3f4d59, // tôn xanh đen cũ
    0x5f5d58, // mái bê tông xám rêu
    0x3e5a52, // tôn xanh lá đậm phai
  ];
  const commWallPalette = [0xc9cfd4, 0xc4c7c9, 0xd0ccc2];
  const commRoofPalette = [0x4c5863, 0x5c646b, 0x625e57];

  const pushTri = (pArr, nArr, cArr, a, b, c, col, hArr, ha, hb, hc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nArr.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    cArr.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
    if (hArr) hArr.push(ha, hb, hc);
  };

  // Deterministic pseudo-random per building so walls & roofs look organically varied
  const hashB = (i, s) => {
    const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let bi = 0; bi < data.buildings.length; bi++) {
    const [pts, h, kind] = data.buildings[bi];
    if (!pts || pts.length < 6) continue;
    const n = pts.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; }
    cx /= n; cy /= n;
    if (excludeBuilding && excludeBuilding(cx, cy)) continue;

    const r1 = hashB(bi, 1), r2 = hashB(bi, 2), r3 = hashB(bi, 3);
    const zGround = getTerrainZ(cx, cy);
    const footSink = 1.0;
    const bldgH = kind === 1 ? Math.max(5.5, h || 7.5) : Math.max(4.0, (h || 5.8) * (0.94 + r3 * 0.22));
    const zBase = zGround - footSink;
    const zTop = zGround + bldgH;

    const wHex = kind === 1 ? commWallPalette[bi % commWallPalette.length] : wallPalette[Math.floor(r1 * wallPalette.length)];
    const rHex = kind === 1 ? commRoofPalette[bi % commRoofPalette.length] : roofPalette[Math.floor(r2 * roofPalette.length)];
    const shadeMul = 0.88 + r3 * 0.20;
    const wallColor = tmpC.setHex(wHex).clone().multiplyScalar(shadeMul);
    const roofColor = tmpC.setHex(rHex).clone().multiplyScalar(0.86 + r1 * 0.24);
    const fasciaColor = roofColor.clone().multiplyScalar(0.62);

    const baseV = [];
    const topV = [];
    const eaveV = [];
    const eaveLoV = [];
    const eaveZ = kind === 1 ? zTop + 0.32 : zTop - 0.14;
    const eaveLoZ = kind === 1 ? zTop : eaveZ - 0.16;

    for (let i = 0; i < n; i++) {
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      const vb = V(wx, wy, zBase);
      const vt = V(wx, wy, zTop);
      baseV.push([vb.x, vb.y, vb.z]);
      topV.push([vt.x, vt.y, vt.z]);

      // Outward eave overhang (0.36..0.52m clamped to 14% of half-span so narrow tube houses stay proportional)
      const dx = wx - cx, dy = wy - cy;
      const dl = Math.hypot(dx, dy) || 1;
      const ov = kind === 1 ? 0.18 : Math.min(0.48, dl * 0.14);
      const ex = wx + (dx / dl) * ov, ey = wy + (dy / dl) * ov;
      const ve = V(ex, ey, eaveZ);
      const vel = V(ex, ey, eaveLoZ);
      eaveV.push([ve.x, ve.y, ve.z]);
      eaveLoV.push([vel.x, vel.y, vel.z]);
    }

    // Check 2D winding in Y-up (x,z) to orient wall normals outward
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area2 += (pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]);
    }
    const ccw = area2 >= 0;

    // Encode wall height above ground (negative below ground -> plinth/foundation, positive up to bldgH -> under-eave AO)
    const relLo = -footSink;
    const relHi = bldgH;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (ccw) {
        pushTri(bPos, bNorm, bCol, baseV[i], baseV[j], topV[j], wallColor, bRelH, relLo, relLo, relHi);
        pushTri(bPos, bNorm, bCol, baseV[i], topV[j], topV[i], wallColor, bRelH, relLo, relHi, relHi);
      } else {
        pushTri(bPos, bNorm, bCol, baseV[j], baseV[i], topV[i], wallColor, bRelH, relLo, relLo, relHi);
        pushTri(bPos, bNorm, bCol, baseV[j], topV[i], topV[j], wallColor, bRelH, relLo, relHi, relHi);
      }
    }

    // Roof cap with real overhang eaves + subtle fascia skirt rim for crisp 3D depth!
    const peak = kind === 1 ? zTop + 0.35 : zTop + (n === 4 ? (1.35 + r2 * 0.75) : (0.95 + r2 * 0.45));
    const vc = V(cx, cy, peak);
    const pC = [vc.x, vc.y, vc.z];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (ccw) {
        pushTri(rPos, rNorm, rCol, eaveV[i], eaveV[j], pC, roofColor);
        pushTri(rPos, rNorm, rCol, eaveLoV[i], eaveLoV[j], eaveV[j], fasciaColor);
        pushTri(rPos, rNorm, rCol, eaveLoV[i], eaveV[j], eaveV[i], fasciaColor);
      } else {
        pushTri(rPos, rNorm, rCol, eaveV[j], eaveV[i], pC, roofColor);
        pushTri(rPos, rNorm, rCol, eaveLoV[j], eaveLoV[i], eaveV[i], fasciaColor);
        pushTri(rPos, rNorm, rCol, eaveLoV[j], eaveV[i], eaveV[j], fasciaColor);
      }
    }
  }

  const uNightRef = sharedUniforms?.uNight || { value: 0.0 };

  if (bPos.length) {
    const gW = new THREE.BufferGeometry();
    gW.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    gW.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
    gW.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    gW.setAttribute('aRelH', new THREE.Float32BufferAttribute(bRelH, 1));
    const matW = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.86, metalness: 0.03, side: THREE.DoubleSide,
    });
    matW.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = uNightRef;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aRelH;
           varying vec3 vOBPos;
           varying vec3 vOBNorm;
           varying float vRelH;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vOBPos = position;
           vOBNorm = normal;
           vRelH = aRelH;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uNight;
           varying vec3 vOBPos;
           varying vec3 vOBNorm;
           varying float vRelH;
           float obHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float obLit = 0.0;
           if (abs(vOBNorm.y) < 0.45) {
             // 1) Subtle stucco/plaster grain so walls never look like flat cardboard
             float sideU = abs(vOBNorm.x) > abs(vOBNorm.z) ? vOBPos.z : vOBPos.x;
             float grain = obHash(floor(vec2(sideU * 1.8, vRelH * 1.8)));
             diffuseColor.rgb *= (0.93 + 0.11 * grain);

             // 2) Ground contact AO & darker weathered concrete plinth (0 .. 0.65m)
             float plinth = 1.0 - smoothstep(0.55, 0.72, vRelH);
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, plinth);
             float baseAO = smoothstep(-0.2, 1.1, vRelH);
             diffuseColor.rgb *= (0.74 + 0.26 * baseAO);

             // 3) Subtle floor slab ledge bands every 3.15m
             float floorH = 3.15;
             float fy = mod(max(0.0, vRelH), floorH);
             float band = (1.0 - smoothstep(0.0, 0.14, fy)) * smoothstep(0.8, 1.2, vRelH);
             diffuseColor.rgb *= (1.0 - 0.13 * band);

             // 4) Procedural anti-aliased Vietnamese windows with light frames & warm dusk/night lights
             vec2 wg = vec2(sideU / 2.9, vRelH / floorH);
             vec2 wf = fract(wg);
             vec2 wid = floor(wg);
             float cellSeed = obHash(wid + floor(vOBPos.xz * 0.08));
             float hasWin = step(0.28, cellSeed) * step(0.85, vRelH);
             vec2 fw = fwidth(wg) * 0.85 + 1e-4;
             vec2 dOut = abs(wf - vec2(0.50, 0.54)) - vec2(0.29, 0.27);
             vec2 dIn  = abs(wf - vec2(0.50, 0.54)) - vec2(0.23, 0.22);
             float frameM = (1.0 - smoothstep(-fw.x, fw.x, dOut.x)) * (1.0 - smoothstep(-fw.y, fw.y, dOut.y));
             float glassM = (1.0 - smoothstep(-fw.x, fw.x, dIn.x))  * (1.0 - smoothstep(-fw.y, fw.y, dIn.y));
             // Ground floor shopfront/door tall dark opening on front bays
             float isDoor = step(vRelH, 2.25) * step(0.05, vRelH) * step(0.62, cellSeed)
                          * (1.0 - smoothstep(-fw.x, fw.x, abs(wf.x - 0.50) - 0.25));
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.72, 0.65), frameM * hasWin * 0.62);
             vec3 winGlass = mix(vec3(0.035, 0.055, 0.095), vec3(0.08, 0.13, 0.20), wf.y);
             diffuseColor.rgb = mix(diffuseColor.rgb, winGlass, glassM * hasWin * 0.94);
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.075, 0.055), isDoor * 0.85);
             obLit = step(0.58, cellSeed) * glassM * hasWin;
           }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           totalEmissiveRadiance += vec3(1.0, 0.74, 0.38) * obLit * (0.04 + uNight * 1.15);`
        );
    };
    matW.customProgramCacheKey = () => 'hsr-osm-walls-v1';
    const mW = new THREE.Mesh(gW, matW);
    mW.castShadow = true;
    mW.receiveShadow = true;
    mW.frustumCulled = false;
    grp.add(mW);
  }
  if (rPos.length) {
    const gR = new THREE.BufferGeometry();
    gR.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    gR.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3));
    gR.setAttribute('color', new THREE.Float32BufferAttribute(rCol, 3));
    const matR = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.72, metalness: 0.16, side: THREE.DoubleSide,
    });
    matR.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vRPos;
           varying vec3 vRNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vRPos = position;
           vRNorm = normal;`
        );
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
           // Realistic corrugated metal rib & clay roof tile courses + subtle roof weathering
           vec2 rUv = vRPos.xz;
           float tileWave = 0.5 + 0.5 * sin((rUv.x * 1.0 + rUv.y * 0.25) * 9.0);
           float course   = 0.5 + 0.5 * sin(vRPos.y * 16.0);
           float weather  = obRHash(floor(rUv * 0.45));
           float detail   = mix(0.86, 1.08, tileWave * 0.6 + course * 0.4);
           diffuseColor.rgb *= detail * (0.90 + 0.18 * weather);
           // Slight ridge highlight for pitched roofs
           diffuseColor.rgb *= mix(0.92, 1.06, clamp(vRNorm.y, 0.0, 1.0));`
        );
    };
    matR.customProgramCacheKey = () => 'hsr-osm-roofs-v1';
    const mR = new THREE.Mesh(gR, matR);
    mR.castShadow = true;
    mR.receiveShadow = true;
    mR.frustumCulled = false;
    grp.add(mR);
  }

  // 2. Existing Roads (ribbon strips draped cleanly onto terrain elevation +0.35m)
  const rdPos = [], rdCol = [], rdUv = [];
  for (const [pts, w, cls] of data.roads) {
    if (!pts || pts.length < 4) continue;
    const n = pts.length / 2;
    const hw = w * 0.5;
    const colHex = cls >= 3 ? 0x3b4252 : (cls === 2 ? 0x525b68 : 0x7b8088);
    tmpC.setHex(colHex);
    const zLift = cls >= 3 ? 0.55 : (cls === 2 ? 0.42 : 0.30);
    let dist = 0;
    let prevL = null, prevR = null, prevU = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const ax = pts[i0 * 2], ay = pts[i0 * 2 + 1];
      const bx = pts[i1 * 2], by = pts[i1 * 2 + 1];
      let dx = bx - ax, dy = by - ay;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      const nx = -dy, ny = dx;
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      if (i > 0) dist += Math.hypot(wx - pts[(i - 1) * 2], wy - pts[(i - 1) * 2 + 1]);
      const pL = V(wx + nx * hw, wy + ny * hw, getTerrainZ(wx + nx * hw, wy + ny * hw) + zLift);
      const pR = V(wx - nx * hw, wy - ny * hw, getTerrainZ(wx - nx * hw, wy - ny * hw) + zLift);
      if (prevL) {
        const u1 = dist * 0.08;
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
    const mRd = new THREE.Mesh(gRd, new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: texLib?.asphaltTex || null,
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }));
    mRd.receiveShadow = true;
    grp.add(mRd);
  }

  // 3. Existing Waterways (rivers, canals, streams) & Lakes/Ponds
  const wtPos = [];
  for (const [pts, w] of (data.waterways || [])) {
    if (!pts || pts.length < 4) continue;
    const n = pts.length / 2;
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
  const lakeGeos = [];
  for (const pts of (data.lakes || [])) {
    if (!pts || pts.length < 6) continue;
    const n = pts.length / 2;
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
      color: 0x0e7490,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.14,
      roughness: 0.10,
      metalness: 0.72,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    }));
    grp.add(mW);
  }

  targetGroup.add(grp);
  console.info('[OSM] Loaded existing conditions:', data.buildings.length, 'buildings,', (data.roads || []).length, 'roads,', (data.lakes || []).length, 'lakes');
  if (onReady) onReady(grp, data);
  return grp;
}
