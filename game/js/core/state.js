import { MAP_W, MAP_H, generateMap, START } from './mapgen.js';
import { STRUCTURE, TILE, TICKS_PER_DAY, RESOURCES, HOST_TRAITS, goalsForSeed } from './content.js';
import { portCells, IO } from './io.js';

export const SAVE_VERSION = 5;

export function defaultStats() {
  return {
    peakPop: 6,
    stormsSurvived: 0,
    stableSeconds: 0,
    stableDays: 0,
    built: 0,
    crisesSeen: 0,
    minViability: 100,
    peakViability: 100,
    lowAtpSeconds: 0,
    lowO2Seconds: 0,
    highLactateSeconds: 0,
    crisisSeconds: 0,
  };
}

export function emptyBag() {
  const b = {};
  for (const r of RESOURCES) b[r] = 0;
  return b;
}

export function createState(seed, opts = {}) {
  const map = generateMap(seed);
  const host = HOST_TRAITS[opts.trait] || HOST_TRAITS.balanced;
  const state = {
    version: SAVE_VERSION,
    seed,
    seedLabel: opts.label || String(seed),
    host: { id: host.id },
    goals: goalsForSeed(seed),
    actions: [],
    recordActions: true,
    rngState: seed ^ 0x9e3779b9,
    tick: 0,
    map,
    pipes: {},
    conduits: {},
    buildings: [],
    nextUid: 1,
    defs: STRUCTURE,
    colony: {
      viability: host.viability,
      pop: 6,
      research: 0,
      immunity: 0,
      proteinBank: 160,
      lipidReserve: host.lipids,
      growthCarry: 0,
    },
    techs: [],
    mods: defaultMods(),
    crises: [],
    scheduledEra: -1,
    objectives: {},
    log: [],
    stats: defaultStats(),
    history: [],
    blockedPipes: {},
    floodCells: {},
    stock: emptyBag(),
    atpRatio: 1,
    o2Ratio: 1,
    glucoseRatio: 1,
    efficiency: 1,
    gameOver: false,
    victory: false,
    messages: {},
  };
  recomputeDerived(state);
  placeStarter(state);
  recomputeDerived(state);
  pushLog(state, `Colony administration online. Host profile: ${host.name}.`, 'system');
  return state;
}

export function hostOf(state) {
  return HOST_TRAITS[state.host?.id] || HOST_TRAITS.balanced;
}

export function setHost(state, id) {
  const host = HOST_TRAITS[id] || HOST_TRAITS.balanced;
  state.host = { id: host.id };
  state.colony.viability = Math.min(state.colony.viability, host.viability);
  state.colony.lipidReserve = host.lipids;
  for (const b of state.buildings) {
    if (b.id === 'adipose_tap') b.store.lipids = 0;
  }
  pushLog(state, `Host profile set to ${host.name}.`, 'system');
}

export function recordAction(state, action) {
  if (!state.recordActions || state.replaying) return;
  if (!state.actions) state.actions = [];
  state.actions.push({ ...action, tick: state.tick });
  if (state.actions.length > 4000) state.actions.splice(0, state.actions.length - 4000);
}

export function defaultMods() {
  return {
    mito: 1,
    pipe: 1,
    depotCap: 1,
    growth: 1,
    crisis: 1,
    o2: 1,
    lac: 1,
    immune: 1,
    upkeep: 1,
    popCap: 0,
    intake: 1,
  };
}

function placeStarter(state) {
  const free = (id, x, y) => {
    const b = {
      uid: state.nextUid++,
      id,
      x,
      y,
      on: true,
      store: emptyBag(),
      built: true,
    };
    state.buildings.push(b);
    return b;
  };

  free('brain_citadel', START.citadel.x, START.citadel.y);
  free('mitochondrion', START.mito.x, START.mito.y);
  free('glucose_pump', START.pump.x, START.pump.y);
  free('alveolar_vent', START.vent.x, START.vent.y);
  free('habitat', START.habitat.x, START.habitat.y);

  for (let x = START.pipeRow.from; x <= START.pipeRow.to; x++) {
    addPipe(state, x, START.pipeRow.y, true);
  }
  // The host starts with charged circulation so the opening seconds are not a cliff.
  const charge = (x, res, amount) => {
    const bag = state.pipes[START.pipeRow.y * state.map.w + x];
    if (bag) bag[res] = amount;
  };
  charge(25, 'glucose', 18);
  charge(24, 'glucose', 18);
  charge(23, 'glucose', 18);
  charge(31, 'oxygen', 18);
  charge(30, 'oxygen', 18);
  charge(29, 'oxygen', 18);
  charge(22, 'atp', 22);
  charge(21, 'atp', 22);
  charge(20, 'atp', 22);
}

