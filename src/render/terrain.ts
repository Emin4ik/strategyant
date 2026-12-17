// Organic meadow terrain, painted once per chunk and cached by the renderer.
// Every decoration is placed from a hash of world tile coordinates, and each
// chunk also paints a margin of neighbouring tiles, so chunk edges join up.

import { TILE, T_GRASS, T_PEBBLE, T_ROOT, T_WATER, type GameMap } from '../sim/map';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265295 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/** Smooth value noise in [0,1) on a lattice of `cell` world px. */
function vnoise(x: number, y: number, cell: number, seed: number) {
  const fx = x / cell;
  const fy = y / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(fx - ix);
  const ty = smooth(fy - iy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

function tileAt(m: GameMap, tx: number, ty: number) {
  const x = Math.max(0, Math.min(m.w - 1, tx));
  const y = Math.max(0, Math.min(m.h - 1, ty));
  return m.tiles[y * m.w + x];
}

/** 1 for grass, 0 for anything else, bilinearly blended between tile centres. */
function grassness(m: GameMap, wx: number, wy: number) {
  const fx = wx / TILE - 0.5;
  const fy = wy / TILE - 0.5;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(fx - ix);
  const ty = smooth(fy - iy);
  const g = (x: number, y: number) => (tileAt(m, x, y) === T_GRASS ? 1 : 0);
  const a = g(ix, iy);
  const b = g(ix + 1, iy);
  const c = g(ix, iy + 1);
  const d = g(ix + 1, iy + 1);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return typeof c.getContext === 'function' && c.getContext('2d') ? c : null;
}

const CELL = 4; // px per sample of the base colour field

function paintBase(ctx: Ctx, m: GameMap, ox: number, oy: number, size: number) {
  const n = size / CELL + 2;
  const lr = makeCanvas(n, n);
  const lctx = lr?.getContext('2d');
  if (!lr || !lctx) {
    ctx.fillStyle = '#6b5236';
    ctx.fillRect(0, 0, size, size);
    return;
  }
  const img = lctx.createImageData(n, n);
  const d = img.data;
  const seed = m.seed;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const wx = ox + (i - 1) * CELL + CELL / 2;
      const wy = oy + (j - 1) * CELL + CELL / 2;
      const big = vnoise(wx, wy, 220, seed + 1);
      const mid = vnoise(wx, wy, 70, seed + 2);
      const fine = vnoise(wx, wy, 14, seed + 3);
      // Grass edges are ragged instead of following the tile grid: the
      // lookup point is pushed around by noise before sampling the tiles.
      const warpX = (vnoise(wx, wy, 48, seed + 5) - 0.5) * 44;
      const warpY = (vnoise(wx, wy, 48, seed + 6) - 0.5) * 44;
      let g = grassness(m, wx + warpX, wy + warpY) + (mid - 0.5) * 0.5 + (fine - 0.5) * 0.25;
      g = Math.max(0, Math.min(1, (g - 0.25) * 1.9));
      const light = (big - 0.5) * 26 + (mid - 0.5) * 18 + (fine - 0.5) * 10;
      // Warm soil, with damp darker patches.
      const sr = 116 + light, sg = 86 + light * 0.85, sb = 56 + light * 0.6;
      // Meadow green that drifts between olive and fresh.
      const hue = vnoise(wx, wy, 160, seed + 4);
      const gr = 70 + hue * 26 + light, gg = 112 + hue * 16 + light, gb = 44 + light * 0.5;
      const k = (j * n + i) * 4;
      d[k] = sr + (gr - sr) * g;
      d[k + 1] = sg + (gg - sg) * g;
      d[k + 2] = sb + (gb - sb) * g;
      d[k + 3] = 255;
    }
  }
  lctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lr, 0, 0, n, n, -CELL, -CELL, n * CELL, n * CELL);
}

