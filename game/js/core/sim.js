import { TICK, TICKS_PER_DAY, AGES, CRISIS_INFO, STRUCTURE, RESOURCES, DAY_SECONDS, goalDef, TILE } from './content.js';
import { IO } from './io.js';
import { emptyBag, computeStock, pushLog, dayOf, hostOf } from './state.js';
import { flowStep, pullFromPorts, pushToPorts, rebuildNetworks, injectGlobal, injectLocal, freeSpace } from './logistics.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createRates() {
  return {
    atpProduced: 0, atpConsumed: 0, glucoseIn: 0, oxygenIn: 0,
    proteinIn: 0, lactateIn: 0, lactateOut: 0, atp: 0,
  };
}

export function step(state) {
  if (state.gameOver) return;
  const dt = TICK;
  state.tick += 1;
  if (!state.rates) state.rates = createRates();
  computeStock(state);

  const eraIndex = eraIndexForDay(dayOf(state));
  state.era = eraIndex;
  if (state.scheduledEra !== eraIndex) scheduleEra(state, eraIndex);
  updateCrises(state);

  const cm = currentCrisisMods(state);
  state.crisisMods = cm;

  const acc = { demand: emptyBag(), got: emptyBag(), produced: emptyBag(), consumed: emptyBag() };
  if (state.netDirty) rebuildNetworks(state);

  const buildings = state.buildings.slice().sort((a, b) => a.uid - b.uid);
  for (const b of buildings) {
    if (!b.on) continue;
    const def = STRUCTURE[b.id];
    if (def.id === 'pipe' || def.id === 'conduit') continue;
    b.stalled = false;

    const upkeep = (def.upkeep || 0) * state.mods.upkeep * cm.upkeep * dt;
    if (upkeep > 0) {
      acc.demand.atp += upkeep;
      const got = pullFromPorts(state, b, 'atp', upkeep);
      acc.got.atp += got;
      acc.consumed.atp += got;
      if (got < upkeep - 1e-6) {
        b.stalled = true;
        continue;
      }
    }

    switch (def.id) {
      case 'glucose_pump':
        runIntake(state, b, 'glucose', 2.4 * cm.intake, dt, acc);
        break;
      case 'alveolar_vent':
        runIntake(state, b, 'oxygen', 2.6 * cm.oxygen, dt, acc);
        break;
      case 'adipose_tap':
        runAdipose(state, b, dt, cm, acc);
        break;
      case 'mitochondrion':
        runMito(state, b, dt, acc);
        break;
      case 'ketone_generator':
        runRecipe(state, b, dt, { consume: { lipids: 0.35 }, produce: { atp: 1.6 * state.mods.mito } }, acc);
        break;
      case 'lactate_fermenter':
        runRecipe(state, b, dt, { consume: { lactate: 1.2, atp: 0.2 }, produce: { atp: 1.0 } }, acc);
        break;
      case 'muscle_plant': {
        const mult = regionOf(state, b) === 'muscle' ? 1.4 : 1;
        runRecipe(state, b, dt, { consume: { atp: 1.8 }, produce: { protein: 0.55 * mult * cm.protein } }, acc);
        break;
      }
      case 'glycogen_depot':
        runDepot(state, b, dt, acc);
        break;
      case 'enzyme_refinery':
        runRecipe(state, b, dt, { consume: { glycogen: 0.9 }, produce: { glucose: 1.8 } }, acc);
        break;
      case 'waste_vent':
        runSluice(state, b, dt, acc);
        break;
      case 'vesicle_silo':
        runBuffer(state, b, dt, 80);
        break;
      case 'insulin_gate':
        runBuffer(state, b, dt, 24);
        break;
      case 'stem_vat':
        runStemVat(state, b, dt, acc);
        break;
      case 'repair_nexus':
        runRepair(state, b, dt, acc);
        break;
      case 'signal_array':
        state.colony.research = Math.min(9999, state.colony.research + 0.5 * dt);
        break;
      case 'immune_barracks':
        state.colony.immunity = clamp(state.colony.immunity + 0.5 * state.mods.immune * dt, 0, 100);
        break;
      case 'brain_citadel':
        state.colony.research = Math.min(9999, state.colony.research + 0.7 * dt);
        state.colony.viability = clamp(state.colony.viability + 0.03 * dt, 0, 100);
        break;
      default:
        break;
    }
  }

  // Protein is siphoned from the circulation into the administration bank.
  const siphoned = drainCirculation(state, 'protein', 4 * dt);
  state.colony.proteinBank += siphoned;
  acc.consumed.protein += siphoned;

  // Population burns ATP from circulation.
  const popDemand = state.colony.pop * 0.045 * cm.demand * state.mods.upkeep * dt;
  acc.demand.atp += popDemand;
  const popGot = drainCirculation(state, 'atp', popDemand);
  acc.got.atp += popGot;
  acc.consumed.atp += popGot;

  if (cm.lactateInjection > 0) {
    acc.produced.lactate += injectGlobal(state, 'lactate', cm.lactateInjection * dt);
  }

  flowStep(state, dt);
  computeStock(state);

  const lactatePressure = Math.max(0, state.stock.lactate - 90);
  const targetEff = lactatePressure > 0 ? 0.62 : 1;
  state.efficiency = lerp(state.efficiency || 1, targetEff, 0.02);

  const atpRatio = acc.demand.atp > 1e-6 ? clamp(acc.got.atp / acc.demand.atp, 0, 1) : 1;
  const glucoseRatio = acc.demand.glucose > 1e-6 ? clamp(acc.got.glucose / acc.demand.glucose, 0, 1) : 1;
  const o2Ratio = acc.demand.oxygen > 1e-6 ? clamp(acc.got.oxygen / acc.demand.oxygen, 0, 1) : 1;
  state.atpRatio = lerp(state.atpRatio ?? 1, atpRatio, 0.2);
  state.glucoseRatio = lerp(state.glucoseRatio ?? 1, glucoseRatio, 0.2);
  state.o2Ratio = lerp(state.o2Ratio ?? 1, o2Ratio, 0.2);

  updateViability(state, cm, dt, lactatePressure);
  updatePopulation(state, cm, dt);
  updateStats(state, cm, dt);
  sampleHistory(state);

  state.colony.research = Math.min(9999, state.colony.research + state.colony.pop * 0.01 * dt);
  state.colony.immunity = clamp(state.colony.immunity - 0.03 * dt, 0, 100);

  const k = 0.06;
  const r = state.rates;
  r.atpProduced = lerp(r.atpProduced, acc.produced.atp / dt, k);
  r.atpConsumed = lerp(r.atpConsumed, acc.consumed.atp / dt, k);
  r.glucoseIn = lerp(r.glucoseIn, acc.produced.glucose / dt, k);
  r.oxygenIn = lerp(r.oxygenIn, acc.produced.oxygen / dt, k);
  r.proteinIn = lerp(r.proteinIn, acc.produced.protein / dt, k);
  r.lactateIn = lerp(r.lactateIn, acc.produced.lactate / dt, k);
  r.lactateOut = lerp(r.lactateOut, acc.consumed.lactate / dt, k);

  checkObjectives(state);
  checkHostGoals(state);
  if (state.tick % 600 === 0) state.autosaveRequest = true;

  // Spatial crises expire on their own tick, even if a save was loaded late.
  if (state.blockedPipes) {
    for (const key of Object.keys(state.blockedPipes)) {
      if (state.blockedPipes[key].until <= state.tick) delete state.blockedPipes[key];
    }
  }
  if (state.floodCells) {
    for (const key of Object.keys(state.floodCells)) {
      if (state.floodCells[key].until <= state.tick) delete state.floodCells[key];
    }
  }

  if (dayOf(state) > 27 && !state.victory) {
    state.victory = true;
    state.gameOver = true;
    state.messages.victory = true;
    pushLog(state, 'Twenty-seven days survived. The host is stable, and the colony is part of it now.', 'good');
  }
}