export function addPipe(state, x, y, free, conduit) {
  const i = y * state.map.w + x;
  if (state.pipes[i]) return false;
  if (tileAt(state, x, y) === TILE.CALCIFIED) return false;
  if (tileAt(state, x, y) === TILE.AIRWAY) return false;
  if (buildingAt(state, x, y)) return false;
  state.pipes[i] = emptyBag();
  state.pipesCount = (state.pipesCount || 0) + 1;
  state.conduits = state.conduits || {};
  if (conduit) state.conduits[i] = 1;
  else delete state.conduits[i];
  state.netDirty = true;
  return true;
}

export function removePipe(state, x, y) {
  const i = y * state.map.w + x;
  if (!state.pipes[i]) return false;
  delete state.pipes[i];
  if (state.conduits) delete state.conduits[i];
  if (state.pipesCount) state.pipesCount -= 1;
  state.netDirty = true;
  return true;
}

export function tileAt(state, x, y) {
  if (x < 0 || y < 0 || x >= state.map.w || y >= state.map.h) return -1;
  return state.map.tiles[y * state.map.w + x];
}

export function regionAtCell(state, x, y) {
  if (x < 0 || y < 0 || x >= state.map.w || y >= state.map.h) return 'bloodstream';
  return ['bloodstream', 'brain', 'liver', 'muscle'][state.map.region[y * state.map.w + x]];
}

export function buildingAt(state, x, y, exceptUid) {
  for (const b of state.buildings) {
    if (b.uid === exceptUid) continue;
    const d = STRUCTURE[b.id];
    if (x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h) return b;
  }
  return null;
}

export function pipeAt(state, x, y) {
  if (x < 0 || y < 0 || x >= state.map.w || y >= state.map.h) return null;
  return state.pipes[y * state.map.w + x] || null;
}

export function canPlace(state, id, x, y) {
  const def = STRUCTURE[id];
  if (!def) return { ok: false, reason: 'Unknown structure' };
  if (state.gameOver) return { ok: false, reason: 'The colony has failed' };
  if (def.tech && !state.techs.includes(def.tech)) return { ok: false, reason: 'Technology not researched' };
  if (def.unique && state.buildings.some((b) => b.id === id)) return { ok: false, reason: 'Only one may exist' };

  for (let yy = y; yy < y + def.h; yy++) {
    for (let xx = x; xx < x + def.w; xx++) {
      if (xx < 0 || yy < 0 || xx >= state.map.w || yy >= state.map.h) return { ok: false, reason: 'Outside the host' };
      const t = tileAt(state, xx, yy);
      if (t === TILE.CALCIFIED) return { ok: false, reason: 'Calcified scar tissue' };
      if (buildingAt(state, xx, yy)) return { ok: false, reason: 'Occupied' };
      if (id === 'pipe' || id === 'conduit') {
        if (t === TILE.AIRWAY) return { ok: false, reason: 'Cannot pipe through an airway' };
        if (state.pipes[yy * state.map.w + xx]) return { ok: false, reason: 'A pipe already runs here' };
      } else if (state.pipes[yy * state.map.w + xx]) {
        return { ok: false, reason: 'A pipe runs through this tile' };
      }
    }
  }

  if (def.tile) {
    let found = false;
    for (let yy = y; yy < y + def.h; yy++) {
      for (let xx = x; xx < x + def.w; xx++) {
        const t = tileAt(state, xx, yy);
        if ((def.tile === 'capillary' && t === TILE.CAPILLARY) || (def.tile === 'airway' && t === TILE.AIRWAY) || (def.tile === 'vessel' && t === TILE.VESSEL)) found = true;
      }
    }
    if (!found) return { ok: false, reason: `Requires a ${def.tile} tile` };
  }
  if (def.region) {
    const cx = x + (def.w - 1) / 2;
    const cy = y + (def.h - 1) / 2;
    const regs = new Set();
    for (let yy = y; yy < y + def.h; yy++) for (let xx = x; xx < x + def.w; xx++) regs.add(regionAtCell(state, xx, yy));
    if (!regs.has(def.region)) return { ok: false, reason: `Must be built in the ${def.region} district` };
  }
  return { ok: true };
}

