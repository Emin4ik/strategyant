// Uniform-grid spatial hash for fast neighbour and target queries.
import type { Unit } from './types';

export class SpatialHash {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  private heads: Int32Array;
  private next: Int32Array;
  private items: Unit[] = [];

  constructor(worldW: number, worldH: number, cell = 64) {
    this.cell = cell;
    this.cols = Math.ceil(worldW / cell) + 1;
    this.rows = Math.ceil(worldH / cell) + 1;
    this.heads = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(1024);
  }

  rebuild(units: Unit[]): void {
    this.heads.fill(-1);
    if (this.next.length < units.length) this.next = new Int32Array(units.length * 2);
    this.items = units;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.dead) continue;
      const c = this.cellIndex(u.x, u.y);
      this.next[i] = this.heads[c];
      this.heads[c] = i;
    }
  }

  private cellIndex(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cell)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cell)));
    return cy * this.cols + cx;
  }

  /** Calls fn for every unit whose centre is within r of (x, y). Return true from fn to stop early. */
  query(x: number, y: number, r: number, fn: (u: Unit) => boolean | void): void {
    const x0 = Math.max(0, Math.floor((x - r) / this.cell));
    const x1 = Math.min(this.cols - 1, Math.floor((x + r) / this.cell));
    const y0 = Math.max(0, Math.floor((y - r) / this.cell));
    const y1 = Math.min(this.rows - 1, Math.floor((y + r) / this.cell));
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        let i = this.heads[cy * this.cols + cx];
        while (i !== -1) {
          const u = this.items[i];
          const dx = u.x - x, dy = u.y - y;
          if (!u.dead && dx * dx + dy * dy <= r2) {
            if (fn(u) === true) return;
          }
          i = this.next[i];
        }
      }
    }
  }
}
