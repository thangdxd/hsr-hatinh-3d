import * as THREE from 'three';

function makeStationSignTexture(titleVi, subEn) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 220;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);

  // Dark brushed anodized fascia glass with beveled brushed brass/gold frame
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, 'rgba(13, 21, 36, 0.96)');
  grad.addColorStop(1, 'rgba(22, 34, 56, 0.96)');
  g.fillStyle = grad;
  g.beginPath();
  g.roundRect(10, 10, c.width - 20, c.height - 20, 22);
  g.fill();
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 5;
  g.stroke();

  // Emblem stripe & HSR wing motif
  g.fillStyle = '#dc2626';
  g.fillRect(42, 40, 12, 140);
  g.fillStyle = '#f59e0b';
  g.fillRect(60, 40, 5, 140);

  g.fillStyle = '#ffffff';
  g.font = '700 80px "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(titleVi.toUpperCase(), c.width * 0.53, 86);

  g.fillStyle = '#fde68a';
  g.font = '600 28px "Segoe UI", Arial, sans-serif';
  g.fillText(subEn, c.width * 0.53, 152);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLedBoardTexture(destText, timeText) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#09111e';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#38bdf8';
  g.lineWidth = 5;
  g.strokeRect(4, 4, 504, 120);
  g.fillStyle = '#38bdf8';
  g.font = '700 26px "Segoe UI", monospace';
  g.fillText('ĐSTĐC 350 · ' + timeText, 22, 44);
  g.fillStyle = '#fde047';
  g.font = '700 32px "Segoe UI", sans-serif';
  g.fillText(destText, 22, 94);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGrandPlazaPaverTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');

  // Warm honed limestone/travertine field with geometric charcoal granite band inlays
  g.fillStyle = '#ebe4d8';
  g.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const shade = ((x * 37 + y * 53) % 13) - 6;
      const base = 232 + shade;
      g.fillStyle = `rgb(${base}, ${base - 6}, ${base - 17})`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }
  // Fine subtle micro-speckle texture for granite crispness up close
  g.fillStyle = 'rgba(110, 98, 84, 0.08)';
  for (let i = 0; i < 1800; i++) {
    const px = (i * 197) % 512;
    const py = (i * 313) % 512;
    g.fillRect(px, py, 2, 2);
  }
  // Dark basalt accent grid lines every 4th slab
  g.strokeStyle = 'rgba(71, 85, 105, 0.45)';
  g.lineWidth = 4;
  g.strokeRect(2, 2, 508, 508);
  g.beginPath();
  g.moveTo(256, 0); g.lineTo(256, 512);
  g.moveTo(0, 256); g.lineTo(512, 256);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.11, 0.11); // matches Shape/Extrude meter UVs cleanly!
  tex.anisotropy = 8;
  return tex;
}

function makeTotemWayfindingTex(topLabel, midLabel, accent = '#0ea5e9') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#0f172a';
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = accent;
  g.fillRect(0, 0, 256, 92);
  g.fillStyle = '#ffffff';
  g.font = '800 38px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.fillText('HSR 350', 128, 60);

  g.fillStyle = '#f8fafc';
  g.font = '700 28px "Segoe UI", sans-serif';
  g.fillText(topLabel, 128, 180);
  g.fillStyle = '#fbbf24';
  g.font = '600 24px "Segoe UI", sans-serif';
  g.fillText(midLabel, 128, 240);

  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 3;
  g.strokeRect(20, 285, 216, 150);
  g.fillStyle = '#38bdf8';
  g.font = '700 22px "Segoe UI", sans-serif';
  g.fillText('LỐI VÀO SẢNH ↑', 128, 345);
  g.fillStyle = '#cbd5e1';
  g.font = '600 19px "Segoe UI", sans-serif';
  g.fillText('BRT · TAXI · METRO', 128, 395);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dựng Nhà ga Đường sắt Tốc độ cao Quốc tế Flagship ("Chim Hạc / Cánh Phượng" Diagrid)
 * & Quảng trường Nghệ thuật Cảnh quan Đô thị NẰM GỌN TRONG RANH GIỚI Ô ĐẤT (`campus_len × campus_wid`).
 */