export function costOf(state, id) {
  const def = STRUCTURE[id];
  const cost = {};
  for (const [k, v] of Object.entries(def.cost || {})) cost[k] = v;
  return cost;
}

export function canAfford(state, id) {
  const cost = costOf(state, id);
  return state.colony.proteinBank >= (cost.protein || 0) && state.stock.atp >= (cost.atp || 0);
}

export function placeBuilding(state, id, x, y, opts = {}) {
  const check = canPlace(state, id, x, y);
  if (!check.ok) return { ok: false, reason: check.reason };
  const def = STRUCTURE[id];
  if (!opts.free) {
    const cost = costOf(state, id);
    if (state.colony.proteinBank < (cost.protein || 0)) return { ok: false, reason: 'Not enough protein' };
    if (state.stock.atp < (cost.atp || 0)) return { ok: false, reason: 'Not enough ATP in circulation' };
    state.colony.proteinBank -= cost.protein || 0;
    if (cost.atp) drainGlobal(state, 'atp', cost.atp);
  }
  if (!opts.record) recordAction(state, { t: 'place', id, x, y });
  if (id === 'pipe' || id === 'conduit') {
    addPipe(state, x, y, true, id === 'conduit');
    state.stats.built += 1;
    recomputeDerived(state);
    return { ok: true, pipe: true };
  }
  const b = {
    uid: state.nextUid++,
    id,
    x,
    y,
    on: true,
    store: emptyBag(),
    built: true,
  };
  state.buildings.push(b);
  state.stats.built += 1;
  recomputeDerived(state);
  return { ok: true, building: b };
}

export function removeBuilding(state, uid, opts = {}) {
  const idx = state.buildings.findIndex((b) => b.uid === uid);
  if (idx < 0) return false;
  const b = state.buildings[idx];
  if (!opts.record) recordAction(state, { t: 'remove', x: b.x, y: b.y, id: b.id });
  state.buildings.splice(idx, 1);
  recomputeDerived(state);
  return true;
}

export function toggleBuilding(state, uid, opts = {}) {
  const b = state.buildings.find((x) => x.uid === uid);
  if (!b) return;
  b.on = !b.on;
  if (!opts.record) recordAction(state, { t: 'toggle', x: b.x, y: b.y });
  state.netDirty = true;
}

// Pull a resource out of circulation, lowest index first, for colony-wide drains.
export function drainGlobal(state, res, amount) {
  let need = amount;
  if (need <= 0) return 0;
  const keys = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  for (const i of keys) {
    const bag = state.pipes[i];
    const take = Math.min(bag[res], need);
    if (take > 0) {
      bag[res] -= take;
      need -= take;
      if (need <= 1e-9) break;
    }
  }
  return amount - need;
}

export function recomputeDerived(state) {
  state.buildingCounts = {};
  for (const b of state.buildings) state.buildingCounts[b.id] = (state.buildingCounts[b.id] || 0) + 1;
  state.pipesCount = Object.keys(state.pipes).length;
  state.conduits = {};
  for (const b of state.buildings) {
    if (b.id !== 'conduit') continue;
    for (let y = b.y; y < b.y + STRUCTURE[b.id].h; y++) {
      for (let x = b.x; x < b.x + STRUCTURE[b.id].w; x++) {
        state.conduits[y * state.map.w + x] = 1;
      }
    }
  }
  recomputeMods(state);
  state.popCap = 6 + 6 * (state.buildingCounts['brain_citadel'] || 0) + 8 * (state.buildingCounts['habitat'] || 0) + state.mods.popCap;
  state.netDirty = true;
}

