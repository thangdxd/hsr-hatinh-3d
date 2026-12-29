// Phụ kiện ĐSTĐC (HSR) + Nhà ga / trạm cho Live 3D.
// Quy cách lấy theo thư viện Tuyen3D-HSR (hsr-3d.js, ga-hsr-3d.js), dựng lại bằng Three.js.
import * as THREE from 'three';

export const HSR_LAYERS = {
  slab:  'Ray bản bê tông (thay tà vẹt)',
  ocs:   'Cột + dây điện OCS 25 kV (50 m)',
  noise: 'Tường chống ồn trên cầu cạn',
  fence: 'Hàng rào hành lang (đoạn nền)',
  subst: 'Trạm điện kéo / khung bảo vệ',
  stn:   'Nhà ga, trạm bảo dưỡng',
};
export const HSR_DEF = { slab: true, ocs: true, noise: true, fence: true, subst: true, stn: true };

export const LOAI_GA = {
  GA_THONG_QUA:   { ten: 'Ga thông qua (Loại 3, ke 2 bên 9×410 m)', soDuong: 4, keLoai: 'ben', keRong: 9.0, keDai: 410, keCao: 1.25, sSan: 650, sNha: 84, rNha: 22, hNha: 14.5 },
  GA_KHACH_HANG:  { ten: 'Ga khách + bãi hàng 650 m', soDuong: 4, keLoai: 'ben', keRong: 9.0, keDai: 410, keCao: 1.25, sSan: 720, sNha: 92, rNha: 24, hNha: 15.0, coHang: true },
  GA_KE_DAO:      { ten: 'Ga tất cả tàu dừng (Loại 2, 2 ke đảo)', soDuong: 4, keLoai: 'dao', keRong: 11.0, keDai: 410, keCao: 1.25, sSan: 660, sNha: 108, rNha: 28, hNha: 16.5 },
  GA_DAU_MOI:     { ten: 'Ga đầu mối (Loại 1, 6 đường, 3 ke đảo)', soDuong: 6, keLoai: 'dau_moi', keRong: 11.0, keDai: 410, keCao: 1.25, sSan: 760, sNha: 132, rNha: 34, hNha: 18.0 },
  TRAM_BAO_DUONG: { ten: 'Trạm bảo dưỡng hạ tầng / Depot', soDuong: 3, keLoai: 'none', sSan: 480, sNha: 64, rNha: 16, hNha: 9.0, laTramBD: true },
};
export const LOAI_TRAM = { SS: 'Trạm điện kéo SS 25 kV', SP: 'Trạm phân đoạn SP', SSP: 'Trạm phân đoạn phụ SSP', KHUNG: 'Khung bảo vệ vượt đường bộ' };

// Ga & trạm theo TKSB Hà Tĩnh – Quảng Trị (giống nút "Nạp ga mẫu" của Tuyen3D)
export const GA_MAU = [
  { kieu: 'GA_THONG_QUA', ten: 'Ga Hà Tĩnh', s: 332300, phia: 1 },
  { kieu: 'TRAM_BAO_DUONG', ten: 'Trạm bảo dưỡng hạ tầng Kỳ Anh', s: 360000, phia: 1 },
  { kieu: 'GA_KHACH_HANG', ten: 'Ga Vũng Áng', s: 390575, phia: 1 },
  { kieu: 'TRAM_BAO_DUONG', ten: 'Trạm bảo dưỡng Quảng Trạch', s: 446000, phia: -1 },
  { kieu: 'GA_THONG_QUA', ten: 'Ga Đồng Hới', s: 468800, phia: 1 },
  { kieu: 'TRAM_BAO_DUONG', ten: 'Trạm bảo dưỡng Lệ Thủy', s: 514000, phia: 1 },
  { kieu: 'GA_THONG_QUA', ten: 'Ga Đông Hà', s: 556100, phia: 1 },
];

