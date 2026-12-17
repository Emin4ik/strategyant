// Procedural vector art for ants, wildlife, chambers and resources.
// Everything is drawn in local coordinates; callers translate/rotate.

export interface Palette {
  body: string;
  shade: string;
  accent: string;
  team: string;
}

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;

function ell(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, lw = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/** A glossy body segment: radial gradient, dark outline, specular glint. */
function seg(ctx: Ctx, x: number, y: number, rx: number, ry: number, body: string, shade: string, lw: number) {
  rx = Math.max(0.1, rx);
  ry = Math.max(0.1, ry);
  const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry) * 1.05);
  g.addColorStop(0, lighten(body, 70));
  g.addColorStop(0.45, body);
  g.addColorStop(1, shade);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(8,5,3,0.85)';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - rx * 0.2, y - ry * 0.42, rx * 0.38, ry * 0.16, -0.2, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fill();
}

function line(ctx: Ctx, pts: number[], color: string, w: number) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Six jointed legs with an alternating tripod gait. Facing +x. */
function legs(ctx: Ctx, s: number, phase: number, color: string, w: number, reach = 1) {
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 3; i++) {
      const tripod = (i % 2 === 0 ? 1 : -1) * side;
      const swing = Math.sin(phase) * 0.35 * tripod;
      const baseX = (0.25 - i * 0.28) * s;
      const ang = (-0.9 + i * 0.9) * -1 + swing;
      const kx = baseX + Math.cos(ang) * 0.1 * s;
      const ky = side * (0.32 * s);
      const fx = baseX + Math.sin(ang - (i - 1) * 0.6) * 0.42 * s * reach;
      const fy = side * (0.72 * s * reach);
      line(ctx, [baseX, side * 0.08 * s, kx, ky, fx, fy], color, w);
    }
  }
}

function antennae(ctx: Ctx, hx: number, s: number, phase: number, color: string, w: number, twitch = 0) {
  const wob = Math.sin(phase * 0.7) * 0.08 * s;
  const a = Math.sin(twitch) * 0.07 * s;
  const b = Math.sin(twitch * 1.37 + 1.1) * 0.07 * s;
  line(ctx, [hx + 0.12 * s, -0.08 * s, hx + 0.38 * s, -0.24 * s + wob + a, hx + 0.66 * s, -0.17 * s + a * 1.6], color, w);
  line(ctx, [hx + 0.12 * s, 0.08 * s, hx + 0.38 * s, 0.24 * s - wob + b, hx + 0.66 * s, 0.17 * s + b * 1.6], color, w);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(hx + 0.66 * s, -0.17 * s + a * 1.6, w * 0.9, 0, TAU);
  ctx.arc(hx + 0.66 * s, 0.17 * s + b * 1.6, w * 0.9, 0, TAU);
  ctx.fill();
}

function mandibles(ctx: Ctx, hx: number, hr: number, open: number, color: string, w: number, len = 1) {
  const o = 0.25 + open * 0.5;
  line(ctx, [hx + hr * 0.6, -hr * 0.45, hx + hr * (1.2 + 0.5 * len), -hr * (0.3 + o), hx + hr * (1.5 + 0.6 * len), -hr * 0.05], color, w);
  line(ctx, [hx + hr * 0.6, hr * 0.45, hx + hr * (1.2 + 0.5 * len), hr * (0.3 + o), hx + hr * (1.5 + 0.6 * len), hr * 0.05], color, w);
}

export interface AntOpts {
  art: string;
  size: number; // overall length in px
  phase: number; // walk phase
  attack: number; // 0..1 attack animation
  pal: Palette;
  cargo?: string | null;
  /** Free-running clock for idle antenna twitching. */
  twitch?: number;
}

const CARGO_COLORS: Record<string, string> = {
  food: '#d9b26a',
  plant: '#5fae46',
  protein: '#b85a4a',
  water: '#7cc4ef',
};

