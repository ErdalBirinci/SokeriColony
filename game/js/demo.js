import { TILE, TECH, STRUCTURE } from './core/content.js';
import { addPipe, buildingAt, canPlace, placeBuilding, recomputeDerived, tileAt } from './core/state.js';
import { simulate } from './core/sim.js';

// Builds a lived-in colony for screenshots and the ?demo=1 route.
export function buildDemo(state, ticks = 5200) {
  state.techs = Object.keys(TECH);
  recomputeDerived(state);

  // Pick a sensible spot for a structure: valid, inside its district, near a target.
  const spot = (id, preferRegion, tx, ty) => {
    const def = STRUCTURE[id];
    let best = null;
    let bestScore = Infinity;
    for (let y = 2; y < state.map.h - def.h - 2; y++) {
      for (let x = 2; x < state.map.w - def.w - 2; x++) {
        const cx = x + def.w / 2;
        const cy = y + def.h / 2;
        if (preferRegion) {
          const reg = ['bloodstream', 'brain', 'liver', 'muscle'][state.map.region[Math.floor(cy) * state.map.w + Math.floor(cx)]];
          if (reg !== preferRegion) continue;
        }
        if (!canPlace(state, id, x, y).ok) continue;
        const score = Math.hypot(cx - tx, cy - ty);
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    return best;
  };

  // Connect a structure footprint to the nearest pipe by laying a path.
  const connect = (b) => {
    const def = STRUCTURE[b.id];
    const starts = [];
    for (let x = b.x; x < b.x + def.w; x++) {
      for (const y of [b.y - 1, b.y + def.h]) {
        if (y >= 0 && y < state.map.h) starts.push({ x, y });
      }
    }
    for (let y = b.y; y < b.y + def.h; y++) {
      for (const x of [b.x - 1, b.x + def.w]) {
        if (x >= 0 && x < state.map.w) starts.push({ x, y });
      }
    }
    const W = state.map.w;
    const H = state.map.h;
    const prev = new Int32Array(W * H).fill(-2);
    const queue = [];
    for (const s of starts) {
      const i = s.y * W + s.x;
      if (state.pipes[i] || tileAt(state, s.x, s.y) === TILE.CALCIFIED || tileAt(state, s.x, s.y) === TILE.AIRWAY) continue;
      if (prev[i] !== -2) continue;
      prev[i] = -1;
      queue.push(i);
    }
    let found = -1;
    for (let head = 0; head < queue.length && found < 0; head++) {
      const i = queue[head];
      if (state.pipes[i]) {
        found = i;
        break;
      }
      const x = i % W;
      const y = (i - x) / W;
      const nexts = [];
      if (x > 0) nexts.push(i - 1);
      if (x < W - 1) nexts.push(i + 1);
      if (y > 0) nexts.push(i - W);
      if (y < H - 1) nexts.push(i + W);
      for (const n of nexts) {
        if (prev[n] !== -2) continue;
        if (state.pipes[n] === undefined) {
          if (tileAt(state, n % W, Math.floor(n / W)) === TILE.CALCIFIED) continue;
          if (tileAt(state, n % W, Math.floor(n / W)) === TILE.AIRWAY) continue;
          if (buildingAt(state, n % W, Math.floor(n / W))) continue;
        }
        prev[n] = i;
        queue.push(n);
      }
    }
    if (found < 0) return false;
    let cur = found;
    let guard = 0;
    while (cur >= 0 && guard++ < 200) {
      const x = cur % W;
      const y = (cur - x) / W;
      if (!state.pipes[cur]) addPipe(state, x, y, true);
      cur = prev[cur];
    }
    return true;
  };

  const put = (id, region, tx, ty) => {
    const s = spot(id, region, tx, ty);
    if (!s) return null;
    const r = placeBuilding(state, id, s.x, s.y, { free: true });
    if (!r.ok) return null;
    connect(r.building);
    recomputeDerived(state);
    return r.building;
  };

  // Starter district upgrades.
  put('mitochondrion', null, 27, 19);
  put('mitochondrion', null, 18, 19);
  put('signal_array', null, 24, 12);
  put('muscle_plant', 'muscle', 37, 20);
  put('muscle_plant', 'muscle', 37, 25);
  put('glycogen_depot', 'liver', 12, 20);
  put('glycogen_depot', 'liver', 9, 24);
  put('enzyme_refinery', 'liver', 14, 16);
  put('vesicle_silo', null, 28, 18);
  put('insulin_gate', null, 24, 20);
  put('habitat', null, 26, 24);
  put('habitat', null, 19, 25);
  put('waste_vent', null, 28, 26);
  put('waste_vent', null, 18, 26);
  put('sensor_tower', null, 22, 16);
  put('stem_vat', null, 22, 28);
  put('ketone_generator', 'muscle', 36, 15);
  put('adipose_tap', null, 33, 19);
  put('repair_nexus', null, 27, 11);
  put('immune_barracks', null, 17, 11);
  put('lactate_fermenter', 'liver', 7, 18);
  put('glucose_pump', null, 14, 12);
  put('glucose_pump', null, 36, 13);
  put('alveolar_vent', null, 35, 9);
  put('alveolar_vent', null, 29, 4);

  simulate(state, ticks);
  return state;
}
