import { TICKS_PER_DAY, HOST_TRAITS, TECH } from './content.js';
import { newStateFromSeed, placeBuilding, removeBuilding, recomputeDerived, pushLog, setHost, dayOf } from './state.js';
import { step } from './sim.js';
import { hashSeed } from './rng.js';

/**
 * A replay is the seed, the host profile and the ordered list of player
 * commands. The simulation is deterministic, so rebuilding from those three
 * values reproduces the colony exactly.
 */
export function makeReplay(state) {
  return {
    kind: 'sokeri-replay',
    version: 1,
    seed: state.seed,
    seedLabel: state.seedLabel || String(state.seed),
    host: state.host?.id || 'balanced',
    endTick: state.tick,
    day: dayOf(state),
    actions: (state.actions || []).slice(),
  };
}

export function makeSaveFile(state, serialize) {
  return {
    kind: 'sokeri-save',
    exported: new Date().toISOString(),
    state: serialize(state),
    replay: makeReplay(state),
  };
}

function resolveSeed(file) {
  if (Number.isFinite(file.seed)) return file.seed;
  if (file.seedLabel) return hashSeed(String(file.seedLabel));
  throw new Error('Replay has no seed.');
}

export function applyReplayAction(state, a) {
  switch (a.t) {
    case 'place': {
      const r = placeBuilding(state, a.id, a.x, a.y, { record: true });
      return r.ok;
    }
    case 'remove': {
      const b = state.buildings.find((x) => x.x === a.x && x.y === a.y);
      if (!b) return false;
      removeBuilding(state, b.uid, { record: true });
      return true;
    }
    case 'unpipe': {
      const i = a.y * state.map.w + a.x;
      if (!state.pipes[i]) return false;
      delete state.pipes[i];
      state.netDirty = true;
      return true;
    }
    case 'toggle': {
      const b = state.buildings.find((x) => x.x === a.x && x.y === a.y);
      if (!b) return false;
      b.on = !b.on;
      state.netDirty = true;
      return true;
    }
    case 'tech': {
      const t = TECH[a.id];
      if (!t || state.techs.includes(a.id)) return false;
      if (t.req.some((r) => !state.techs.includes(r))) return false;
      if (state.colony.research < t.cost) return false;
      state.colony.research -= t.cost;
      state.techs.push(a.id);
      recomputeDerived(state);
      state.netDirty = true;
      return true;
    }
    default:
      return false;
  }
}

/**
 * Rebuild the colony described by a replay, stepping the simulation so that
 * every command lands on the tick it was issued.
 */
export function rebuildReplay(file, opts = {}) {
  const seed = resolveSeed(file);
  const state = newStateFromSeed(seed, { trait: file.host, label: file.seedLabel });
  if (file.host && file.host !== (state.host?.id || 'balanced')) setHost(state, file.host);
  state.recordActions = false;
  state.replaying = true;

  const actions = (file.actions || []).slice().sort((a, b) => (a.tick || 0) - (b.tick || 0));
  let applied = 0;
  let skipped = 0;
  for (const a of actions) {
    const target = Math.min(a.tick || 0, opts.maxTicks || Infinity);
    while (state.tick < target && !state.gameOver) step(state);
    if (state.gameOver) break;
    if (applyReplayAction(state, a)) applied++;
    else skipped++;
  }
  const end = Math.min(file.endTick || 0, opts.maxTicks || Infinity);
  while (state.tick < end && !state.gameOver) step(state);

  state.replaying = false;
  state.recordActions = true;
  state.actions = actions.map((a) => ({ ...a }));
  state.seedLabel = file.seedLabel || String(seed);
  pushLog(state, `Replay rebuilt: ${applied} commands applied${skipped ? `, ${skipped} could not be reproduced` : ''}.`, 'system');
  return { state, applied, skipped, day: dayOf(state) };
}

export function describeReplay(file) {
  const actions = file.actions || [];
  const host = HOST_TRAITS[file.host]?.name || 'Balanced';
  return {
    seed: file.seedLabel || String(file.seed),
    host,
    day: file.day || Math.floor((file.endTick || 0) / TICKS_PER_DAY) + 1,
    commands: actions.length,
  };
}
