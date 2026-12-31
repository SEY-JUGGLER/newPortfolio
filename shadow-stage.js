/* ==========================================================================
   SHADOW STAGE — fond « vidéo 3D » Shikamaru Nara (Kage Jutsu)
   Scène 3D temps réel : échiquier en perspective, ton profil face à
   Shikamaru Nara, pièces déplacées par les ombres, rubans, shurikens,
   anneaux de chakra et particules d'encre. Sans dépendance externe.
   ========================================================================== */
(function () {
  'use strict';

  const canvas = document.getElementById('shadowStage');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const profileImg = new Image();
  profileImg.src = 'img/pp (2).jpg';

  let w = 0;
  let h = 0;
  let dpr = 1;
  let t = 1.2;
  let camX = 0;
  let camY = 0;
  let targetX = 0;
  let targetY = 0;
  let rafId = null;
  let lastTime = 0;
  let running = false;
  let light = document.body.classList.contains('light-mode');

  const palette = () =>
    light
      ? {
          ink: '20, 24, 34',
          shadow: '109, 92, 168',
          gold: '175, 132, 42',
          seal: '182, 68, 68',
          skin: '#e3c29f',
          hair: '#181a24',
          cloth: '#252836'
        }
      : {
          ink: '5, 6, 10',
          shadow: '109, 92, 168',
          gold: '212, 168, 75',
          seal: '182, 68, 68',
          skin: '#e3c29f',
          hair: '#10121b',
          cloth: '#1b1d2b'
        };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion) render();
  }
  window.addEventListener('resize', resize);

  // ─── Projection 3D + caméra cinématique ───
  const FOCAL = 900;
  function project(x, y, z) {
    const yaw = camX * 0.13;
    const pitch = 0.24 + camY * 0.08;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const y1 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const dolly = 1 + Math.sin(t * 0.16) * 0.05;
    const driftX = Math.sin(t * 0.11) * 22;
    const driftY = Math.cos(t * 0.09) * 14;
    const s = (FOCAL * dolly) / (FOCAL + z2);
    return {
      x: w * 0.5 + (x1 + driftX) * s,
      y: h * 0.5 + (y1 + driftY) * s,
      s,
      z: z2
    };
  }

  function rotate3D(x, y, z, rx, ry, rz) {
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    const x1 = x * cz - y * sz;
    const y1 = x * sz + y * cz;
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const y2 = y1 * cx - z * sx;
    const z2 = y1 * sx + z * cx;
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    return { x: x1 * cy + z2 * sy, y: y2, z: -x1 * sy + z2 * cy };
  }

  const fract = n => n - Math.floor(n);
  const lerpPt = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const pathPoly = pts => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  };

  // ─── Entités d'ambiance ───
  const shurikens = [
    { x: -0.38, y: -0.3, z: -120, size: 36, sp: [0.24, 0.36, 0.42], phase: 0.3 },
    { x: 0.36, y: 0.28, z: 90, size: 46, sp: [-0.19, 0.28, -0.31], phase: 1.7 },
    { x: 0.2, y: -0.36, z: 240, size: 24, sp: [0.3, -0.22, 0.26], phase: 2.9 },
    { x: -0.42, y: 0.34, z: 280, size: 22, sp: [-0.26, -0.31, 0.35], phase: 4.1 }
  ];

  const particles = Array.from({ length: 48 }, (_, i) => ({
    x: fract(Math.sin(i * 12.9898) * 43758.5453) * 1.6 - 0.8,
    y: fract(Math.sin(i * 78.233) * 24634.6345) * 1.6 - 0.8,
    z: -160 + ((i * 73) % 540),
    size: 1.3 + (i % 5) * 0.6,
    speed: 0.01 + (i % 7) * 0.0035,
    gold: i % 3 === 0,
    phase: i * 0.7
  }));

  // ─── Fond : rubans d'ombre ───
  function drawShadowRibbons(P) {
    const segments = [];
    const strandCount = 5;
    const steps = 22;
    for (let i = 0; i < strandCount; i++) {
      const baseY = (i - (strandCount - 1) / 2) * h * 0.2;
      const phase = i * 1.25 + t * 0.45;
      const points = [];
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const x = (u - 0.5) * w * 1.9;
        const y =
          baseY +
          Math.sin(u * 5.2 + phase) * (h * 0.09) +
          Math.cos(u * 9.1 - phase * 0.7) * (h * 0.035);
        const z = -140 + Math.sin(u * 4 + phase * 0.8) * 190 + i * 45;
        const width = (14 + 10 * Math.sin(u * 7 + phase)) * (1 + i * 0.1);
        points.push({ p: project(x, y, z), width });
      }
      for (let j = 0; j < steps; j++) {
        segments.push({
          a: points[j],
          b: points[j + 1],
          z: (points[j].p.z + points[j + 1].p.z) * 0.5,
          alpha: 0.09 + (i / strandCount) * 0.07,
          gold: i === 2 && j % 4 === 0
        });
      }
    }
    segments.sort((a, b) => b.z - a.z);
    const c = P();
    segments.forEach(({ a, b, z, alpha, gold }) => {
      const wa = a.width * a.p.s;
      const wb = b.width * b.p.s;
      const da = Math.max(0.03, Math.min(0.22, alpha * (1 - (z + 200) / 900)));
      pathPoly([
        { x: a.p.x, y: a.p.y - wa * 0.5 },
        { x: b.p.x, y: b.p.y - wb * 0.5 },
        { x: b.p.x, y: b.p.y + wb * 0.5 },
        { x: a.p.x, y: a.p.y + wa * 0.5 }
      ]);
      ctx.fillStyle = `rgba(${c.ink}, ${da})`;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y - wa * 0.5);
      ctx.lineTo(b.p.x, b.p.y - wb * 0.5);
      ctx.strokeStyle = `rgba(${gold ? c.gold : c.shadow}, ${da * (gold ? 1.5 : 1.1)})`;
      ctx.lineWidth = gold ? 1.2 : 0.8;
      ctx.stroke();
    });
  }

  function drawChakraRings(P) {
    const c = P();
    for (let k = 0; k < 3; k++) {
      const rx = 0.62 + k * 0.28 + t * 0.12;
      const ry = 0.42 + t * (0.1 + k * 0.04);
      const rz = t * (0.06 + k * 0.03) + k;
      const radius = Math.max(w, h) * (0.28 + k * 0.1);
      const z = 230 + k * 70;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = rotate3D(Math.cos(a) * radius, Math.sin(a) * radius, 0, rx, ry, rz);
        const p = project(r.x, r.y, r.z + z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.setLineDash(k === 1 ? [10, 14] : []);
      ctx.lineWidth = k === 0 ? 1.2 : 0.8;
      ctx.strokeStyle = `rgba(${k === 0 ? c.gold : c.shadow}, ${0.12 - k * 0.025})`;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawInkLines(P) {
    const c = P();
    const offset = (t * 30) % 220;
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const x = ((i * 230 + offset) % (w + 300)) - 150;
      const y = h * (0.14 + (i % 3) * 0.3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 120, y - 48);
      ctx.strokeStyle = `rgba(${c.shadow}, 0.08)`;
      ctx.stroke();
    }
  }

  // ─── Échiquier 3D ───
  const BOARD_Y = () => h * 0.2;
  const BOARD_SIZE = () => Math.min(w * 0.3, h * 0.38);
  const BOARD_DEPTH = () => BOARD_SIZE() * 0.74;
  function boardPt(u, v, yOff = 0) {
    return project(u * BOARD_SIZE(), BOARD_Y() + yOff, 40 + v * BOARD_DEPTH());
  }

  const pieces = [
    // Shikamaru (côté sombre / violet)
    { side: 'dark', type: 'k', c: 4, r: 0 },
    { side: 'dark', type: 'q', c: 3, r: 0 },
    { side: 'dark', type: 'r', c: 0, r: 0 },
    { side: 'dark', type: 'b', c: 2, r: 0 },
    { side: 'dark', type: 'n', c: 6, r: 1, move: { from: [6, 1], to: [5, 3], s: 0.08, e: 0.36 } },
    { side: 'dark', type: 'p', c: 1, r: 1 },
    { side: 'dark', type: 'p', c: 3, r: 1 },
    { side: 'dark', type: 'p', c: 7, r: 1 },
    // Profil (côté clair / or)
    { side: 'light', type: 'k', c: 4, r: 7 },
    { side: 'light', type: 'q', c: 3, r: 7 },
    { side: 'light', type: 'r', c: 7, r: 7 },
    { side: 'light', type: 'n', c: 2, r: 6, move: { from: [2, 6], to: [3, 4], s: 0.48, e: 0.76 } },
    { side: 'light', type: 'p', c: 0, r: 6 },
    { side: 'light', type: 'p', c: 5, r: 6 },
    { side: 'light', type: 'p', c: 6, r: 6 }
  ];

  function ease(k) {
    return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  }

  function pieceSquare(piece) {
    if (!piece.move) return [piece.c, piece.r];
    const cycle = (t % 12) / 12;
    const { from, to, s, e } = piece.move;
    if (cycle >= s && cycle <= e) {
      const k = ease((cycle - s) / (e - s));
      return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
    }
    if (cycle > e && cycle < 0.92) return to;
    return from;
  }

  function drawChessBoard(P) {
    const c = P();
    // Épaisseur 3D du plateau
    pathPoly([boardPt(-1, 1), boardPt(1, 1), boardPt(1, 1, 22), boardPt(-1, 1, 22)]);
    ctx.fillStyle = `rgba(${c.ink}, 0.62)`;
    ctx.fill();
    ctx.strokeStyle = `rgba(${c.gold}, 0.28)`;
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        const u0 = -1 + col / 4;
        const u1 = -1 + (col + 1) / 4;
        const v0 = -1 + r / 4;
        const v1 = -1 + (r + 1) / 4;
        pathPoly([boardPt(u0, v0), boardPt(u1, v0), boardPt(u1, v1), boardPt(u0, v1)]);
        const dark = (r + col) % 2 === 0;
        ctx.fillStyle = dark
          ? `rgba(${c.ink}, 0.55)`
          : `rgba(${c.shadow}, ${light ? 0.12 : 0.16})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${c.gold}, 0.16)`;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    // Cadre doré
    pathPoly([boardPt(-1, -1), boardPt(1, -1), boardPt(1, 1), boardPt(-1, 1)]);
    ctx.strokeStyle = `rgba(${c.gold}, 0.45)`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function drawPieceShape(type, H, c, isLight, alpha) {
    const fill = isLight
      ? `rgba(${c.gold}, ${alpha})`
      : `rgba(${c.shadow}, ${alpha})`;
    const edge = `rgba(${c.gold}, ${alpha * 0.85})`;
    ctx.fillStyle = fill;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.1;

    ctx.beginPath();
    if (type === 'p') {
      ctx.arc(0, -H * 0.78, H * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-H * 0.28, 0);
      ctx.quadraticCurveTo(-H * 0.1, -H * 0.58, 0, -H * 0.62);
      ctx.quadraticCurveTo(H * 0.1, -H * 0.58, H * 0.28, 0);
      ctx.closePath();
    } else if (type === 'n') {
      ctx.moveTo(-H * 0.3, 0);
      ctx.lineTo(-H * 0.24, -H * 0.48);
      ctx.lineTo(-H * 0.06, -H * 0.82);
      ctx.lineTo(H * 0.18, -H * 0.96);
      ctx.lineTo(H * 0.34, -H * 0.72);
      ctx.lineTo(H * 0.16, -H * 0.62);
      ctx.lineTo(H * 0.28, -H * 0.28);
      ctx.lineTo(H * 0.32, 0);
      ctx.closePath();
    } else if (type === 'r') {
      ctx.moveTo(-H * 0.3, 0);
      ctx.lineTo(-H * 0.22, -H * 0.78);
      ctx.lineTo(-H * 0.32, -H * 0.78);
      ctx.lineTo(-H * 0.32, -H * 0.96);
      ctx.lineTo(-H * 0.12, -H * 0.96);
      ctx.lineTo(-H * 0.12, -H * 0.84);
      ctx.lineTo(H * 0.12, -H * 0.84);
      ctx.lineTo(H * 0.12, -H * 0.96);
      ctx.lineTo(H * 0.32, -H * 0.96);
      ctx.lineTo(H * 0.32, -H * 0.78);
      ctx.lineTo(H * 0.22, -H * 0.78);
      ctx.lineTo(H * 0.3, 0);
      ctx.closePath();
    } else if (type === 'q') {
      ctx.moveTo(-H * 0.32, 0);
      ctx.lineTo(-H * 0.24, -H * 0.7);
      ctx.lineTo(-H * 0.36, -H * 0.92);
      ctx.lineTo(-H * 0.12, -H * 0.8);
      ctx.lineTo(0, -H);
      ctx.lineTo(H * 0.12, -H * 0.8);
      ctx.lineTo(H * 0.36, -H * 0.92);
      ctx.lineTo(H * 0.24, -H * 0.7);
      ctx.lineTo(H * 0.32, 0);
      ctx.closePath();
    } else {
      // roi
      ctx.moveTo(-H * 0.32, 0);
      ctx.lineTo(-H * 0.22, -H * 0.74);
      ctx.lineTo(H * 0.22, -H * 0.74);
      ctx.lineTo(H * 0.32, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -H * 0.74);
      ctx.lineTo(0, -H * 1.04);
      ctx.moveTo(-H * 0.14, -H * 0.9);
      ctx.lineTo(H * 0.14, -H * 0.9);
      ctx.stroke();
      return;
    }
    ctx.fill();
    ctx.stroke();
  }

  function drawChessPieces(P) {
    const c = P();
    const scale = Math.min(1.15, Math.max(0.55, Math.min(w, h) / 900));
    const sorted = pieces
      .map(p => {
        const [col, row] = pieceSquare(p);
        const u = -0.88 + (col / 7) * 1.76;
        const v = -0.88 + (row / 7) * 1.76;
        return { piece: p, p: boardPt(u, v), u, v };
      })
      .sort((a, b) => b.p.z - a.p.z);

    sorted.forEach(({ piece, p }) => {
      const H = (piece.type === 'p' ? 28 : 36) * p.s * scale;
      const alpha = 0.55 * p.s;
      // ombre portée de la pièce
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, H * 0.38, H * 0.13, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${c.ink}, ${alpha * 0.9})`;
      ctx.fill();

      ctx.save();
      ctx.translate(p.x, p.y);
      drawPieceShape(piece.type, H, c, piece.side === 'light', alpha);
      ctx.restore();
    });
  }

  // Kage Shibari : le bras d'ombre de Shikamaru saisit la pièce en mouvement
  function drawShadowTendril(P) {
    const c = P();
    const [col, row] = pieceSquare(pieces.find(p => p.side === 'dark' && p.type === 'n'));
    const u = -0.88 + (col / 7) * 1.76;
    const v = -0.88 + (row / 7) * 1.76;
    const target = boardPt(u, v, 8);
    const hand = project(Math.min(w * 0.26, 380), -h * 0.04, -20);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const k = i / 16;
      const x = hand.x + (target.x - hand.x) * k;
      const y =
        hand.y +
        (target.y - hand.y) * k +
        Math.sin(k * Math.PI * 3 + t * 2.4) * 16 * Math.sin(k * Math.PI);
      pts.push({ x, y });
    }
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = `rgba(${c.shadow}, 0.42)`;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = `rgba(${c.gold}, 0.35)`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // ─── Photo de profil en panneau manga 3D ───
  function drawPerspectiveImage(img, tl, tr, br, bl) {
    const strips = 26;
    const W = img.width;
    const H = img.height;
    const saved = ctx.getTransform();
    for (let i = 0; i < strips; i++) {
      const v0 = i / strips;
      const v1 = (i + 1) / strips;
      const a = lerpPt(tl, bl, v0);
      const b = lerpPt(tr, br, v0);
      const d = lerpPt(tl, bl, v1);
      const sy0 = v0 * H;
      const sh = (v1 - v0) * H;
      const A = (b.x - a.x) / W;
      const B = (b.y - a.y) / W;
      const C = (d.x - a.x) / sh;
      const D = (d.y - a.y) / sh;
      const E = a.x - C * sy0;
      const F = a.y - D * sy0;
      ctx.setTransform(A * dpr, B * dpr, C * dpr, D * dpr, E * dpr, F * dpr);
      ctx.drawImage(img, 0, sy0, W, sh, 0, sy0, W, sh);
    }
    ctx.setTransform(saved);
  }

  function drawProfilePanel(P) {
    const c = P();
    const pw = Math.min(w * 0.17, 225);
    const ph = pw * 1.2;
    const ax = -Math.min(w * 0.33, 470);
    const ay = -h * 0.06;
    const az = -40;
    const corner = (lx, ly, dx = 0, dy = 0, dz = 0) => {
      const r = rotate3D(lx, ly, 0, -0.05, 0.26, 0);
      return project(ax + r.x + dx, ay + r.y + dy, az + r.z + dz);
    };
    const tl = corner(-pw / 2, -ph / 2);
    const tr = corner(pw / 2, -ph / 2);
    const br = corner(pw / 2, ph / 2);
    const bl = corner(-pw / 2, ph / 2);

    // clone d'ombre décalé en profondeur
    pathPoly([
      corner(-pw / 2, -ph / 2, 16, 16, -45),
      corner(pw / 2, -ph / 2, 16, 16, -45),
      corner(pw / 2, ph / 2, 16, 16, -45),
      corner(-pw / 2, ph / 2, 16, 16, -45)
    ]);
    ctx.fillStyle = `rgba(${c.shadow}, 0.28)`;
    ctx.fill();

    pathPoly([tl, tr, br, bl]);
    ctx.fillStyle = `rgba(${c.ink}, 0.7)`;
    ctx.fill();

    if (profileImg.complete && profileImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      drawPerspectiveImage(profileImg, tl, tr, br, bl);
      ctx.restore();
    } else {
      ctx.fillStyle = `rgba(${c.gold}, 0.25)`;
      ctx.font = `900 ${Math.round(ph * 0.35)}px "Noto Sans JP", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('影', (tl.x + br.x) / 2, (tl.y + br.y) / 2);
    }

    pathPoly([tl, tr, br, bl]);
    ctx.strokeStyle = `rgba(${c.gold}, 0.65)`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = `rgba(${c.gold}, 0.7)`;
    ctx.font = `800 ${Math.max(10, Math.round(pw * 0.075))}px "Kanit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EL HADJI MOR SEYE ・ PLAYER 01', (bl.x + br.x) / 2, br.y + 20);
  }

  // ─── Shikamaru Nara stylisé (manga) ───
  function drawShikamaru(P) {
    const c = P();
    const anchor = project(Math.min(w * 0.33, 470), -h * 0.02, -20);
    const sc = Math.min(1.25, Math.max(0.62, Math.min(w, h) / 850)) * anchor.s;
    const breath = Math.sin(t * 1.7) * 3;
    const blink = Math.sin(t * 0.63) > 0.985 ? 0.25 : 1;

    ctx.save();
    ctx.translate(anchor.x, anchor.y + breath);
    ctx.scale(sc, sc);

    // aura d'ombre
    const aura = ctx.createRadialGradient(0, -20, 10, 0, -20, 155);
    aura.addColorStop(0, `rgba(${c.shadow}, 0.28)`);
    aura.addColorStop(1, `rgba(${c.shadow}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -20, 155, 0, Math.PI * 2);
    ctx.fill();

    // Corps assis / penché (high-collar ninja)
    ctx.fillStyle = c.cloth;
    ctx.strokeStyle = `rgba(${c.gold}, 0.45)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-58, 92);
    ctx.quadraticCurveTo(-78, 40, -48, -6);
    ctx.lineTo(24, -12);
    ctx.quadraticCurveTo(74, 24, 76, 92);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bras tendu vers l'échiquier (gauche)
    ctx.beginPath();
    ctx.moveTo(-42, 8);
    ctx.quadraticCurveTo(-90, 16, -128, 44 + Math.sin(t * 1.1) * 4);
    ctx.lineTo(-120, 60 + Math.sin(t * 1.1) * 4);
    ctx.quadraticCurveTo(-72, 42, -32, 38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main
    ctx.fillStyle = c.skin;
    ctx.beginPath();
    ctx.arc(-126, 52 + Math.sin(t * 1.1) * 4, 11, 0, Math.PI * 2);
    ctx.fill();

    // Col haut
    ctx.fillStyle = c.hair;
    ctx.beginPath();
    ctx.moveTo(-30, -6);
    ctx.lineTo(14, -8);
    ctx.lineTo(26, -42);
    ctx.lineTo(-18, -40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(${c.gold}, 0.55)`;
    ctx.stroke();

    // Visage
    ctx.fillStyle = c.skin;
    ctx.beginPath();
    ctx.ellipse(-6, -72, 36, 42, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${c.ink}, 0.8)`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cheveux épis + mèches latérales
    ctx.fillStyle = c.hair;
    ctx.beginPath();
    ctx.moveTo(-44, -78);
    ctx.lineTo(-58, -118);
    ctx.lineTo(-32, -106);
    ctx.lineTo(-26, -142);
    ctx.lineTo(-4, -116);
    ctx.lineTo(12, -148);
    ctx.lineTo(20, -110);
    ctx.lineTo(46, -126);
    ctx.lineTo(34, -82);
    ctx.lineTo(30, -36);
    ctx.lineTo(16, -54);
    ctx.lineTo(-38, -28);
    ctx.closePath();
    ctx.fill();

    // Bandeau Konoha
    ctx.fillStyle = '#8d93a1';
    ctx.strokeStyle = `rgba(${c.ink}, 0.85)`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-42, -96);
    ctx.lineTo(34, -96);
    ctx.lineTo(32, -76);
    ctx.lineTo(-40, -76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Plaque métal + feuille
    ctx.fillStyle = '#3f4554';
    ctx.fillRect(-16, -94, 30, 16);
    ctx.strokeStyle = `rgba(${c.gold}, 0.75)`;
    ctx.strokeRect(-16, -94, 30, 16);
    ctx.beginPath();
    ctx.arc(-1, -86, 4.5, 0.4, Math.PI * 1.8);
    ctx.moveTo(4, -88);
    ctx.lineTo(11, -91);
    ctx.stroke();

    // Yeux mi-clos (airNonchalant) + léger sourire
    ctx.strokeStyle = `rgba(${c.ink}, 0.9)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, -66);
    ctx.lineTo(-10, -66);
    ctx.moveTo(4, -66);
    ctx.lineTo(22, -66);
    ctx.stroke();
    ctx.fillStyle = `rgba(${c.ink}, 0.85)`;
    ctx.fillRect(-22, -66, 4, 3 * blink);
    ctx.fillRect(9, -66, 4, 3 * blink);
    ctx.beginPath();
    ctx.moveTo(-8, -48);
    ctx.quadraticCurveTo(0, -44, 9, -49);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Bulle de pensée « めんどくさい »
    ctx.globalAlpha = 0.65;
    ctx.font = '700 13px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(${c.gold}, 0.85)`;
    ctx.fillText('めんどくさい…', 4, -166);

    ctx.font = `800 ${Math.max(10, Math.round(13))}px "Kanit", sans-serif`;
    ctx.fillStyle = `rgba(${c.gold}, 0.72)`;
    ctx.fillText('SHIKAMARU NARA ・ KAGE JUTSU', 0, 118);
    ctx.restore();
  }

  function drawShuriken(item, P) {
    const c = P();
    const cx = item.x * w;
    const cy = item.y * h;
    const rx = item.phase + t * item.sp[0];
    const ry = item.phase * 0.7 + t * item.sp[1];
    const rz = item.phase * 1.3 + t * item.sp[2];
    const outer = item.size;
    const inner = item.size * 0.34;
    const points = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? outer : inner;
      const rot = rotate3D(Math.cos(a) * r, Math.sin(a) * r, 0, rx, ry, rz);
      points.push(project(cx + rot.x, cy + rot.y, item.z + rot.z));
    }
    const center = project(cx, cy, item.z);
    const alpha = Math.max(0.1, Math.min(0.4, center.s * 0.4));
    pathPoly(points);
    const grad = ctx.createLinearGradient(points[0].x, points[0].y, points[4].x, points[4].y);
    grad.addColorStop(0, `rgba(${c.shadow}, ${alpha})`);
    grad.addColorStop(1, `rgba(${c.ink}, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = `rgba(${c.gold}, ${alpha * 0.9})`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(center.x, center.y, Math.max(2, inner * 0.42 * center.s), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${c.ink}, ${alpha})`;
    ctx.fill();
  }

  function drawParticles(P, dt) {
    const c = P();
    particles.forEach(p => {
      if (!reducedMotion) {
        p.y -= p.speed * dt;
        p.x += Math.sin(t * 0.6 + p.phase) * 0.00016 * dt;
        if (p.y < -1) {
          p.y = 1;
          p.x = Math.sin(p.phase * 91.7 + t) * 0.8;
        }
      }
      const pos = project(p.x * w, p.y * h, p.z);
      const r = p.size * pos.s;
      const alpha = Math.max(0.06, Math.min(0.42, pos.s * 0.4));
      pathPoly([
        { x: pos.x, y: pos.y - r },
        { x: pos.x + r, y: pos.y },
        { x: pos.x, y: pos.y + r },
        { x: pos.x - r, y: pos.y }
      ]);
      ctx.fillStyle = `rgba(${p.gold ? c.gold : c.shadow}, ${alpha})`;
      ctx.fill();
    });
  }

  function drawVignette(P) {
    const c = P();
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.45,
      Math.min(w, h) * 0.18,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    grad.addColorStop(0, `rgba(${light ? c.shadow : c.ink}, 0)`);
    grad.addColorStop(1, `rgba(${light ? c.shadow : c.ink}, ${light ? 0.1 : 0.42})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function render() {
    const P = palette;
    ctx.clearRect(0, 0, w, h);
    drawVignette(P);
    drawChakraRings(P);
    drawShadowRibbons(P);
    drawInkLines(P);

    // Scène principale : échecs 3D + profil vs Shikamaru
    ctx.save();
    ctx.globalAlpha = w < 768 ? 0.55 : 0.72;
    drawChessBoard(P);
    drawChessPieces(P);
    drawShadowTendril(P);
    drawProfilePanel(P);
    drawShikamaru(P);
    ctx.restore();

    shurikens
      .map(item => ({ item, z: item.z }))
      .sort((a, b) => b.z - a.z)
      .forEach(entry => drawShuriken(entry.item, P));
    drawParticles(P, 16);
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(now - lastTime || 16, 50);
    lastTime = now;
    t += dt * 0.001;
    camX += (targetX - camX) * 0.04;
    camY += (targetY - camY) * 0.04;
    render();
    rafId = window.requestAnimationFrame(loop);
  }

  function start() {
    if (reducedMotion || rafId !== null) return;
    running = true;
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  if (!reducedMotion && finePointer) {
    window.addEventListener('mousemove', e => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
    });
  }

  profileImg.addEventListener('load', () => {
    if (reducedMotion) render();
  });

  new MutationObserver(() => {
    light = document.body.classList.contains('light-mode');
    if (reducedMotion) render();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  resize();
  start();
})();