function neutralCrisis() {
  return { demand: 1, intake: 1, oxygen: 1, growth: 1, protein: 1, upkeep: 1, lactateInjection: 0, viabilityDrain: 0, resist: 1 };
}

function currentCrisisMods(state) {
  const cm = neutralCrisis();
  const towers = state.buildingCounts['sensor_tower'] || 0;
  const sensorReduction = Math.min(0.4, 0.12 * towers);
  const resist = state.mods.crisis * (1 - sensorReduction);
  const now = state.tick;
  for (const c of state.crises) {
    if (now < c.startTick || now >= c.endTick) continue;
    const eff = c.severity * resist;
    switch (c.kind) {
      case 'growth_spurt':
        cm.demand *= 1 + 0.25 * eff;
        cm.growth *= 1 - 0.5 * eff;
        break;
      case 'hormone_storm':
        cm.intake *= 1 - 0.4 * eff;
        cm.demand *= 1 + 0.35 * eff;
        cm.growth *= 1 - 0.4 * eff;
        break;
      case 'insulin_resistance':
        cm.intake *= 1 - 0.5 * eff;
        break;
      case 'training_block':
        cm.demand *= 1 + 0.7 * eff;
        cm.protein *= 1 - 0.2 * eff;
        break;
      case 'heat_stress':
        cm.demand *= 1 + 0.25 * eff;
        cm.oxygen *= 1 - 0.2 * eff;
        break;
      case 'fever':
        cm.demand *= 1 + 0.25 * eff;
        cm.oxygen *= 1 - 0.15 * eff;
        cm.viabilityDrain += 0.06 * eff;
        break;
      case 'infection': {
        // Matured immunity cuts both the lactate flood and the tissue damage.
        const guard = 1 - Math.min(0.6, (state.colony.immunity / 100) * 0.6);
        cm.lactateInjection += 0.55 * eff * guard;
        cm.upkeep *= 1 + 0.2 * eff;
        cm.viabilityDrain += 0.12 * eff * guard;
        break;
      }
      default:
        break;
    }
  }
  cm.resist = resist;
  // Host profile: baseline pressure the player chose (or was given).
  const host = hostOf(state);
  cm.demand *= host.demand;
  cm.intake *= host.intake * (state.mods.intake || 1);
  cm.protein *= host.protein;
  cm.resist = resist * host.crisis;
  return cm;
}