function rockPath(ctx: Ctx, x: number, y: number, r: number, seed: number) {
  ctx.beginPath();
  const pts = 9;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * TAU;
    const rr = r * (0.78 + hash(i % pts, seed, 77) * 0.32);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * 0.82;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawRock(ctx: Ctx, x: number, y: number, r: number, seed: number, tone: number) {
  ctx.fillStyle = 'rgba(20,14,8,0.35)';
  rockPath(ctx, x + r * 0.18, y + r * 0.26, r * 1.02, seed);
  ctx.fill();
  const base = 112 + tone * 40;
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, `rgb(${base + 70},${base + 64},${base + 52})`);
  g.addColorStop(0.55, `rgb(${base},${base - 4},${base - 12})`);
  g.addColorStop(1, `rgb(${base - 52},${base - 56},${base - 60})`);
  ctx.fillStyle = g;
  rockPath(ctx, x, y, r, seed);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,24,18,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Crack and a patch of moss
  if (hash(seed, 3, 9) > 0.45) {
    ctx.strokeStyle = 'rgba(40,32,24,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.3, y - r * 0.1);
    ctx.lineTo(x + r * 0.05, y + r * 0.15);
    ctx.lineTo(x + r * 0.35, y + r * 0.05);
    ctx.stroke();
  }
  if (hash(seed, 5, 11) > 0.55) {
    ctx.fillStyle = 'rgba(96,140,60,0.55)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.25, y + r * 0.3, r * 0.35, r * 0.18, 0.3, 0, TAU);
    ctx.fill();
  }
}

function drawLeaf(ctx: Ctx, x: number, y: number, len: number, rot: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(20,14,6,0.25)';
  ctx.beginPath();
  ctx.ellipse(2, 3, len * 0.5, len * 0.22, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(0, -len * 0.32, len * 0.5, 0);
  ctx.quadraticCurveTo(0, len * 0.32, -len * 0.5, 0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,10,0.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-len * 0.62, 0);
  ctx.lineTo(len * 0.45, 0);
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(i * len * 0.12, 0);
    ctx.lineTo(i * len * 0.12 + len * 0.1, -len * 0.13);
    ctx.moveTo(i * len * 0.12, 0);
    ctx.lineTo(i * len * 0.12 + len * 0.1, len * 0.13);
  }
  ctx.stroke();
  ctx.restore();
}

const LEAF_COLORS = ['#b8862e', '#a35a22', '#c9a040', '#7f9a3a', '#8e3f1e', '#d0b060'];
const FLOWER_COLORS = ['#f4efe0', '#f2d24a', '#e9a0c0', '#b8a6f0'];

