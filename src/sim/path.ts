// Grid A* pathfinding with octile moves, no corner cutting and line-of-sight smoothing.
import { TILE, isBlocked, type GameMap } from './map';

const SQRT2 = Math.SQRT2;

class MinHeap {
  ids: Int32Array;
  pri: Float32Array;
  size = 0;
  constructor(cap: number) {
    this.ids = new Int32Array(cap);
    this.pri = new Float32Array(cap);
  }
  clear() {
    this.size = 0;
  }
  push(id: number, p: number) {
    if (this.size >= this.ids.length) {
      const ni = new Int32Array(this.ids.length * 2);
      ni.set(this.ids);
      const np = new Float32Array(this.pri.length * 2);
      np.set(this.pri);
      this.ids = ni;
      this.pri = np;
    }
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.pri[parent] <= p) break;
      this.ids[i] = this.ids[parent];
      this.pri[i] = this.pri[parent];
      i = parent;
    }
    this.ids[i] = id;
    this.pri[i] = p;
  }
  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids[--this.size];
    const lastP = this.pri[this.size];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.pri[c + 1] < this.pri[c]) c++;
      if (this.pri[c] >= lastP) break;
      this.ids[i] = this.ids[c];
      this.pri[i] = this.pri[c];
      i = c;
    }
    this.ids[i] = lastId;
    this.pri[i] = lastP;
    return top;
  }
}

export class Pathfinder {
  private g: Float32Array;
  private from: Int32Array;
  private stamp: Uint32Array;
  private closed: Uint32Array;
  private gen = 1;
  private heap: MinHeap;
  expansions = 0;

  constructor(private map: GameMap) {
    const n = map.w * map.h;
    this.g = new Float32Array(n);
    this.from = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heap = new MinHeap(4096);
  }

  /** Nearest walkable tile to (tx, ty) using a ring search. */
  nearestFree(tx: number, ty: number, maxR = 12): [number, number] | null {
    if (!isBlocked(this.map, tx, ty)) return [tx, ty];
    for (let r = 1; r <= maxR; r++) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = tx + dx, y = ty + dy;
          if (!isBlocked(this.map, x, y)) {
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = [x, y];
            }
          }
        }
      if (best) return best;
    }
    return null;
  }

  /**
   * Finds a path in world pixels. Returns flat [x0,y0,x1,y1,...] waypoints (excluding start)
   * or null. If the goal is unreachable the path leads to the closest reachable tile.
   */
  find(sx: number, sy: number, gx: number, gy: number, maxExpand = 7000): number[] | null {
    const m = this.map;
    const w = m.w;
    let stx = Math.floor(sx / TILE), sty = Math.floor(sy / TILE);
    const s0 = this.nearestFree(stx, sty, 3);
    if (!s0) return null;
    [stx, sty] = s0;
    const goal = this.nearestFree(Math.floor(gx / TILE), Math.floor(gy / TILE));
    if (!goal) return null;
    const [gtx, gty] = goal;
    const goalExact = gtx === Math.floor(gx / TILE) && gty === Math.floor(gy / TILE);
    if (stx === gtx && sty === gty) return goalExact ? [gx, gy] : [gtx * TILE + TILE / 2, gty * TILE + TILE / 2];

    this.gen++;
    if (this.gen > 0xfffffff0) {
      this.gen = 1;
      this.stamp.fill(0);
      this.closed.fill(0);
    }
    const gen = this.gen;
    const heap = this.heap;
    heap.clear();
    const start = sty * w + stx;
    const goalI = gty * w + gtx;
    const h = (x: number, y: number) => {
      const dx = Math.abs(x - gtx), dy = Math.abs(y - gty);
      return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
    };
    this.g[start] = 0;
    this.stamp[start] = gen;
    this.from[start] = -1;
    heap.push(start, h(stx, sty));
    let bestI = start;
    let bestH = h(stx, sty);
    let found = false;
    let expanded = 0;
    while (heap.size > 0) {
      const cur = heap.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === goalI) {
        found = true;
        break;
      }
      if (++expanded > maxExpand) break;
      const cx = cur % w, cy = (cur / w) | 0;
      const cg = this.g[cur];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (isBlocked(m, nx, ny)) continue;
          if (dx && dy && (isBlocked(m, cx + dx, cy) || isBlocked(m, cx, cy + dy))) continue;
          const ni = ny * w + nx;
          if (this.closed[ni] === gen) continue;
          const ng = cg + (dx && dy ? SQRT2 : 1);
          if (this.stamp[ni] !== gen || ng < this.g[ni]) {
            this.stamp[ni] = gen;
            this.g[ni] = ng;
            this.from[ni] = cur;
            const hh = h(nx, ny);
            heap.push(ni, ng + hh);
            if (hh < bestH) {
              bestH = hh;
              bestI = ni;
            }
          }
        }
      }
    }
    this.expansions += expanded;
    const end = found ? goalI : bestI;
    const tilesPath: number[] = [];
    let c = end;
    while (c !== -1 && c !== start) {
      tilesPath.push(c);
      c = this.from[c];
    }
    tilesPath.reverse();
    if (tilesPath.length === 0) return null;
    // Smooth with line of sight.
    const pts: number[] = [];
    let anchorX = sx, anchorY = sy;
    for (let i = 0; i < tilesPath.length; i++) {
      const ti = tilesPath[i];
      const nextI = i + 1 < tilesPath.length ? tilesPath[i + 1] : -1;
      if (nextI !== -1) {
        const nx = (nextI % w) * TILE + TILE / 2, ny = ((nextI / w) | 0) * TILE + TILE / 2;
        if (this.lineOfSight(anchorX, anchorY, nx, ny)) continue;
      }
      const px = (ti % w) * TILE + TILE / 2, py = ((ti / w) | 0) * TILE + TILE / 2;
      pts.push(px, py);
      anchorX = px;
      anchorY = py;
    }
    if (found && goalExact) {
      pts[pts.length - 2] = gx;
      pts[pts.length - 1] = gy;
    }
    return pts;
  }

  /** Conservative line-of-sight check sampling along the segment with a body margin. */
  lineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(dist / (TILE / 4));
    const nx = (by - ay) / (dist || 1), ny = -(bx - ax) / (dist || 1);
    const margin = 9;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (isBlocked(this.map, Math.floor((x + nx * margin) / TILE), Math.floor((y + ny * margin) / TILE))) return false;
      if (isBlocked(this.map, Math.floor((x - nx * margin) / TILE), Math.floor((y - ny * margin) / TILE))) return false;
    }
    return true;
  }
}