export function buildInternationalStation({ cor, st, getTerrainZ, V, targetGroup, nightGlowList, texLib }) {
  const p = cor.at(st.s);
  const ph = st.phia === -1 ? -1 : 1;
  const isElev = st.elevation_mode === 'TREN_CAO';
  const zRail = p.fg;
  const zEg = getTerrainZ(p.x, p.y);
  const ang = Math.atan2(p.ty, p.tx);

  const grp = new THREE.Group();
  grp.position.copy(V(p.x, p.y, 0));
  grp.rotation.y = ang;

  const paverTex = makeGrandPlazaPaverTex();

  // Architectural PBR Materials
  const matShellTop   = new THREE.MeshStandardMaterial({ map: texLib.titaniumRoof, color: 0xffffff, roughness: 0.22, metalness: 0.36, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
  const matWoodSoffit = new THREE.MeshStandardMaterial({ map: texLib.woodSoffit, color: 0xffffff, emissive: 0x6b3a10, emissiveIntensity: 0.10, roughness: 0.50, metalness: 0.06, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
  const matSkylight   = new THREE.MeshStandardMaterial({ map: texLib.glassAlbedo, color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.16, roughness: 0.06, metalness: 0.86, transparent: true, opacity: 0.60, side: THREE.DoubleSide });
  const matCurtain    = new THREE.MeshStandardMaterial({ map: texLib.glassAlbedo, emissiveMap: texLib.glassEmissive, color: 0xc8e8ff, emissive: 0xffe4a0, emissiveIntensity: 0.20, roughness: 0.07, metalness: 0.86, transparent: true, opacity: 0.84, side: THREE.DoubleSide });
  const matSteel      = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.20, metalness: 0.82 });
  const matDarkSteel  = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.30, metalness: 0.76 });
  const matGranite    = new THREE.MeshStandardMaterial({ map: paverTex, color: 0xfaf7f0, roughness: 0.56, metalness: 0.04 });
  const matBasalt     = new THREE.MeshStandardMaterial({ map: texLib.plazaStone, color: 0x334155, roughness: 0.52, metalness: 0.12 });
  const matTravertine = new THREE.MeshStandardMaterial({ map: texLib.plazaStone, color: 0xefe7d6, roughness: 0.48, metalness: 0.04 });
  const matConcrete   = new THREE.MeshStandardMaterial({ map: texLib.concreteTex, color: 0xe2dcd0, roughness: 0.78 });
  const matSafetyYel  = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.24, roughness: 0.42 });
  const matPsdGlass   = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.06, metalness: 0.72, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
  const matGoldFascia = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.36, roughness: 0.22, metalness: 0.72 });
  const matLedStrip   = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef3c7, emissiveIntensity: 1.05 });
  const matAquaGlow   = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.12, metalness: 0.45 });
  const matAsphalt    = new THREE.MeshStandardMaterial({ map: texLib.asphaltTex, color: 0xffffff, roughness: 0.84 });
  const matLawn       = new THREE.MeshStandardMaterial({ color: 0x38843b, roughness: 0.86 });
  const matFlowers    = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.75 });
  const matPool       = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.28, roughness: 0.06, metalness: 0.84 });
  const matJetWater   = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.22, roughness: 0.08, transparent: true, opacity: 0.68 });
  const matTrunk      = new THREE.MeshStandardMaterial({ color: 0x543c2c, roughness: 0.90 });
  const matFoliage    = new THREE.MeshStandardMaterial({ map: texLib.leafCrownTex, alphaTest: 0.38, color: 0x99c27c, roughness: 0.82, side: THREE.DoubleSide });
  const matLeafAtlas  = new THREE.MeshStandardMaterial({ map: texLib.leafAtlasTex, alphaTest: 0.36, color: 0xa2cc80, roughness: 0.80, side: THREE.DoubleSide });
  const matHallGlow   = new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xfde68a, emissiveIntensity: 0.42, roughness: 0.38 });

  nightGlowList.push(
    { mat: matCurtain, base: 0.12, night: 0.95 },
    { mat: matSkylight, base: 0.14, night: 0.78 },
    { mat: matWoodSoffit, base: 0.08, night: 0.52 },
    { mat: matLedStrip, base: 0.78, night: 2.2 },
    { mat: matGoldFascia, base: 0.34, night: 1.35 },
    { mat: matAquaGlow, base: 0.22, night: 1.45 },
    { mat: matHallGlow, base: 0.30, night: 1.30 }
  );

  const shellGrp = new THREE.Group();
  grp.add(shellGrp);
  let targetContainer = shellGrp;

  const addBox = (lx, ly, lz, sx, sy, sz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(lx, ly, lz);
    targetContainer.add(m);
    return m;
  };
  const addBeam = (p0, p1, r0, r1, mat) => {
    const len = p0.distanceTo(p1);
    if (len < 0.05) return null;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 8), mat);
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    targetContainer.add(m);
    return m;
  };

  // ==========================================================================
  // 1. INTERNATIONAL 410m GRANITE PLATFORMS, PSD GLASS DOORS & LED BOARDS
  // ==========================================================================
  const platLen = 410;
  const platTop = zRail + 1.28;
  for (const sg of [-1, 1]) {
    const uIn = sg * 10.1, uOut = sg * 20.5;
    const uMid = (uIn + uOut) * 0.5, pW = Math.abs(uOut - uIn);

    addBox(0, zRail + 0.55, sg * 10.5, platLen, 0.95, 0.8, matDarkSteel);
    addBox(0, platTop - 0.18, uMid, platLen, 0.36, pW, matTravertine);
    addBox(0, platTop + 0.01, uMid, platLen - 6, 0.02, 2.8, matBasalt);
    addBox(0, platTop + 0.02, sg * 11.15, platLen - 4, 0.03, 0.44, matSafetyYel);

    const uPsd = sg * 10.22;
    addBox(0, platTop + 1.05, uPsd, platLen - 10, 2.05, 0.08, matPsdGlass);
    addBox(0, platTop + 2.12, uPsd, platLen - 10, 0.18, 0.18, matDarkSteel);
    addBox(0, platTop + 2.22, uPsd, platLen - 10, 0.06, 0.22, matGoldFascia);

    const postGeo = new THREE.BoxGeometry(0.14, 2.1, 0.16);
    const nPosts = Math.floor((platLen - 12) / 5.2);
    const postIM = new THREE.InstancedMesh(postGeo, matSteel, nPosts + 1);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i <= nPosts; i++) {
      m4.makeTranslation(-(platLen - 12) * 0.5 + i * 5.2, platTop + 1.05, uPsd);
      postIM.setMatrixAt(i, m4);
    }
    postIM.instanceMatrix.needsUpdate = true;
    shellGrp.add(postIM);

    for (const bx of [-135, -90, -45, 0, 45, 90, 135]) {
      addBox(bx, platTop + 0.26, sg * 15.6, 5.8, 0.46, 1.4, matWoodSoffit);
      addBox(bx, platTop + 0.62, sg * 15.6, 5.5, 0.34, 0.14, matDarkSteel);
    }
    for (const ex of [-58, 58]) {
      addBox(ex, platTop + 1.85, sg * 16.4, 12.0, 3.7, 3.4, matCurtain);
      addBox(ex, platTop + 3.75, sg * 16.4, 12.8, 0.22, 3.8, matSteel);
    }

    const ledTex = makeLedBoardTexture(sg > 0 ? 'HÀ NỘI · 350 KM/H' : 'TP.HCM · 350 KM/H', '08:45 ĐÚNG GIỜ');
    const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });
    for (const lx of [-110, -36, 36, 110]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.05, 3.9), ledMat);
      board.position.set(lx, platTop + 3.6, sg * 13.2);
      shellGrp.add(board);
      addBox(lx, platTop + 4.45, sg * 13.2, 0.1, 0.85, 2.4, matDarkSteel);
    }
  }
  addBox(0, zRail - 0.85, 0, platLen + 32, 1.5, 42.5, matConcrete);

  // ==========================================================================
  // 2. FLAGSHIP SWEEPING DIAGRID "PHOENIX WING" TERMINAL SHELL (356m)
  // ==========================================================================
  const halfL = 178;
  const segX = 52, segU = 34;
  const uLeft0 = ph > 0 ? -25.0 : -48.5;
  const uRight1 = ph > 0 ? 48.5 : 25.0;

  const canopyYAt = (lx, u) => {
    const absX = Math.abs(lx) / halfL;
    const dome = 6.8 * Math.exp(-((lx / 68) ** 2));
    const wave = 1.05 * Math.cos(lx / 16.5) * (1 - absX * 0.45);
    const wingLift = 2.6 * (1 - Math.cos(Math.min(1, Math.abs(u) / 34) * Math.PI * 0.5)) * (1 - absX * 0.58);
    const eaveCurl = (ph * u > 14) ? 3.3 * Math.exp(-((lx / 78) ** 2)) * Math.pow((Math.abs(u) - 14) / 34, 1.18) : 0;
    const tipDrop = -3.1 * Math.pow(absX, 2.4);
    const centerVault = 3.2 * Math.cos(Math.min(Math.PI * 0.5, (u / 14) * Math.PI * 0.5));
    return zRail + 9.6 + dome + wave + wingLift + eaveCurl + tipDrop + centerVault;
  };

  const buildShellSurf = (yOff, mat, uA, uB, sU) => {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i <= segX; i++) {
      const lx = -halfL + (2 * halfL * i) / segX;
      for (let j = 0; j <= sU; j++) {
        const u = uA + ((uB - uA) * j) / sU;
        const taper = 1.0 - 0.14 * Math.pow(Math.abs(lx) / halfL, 2.2);
        const uTapered = u * taper;
        pos.push(lx, canopyYAt(lx, uTapered) + yOff, uTapered);
        uvs.push(i / segX, j / sU);
      }
    }
    for (let i = 0; i < segX; i++) {
      for (let j = 0; j < sU; j++) {
        const a = i * (sU + 1) + j, b = a + 1, c = a + (sU + 1), d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  };

  // Titanium aluminum upper wings + recessed warm timber soffits + twin crystal skylight ribbons!
  shellGrp.add(buildShellSurf(0.36, matShellTop, uLeft0, -6.5, 12));
  shellGrp.add(buildShellSurf(0.36, matShellTop, 6.5, uRight1, 14));
  shellGrp.add(buildShellSurf(0.0, matWoodSoffit, uLeft0 + 0.8, -6.8, 10));
  shellGrp.add(buildShellSurf(0.0, matWoodSoffit, 6.8, uRight1 - 0.8, 12));
  shellGrp.add(buildShellSurf(0.50, matSkylight, -6.8, 6.8, 10));

  // Exposed Steel Diagrid Lattice under skylight & soaring eave
  for (let lx = -144; lx <= 120; lx += 24) {
    const lxNext = lx + 24;
    for (const uPt of [-14.0, -5.8, 0.0, 5.8, 14.0]) {
      const uNext = uPt + 5.8;
      if (uNext <= 15.0) {
        addBeam(new THREE.Vector3(lx, canopyYAt(lx, uPt) - 0.16, uPt), new THREE.Vector3(lxNext, canopyYAt(lxNext, uNext) - 0.16, uNext), 0.17, 0.17, matSteel);
        addBeam(new THREE.Vector3(lx, canopyYAt(lx, uNext) - 0.16, uNext), new THREE.Vector3(lxNext, canopyYAt(lxNext, uPt) - 0.16, uPt), 0.17, 0.17, matSteel);
      }
    }
  }

  // Sculpted Architectural Brise-Soleil Sun Fins & Parametric Arch Ribs + V-Tree Steel Columns
  for (let lx = -144; lx <= 144; lx += 24) {
    const taper = 1.0 - 0.16 * Math.pow(Math.abs(lx) / halfL, 2.2);
    const uA = uLeft0 * taper, uB = uRight1 * taper;
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const u = uA + ((uB - uA) * k) / 12;
      pts.push(new THREE.Vector3(lx, canopyYAt(lx, u) - 0.14, u));
    }
    for (let k = 0; k < pts.length - 1; k++) {
      addBeam(pts[k], pts[k + 1], 0.30, 0.30, matSteel);
    }
    // Dual warm gold + cyan architectural LED edge cove strips along soaring wingtip eave
    const edgeU = ph > 0 ? uB : uA;
    const pFront = new THREE.Vector3(lx, canopyYAt(lx, edgeU) - 0.06, edgeU);
    if (lx < 144) {
      const taperN = 1.0 - 0.16 * Math.pow(Math.abs(lx + 24) / halfL, 2.2);
      const edgeUN = (ph > 0 ? uRight1 : uLeft0) * taperN;
      const pFrontN = new THREE.Vector3(lx + 24, canopyYAt(lx + 24, edgeUN) - 0.06, edgeUN);
      addBeam(pFront, pFrontN, 0.24, 0.24, matGoldFascia);
      addBeam(pFront.clone().add(new THREE.Vector3(0, 0.34, -ph * 0.45)), pFrontN.clone().add(new THREE.Vector3(0, 0.34, -ph * 0.45)), 0.16, 0.16, matDarkSteel);
    }

    // V-Tree Steel Columns supporting platform canopies
    for (const uz of [-15.4, 15.4]) {
      const yCrown = canopyYAt(lx, uz) - 0.2;
      const yMid = platTop + (yCrown - platTop) * 0.45;
      addBeam(new THREE.Vector3(lx, platTop, uz), new THREE.Vector3(lx, yMid, uz), 0.58, 0.36, matSteel);
      for (const [dx, dz] of [[-4.8, -3.2], [4.8, -3.2], [-4.8, 3.2], [4.8, 3.2]]) {
        const yT = canopyYAt(lx + dx, uz + dz) - 0.1;
        addBeam(new THREE.Vector3(lx, yMid - 0.2, uz), new THREE.Vector3(lx + dx, yT, uz + dz), 0.26, 0.18, matSteel);
      }
    }
  }

  for (const endSgn of [-1, 1]) {
    for (const sg of [-1, 1]) {
      addBox(endSgn * 188, platTop + 4.9, sg * 15.2, 34, 0.28, 10.6, matShellTop);
      addBeam(new THREE.Vector3(endSgn * 188, platTop, sg * 15.4), new THREE.Vector3(endSgn * 188, platTop + 4.85, sg * 15.4), 0.42, 0.28, matSteel);
    }
  }

  // ==========================================================================
  // 3. GRAND ILLUMINATED GLASS CONCOURSE ATRIUM + INTERIOR HALL & PORTICO
  // ==========================================================================
  const hallLen = 152;
  const yGround = zEg;
  const yHallBot = isElev ? Math.max(yGround, zRail - 6.2) : yGround;
  const yRoofFront = canopyYAt(0, ph * 44.5) - 0.4;

  // Warm marble interior floor slab + illuminated ticketing lobby islands + escalators visible through glass!
  addBox(0, yGround + 0.35, ph * 26.0, hallLen - 6, 0.7, 17.5, matTravertine);
  addBox(0, yGround + 0.74, ph * 25.0, hallLen - 14, 0.08, 13.0, matHallGlow);
  for (const tx of [-38, -14, 14, 38]) {
    addBox(tx, yGround + 1.35, ph * 27.5, 11.0, 1.15, 2.2, matDarkSteel);
    addBox(tx, yGround + 2.02, ph * 27.5, 10.4, 0.18, 2.4, matGoldFascia);
    addBox(tx, yGround + 3.25, ph * 27.5, 6.2, 0.65, 0.35, matAquaGlow);
  }
  // Twin diagonal escalator & sky-mezzanine trusses connecting forecourt lobby up to 2nd level / platforms
  for (const sd of [-1, 1]) {
    const pEsc0 = new THREE.Vector3(sd * 24, yGround + 1.0, ph * 29.0);
    const pEsc1 = new THREE.Vector3(sd * 24, yHallBot + 0.8, ph * 19.5);
    addBeam(pEsc0, pEsc1, 1.3, 1.3, matSteel);
    addBeam(pEsc0.clone().add(new THREE.Vector3(0, 1.15, 0)), pEsc1.clone().add(new THREE.Vector3(0, 1.15, 0)), 0.18, 0.18, matGoldFascia);
  }

  // Curved Canted Glass Atrium Facade + Diagrid Mullions
  const fPts = [], fUvs = [], fIdx = [];
  const fSegX = 32;
  for (let i = 0; i <= fSegX; i++) {
    const lx = -hallLen * 0.5 + (hallLen * i) / fSegX;
    const bow = 6.2 * Math.cos((lx / (hallLen * 0.5)) * Math.PI * 0.5);
    const zBot = ph * (32.5 + bow * 0.65);
    const zTop = ph * (37.5 + bow * 1.08);
    const yTop = canopyYAt(lx, zTop) - 0.15;
    fPts.push(lx, yGround, zBot, lx, yTop, zTop);
    fUvs.push((i / fSegX) * 4, 0, (i / fSegX) * 4, 1);
  }
  for (let i = 0; i < fSegX; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    fIdx.push(a, c, b, b, c, d);
  }
  const facGeo = new THREE.BufferGeometry();
  facGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPts, 3));
  facGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
  facGeo.setIndex(fIdx);
  facGeo.computeVertexNormals();
  shellGrp.add(new THREE.Mesh(facGeo, matCurtain));

  for (let i = 0; i <= fSegX; i += 2) {
    const lx = -hallLen * 0.5 + (hallLen * i) / fSegX;
    const bow = 6.2 * Math.cos((lx / (hallLen * 0.5)) * Math.PI * 0.5);
    const zBot = ph * (32.5 + bow * 0.65);
    const zTop = ph * (37.5 + bow * 1.08);
    const yTop = canopyYAt(lx, zTop) - 0.15;
    addBeam(new THREE.Vector3(lx, yGround, zBot), new THREE.Vector3(lx, yTop, zTop), 0.22, 0.18, matSteel);
  }
  for (const frac of [0.35, 0.68]) {
    for (let i = 0; i < fSegX; i += 2) {
      const lx0 = -hallLen * 0.5 + (hallLen * i) / fSegX;
      const lx1 = -hallLen * 0.5 + (hallLen * (i + 2)) / fSegX;
      const b0 = 6.2 * Math.cos((lx0 / (hallLen * 0.5)) * Math.PI * 0.5);
      const b1 = 6.2 * Math.cos((lx1 / (hallLen * 0.5)) * Math.PI * 0.5);
      const z0 = ph * (32.5 + 5.0 * frac + b0 * (0.65 + 0.43 * frac));
      const z1 = ph * (32.5 + 5.0 * frac + b1 * (0.65 + 0.43 * frac));
      const y0 = yGround + (canopyYAt(lx0, z0) - yGround) * frac;
      const y1 = yGround + (canopyYAt(lx1, z1) - yGround) * frac;
      addBeam(new THREE.Vector3(lx0, y0, z0), new THREE.Vector3(lx1, y1, z1), 0.16, 0.16, matSteel);
    }
  }
  for (const sd of [-1, 1]) {
    addBox(sd * hallLen * 0.5, (yGround + yRoofFront) * 0.5, ph * 26.5, 0.4, yRoofFront - yGround, 19, matCurtain);
  }

  // Grand Cantilevered Terminal Entrance Portico Canopy + Automatic Glass Sliding Gate Frames!
  const portZ = ph * 41.2;
  addBox(0, yGround + 4.9, portZ, 52, 0.36, 7.6, matShellTop);
  addBox(0, yGround + 4.65, portZ, 50, 0.18, 7.0, matWoodSoffit);
  addBox(0, yGround + 4.78, portZ + ph * 3.7, 52, 0.10, 0.24, matGoldFascia);
  for (const gx of [-22, -7.5, 7.5, 22]) {
    addBeam(new THREE.Vector3(gx, yGround, portZ + ph * 2.8), new THREE.Vector3(gx, yGround + 4.7, portZ + ph * 2.8), 0.26, 0.20, matSteel);
  }

  // Illuminated Station Crest Signboard mounted cleanly onto front facade
  const signTex = makeStationSignTexture(
    st.ten,
    st.id === 'ga_ha_tinh' ? 'HA TINH INTERNATIONAL HSR TERMINAL' : 'VUNG ANG INTERNATIONAL HSR HUB'
  );
  const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(38, 7.4), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
  signBoard.position.set(0, yRoofFront - 2.4, ph * 44.2);
  if (ph < 0) signBoard.rotation.y = Math.PI;
  shellGrp.add(signBoard);

  // Elevated Viaduct Piers & Seamless Vehicle Drop-off Ramp
  const yDropDeck = isElev ? yHallBot + 0.2 : yGround + 0.6;
  if (isElev && yDropDeck - yGround > 3.0) {
    const rampZ = ph * 46.5;
    addBox(0, yDropDeck - 0.5, rampZ, 128, 1.0, 11.0, matConcrete);
    addBox(0, yDropDeck + 0.05, rampZ, 128, 0.10, 9.6, matAsphalt);
    addBox(0, yDropDeck + 0.35, rampZ + ph * 5.2, 128, 0.55, 0.35, matSteel);
    for (const sgn of [-1, 1]) {
      const rPts = 14;
      for (let k = 0; k < rPts; k++) {
        const tm = (k + 0.5) / rPts;
        const lx = sgn * (64 + tm * 92);
        const yM = (yGround + 0.6) + (yDropDeck - (yGround + 0.6)) * (1 - (3 * tm * tm - 2 * tm * tm * tm));
        const lz = rampZ + ph * (tm * 11.0);
        const segM = addBox(lx, yM - 0.42, lz, 7.4, 0.85, 9.0, matConcrete);
        segM.rotation.z = sgn * ((yDropDeck - yGround) / 92) * 0.85;
        addBox(lx, yM + 0.04, lz, 7.4, 0.08, 7.8, matAsphalt).rotation.z = segM.rotation.z;
      }
    }
    const zBotPier = yGround - 3.5;
    for (let ds = -200; ds <= 200; ds += 25) {
      const ps = cor.at(st.s + ds);
      const yTop = ps.fg - 1.5, h = Math.max(4, yTop - zBotPier);
      for (const uOff of [-14.5, 0, 14.5]) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.55, h, 12), matConcrete);
        pier.position.set(ds, zBotPier + h * 0.5, uOff);
        shellGrp.add(pier);
      }
      addBox(ds, yTop - 0.55, 0, 2.5, 1.4, 38, matConcrete);
      if (Math.abs(ds) <= 65) {
        const hR = Math.max(3, yDropDeck - 1.0 - zBotPier);
        const rPier = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.05, hR, 10), matConcrete);
        rPier.position.set(ds, zBotPier + hR * 0.5, rampZ);
        shellGrp.add(rPier);
      }
    }
  }

  // Switch addBox/addBeam back to main grp so Civic Plaza stays visible when real SKP station replaces procedural shell!
  targetContainer = grp;

  // ==========================================================================
  // 4. FLAGSHIP CIVIC PLAZA ARCHITECTURE (STRICTLY INSIDE DESIGNATED PARCEL!)
  // ==========================================================================
  const campL = Number(st.campus_len) || 600;
  const campW = Number(st.campus_wid) || 112;
  const campHalfL = campL * 0.5;
  const backW = 16.0;
  const neckF = 20.0;
  const frontW = st.id === 'ga_ha_tinh' ? 98.0 : Math.min(84.0, campW * 0.72);

  let zGroundMin = zEg, zGroundMax = zEg;
  for (const fx of [-0.4, 0, 0.4]) for (const fz of [-0.3, 0, 0.3]) {
    const wx = p.x + p.tx * (fx * campL) - p.nx * (fz * frontW);
    const wy = p.y + p.ty * (fx * campL) - p.ny * (fz * frontW);
    const zS = getTerrainZ(wx, wy);
    if (zS < zGroundMin) zGroundMin = zS;
    if (zS > zGroundMax) zGroundMax = zS;
  }
  const zApron = zGroundMax + 0.55;
  const apronH = Math.max(2.0, zApron - zGroundMin + 2.5);

  const poly2D = [
    [-campHalfL, -ph * backW],
    [campHalfL, -ph * backW],
    [campHalfL, ph * neckF],
    [160, ph * neckF],
    [118, ph * frontW],
    [-118, ph * frontW],
    [-160, ph * neckF],
    [-campHalfL, ph * neckF],
  ];
  if (ph < 0) poly2D.reverse();

  const pShape = new THREE.Shape();
  poly2D.forEach(([x, z], i) => (i === 0 ? pShape.moveTo(x, -z) : pShape.lineTo(x, -z)));
  pShape.closePath();
  const campGeo = new THREE.ExtrudeGeometry(pShape, { depth: apronH, bevelEnabled: false });
  campGeo.rotateX(-Math.PI / 2);
  const campMesh = new THREE.Mesh(campGeo, matGranite);
  campMesh.position.set(0, zApron - apronH, 0);
  grp.add(campMesh);

  // Granite + Gold Architectural Perimeter Coping around Parcel
  for (let i = 0; i < poly2D.length; i++) {
    const [x0, z0] = poly2D[i];
    const [x1, z1] = poly2D[(i + 1) % poly2D.length];
    addBeam(new THREE.Vector3(x0, zApron + 0.16, z0), new THREE.Vector3(x1, zApron + 0.16, z1), 0.36, 0.36, matTravertine);
  }

  // Geometric Basalt Promenade Ribs & Ceremonial Arrival Carpet Leading Straight to Main Doors
  const plazaMidZ = ph * ((54 + frontW - 10) * 0.5);
  const plazaDepth = frontW - 58;
  addBox(0, zApron + 0.02, plazaMidZ, 212, 0.04, 2.2, matBasalt);
  for (const gx of [-86, -42, -20, 20, 42, 86]) {
    addBox(gx, zApron + 0.02, ph * ((48 + frontW - 12) * 0.5), 1.4, 0.04, plazaDepth + 12, matBasalt);
  }

  // 1) HERO PIECE: Multi-Tier Musical Lotus Reflecting Pool, Curved Rim Benches & Water Jets
  const poolR = Math.min(13.0, plazaDepth * 0.36);
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(poolR + 0.2, poolR + 4.4, 48), matBasalt);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.set(0, zApron + 0.03, plazaMidZ);
  grp.add(outerRing);

  const rimWall = new THREE.Mesh(new THREE.CylinderGeometry(poolR + 0.85, poolR + 1.35, 0.58, 44), matTravertine);
  rimWall.position.set(0, zApron + 0.29, plazaMidZ); grp.add(rimWall);
  const rimLed = new THREE.Mesh(new THREE.TorusGeometry(poolR + 0.55, 0.09, 8, 44), matAquaGlow);
  rimLed.rotation.x = Math.PI / 2;
  rimLed.position.set(0, zApron + 0.60, plazaMidZ); grp.add(rimLed);

  const poolWater = new THREE.Mesh(new THREE.CylinderGeometry(poolR, poolR, 0.62, 44), matPool);
  poolWater.position.set(0, zApron + 0.32, plazaMidZ); grp.add(poolWater);

  // Curved Architectural Timber-Topped Seating Benches flanking the Fountain Amphitheater
  for (let bi = 0; bi < 6; bi++) {
    const ba = (bi / 6) * Math.PI * 2 + 0.26;
    const br = poolR + 2.8;
    const bench = addBox(Math.cos(ba) * br, zApron + 0.34, plazaMidZ + Math.sin(ba) * br, 4.2, 0.44, 1.05, matWoodSoffit);
    bench.rotation.y = -ba + Math.PI / 2;
  }

  // Two-Tier Brushed Gold & Stainless Steel "Lotus Blooming" Monument + Shimmering Water Jets!
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 1.2, 24), matBasalt);
  pedestal.position.set(0, zApron + 0.85, plazaMidZ); grp.add(pedestal);
  for (let tier = 0; tier < 2; tier++) {
    const count = tier === 0 ? 8 : 6;
    const rad = tier === 0 ? 2.15 : 1.35;
    const hPet = tier === 0 ? 5.6 : 8.2;
    const tilt = tier === 0 ? 0.42 : 0.24;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + tier * 0.28;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.88 - tier * 0.16, hPet, 7), (k + tier) % 2 === 0 ? matGoldFascia : matSteel);
      petal.position.set(Math.cos(a) * rad, zApron + 1.2 + hPet * 0.42, plazaMidZ + Math.sin(a) * rad);
      petal.rotation.z = -Math.cos(a) * tilt;
      petal.rotation.x = Math.sin(a) * tilt;
      grp.add(petal);
    }
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 11.8, 12), matGoldFascia);
  spire.position.set(0, zApron + 6.4, plazaMidZ); grp.add(spire);

  // Translucent fountain spray nozzles arcing around inner & outer water rings!
  for (let j = 0; j < 12; j++) {
    const a = (j / 12) * Math.PI * 2;
    const jr = poolR * 0.68;
    const jetH = 2.6 + (j % 2) * 1.1;
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, jetH, 8), matJetWater);
    jet.position.set(Math.cos(a) * jr, zApron + 0.6 + jetH * 0.5, plazaMidZ + Math.sin(a) * jr);
    jet.rotation.z = Math.cos(a) * 0.18;
    jet.rotation.x = -Math.sin(a) * 0.18;
    grp.add(jet);
  }

  // 2) FLANKING TERRACED BOTANICAL POCKET PARKS, WAVE PERGOLAS & ROYAL PALMS
  for (const sd of [-1, 1]) {
    const gx = sd * 56;
    const bedW = 54, bedD = Math.max(12, plazaDepth * 0.54);
    addBox(gx, zApron + 0.26, plazaMidZ, bedW, 0.52, bedD, matTravertine);
    addBox(gx, zApron + 0.54, plazaMidZ, bedW - 3, 0.10, bedD - 2.6, matLawn);
    // Border flower ribbons along planter edges
    addBox(gx, zApron + 0.62, plazaMidZ - ph * (bedD * 0.36), bedW - 5, 0.22, 1.3, matFlowers);

    // Sculpted Parametric Wave Timber & Steel Pergola Walkways
    for (let px = -18; px <= 18; px += 6) {
      const archH = 4.1 + 0.55 * Math.cos((px / 18) * Math.PI);
      addBox(gx + px, zApron + archH * 0.5, plazaMidZ - ph * 2.8, 0.26, archH, 0.32, matDarkSteel);
      addBox(gx + px, zApron + archH * 0.5, plazaMidZ + ph * 2.8, 0.26, archH, 0.32, matDarkSteel);
      addBox(gx + px, zApron + archH + 0.14, plazaMidZ, 0.38, 0.26, 7.6, matWoodSoffit);
    }
    addBox(gx, zApron + 4.45, plazaMidZ, 40, 0.16, 6.2, matSkylight);

    // Rich 3D Crossed Leaf-Atlas Shade Trees + Tall Ornamental Palms inside garden planters!
    for (let tx = -20; tx <= 20; tx += 10) {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 3.8, 7), matTrunk);
      tr.position.set(gx + tx, zApron + 2.3, plazaMidZ + ph * 4.2); grp.add(tr);
      for (const [ry, rx, dy] of [[0.15, 0.28, 5.2], [1.25, -0.25, 5.1], [2.2, 1.15, 5.8], [0.8, 0.5, 4.7]]) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.2), (tx / 10) % 2 === 0 ? matFoliage : matLeafAtlas);
        card.rotation.set(rx, ry, 0);
        card.position.set(gx + tx, zApron + dy, plazaMidZ + ph * 4.2);
        grp.add(card);
      }
    }
  }

  // Sculptural Paired Welcome Totems & Ornamental Palms framing Plaza Arrival Axis
  const totemTexL = makeTotemWayfindingTex('GA HÀNH KHÁCH', 'CHECK-IN · VIP', '#0ea5e9');
  const totemTexR = makeTotemWayfindingTex('XE BUÝT · TAXI', 'KISS & RIDE', '#f59e0b');
  const totemMatL = new THREE.MeshBasicMaterial({ map: totemTexL });
  const totemMatR = new THREE.MeshBasicMaterial({ map: totemTexR });
  for (const [sd, tMat] of [[-1, totemMatL], [1, totemMatR]]) {
    const tx = sd * 21.5, tz = ph * 51.0;
    addBox(tx, zApron + 2.2, tz, 1.6, 4.4, 0.45, matDarkSteel);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 3.4), tMat);
    screen.position.set(tx, zApron + 2.3, tz + ph * 0.24);
    if (ph < 0) screen.rotation.y = Math.PI;
    grp.add(screen);

    // Sleek Royal Palm near arrival porticos
    const palmZ = ph * 49.0;
    const pTrk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 7.6, 8), matTrunk);
    pTrk.position.set(sd * 32.0, zApron + 3.8, palmZ); grp.add(pTrk);
    for (let fk = 0; fk < 6; fk++) {
      const fa = (fk / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.4), matLeafAtlas);
      frond.position.set(sd * 32.0 + Math.cos(fa) * 1.4, zApron + 7.6, palmZ + Math.sin(fa) * 1.4);
      frond.rotation.set(-0.35, -fa, 0);
      grp.add(frond);
    }
  }

  // Architectural Glowing Pedestrian Bollards flanking central promenade
  for (let bz = 52; bz <= frontW - 18; bz += 8.5) {
    for (const bx of [-16.5, 16.5]) {
      addBox(bx, zApron + 0.48, ph * bz, 0.24, 0.96, 0.24, matDarkSteel);
      addBox(bx, zApron + 0.88, ph * bz, 0.26, 0.14, 0.26, matLedStrip);
    }
  }

  // 3) Double-Arm Designer Plaza Streetlamps
  for (let lx = -96; lx <= 96; lx += 24) {
    if (Math.abs(lx) < 18) continue;
    const poleZ = ph * (frontW - 4.2);
    addBox(lx, zApron + 3.5, poleZ, 0.24, 7.0, 0.24, matDarkSteel);
    addBox(lx, zApron + 7.0, poleZ - ph * 0.9, 0.36, 0.18, 2.0, matLedStrip);
    addBox(lx, zApron + 7.0, poleZ + ph * 0.9, 0.36, 0.18, 2.0, matLedStrip);
  }

  // 4) Integrated Covered Kiss-and-Ride Taxi & Electric BRT Canopy + Painted Crosswalks
  const loopZ = ph * (frontW - 9.0);
  addBox(0, zApron + 0.06, loopZ, 206, 0.12, 11.6, matAsphalt);
  for (let mx = -92; mx <= 92; mx += 12) {
    addBox(mx, zApron + 0.13, loopZ, 5.5, 0.03, 0.24, matShellTop);
  }
  // Crisp Pedestrian Zebra Crosswalk over Drop-Off Loop at center + sides!
  for (const cx of [-38, 0, 38]) {
    for (let sx = -4.2; sx <= 4.2; sx += 1.2) {
      addBox(cx + sx, zApron + 0.14, loopZ, 0.56, 0.02, 10.6, matShellTop);
    }
  }
  // Flanked Modern Cantilevered BRT & Taxi Pick-Up Glass Canopies!
  for (const sd of [-1, 1]) {
    const shX = sd * 56, shZ = ph * (frontW - 14.8);
    addBox(shX, zApron + 3.45, shZ, 44, 0.22, 4.6, matShellTop);
    addBox(shX, zApron + 3.30, shZ, 42, 0.08, 4.2, matLedStrip);
    for (let kx = -18; kx <= 18; kx += 9) {
      addBeam(new THREE.Vector3(shX + kx, zApron, shZ - ph * 1.4), new THREE.Vector3(shX + kx, zApron + 3.4, shZ - ph * 1.4), 0.16, 0.12, matSteel);
    }
  }

  st._zApron = zApron;
  st._grp = grp;
  st._procShellGrp = shellGrp;
  st._zDropDeck = yDropDeck;
  st._platTop = platTop;
  st._frontW = frontW;
  st._poolR = poolR;
  st._polyWorld = poly2D.map(([lx, lz]) => [p.x + p.tx * lx - p.nx * lz, p.y + p.ty * lx - p.ny * lz]);
  targetGroup.add(grp);
}