const MAT = {
  ban_ray:     { color: 0xa29d93, roughness: 0.84, metalness: 0.04 },
  ray_thep:    { color: 0xdbe3ec, metalness: 0.88, roughness: 0.22 },
  cot_ocs:     { color: 0x7b8591, metalness: 0.65, roughness: 0.36 },
  day_ocs:     { color: 0x1e242b, roughness: 0.55 },
  tuong_on:    { color: 0x9cc7dc, transparent: true, opacity: 0.62, depthWrite: false },
  be_tong:     { color: 0xd4cfc4, roughness: 0.80 },
  hang_rao:    { color: 0x567d4a, roughness: 0.78 },
  tram_dien:   { color: 0xc0392b, roughness: 0.55 },
  nha_ga:      { color: 0xeae4d6, roughness: 0.68 },
  ballast:     { color: 0x756d61, roughness: 0.96 },
  ke_ga:       { color: 0xd9d2c3, roughness: 0.82 },
  mai_che_ga:  { color: 0x3d6fa8, roughness: 0.45, metalness: 0.25 },
  thiet_bi_ga: { color: 0x56677a, roughness: 0.55 },
};

/** Bộ gom tam giác theo vật liệu, gắn vào nhóm của một lớp. */
class Mesher {
  constructor(V, concreteTex = null) { this.V = V; this.buf = {}; this.concreteTex = concreteTex; }
  L(name) {
    const b = this.buf[name] || (this.buf[name] = []);
    const V = this.V;
    return {
      dinh: p => V(p[0], p[1], p[2]),
      tu: (a, b2, c, d) => { b.push(a, b2, c, a, c, d); },
    };
  }
  flush(group) {
    const texMats = new Set(['ban_ray', 'be_tong', 'ke_ga']);
    for (const [name, pts] of Object.entries(this.buf)) {
      if (!pts.length) continue;
      const arr = new Float32Array(pts.length * 3);
      const uv = new Float32Array(pts.length * 2);
      pts.forEach((p, i) => {
        p.toArray(arr, i * 3);
        uv[i * 2] = (p.x + p.z) * 0.14;
        uv[i * 2 + 1] = p.y * 0.14;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const opts = { side: THREE.DoubleSide, shadowSide: THREE.FrontSide, ...MAT[name] };
      if (this.concreteTex && texMats.has(name)) opts.map = this.concreteTex;
      group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial(opts)));
    }
    this.buf = {};
  }
}

// ---- Hình học cơ bản (giống Tuyen3D) ----
function daiHop(luoi, tim, lts, zFn, u0, u1, zDay, zMat) {
  let vt = null;
  for (const lt of lts) {
    const z = zFn(lt), pL = tim.diem(lt, u0), pR = tim.diem(lt, u1);
    const a = luoi.dinh([pL[0], pL[1], z + zDay]), b = luoi.dinh([pR[0], pR[1], z + zDay]);
    const c = luoi.dinh([pR[0], pR[1], z + zMat]), d = luoi.dinh([pL[0], pL[1], z + zMat]);
    if (vt) { luoi.tu(vt[3], vt[2], c, d); luoi.tu(vt[0], vt[3], d, a); luoi.tu(vt[2], vt[1], b, c); }
    vt = [a, b, c, d];
  }
}
function cotHop(luoi, tim, lt, u0, u1, dL, z0, z1) {
  const a = tim.diem(lt - dL / 2, u0), b = tim.diem(lt - dL / 2, u1), c = tim.diem(lt + dL / 2, u1), d = tim.diem(lt + dL / 2, u0);
  const v = [a, b, c, d].map(p => luoi.dinh([p[0], p[1], z0])).concat([a, b, c, d].map(p => luoi.dinh([p[0], p[1], z1])));
  [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]].forEach(f => luoi.tu(v[f[0]], v[f[1]], v[f[2]], v[f[3]]));
}
function daiBien(luoi, tim, lts, zFn, u0Fn, u1Fn, z0, z1) {
  let vt = null;
  lts.forEach((lt, i) => {
    const z = zFn(lt);
    const u0 = typeof u0Fn === 'function' ? u0Fn(lt, i) : u0Fn, u1 = typeof u1Fn === 'function' ? u1Fn(lt, i) : u1Fn;
    const pL = tim.diem(lt, Math.min(u0, u1)), pR = tim.diem(lt, Math.max(u0, u1));
    const a = luoi.dinh([pL[0], pL[1], z + z0]), b = luoi.dinh([pR[0], pR[1], z + z0]);
    const c = luoi.dinh([pR[0], pR[1], z + z1]), d = luoi.dinh([pL[0], pL[1], z + z1]);
    if (vt) { luoi.tu(vt[3], vt[2], c, d); luoi.tu(vt[0], vt[3], d, a); luoi.tu(vt[2], vt[1], b, c); } else luoi.tu(a, b, c, d);
    vt = [a, b, c, d];
  });
  if (vt) luoi.tu(vt[3], vt[2], vt[1], vt[0]);
}
function hopDoc(luoi, tim, ltA, ltB, u0, u1, z0, z1, zFn) {
  const lts = [], buoc = Math.max(20, (ltB - ltA) / 20);
  for (let l = ltA; l < ltB - 1e-6; l += buoc) lts.push(l);
  lts.push(ltB);
  daiBien(luoi, tim, lts, zFn, u0, u1, z0, z1);
}
const ltsOf = (a, b, step) => { const r = []; for (let l = a; l < b - 1e-6; l += step) r.push(l); r.push(b); return r; };
const interval = (a, b) => [Math.min(a, b), Math.max(a, b)];