/** Draw an ant facing +x centred at the origin. */
export function drawAnt(ctx: Ctx, o: AntOpts) {
  const s = o.size;
  const { body, shade, accent } = o.pal;
  const lw = Math.max(1, s * 0.05);
  let abd = 0.27, thx = 0.15, head = 0.17, mlen = 1, legReach = 1;
  switch (o.art) {
    case 'worker': abd = 0.24; head = 0.15; break;
    case 'scout': abd = 0.2; head = 0.14; legReach = 1.25; break;
    case 'soldier': head = 0.21; mlen = 1.3; break;
    case 'spitter': abd = 0.34; head = 0.15; break;
    case 'major': head = 0.27; mlen = 1.5; abd = 0.25; break;
    case 'medic': abd = 0.25; break;
    case 'guard': head = 0.24; abd = 0.28; mlen = 1.2; break;
    case 'queen': abd = 0.38; thx = 0.18; head = 0.17; break;
    case 'sentinel': head = 0.22; mlen = 1.3; break;
    case 'lancer': head = 0.2; mlen = 1.6; break;
    case 'raider': head = 0.2; mlen = 1.4; legReach = 1.15; break;
    case 'siege': head = 0.31; mlen = 1.1; abd = 0.24; break;
    case 'gardener': head = 0.19; break;
    case 'archer': abd = 0.3; head = 0.15; break;
  }
  const outline = 'rgba(8,5,3,0.85)';
  legs(ctx, s, o.phase, outline, lw * 1.9, legReach);
  legs(ctx, s, o.phase, lighten(shade, 25), lw * 1.05, legReach);
  // Abdomen
  const ax = -0.3 * s;
  seg(ctx, ax, 0, abd * s, abd * 0.78 * s, body, shade, lw);
  // Segment lines and a team-colour band
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = lw * 0.8;
  for (let i = 0; i < 2; i++) {
    const bx = ax - abd * s * (0.15 + i * 0.32);
    ctx.beginPath();
    ctx.ellipse(bx, 0, abd * 0.12 * s, abd * 0.72 * s, 0, -1.25, 1.25);
    ctx.stroke();
  }
  ctx.strokeStyle = o.pal.team;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(1.2, abd * s * 0.22);
  ctx.beginPath();
  ctx.ellipse(ax + abd * 0.25 * s, 0, abd * 0.1 * s, abd * 0.74 * s, 0, -1.3, 1.3);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (o.art === 'spitter' || o.art === 'archer') ell(ctx, ax - abd * 0.85 * s, 0, 0.06 * s, 0.05 * s, o.art === 'spitter' ? '#b6e04a' : '#f4f1e6');
  if (o.art === 'medic') {
    ctx.fillStyle = '#9ef07e';
    ctx.fillRect(ax - 0.04 * s, -0.12 * s, 0.08 * s, 0.24 * s);
    ctx.fillRect(ax - 0.12 * s, -0.04 * s, 0.24 * s, 0.08 * s);
  }
  // Thorax + petiole
  seg(ctx, -0.04 * s, 0, 0.065 * s, 0.055 * s, body, shade, lw * 0.8);
  seg(ctx, 0.08 * s, 0, thx * s, thx * 0.62 * s, body, shade, lw);
  if (o.art === 'guard' || o.art === 'siege' || o.art === 'sentinel') {
    ell(ctx, 0.08 * s, 0, thx * 0.7 * s, thx * 0.42 * s, accent);
  }
  if (o.art === 'queen') {
    // Wing stubs
    ctx.globalAlpha = 0.45;
    ell(ctx, -0.02 * s, -0.2 * s, 0.24 * s, 0.07 * s, '#e8e2d0');
    ell(ctx, -0.02 * s, 0.2 * s, 0.24 * s, 0.07 * s, '#e8e2d0');
    ctx.globalAlpha = 1;
  }
  // Head
  const hx = (0.08 + thx + head * 0.8) * s;
  antennae(ctx, hx, s, o.phase, outline, lw * 0.9, o.twitch ?? 0);
  mandibles(ctx, hx, head * s, o.attack, outline, lw * 1.4, mlen);
  seg(ctx, hx, 0, head * s, head * 0.9 * s, body, shade, lw);
  ell(ctx, hx + head * 0.35 * s, -head * 0.45 * s, head * 0.2 * s, head * 0.14 * s, '#0b0807');
  ell(ctx, hx + head * 0.35 * s, head * 0.45 * s, head * 0.2 * s, head * 0.14 * s, '#0b0807');
  ell(ctx, hx + head * 0.4 * s, -head * 0.5 * s, head * 0.06 * s, head * 0.05 * s, 'rgba(255,255,255,0.7)');
  ell(ctx, hx + head * 0.4 * s, head * 0.4 * s, head * 0.06 * s, head * 0.05 * s, 'rgba(255,255,255,0.7)');
  if (o.art === 'queen') {
    // Crown
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(hx - head * 0.5 * s, -head * 0.5 * s);
    for (let i = 0; i < 5; i++) {
      const yy = -head * 0.5 * s + (i * head * s) / 4;
      ctx.lineTo(hx - head * (i % 2 ? 0.95 : 0.6) * s, yy);
    }
    ctx.lineTo(hx - head * 0.5 * s, head * 0.5 * s);
    ctx.closePath();
    ctx.fill();
  }
  if (o.art === 'lancer') ell(ctx, hx + head * 1.6 * s, 0, 0.05 * s, 0.05 * s, '#ff8a2a');
  if (o.art === 'gardener') {
    // Leaf shield carried overhead
    ctx.save();
    ctx.translate(hx * 0.4, 0);
    ctx.rotate(0.3);
    leafShape(ctx, 0.5 * s, '#5fae46', '#2f6b25');
    ctx.restore();
  }
  if (o.cargo) {
    ell(ctx, hx + head * 1.6 * s, 0, 0.11 * s, 0.09 * s, CARGO_COLORS[o.cargo] ?? '#ccc', 'rgba(0,0,0,0.4)', 1);
  }
}

