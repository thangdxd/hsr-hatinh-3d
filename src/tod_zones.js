import * as THREE from 'three';

function makeBadgeSprite(text, bg, fg, border, scaleW = 260, scaleH = 74) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);

  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(10, 10, c.width - 20, c.height - 20, 18);
  g.fill();
  g.strokeStyle = border;
  g.lineWidth = 7;
  g.stroke();

  g.fillStyle = fg;
  g.font = '800 44px "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c.width * 0.5, c.height * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }));
  sp.scale.set(scaleW, scaleH, 1);
  sp.renderOrder = 25;
  return sp;
}

function makeTwoLineCallout(line1, line2, scaleW = 460, scaleH = 148) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 200;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);

  g.fillStyle = 'rgba(250, 224, 34, 0.96)';
  g.beginPath();
  g.roundRect(12, 12, c.width - 24, c.height - 24, 22);
  g.fill();
  g.strokeStyle = '#166534';
  g.lineWidth = 9;
  g.stroke();

  g.fillStyle = '#0f172a';
  g.font = '800 54px "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(line1, c.width * 0.5, 72);
  g.fillStyle = '#166534';
  g.font = '800 52px "Segoe UI", Arial, sans-serif';
  g.fillText(line2, c.width * 0.5, 136);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }));
  sp.scale.set(scaleW, scaleH, 1);
  sp.renderOrder = 26;
  return sp;
}

function buildDrapedRibbon(ptsXY, width, zLift, color, opacity, getTerrainZ, V, dashed = false, dashLen = 85, gapLen = 55) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 0.99,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Resample polyline uniformly every ~28m so ribbons hug terrain smoothly without clipping
  const dense = [];
  let acc = 0;
  for (let i = 0; i < ptsXY.length - 1; i++) {
    const [ax, ay] = ptsXY[i], [bx, by] = ptsXY[i + 1];
    const segL = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(segL / 28));
    for (let k = (i === 0 ? 0 : 1); k <= steps; k++) {
      const t = k / steps;
      const wx = ax + (bx - ax) * t;
      const wy = ay + (by - ay) * t;
      if (dense.length) acc += Math.hypot(wx - dense[dense.length - 1][0], wy - dense[dense.length - 1][1]);
      dense.push([wx, wy, acc]);
    }
  }
  if (dense.length < 2) return grp;

  const pos = [];
  const idx = [];
  const hw = width * 0.5;
  const period = dashLen + gapLen;

  for (let i = 0; i < dense.length - 1; i++) {
    const p0 = dense[i], p1 = dense[i + 1];
    if (dashed && ((p0[2] % period) > dashLen)) continue;
    let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    const nx = -dy, ny = dx;

    const z0 = getTerrainZ(p0[0], p0[1]) + zLift;
    const z1 = getTerrainZ(p1[0], p1[1]) + zLift;
    const a = V(p0[0] + nx * hw, p0[1] + ny * hw, z0);
    const b = V(p0[0] - nx * hw, p0[1] - ny * hw, z0);
    const c = V(p1[0] + nx * hw, p1[1] + ny * hw, z1);
    const d = V(p1[0] - nx * hw, p1[1] - ny * hw, z1);
    const base = pos.length / 3;
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  if (!pos.length) return grp;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 14;
  grp.add(mesh);
  return grp;
}

function buildDrapedFill(polyLocal, toWorldXY, getTerrainZ, V, color = 0x22c55e, opacity = 0.14) {
  const shape = new THREE.Shape();
  polyLocal.forEach(([a, u], i) => (i === 0 ? shape.moveTo(a, u) : shape.lineTo(a, u)));
  shape.closePath();
  const sg = new THREE.ShapeGeometry(shape);
  const attr = sg.attributes.position;
  for (let i = 0; i < attr.count; i++) {
    const a = attr.getX(i), u = attr.getY(i);
    const [wx, wy] = toWorldXY(a, u);
    const v = V(wx, wy, getTerrainZ(wx, wy) + 3.0);
    attr.setXYZ(i, v.x, v.y, v.z);
  }
  attr.needsUpdate = true;
  sg.computeVertexNormals();
  const mesh = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  mesh.renderOrder = 12;
  return mesh;
}

/**
 * Dựng Vòng tròn ảnh hưởng TOD (R=1km, R=2km, R=3km nét đứt vàng)
 * và Ranh giới Quy hoạch Khu vực TOD (viền xanh lá + nền xanh mờ + nhãn diện tích)
 * cho cả Ga Hà Tĩnh (S=319 Ha) và Ga Vũng Áng (S=187 Ha) theo đúng 2 sơ đồ quy hoạch.
 */
