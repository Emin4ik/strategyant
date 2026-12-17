import { BUILDINGS, FACTIONS, RESEARCH, isCreature, unitDef } from '../sim/data';
import { drawAnt, drawBuilding, drawCreature, type Palette } from '../render/art';

const cache = new Map<string, string>();

function canvasURL(size: number, paint: (ctx: CanvasRenderingContext2D) => void): string {
  if (typeof document === 'undefined') return '';
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    paint(ctx);
    return c.toDataURL();
  } catch {
    return '';
  }
}

export function palFor(faction: string, team: string): Palette {
  const f = FACTIONS[faction] ?? FACTIONS.black;
  return { body: f.body, shade: f.shade, accent: f.accent, team };
}

export function unitIcon(type: string, faction: string, team: string, size = 64): string {
  const key = `u|${type}|${faction}|${team}|${size}`;
  let v = cache.get(key);
  if (v !== undefined) return v;
  v = canvasURL(size, (ctx) => {
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-Math.PI / 2);
    const def = unitDef(type);
    if (isCreature(type)) drawCreature(ctx, def.art, size * 0.8, 0.6, 0);
    else drawAnt(ctx, { art: def.art, size: size * (def.art === 'queen' ? 0.85 : 0.75), phase: 0.6, attack: 0.3, pal: palFor(faction, team) });
  });
  cache.set(key, v);
  return v;
}

export function buildingIcon(type: string, team: string, size = 64): string {
  const key = `b|${type}|${team}|${size}`;
  let v = cache.get(key);
  if (v !== undefined) return v;
  v = canvasURL(size, (ctx) => {
    ctx.translate(size / 2, size / 2 + (BUILDINGS[type]?.attack || type === 'watchtower' ? size * 0.12 : 0));
    drawBuilding(ctx, type, size * 0.36, team, true, 1, 0);
  });
  cache.set(key, v);
  return v;
}

const RESEARCH_GLYPH: Record<string, string> = {
  mandibles: '⚔', exoskeleton: '⛨', swiftLegs: '»', carry: '⇪', eggs: '◉', venom: '☣', queenHealth: '♛', nightVision: '☾',
};

export function researchIcon(id: string, size = 64): string {
  const key = `r|${id}|${size}`;
  let v = cache.get(key);
  if (v !== undefined) return v;
  const cat = RESEARCH[id]?.category ?? 'colony';
  const col = cat === 'military' ? '#c94a32' : cat === 'economy' ? '#c9a25a' : cat === 'biology' ? '#5fae46' : '#9a7ee0';
  v = canvasURL(size, (ctx) => {
    const g = ctx.createRadialGradient(size * 0.4, size * 0.35, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, col);
    g.addColorStop(1, '#1a120a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold ${size * 0.42}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(RESEARCH_GLYPH[id] ?? '?', size / 2, size / 2 + 2);
  });
  cache.set(key, v);
  return v;
}

export function glyphIcon(glyph: string, color: string, size = 64): string {
  const key = `g|${glyph}|${color}|${size}`;
  let v = cache.get(key);
  if (v !== undefined) return v;
  v = canvasURL(size, (ctx) => {
    ctx.fillStyle = color;
    ctx.font = `bold ${size * 0.5}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, size / 2, size / 2 + 2);
  });
  cache.set(key, v);
  return v;
}