function leafShape(ctx: Ctx, s: number, fill: string, vein: string) {
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, 0);
  ctx.quadraticCurveTo(0, -s * 0.42, s * 0.5, 0);
  ctx.quadraticCurveTo(0, s * 0.42, -s * 0.5, 0);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = vein;
  ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.stroke();
  line(ctx, [-s * 0.45, 0, s * 0.45, 0], vein, Math.max(1, s * 0.03));
  for (let i = -2; i <= 2; i++) line(ctx, [i * s * 0.15, 0, i * s * 0.15 + s * 0.1, -s * 0.16], vein, 1);
  for (let i = -2; i <= 2; i++) line(ctx, [i * s * 0.15, 0, i * s * 0.15 + s * 0.1, s * 0.16], vein, 1);
}

/** Wildlife, facing +x. */
export function drawCreature(ctx: Ctx, art: string, s: number, phase: number, attack: number) {
  const lw = Math.max(1, s * 0.04);
  switch (art) {
    case 'spider': {
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 4; i++) {
          const sw = Math.sin(phase + i * 1.3) * 0.15 * side;
          const a = (-1.1 + i * 0.6 + sw) * side;
          const kx = Math.cos(a) * 0.38 * s;
          const ky = Math.sin(a) * 0.38 * s + side * 0.15 * s;
          line(ctx, [0, 0, kx, ky, kx * 1.6, ky * 1.5 + side * 0.1 * s], '#2b221b', lw * 1.3);
        }
      }
      ell(ctx, -0.22 * s, 0, 0.3 * s, 0.25 * s, '#5b4632', '#2b221b', lw);
      ctx.globalAlpha = 0.6;
      ell(ctx, -0.22 * s, 0, 0.1 * s, 0.2 * s, '#3a2c20');
      ctx.globalAlpha = 1;
      ell(ctx, 0.12 * s, 0, 0.17 * s, 0.15 * s, '#6d5640', '#2b221b', lw);
      for (let i = 0; i < 4; i++) ell(ctx, 0.24 * s, (i - 1.5) * 0.05 * s, 0.025 * s, 0.025 * s, '#e6d49a');
      mandibles(ctx, 0.15 * s, 0.12 * s, attack, '#1a1410', lw * 1.4, 0.6);
      break;
    }
    case 'beetle': {
      legs(ctx, s * 0.9, phase, '#1c1a16', lw * 1.3);
      ell(ctx, -0.05 * s, 0, 0.36 * s, 0.3 * s, '#2e4a3d', '#141c18', lw);
      line(ctx, [0.3 * s, 0, -0.4 * s, 0], '#141c18', lw);
      ell(ctx, -0.05 * s, -0.12 * s, 0.22 * s, 0.07 * s, 'rgba(160,220,190,0.22)');
      ell(ctx, 0.33 * s, 0, 0.12 * s, 0.13 * s, '#1f2f28', '#141c18', lw);
      mandibles(ctx, 0.33 * s, 0.1 * s, attack, '#141c18', lw * 1.3, 0.8);
      break;
    }
    case 'wasp': {
      const flap = Math.sin(phase * 4) * 0.4;
      ctx.globalAlpha = 0.45;
      ell(ctx, 0, -0.28 * s, 0.32 * s, (0.1 + flap * 0.05) * s, '#dce8f0');
      ell(ctx, 0, 0.28 * s, 0.32 * s, (0.1 - flap * 0.05) * s, '#dce8f0');
      ctx.globalAlpha = 1;
      ell(ctx, -0.25 * s, 0, 0.26 * s, 0.14 * s, '#e8b52a', '#2a2210', lw);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#2a2210';
        ctx.fillRect(-0.4 * s + i * 0.11 * s, -0.13 * s, 0.05 * s, 0.26 * s);
      }
      line(ctx, [-0.5 * s, 0, -0.6 * s, 0], '#2a2210', lw);
      ell(ctx, 0.08 * s, 0, 0.12 * s, 0.09 * s, '#3a2e14');
      ell(ctx, 0.25 * s, 0, 0.1 * s, 0.1 * s, '#e8b52a', '#2a2210', lw);
      break;
    }
    case 'antlion': {
      // Sand pit
      ctx.globalAlpha = 0.5;
      ell(ctx, 0, 0, 0.7 * s, 0.7 * s, '#a88a5c');
      ell(ctx, 0, 0, 0.45 * s, 0.45 * s, '#7c623f');
      ctx.globalAlpha = 1;
      ell(ctx, -0.05 * s, 0, 0.22 * s, 0.18 * s, '#6e5a3c', '#3b2f1f', lw);
      mandibles(ctx, 0.1 * s, 0.14 * s, 0.3 + attack * 0.7, '#2a2014', lw * 2, 1.4);
      break;
    }
    case 'mantis': {
      legs(ctx, s * 0.8, phase, '#3e6a2a', lw);
      ell(ctx, -0.28 * s, 0, 0.3 * s, 0.1 * s, '#7cbf4a', '#3e6a2a', lw);
      ell(ctx, 0.05 * s, 0, 0.18 * s, 0.06 * s, '#6aa83e', '#3e6a2a', lw);
      const strike = attack * 0.25 * s;
      line(ctx, [0.15 * s, -0.05 * s, 0.32 * s + strike, -0.2 * s, 0.45 * s + strike, -0.08 * s], '#8ad05a', lw * 2);
      line(ctx, [0.15 * s, 0.05 * s, 0.32 * s + strike, 0.2 * s, 0.45 * s + strike, 0.08 * s], '#8ad05a', lw * 2);
      ctx.beginPath();
      ctx.moveTo(0.38 * s, 0);
      ctx.lineTo(0.24 * s, -0.12 * s);
      ctx.lineTo(0.24 * s, 0.12 * s);
      ctx.closePath();
      ctx.fillStyle = '#9ad86a';
      ctx.fill();
      break;
    }
    case 'centipede': {
      const segs = 11;
      for (let i = segs - 1; i >= 0; i--) {
        const x = 0.42 * s - i * 0.085 * s;
        const y = Math.sin(phase * 1.5 - i * 0.7) * 0.07 * s;
        const l = Math.sin(phase * 3 + i) * 0.04 * s;
        line(ctx, [x, y, x + l, y - 0.16 * s], '#a8461e', lw);
        line(ctx, [x, y, x - l, y + 0.16 * s], '#a8461e', lw);
        ell(ctx, x, y, 0.06 * s, 0.09 * s, i === 0 ? '#5a2210' : i % 2 ? '#8a3a18' : '#6a2c12', '#2a1006', lw * 0.7);
      }
      mandibles(ctx, 0.42 * s, 0.07 * s, attack, '#e0a04a', lw * 1.5, 1.2);
      break;
    }
    case 'aphid': {
      ell(ctx, 0, 0, 0.42 * s, 0.32 * s, '#9ed46a', '#5f8f3a', lw);
      ell(ctx, 0.08 * s, -0.1 * s, 0.15 * s, 0.08 * s, 'rgba(255,255,255,0.35)');
      ell(ctx, 0.36 * s, 0, 0.12 * s, 0.11 * s, '#7fb855');
      break;
    }
  }
}