function runIntake(state, b, res, rate, dt, acc) {
  const amount = rate * dt;
  const pushed = pushToPorts(state, b, res, amount);
  acc.produced[res] += pushed;
  b.efficiency = pushed / Math.max(amount, 1e-9);
}

function runAdipose(state, b, dt, cm, acc) {
  if (state.colony.lipidReserve <= 0) {
    b.efficiency = 0;
    return;
  }
  const nominal = 0.3 * dt * cm.intake;
  const amount = Math.min(nominal, state.colony.lipidReserve);
  const pushed = pushToPorts(state, b, 'lipids', amount);
  state.colony.lipidReserve = Math.max(0, state.colony.lipidReserve - pushed);
  acc.produced.lipids += pushed;
  b.efficiency = pushed / Math.max(nominal, 1e-9);
}

function runMito(state, b, dt, acc) {
  const effPenalty = state.efficiency || 1;
  // Throttle to the free ATP space downstream so glucose is never burnt for nothing.
  const maxAtp = 2.4 * state.mods.mito * effPenalty * dt;
  const atpRoom = freeSpace(state, b, 'atp');
  const outputFloor = Math.min(1, atpRoom / Math.max(maxAtp, 1e-9));
  if (outputFloor <= 0.02) {
    b.efficiency = 0;
    b.stalled = true;
    b.throttled = true;
    return;
  }
  b.throttled = false;
  const wantGlu = 0.9 * dt * outputFloor;
  const wantO2 = 0.9 * state.mods.o2 * dt * outputFloor;
  const gotGlu = pullFromPorts(state, b, 'glucose', wantGlu);
  acc.demand.glucose += wantGlu;
  acc.got.glucose += gotGlu;
  acc.consumed.glucose += gotGlu;
  const gluScale = gotGlu / Math.max(wantGlu, 1e-9);
  const o2Wanted = wantO2 * gluScale;
  const gotO2 = pullFromPorts(state, b, 'oxygen', o2Wanted);
  acc.demand.oxygen += o2Wanted;
  acc.got.oxygen += gotO2;
  acc.consumed.oxygen += gotO2;
  const eff = Math.min(gluScale, gotO2 / Math.max(o2Wanted, 1e-9)) * effPenalty * outputFloor;
  const atp = 2.4 * state.mods.mito * eff * dt;
  const lac = 0.18 * eff * dt * state.mods.lac;
  acc.produced.atp += pushToPorts(state, b, 'atp', atp);
  acc.produced.lactate += pushToPorts(state, b, 'lactate', lac);
  b.efficiency = eff;
  b.stalled = eff < 0.05;
}

