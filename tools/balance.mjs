// Headless balance sweep for SokeriColony.
//
// Plays the real simulation with a deterministic scripted administration over
// several seeds and every host profile, then reports survival, pace and the
// first resource that broke. The policy only uses public core helpers, so the
// numbers describe the game a player actually gets.
//
// usage: node tools/balance.mjs [--seeds N] [--days N] [--profile id] [--json]

import {
  newStateFromSeed, placeBuilding, canPlace, tileAt, buildingAt, recomputeDerived, costOf,
} from '../game/js/core/state.js';
import { step } from '../game/js/core/sim.js';
import { TILE, TECHS, STRUCTURE, TICKS_PER_DAY } from '../game/js/core/content.js';
import { START } from '../game/js/core/mapgen.js';

const DAY_SECONDS = 40;
const TICKS_PER_SECOND = 10;
const PERSIST_TICKS = 30 * TICKS_PER_SECOND;
const PROFILES = ['balanced', 'athlete', 'diabetic', 'convalescent'];
const PROFILE_LABEL = {
  balanced: 'balanced',
  athlete: 'athlete',
  diabetic: 'insulin-resistant',
  convalescent: 'convalescent',
};

function parseArgs(argv) {
  const args = { seeds: 12, days: 27, profile: null, json: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--seeds') args.seeds = clampInt(argv[++i], 1, 200, 12);
    else if (a === '--days') args.days = clampInt(argv[++i], 1, 40, 27);
    else if (a === '--profile') args.profile = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('usage: node tools/balance.mjs [--seeds N] [--days N] [--profile balanced|athlete|diabetic|convalescent] [--json]');
      process.exit(0);
    }
  }
  if (args.profile && !PROFILES.includes(args.profile)) {
    console.error(`Unknown profile "${args.profile}". Use one of: ${PROFILES.join(', ')}`);
    process.exit(2);
  }
  return args;
}

function clampInt(raw, lo, hi, fallback) {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

/* --------------------------------------------------------------- policy ---- */

const SPECIAL_TILES = { glucose_pump: TILE.CAPILLARY, alveolar_vent: TILE.AIRWAY };
const PIPE_IDS = new Set(['pipe', 'conduit']);

function compatibleTile(state, id, x, y) {
  return tileAt(state, x, y) === SPECIAL_TILES[id];
}

function buildCandidates() {
  const cells = [];
  for (let y = 1; y < 35; y++) {
    for (let x = 1; x < 43; x++) cells.push({ x, y });
  }
  cells.sort((a, b) => dist2(a, START.habitat) - dist2(b, START.habitat) || a.y - b.y || a.x - b.x);
  return cells;
}

function dist2(a, b) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

// Multi-source Manhattan distance to the pipe network, cached per pipe count.
const distCache = new WeakMap();
function pipeDistanceGrid(state) {
  const hit = distCache.get(state);
  const key = Object.keys(state.pipes).length;
  if (hit && hit.key === key) return hit.grid;
  const W = state.map.w;
  const H = state.map.h;
  const grid = new Int16Array(W * H).fill(9999);
  const queue = [];
  for (const k of Object.keys(state.pipes)) {
    const i = Number(k);
    grid[i] = 0;
    queue.push(i);
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % W;
    const y = (i - x) / W;
    const d = grid[i] + 1;
    if (x > 0 && grid[i - 1] > d) { grid[i - 1] = d; queue.push(i - 1); }
    if (x < W - 1 && grid[i + 1] > d) { grid[i + 1] = d; queue.push(i + 1); }
    if (y > 0 && grid[i - W] > d) { grid[i - W] = d; queue.push(i - W); }
    if (y < H - 1 && grid[i + W] > d) { grid[i + W] = d; queue.push(i + W); }
  }
  distCache.set(state, { key, grid });
  return grid;
}

function nearestPipeDistance(state, x, y) {
  if (x < 0 || y < 0 || x >= state.map.w || y >= state.map.h) return Infinity;
  return pipeDistanceGrid(state)[y * state.map.w + x];
}

function passable(state, x, y) {
  const t = tileAt(state, x, y);
  if (t < 0 || t === TILE.AIRWAY || t === TILE.CALCIFIED) return false;
  return !buildingAt(state, x, y);
}

function connectToNetwork(state, b) {
  const def = STRUCTURE[b.id] || { w: 1, h: 1 };
  const w = def.w;
  const h = def.h;
  const ring = [];
  for (let x = b.x - 1; x <= b.x + w; x++) {
    for (let y = b.y - 1; y <= b.y + h; y++) {
      const edge = x === b.x - 1 || x === b.x + w || y === b.y - 1 || y === b.y + h;
      if (!edge) continue;
      const i = y * state.map.w + x;
      if (state.pipes[i]) return true;
      if (passable(state, x, y)) ring.push({ x, y, i });
    }
  }
  if (!ring.length) return false;

  const W = state.map.w;
  const H = state.map.h;
  const prev = new Map();
  const seen = new Set();
  const queue = [];
  for (const c of ring) {
    seen.add(c.i);
    queue.push(c.i);
    prev.set(c.i, -1);
  }
  let goal = -1;
  for (let head = 0; head < queue.length && head < 900; head++) {
    const i = queue[head];
    if (state.pipes[i]) { goal = i; break; }
    const x = i % W;
    const y = (i - x) / W;
    const tryCell = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
      const ni = ny * W + nx;
      if (seen.has(ni)) return;
      if (!state.pipes[ni] && !passable(state, nx, ny)) return;
      seen.add(ni);
      prev.set(ni, i);
      queue.push(ni);
    };
    tryCell(x + 1, y);
    tryCell(x - 1, y);
    tryCell(x, y + 1);
    tryCell(x, y - 1);
  }
  if (goal < 0) return false;

  const path = [];
  for (let i = prev.get(goal); i !== undefined && i !== -1; i = prev.get(i)) path.push(i);
  path.reverse();
  for (const i of path) {
    const x = i % W;
    const y = (i - x) / W;
    const r = placeBuilding(state, 'pipe', x, y);
    if (!r.ok) return false;
  }
  return true;
}