// ---- Đường ray HSR (ray bản) + OCS ----
const HS = { cachTim: 5.0, khoRay: 1.435, rongBan: 2.8, dayBan: 0.24, caoRay: 0.17, rongRay: 0.16, buocOCS: 50, caoCot: 7.0, caoDay: 5.3, lechCot: 4.4 };

function slab(M, tim, segs, zFn) {
  const ban = M.L('ban_ray'), ray = M.L('ray_thep');
  for (const [tu, den] of segs) {
    const lts = ltsOf(tu, den, Math.max(10, Math.min(25, (den - tu) / 600)));
    for (const uc of [-HS.cachTim / 2, HS.cachTim / 2]) {
      daiHop(ban, tim, lts, zFn, uc - HS.rongBan / 2, uc + HS.rongBan / 2, 0, HS.dayBan);
      const nk = HS.khoRay / 2;
      daiHop(ray, tim, lts, zFn, uc - nk - HS.rongRay / 2, uc - nk + HS.rongRay / 2, HS.dayBan, HS.dayBan + HS.caoRay);
      daiHop(ray, tim, lts, zFn, uc + nk - HS.rongRay / 2, uc + nk + HS.rongRay / 2, HS.dayBan, HS.dayBan + HS.caoRay);
    }
  }
}
function ocs(M, tim, segs, zFn) {
  const cot = M.L('cot_ocs'), day = M.L('day_ocs'), timRay = [-HS.cachTim / 2, HS.cachTim / 2];
  const zTop = HS.dayBan + HS.caoRay + HS.caoCot, zCan = HS.dayBan + HS.caoRay + HS.caoDay + 0.35, zDay = HS.dayBan + HS.caoRay + HS.caoDay;
  for (const [tu, den] of segs) {
    const lts = ltsOf(tu, den, Math.max(10, Math.min(25, (den - tu) / 600)));
    timRay.forEach(uc => daiHop(day, tim, lts, zFn, uc - 0.04, uc + 0.04, zDay - 0.04, zDay + 0.04));
    for (let s = Math.ceil(tu / HS.buocOCS) * HS.buocOCS; s <= den + 1e-6; s += HS.buocOCS) {
      const z = zFn(s);
      cotHop(cot, tim, s, -HS.lechCot - 0.22, -HS.lechCot + 0.22, 0.36, z, z + zTop);
      cotHop(cot, tim, s, HS.lechCot - 0.22, HS.lechCot + 0.22, 0.36, z, z + zTop);
      cotHop(cot, tim, s, -HS.lechCot, timRay[0] + 0.3, 0.16, z + zCan, z + zCan + 0.18);
      cotHop(cot, tim, s, timRay[1] - 0.3, HS.lechCot, 0.16, z + zCan, z + zCan + 0.18);
    }
  }
}
function noise(M, tim, segs, zFn, hw) {
  const tuong = M.L('tuong_on'), bt = M.L('be_tong');
  const uIn = Math.max(6.25, hw - 0.55), uOut = uIn + 0.25;
  for (const [ta, tb] of segs) {
    if (tb - ta < 8) continue;
    const l = ltsOf(ta, tb, 20);
    for (const ph of [-1, 1]) {
      daiHop(bt, tim, l, zFn, ...interval(ph * uIn, ph * uOut), 0, 0.95);
      daiHop(tuong, tim, l, zFn, ...interval(ph * uIn, ph * uOut), 0.95, 2.75);
    }
  }
}
function fence(M, tim, segs, zFn, hw) {
  const rao = M.L('hang_rao'), ur0 = Math.max(6.65, hw + 0.4);
  for (const [ra, rb] of segs) {
    if (rb - ra < 12) continue;
    const l = ltsOf(ra, rb, 24);
    for (const ur of [-ur0, ur0]) {
      daiHop(rao, tim, l, zFn, ur - 0.06, ur + 0.06, 1.48, 1.66);
      daiHop(rao, tim, l, zFn, ur - 0.05, ur + 0.05, 0.72, 0.84);
      for (let sp = ra; sp <= rb + 1e-6; sp += 12) { const zp = zFn(sp); cotHop(rao, tim, sp, ur - 0.09, ur + 0.09, 0.16, zp, zp + 1.78); }
    }
  }
}
function tramDien(M, tim, zFn, tr, nhan) {
  const sl = +tr.s, ph = tr.phia === -1 ? -1 : 1;
  if (tr.kieu === 'KHUNG') {
    const tb = M.L('thiet_bi_ga'), zk = zFn(sl), lk = 16;
    for (const ds of [-lk / 2, lk / 2]) for (const [a, b] of [[-6.8, -6.3], [6.3, 6.8]]) cotHop(tb, tim, sl + ds, a, b, 0.45, zk, zk + 6.4);
    cotHop(tb, tim, sl, -6.8, 6.8, lk, zk + 5.95, zk + 6.4);
    nhan.push({ ten: tr.ten || 'Khung bảo vệ HSR', lt: sl, off: 0, z: zk + 7.5 });
    return;
  }
  const tramL = M.L('tram_dien'), nha = M.L('nha_ga'), san = M.L('be_tong'), cotT = M.L('cot_ocs');
  const loai = tr.kieu || 'SS', dai = loai === 'SS' ? 80 : 48, rong = loai === 'SS' ? 56 : 34;
  const u0 = ph * 11, u1 = ph * (11 + rong), z0 = zFn(sl) - 0.4;
  cotHop(san, tim, sl, ...interval(u0, u1), dai, z0, z0 + 0.55);
  cotHop(nha, tim, sl - dai * 0.18, ...interval(u0 + ph * 4, u0 + ph * rong * 0.46), dai * 0.38, z0 + 0.55, z0 + 6.8);
  cotHop(tramL, tim, sl + dai * 0.16, ...interval(u0 + ph * rong * 0.52, u0 + ph * rong * 0.88), 11, z0 + 0.55, z0 + 5.8);
  cotHop(tramL, tim, sl - dai * 0.24, ...interval(u0 + ph * rong * 0.52, u0 + ph * rong * 0.88), 11, z0 + 0.55, z0 + 5.8);
  cotHop(tramL, tim, sl, -HS.lechCot - 0.35, -HS.lechCot + 0.35, 0.5, z0 + 0.4, z0 + 8.6);
  cotHop(tramL, tim, sl, HS.lechCot - 0.35, HS.lechCot + 0.35, 0.5, z0 + 0.4, z0 + 8.6);
  cotHop(cotT, tim, sl, -HS.lechCot - 0.35, HS.lechCot + 0.35, 0.45, z0 + 8.1, z0 + 8.6);
  nhan.push({ ten: tr.ten || (loai + ' 25 kV AT'), lt: sl, off: ph * (11 + rong / 2), z: z0 + 10 });
}

