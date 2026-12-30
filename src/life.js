import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { NguoiXeEngine, ensureNguoiXeBase64 } from './nguoixe_engine.js';

// ============================================================================
// LIVELY OPEN-WORLD ACTIVITY ENGINE (Phong cách sinh động như duancuulong.com)
// - 6 đoàn tàu cao tốc 350 km/h chạy liên tục 2 chiều (có tàu dừng đón khách tại ga & tàu tốc hành)
// - 2 đoàn tàu Đường sắt Quốc gia & Tàu hàng Container Vũng Áng
// - ~720 hành khách & người dân đi bộ hoạt cảnh động (vung chân bước đi trên sân ga, cầu Skybridge, quảng trường)
// - ~240 ô tô, xe buýt BRT, taxi chạy liên tục trên cầu dẫn tầng 2, vòng xoay ga & đường kết nối
// - ~55 tàu hàng & thuyền đánh cá dập dềnh trên Vịnh Vũng Áng – Biển Đông + đàn chim bay lượn
// ============================================================================

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeMerge(list) {
  const clean = list.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(ni.attributes)) {
      if (k !== 'position' && k !== 'normal') ni.deleteAttribute(k);
    }
    if (!ni.attributes.normal) ni.computeVertexNormals();
    return ni;
  });
  return mergeGeometries(clean, false);
}

function makeAerodynamicCarGeos() {
  // Cross-section of modern Shinkansen / CR400AF / Velaro bullet train car
  const prof = new THREE.Shape();
  prof.moveTo(-1.60, 0.92);
  prof.lineTo(1.60, 0.92);
  prof.quadraticCurveTo(1.68, 2.25, 1.46, 3.36);
  prof.quadraticCurveTo(1.06, 3.94, 0.0, 3.98);
  prof.quadraticCurveTo(-1.06, 3.94, -1.46, 3.36);
  prof.quadraticCurveTo(-1.68, 2.25, -1.60, 0.92);

  // Mid car body (20.8m)
  const midBody = new THREE.ExtrudeGeometry(prof, { depth: 20.6, bevelEnabled: false, steps: 1 });
  midBody.rotateY(Math.PI / 2);
  midBody.translate(-10.3, 0, 0);
  const hvac = new THREE.BoxGeometry(5.6, 0.28, 1.85);
  hvac.translate(0, 4.08, 0);
  const midShell = safeMerge([midBody, hvac]);

  // Nose car body (20.6m + 7.8m sculpted aerodynamic nose = 28.4m)
  const endBody = new THREE.ExtrudeGeometry(prof, { depth: 20.6, bevelEnabled: false, steps: 1 });
  endBody.rotateY(Math.PI / 2);
  endBody.translate(-10.3, 0, 0);
  const noseCone = new THREE.ConeGeometry(1.56, 8.2, 18);
  noseCone.rotateZ(-Math.PI / 2);
  noseCone.scale(1.0, 0.84, 1.02);
  noseCone.translate(14.3, 1.92, 0);
  const endShell = safeMerge([endBody, noseCone]);

  // Crimson stripe + dark underframe bogies
  const stripe = new THREE.BoxGeometry(20.7, 0.30, 3.26);
  stripe.translate(0, 1.68, 0);
  const stripe2 = new THREE.BoxGeometry(20.7, 0.14, 3.24);
  stripe2.translate(0, 3.44, 0);
  const stripeGeo = safeMerge([stripe, stripe2]);

  const bogie1 = new THREE.BoxGeometry(19.6, 0.56, 2.86);
  bogie1.translate(0, 0.68, 0);
  const bogie2 = new THREE.BoxGeometry(2.8, 0.48, 2.45);
  bogie2.translate(-6.8, 0.38, 0);
  const bogie3 = new THREE.BoxGeometry(2.8, 0.48, 2.45);
  bogie3.translate(6.8, 0.38, 0);
  const underGeo = safeMerge([bogie1, bogie2, bogie3]);

  // Windows + Cab windshield
  const winBand = new THREE.BoxGeometry(18.6, 0.72, 3.20);
  winBand.translate(0, 2.66, 0);

  const endWin1 = new THREE.BoxGeometry(18.4, 0.72, 3.20);
  endWin1.translate(0, 2.66, 0);
  const cabShield = new THREE.ConeGeometry(1.36, 4.6, 16);
  cabShield.rotateZ(-Math.PI / 2);
  cabShield.scale(1.0, 0.66, 0.96);
  cabShield.translate(12.2, 2.74, 0);
  const endWinGeo = safeMerge([endWin1, cabShield]);

  return { midShell, endShell, stripeGeo, underGeo, winBand, endWinGeo };
}