function tryPlace(state, id, candidates, opts = {}) {
  const price = costOf(state, id);
  if (state.colony.proteinBank < (price.protein || 0)) return false;
  if ((price.atp || 0) > 0 && state.stock.atp < price.atp) return false;
  for (const c of candidates) {
    if (opts.special && !compatibleTile(state, id, c.x, c.y)) continue;
    const check = canPlace(state, id, c.x, c.y);
    if (!check.ok) continue;
    if (nearestPipeDistance(state, c.x, c.y) > (opts.maxPipeDistance ?? 14)) continue;
    const r = placeBuilding(state, id, c.x, c.y);
    if (!r.ok) continue;
    connectToNetwork(state, { x: c.x, y: c.y, id });
    return true;
  }
  return false;
}

function buyTech(state) {
  const available = TECHS
    .filter((t) => !state.techs.includes(t.id)
      && t.req.every((r) => state.techs.includes(r))
      && state.colony.research >= t.cost)
    .sort((a, b) => a.cost - b.cost);
  const t = available[0];
  if (!t) return false;
  state.colony.research -= t.cost;
  state.techs.push(t.id);
  recomputeDerived(state);
  return true;
}

function count(state, id) {
  return state.buildingCounts[id] || 0;
}

function policy(state, candidates) {
  const day = Math.floor(state.tick / TICKS_PER_DAY) + 1;
  if (state.tick % 100 === 0) buyTech(state);
  if (state.tick % 40 !== 0) return;

  const protein = state.colony.proteinBank;
  const research = state.colony.research;
  const hasTech = (id) => state.techs.includes(id);
  const placeSpecial = (id) => tryPlace(state, id, candidates, { special: true });
  const placeAny = (id, maxPipeDistance = 14) => tryPlace(state, id, candidates, { maxPipeDistance });

  // Intake first: the colony cannot grow without new pumps and vents.
  if (count(state, 'glucose_pump') < 2 + Math.floor(day / 6) && protein >= 16 && placeSpecial('glucose_pump')) return;
  if (count(state, 'alveolar_vent') < 2 + Math.floor(day / 7) && protein >= 16 && placeSpecial('alveolar_vent')) return;

  // Waste pressure kills late runs: vent before adding more generation.
  if (state.stock.lactate > 55 && count(state, 'waste_vent') < 2 + Math.floor(day / 5) && protein >= 22) {
    if (placeAny('waste_vent', 16)) return;
  }

  // Power and protein: keep ATP ratio and the construction bank alive.
  if ((state.atpRatio < 0.94 || count(state, 'mitochondrion') < 2 + Math.floor(day / 3)) && protein >= 26 && placeAny('mitochondrion')) return;
  if (protein < 80 && count(state, 'muscle_plant') < 2 + Math.floor(day / 9) && protein >= 48 && placeAny('muscle_plant', 18)) return;
  if (day >= 5 && state.stock.glucose > 60 && count(state, 'glycogen_depot') < 1 + Math.floor(day / 9) && protein >= 56 && placeAny('glycogen_depot', 18)) return;
  if (hasTech('glycogen_dense') && day >= 8 && count(state, 'enzyme_refinery') < 1 + Math.floor(day / 10) && protein >= 60 && placeAny('enzyme_refinery', 18)) return;

  // Housing: keep population headroom, but do not overbuild upkeep.
  if (state.popCap - state.colony.pop < 4 && count(state, 'habitat') < 2 + Math.floor(day / 5) && protein >= 42 && placeAny('habitat')) return;

  // Crisis counterplay as technology unlocks.
  if (hasTech('sensor_grid') && count(state, 'sensor_tower') < 1 + Math.floor(day / 8) && protein >= 52 && placeAny('sensor_tower', 18)) return;
  if (hasTech('ketogenesis') && state.o2Ratio < 0.8 && count(state, 'ketone_generator') < 1 + Math.floor(day / 8) && protein >= 72) {
    if (placeAny('ketone_generator', 18)) return;
  }
  if (hasTech('immune_protocol') && day >= 16 && count(state, 'immune_barracks') < 1 && protein >= 62 && placeAny('immune_barracks', 18)) return;
  if (hasTech('repair_nexus') && state.colony.viability < 92 && count(state, 'repair_nexus') < 1 && protein >= 68 && placeAny('repair_nexus', 18)) return;

  // Research economy only when the colony is healthy and has slack protein.
  if (state.colony.viability > 85 && hasTech('sensor_grid') && research < 400 && protein >= 110 && count(state, 'signal_array') < 2 && placeAny('signal_array', 18)) return;
  if (state.colony.viability > 85 && hasTech('cellular_division') && protein >= 110 && count(state, 'stem_vat') < 1 && placeAny('stem_vat', 18)) return;
}

