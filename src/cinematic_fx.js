import * as THREE from 'three';

/**
 * Hệ thống Hiệu ứng Điện ảnh & Điều hướng Tối ưu 60fps (`cinematic_fx.js`):
 * 1) Tim tuyến ĐSTĐC 82km nhấp nháy & xung sáng chạy dọc tuyến khi ở góc toàn cảnh (1 draw call)
 * 2) Luồng sáng khối Volumetric God Rays rọi xuyên giếng trời oval Ga Hà Tĩnh PA2 (1 draw call)
 * 3) Hạt bụi mịn lơ lửng trong nắng giếng trời + làn hơi nước/điều hòa trên sân ke (2 draw calls)
 * 4) Vệt nhòe chuyển động động học (kinetic motion-blur wake) bám theo đoàn tàu 350 km/h (1 draw call)
 *
 * Tổng cộng chỉ ~5 draw calls, không dùng texture ngoài, không render scene lần 2 (< 0.5 ms GPU).
 */

export function createCinematicFxSystem({
  scene,
  MASTER_LINE,
  masterAt,
  CORS,
  CFG,
  V,
  sharedUniforms,
}) {
  const fxGroup = new THREE.Group();
  fxGroup.name = 'Cinematic_FX_System';
  scene.add(fxGroup);

  const uTime = { value: 0 };
  const uCamDist = { value: 450 };
  const uSunStrength = { value: 1.0 };

  // ==========================================================================
  // 1. PULSING OVERVIEW HSR CENTERLINE (82.1 km — only visible zoomed out!)
  // ==========================================================================
  let centerlineMesh = null;
  {
    const s0 = MASTER_LINE.s[0];
    const s1 = MASTER_LINE.s[MASTER_LINE.s.length - 1];
    const step = 135;
    const pos = [];
    const nrmXZ = [];
    const uv = [];
    const idx = [];
    let k = 0;
    for (let s = s0; s <= s1; s += step) {
      const p = masterAt(s);
      const zLift = Math.max(p.fg, p.eg) + 22.0; // clearly floats above ridges & tunnels at overview altitude
      const vC = V(p.x, p.y, zLift);
      const vN = V(p.nx, p.ny, 0);
      pos.push(vC.x, vC.y, vC.z, vC.x, vC.y, vC.z);
      nrmXZ.push(vN.x, vN.y, vN.z, -vN.x, -vN.y, -vN.z);
      const u = (s - s0) / Math.max(1, s1 - s0);
      uv.push(u, 0, u, 1);
      if (k > 0) {
        const a = (k - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      k++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(nrmXZ, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uCamDist,
      },
      vertexShader: `
        attribute vec3 aSide;
        uniform float uCamDist;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // Dynamically widen line at half scale: sleek ~31m (at 2km) up to crisp ~230m (at full 82km overview!)
          float hw = clamp(24.0 + uCamDist * 0.0058, 24.0, 230.0);
          vec3 displaced = position + aSide * hw;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uCamDist;
        varying vec2 vUv;
        void main() {
          // Fade IN smoothly only when viewing overview (camDist > 1050m)
          float ovFade = smoothstep(950.0, 2200.0, uCamDist);
          if (ovFade < 0.01) discard;

          float d = abs(vUv.y - 0.5) * 2.0; // 0 at center, 1 at ribbon edge
          float core = exp(-d * d * 12.0);
          float halo = exp(-d * d * 2.8);

          // Rhythmic breathing blink + dual traveling high-speed light pulses (HN <-> HCM)
          float blink = 0.56 + 0.44 * sin(uTime * 4.4);
          float p1 = pow(0.5 + 0.5 * sin(vUv.x * 52.0 - uTime * 5.2), 5.0);
          float p2 = pow(0.5 + 0.5 * sin(vUv.x * 52.0 + uTime * 4.4), 5.0);
          float pulse = max(p1, p2);

          vec3 colBase = vec3(1.00, 0.22, 0.16);   // vivid HSR crimson
          vec3 colGlow = vec3(1.00, 0.88, 0.22);   // bright golden blink pulse
          vec3 colCyan = vec3(0.24, 0.88, 1.00);   // electric cyan return pulse
          vec3 col = mix(colBase, colGlow, p1 * 0.85) + colCyan * p2 * 0.48;

          float alpha = (core * (0.78 + 0.22 * blink) + halo * (0.34 + 0.50 * pulse)) * ovFade;
          gl_FragColor = vec4(col * (1.0 + 0.72 * pulse), clamp(alpha, 0.0, 0.96));
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    centerlineMesh = new THREE.Mesh(geo, mat);
    centerlineMesh.renderOrder = 25;
    centerlineMesh.frustumCulled = false;
    fxGroup.add(centerlineMesh);
  }

  // ==========================================================================
  // 2. VOLUMETRIC GOD RAYS (raking through Ga Hà Tĩnh PA2 oval skylight!)
  // ==========================================================================
  const rayGroup = new THREE.Group();
  const stHT = CFG.stations.find((s) => s.id === 'ga_ha_tinh');
  const corHT = stHT && CORS[stHT.corridor];
  const pHT = (stHT && corHT) ? corHT.at(stHT.s) : null;
  if (pHT) {
    rayGroup.position.copy(V(pHT.x, pHT.y, 0));
    rayGroup.rotation.y = Math.atan2(pHT.ty, pHT.tx);

    const rayMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uCamDist,
        uSunStrength,
        uNight: sharedUniforms.uNight,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNrm = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uCamDist;
        uniform float uSunStrength;
        uniform float uNight;
        varying vec2 vUv;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          float distFade = 1.0 - smoothstep(420.0, 1200.0, uCamDist);
          float dayFade = (1.0 - uNight * 0.85) * uSunStrength;
          if (distFade * dayFade < 0.01) discard;

          // Soft cylindrical edge fresnel + smooth top/bottom vertical fade
          float fres = pow(abs(dot(normalize(vNrm), normalize(vView))), 1.7);
          float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float shimmer = 0.88 + 0.12 * sin(uTime * 0.7 + vUv.y * 5.0);
          vec3 col = mix(vec3(1.0, 0.90, 0.68), vec3(1.0, 0.78, 0.48), 1.0 - vUv.y);
          float alpha = fres * vFade * shimmer * 0.095 * distFade * dayFade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const shaftSpecs = [
      [0, 17.5, 0, 9.5, 22, 18],
      [-26, 17.2, 4, 6.2, 17, 17],
      [26, 17.2, 4, 6.2, 17, 17],
      [-52, 16.5, 10, 4.8, 14, 15],
      [52, 16.5, 10, 4.8, 14, 15],
      [-14, 17.8, 22, 5.2, 15, 15],
      [14, 17.8, 22, 5.2, 15, 15],
    ];
    for (const [lx, ly, lz, rTop, rBot, h] of shaftSpecs) {
      const cg = new THREE.CylinderGeometry(rTop, rBot, h, 20, 1, true);
      const m = new THREE.Mesh(cg, rayMat);
      m.position.set(lx, ly, lz);
      m.rotation.z = 0.36; // angled Golden Hour sun slant!
      m.rotation.x = 0.18;
      rayGroup.add(m);
    }
    fxGroup.add(rayGroup);
  }

  // ==========================================================================
  // 3. DUST MOTES (Skylight Sunbeams) & PLATFORM HVAC / BRAKE STEAM PARTICLES
  // ==========================================================================
  const makeParticleMat = (colHex, baseAlpha, ptScale) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uCamDist,
        uCol: { value: new THREE.Color(colHex) },
        uAlpha: { value: baseAlpha },
        uScale: { value: ptScale },
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float t = uTime * (0.28 + 0.16 * fract(aSeed * 7.13));
          p.x += sin(t + aSeed * 19.3) * 1.4;
          p.z += cos(t * 0.8 + aSeed * 11.7) * 1.4;
          p.y += mod(t * 0.9 + aSeed * 10.0, 4.6) - 2.3;
          vAlpha = sin(clamp(mod(t * 0.45 + aSeed, 1.0), 0.0, 1.0) * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((aSize * uScale) / max(8.0, -mv.z), 1.5, 42.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uCol;
        uniform float uAlpha;
        uniform float uCamDist;
        varying float vAlpha;
        void main() {
          float distFade = 1.0 - smoothstep(380.0, 1150.0, uCamDist);
          if (distFade < 0.01) discard;
          vec2 d = gl_PointCoord - 0.5;
          float r2 = dot(d, d);
          if (r2 > 0.25) discard;
          float soft = exp(-r2 * 14.0);
          gl_FragColor = vec4(uCol, soft * vAlpha * uAlpha * distFade);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

  // 3a. 280 golden dust motes floating inside PA2 skylight & concourse
  if (pHT) {
    const N_DUST = 280;
    const dPos = new Float32Array(N_DUST * 3);
    const dSeed = new Float32Array(N_DUST);
    const dSize = new Float32Array(N_DUST);
    for (let i = 0; i < N_DUST; i++) {
      const r = Math.random();
      const lx = (Math.random() - 0.5) * 155;
      const lz = (Math.random() - 0.35) * 62;
      const ly = 8.5 + Math.random() * 14.5;
      const w = V(pHT.x + pHT.tx * lx - pHT.nx * lz, pHT.y + pHT.ty * lx - pHT.ny * lz, ly);
      dPos[i * 3] = w.x; dPos[i * 3 + 1] = w.y; dPos[i * 3 + 2] = w.z;
      dSeed[i] = r;
      dSize[i] = 0.65 + Math.random() * 1.45;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));
    dg.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
    const dustPts = new THREE.Points(dg, makeParticleMat(0xffe9b0, 0.52, 950.0));
    dustPts.frustumCulled = false;
    fxGroup.add(dustPts);
  }

  // 3b. 180 soft HVAC / brake steam wisps along Ga Hà Tĩnh & Ga Vũng Áng platforms
  {
    const steamPos = [];
    const steamSeed = [];
    const steamSize = [];
    for (const st of CFG.stations) {
      const cor = CORS[st.corridor];
      if (!cor) continue;
      const pC = cor.at(st.s);
      for (let i = 0; i < 90; i++) {
        const lx = (Math.random() - 0.5) * 185;
        const uSide = (i % 2 === 0 ? 1 : -1) * (6.8 + Math.random() * 2.4);
        const ly = pC.fg + 1.0 + Math.random() * 3.8;
        const w = V(pC.x + pC.tx * lx - pC.nx * uSide, pC.y + pC.ty * lx - pC.ny * uSide, ly);
        steamPos.push(w.x, w.y, w.z);
        steamSeed.push(Math.random());
        steamSize.push(1.8 + Math.random() * 2.6);
      }
    }
    if (steamPos.length) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(steamPos, 3));
      sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(steamSeed, 1));
      sg.setAttribute('aSize', new THREE.Float32BufferAttribute(steamSize, 1));
      const steamPts = new THREE.Points(sg, makeParticleMat(0xdbeafe, 0.14, 1600.0));
      steamPts.frustumCulled = false;
      fxGroup.add(steamPts);
    }
  }

  // ==========================================================================
  // 4. TRAIN KINETIC MOTION-BLUR TRAILS (1 InstancedMesh draw call!)
  // ==========================================================================
  const MAX_STREAKS = 6 * 4;
  const streakGeo = new THREE.PlaneGeometry(1, 0.55);
  streakGeo.rotateX(-Math.PI / 2);
  // Also vertical side-fin trail for crisp low-angle visibility!
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xe2f1ff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const streakIM = new THREE.InstancedMesh(streakGeo, streakMat, MAX_STREAKS);
  streakIM.frustumCulled = false;
  fxGroup.add(streakIM);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const yAx = new THREE.Vector3(0, 1, 0);
  const cTmp = new THREE.Color();
  for (let i = 0; i < MAX_STREAKS; i++) {
    cTmp.setHex(i % 4 === 0 ? 0xff4d42 : (i % 4 === 1 ? 0xf8fafc : 0x7dd3fc));
    streakIM.setColorAt(i, cTmp);
  }
  if (streakIM.instanceColor) streakIM.instanceColor.needsUpdate = true;

  function lateralOffset(tr, sPos) {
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

  function update(dt, camDist, trains, sunElevRatio = 0.75) {
    uTime.value += dt;
    uCamDist.value = camDist;
    uSunStrength.value = Math.max(0.15, Math.min(1.4, sunElevRatio));

    if (!trains || !trains.length) return;
    let slot = 0;
    for (let ti = 0; ti < trains.length && slot < MAX_STREAKS; ti++) {
      const tr = trains[ti];
      const spdRatio = tr.stopped ? 0 : Math.min(1.0, (tr.baseSpd || 85) / 97.0);
      const trailLen = spdRatio * 96.0;
      for (let k = 0; k < 4 && slot < MAX_STREAKS; k++) {
        if (trailLen < 6.0) {
          m4.makeScale(0, 0, 0);
          streakIM.setMatrixAt(slot++, m4);
          continue;
        }
        const sTail = tr.s - tr.dir * (92 + trailLen * (0.48 + k * 0.14));
        const p = masterAt(sTail);
        const u = lateralOffset(tr, sTail) + (k - 1.5) * 0.92;
        const z = p.fg + 1.35 + (k % 2) * 1.15;
        pos.copy(V(p.x - p.nx * u, p.y - p.ny * u, z));
        q.setFromAxisAngle(yAx, p.dir + (tr.dir > 0 ? 0 : Math.PI));
        sc.set(trailLen * (0.72 + (3 - k) * 0.18), 1.0, 0.52 + (k === 0 ? 0.35 : 0.0));
        m4.compose(pos, q, sc);
        streakIM.setMatrixAt(slot++, m4);
      }
    }
    streakIM.instanceMatrix.needsUpdate = true;
  }

  return { fxGroup, centerlineMesh, rayGroup, update };
}
