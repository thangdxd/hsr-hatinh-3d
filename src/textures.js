import * as THREE from 'three';

function mkTex(sizeW, sizeH, drawFn, repeatX = 1, repeatY = 1, isColor = true) {
  const c = document.createElement('canvas');
  c.width = sizeW;
  c.height = sizeH;
  const g = c.getContext('2d');
  drawFn(g, sizeW, sizeH);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeRng(seed) {
  let sd = seed;
  return () => {
    sd = (sd * 16807) % 2147483647;
    return (sd - 1) / 2147483646;
  };
}

// Color bleed into transparent edge pixels so alphaTest never creates dark fringes
function bleedAlphaEdges(g, size, fillR, fillG, fillB) {
  const im = g.getImageData(0, 0, size, size);
  const D = im.data;
  for (let q = 0; q < D.length; q += 4) {
    if (D[q + 3] < 10) {
      D[q] = fillR;
      D[q + 1] = fillG;
      D[q + 2] = fillB;
    }
  }
  g.putImageData(im, 0, 0);
}

export function createPBRTextureLibrary() {
  // 1. Sleek Architectural Glass Curtain-Wall (Skyscrapers & Terminal Atrium)
  const glassAlbedo = mkTex(512, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1c4f78');
    grad.addColorStop(0.5, '#256799');
    grad.addColorStop(1, '#143b5c');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    const cols = 8, rows = 8;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = Math.sin(r * 19.3 + c * 47.1) * 43758.54;
        const f = seed - Math.floor(seed);
        g.fillStyle = f > 0.72 ? 'rgba(255, 224, 155, 0.24)' : (f < 0.28 ? 'rgba(10, 25, 42, 0.36)' : 'rgba(145, 210, 255, 0.16)');
        g.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch * 0.74);
        g.fillStyle = 'rgba(18, 32, 48, 0.68)';
        g.fillRect(c * cw, r * ch + ch * 0.78, cw, ch * 0.22);
      }
    }
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 3;
    for (let c = 0; c <= cols; c++) {
      g.beginPath(); g.moveTo(c * cw, 0); g.lineTo(c * cw, h); g.stroke();
    }
    g.lineWidth = 4;
    for (let r = 0; r <= rows; r++) {
      g.beginPath(); g.moveTo(0, r * ch); g.lineTo(w, r * ch); g.stroke();
    }
  }, 1, 1, true);

  const glassEmissive = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    const cols = 8, rows = 8;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = Math.sin(r * 19.3 + c * 47.1) * 43758.54;
        const f = seed - Math.floor(seed);
        if (f > 0.42) {
          g.fillStyle = f > 0.78 ? '#ffd88a' : (f > 0.60 ? '#bae6fd' : '#805e32');
          g.fillRect(c * cw + 4, r * ch + 4, cw - 8, ch * 0.70);
        }
      }
    }
  }, 1, 1, true);

  // 2. Standing-Seam Titanium Aluminum Roof Panels (Station Wing Shell)
  const titaniumRoof = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#eef2f6';
    g.fillRect(0, 0, w, h);
    const nSeams = 16;
    const step = w / nSeams;
    for (let i = 0; i < nSeams; i++) {
      const x = i * step;
      const shade = 232 + Math.round(Math.sin(i * 2.7) * 10);
      g.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`;
      g.fillRect(x, 0, step, h);
      g.fillStyle = 'rgba(100,116,139,0.45)';
      g.fillRect(x, 0, 2.5, h);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(x + 2.5, 0, 2, h);
    }
    g.strokeStyle = 'rgba(100,116,139,0.22)';
    g.lineWidth = 2;
    for (let y = 0; y < h; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
  }, 14, 4, true);

  // 3. Warm Acoustic Timber Louver Slats (Under-Canopy Soffit)
  const woodSoffit = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#472a14';
    g.fillRect(0, 0, w, h);
    const slats = 24;
    const sw = w / slats;
    for (let i = 0; i < slats; i++) {
      const tone = Math.sin(i * 3.1) * 14;
      g.fillStyle = `rgb(${Math.round(196 + tone)}, ${Math.round(132 + tone * 0.7)}, ${Math.round(72 + tone * 0.4)})`;
      g.fillRect(i * sw + 2, 0, sw - 4, h);
    }
  }, 16, 4, true);

  // 4. Architectural Travertine & Granite Ashlar Plaza Paving
  const plazaStone = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#e6dfd2';
    g.fillRect(0, 0, w, h);
    const rows = 8, cols = 4;
    const rw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (rw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const s = Math.sin(r * 13.7 + c * 31.3) * 43758.5;
        const f = s - Math.floor(s);
        const v = Math.round(220 + f * 22);
        g.fillStyle = `rgb(${v + 4}, ${v - 2}, ${v - 12})`;
        g.fillRect(c * rw + offset + 1.5, r * rh + 1.5, rw - 3, rh - 3);
      }
    }
    for (let i = 0; i < 2400; i++) {
      const sx = ((Math.sin(i * 12.9) * 43758.5) % 1 + 1) % 1 * w;
      const sy = ((Math.sin(i * 78.2) * 43758.5) % 1 + 1) % 1 * h;
      g.fillStyle = i % 2 === 0 ? 'rgba(90,82,72,0.12)' : 'rgba(255,255,255,0.18)';
      g.fillRect(sx, sy, 2, 2);
    }
  }, 12, 8, true);

  // 5. Architectural Concrete Formwork (Viaduct Box Girders, Piers & Tunnel Portals)
  const concreteTex = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#d8d2c6';
    g.fillRect(0, 0, w, h);
    const panels = 4;
    const pw = w / panels, ph = h / panels;
    for (let r = 0; r < panels; r++) {
      for (let c = 0; c < panels; c++) {
        const s = Math.sin(r * 7.1 + c * 23.4) * 43758.5;
        const f = s - Math.floor(s);
        const v = Math.round(206 + f * 18);
        g.fillStyle = `rgb(${v + 3}, ${v}, ${v - 8})`;
        g.fillRect(c * pw + 1, r * ph + 1, pw - 2, ph - 2);
        g.fillStyle = 'rgba(90,85,78,0.35)';
        for (const [tx, ty] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
          g.beginPath(); g.arc(c * pw + pw * tx, r * ph + ph * ty, 3, 0, Math.PI * 2); g.fill();
        }
      }
    }
    for (let i = 0; i < 3000; i++) {
      const sx = ((Math.sin(i * 17.3) * 43758.5) % 1 + 1) % 1 * w;
      const sy = ((Math.sin(i * 53.7) * 43758.5) % 1 + 1) % 1 * h;
      g.fillStyle = 'rgba(70,65,58,0.08)';
      g.fillRect(sx, sy, 2, 2);
    }
  }, 4, 2, true);

  // 6. High-Detail Asphalt Road Texture (URD.Map grain + wheel-track wear)
  const asphaltTex = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2d333b';
    g.fillRect(0, 0, w, h);
    // Subtle dark wheel paths along lanes (v = 0.25 and v = 0.75)
    for (const cy of [h * 0.28, h * 0.72]) {
      const grd = g.createLinearGradient(0, cy - 42, 0, cy + 42);
      grd.addColorStop(0, 'rgba(18,22,28,0)');
      grd.addColorStop(0.5, 'rgba(18,22,28,0.28)');
      grd.addColorStop(1, 'rgba(18,22,28,0)');
      g.fillStyle = grd;
      g.fillRect(0, cy - 42, w, 84);
    }
    const R = makeRng(9182);
    for (let i = 0; i < 24000; i++) {
      const sx = R() * w, sy = R() * h;
      const v = 32 + Math.floor(R() * 44);
      g.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
      g.fillRect(sx, sy, R() < 0.75 ? 1.5 : 2.5, R() < 0.75 ? 1.5 : 2.5);
    }
  }, 16, 1, true);

  // 7. Interlocking Brick Sidewalk Texture (vỉa hè lát gạch lục giác / chữ nhật chuẩn URD.Map)
  const curbBrickTex = mkTex(512, 512, (g, w, h) => {
    g.fillStyle = '#c8bfb0';
    g.fillRect(0, 0, w, h);
    const R = makeRng(4411);
    const cols = 10, rows = 20;
    const bw = w / cols, bh = h / rows;
    for (let r = 0; r < rows; r++) {
      const ox = (r % 2) * bw * 0.5;
      for (let c = -1; c <= cols; c++) {
        const tone = Math.floor(176 + R() * 34);
        const warm = r % 5 === 0 ? 14 : 0;
        g.fillStyle = `rgb(${tone + warm},${tone - 4},${tone - 14})`;
        g.fillRect(c * bw + ox + 1.5, r * bh + 1.5, bw - 3, bh - 3);
      }
    }
  }, 4, 1, true);

  // 8. Botanical Leaf-Branch Texture (Adapted from URD.Map leafAtlas: real twigs, veined blades & blossom clusters!)
  const leafCrownTex = mkTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const R = makeRng(7);
    const cx = w * 0.5, cy = h * 0.5;
    // Wooden twigs radiating from center
    g.strokeStyle = '#4a3a2c';
    g.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI * 0.5 + (R() - 0.5) * 2.8;
      const x0 = cx + (R() - 0.5) * 44, y0 = cy + 170;
      const x1 = cx + Math.cos(a) * 205, y1 = cy + Math.sin(a) * 185;
      g.lineWidth = 4.5 + R() * 3.5;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) * 0.5 + (R() - 0.5) * 58, (y0 + y1) * 0.5, x1, y1);
      g.stroke();
    }
    const greens = [[46, 92, 38], [62, 114, 46], [84, 142, 54], [108, 162, 62], [38, 78, 32]];
    const drawLeaf = (x, y, L, W, ang, col) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(W, L * 0.35, 0, L);
      g.quadraticCurveTo(-W, L * 0.35, 0, 0);
      g.fill();
      g.strokeStyle = 'rgba(20,40,10,0.34)';
      g.lineWidth = Math.max(0.7, W * 0.12);
      g.beginPath(); g.moveTo(0, L * 0.05); g.lineTo(0, L * 0.92); g.stroke();
      g.restore();
    };
    for (let i = 0; i < 520; i++) {
      const a = R() * Math.PI * 2;
      const rr = Math.sqrt(R()) * 224;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr * 0.92;
      const k = Math.min(1.18, 0.62 + 0.52 * (1 - (y - cy + 224) / 448) + 0.12 * R());
      const base = greens[Math.floor(R() * greens.length)];
      const col = `rgb(${Math.min(255, Math.round(base[0] * k))},${Math.min(255, Math.round(base[1] * k))},${Math.min(255, Math.round(base[2] * k))})`;
      drawLeaf(x, y, 24 + R() * 20, 7.5 + R() * 5.5, a + R() * 1.5, col);
    }
    bleedAlphaEdges(g, w, 68, 108, 42);
  }, 1, 1, true);

  // 9. 4-Quadrant Botanical Leaf Atlas (URD.Map style: 0 Tropical Lush, 1 Warm Sunlit Olive/Amber, 2 Purple Bang Lang Flower Crown, 3 Crisp Bright Canopy)
  const leafAtlasTex = mkTex(1024, 1024, (g, S) => {
    g.clearRect(0, 0, S, S);
    const H2 = 512;
    const R = makeRng(19);
    const leaf = (x, y, L, W, ang, col) => {
      g.save(); g.translate(x, y); g.rotate(ang);
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(W, L * 0.35, 0, L); g.quadraticCurveTo(-W, L * 0.35, 0, 0); g.fill();
      g.strokeStyle = 'rgba(20,40,10,0.34)'; g.lineWidth = Math.max(0.6, W * 0.12);
      g.beginPath(); g.moveTo(0, L * 0.05); g.lineTo(0, L * 0.92); g.stroke();
      g.restore();
    };
    const twigs = (cx, cy, col) => {
      g.strokeStyle = col; g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (R() - 0.5) * 2.6, x0 = cx + (R() - 0.5) * 40, y0 = cy + 190;
        const x1 = cx + Math.cos(a) * 200, y1 = cy + Math.sin(a) * 170;
        g.lineWidth = 5 + R() * 3;
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 60, (y0 + y1) / 2, x1, y1); g.stroke();
      }
    };
    const cell = (ci, fn) => {
      const ox = (ci % 2) * H2, oy = Math.floor(ci / 2) * H2;
      g.save(); g.beginPath(); g.rect(ox, oy, H2, H2); g.clip(); fn(ox + H2 / 2, oy + H2 / 2); g.restore();
    };
    const spread = (cx, cy, n, rad, draw) => {
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * rad;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.92;
        const sh = 0.62 + 0.5 * (1 - (y - cy + rad) / (2 * rad)) + 0.12 * R();
        draw(x, y, Math.min(1.16, sh), a);
      }
    };
    const rgb = (c, k) => `rgb(${Math.min(255, Math.round(c[0] * k))},${Math.min(255, Math.round(c[1] * k))},${Math.min(255, Math.round(c[2] * k))})`;
    const G0 = [[46, 92, 38], [58, 108, 44], [38, 80, 34], [70, 118, 52]];
    const G3 = [[86, 142, 52], [104, 158, 60], [72, 128, 46], [120, 170, 70]];
    const G1 = [[124, 146, 48], [156, 152, 52], [86, 128, 46], [178, 140, 54]];
    cell(0, (cx, cy) => { twigs(cx, cy, '#4a3a2c'); spread(cx, cy, 430, 228, (x, y, k, a) => leaf(x, y, 30 + R() * 20, 9 + R() * 6, a + R() * 1.4, rgb(G0[Math.floor(R() * 4)], k))); });
    cell(1, (cx, cy) => { twigs(cx, cy, '#4a3a2c'); spread(cx, cy, 460, 228, (x, y, k, a) => leaf(x, y, 26 + R() * 16, 8 + R() * 5, a + R() * 1.6, rgb(G1[Math.floor(R() * 4)], k))); });
    cell(2, (cx, cy) => {
      twigs(cx, cy, '#4a3a2c');
      spread(cx, cy, 310, 228, (x, y, k, a) => leaf(x, y, 28 + R() * 18, 9 + R() * 5, a + R(), rgb(G0[Math.floor(R() * 4)], k * 1.05)));
      for (let i = 0; i < 24; i++) {
        const a = R() * 6.283, rr = Math.sqrt(R()) * 200, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.9;
        for (let j = 0; j < 20; j++) {
          const px = x + (R() - 0.5) * 34, py = y - R() * 58, k = 0.8 + 0.4 * R();
          g.fillStyle = rgb([176, 112, 214], k); g.beginPath(); g.arc(px, py, 5 + R() * 4, 0, 6.283); g.fill();
          g.fillStyle = 'rgba(250,230,120,0.9)'; g.beginPath(); g.arc(px, py, 1.4, 0, 6.283); g.fill();
        }
      }
    });
    cell(3, (cx, cy) => { twigs(cx, cy, '#5a4632'); spread(cx, cy, 650, 228, (x, y, k, a) => leaf(x, y, 16 + R() * 12, 6 + R() * 4, a + R() * 2, rgb(G3[Math.floor(R() * 4)], k))); });
    bleedAlphaEdges(g, S, 68, 108, 42);
  }, 1, 1, true);
  leafAtlasTex.wrapS = leafAtlasTex.wrapT = THREE.ClampToEdgeWrapping;

  // 10. 4-Quadrant Wild Grass, Reed Plumes & Wildflowers Atlas (Direct port of URD.Map grassAtlas!)
  const grassAtlasTex = mkTex(1024, 1024, (g, S) => {
    g.clearRect(0, 0, S, S);
    const H2 = 512;
    const R = makeRng(11);
    const blade = (x, y, L, lean, w, col) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(x - w, y);
      g.quadraticCurveTo(x - w * 0.6 + lean * 0.35, y - L * 0.6, x + lean, y - L);
      g.quadraticCurveTo(x + w * 0.9 + lean * 0.35, y - L * 0.55, x + w, y); g.closePath(); g.fill();
    };
    const gr = (k) => {
      const a = [[62, 104, 34], [84, 132, 44], [48, 86, 30], [112, 150, 58], [140, 158, 74]][Math.floor(R() * 5)];
      return `rgb(${Math.round(a[0] * k)},${Math.round(a[1] * k)},${Math.round(a[2] * k)})`;
    };
    const tuft = (ox, oy, n, L, sp, w) => {
      for (let i = 0; i < n; i++) {
        const x = ox + H2 / 2 + (R() - 0.5) * sp;
        blade(x, oy + H2 - 2, L * (0.45 + 0.55 * R()), (x - ox - H2 / 2) * 0.55 + (R() - 0.5) * 130, w * (0.7 + 0.6 * R()), gr(0.8 + 0.4 * R()));
      }
    };
    const clip = (ox, oy, fn) => { g.save(); g.beginPath(); g.rect(ox + 3, oy + 3, H2 - 6, H2 - 4); g.clip(); fn(); g.restore(); };
    // Top-left (canvas y=0..512 -> UV v=0.5..1.0): dense meadow grass blades
    clip(0, 0, () => tuft(0, 0, 95, 470, 330, 8));
    // Top-right: tall reed & golden plumes
    clip(H2, 0, () => {
      tuft(H2, 0, 46, 330, 210, 7);
      for (let i = 0; i < 13; i++) {
        const x = H2 * 1.5 + (R() - 0.5) * 150, top = 40 + R() * 150, lean = (x - H2 * 1.5) * 0.8 + 30 * (R() - 0.3);
        g.strokeStyle = 'rgb(140,132,72)'; g.lineWidth = 4.5;
        g.beginPath(); g.moveTo(x, H2); g.quadraticCurveTo(x + lean * 0.3, H2 * 0.55, x + lean, top + 60); g.stroke();
        for (let j = 0; j < 85; j++) {
          const t = R(), px = x + lean + (t - 0.4) * 16, py = top + t * 125, l = 10 + 22 * Math.sin(Math.PI * Math.min(1, t + 0.12));
          g.strokeStyle = `rgba(${150 + (R() * 44 | 0)},${130 + (R() * 38 | 0)},${92 + (R() * 34 | 0)},0.95)`;
          g.lineWidth = 3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (R() < 0.5 ? -1 : 1) * l * 0.6, py - l * 0.7); g.stroke();
        }
      }
    });
    // Bottom-left: small white/pastel wildflowers
    clip(0, H2, () => {
      tuft(0, H2, 50, 300, 300, 7);
      for (let i = 0; i < 24; i++) {
        const x = H2 / 2 + (R() - 0.5) * 330, y = H2 + 40 + R() * 210;
        g.strokeStyle = gr(0.85); g.lineWidth = 4;
        g.beginPath(); g.moveTo(H2 / 2 + (x - H2 / 2) * 0.6, S); g.quadraticCurveTo((x + H2 / 2) / 2, y + 160, x, y); g.stroke();
        for (let j = 0; j < 7; j++) {
          const a = j * 0.9, rr = j ? 13 : 0, k = 205 + (R() * 50 | 0);
          g.fillStyle = j === 0 ? 'rgb(245,195,45)' : `rgb(${k},${k},${k})`;
          g.beginPath(); g.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 12, 0, 6.3); g.fill();
        }
      }
    });
    // Bottom-right: golden daisies
    clip(H2, H2, () => {
      tuft(H2, H2, 44, 270, 280, 7);
      for (let i = 0; i < 12; i++) {
        const x = H2 * 1.5 + (R() - 0.5) * 300, y = H2 + 50 + R() * 190;
        g.strokeStyle = gr(0.85); g.lineWidth = 5;
        g.beginPath(); g.moveTo(H2 * 1.5 + (x - H2 * 1.5) * 0.6, S); g.quadraticCurveTo((x + H2 * 1.5) / 2, y + 170, x, y); g.stroke();
        for (let j = 0; j < 11; j++) {
          const a = j * 0.5712, k = 210 + (R() * 45 | 0);
          g.save(); g.translate(x, y); g.rotate(a);
          g.fillStyle = `rgb(${k},${k},${k})`;
          g.beginPath(); g.ellipse(23, 0, 18, 8, 0, 0, 6.3); g.fill(); g.restore();
        }
        g.fillStyle = 'rgb(214,150,20)'; g.beginPath(); g.arc(x, y, 10, 0, 6.3); g.fill();
      }
    });
    bleedAlphaEdges(g, S, 88, 118, 48);
  }, 1, 1, true);
  grassAtlasTex.wrapS = grassAtlasTex.wrapT = THREE.ClampToEdgeWrapping;

  return {
    glassAlbedo,
    glassEmissive,
    titaniumRoof,
    woodSoffit,
    plazaStone,
    concreteTex,
    asphaltTex,
    curbBrickTex,
    leafCrownTex,
    leafAtlasTex,
    grassAtlasTex,
  };
}