function runRecipe(state, b, dt, recipe, acc) {
  const cons = recipe.consume || {};
  const prod = recipe.produce || {};
  const outNames = Object.keys(prod);
  for (const r of outNames) {
    if (freeSpace(state, b, r) <= 0.01) {
      b.efficiency = 0;
      b.stalled = true;
      b.throttled = true;
      return;
    }
  }
  b.throttled = false;
  const names = Object.keys(cons);
  let ratio = 1;
  const want = {};
  for (const r of names) {
    want[r] = cons[r] * dt;
    const got = pullFromPorts(state, b, r, want[r]);
    acc.consumed[r] += got;
    if (r === 'atp') {
      acc.demand.atp += want[r];
      acc.got.atp += got;
    }
    ratio = Math.min(ratio, got / Math.max(want[r], 1e-9));
  }
  for (const r of names) {
    const excess = want[r] * (1 - ratio);
    if (excess > 1e-9) acc.consumed[r] -= pushToPorts(state, b, r, excess);
  }
  for (const r of Object.keys(prod)) {
    acc.produced[r] += pushToPorts(state, b, r, prod[r] * dt * ratio);
  }
  b.efficiency = ratio;
  b.stalled = ratio < 0.05;
}

function runDepot(state, b, dt, acc) {
  const cap = depotCapacity(state, b);
  const stored = b.store.glycogen || 0;
  if (state.stock.glucose < 18 && stored > 1) {
    const want = Math.min(1.2 * dt, stored);
    const pushed = pushToPorts(state, b, 'glucose', want);
    if (pushed > 0) {
      b.store.glycogen = Math.max(0, stored - pushed / 2);
      acc.produced.glucose += pushed;
      b.mode = 'release';
    }
    b.efficiency = 1;
    return;
  }
  b.mode = 'store';
  if (stored >= cap - 1e-6) return;
  const wantGlu = 0.6 * dt;
  const gotGlu = pullFromPorts(state, b, 'glucose', wantGlu);
  acc.demand.glucose += wantGlu;
  acc.got.glucose += gotGlu;
  acc.consumed.glucose += gotGlu;
  const gluRatio = gotGlu / Math.max(wantGlu, 1e-9);
  const wantAtp = 0.15 * dt * gluRatio;
  const gotAtp = pullFromPorts(state, b, 'atp', wantAtp);
  acc.demand.atp += wantAtp;
  acc.got.atp += gotAtp;
  acc.consumed.atp += gotAtp;
  const ratio = gotAtp / Math.max(wantAtp, 1e-9);
  const made = Math.min(0.5 * dt * ratio * gluRatio, cap - stored);
  if (made > 0) {
    b.store.glycogen = stored + made;
    acc.produced.glycogen += made;
  }
  b.efficiency = ratio * gluRatio;
  b.stalled = b.efficiency < 0.05 && stored < cap * 0.5;
}