export function recomputeMods(state) {
  const m = defaultMods();
  const has = (t) => state.techs.includes(t);
  if (has('enzymatic_i')) m.mito *= 1.15;
  if (has('vesicle_transport')) m.pipe *= 1.25;
  if (has('glycogen_dense')) m.depotCap *= 1.6;
  if (has('insulin_sensitivity')) m.crisis *= 0.65;
  if (has('cellular_division')) {
    m.popCap += 6;
    m.growth *= 1.25;
  }
  if (has('aerobic_ii')) {
    m.mito *= 1.25;
    m.o2 *= 0.9;
  }
  if (has('immune_protocol')) {
    m.crisis *= 0.8;
    m.immune *= 1.25;
  }
  if (has('neural_logistics')) {
    m.pipe *= 1.15;
    m.upkeep *= 0.9;
  }
  state.mods = m;
}

export function computeStock(state) {
  const stock = emptyBag();
  for (const key of Object.keys(state.pipes)) {
    const bag = state.pipes[key];
    for (const r of RESOURCES) stock[r] += bag[r];
  }
  for (const b of state.buildings) {
    if (!b.store) continue;
    for (const r of RESOURCES) stock[r] += b.store[r] || 0;
  }
  state.stock = stock;
  return stock;
}

export function pushLog(state, text, kind = 'info') {
  state.log.push({ t: state.tick, text, kind });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
}

export function dayOf(state) {
  return Math.floor(state.tick / TICKS_PER_DAY) + 1;
}

export function serialize(state) {
  const clone = {
    version: SAVE_VERSION,
    seed: state.seed,
    seedLabel: state.seedLabel || String(state.seed),
    host: state.host || { id: 'balanced' },
    goals: state.goals || [],
    actions: (state.actions || []).slice(-600),
    rngState: state.rngState,
    tick: state.tick,
    map: {
      seed: state.map.seed,
      w: state.map.w,
      h: state.map.h,
      tiles: Array.from(state.map.tiles),
      region: Array.from(state.map.region),
    },
    pipes: state.pipes,
    buildings: state.buildings.map((b) => ({
      uid: b.uid, id: b.id, x: b.x, y: b.y, on: b.on, store: b.store,
    })),
    nextUid: state.nextUid,
    colony: state.colony,
    techs: state.techs,
    crises: state.crises,
    scheduledEra: state.scheduledEra,
    objectives: state.objectives,
    log: state.log.slice(-40),
    stats: state.stats,
    history: (state.history || []).slice(-240),
    blockedPipes: state.blockedPipes || {},
    floodCells: state.floodCells || {},
    stock: state.stock,
    gameOver: state.gameOver,
    victory: state.victory,
    messages: state.messages,
  };
  return clone;
}

export function deserialize(data) {
  const map = {
    seed: data.map.seed,
    w: data.map.w,
    h: data.map.h,
    tiles: Uint8Array.from(data.map.tiles),
    region: Uint8Array.from(data.map.region),
  };
  const state = {
    ...data,
    map,
    conduits: {},
    defs: STRUCTURE,
    mods: defaultMods(),
    actions: Array.isArray(data.actions) ? data.actions.slice() : [],
    recordActions: data.recordActions !== false,
    goals: Array.isArray(data.goals) ? data.goals : [],
    host: data.host || { id: 'balanced' },
    netDirty: true,
    stock: emptyBag(),
    atpRatio: 1,
    o2Ratio: 1,
    glucoseRatio: 1,
    efficiency: 1,
    rates: null,
    stats: { ...defaultStats(), ...(data.stats || {}) },
    history: Array.isArray(data.history) ? data.history.slice(-240) : [],
    blockedPipes: data.blockedPipes && typeof data.blockedPipes === 'object' ? data.blockedPipes : {},
    floodCells: data.floodCells && typeof data.floodCells === 'object' ? data.floodCells : {},
  };
  recomputeDerived(state);
  computeStock(state);
  return state;
}

export function newStateFromSeed(seed, opts = {}) {
  const data = serialize(createState(seed, opts));
  const state = deserialize(data);
  return state;
}

export function findBuilding(state, uid) {
  return state.buildings.find((b) => b.uid === uid) || null;
}

export function buildingPorts(state, b) {
  return portCells(state, b);
}

export function ioOf(id) {
  return IO[id] || {};
}

export { MAP_W, MAP_H, START };