/** A resource node centred at the origin with radius r. */
export function drawNode(ctx: Ctx, art: string, r: number, frac: number, variant: number) {
  const sc = 0.55 + 0.45 * Math.max(0, Math.min(1, frac));
  const s = r * sc;
  ctx.save();
  ctx.rotate((variant % 7) * 0.9);
  switch (art) {
    case 'seed':
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1;
        ell(ctx, Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, s * 0.45, s * 0.28, '#c9a26a', '#7a5a32', 1);
        line(ctx, [Math.cos(a) * s * 0.4 - s * 0.3, Math.sin(a) * s * 0.4, Math.cos(a) * s * 0.4 + s * 0.3, Math.sin(a) * s * 0.4], '#a07a48', 1);
      }
      break;
    case 'leaf':
      leafShape(ctx, s * 2.1, '#4f9e3c', '#2a5e1f');
      break;
    case 'fruit':
      ell(ctx, 0, 0, s, s * 0.92, '#c8402e', '#6e1a12', 1.5);
      ell(ctx, -s * 0.3, -s * 0.35, s * 0.3, s * 0.18, 'rgba(255,255,255,0.3)');
      line(ctx, [0, -s * 0.9, s * 0.15, -s * 1.15], '#4a3018', 2);
      break;
    case 'mushroom':
      ell(ctx, 0, 0, s, s, '#b8805a', '#5a3a22', 1.5);
      for (let i = 0; i < 5; i++) ell(ctx, Math.cos(i * 1.3) * s * 0.55, Math.sin(i * 1.3) * s * 0.55, s * 0.14, s * 0.14, '#efe0c4');
      break;
    case 'droplet':
      ell(ctx, 0, 0, s * 0.9, s * 0.9, 'rgba(120,190,240,0.75)', 'rgba(220,240,255,0.9)', 1.5);
      ell(ctx, -s * 0.3, -s * 0.3, s * 0.28, s * 0.2, 'rgba(255,255,255,0.7)');
      break;
    case 'carcass':
      ell(ctx, 0, 0, s * 0.9, s * 0.6, '#6b5a54', '#2e2420', 1.5);
      line(ctx, [-s * 0.8, 0, s * 0.8, 0], '#2e2420', 1.5);
      for (let i = -1; i <= 1; i++) {
        line(ctx, [i * s * 0.3, s * 0.5, i * s * 0.4, s * 1.0], '#3e3430', 1.5);
        line(ctx, [i * s * 0.3, -s * 0.5, i * s * 0.4, -s * 1.0], '#3e3430', 1.5);
      }
      break;
    case 'crumb':
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const rr = s * (0.75 + ((variant * 13 + i * 7) % 5) * 0.08);
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = '#d8b878';
      ctx.fill();
      ctx.strokeStyle = '#8a6a38';
      ctx.stroke();
      break;
    case 'honeydew':
      for (let i = 0; i < 4; i++) ell(ctx, Math.cos(i * 1.6) * s * 0.45, Math.sin(i * 1.6) * s * 0.45, s * 0.36, s * 0.36, 'rgba(240,180,60,0.85)', '#8a5a10', 1);
      break;
  }
  ctx.restore();
}