function runSluice(state, b, dt, acc) {
  const want = 1.6 * dt;
  const got = pullFromPorts(state, b, 'lactate', want);
  acc.consumed.lactate += got;
  b.efficiency = got / Math.max(want, 1e-9);
  b.stalled = b.efficiency < 0.05;
}

function runBuffer(state, b, dt, capPer) {
  for (const r of Object.keys(b.store)) {
    if (r === 'lactate') continue;
    const stored = b.store[r] || 0;
    const total = state.stock[r] || 0;
    if (stored < capPer && total > 55) {
      b.store[r] = stored + pullFromPorts(state, b, r, Math.min(2 * dt, capPer - stored));
    } else if (stored > 0 && total < 25) {
      b.store[r] = Math.max(0, stored - pushToPorts(state, b, r, Math.min(1.5 * dt, stored)));
    }
  }
  b.efficiency = 1;
}

function runStemVat(state, b, dt, acc) {
  const wantAtp = 0.5 * dt;
  const wantPrt = 0.25 * dt;
  const gotAtp = pullFromPorts(state, b, 'atp', wantAtp);
  const gotPrt = pullFromPorts(state, b, 'protein', wantPrt);
  acc.demand.atp += wantAtp;
  acc.got.atp += gotAtp;
  acc.consumed.atp += gotAtp;
  acc.consumed.protein += gotPrt;
  const ratio = Math.min(gotAtp / Math.max(wantAtp, 1e-9), gotPrt / Math.max(wantPrt, 1e-9));
  if (ratio > 0.5) {
    state.colony.growthCarry = (state.colony.growthCarry || 0) + 0.06 * dt;
    applyGrowth(state);
  }
  b.efficiency = ratio;
}

function runRepair(state, b, dt, acc) {
  if (state.colony.viability >= 99.5) {
    b.efficiency = 0;
    return;
  }
  const wantAtp = 0.5 * dt;
  const wantPrt = 0.3 * dt;
  const gotAtp = pullFromPorts(state, b, 'atp', wantAtp);
  const gotPrt = pullFromPorts(state, b, 'protein', wantPrt);
  acc.demand.atp += wantAtp;
  acc.got.atp += gotAtp;
  acc.consumed.atp += gotAtp;
  acc.consumed.protein += gotPrt;
  const ratio = Math.min(gotAtp / Math.max(wantAtp, 1e-9), gotPrt / Math.max(wantPrt, 1e-9));
  if (ratio > 0.5) state.colony.viability = clamp(state.colony.viability + 0.35 * dt, 0, 100);
  b.efficiency = ratio;
}

function drainCirculation(state, res, amount) {
  if (amount <= 0) return 0;
  let need = amount;
  const keys = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  for (const i of keys) {
    if (need <= 1e-9) break;
    const bag = state.pipes[i];
    const take = Math.min(bag[res], need);
    if (take > 0) {
      bag[res] -= take;
      need -= take;
    }
  }
  return amount - need;
}

export function depotCapacity(state, b) {
  const liver = regionOf(state, b) === 'liver';
  return 300 * (liver ? 1.5 : 1) * state.mods.depotCap;
}

function regionOf(state, b) {
  const cx = b.x + Math.floor(STRUCTURE[b.id].w / 2);
  const cy = b.y + Math.floor(STRUCTURE[b.id].h / 2);
  const idx = cy * state.map.w + cx;
  return ['bloodstream', 'brain', 'liver', 'muscle'][state.map.region[idx]];
}

function updateViability(state, cm, dt, lactatePressure) {
  const c = state.colony;
  let delta = 0;
  const atp = state.atpRatio;
  if (atp < 0.9) delta -= Math.pow(0.9 - atp, 1.2) * 11;
  if (state.o2Ratio < 0.6) delta -= (0.6 - state.o2Ratio) * 7;
  if (lactatePressure > 0) delta -= Math.min(3.5, lactatePressure * 0.035);
  delta -= cm.viabilityDrain * 10;
  if (atp > 0.985 && state.o2Ratio > 0.7 && lactatePressure <= 0) delta += 0.35;
  c.viability = clamp(c.viability + delta * dt, 0, 100);
  state.viabilityTrend = delta;
  if (c.viability <= 0 && !state.gameOver) {
    state.gameOver = true;
    state.messages.defeat = true;
    pushLog(state, 'Colony viability reached zero. The host rejected the administration.', 'bad');
  }
}

