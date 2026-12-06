import { createRng } from './rng.js';
import { TILE } from './content.js';

export const MAP_W = 44;
export const MAP_H = 36;

export const REGION_ID = { bloodstream: 0, brain: 1, liver: 2, muscle: 3 };
const REGION_BY_ID = ['bloodstream', 'brain', 'liver', 'muscle'];

export function regionAt(x, y) {
  if (y < 12) return 'brain';
  if (x < 18 && y >= 14 && y < 30) return 'liver';
  if (x > 32 && y >= 14 && y < 30) return 'muscle';
  return 'bloodstream';
}

// The starting district is hand-authored so the tutorial always has a valid opening.
export const START = {
  citadel: { x: 16, y: 4 },
  habitat: { x: 19, y: 20 },
  mito: { x: 22, y: 21 },
  pump: { x: 25, y: 21 },
  vent: { x: 31, y: 21 },
  pipeRow: { y: 22, from: 20, to: 31 },
};

export function generateMap(seed) {
  const rng = createRng(seed);
  const tiles = new Uint8Array(MAP_W * MAP_H).fill(TILE.TISSUE);

  const set = (x, y, t) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return;
    tiles[y * MAP_W + x] = t;
  };

  // Central blood highways.
  for (let x = 0; x < MAP_W; x++) set(x, 26, TILE.VESSEL);
  for (let y = 0; y < MAP_H; y++) set(22, y, TILE.VESSEL);

  // Bronchial trunk and lateral branches (oxygen country).
  for (let y = 1; y <= 21; y++) set(31, y, TILE.AIRWAY);
  for (let x = 25; x <= 39; x++) set(x, 4, TILE.AIRWAY);
  for (let x = 27; x <= 37; x++) set(x, 9, TILE.AIRWAY);
  for (let y = 4; y <= 9; y++) set(37, y, TILE.AIRWAY);

  // Guaranteed capillary at the starting pump, plus a ring of accessible taps.
  set(25, 20, TILE.CAPILLARY);
  set(25, 21, TILE.CAPILLARY);
  const fixedCaps = [
    [14, 12], [14, 13], [14, 14], [13, 15], [12, 16],
    [35, 12], [36, 13], [36, 14], [37, 15],
    [9, 27], [10, 27], [11, 28], [12, 28],
    [24, 31], [25, 31], [26, 32], [20, 32], [19, 31],
    [38, 27], [39, 27], [39, 28],
  ];
  for (const [x, y] of fixedCaps) set(x, y, TILE.CAPILLARY);

  // Capillary runs crawling out of the highways.
  for (let i = 0; i < 9; i++) {
    let x = rng.int(6, MAP_W - 6);
    let y = rng.pick([26, 26, 22]);
    if (rng.next() < 0.5) x = rng.pick([22, 22]);
    const len = rng.int(4, 9);
    const tx = rng.int(-1, 1);
    const ty = rng.int(-1, 1);
    for (let k = 0; k < len; k++) {
      const nx = Math.max(1, Math.min(MAP_W - 2, x + Math.round(tx * k * 0.8)));
      const ny = Math.max(1, Math.min(MAP_H - 2, y + Math.round(ty * k * 0.8)));
      if (tiles[ny * MAP_W + nx] === TILE.TISSUE) set(nx, ny, TILE.CAPILLARY);
    }
  }

  // Calcified scar blobs, kept away from the starting district and the trunk lines.
  const blobs = 7;
  for (let i = 0; i < blobs; i++) {
    const cx = rng.int(3, MAP_W - 4);
    const cy = rng.int(3, MAP_H - 4);
    if (cy > 17 && cy < 25 && cx > 16 && cx < 34) continue;
    if (Math.abs(cx - 31) < 2 || Math.abs(cy - 26) < 2 || Math.abs(cx - 22) < 2) continue;
    const r = rng.range(1.1, 2.4);
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r) set(x, y, TILE.CALCIFIED);
      }
    }
  }

  // Force the tutorial district: clean tissue, no scars.
  for (let y = 18; y <= 24; y++) {
    for (let x = 17; x <= 33; x++) {
      set(x, y, TILE.TISSUE);
    }
  }
  for (let x = 20; x <= 31; x++) set(x, 22, TILE.TISSUE);
  set(25, 20, TILE.CAPILLARY);
  set(25, 21, TILE.CAPILLARY);
  for (let y = 1; y <= 21; y++) set(31, y, TILE.AIRWAY);
  for (let x = 0; x < MAP_W; x++) set(x, 26, TILE.VESSEL);
  for (let y = 0; y < MAP_H; y++) set(22, y, TILE.VESSEL);

  const region = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      region[y * MAP_W + x] = REGION_ID[regionAt(x, y)];
    }
  }

  return { seed, w: MAP_W, h: MAP_H, tiles, region };
}

export function regionName(id) {
  return REGION_BY_ID[id] || 'bloodstream';
}