const BUILDING_STYLE: Record<string, { mound: string; detail: string }> = {
  queen: { mound: '#6b4a2e', detail: '#f2b437' },
  hatchery: { mound: '#6e5236', detail: '#f1ead2' },
  storage: { mound: '#735a3a', detail: '#d9b26a' },
  nursery: { mound: '#6a5038', detail: '#efe4c8' },
  barracks: { mound: '#5e3f2a', detail: '#c94a32' },
  research: { mound: '#4e4636', detail: '#7ee0c8' },
  farm: { mound: '#4f5a32', detail: '#d8c8a4' },
  tower: { mound: '#5a4a36', detail: '#b6e04a' },
  watchtower: { mound: '#5a4630', detail: '#c9a25a' },
  healing: { mound: '#40553a', detail: '#9ef07e' },
  tunnel: { mound: '#4a3a2a', detail: '#e8e2d0' },
};

/** A chamber centred at origin with half-size h (px). */
export function drawBuilding(ctx: Ctx, type: string, h: number, team: string, built: boolean, progress: number, t: number) {
  const st = BUILDING_STYLE[type] ?? BUILDING_STYLE.storage;
  ctx.save();
  if (!built) ctx.globalAlpha = 0.55 + 0.35 * progress;
  // Soft shadow and a ring of dug-out soil crumbs around the mound
  ell(ctx, h * 0.12, h * 0.18, h * 1.08, h * 0.98, 'rgba(10,6,2,0.32)');
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996 + h;
    const rr = h * (0.92 + ((i * 53) % 23) / 100);
    const cr = h * (0.05 + ((i * 31) % 7) / 100);
    ell(ctx, Math.cos(a) * rr, Math.sin(a) * rr, cr, cr * 0.8, lighten(st.mound, 10 + ((i * 17) % 30)), 'rgba(30,20,10,0.4)', 0.8);
  }
  const g = ctx.createRadialGradient(-h * 0.35, -h * 0.4, h * 0.08, 0, 0, h * 1.05);
  g.addColorStop(0, lighten(st.mound, 55));
  g.addColorStop(0.5, lighten(st.mound, 12));
  g.addColorStop(1, lighten(st.mound, -28));
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU;
    const rr = h * (0.88 + 0.05 * Math.sin(a * 5 + h) + 0.03 * Math.sin(a * 11 + h * 0.3));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Radial grooves where workers pack the soil
  ctx.strokeStyle = 'rgba(40,26,14,0.3)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * h * 0.35, Math.sin(a) * h * 0.35);
    ctx.quadraticCurveTo(Math.cos(a + 0.15) * h * 0.6, Math.sin(a + 0.15) * h * 0.6, Math.cos(a + 0.05) * h * 0.82, Math.sin(a + 0.05) * h * 0.82);
    ctx.stroke();
  }
  // Soil grains
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39;
    const rr = h * (0.2 + ((i * 37) % 62) / 100);
    ctx.fillStyle = i % 3 ? 'rgba(40,28,16,0.35)' : 'rgba(255,230,180,0.22)';
    ctx.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 2, 2);
  }
  // Team band
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.93, 0, TAU);
  ctx.strokeStyle = team;
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = built ? 1 : 0.55 + 0.35 * progress;
  // Entrance with a warm glow from inside
  ell(ctx, h * 0.15, h * 0.12, h * 0.26, h * 0.19, 'rgba(30,18,8,0.6)');
  ell(ctx, h * 0.15, h * 0.1, h * 0.22, h * 0.16, '#160e08');
  if (built) ell(ctx, h * 0.15, h * 0.13, h * 0.12, h * 0.06, 'rgba(242,170,70,' + (0.22 + 0.08 * Math.sin(t * 1.3 + h)).toFixed(3) + ')');
  // Type detail
  const d = st.detail;
  switch (type) {
    case 'queen':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.1;
        ell(ctx, Math.cos(a) * h * 0.55, Math.sin(a) * h * 0.55, h * 0.08, h * 0.08, d);
      }
      ell(ctx, 0, -h * 0.35, h * 0.16, h * 0.1, 'rgba(242,180,55,' + (0.4 + 0.25 * Math.sin(t * 2)) + ')');
      break;
    case 'hatchery':
      for (let i = 0; i < 5; i++) ell(ctx, -h * 0.4 + i * h * 0.17, -h * 0.4 + (i % 2) * h * 0.1, h * 0.1, h * 0.14, d, '#b8ab88', 1);
      break;
    case 'storage':
      for (let i = 0; i < 4; i++) ell(ctx, -h * 0.35 + (i % 2) * h * 0.25, -h * 0.35 + Math.floor(i / 2) * h * 0.2, h * 0.14, h * 0.09, d, '#7a5a32', 1);
      break;
    case 'nursery':
      for (let i = 0; i < 6; i++) ell(ctx, -h * 0.45 + (i % 3) * h * 0.22, -h * 0.4 + Math.floor(i / 3) * h * 0.22, h * 0.1, h * 0.07, d, '#a89a78', 1);
      break;
    case 'barracks':
      for (let i = 0; i < 5; i++) {
        const a = -2.6 + i * 0.6;
        line(ctx, [Math.cos(a) * h * 0.6, Math.sin(a) * h * 0.6, Math.cos(a) * h * 1.0, Math.sin(a) * h * 1.0], d, 3);
      }
      break;
    case 'research':
      ell(ctx, -h * 0.25, -h * 0.25, h * 0.25, h * 0.25, 'rgba(126,224,200,' + (0.35 + 0.2 * Math.sin(t * 1.7)) + ')');
      ell(ctx, h * 0.3, -h * 0.35, h * 0.14, h * 0.14, 'rgba(126,224,200,0.5)');
      break;
    case 'farm':
      for (let i = 0; i < 7; i++) ell(ctx, Math.cos(i * 0.9) * h * 0.5, Math.sin(i * 0.9) * h * 0.45, h * 0.13, h * 0.13, d, '#8a7a5a', 1);
      break;
    case 'tower':
      line(ctx, [0, 0, 0, -h * 1.2], '#3a2c1c', h * 0.22);
      ell(ctx, 0, -h * 1.2, h * 0.3, h * 0.24, d, '#4a6a1a', 1.5);
      break;
    case 'watchtower':
      line(ctx, [0, 0, -h * 0.1, -h * 1.6], '#6a4a2a', h * 0.18);
      ell(ctx, -h * 0.1, -h * 1.6, h * 0.25, h * 0.15, d);
      break;
    case 'healing':
      for (let i = 0; i < 4; i++) ell(ctx, Math.cos(i * 1.6 + t) * h * 0.4, Math.sin(i * 1.6 + t) * h * 0.4, h * 0.09, h * 0.09, d);
      break;
    case 'tunnel':
      ctx.globalAlpha *= 0.6;
      for (let i = 0; i < 6; i++) line(ctx, [0, 0, Math.cos(i) * h * 0.9, Math.sin(i) * h * 0.9], d, 1);
      break;
  }
  ctx.restore();
  if (!built) {
    // Scaffold of twigs
    ctx.save();
    ctx.globalAlpha = 0.8;
    for (let i = 0; i < 4; i++) line(ctx, [-h + i * h * 0.6, -h * 0.8, -h * 0.6 + i * h * 0.6, h * 0.8], '#a07a48', 2);
    ctx.restore();
  }
}

export function lighten(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + amt));
  const b = Math.min(255, Math.max(0, (n & 255) + amt));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