function updatePopulation(state, cm, dt) {
  const c = state.colony;
  if (state.atpRatio > 0.9 && c.pop < state.popCap) {
    c.growthCarry = (c.growthCarry || 0) + 0.012 * state.mods.growth * cm.growth * dt;
  }
  if (state.atpRatio < 0.55) {
    c.growthCarry = (c.growthCarry || 0) - 0.01 * dt;
    c.pop = Math.max(1, c.pop - 0.004 * dt);
  }
  applyGrowth(state);
  if (c.pop > state.popCap) c.pop = Math.max(state.popCap, c.pop - 0.02 * dt);
  state.stats.peakPop = Math.max(state.stats.peakPop, c.pop);
}

function applyGrowth(state) {
  const c = state.colony;
  while (c.growthCarry >= 1 && c.pop < state.popCap) {
    if (c.proteinBank < 6) break;
    c.proteinBank -= 6;
    c.pop += 1;
    c.growthCarry -= 1;
  }
  if (c.growthCarry > 3) c.growthCarry = 3;
}

function updateStats(state, cm, dt) {
  const s = state.stats;
  s.minViability = Math.min(s.minViability ?? 100, state.colony.viability);
  s.peakViability = Math.max(s.peakViability ?? 100, state.colony.viability);
  if (state.atpRatio < 0.9) s.lowAtpSeconds = (s.lowAtpSeconds || 0) + dt;
  if (state.o2Ratio < 0.6) s.lowO2Seconds = (s.lowO2Seconds || 0) + dt;
  if ((state.stock.lactate || 0) > 90) s.highLactateSeconds = (s.highLactateSeconds || 0) + dt;
  if (state.colony.viability >= 75 && state.atpRatio > 0.95) {
    state.stats.stableSeconds += dt;
    if (state.stats.stableSeconds >= DAY_SECONDS) {
      state.stats.stableSeconds = 0;
      state.stats.stableDays += 1;
    }
  } else {
    state.stats.stableSeconds = Math.max(0, state.stats.stableSeconds - dt * 0.5);
  }
}

export function eraIndexForDay(day) {
  for (let i = 0; i < AGES.length; i++) {
    if (day <= AGES[i].endDay) return i;
  }
  return AGES.length - 1;
}

function scheduleEra(state, index) {
  state.scheduledEra = index;
  const age = AGES[index];
  const startTick = (age.startDay - 1) * TICKS_PER_DAY;
  const eraTicks = (age.endDay - age.startDay + 1) * TICKS_PER_DAY;
  for (const c of age.crises) {
    const ct = startTick + Math.round(c.at * eraTicks);
    state.crises.push({
      kind: c.kind,
      name: c.name,
      startTick: ct,
      endTick: ct + Math.round(c.dur * TICKS_PER_DAY),
      severity: c.severity,
      warned: false,
      began: false,
      ended: false,
      era: index,
    });
  }
  state.crises.sort((a, b) => a.startTick - b.startTick);
  state.messages.era = { index, name: age.name, subtitle: age.subtitle, brief: age.brief };
  pushLog(state, `${age.name} begins — ${age.subtitle}.`, 'era');
}

