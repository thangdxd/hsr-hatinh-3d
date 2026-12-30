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

  // 1. Existing Buildings (extruded 3D footprints with crisp pitched/flat roofs & subtle color variation)
  const bPos = [], bNorm = [], bCol = [];
  const rPos = [], rNorm = [], rCol = [];
  const tmpC = new THREE.Color();
  const wallPalette = [0xf2ece1, 0xe8e0d2, 0xe4e7eb, 0xf5e6cc, 0xdbe5e8, 0xede2d8];
  const roofPalette = [0x9f3b2e, 0x475569, 0x7c4a32, 0x334155, 0xb45309, 0x2563eb];

  const pushTri = (pArr, nArr, cArr, a, b, c, col) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    pArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nArr.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    cArr.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  };

  for (let bi = 0; bi < data.buildings.length; bi++) {
    const [pts, h, kind] = data.buildings[bi];
    if (!pts || pts.length < 6) continue;
    const n = pts.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; }
    cx /= n; cy /= n;
    if (excludeBuilding && excludeBuilding(cx, cy)) continue;
    const zBase = getTerrainZ(cx, cy) - 0.8; // sink footing slightly on slopes
    const zTop = zBase + 0.8 + (h || 6.5);

    const wHex = kind === 1 ? 0xdde5ee : wallPalette[bi % wallPalette.length];
    const rHex = kind === 1 ? 0x3b4e66 : roofPalette[(bi * 3) % roofPalette.length];
    const wallColor = tmpC.setHex(wHex).clone();
    const roofColor = tmpC.setHex(rHex).clone();

    const baseV = [];
    const topV = [];
    for (let i = 0; i < n; i++) {
      const wx = pts[i * 2], wy = pts[i * 2 + 1];
      const vb = V(wx, wy, zBase);
      const vt = V(wx, wy, zTop);
      baseV.push([vb.x, vb.y, vb.z]);
      topV.push([vt.x, vt.y, vt.z]);
    }

    // Check 2D winding in Y-up (x,z) to orient wall normals outward
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area2 += (pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]);
    }
    const ccw = area2 >= 0;

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (ccw) {
        pushTri(bPos, bNorm, bCol, baseV[i], baseV[j], topV[j], wallColor);
        pushTri(bPos, bNorm, bCol, baseV[i], topV[j], topV[i], wallColor);
      } else {
        pushTri(bPos, bNorm, bCol, baseV[j], baseV[i], topV[i], wallColor);
        pushTri(bPos, bNorm, bCol, baseV[j], topV[i], topV[j], wallColor);
      }
    }

    // Roof cap via fan from polygon centroid (compact & fast; crisp low-height gable for houses)
    const peak = kind === 1 ? zTop + 0.15 : zTop + (n === 4 ? 1.45 : 0.65);
    const vc = V(cx, cy, peak);
    const pC = [vc.x, vc.y, vc.z];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(rPos, rNorm, rCol, topV[i], topV[j], pC, roofColor);
    }
  }

  if (bPos.length) {
    const gW = new THREE.BufferGeometry();
    gW.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    gW.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
    gW.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    const mW = new THREE.Mesh(gW, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide,
    }));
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
    const mR = new THREE.Mesh(gR, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.68, metalness: 0.08, side: THREE.DoubleSide,
    }));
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