export function createLivelyWorld({
  MASTER_LINE,
  masterAt,
  CFG,
  CORS,
  NR_STATE,
  FR_PTS,
  tunnels,
  getTerrainZ,
  V,
  trainGroup,
  lifeGroup,
  nightGlowList,
  renderer,
  onReady,
}) {
  const rand = mulberry32(20268888);
  const sMin = MASTER_LINE.s[0] + 240;
  const sMax = MASTER_LINE.s[MASTER_LINE.s.length - 1] - 240;

  // ==========================================================================
  // 1. FLEET OF 6 CONTINUOUS BI-DIRECTIONAL 8-CAR HSR BULLET TRAINS (48 cars)
  // ==========================================================================
  const geos = makeAerodynamicCarGeos();
  const matShell = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.26 });
  const matRed   = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.15, roughness: 0.22 });
  const matUnder = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.62, metalness: 0.35 });
  const matWin   = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0xfef08a, emissiveIntensity: 0.18, roughness: 0.08, metalness: 0.88 });
  const matBeacon= new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.82, depthTest: false });
  nightGlowList.push({ mat: matWin, base: 0.16, night: 1.25 });

  // 6 trains * 8 cars = 48 cars (12 end cars, 36 mid cars)
  const N_TRAINS = 6;
  const CARS_PER = 8;
  const TOTAL_CARS = N_TRAINS * CARS_PER;
  const endShellIM = new THREE.InstancedMesh(geos.endShell, matShell, N_TRAINS * 2);
  const midShellIM = new THREE.InstancedMesh(geos.midShell, matShell, N_TRAINS * 6);
  const stripeIM   = new THREE.InstancedMesh(geos.stripeGeo, matRed, TOTAL_CARS);
  const underIM    = new THREE.InstancedMesh(geos.underGeo, matUnder, TOTAL_CARS);
  const endWinIM   = new THREE.InstancedMesh(geos.endWinGeo, matWin, N_TRAINS * 2);
  const midWinIM   = new THREE.InstancedMesh(geos.winBand, matWin, N_TRAINS * 6);

  // See-through glowing beacon bar visible through mountains when a train is inside a tunnel!
  const beaconGeo = new THREE.BoxGeometry(165, 4.5, 4.2);
  beaconGeo.translate(0, 2.5, 0);
  const beaconIM = new THREE.InstancedMesh(beaconGeo, matBeacon, N_TRAINS);
  beaconIM.renderOrder = 12;

  [endShellIM, midShellIM, stripeIM, underIM, endWinIM, midWinIM, beaconIM].forEach((im) => {
    im.frustumCulled = false;
    trainGroup.add(im);
  });

  // Train definitions:
  // Trains 0 & 1: Station shuttle/stopping trains around Ga Hà Tĩnh (Km332+232) & Ga Vũng Áng (Km390+885) so stations ALWAYS have trains arriving/stopping/departing!
  // Trains 2, 3, 4, 5: Full-corridor 350 km/h Express trains in both directions (crossing viaducts & Hầm Đèo Ngang continuously!)
  const trains = [
    { id: 0, s: 332180, dir:  1, baseSpd: 78, mode: 'stop_ht', sLo: 329200, sHi: 336200, stopS: 332231.7, dwell: 0, stopped: false },
    { id: 1, s: 391050, dir: -1, baseSpd: 82, mode: 'stop_va', sLo: 388700, sHi: 396500, stopS: 390885.4, dwell: 0, stopped: false },
    { id: 2, s: 333500, dir:  1, baseSpd: 97, mode: 'express', sLo: sMin,   sHi: sMax,   stopS: null,     dwell: 0, stopped: false },
    { id: 3, s: 364000, dir: -1, baseSpd: 97, mode: 'express', sLo: sMin,   sHi: sMax,   stopS: null,     dwell: 0, stopped: false },
    { id: 4, s: 398650, dir:  1, baseSpd: 96, mode: 'express', sLo: sMin,   sHi: sMax,   stopS: null,     dwell: 0, stopped: false },
    { id: 5, s: 408500, dir: -1, baseSpd: 96, mode: 'express', sLo: sMin,   sHi: sMax,   stopS: null,     dwell: 0, stopped: false },
  ];

  // Lateral track offset:
  // Mainline express tracks sit at u = +2.5m (dir > 0) and u = -2.5m (dir < 0).
  // Stopping trains smoothly diverge via turnout switch onto outer platform siding track u = +-7.9m within +-280m of station center!
  function lateralOffsetForTrain(tr, sPos) {
    const baseU = tr.dir > 0 ? 2.5 : -2.5;
    if (!tr.stopS) return baseU;
    const d = Math.abs(sPos - tr.stopS);
    const platU = tr.dir > 0 ? 7.9 : -7.9;
    if (d <= 195) return platU;
    if (d >= 310) return baseU;
    const t = 1.0 - (d - 195) / 115;
    const sm = 3 * t * t - 2 * t * t * t;
    return baseU + (platU - baseU) * sm;
  }

  // Conventional National Rail Train & Freight Yard Train at Vũng Áng
  let natTrainGrp = null;
  let natIdxF = 0, natDir = 1;
  if (NR_STATE && NR_STATE.nrPts && NR_STATE.nrPts.length > 10) {
    natTrainGrp = new THREE.Group();
    const locoMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 });
    const coachMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
    const stripeM = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
    for (let c = 0; c < 6; c++) {
      const cg = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(18.5, 3.6, 3.0), c === 0 ? locoMat : coachMat);
      box.position.y = 2.3; cg.add(box);
      const band = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.35, 3.05), stripeM);
      band.position.y = 1.8; cg.add(band);
      natTrainGrp.add(cg);
    }
    lifeGroup.add(natTrainGrp);
    natIdxF = NR_STATE.bestI;
  }

  // ==========================================================================
  // 2. ~720 ANIMATED WALKING PEDESTRIANS (Sân ga, Cầu Skybridge, Quảng trường)
  // ==========================================================================
  const pedPaths = [];
  const addLinearWalkers = (x0, y0, z0, x1, y1, z1, count, spread = 1.8) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 0; i < count; i++) {
      const off = (rand() - 0.5) * 2 * spread;
      pedPaths.push({
        ax: x0 + nx * off, ay: y0 + ny * off, az: z0,
        bx: x1 + nx * off, by: y1 + ny * off, bz: z1,
        len,
        t: rand(),
        dir: rand() < 0.5 ? 1 : -1,
        spd: 1.05 + rand() * 0.65, // 1.05 - 1.7 m/s realistic human walking speed
        phase: rand() * Math.PI * 2,
        scale: 0.92 + rand() * 0.18,
        shirtIdx: Math.floor(rand() * 8),
        ng: {
          type: Math.floor(rand() * 11),
          size: 0.95 + rand() * 0.10,
          beat: rand() * 10,
          tint: rand(),
          fade: 1,
        },
      });
    }
  };

  for (const st of CFG.stations) {
    const cor = CORS[st.corridor]; if (!cor) continue;
    const pC = cor.at(st.s);
    const ph = st.phia === -1 ? -1 : 1;
    const zPlat = st.fg + 1.30;
    const zPlaza = (st._zApron || getTerrainZ(pC.x, pC.y) + 0.55) + 0.12;

    // Platform passengers walking on both Side Platforms (+14.2m and -14.2m, safely behind yellow safety line!)
    for (const sg of [-1, 1]) {
      const uMid = sg * 14.4;
      const pA = cor.at(st.s - 175), pB = cor.at(st.s + 175);
      addLinearWalkers(
        pA.x - pA.nx * uMid, pA.y - pA.ny * uMid, zPlat,
        pB.x - pB.nx * uMid, pB.y - pB.ny * uMid, zPlat,
        72, 2.6
      );
    }

    // Forecourt Plaza pedestrians:
    if (st.id === 'ga_ha_tinh') {
      // PA2 Semicircular Civic Promenade (open curved apron R=118..146m, avoiding fan hall & ring road!)
      const zPA2 = 4.38;
      const arcWalk = (rMid, a0Deg, a1Deg, cnt, spread = 2.6) => {
        const segs = 12;
        for (let k = 0; k < segs; k++) {
          const a0 = ((a0Deg + (a1Deg - a0Deg) * (k / segs)) * Math.PI) / 180;
          const a1 = ((a0Deg + (a1Deg - a0Deg) * ((k + 1) / segs)) * Math.PI) / 180;
          const r = rMid + (rand() - 0.5) * spread;
          const lx0 = Math.sin(a0) * r, lz0 = Math.cos(a0) * r;
          const lx1 = Math.sin(a1) * r, lz1 = Math.cos(a1) * r;
          addLinearWalkers(
            pC.x + pC.tx * lx0 - pC.nx * lz0, pC.y + pC.ty * lx0 - pC.ny * lz0, zPA2,
            pC.x + pC.tx * lx1 - pC.nx * lz1, pC.y + pC.ty * lx1 - pC.ny * lz1, zPA2,
            Math.max(2, Math.round(cnt / segs)), spread * 0.65
          );
        }
      };
      arcWalk(122, -62, 62, 60, 4.2);
      arcWalk(142, -72, 72, 48, 3.0);
      // Central forecourt axis strollers between terminal main doors (lz=96) and ring road sidewalk (lz=146)
      for (const sd of [-1, 1]) {
        const wx0 = pC.x + pC.tx * (sd * 14) - pC.nx * 96, wy0 = pC.y + pC.ty * (sd * 14) - pC.ny * 96;
        const wx1 = pC.x + pC.tx * (sd * 14) - pC.nx * 146, wy1 = pC.y + pC.ty * (sd * 14) - pC.ny * 146;
        addLinearWalkers(wx0, wy0, zPA2, wx1, wy1, zPA2, 16, 4.0);
      }
      continue;
    }
    // Procedural stations (e.g. Ga Vũng Áng) strictly INSIDE [-106..+106] x [52..frontW-4] plaza!
    // Split along paved concourse & side gardens so walkers never walk through the central Lotus Water Pool!
    const frontW = st._frontW || 84;
    const poolMidZ = ph * ((56 + frontW - 14) * 0.5);
    const poolR = st._poolR || 12.5;
    const concZ = ph * 51.0;
    const wxConc = pC.x - pC.nx * concZ, wyConc = pC.y - pC.ny * concZ;
    addLinearWalkers(wxConc - pC.tx * 88, wyConc - pC.ty * 88, zPlaza, wxConc + pC.tx * 88, wyConc + pC.ty * 88, zPlaza, 44, 4.0);
    // Flanking garden promenade left & right of central water pool
    for (const sd of [-1, 1]) {
      const wxSide = pC.x - pC.nx * poolMidZ + pC.tx * (sd * 56);
      const wySide = pC.y - pC.ny * poolMidZ + pC.ty * (sd * 56);
      addLinearWalkers(wxSide - pC.tx * 34, wySide - pC.ty * 34, zPlaza, wxSide + pC.tx * 34, wySide + pC.ty * 34, zPlaza, 24, 5.5);
    }
    // Transverse strollers from Kiss-and-Ride bays around Left & Right of fountain into terminal doors
    const wxLoop = pC.x - pC.nx * (ph * (frontW - 12.5)), wyLoop = pC.y - pC.ny * (ph * (frontW - 12.5));
    const wxDoor = pC.x - pC.nx * (ph * 48.0), wyDoor = pC.y - pC.ny * (ph * 48.0);
    for (const sd of [-1, 1]) {
      const offX = pC.tx * (sd * (poolR + 7.5)), offY = pC.ty * (sd * (poolR + 7.5));
      addLinearWalkers(wxDoor + offX, wyDoor + offY, zPlaza, wxLoop + offX, wyLoop + offY, zPlaza, 22, 5.0);
    }
  }

  // Skybridge passengers transferring between Ga Vũng Áng HSR and Ga ĐS Quốc gia
  if (NR_STATE && NR_STATE.hubPt) {
    const h = NR_STATE.hubPt, pVA = NR_STATE.pVA;
    addLinearWalkers(
      h.x, h.y, h.z + 1.95,
      h.x + h.tx * 110, h.y + h.ty * 110, h.z + 1.95,
      40, 1.5
    );
    addLinearWalkers(
      h.x, h.y, h.z + 7.5,
      pVA.x - pVA.nx * 14, pVA.y - pVA.ny * 14, NR_STATE.stVA.fg + 2.6,
      46, 1.8
    );
  }

  const nPeds = pedPaths.length;

  // Realistic 1.70m Organic Human Geometry (Lathe Torso, Sculpted Skull/Neck, Tapered Limbs, Rounded Shoes, Beveled Luggage)
  const headProf = [
    new THREE.Vector2(0.001, 1.39),
    new THREE.Vector2(0.064, 1.40),
    new THREE.Vector2(0.050, 1.46),
    new THREE.Vector2(0.049, 1.49),
    new THREE.Vector2(0.084, 1.52),
    new THREE.Vector2(0.096, 1.58),
    new THREE.Vector2(0.095, 1.63),
    new THREE.Vector2(0.072, 1.68),
    new THREE.Vector2(0.001, 1.705),
  ];
  const skHead = new THREE.LatheGeometry(headProf, 14);
  skHead.scale(1.04, 1.0, 0.90);
  const noseG = new THREE.ConeGeometry(0.016, 0.036, 6);
  noseG.rotateZ(-Math.PI * 0.42);
  noseG.translate(0.095, 1.565, 0);
  const headGeo = safeMerge([skHead, noseG]);

  const hairCap = new THREE.SphereGeometry(0.104, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hairCap.scale(1.06, 1.0, 0.92);
  hairCap.translate(-0.012, 1.59, 0);
  const hairBun = new THREE.SphereGeometry(0.045, 8, 8);
  hairBun.translate(-0.095, 1.58, 0);
  const hairG = safeMerge([hairCap, hairBun]);

  // Organic contoured shirt/jacket torso via LatheGeometry scaled laterally for shoulders vs depth
  const torsoProf = [
    new THREE.Vector2(0.001, 0.78),
    new THREE.Vector2(0.148, 0.79),
    new THREE.Vector2(0.144, 0.87),
    new THREE.Vector2(0.130, 0.98), // natural waist
    new THREE.Vector2(0.162, 1.15), // ribcage
    new THREE.Vector2(0.184, 1.31), // chest
    new THREE.Vector2(0.178, 1.38), // rounded shoulders
    new THREE.Vector2(0.072, 1.43), // collar
    new THREE.Vector2(0.001, 1.435),
  ];
  const torsoLathe = new THREE.LatheGeometry(torsoProf, 14);
  torsoLathe.scale(0.62, 1.0, 1.08);
  const collarG = new THREE.TorusGeometry(0.068, 0.018, 6, 12);
  collarG.rotateX(Math.PI / 2);
  collarG.translate(0, 1.425, 0);
  const torsoGeo = safeMerge([torsoLathe, collarG]);

  // Articulated sleeve + forearm + hand pivoting at shoulder (y = 1.37m)
  const shoulderCap = new THREE.SphereGeometry(0.054, 8, 8);
  const upperArm = new THREE.CylinderGeometry(0.046, 0.039, 0.27, 9);
  upperArm.translate(0, -0.135, 0);
  const foreArm = new THREE.CylinderGeometry(0.037, 0.028, 0.25, 9);
  foreArm.rotateZ(0.14); // natural slight elbow forward bend
  foreArm.translate(0.018, -0.38, 0);
  const handG = new THREE.SphereGeometry(0.034, 8, 8);
  handG.scale(1.15, 1.25, 0.75);
  handG.translate(0.036, -0.52, 0);
  const armGeo = safeMerge([shoulderCap, upperArm, foreArm, handG]);

  // Articulated thigh + calf + rounded shoe pivoting at hip (y = 0.82m)
  const thighG = new THREE.CylinderGeometry(0.066, 0.050, 0.38, 9);
  thighG.translate(0, -0.19, 0);
  const calfG = new THREE.CylinderGeometry(0.049, 0.035, 0.36, 9);
  calfG.translate(0, -0.55, 0);
  const shoeSh = new THREE.Shape();
  shoeSh.moveTo(-0.045, 0.0);
  shoeSh.lineTo(0.12, 0.0);
  shoeSh.quadraticCurveTo(0.175, 0.02, 0.165, 0.062);
  shoeSh.quadraticCurveTo(0.08, 0.082, -0.035, 0.078);
  shoeSh.closePath();
  const shoeG = new THREE.ExtrudeGeometry(shoeSh, { depth: 0.078, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 });
  shoeG.translate(0, -0.815, -0.039);
  const legGeo = safeMerge([thighG, calfG, shoeG]);

  // Beveled carry-on rolling suitcase with twin caster wheels & handle
  const bagSh = new THREE.Shape();
  bagSh.moveTo(-0.10, 0.04); bagSh.lineTo(0.10, 0.04);
  bagSh.lineTo(0.10, 0.48); bagSh.lineTo(-0.10, 0.48); bagSh.closePath();
  const bagBox = new THREE.ExtrudeGeometry(bagSh, { depth: 0.26, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
  bagBox.translate(0, 0, -0.13);
  const bagHandle = new THREE.BoxGeometry(0.026, 0.34, 0.12);
  bagHandle.translate(0, 0.65, 0);
  const wheel1 = new THREE.CylinderGeometry(0.032, 0.032, 0.04, 8); wheel1.rotateX(Math.PI / 2); wheel1.translate(-0.07, 0.032, 0.11);
  const wheel2 = wheel1.clone(); wheel2.translate(0.14, 0, 0);
  const bagGeo = safeMerge([bagBox, bagHandle, wheel1, wheel2]);

  const matCloth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
  const matHead  = new THREE.MeshStandardMaterial({ color: 0xdfa982, roughness: 0.60 });
  const matHair  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const matPants = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const matBag   = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.3 });

  const pedTorsoIM = new THREE.InstancedMesh(torsoGeo, matCloth, nPeds);
  const pedHeadIM  = new THREE.InstancedMesh(headGeo, matHead, nPeds);
  const pedHairIM  = new THREE.InstancedMesh(hairG, matHair, nPeds);
  const pedArmLIM  = new THREE.InstancedMesh(armGeo, matCloth, nPeds);
  const pedArmRIM  = new THREE.InstancedMesh(armGeo, matCloth, nPeds);
  const pedLegLIM  = new THREE.InstancedMesh(legGeo, matPants, nPeds);
  const pedLegRIM  = new THREE.InstancedMesh(legGeo, matPants, nPeds);
  const bagIndices = pedPaths.map((_, idx) => (idx % 3 === 0 ? idx : -1)).filter((x) => x >= 0);
  const pedBagIM   = new THREE.InstancedMesh(bagGeo, matBag, Math.max(1, bagIndices.length));

  const shirtColors = [0xf8fafc, 0x0ea5e9, 0xdc2626, 0xf59e0b, 0x10b981, 0x4f46e5, 0xec4899, 0x334155];
  const pantsColors = [0x1e293b, 0x334155, 0x1f2937, 0x475569, 0x3f3f46, 0x27272a];
  const hairColors  = [0x18181b, 0x27272a, 0x3f2e21, 0x1f1d1a, 0xd4a373]; // black/brown hair + occasional straw sun-hat!
  const cTmp = new THREE.Color();
  for (let i = 0; i < nPeds; i++) {
    cTmp.setHex(shirtColors[pedPaths[i].shirtIdx]);
    pedTorsoIM.setColorAt(i, cTmp);
    pedArmLIM.setColorAt(i, cTmp);
    pedArmRIM.setColorAt(i, cTmp);
    cTmp.setHex(pantsColors[i % pantsColors.length]);
    pedLegLIM.setColorAt(i, cTmp);
    pedLegRIM.setColorAt(i, cTmp);
    cTmp.setHex(hairColors[i % hairColors.length]);
    pedHairIM.setColorAt(i, cTmp);
  }
  [pedTorsoIM, pedArmLIM, pedArmRIM, pedLegLIM, pedLegRIM, pedHairIM].forEach((im) => {
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });
  [pedTorsoIM, pedHeadIM, pedHairIM, pedArmLIM, pedArmRIM, pedLegLIM, pedLegRIM, pedBagIM].forEach((im) => {
    im.frustumCulled = false;
    lifeGroup.add(im);
  });

  // ==========================================================================
  // 3. ~220 ANIMATED CARS, TAXIS & SHUTTLE BUSES (Cầu dẫn ga, Vòng xoay, Đường bộ)
  // ==========================================================================
  const vehTracks = [];
  // Connecting roads
  for (const rd of CFG.roads) {
    if (!rd.points || rd.points.length < 2 || rd._skipAutoTraffic) continue;
    const poly = [];
    for (let k = 0; k < rd.points.length - 1; k++) {
      const [ax, ay] = rd.points[k], [bx, by] = rd.points[k + 1];
      const steps = Math.max(4, Math.ceil(Math.hypot(bx - ax, by - ay) / 14));
      for (let m = (k === 0 ? 0 : 1); m <= steps; m++) {
        const t = m / steps, wx = ax + (bx - ax) * t, wy = ay + (by - ay) * t;
        poly.push([wx, wy, getTerrainZ(wx, wy) + 1.1]);
      }
    }
    if (poly.length > 3) vehTracks.push({ poly, count: 44, spd: 15.0, hw: (rd.width || 14) * 0.5, isHighway: true });
  }

  // Station elevated drop-off ramps & ground transit loops (STRICTLY INSIDE exact station campus!)
  for (const st of CFG.stations) {
    const cor = CORS[st.corridor]; if (!cor) continue;
    const pC = cor.at(st.s), ph = st.phia === -1 ? -1 : 1;
    const frontW = st._frontW || 84;
    const zPlaza = (st._zApron || getTerrainZ(pC.x, pC.y) + 0.55) + 0.12;
    const zDrop = st._zDropDeck || zPlaza;

    if (st.id === 'ga_ha_tinh') {
      // Continuous mathematically exact PA2 15m boulevard:
      // NW wing (-702.22 -> -170, lz=28.5) -> fillet Rf=15 -> semicircle R_mid=160.5 -> fillet Rf=15 -> SE wing (+170 -> +820)
      const toW = (lx, lz, z) => [pC.x + pC.tx * lx - pC.nx * lz, pC.y + pC.ty * lx - pC.ny * lz, z];
      const zForWing = (lx) => {
        const ext = Math.max(0, Math.abs(lx) - 357.24);
        if (ext <= 0) return 4.30;
        const [wx, wy] = toW(lx, 28.5, 0);
        const zEnd = getTerrainZ(wx, wy) + 1.1;
        const u = Math.min(1, ext / 110);
        const sm = u * u * (3 - 2 * u);
        return 4.30 + (zEnd - 4.30) * sm;
      };
      const pa2Poly = [];
      // 1) NW straight wing
      for (let lx = -700; lx <= -172; lx += 16) pa2Poly.push(toW(lx, 28.5, zForWing(lx)));
      // 2) NW circular fillet centered at (-170.0, 43.5), Rf=15m
      const aTan = Math.atan2(43.5, 170.0); // ~0.2505 rad
      const aNW0 = -Math.PI * 0.5;
      const aNW1 = -aTan;
      for (let k = 0; k <= 10; k++) {
        const a = aNW0 + (aNW1 - aNW0) * (k / 10);
        pa2Poly.push(toW(-170.0 + Math.cos(a) * 15.0, 43.5 + Math.sin(a) * 15.0, 4.30));
      }
      // 3) Main semicircular ring road centered at (0, 0), R_mid = 160.50m (R_in=153, R_out=168)
      const th0 = Math.PI - aTan;
      const th1 = aTan;
      for (let k = 1; k < 56; k++) {
        const th = th0 + (th1 - th0) * (k / 56);
        pa2Poly.push(toW(Math.cos(th) * 160.5, Math.sin(th) * 160.5, 4.30));
      }
      // 4) SE circular fillet centered at (+170.0, 43.5), Rf=15m
      const aSE0 = -Math.PI + aTan;
      const aSE1 = -Math.PI * 0.5;
      for (let k = 0; k <= 10; k++) {
        const a = aSE0 + (aSE1 - aSE0) * (k / 10);
        pa2Poly.push(toW(170.0 + Math.cos(a) * 15.0, 43.5 + Math.sin(a) * 15.0, 4.30));
      }
      // 5) SE straight wing
      for (let lx = 186; lx <= 816; lx += 16) pa2Poly.push(toW(lx, 28.5, zForWing(lx)));

      vehTracks.push({ poly: pa2Poly, count: 64, spd: 11.2, hw: 7.0, isHighway: true });
      continue;
    }

    // Ground Kiss-and-Ride loop tucked inside [-98..+98] at frontW - 9.0
    const loopZ = ph * (frontW - 9.0);
    const loopPoly = [];
    for (let lx = -96; lx <= 96; lx += 12) {
      loopPoly.push([pC.x + pC.tx * lx - pC.nx * loopZ, pC.y + pC.ty * lx - pC.ny * loopZ, zPlaza]);
    }
    vehTracks.push({ poly: loopPoly, count: 24, spd: 9.2, hw: 5.5, isHighway: false });

    // Elevated departure ramp hugging front glass facade (lat = 46.5..57.5m)
    const rampZ = ph * 46.5;
    const rampPoly = [];
    for (let lx = -150; lx <= 150; lx += 10) {
      let yR = zDrop;
      if (Math.abs(lx) > 64) {
        const tm = Math.min(1, (Math.abs(lx) - 64) / 92);
        yR = zPlaza + (zDrop - zPlaza) * (1 - (3 * tm * tm - 2 * tm * tm * tm));
      }
      const lz = rampZ + ph * (Math.abs(lx) > 64 ? ((Math.abs(lx) - 64) / 92) * 11.0 : 0);
      rampPoly.push([pC.x + pC.tx * lx - pC.nx * lz, pC.y + pC.ty * lx - pC.ny * lz, yR + 0.1]);
    }
    vehTracks.push({ poly: rampPoly, count: 18, spd: 8.6, hw: 4.5, isHighway: false });
  }

  const vehicles = [];
  for (const trk of vehTracks) {
    // Compute cumulative arc length
    const cum = [0];
    for (let i = 1; i < trk.poly.length; i++) {
      const a = trk.poly[i - 1], b = trk.poly[i];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const totalL = cum[cum.length - 1] || 1;
    const hw = trk.hw || 5.5;
    for (let k = 0; k < trk.count; k++) {
      const dir = k % 2 === 0 ? 1 : -1;
      const rMix = rand();
      const isBus = rMix > 0.85;
      const kind = rMix < 0.44 ? 'bike' : (isBus ? 'lon' : 'con');
      const vType = kind === 'bike'
        ? 0
        : kind === 'lon'
          ? (trk.isHighway ? Math.floor(rand() * 3) : 2) // 0=khach, 1=tai, 2=buyt
          : Math.floor(rand() * 5);
      const laneLat = kind === 'bike'
        ? (hw * (0.64 + rand() * 0.22))
        : (hw * (0.24 + rand() * 0.30));
      vehicles.push({
        poly: trk.poly, cum, totalL,
        d: rand() * totalL,
        dir,
        spd: trk.spd * (kind === 'bike' ? (0.72 + rand() * 0.28) : (0.80 + rand() * 0.34)),
        isBus,
        laneLat,
        colIdx: Math.floor(rand() * 7),
        ng: {
          kind,
          type: vType,
          tint: rand(),
          rider: rand(),
          pair: rand(),
          roll: rand() * 100,
          show: 1,
        },
      });
    }
  }

  // Sleek Sculpted Sedan/Taxi + Dedicated Modern Electric BRT Bus with Real Wheels & Panoramic Windows!
  const sedanSh = new THREE.Shape();
  sedanSh.moveTo(-2.22, 0.30);
  sedanSh.lineTo(2.22, 0.30);
  sedanSh.lineTo(2.28, 0.76);
  sedanSh.quadraticCurveTo(2.22, 1.00, 1.48, 1.04); // sculpted hood
  sedanSh.lineTo(0.65, 1.56); // sloped windshield
  sedanSh.lineTo(-0.85, 1.58); // sleek roofline
  sedanSh.lineTo(-1.78, 1.10); // fastback rear glass
  sedanSh.lineTo(-2.26, 1.00);
  sedanSh.closePath();
  const sedanBody = new THREE.ExtrudeGeometry(sedanSh, { depth: 1.78, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 });
  sedanBody.translate(0, 0, -0.89);

  const wPos = [[1.38, 0.90], [1.38, -0.90], [-1.36, 0.90], [-1.36, -0.90]];
  const sedanWheels = wPos.map(([wx, wz]) => {
    const wh = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12);
    wh.rotateX(Math.PI / 2);
    wh.translate(wx, 0.34, wz);
    return wh;
  });
  const carGeo = safeMerge([sedanBody, ...sedanWheels]);

  const carWinSh = new THREE.Shape();
  carWinSh.moveTo(-1.62, 1.08); carWinSh.lineTo(1.36, 1.06);
  carWinSh.lineTo(0.62, 1.50); carWinSh.lineTo(-0.82, 1.52); carWinSh.closePath();
  const carGlassGeo = new THREE.ExtrudeGeometry(carWinSh, { depth: 1.84, bevelEnabled: false });
  carGlassGeo.translate(0, 0, -0.92);

  // Dedicated 10.6m Modern Electric BRT Shuttle Bus
  const busSh = new THREE.Shape();
  busSh.moveTo(-5.25, 0.42); busSh.lineTo(5.25, 0.42);
  busSh.quadraticCurveTo(5.45, 1.85, 5.05, 3.12);
  busSh.lineTo(-5.10, 3.15);
  busSh.quadraticCurveTo(-5.35, 2.0, -5.25, 0.42);
  const busBody = new THREE.ExtrudeGeometry(busSh, { depth: 2.38, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
  busBody.translate(0, 0, -1.19);
  const busAc = new THREE.BoxGeometry(5.2, 0.26, 1.55); busAc.translate(-0.4, 3.28, 0);
  const busWheels = [[3.25, 1.20], [3.25, -1.20], [-3.25, 1.20], [-3.25, -1.20]].map(([wx, wz]) => {
    const wh = new THREE.CylinderGeometry(0.48, 0.48, 0.28, 12);
    wh.rotateX(Math.PI / 2); wh.translate(wx, 0.48, wz); return wh;
  });
  const busGeo = safeMerge([busBody, busAc, ...busWheels]);
  const busGlassGeo = new THREE.BoxGeometry(9.75, 1.18, 2.48);
  busGlassGeo.translate(0.15, 2.15, 0);

  const carList = vehicles.filter((v) => !v.isBus);
  const busList = vehicles.filter((v) => v.isBus);

  const vehMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.42 });
  const vehGlassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e293b, emissiveIntensity: 0.2, roughness: 0.06, metalness: 0.90 });

  const carIM = new THREE.InstancedMesh(carGeo, vehMat, Math.max(1, carList.length));
  const carGlassIM = new THREE.InstancedMesh(carGlassGeo, vehGlassMat, Math.max(1, carList.length));
  const busIM = new THREE.InstancedMesh(busGeo, vehMat, Math.max(1, busList.length));
  const busGlassIM = new THREE.InstancedMesh(busGlassGeo, vehGlassMat, Math.max(1, busList.length));
  [carIM, carGlassIM, busIM, busGlassIM].forEach((im) => { im.frustumCulled = false; lifeGroup.add(im); });

  const vehPalette = [0xf8fafc, 0xfacc15, 0x0284c7, 0xdc2626, 0x10b981, 0x334155, 0xe2e8f0];
  carList.forEach((v, idx) => {
    v._slot = idx;
    cTmp.setHex(vehPalette[v.colIdx]);
    carIM.setColorAt(idx, cTmp);
  });
  busList.forEach((v, idx) => {
    v._slot = idx;
    cTmp.setHex(idx % 2 === 0 ? 0x0ea5e9 : 0xf8fafc);
    busIM.setColorAt(idx, cTmp);
  });
  if (carIM.instanceColor) carIM.instanceColor.needsUpdate = true;
  if (busIM.instanceColor) busIM.instanceColor.needsUpdate = true;

  // ==========================================================================
  // 4. BOATS & SHIPS ON VŨNG ÁNG BAY + CIRCLING WHITE EGRET FLOCKS
  // ==========================================================================
  const boats = [];
  for (let i = 0; i < 48; i++) {
    const isShip = i < 10;
    boats.push({
      cx: 48500 + rand() * 15000,
      cy: -27500 + (rand() - 0.5) * 20000,
      r: 180 + rand() * 650,
      ang: rand() * Math.PI * 2,
      spd: (isShip ? 0.015 : 0.045) * (rand() < 0.5 ? 1 : -1),
      scale: isShip ? (3.2 + rand() * 1.8) : (0.9 + rand() * 0.6),
      phase: rand() * 6.28,
    });
  }
  const hull = new THREE.BoxGeometry(11.0, 1.8, 3.2);
  hull.translate(0, 0.7, 0);
  const deckHouse = new THREE.BoxGeometry(3.2, 2.2, 2.4);
  deckHouse.translate(-2.4, 2.4, 0);
  const boatGeo = safeMerge([hull, deckHouse]);
  const boatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const boatIM = new THREE.InstancedMesh(boatGeo, boatMat, boats.length);
  boatIM.frustumCulled = false;
  boats.forEach((b, i) => {
    cTmp.setHex(i < 10 ? 0x991b1b : (i % 2 === 0 ? 0x1d4ed8 : 0x0f766e));
    boatIM.setColorAt(i, cTmp);
  });
  if (boatIM.instanceColor) boatIM.instanceColor.needsUpdate = true;
  lifeGroup.add(boatIM);

  // Circling flocks of white birds over paddy plains & Hoành Sơn coast
  const birds = [];
  const flockCenters = [
    [350, -350, 48], [2200, -1800, 55], [46600, -30300, 78], [52800, -34200, 145], [50200, -28200, 65],
  ];
  for (const [fx, fy, fz] of flockCenters) {
    for (let b = 0; b < 18; b++) {
      birds.push({ fx, fy, fz: fz + (rand() - 0.5) * 18, r: 45 + rand() * 95, a: rand() * 6.28, spd: 0.35 + rand() * 0.2, ph: rand() * 6.28 });
    }
  }
  const birdGeo = new THREE.ConeGeometry(0.45, 1.5, 4);
  birdGeo.rotateX(Math.PI / 2);
  birdGeo.scale(2.4, 0.22, 0.8);
  const birdIM = new THREE.InstancedMesh(birdGeo, new THREE.MeshBasicMaterial({ color: 0xfafaf9 }), birds.length);
  birdIM.frustumCulled = false;
  lifeGroup.add(birdIM);

  // ==========================================================================
  // PER-FRAME ANIMATION UPDATE (~0.4 ms total!)
  // ==========================================================================
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qLeg = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const yAx = new THREE.Vector3(0, 1, 0);
  const zAx = new THREE.Vector3(0, 0, 1);
  let clock = 0;

  const shOff = new THREE.Vector3();
  const hpOff = new THREE.Vector3();
  const bagOff = new THREE.Vector3();
  const dirV3 = new THREE.Vector3();
  const upV3 = new THREE.Vector3(0, 1, 0);
  let ngEngine = null;
  let ngNight = false;
  let ngEnvTex = null;
  let ngEnvInt = 1.0;
  let playerAvatarRef = null;
  let fallbackHidden = false;

  const fallbackPeds = [pedTorsoIM, pedHeadIM, pedHairIM, pedArmLIM, pedArmRIM, pedLegLIM, pedLegRIM, pedBagIM];
  const fallbackVehs = [carIM, carGlassIM, busIM, busGlassIM];

  // Asynchronous non-blocking decode of real skeletal 3D people, motorbikes & cars (nguoixe pack)
  ensureNguoiXeBase64()
    .then((b64) => NguoiXeEngine.create(lifeGroup, b64, renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8))
    .then((eng) => {
      ngEngine = eng;
      eng.setNight(ngNight);
      if (ngEnvTex) eng.setEnv(ngEnvTex, ngEnvInt);
      if (playerAvatarRef && !playerAvatarRef._ngUpgraded) {
        const hero = eng.createHeroAvatar('nam4');
        playerAvatarRef.children.forEach((ch) => { ch.visible = false; });
        playerAvatarRef.add(hero);
        playerAvatarRef.updatePose = hero.updatePose;
        playerAvatarRef._ngUpgraded = true;
      }
      if (onReady) onReady(eng);
    })
    .catch((err) => {
      console.warn('NguoiXe engine fallback active:', err);
    });

  function setNight(isNight) {
    ngNight = !!isNight;
    if (ngEngine) ngEngine.setNight(ngNight);
  }

  function setEnv(envTex, inten = 1.0) {
    ngEnvTex = envTex;
    ngEnvInt = inten;
    if (ngEngine) ngEngine.setEnv(envTex, inten);
  }

  function update(dt, cabFollowState, activeCam, viewH = 950) {
    clock += dt;

    // 1. Update 6 HSR 8-car Bullet Trains
    let idxEnd = 0, idxMid = 0, idxAll = 0;
    for (let ti = 0; ti < N_TRAINS; ti++) {
      const tr = trains[ti];
      if (cabFollowState && ti === 2) {
        // Sync Express Train #2 right under the user's Cab-Ride camera!
        tr.s = cabFollowState.sta;
        tr.dir = 1;
      } else if (tr.stopped) {
        tr.dwell -= dt;
        if (tr.dwell <= 0) {
          tr.stopped = false;
          // Nudge past stopS so it accelerates smoothly away
          tr.s += tr.dir * 3.5;
        }
      } else {
        let spd = tr.baseSpd;
        if (tr.stopS !== null) {
          const distToStop = (tr.stopS - tr.s) * tr.dir;
          if (distToStop > 0 && distToStop < 380) {
            // Smooth braking curve into the station platform
            spd = Math.max(8.0, tr.baseSpd * (distToStop / 380));
            if (distToStop <= 2.8) {
              tr.s = tr.stopS;
              tr.stopped = true;
              tr.dwell = 6.5; // 6.5s passenger boarding dwell at platform!
              spd = 0;
            }
          } else if (distToStop < 0 && distToStop > -320) {
            // Smooth acceleration departing the station
            spd = Math.max(10.0, tr.baseSpd * Math.min(1, (-distToStop + 18) / 320));
          }
        }
        tr.s += tr.dir * spd * dt;
        if (tr.s >= tr.sHi) { tr.s = tr.sHi; tr.dir = -1; }
        if (tr.s <= tr.sLo) { tr.s = tr.sLo; tr.dir = 1; }
      }

      // Check if train center is inside any mountain tunnel -> show glowing see-through beacon!
      const sMidTrain = tr.s - tr.dir * 74;
      const inTun = tunnels.some((tn) => sMidTrain >= tn.s0 && sMidTrain <= tn.s1);
      if (inTun) {
        const pm = masterAt(sMidTrain);
        const uLat = lateralOffsetForTrain(tr, sMidTrain);
        q.setFromAxisAngle(yAx, pm.dir + (tr.dir > 0 ? 0 : Math.PI));
        m4.compose(V(pm.x + pm.nx * uLat, pm.y + pm.ny * uLat, pm.z + 1.0), q, sc.set(1, 1, 1));
      } else {
        m4.compose(pos.set(0, -9999, 0), q.identity(), sc.set(0.001, 0.001, 0.001));
      }
      beaconIM.setMatrixAt(ti, m4);

      for (let c = 0; c < CARS_PER; c++) {
        const sCar = tr.s - tr.dir * (c * 21.4);
        const p = masterAt(sCar);
        const uOff = lateralOffsetForTrain(tr, sCar);
        const isFront = c === 0, isRear = c === CARS_PER - 1;
        const yaw = p.dir + (tr.dir > 0 ? 0 : Math.PI);
        pos.copy(V(p.x + p.nx * uOff, p.y + p.ny * uOff, p.z + 0.50));

        if (isFront || isRear) {
          const noseYaw = isFront ? yaw : yaw + Math.PI;
          q.setFromAxisAngle(yAx, noseYaw);
          m4.compose(pos, q, sc.set(1, 1, 1));
          endShellIM.setMatrixAt(idxEnd, m4);
          endWinIM.setMatrixAt(idxEnd, m4);
          idxEnd++;
        } else {
          q.setFromAxisAngle(yAx, yaw);
          m4.compose(pos, q, sc.set(1, 1, 1));
          midShellIM.setMatrixAt(idxMid, m4);
          midWinIM.setMatrixAt(idxMid, m4);
          idxMid++;
        }
        q.setFromAxisAngle(yAx, yaw);
        m4.compose(pos, q, sc.set(1, 1, 1));
        stripeIM.setMatrixAt(idxAll, m4);
        underIM.setMatrixAt(idxAll, m4);
        idxAll++;
      }
    }
    endShellIM.instanceMatrix.needsUpdate = true;
    midShellIM.instanceMatrix.needsUpdate = true;
    endWinIM.instanceMatrix.needsUpdate = true;
    midWinIM.instanceMatrix.needsUpdate = true;
    stripeIM.instanceMatrix.needsUpdate = true;
    underIM.instanceMatrix.needsUpdate = true;
    beaconIM.instanceMatrix.needsUpdate = true;

    // Conventional National Rail Train
    if (natTrainGrp && NR_STATE) {
      const pts = NR_STATE.nrPts;
      natIdxF += natDir * 1.8 * dt;
      if (natIdxF >= pts.length - 12) { natIdxF = pts.length - 12; natDir = -1; }
      if (natIdxF <= 12) { natIdxF = 12; natDir = 1; }
      for (let c = 0; c < natTrainGrp.children.length; c++) {
        const idx = Math.max(0, Math.min(pts.length - 2, Math.floor(natIdxF - natDir * c * 0.9)));
        const p0 = pts[idx], p1 = pts[idx + 1];
        const cg = natTrainGrp.children[c];
        cg.position.copy(V(p0.x, p0.y, (p0.z || 14) + 0.45));
        cg.rotation.y = Math.atan2(p1.y - p0.y, p1.x - p0.x) + (natDir > 0 ? 0 : Math.PI);
      }
    }

    // 2 & 3. Update Pedestrians + Vehicles (Real Skeletal NguoiXe Engine when decoded, else Procedural Fallback)
    if (ngEngine && activeCam) {
      if (!fallbackHidden) {
        fallbackHidden = true;
        for (const m of fallbackPeds) m.visible = false;
        for (const m of fallbackVehs) m.visible = false;
      }
      ngEngine.begin(activeCam, false, viewH);

      for (let i = 0; i < nPeds; i++) {
        const w = pedPaths[i];
        w.t += (w.dir * w.spd * dt) / w.len;
        if (w.t >= 1) { w.t = 1; w.dir = -1; }
        if (w.t <= 0) { w.t = 0; w.dir = 1; }
        const wx = w.ax + (w.bx - w.ax) * w.t;
        const wy = w.ay + (w.by - w.ay) * w.t;
        const wz = w.az + (w.bz - w.az) * w.t;
        const heading = Math.atan2(w.by - w.ay, w.bx - w.ax) + (w.dir > 0 ? 0 : Math.PI);
        w.ng.beat += w.spd * dt;
        pos.copy(V(wx, wy, wz));
        dirV3.set(Math.cos(heading), 0, -Math.sin(heading));
        ngEngine.person(w.ng, pos, dirV3, upV3);
      }

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        v.d += v.dir * v.spd * dt;
        if (v.d >= v.totalL) v.d -= v.totalL;
        if (v.d < 0) v.d += v.totalL;
        let lo = 0, hi = v.cum.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (v.cum[mid] <= v.d) lo = mid; else hi = mid; }
        const segL = Math.max(0.01, v.cum[hi] - v.cum[lo]);
        const f = (v.d - v.cum[lo]) / segL;
        const a = v.poly[lo], b = v.poly[hi];
        let dx = b[0] - a[0], dy = b[1] - a[1];
        const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        const laneOff = v.dir > 0 ? -v.laneLat : v.laneLat; // Right-hand Vietnamese traffic
        const wx = a[0] + (b[0] - a[0]) * f + (-dy) * laneOff;
        const wy = a[1] + (b[1] - a[1]) * f + dx * laneOff;
        const wz = a[2] + (b[2] - a[2]) * f;
        v.ng.roll += v.spd * dt;
        const heading = Math.atan2(dy, dx) + (v.dir > 0 ? 0 : Math.PI);
        pos.copy(V(wx, wy, wz));
        dirV3.set(Math.cos(heading), 0, -Math.sin(heading));
        ngEngine.vehicle(v.ng, pos, dirV3, upV3);
      }

      ngEngine.end();
    } else {
      let bagSlot = 0;
      for (let i = 0; i < nPeds; i++) {
        const w = pedPaths[i];
        w.t += (w.dir * w.spd * dt) / w.len;
        if (w.t >= 1) { w.t = 1; w.dir = -1; }
        if (w.t <= 0) { w.t = 0; w.dir = 1; }
        const wx = w.ax + (w.bx - w.ax) * w.t;
        const wy = w.ay + (w.by - w.ay) * w.t;
        const wz = w.az + (w.bz - w.az) * w.t;
        const heading = Math.atan2(w.by - w.ay, w.bx - w.ax) + (w.dir > 0 ? 0 : Math.PI);

        const stride = Math.sin(clock * 6.5 * w.spd + w.phase);
        const bob = Math.abs(stride) * 0.038;
        q.setFromAxisAngle(yAx, heading);
        sc.setScalar(w.scale);

        pos.copy(V(wx, wy, wz + bob));
        m4.compose(pos, q, sc);
        pedTorsoIM.setMatrixAt(i, m4);
        pedHeadIM.setMatrixAt(i, m4);
        pedHairIM.setMatrixAt(i, m4);

        const fwdX = Math.cos(heading), fwdZ = -Math.sin(heading);
        const rgtX = -fwdZ, rgtZ = fwdX;
        const hipY = wz + 0.82 * w.scale + bob;

        hpOff.set(pos.x + rgtX * 0.095 * w.scale, hipY, pos.z + rgtZ * 0.095 * w.scale);
        qLeg.setFromAxisAngle(zAx, stride * 0.48);
        m4.compose(hpOff, q.clone().multiply(qLeg), sc);
        pedLegLIM.setMatrixAt(i, m4);

        hpOff.set(pos.x - rgtX * 0.095 * w.scale, hipY, pos.z - rgtZ * 0.095 * w.scale);
        qLeg.setFromAxisAngle(zAx, -stride * 0.48);
        m4.compose(hpOff, q.clone().multiply(qLeg), sc);
        pedLegRIM.setMatrixAt(i, m4);

        const shY = wz + 1.37 * w.scale + bob;
        shOff.set(pos.x + rgtX * 0.23 * w.scale, shY, pos.z + rgtZ * 0.23 * w.scale);
        qLeg.setFromAxisAngle(zAx, -stride * 0.40);
        m4.compose(shOff, q.clone().multiply(qLeg), sc);
        pedArmLIM.setMatrixAt(i, m4);

        shOff.set(pos.x - rgtX * 0.23 * w.scale, shY, pos.z - rgtZ * 0.23 * w.scale);
        qLeg.setFromAxisAngle(zAx, stride * 0.40);
        m4.compose(shOff, q.clone().multiply(qLeg), sc);
        pedArmRIM.setMatrixAt(i, m4);

        if (i % 3 === 0 && bagSlot < bagIndices.length) {
          bagOff.set(pos.x + rgtX * 0.36 * w.scale - fwdX * 0.24 * w.scale, wz, pos.z + rgtZ * 0.36 * w.scale - fwdZ * 0.24 * w.scale);
          m4.compose(bagOff, q, sc);
          pedBagIM.setMatrixAt(bagSlot++, m4);
        }
      }
      pedTorsoIM.instanceMatrix.needsUpdate = true;
      pedHeadIM.instanceMatrix.needsUpdate = true;
      pedHairIM.instanceMatrix.needsUpdate = true;
      pedArmLIM.instanceMatrix.needsUpdate = true;
      pedArmRIM.instanceMatrix.needsUpdate = true;
      pedLegLIM.instanceMatrix.needsUpdate = true;
      pedLegRIM.instanceMatrix.needsUpdate = true;
      pedBagIM.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        v.d += v.dir * v.spd * dt;
        if (v.d >= v.totalL) v.d -= v.totalL;
        if (v.d < 0) v.d += v.totalL;
        let lo = 0, hi = v.cum.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (v.cum[mid] <= v.d) lo = mid; else hi = mid; }
        const segL = Math.max(0.01, v.cum[hi] - v.cum[lo]);
        const f = (v.d - v.cum[lo]) / segL;
        const a = v.poly[lo], b = v.poly[hi];
        let dx = b[0] - a[0], dy = b[1] - a[1];
        const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        const laneOff = v.dir > 0 ? -v.laneLat : v.laneLat; // Right-hand Vietnamese traffic
        const wx = a[0] + (b[0] - a[0]) * f + (-dy) * laneOff;
        const wy = a[1] + (b[1] - a[1]) * f + dx * laneOff;
        const wz = a[2] + (b[2] - a[2]) * f;

        q.setFromAxisAngle(yAx, Math.atan2(dy, dx) + (v.dir > 0 ? 0 : Math.PI));
        sc.setScalar(1.0);
        m4.compose(V(wx, wy, wz), q, sc);
        if (v.isBus) {
          busIM.setMatrixAt(v._slot, m4);
          busGlassIM.setMatrixAt(v._slot, m4);
        } else {
          carIM.setMatrixAt(v._slot, m4);
          carGlassIM.setMatrixAt(v._slot, m4);
        }
      }
      carIM.instanceMatrix.needsUpdate = true;
      carGlassIM.instanceMatrix.needsUpdate = true;
      busIM.instanceMatrix.needsUpdate = true;
      busGlassIM.instanceMatrix.needsUpdate = true;
    }

    // 4. Update Boats & Circling Bird Flocks
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      b.ang += b.spd * dt;
      const wx = b.cx + Math.cos(b.ang) * b.r;
      const wy = b.cy + Math.sin(b.ang) * b.r;
      const bobZ = 0.15 + Math.sin(clock * 1.8 + b.phase) * 0.12;
      q.setFromAxisAngle(yAx, b.ang + (b.spd > 0 ? Math.PI / 2 : -Math.PI / 2));
      sc.setScalar(b.scale);
      m4.compose(V(wx, wy, bobZ), q, sc);
      boatIM.setMatrixAt(i, m4);
    }
    boatIM.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < birds.length; i++) {
      const bd = birds[i];
      bd.a += bd.spd * dt;
      const wx = bd.fx + Math.cos(bd.a) * bd.r;
      const wy = bd.fy + Math.sin(bd.a) * bd.r;
      const wz = bd.fz + Math.sin(clock * 2.2 + bd.ph) * 2.4;
      q.setFromAxisAngle(yAx, bd.a + Math.PI / 2);
      const flap = 0.8 + 0.35 * Math.sin(clock * 9.0 + bd.ph);
      sc.set(flap, 1, 1);
      m4.compose(V(wx, wy, wz), q, sc);
      birdIM.setMatrixAt(i, m4);
    }
    birdIM.instanceMatrix.needsUpdate = true;
  }

  // 3rd-Person Playable Vietnamese Traveler Avatar for Walk Mode!
  function createPlayerAvatar() {
    const av = new THREE.Group();
    const shirtM = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.62 });
    const skinM  = new THREE.MeshStandardMaterial({ color: 0xdfa982, roughness: 0.58 });
    const hairM  = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.80 });
    const pantM  = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
    const hatM   = new THREE.MeshStandardMaterial({ color: 0xe7c888, roughness: 0.78, side: THREE.DoubleSide }); // Nón lá or travel cap

    const bodyGrp = new THREE.Group();
    av.add(bodyGrp);
    const tM = new THREE.Mesh(torsoGeo, shirtM); tM.castShadow = true; bodyGrp.add(tM);
    const hM = new THREE.Mesh(headGeo, skinM);   hM.castShadow = true; bodyGrp.add(hM);
    const hrM = new THREE.Mesh(hairG, hairM);    hrM.castShadow = true; bodyGrp.add(hrM);
    const nonLa = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 16, 1, true), hatM);
    nonLa.position.set(0, 1.71, 0); bodyGrp.add(nonLa);

    const armL = new THREE.Mesh(armGeo, shirtM); armL.position.set(0, 1.37, 0.23); armL.castShadow = true; bodyGrp.add(armL);
    const armR = new THREE.Mesh(armGeo, shirtM); armR.position.set(0, 1.37, -0.23); armR.castShadow = true; bodyGrp.add(armR);
    const legL = new THREE.Mesh(legGeo, pantM);  legL.position.set(0, 0.82, 0.095); legL.castShadow = true; bodyGrp.add(legL);
    const legR = new THREE.Mesh(legGeo, pantM);  legR.position.set(0, 0.82, -0.095); legR.castShadow = true; bodyGrp.add(legR);

    let phase = 0;
    av.updatePose = (dt, movingSpd) => {
      if (movingSpd > 0.2) {
        phase += dt * movingSpd * 2.1;
        const s = Math.sin(phase);
        legL.rotation.z = s * 0.55;
        legR.rotation.z = -s * 0.55;
        armL.rotation.z = -s * 0.48;
        armR.rotation.z = s * 0.48;
        bodyGrp.position.y = Math.abs(s) * 0.045;
      } else {
        legL.rotation.z *= 0.82;
        legR.rotation.z *= 0.82;
        armL.rotation.z *= 0.82;
        armR.rotation.z *= 0.82;
        bodyGrp.position.y *= 0.82;
      }
    };
    playerAvatarRef = av;
    if (ngEngine && !av._ngUpgraded) {
      const hero = ngEngine.createHeroAvatar('nam4');
      av.children.forEach((ch) => { ch.visible = false; });
      av.add(hero);
      av.updatePose = hero.updatePose;
      av._ngUpgraded = true;
    }
    return av;
  }

  return { update, trains, createPlayerAvatar, setNight, setEnv };
}