function updateCrises(state) {
  const towers = state.buildingCounts['sensor_tower'] || 0;
  const warnLead = Math.round((0.18 + 0.07 * Math.min(3, towers)) * TICKS_PER_DAY);
  for (const c of state.crises) {
    if (!c.warned && c.startTick - warnLead <= state.tick && state.tick < c.startTick) {
      c.warned = true;
      if (towers > 0) {
        state.messages.crisisWarning = { kind: c.kind, name: CRISIS_INFO[c.kind]?.name || c.name, ticks: c.startTick - state.tick };
        pushLog(state, `Forecast: ${CRISIS_INFO[c.kind]?.name || c.name} in ${Math.max(1, Math.round(((c.startTick - state.tick) / TICKS_PER_DAY) * 24))}h.`, 'warn');
      }
    }
    if (!c.began && state.tick >= c.startTick && state.tick < c.endTick) {
      c.began = true;
      state.stats.crisesSeen += 1;
      state.messages.crisis = { kind: c.kind, name: CRISIS_INFO[c.kind]?.name || c.name };
      pushLog(state, `${CRISIS_INFO[c.kind]?.name || c.name} has begun. ${CRISIS_INFO[c.kind]?.blurb || ''}`, 'bad');
      beginSpatial(state, c);
    }
    if (!c.ended && state.tick >= c.endTick) {
      c.ended = true;
      if (c.kind === 'hormone_storm' && state.colony.viability > 0) state.stats.stormsSurvived += 1;
      endSpatial(state, c);
      pushLog(state, `${CRISIS_INFO[c.kind]?.name || c.name} has passed.`, 'good');
    }
  }
}

/* ------------------------------------------------------- spatial crises */

function crisisRandom(seed, tick) {
  let s = (seed ^ tick ^ 0x85ebca6b) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function beginSpatial(state, c) {
  if (c.kind === 'clot') beginClot(state, c);
  else if (c.kind === 'fibrosis') beginFibrosis(state, c);
  else if (c.kind === 'infection') beginBloom(state, c);
}

function beginClot(state, c) {
  if (!state.blockedPipes) state.blockedPipes = {};
  const W = state.map.w;
  const cells = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  if (!cells.length) return;
  const junctions = cells.filter((i) => {
    const x = i % W;
    let n = 0;
    if (x > 0 && state.pipes[i - 1]) n++;
    if (x < W - 1 && state.pipes[i + 1]) n++;
    if (state.pipes[i - W]) n++;
    if (state.pipes[i + W]) n++;
    return n >= 2;
  });
  const pool = junctions.length >= 4 ? junctions : cells;
  const rnd = crisisRandom(state.seed, c.startTick);
  const picks = [];
  for (let tries = 0; tries < 40 && picks.length < 2; tries++) {
    const i = pool[Math.floor(rnd() * pool.length)];
    const ix = i % W;
    const iy = (i - ix) / W;
    if (picks.some((p) => Math.abs((p % W) - ix) + Math.abs(Math.floor(p / W) - iy) < 2)) continue;
    picks.push(i);
  }
  for (const i of picks) state.blockedPipes[i] = { until: c.endTick, kind: 'clot' };
  c.cells = picks;
  if (picks.length) {
    state.netDirty = true;
    pushLog(state, `A vascular clot sealed ${picks.length} pipe segments. Reroute around it.`, 'bad');
  }
}

function beginFibrosis(state, c) {
  const W = state.map.w;
  const tiles = state.map.tiles;
  const nearBuilding = (x, y) => state.buildings.some((b) => {
    const d = STRUCTURE[b.id];
    return x >= b.x - 3 && x < b.x + d.w + 3 && y >= b.y - 3 && y < b.y + d.h + 3;
  });
  const underBuilding = (x, y) => state.buildings.some((b) => {
    const d = STRUCTURE[b.id];
    return x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h;
  });
  const candidates = [];
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== TILE.TISSUE || state.pipes[i]) continue;
    const x = i % W;
    const y = (i - x) / W;
    if (!nearBuilding(x, y) || underBuilding(x, y)) continue;
    // Keep the hand-authored opening district intact.
    if (Math.abs(x - 25) + Math.abs(y - 21) < 5) continue;
    candidates.push(i);
  }
  if (!candidates.length) return;
  const rnd = crisisRandom(state.seed, c.startTick);
  const i = candidates[Math.floor(rnd() * candidates.length)];
  tiles[i] = TILE.CALCIFIED;
  c.tiles = [i];
  pushLog(state, 'Fibrotic scarring calcified a buildable tile near the colony.', 'bad');
}