export function buildTodInfluenceZones({ CFG, CORS, getTerrainZ, V, targetGroup }) {
  const specs = {
    ga_ha_tinh: {
      areaLabel: 'S = 319 Ha',
      calloutAt: [260, 1280],
      // Hai lô quy hoạch TOD Ga Hà Tĩnh (đơn vị mét: [along (+TP.HCM), up (+Bắc/TP)])
      polygons: [
        // Lô chính quanh Ga Hà Tĩnh kéo xuống phía Cao tốc Bắc Nam
        [[-780, 420], [1160, 340], [1100, -140], [1340, -260], [1220, -1120], [420, -1040], [340, -1380], [-560, -1240], [-920, -480], [-820, 420]],
        // Lô phía Bắc Đường Tránh Thành Phố
        [[-260, 560], [1040, 500], [980, 1460], [20, 1420], [-220, 920]],
      ],
      ringLabelAngles: [-2.28, -2.14, -2.02], // vị trí nhãn R=1Km, R=2Km, R=3Km ở góc dưới-trái đúng sơ đồ
    },
    ga_vung_ang: {
      areaLabel: 'S = 187 Ha',
      calloutAt: [-540, 1320],
      // Lô chữ L phía Bắc ga + dải phía Nam QL1A tại Ga Vũng Áng
      polygons: [
        [[-760, 120], [1080, 120], [1060, 740], [-180, 740], [-220, 1680], [-780, 1660]],
        [[-880, -130], [1040, -120], [980, -640], [-920, -600]],
      ],
      ringLabelAngles: [-1.05, -0.78, -0.58], // vị trí nhãn R=1Km, R=2Km, R=3Km phía dưới-phải đúng sơ đồ
    },
  };

  const boundaryMats = [];
  const fillMats = [];
  const ringMats = [];
  for (const st of CFG.stations) {
    const sp = specs[st.id];
    const cor = CORS[st.corridor];
    if (!sp || !cor) continue;
    const pC = cor.at(st.s);
    // Align local basis with station plan view: along = +TP.HCM (tx,ty), up = 90° CCW (-ty, tx)
    const tx = pC.tx, ty = pC.ty;
    const ux = -ty, uy = tx;
    const toWorldXY = (a, u) => [pC.x + tx * a + ux * u, pC.y + ty * a + uy * u];

    const stGrp = new THREE.Group();
    stGrp.name = 'TOD_Zone_' + st.id;

    // 1. Concentric dashed yellow influence rings: R = 1km, 2km, 3km
    [1000, 2000, 3000].forEach((R, ri) => {
      const segs = Math.max(96, Math.round((2 * Math.PI * R) / 90));
      const pts = [];
      for (let k = 0; k <= segs; k++) {
        const ang = (k / segs) * Math.PI * 2;
        pts.push([pC.x + Math.cos(ang) * R, pC.y + Math.sin(ang) * R]);
      }
      const w = ri === 0 ? 20 : (ri === 1 ? 24 : 28);
      const ringG = buildDrapedRibbon(pts, w, 2.2, 0xfacc15, 0.94, getTerrainZ, V, true, 120, 75);
      ringG.traverse((o) => { if (o.isMesh && o.material) ringMats.push(o.material); });
      stGrp.add(ringG);

      // Floating crisp R=1Km / R=2Km / R=3Km badge
      const lAng = sp.ringLabelAngles[ri];
      const [lx, ly] = toWorldXY(Math.cos(lAng) * R, Math.sin(lAng) * R);
      const badge = makeBadgeSprite(`R = ${ri + 1} Km`, 'rgba(255,255,255,0.96)', '#0f172a', '#ca8a04', 280, 78);
      badge.position.copy(V(lx, ly, getTerrainZ(lx, ly) + 46));
      stGrp.add(badge);
    });

    // 2. Green TOD planning boundary polygons + subtle emerald translucent fill
    for (const poly of sp.polygons) {
      const closedWorld = poly.map(([a, u]) => toWorldXY(a, u));
      closedWorld.push(closedWorld[0]);
      const fillM = buildDrapedFill(poly, toWorldXY, getTerrainZ, V, 0x22c55e, 0.14);
      const ribG = buildDrapedRibbon(closedWorld, 22, 2.6, 0x22c55e, 0.96, getTerrainZ, V, false);
      fillMats.push(fillM.material);
      ribG.traverse((o) => { if (o.isMesh && o.material) boundaryMats.push(o.material); });
      stGrp.add(fillM);
      stGrp.add(ribG);
    }

    // 3. Yellow area callout badge ("KHU VỰC TOD / S = 319 Ha" or "S = 187 Ha")
    const [cx, cy] = toWorldXY(sp.calloutAt[0], sp.calloutAt[1]);
    const callout = makeTwoLineCallout('KHU VỰC TOD', sp.areaLabel, 490, 154);
    callout.position.copy(V(cx, cy, getTerrainZ(cx, cy) + 125));
    stGrp.add(callout);

    targetGroup.add(stGrp);
  }

  return {
    // Soften thick green TOD overlay & yellow dashed rings when zoomed in close so houses stay crisp & unobstructed
    update(camDist) {
      const t = Math.max(0, Math.min(1, (camDist - 260) / 860));
      const fOp = 0.02 + 0.12 * t;
      const bOp = 0.22 + 0.74 * t;
      const rOp = 0.10 + 0.84 * t;
      for (let i = 0; i < fillMats.length; i++) fillMats[i].opacity = fOp;
      for (let i = 0; i < boundaryMats.length; i++) boundaryMats[i].opacity = bOp;
      for (let i = 0; i < ringMats.length; i++) ringMats[i].opacity = rOp;
    },
  };
}
