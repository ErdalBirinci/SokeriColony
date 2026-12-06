// Pure blueprint transforms and share codes. No DOM, no simulation state.
import { STRUCTURE } from './content.js';

const PREFIX = 'SCB1.';
const MAX_SIDE = 64;

function clonePieces(list) {
  return list.map((p) => ({ ...p }));
}

/** Rotate a blueprint a quarter turn. dir > 0 is clockwise. */
export function rotateBlueprint(bp, dir = 1) {
  if (!bp) return null;
  const w = bp.w;
  const h = bp.h;
  const mapPoint = (dx, dy) => (dir > 0 ? { dx: h - 1 - dy, dy: dx } : { dx: dy, dy: w - 1 - dx });
  return {
    w: h,
    h: w,
    pipes: clonePieces(bp.pipes || []).map((p) => ({ ...p, ...mapPoint(p.dx, p.dy) })),
    buildings: clonePieces(bp.buildings || []).map((b) => ({ ...b, ...mapPoint(b.dx, b.dy) })),
  };
}

/** Mirror a blueprint across its vertical axis. */
export function mirrorBlueprint(bp) {
  if (!bp) return null;
  const w = bp.w;
  return {
    w,
    h: bp.h,
    pipes: clonePieces(bp.pipes || []).map((p) => ({ ...p, dx: w - 1 - p.dx })),
    buildings: clonePieces(bp.buildings || []).map((b) => ({ ...b, dx: w - 1 - b.dx })),
  };
}

export function blueprintPieces(bp) {
  return (bp?.pipes?.length || 0) + (bp?.buildings?.length || 0);
}

export function describeBlueprint(bp) {
  if (!bp) return 'No layout copied';
  return `${bp.w}×${bp.h} · ${bp.pipes.length} pipes · ${bp.buildings.length} structures`;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Serialise a layout to a short, copy-pasteable code. */
export function encodeBlueprint(bp) {
  if (!bp) throw new Error('Nothing to encode');
  const payload = {
    v: 1,
    w: bp.w,
    h: bp.h,
    p: (bp.pipes || []).map((p) => [p.dx, p.dy, p.conduit ? 1 : 0]),
    b: (bp.buildings || []).map((b) => [b.id, b.dx, b.dy]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return PREFIX + bytesToBase64(bytes);
}

/** Decode and validate a share code. Throws a readable error on bad input. */
export function decodeBlueprint(code) {
  if (typeof code !== 'string') throw new Error('Paste a layout code first.');
  let text = code.trim();
  if (!text) throw new Error('Paste a layout code first.');
  if (text.startsWith(PREFIX)) text = text.slice(PREFIX.length);
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(base64ToBytes(text)));
  } catch {
    throw new Error('That is not a SokeriColony layout code.');
  }
  const w = Number(data?.w);
  const h = Number(data?.h);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE) {
    throw new Error('Layout size is invalid.');
  }
  const inside = (dx, dy) => Number.isInteger(dx) && Number.isInteger(dy) && dx >= 0 && dy >= 0 && dx < w && dy < h;
  const pipes = [];
  for (const row of Array.isArray(data.p) ? data.p : []) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const [dx, dy, conduit] = row;
    if (!inside(dx, dy)) throw new Error('A pipe sits outside the layout.');
    pipes.push({ dx, dy, conduit: !!conduit });
    if (pipes.length > 512) throw new Error('Layout has too many pipes.');
  }
  const buildings = [];
  for (const row of Array.isArray(data.b) ? data.b : []) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const [id, dx, dy] = row;
    if (!STRUCTURE[id]) throw new Error(`Unknown structure in layout: ${id}`);
    if (!inside(dx, dy)) throw new Error('A structure sits outside the layout.');
    buildings.push({ id, dx, dy });
    if (buildings.length > 256) throw new Error('Layout has too many structures.');
  }
  if (!pipes.length && !buildings.length) throw new Error('Layout is empty.');
  return { w, h, pipes, buildings };
}