function beginBloom(state, c) {
  const W = state.map.w;
  const cells = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  if (!cells.length) return;
  const rnd = crisisRandom(state.seed, c.startTick);
  const vessel = cells.filter((i) => state.map.tiles[i] === TILE.VESSEL);
  const pool = vessel.length ? vessel : cells;
  const seedCell = pool[Math.floor(rnd() * pool.length)];
  const picks = [seedCell];
  const sx = seedCell % W;
  const sy = (seedCell - sx) / W;
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    if (picks.length >= 3) break;
    const x = sx + dx;
    const y = sy + dy;
    if (x < 0 || y < 0 || x >= W || y >= state.map.h) continue;
    const i = y * W + x;
    if (state.pipes[i]) picks.push(i);
  }
  const put = injectLocal(state, picks, 'lactate', 18 * c.severity);
  const until = Math.min(c.endTick, c.startTick + Math.round(0.5 * TICKS_PER_DAY));
  if (!state.floodCells) state.floodCells = {};
  for (const i of picks) state.floodCells[i] = { until, kind: 'bloom' };
  if (put > 0) pushLog(state, `Pathogen bloom: ${Math.round(put)} lactate dumped into a vessel cluster.`, 'bad');
}

function endSpatial(state, c) {
  if (c.kind !== 'clot' || !c.cells) return;
  let cleared = 0;
  for (const i of c.cells) {
    if (state.blockedPipes && state.blockedPipes[i]) {
      delete state.blockedPipes[i];
      cleared++;
    }
  }
  if (cleared) {
    state.netDirty = true;
    pushLog(state, 'The clot has cleared; the sealed trunk flows again.', 'good');
  }
}

function sampleHistory(state) {
  if (state.tick % 100 !== 0) return;
  if (!Array.isArray(state.history)) state.history = [];
  state.history.push([
    dayOf(state),
    Math.round(state.colony.viability),
    Math.round((state.atpRatio ?? 1) * 100),
    Math.round((state.o2Ratio ?? 1) * 100),
    Math.round(state.stock.lactate || 0),
    Math.round(state.colony.pop),
  ]);
  if (state.history.length > 240) state.history.splice(0, state.history.length - 240);
}

function checkObjectives(state) {
  const age = AGES[eraIndexForDay(dayOf(state))];
  if (!age) return;
  for (const obj of age.objectives) {
    if (state.objectives[obj.id]) continue;
    let done = false;
    try {
      done = !!obj.check(state);
    } catch {
      done = false;
    }
    if (done) {
      state.objectives[obj.id] = true;
      state.colony.research += obj.research || 0;
      state.colony.proteinBank += obj.protein || 0;
      state.messages.objective = { text: obj.text, research: obj.research };
      pushLog(state, `Objective complete: ${obj.text}`, 'good');
    }
  }
}

function checkHostGoals(state) {
  if (!state.goals || !state.goals.length) return;
  for (const goal of state.goals) {
    if (goal.done) continue;
    const def = goalDef(goal.id);
    if (!def) continue;
    let done = false;
    try {
      done = !!def.check(state);
    } catch {
      done = false;
    }
    if (!done) continue;
    goal.done = true;
    state.colony.research += def.research || 0;
    state.colony.proteinBank += def.protein || 0;
    state.messages.goal = { text: def.text, research: def.research, protein: def.protein };
    pushLog(state, `Host goal complete: ${def.text}`, 'good');
  }
}

export function simulate(state, ticks) {
  for (let i = 0; i < ticks; i++) {
    if (state.gameOver) break;
    step(state);
  }
  return state;
}

export function activeCrises(state) {
  return state.crises.filter((c) => state.tick >= c.startTick && state.tick < c.endTick);
}

export function nextCrises(state, count = 2) {
  return state.crises.filter((c) => c.startTick > state.tick).sort((a, b) => a.startTick - b.startTick).slice(0, count);
}

export { updateStats };