/** Paint one terrain chunk. ctx is already sized CHUNK*TILE square. */
export function paintTerrainChunk(ctx: Ctx, m: GameMap, cx: number, cy: number, chunk: number) {
  const seed = m.seed;
  const size = chunk * TILE;
  const ox = cx * size;
  const oy = cy * size;
  paintBase(ctx, m, ox, oy, size);
  ctx.save();
  ctx.translate(-ox, -oy);
  const M = 2; // margin tiles painted so overlapping props join across chunks
  const x0 = cx * chunk - M, x1 = (cx + 1) * chunk + M;
  const y0 = cy * chunk - M, y1 = (cy + 1) * chunk + M;
  const inMap = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < m.w && ty < m.h;

  // Pass 1: ground detail (specks, grass, flowers, litter)
  for (let ty = y0; ty < y1; ty++) {
    for (let tx = x0; tx < x1; tx++) {
      if (!inMap(tx, ty)) continue;
      const t = m.tiles[ty * m.w + tx];
      if (t === T_WATER || t === T_PEBBLE) continue;
      const px = tx * TILE;
      const py = ty * TILE;
      // Specks and grains
      for (let i = 0; i < 9; i++) {
        const a = hash(tx * 31 + i, ty * 17 - i, seed + 21);
        const b = hash(tx * 13 - i, ty * 29 + i, seed + 22);
        const c = hash(tx + i * 5, ty - i * 3, seed + 23);
        ctx.fillStyle = c > 0.6 ? 'rgba(255,236,190,0.16)' : c > 0.25 ? 'rgba(30,18,8,0.2)' : 'rgba(150,120,80,0.3)';
        const r = 0.6 + c * 1.3;
        ctx.beginPath();
        ctx.arc(px + a * TILE, py + b * TILE, r, 0, TAU);
        ctx.fill();
      }
      if (t === T_GRASS) {
        const blades = 7;
        for (let i = 0; i < blades; i++) {
          const a = hash(tx * 7 + i, ty * 3 - i, seed + 31);
          const b = hash(tx * 5 - i, ty * 11 + i, seed + 32);
          const c = hash(tx - i, ty + i * 7, seed + 33);
          const gx = px + a * TILE;
          const gy = py + b * TILE;
          const len = 5 + c * 7;
          const lean = (c - 0.5) * 6;
          const shade = 100 + c * 70;
          ctx.strokeStyle = `rgba(${shade * 0.55 | 0},${shade | 0},${shade * 0.35 | 0},0.8)`;
          ctx.lineWidth = 1 + c * 0.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.quadraticCurveTo(gx + lean * 0.3, gy - len * 0.6, gx + lean, gy - len);
          ctx.stroke();
        }
        const f = hash(tx, ty, seed + 41);
        if (f < 0.07) {
          const col = FLOWER_COLORS[Math.floor(hash(tx, ty, seed + 42) * FLOWER_COLORS.length)];
          const fx = px + hash(tx, ty, seed + 43) * TILE;
          const fy = py + hash(tx, ty, seed + 44) * TILE;
          for (let p = 0; p < 5; p++) {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(p * 1.26) * 2.2, fy + Math.sin(p * 1.26) * 2.2, 1.7, 0, TAU);
            ctx.fill();
          }
          ctx.fillStyle = '#e8b52a';
          ctx.beginPath();
          ctx.arc(fx, fy, 1.3, 0, TAU);
          ctx.fill();
        }
      } else if (hash(tx, ty, seed + 51) < 0.12) {
        // Tiny pebbles on bare soil
        const n = 1 + Math.floor(hash(tx, ty, seed + 52) * 3);
        for (let i = 0; i < n; i++) {
          const r = 1.5 + hash(tx + i, ty, seed + 53) * 2.2;
          const rx = px + hash(tx, ty + i, seed + 54) * TILE;
          const ry = py + hash(tx + i, ty + i, seed + 55) * TILE;
          ctx.fillStyle = 'rgba(20,12,4,0.3)';
          ctx.beginPath();
          ctx.ellipse(rx + 0.8, ry + 1, r, r * 0.75, 0, 0, TAU);
          ctx.fill();
          const v = 130 + hash(rx | 0, ry | 0, 1) * 60;
          ctx.fillStyle = `rgb(${v | 0},${v * 0.92 | 0},${v * 0.8 | 0})`;
          ctx.beginPath();
          ctx.ellipse(rx, ry, r, r * 0.75, 0, 0, TAU);
          ctx.fill();
        }
      }
      // Fallen leaves and twigs
      const lf = hash(tx, ty, seed + 61);
      if (lf < 0.022) {
        const col = LEAF_COLORS[Math.floor(hash(tx, ty, seed + 62) * LEAF_COLORS.length)];
        drawLeaf(ctx, px + TILE / 2, py + TILE / 2, 14 + hash(tx, ty, seed + 63) * 14, hash(tx, ty, seed + 64) * TAU, col);
      } else if (lf < 0.035) {
        const a = hash(tx, ty, seed + 65) * TAU;
        const l = 12 + hash(tx, ty, seed + 66) * 16;
        const sx = px + TILE / 2, sy = py + TILE / 2;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(20,12,4,0.3)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(sx - Math.cos(a) * l + 1.5, sy - Math.sin(a) * l + 2);
        ctx.lineTo(sx + Math.cos(a) * l + 1.5, sy + Math.sin(a) * l + 2);
        ctx.stroke();
        ctx.strokeStyle = '#7a5530';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx - Math.cos(a) * l, sy - Math.sin(a) * l);
        ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
        ctx.moveTo(sx + Math.cos(a) * l * 0.3, sy + Math.sin(a) * l * 0.3);
        ctx.lineTo(sx + Math.cos(a + 0.6) * l * 0.8, sy + Math.sin(a + 0.6) * l * 0.8);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(220,180,120,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - Math.cos(a) * l, sy - Math.sin(a) * l - 1);
        ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l - 1);
        ctx.stroke();
      }
    }
  }

  // Pass 2: water pools. Dark damp rim, then water, then glints, so
  // neighbouring water tiles melt into one pool.
  const water: [number, number][] = [];
  const rocks: [number, number][] = [];
  const roots: [number, number][] = [];
  for (let ty = y0; ty < y1; ty++) {
    for (let tx = x0; tx < x1; tx++) {
      if (!inMap(tx, ty)) continue;
      const t = m.tiles[ty * m.w + tx];
      if (t === T_WATER) water.push([tx, ty]);
      else if (t === T_PEBBLE) rocks.push([tx, ty]);
      else if (t === T_ROOT) roots.push([tx, ty]);
    }
  }
  const wc = (tx: number, ty: number) => [tx * TILE + TILE / 2, ty * TILE + TILE / 2];
  ctx.fillStyle = 'rgba(44,34,22,0.55)';
  for (const [tx, ty] of water) {
    const [x, y] = wc(tx, ty);
    ctx.beginPath();
    ctx.arc(x, y, TILE * 0.86, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#3d6f8a';
  for (const [tx, ty] of water) {
    const [x, y] = wc(tx, ty);
    ctx.beginPath();
    ctx.arc(x, y, TILE * 0.74, 0, TAU);
    ctx.fill();
  }
  for (const [tx, ty] of water) {
    const [x, y] = wc(tx, ty);
    const g = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, TILE * 0.7);
    g.addColorStop(0, 'rgba(160,214,236,0.55)');
    g.addColorStop(1, 'rgba(80,140,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, TILE * 0.7, 0, TAU);
    ctx.fill();
    if (hash(tx, ty, seed + 71) < 0.35) {
      ctx.strokeStyle = 'rgba(230,245,255,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x + (hash(tx, ty, 2) - 0.5) * 10, y + (hash(ty, tx, 3) - 0.5) * 10, 3 + hash(tx, ty, 4) * 4, 3.6, 5.4);
      ctx.stroke();
    }
    if (hash(tx, ty, seed + 72) < 0.1) {
      // Floating leaf
      drawLeaf(ctx, x, y, 12, hash(tx, ty, 5) * TAU, '#6fa040');
    }
  }

  // Pass 3: roots, joined to neighbouring root tiles.
  const isRoot = (tx: number, ty: number) => inMap(tx, ty) && m.tiles[ty * m.w + tx] === T_ROOT;
  const rootSeg = (w: number, color: string, dx: number, dy: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [tx, ty] of roots) {
      const [x, y] = wc(tx, ty);
      const wob = (hash(tx, ty, seed + 81) - 0.5) * 6;
      let linked = false;
      for (const [nx, ny] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        if (!isRoot(tx + nx, ty + ny)) continue;
        const [x2, y2] = wc(tx + nx, ty + ny);
        ctx.moveTo(x + dx, y + wob + dy);
        ctx.quadraticCurveTo((x + x2) / 2 + dx + wob, (y + y2) / 2 + dy - wob, x2 + dx, y2 + dy + (hash(tx + nx, ty + ny, seed + 81) - 0.5) * 6);
        linked = true;
      }
      if (!linked) {
        ctx.moveTo(x - TILE * 0.4 + dx, y + wob + dy);
        ctx.lineTo(x + TILE * 0.4 + dx, y - wob + dy);
      }
    }
    ctx.stroke();
  };
  if (roots.length) {
    rootSeg(TILE * 0.78, 'rgba(20,12,4,0.35)', 3, 4);
    rootSeg(TILE * 0.72, '#3e2716', 0, 0);
    rootSeg(TILE * 0.52, '#6a4426', 0, -1);
    rootSeg(TILE * 0.14, 'rgba(190,140,90,0.45)', -2, -5);
    // Bark grain
    ctx.strokeStyle = 'rgba(30,18,8,0.5)';
    ctx.lineWidth = 1;
    for (const [tx, ty] of roots) {
      const [x, y] = wc(tx, ty);
      for (let i = 0; i < 3; i++) {
        const gx = x + (hash(tx, ty, i + 90) - 0.5) * TILE * 0.7;
        const gy = y + (hash(ty, tx, i + 91) - 0.5) * TILE * 0.35;
        ctx.beginPath();
        ctx.moveTo(gx - 4, gy);
        ctx.lineTo(gx + 4, gy + 1);
        ctx.stroke();
      }
    }
  }

  // Pass 4: rocks, one or two irregular stones per tile that overlap
  // into boulder fields.
  for (const [tx, ty] of rocks) {
    const [x, y] = wc(tx, ty);
    const r = hash(tx, ty, seed + 101);
    drawRock(ctx, x + (r - 0.5) * 8, y + (hash(ty, tx, seed + 102) - 0.5) * 8, TILE * (0.6 + r * 0.22), tx * 1000 + ty, hash(tx, ty, seed + 103));
    if (hash(tx, ty, seed + 104) < 0.45) {
      drawRock(ctx, x + (hash(tx, ty, 7) - 0.5) * 22, y + TILE * 0.3, TILE * (0.28 + r * 0.12), tx * 999 + ty * 7, hash(tx, ty, seed + 105));
    }
  }
  ctx.restore();
}