/**
 * Dựng Khu đô thị TOD Kính Kiến trúc Hiện đại (nằm gọn trong từng lô đất TOD quy hoạch, không đè lên quảng trường ga)
 */
export function buildModernTodDistrict({ CFG, getTerrainZ, V, targetGroup, nightGlowList, texLib }) {
  const matStone      = new THREE.MeshStandardMaterial({ map: texLib.plazaStone, color: 0xebe5da, roughness: 0.72 });
  const matLawn       = new THREE.MeshStandardMaterial({ color: 0x3b843e, roughness: 0.88 });
  const matFrame      = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.24, metalness: 0.38 });
  const matGlassSapph = new THREE.MeshStandardMaterial({ map: texLib.glassAlbedo, emissiveMap: texLib.glassEmissive, color: 0x93c5fd, emissive: 0xffe4a0, emissiveIntensity: 0.16, metalness: 0.84, roughness: 0.09 });
  const matGlassTeal  = new THREE.MeshStandardMaterial({ map: texLib.glassAlbedo, emissiveMap: texLib.glassEmissive, color: 0x5eead4, emissive: 0xe0f2fe, emissiveIntensity: 0.16, metalness: 0.82, roughness: 0.11 });
  const matGlassSilv  = new THREE.MeshStandardMaterial({ map: texLib.glassAlbedo, emissiveMap: texLib.glassEmissive, color: 0xe2e8f0, emissive: 0xfef3c7, emissiveIntensity: 0.16, metalness: 0.88, roughness: 0.08 });
  const matCrownGlow  = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.85 });
  const matPool       = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.65, roughness: 0.12 });
  const matDepotWall  = new THREE.MeshStandardMaterial({ map: texLib.concreteTex, color: 0xe5e7eb, roughness: 0.48 });
  const matCraneYel   = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.48 });
  const matCraneRed   = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
  const matCont       = [0x0284c7, 0xdc2626, 0x16a34a, 0xd97706].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62 }));

  nightGlowList.push(
    { mat: matGlassSapph, base: 0.14, night: 0.92 },
    { mat: matGlassTeal, base: 0.14, night: 0.88 },
    { mat: matGlassSilv, base: 0.14, night: 0.95 },
    { mat: matCrownGlow, base: 0.65, night: 1.8 }
  );

  const glassChoices = [matGlassSapph, matGlassTeal, matGlassSilv];

  for (const td of CFG.tods) {
    if (td.id === 'tod_ht_plaza') {
      td._zTop = getTerrainZ(td.cx, td.cy) + 1.0;
      continue;
    }

    const L_m = td.len, W_m = td.wid, fl = td.floors || 16, rotRad = ((td.angle || 0) * Math.PI) / 180;
    const zTop = getTerrainZ(td.cx, td.cy) + 1.4;
    const grp = new THREE.Group();
    grp.name = 'TOD_Lot_' + td.id;
    grp.position.copy(V(td.cx, td.cy, zTop));
    grp.rotation.y = rotRad;
    td._grp = grp;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(L_m, 4.2, W_m), td.type === 'park' ? matLawn : matStone);
    plinth.position.set(0, -1.9, 0);
    grp.add(plinth);

    if (td.type === 'plaza' || td.type === 'park') {
      const green = new THREE.Mesh(new THREE.BoxGeometry(L_m * 0.88, 0.18, W_m * 0.84), matLawn);
      green.position.set(0, 0.30, 0); grp.add(green);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 0.45, 28), matPool);
      pool.position.set(0, 0.42, 0); grp.add(pool);
    } else if (td.type === 'freight' || td.type === 'depot') {
      for (const hz of [-20, 20]) {
        const shed = new THREE.Mesh(new THREE.BoxGeometry(L_m * 0.5, 11, 24), matDepotWall);
        shed.position.set(-L_m * 0.15, 5.8, hz); grp.add(shed);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(L_m * 0.52, 1.0, 26), matCraneRed);
        roof.position.set(-L_m * 0.15, 11.6, hz); grp.add(roof);
      }
      const yardX = L_m * 0.22;
      for (let ci = 0; ci < 5; ci++) for (let cj = 0; cj < 3; cj++) {
        for (let lv = 0; lv < 1 + ((ci + cj) % 2); lv++) {
          const ct = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.7, 2.6), matCont[(ci + cj + lv) % 4]);
          ct.position.set(yardX + (ci - 2) * 14, 1.8 + lv * 2.75, (cj - 1) * 6.5); grp.add(ct);
        }
      }
      for (const gx of [yardX - 18, yardX + 18]) {
        for (const gz of [-34, 34]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 15.5, 1.1), matCraneYel);
          leg.position.set(gx, 8.0, gz); grp.add(leg);
        }
        const gBeam = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 72), matCraneYel);
        gBeam.position.set(gx, 16.0, 0); grp.add(gBeam);
      }
    } else {
      const lawnPad = new THREE.Mesh(new THREE.BoxGeometry(L_m * 0.92, 0.2, W_m * 0.88), matLawn);
      lawnPad.position.set(0, 0.32, 0); grp.add(lawnPad);

      const cols = Math.max(2, Math.min(4, Math.floor(L_m / 66)));
      const rows = Math.max(1, Math.min(2, Math.floor(W_m / 58)));
      const cellL = (L_m * 0.78) / cols, cellW = (W_m * 0.72) / rows;
      const bw = Math.min(26, Math.max(15, cellL * 0.46)), bd = Math.min(22, Math.max(14, cellW * 0.44));

      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const bx = (i - (cols - 1) * 0.5) * cellL, bz = (j - (rows - 1) * 0.5) * cellW;
          const flVar = Math.max(8, Math.round(fl * (0.76 + 0.36 * (((i + 2 * j) % 3) / 2))));
          const bh = flVar * 3.5, podH = 8.2;
          const gMat = glassChoices[(i + j * 2) % glassChoices.length];

          const pod = new THREE.Mesh(new THREE.BoxGeometry(bw + 6, podH, bd + 6), matFrame);
          pod.position.set(bx, podH * 0.5, bz); grp.add(pod);
          const podGl = new THREE.Mesh(new THREE.BoxGeometry(bw + 6.3, podH * 0.68, bd + 6.3), gMat);
          podGl.position.set(bx, podH * 0.5, bz); grp.add(podGl);
          const skyGarden = new THREE.Mesh(new THREE.BoxGeometry(bw + 4.4, 0.4, bd + 4.4), matLawn);
          skyGarden.position.set(bx, podH + 0.2, bz); grp.add(skyGarden);

          const lowH = bh * 0.68, upH = bh * 0.32;
          const shaft1 = new THREE.Mesh(new THREE.BoxGeometry(bw, lowH, bd), gMat);
          shaft1.position.set(bx, podH + lowH * 0.5, bz); grp.add(shaft1);
          const shaft2 = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, upH, bd * 0.78), gMat);
          shaft2.position.set(bx, podH + lowH + upH * 0.5, bz); grp.add(shaft2);

          for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, lowH, 1.2), matFrame);
            fin.position.set(bx + sx * bw, podH + lowH * 0.5, bz + sz * bd); grp.add(fin);
          }
          const nBands = Math.max(3, Math.floor(flVar / 3));
          for (let bi = 1; bi <= nBands; bi++) {
            const yy = podH + (lowH * bi) / nBands;
            const band = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.65, 0.38, bd + 0.65), matFrame);
            band.position.set(bx, yy, bz); grp.add(band);
          }

          const yCrown = podH + lowH + upH;
          const crown = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.82, 0.90, bd * 0.82), matCrownGlow);
          crown.position.set(bx, yCrown + 0.4, bz); grp.add(crown);
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.42, 8.5, 6), matFrame);
          spire.position.set(bx, yCrown + 4.6, bz); grp.add(spire);
        }
      }
    }
    td._zTop = zTop;
    targetGroup.add(grp);
  }
}