// ---- Nhà ga (port từ ga-hsr-3d.js) ----
function veDuongRay(ballast, ray, tim, lts, zFn, uMid, laBallast) {
  const kho = 1.435, rr = 0.16, zNen = laBallast ? 0.35 : 0.24;
  if (laBallast) daiBien(ballast, tim, lts, zFn, (l, i) => uMid(l, i) - 2.1, (l, i) => uMid(l, i) + 2.1, -0.05, zNen);
  for (const dr of [-kho / 2, kho / 2]) daiBien(ray, tim, lts, zFn, (l, i) => uMid(l, i) + dr - rr / 2, (l, i) => uMid(l, i) + dr + rr / 2, zNen, zNen + 0.17);
}
function veKhungCongOCS(cot, day, tim, s0, s1, zFn, uT, uP) {
  for (let s = Math.ceil(s0 / 50) * 50; s <= s1 + 1e-6; s += 50) {
    hopDoc(cot, tim, s - 0.2, s + 0.2, uT - 0.2, uT + 0.2, 0, 7.6, zFn);
    hopDoc(cot, tim, s - 0.2, s + 0.2, uP - 0.2, uP + 0.2, 0, 7.6, zFn);
    hopDoc(cot, tim, s - 0.15, s + 0.15, uT, uP, 6.2, 6.45, zFn);
  }
  const lts = ltsOf(s0, s1, 25);
  daiBien(day, tim, lts, zFn, uT + 0.5, uT + 0.58, 5.7, 5.78);
  daiBien(day, tim, lts, zFn, uP - 0.58, uP - 0.5, 5.7, 5.78);
}
function veGhi(ray, tb, tim, ltMui, chieu, uGoc, uPhu, tg, zFn) {
  const lGhi = tg === 12 ? 38 : 66, ltCuoi = ltMui + chieu * lGhi, ltTam = ltMui + chieu * lGhi * 0.62;
  let ltsG = [ltMui, ltMui + chieu * lGhi * 0.35, ltTam, ltCuoi]; if (chieu < 0) ltsG = ltsG.reverse();
  const uDich = uGoc + (uPhu > uGoc ? 1 : -1) * (tg === 12 ? 3.2 : 2.9);
  for (const dr of [-0.7175, 0.7175]) {
    const f = (lt, e) => { const t = (lt - ltMui) / ((ltCuoi - ltMui) || 1); return uGoc + (uDich - uGoc) * t + dr + e; };
    daiBien(ray, tim, ltsG, zFn, lt => f(lt, -0.08), lt => f(lt, 0.08), 0.25, 0.43);
  }
  hopDoc(tb, tim, ltMui - 1.2, ltMui + 1.2, uGoc + (uPhu > uGoc ? 1.15 : -1.75), uGoc + (uPhu > uGoc ? 1.75 : -1.15), 0.15, 0.52, zFn);
  hopDoc(tb, tim, ltTam - 2.2, ltTam + 2.2, (uGoc + uDich) / 2 - 0.35, (uGoc + uDich) / 2 + 0.35, 0.25, 0.44, zFn);
}
function dungMotGa(M, c, tim, zFn, nhan) {
  const ltC = +c.s; if (!isFinite(ltC)) return;
  const cfg = LOAI_GA[c.kieu] || LOAI_GA.GA_THONG_QUA, sSan = c.dai_san || cfg.sSan;
  const s0 = Math.max(tim.tu, ltC - sSan / 2), s1 = Math.min(tim.den, ltC + sSan / 2);
  if (s1 - s0 < 60) return;
  const cach = HS.cachTim, phia = c.phia === -1 ? -1 : 1;
  const ballast = M.L('ballast'), ray = M.L('ray_thep'), ke = M.L('ke_ga'), nha = M.L('nha_ga');
  const maiChe = M.L('mai_che_ga'), cot = M.L('cot_ocs'), day = M.L('day_ocs'), tb = M.L('thiet_bi_ga');
  const lts = ltsOf(s0, s1, 15);
  const sKe0 = ltC - (cfg.keDai || 340) / 2, sKe1 = ltC + (cfg.keDai || 340) / 2;
  const lVuot = Math.min(110, (sKe0 - s0) * 0.85);
  const uPhu = (lt, uMax, uGoc) => {
    if (lt >= sKe0 - 15 && lt <= sKe1 + 15) return uMax;
    const t = lt < sKe0 - 15 ? (lt - s0 - 15) / Math.max(20, lVuot) : (s1 - 15 - lt) / Math.max(20, lVuot);
    return uGoc + (uMax - uGoc) * Math.max(0, Math.min(1, t));
  };

  if (cfg.laTramBD) {
    const uBD1 = phia * (cach / 2 + 5.2), uBD2 = phia * (cach / 2 + 10.4);
    hopDoc(ballast, tim, s0 + 20, s1 - 20, ...interval(phia * (cach / 2 + 2.2), phia * (cach / 2 + 22)), -0.35, 0.25, zFn);
    veDuongRay(ballast, ray, tim, lts, zFn, lt => uPhu(lt, uBD1, phia * cach / 2), true);
    veGhi(ray, tb, tim, s0 + 14, 1, phia * cach / 2, uBD1, 12, zFn);
    veGhi(ray, tb, tim, s1 - 14, -1, phia * cach / 2, uBD1, 12, zFn);
    hopDoc(ballast, tim, sKe0, sKe1, uBD2 - 2.1, uBD2 + 2.1, -0.05, 0.35, zFn);
    veDuongRay(ballast, ray, tim, [sKe0, sKe1], zFn, () => uBD2, false);
    const xu0 = phia * (cach / 2 + 13.5), xu1 = phia * (cach / 2 + 26.5);
    hopDoc(nha, tim, ltC - 42, ltC + 42, ...interval(xu0, xu1), 0, 8.2, zFn);
    hopDoc(maiChe, tim, ltC - 44, ltC + 44, ...interval(xu0 - phia, xu1 + phia), 8.2, 8.9, zFn);
    hopDoc(tb, tim, ltC + 55, ltC + 105, ...interval(xu0, xu0 + phia), 0, 9.5, zFn);
    nhan.push({ ten: c.ten || 'Trạm bảo dưỡng HSR', lt: ltC, off: phia * 18, z: zFn(ltC) + 12 });
    return;
  }

  const uNgoai = 7.9;
  if (cfg.keLoai === 'ben') {
    hopDoc(ballast, tim, sKe0 - 30, sKe1 + 30, -19.2, 19.2, -0.45, 0.25, zFn);
    for (const sg of [-1, 1]) {
      veDuongRay(ballast, ray, tim, lts, zFn, lt => sg * uPhu(lt, uNgoai, cach / 2), true);
      veGhi(ray, tb, tim, s0 + 14, 1, sg * cach / 2, sg * uNgoai, 18, zFn);
      veGhi(ray, tb, tim, s1 - 14, -1, sg * cach / 2, sg * uNgoai, 18, zFn);
      // International granite platform + PSD glass screen doors rendered by buildInternationalStation
      // modern curved canopy rendered by buildModernStation
    }
    veKhungCongOCS(cot, day, tim, s0 + 25, s1 - 25, zFn, -9.8, 9.8);
  } else {
    const rongTong = cfg.keLoai === 'dau_moi' ? 27.5 : 21.5;
    hopDoc(ballast, tim, sKe0 - 30, sKe1 + 30, -rongTong, rongTong, -0.45, 0.25, zFn);
    for (const sg of [-1, 1]) {
      veDuongRay(ballast, ray, tim, lts, zFn, lt => sg * uPhu(lt, 17.06, cach / 2), true);
      veGhi(ray, tb, tim, s0 + 14, 1, sg * cach / 2, sg * 17.06, 18, zFn);
      veGhi(ray, tb, tim, s1 - 14, -1, sg * cach / 2, sg * 17.06, 18, zFn);
      // International island platform rendered by buildInternationalStation
      // modern canopy rendered by buildModernStation
      if (cfg.keLoai === 'dau_moi') veDuongRay(ballast, ray, tim, lts, zFn, lt => sg * uPhu(lt, 22.46, cach / 2), true);
    }
    veKhungCongOCS(cot, day, tim, s0 + 25, s1 - 25, zFn, -rongTong + 1.5, rongTong - 1.5);
  }
  // modern glass concourse & entrance plaza rendered by buildModernStation
  if (cfg.coHang) {
    const uBai0 = phia * 29.0, sH0 = Math.max(tim.tu, ltC - 325), sH1 = Math.min(tim.den, ltC + 325);
    const ltsH = ltsOf(sH0, sH1, 25);
    hopDoc(ballast, tim, sH0, sH1, ...interval(uBai0 - phia * 2, uBai0 + phia * 48), -0.45, 0.25, zFn);
    for (let r = 0; r < 4; r++) { const uTr = uBai0 + phia * (4.0 + r * 4.8); veDuongRay(ballast, ray, tim, ltsH, zFn, () => uTr, false); }
    const uKeH0 = uBai0 + phia * 22.0, uKeH1 = uKeH0 + phia * 11.0;
    hopDoc(ke, tim, ltC - 225, ltC + 225, ...interval(uKeH0, uKeH1), 0, 1.45, zFn);
    hopDoc(nha, tim, ltC - 180, ltC - 40, ...interval(uKeH1 + phia * 2, uKeH1 + phia * 18), 0, 8.8, zFn);
    hopDoc(nha, tim, ltC + 40, ltC + 180, ...interval(uKeH1 + phia * 2, uKeH1 + phia * 18), 0, 8.8, zFn);
    for (const dl of [-80, 0, 80]) {
      hopDoc(tb, tim, ltC + dl - 0.6, ltC + dl + 0.6, ...interval(uBai0 + phia * 2, uKeH0 + phia * 2), 10.5, 11.4, zFn);
      hopDoc(tb, tim, ltC + dl - 0.5, ltC + dl + 0.5, ...interval(uBai0 + phia * 1.5, uBai0 + phia * 2.5), 0, 10.5, zFn);
      hopDoc(tb, tim, ltC + dl - 0.5, ltC + dl + 0.5, ...interval(uKeH0 + phia * 1.5, uKeH0 + phia * 2.5), 0, 10.5, zFn);
    }
  }
  nhan.push({ ten: c.ten || 'Ga HSR', lt: ltC, off: phia * (cfg.coHang ? 26 : 16), z: zFn(ltC) + cfg.hNha + 3 });
}