/* ---------------------------------------------------------------- harness -- */

function runOne(seed, profile, days) {
  const state = newStateFromSeed(seed, { trait: profile });
  const candidates = buildCandidates();
  const limit = days * TICKS_PER_DAY;
  const first = { atp: null, oxygen: null, lactate: null, protein: null };
  const streak = { atp: 0, oxygen: 0, lactate: 0, protein: 0 };
  let minViability = state.colony.viability;

  while (state.tick < limit && !state.gameOver) {
    policy(state, candidates);
    step(state);
    minViability = Math.min(minViability, state.colony.viability);

    const day = Math.floor(state.tick / TICKS_PER_DAY) + 1;
    track('atp', state.atpRatio < 0.9, day);
    track('oxygen', state.o2Ratio < 0.6, day);
    track('lactate', state.stock.lactate > 90, day);
    track('protein', state.colony.proteinBank < 20, day);
  }

  function track(key, bad, day) {
    if (!bad) { streak[key] = 0; return; }
    streak[key] += 1;
    if (streak[key] >= PERSIST_TICKS && first[key] === null) first[key] = day;
  }

  const outcome = state.victory ? 'victory' : state.gameOver ? 'defeat' : 'timeout';
  const causes = Object.entries(first)
    .filter(([, day]) => day !== null)
    .sort((a, b) => a[1] - b[1])
    .map(([k]) => k);

  return {
    seed,
    profile,
    outcome,
    day: state.victory ? 27 : Math.min(days, Math.floor(state.tick / TICKS_PER_DAY) + 1),
    viability: round(state.colony.viability, 1),
    minViability: round(minViability, 1),
    peakPop: round(state.stats.peakPop, 1),
    built: state.stats.built,
    crisesSeen: state.stats.crisesSeen,
    firstFailure: causes[0] || null,
    firstFailureDay: causes.length ? first[causes[0]] : null,
    finalStock: {
      atp: round(state.stock.atp, 1),
      glucose: round(state.stock.glucose, 1),
      oxygen: round(state.stock.oxygen, 1),
      lactate: round(state.stock.lactate, 1),
      protein: round(state.stock.protein, 1),
    },
  };
}

