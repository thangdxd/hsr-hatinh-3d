// VN-2000 (UTM/TM) -> WGS84 kinh/vĩ độ
// VN-2000 dùng ellipsoid WGS84; tham số 7 bước chuyển VN-2000 -> WGS84 (Position Vector, theo EPSG/TT 973/2001)
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2);
const D2R = Math.PI / 180, AS2R = Math.PI / (180 * 3600);
const H7 = { dx: -191.90441429, dy: -39.30318279, dz: -111.45032835, rx: -0.00928836, ry: 0.01975479, rz: -0.00427372, s: 0.252906278 };

export function tmInverse(E, N, cmDeg, k0, FE = 500000, FN = 0) {
  const M = (N - FN) / k0;
  const mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 * E2 * E2 / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const sp = Math.sin(p1), cp = Math.cos(p1), tp = Math.tan(p1);
  const C1 = EP2 * cp * cp, T1 = tp * tp, N1 = A / Math.sqrt(1 - E2 * sp * sp), R1 = A * (1 - E2) / Math.pow(1 - E2 * sp * sp, 1.5);
  const D = (E - FE) / (N1 * k0);
  const lat = p1 - (N1 * tp / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = cmDeg * D2R + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D ** 5 / 120) / cp;
  return [lon / D2R, lat / D2R];
}

function geo2ecef(lon, lat, h) {
  const l = lon * D2R, p = lat * D2R, sp = Math.sin(p), N = A / Math.sqrt(1 - E2 * sp * sp);
  return [(N + h) * Math.cos(p) * Math.cos(l), (N + h) * Math.cos(p) * Math.sin(l), (N * (1 - E2) + h) * sp];
}
function ecef2geo(x, y, z) {
  const lon = Math.atan2(y, x), p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - E2));
  for (let i = 0; i < 6; i++) {
    const sp = Math.sin(lat), N = A / Math.sqrt(1 - E2 * sp * sp);
    lat = Math.atan2(z + E2 * N * sp, p);
  }
  return [lon / D2R, lat / D2R];
}
export function vn2000ToWgs84(lon, lat) {
  const [x, y, z] = geo2ecef(lon, lat, 0);
  const rx = H7.rx * AS2R, ry = H7.ry * AS2R, rz = H7.rz * AS2R, m = 1 + H7.s * 1e-6;
  const X = H7.dx + m * (x - rz * y + ry * z);
  const Y = H7.dy + m * (rz * x + y - rx * z);
  const Z = H7.dz + m * (-ry * x + rx * y + z);
  return ecef2geo(X, Y, Z);
}

/** Tạo hàm (E,N) bản vẽ -> [lon,lat] WGS84 theo cấu hình */
export function makeProjector(cfg) {
  return (E, N) => {
    let ll = tmInverse(E + (cfg.dE || 0), N + (cfg.dN || 0), cfg.cm, cfg.k0, cfg.fe, 0);
    if (cfg.helmert) ll = vn2000ToWgs84(ll[0], ll[1]);
    return ll;
  };
}

// ---- Chiều ngược: WGS84 -> VN-2000 -> (E,N) bản vẽ ----
export function wgs84ToVn2000(lon, lat) {
  const [x, y, z] = geo2ecef(lon, lat, 0);
  const rx = -H7.rx * AS2R, ry = -H7.ry * AS2R, rz = -H7.rz * AS2R, m = 1 - H7.s * 1e-6;
  const X0 = x - H7.dx, Y0 = y - H7.dy, Z0 = z - H7.dz;
  return ecef2geo(m * (X0 - rz * Y0 + ry * Z0), m * (rz * X0 + Y0 - rx * Z0), m * (-ry * X0 + rx * Y0 + Z0));
}
export function tmForward(lonDeg, latDeg, cmDeg, k0, FE = 500000, FN = 0) {
  const p = latDeg * D2R, l = (lonDeg - cmDeg) * D2R, sp = Math.sin(p), cp = Math.cos(p), tp = Math.tan(p);
  const N = A / Math.sqrt(1 - E2 * sp * sp), T = tp * tp, C = EP2 * cp * cp, Aa = l * cp;
  const M = A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * E2 * E2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - (35 * E2 ** 3 / 3072) * Math.sin(6 * p));
  const E = FE + k0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5 / 120);
  const Nn = FN + k0 * (M + N * tp * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6 / 720));
  return [E, Nn];
}
export function makeInverseProjector(cfg) {
  return (lon, lat) => {
    let ll = cfg.helmert ? wgs84ToVn2000(lon, lat) : [lon, lat];
    const [E, N] = tmForward(ll[0], ll[1], cfg.cm, cfg.k0, cfg.fe, 0);
    return [E - (cfg.dE || 0), N - (cfg.dN || 0)];
  };
}