// ---- Hợp / trừ khoảng ----
function merge(list) {
  const r = list.map(a => [a[0], a[1]]).sort((a, b) => a[0] - b[0]), out = [];
  for (const q of r) { if (out.length && q[0] <= out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], q[1]); else out.push(q); }
  return out;
}
function subtract(base, cut) {
  const c = merge(cut), out = [];
  for (const [a, b] of base) {
    let cur = a;
    for (const [x, y] of c) { if (y <= cur || x >= b) continue; if (x > cur) out.push([cur, x]); cur = Math.max(cur, y); }
    if (cur < b) out.push([cur, b]);
  }
  return out;
}

/**
 * Dựng phụ kiện + ga cho tuyến L.
 * ctx: { L, at(s)->{x,y,z,nx,ny}, V, runs, hw, isHSR, layers:{slab,...}, points:[{loai:'ga'|'tram', kieu, ten, s, phia}], addLabel(text, pos) }
 * Trả về { groups: {key: THREE.Group}, sleeperOff: bool }
 */
export function buildHsr(ctx) {
  const { L, at, V, runs, hw, isHSR, points } = ctx;
  const n = L.s.length, tu = L.s[0], den = L.s[n - 1];
  const tim = {
    tu, den,
    diem: (lt, u) => { const p = at(Math.max(tu, Math.min(den, lt))); return [p.x - p.nx * u, p.y - p.ny * u]; },  // u > 0: bên phải theo chiều lý trình
  };
  const zFn = lt => at(Math.max(tu, Math.min(den, lt))).z;
  const S = i => L.s[i];
  const seg = t => runs.filter(r => t.includes(r.t)).map(r => [S(Math.max(0, r.i0 - 1)), S(r.i1)]).filter(q => q[1] > q[0]);
  const all = seg(['br', 'tn', 'ew']);
  const gaList = (points || []).filter(p => p.loai === 'ga' && p.s >= tu - 400 && p.s <= den + 400);
  const tramList = (points || []).filter(p => p.loai === 'tram' && p.s >= tu - 50 && p.s <= den + 50);
  const gaZones = gaList.map(g => { const d = (g.dai_san || (LOAI_GA[g.kieu] || LOAI_GA.GA_THONG_QUA).sSan) / 2; return [g.s - d, g.s + d]; });
  const groups = {};
  const mk = (key, fn) => { const M = new Mesher(V, ctx.concreteTex || null); fn(M); const g = new THREE.Group(); g.userData.hsrLayer = key; M.flush(g); groups[key] = g; };

  if (isHSR) {
    const main = ctx.layers.stn ? subtract(all, gaZones.map(([a, b]) => [a + 20, b - 20])) : all;  // trong ga đã có ray riêng
    mk('slab', M => slab(M, tim, all, zFn));
    mk('ocs', M => ocs(M, tim, main, zFn));
    mk('noise', M => noise(M, tim, seg(['br']), zFn, hw));
    const camRao = runs.filter(r => r.t === 'br' || r.t === 'tn').map(r => [S(r.i0) - 5, S(r.i1) + 5]).concat(gaZones);
    mk('fence', M => fence(M, tim, subtract(seg(['ew']), camRao), zFn, hw));
  }
  const nhan = [];
  mk('subst', M => tramList.forEach(t => tramDien(M, tim, zFn, t, nhan)));
  const nhanSubst = nhan.splice(0);
  mk('stn', M => gaList.forEach(g => dungMotGa(M, g, tim, zFn, nhan)));
  const place = (q, key) => { const p = at(Math.max(tu, Math.min(den, q.lt))); ctx.addLabel(q.ten, V(p.x - p.nx * q.off, p.y - p.ny * q.off, q.z), groups[key]); };
  nhanSubst.forEach(q => place(q, 'subst'));
  nhan.forEach(q => place(q, 'stn'));
  return groups;
}