function round(n, d) {
  if (!Number.isFinite(n)) return 0;
  const k = 10 ** d;
  return Math.round(n * k) / k;
}

function median(values) {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(p * (s.length - 1))))];
}

function summarize(runs) {
  const profiles = {};
  for (const profile of PROFILES) {
    const set = runs.filter((r) => r.profile === profile);
    if (!set.length) continue;
    profiles[profile] = {
      runs: set.length,
      survived: set.filter((r) => r.outcome === 'victory').length,
      survivalRate: round(set.filter((r) => r.outcome === 'victory').length / set.length, 2),
      medianDay: round(median(set.map((r) => r.day)), 1),
      p10Viability: round(percentile(set.map((r) => r.viability), 0.1), 1),
      medianBuilt: round(median(set.map((r) => r.built)), 0),
      defeats: set.filter((r) => r.outcome === 'defeat').length,
      timeouts: set.filter((r) => r.outcome === 'timeout').length,
      worstCause: worstCause(set),
    };
  }
  const causeCounts = {};
  for (const r of runs) if (r.firstFailure) causeCounts[r.firstFailure] = (causeCounts[r.firstFailure] || 0) + 1;
  const broken = runs.some((r) => !Number.isFinite(r.viability) || !Number.isFinite(r.minViability));
  const balanced = profiles.balanced;
  const pass = !broken && (!balanced || balanced.survivalRate >= 0.25);
  return { profiles, causeCounts, broken, pass };
}

function worstCause(set) {
  const counts = {};
  for (const r of set) if (r.firstFailure) counts[r.firstFailure] = (counts[r.firstFailure] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return top ? `${top[0]} (${top[1]})` : 'none';
}

function printReport(args, runs, summary) {
  console.log(`SokeriColony balance sweep — ${args.seeds} seeds × ${args.days} days × ${args.profile ? 1 : PROFILES.length} profile(s)`);
  console.log('');
  const head = 'profile'.padEnd(18) + 'runs'.padStart(5) + 'won'.padStart(5) + 'defeat'.padStart(7) + 'timeout'.padStart(8)
    + 'medDay'.padStart(8) + 'p10Via'.padStart(8) + 'medBuilt'.padStart(9) + '  top cause';
  console.log(head);
  for (const [profile, s] of Object.entries(summary.profiles)) {
    console.log(
      PROFILE_LABEL[profile].padEnd(18)
      + String(s.runs).padStart(5)
      + String(s.survived).padStart(5)
      + String(s.defeats).padStart(7)
      + String(s.timeouts).padStart(8)
      + String(s.medianDay).padStart(8)
      + String(s.p10Viability).padStart(8)
      + String(s.medianBuilt).padStart(9)
      + `  ${s.worstCause}`,
    );
  }
  const causes = Object.entries(summary.causeCounts).sort((a, b) => b[1] - a[1]);
  console.log('');
  console.log('First persistent failure (30 s below threshold), pooled:');
  console.log(causes.length ? '  ' + causes.map(([k, n]) => `${k} ×${n}`).join(' · ') : '  none');
  const slowest = runs.slice().sort((a, b) => a.day - b.day)[0];
  if (slowest) console.log(`Earliest end: ${slowest.outcome} on day ${slowest.day} (${slowest.profile}, seed ${slowest.seed}).`);
  console.log(summary.broken ? 'WARN — non-finite values reached a run.' : summary.pass ? 'PASS — the sweep completed with usable survival data.' : 'WARN — balanced survival is below 25%.');
}

const args = parseArgs(process.argv);
const profiles = args.profile ? [args.profile] : PROFILES;
const runs = [];
for (let i = 0; i < args.seeds; i++) {
  const seed = 20260214 + i * 104729;
  for (const profile of profiles) runs.push(runOne(seed, profile, args.days));
}
const summary = summarize(runs);

if (args.json) {
  console.log(JSON.stringify({ config: args, summary, runs }, null, 0));
} else {
  printReport(args, runs, summary);
}
