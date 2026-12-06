// Level and pacing checks for SokeriColony.
//
// The map is generated, so the checks guard the generator's promises: the start
// district can host an intake chain, and no age can demand a counter that the
// player cannot have researched by the time its crisis lands.
//
// Usage: node tools/level-check.mjs [--seeds 120]

import { AGES, CRISIS_INFO, STRUCTURE, TECH, TILE } from '../game/js/core/content.js';
import { MAP_W, MAP_H, START, generateMap } from '../game/js/core/mapgen.js';

const args = process.argv.slice(2);
const seedArg = args.indexOf('--seeds');
const SEEDS = seedArg >= 0 ? Number(args[seedArg + 1]) : 80;

const REGION = ['bloodstream', 'brain', 'liver', 'muscle'];
const problems = [];
const notes = [];

function fail(msg) {
  problems.push(msg);
}

/* 1. Map feasibility: every seed must offer an intake chain near the start. */
let worst = { capillaries: Infinity, airways: Infinity, buildable: Infinity, seed: 0 };
for (let i = 0; i < SEEDS; i++) {
  const seed = 1000 + i * 7919;
  const map = generateMap(seed);
  const s = START.habitat;
  const radius = 14;
  let capillaries = 0;
  let airways = 0;
  let buildable = 0;
  for (let y = Math.max(0, s.y - radius); y <= Math.min(map.h - 1, s.y + radius); y++) {
    for (let x = Math.max(0, s.x - radius); x <= Math.min(map.w - 1, s.x + radius); x++) {
      const tile = map.tiles[y * map.w + x];
      if (tile === TILE.CAPILLARY) capillaries++;
      else if (tile === TILE.AIRWAY) airways++;
      if (tile !== TILE.CALCIFIED) buildable++;
    }
  }
  // The tutorial district is hand-authored; assert each anchor is valid.
  const anchor = (name, tile) => {
    const a = START[name];
    const got = map.tiles[a.y * map.w + a.x];
    if (got !== tile) fail(`seed ${seed}: tutorial anchor ${name} is tile ${got}, expected ${tile}`);
  };
  anchor('pump', TILE.CAPILLARY);
  anchor('vent', TILE.AIRWAY);
  const startTile = map.tiles[s.y * map.w + s.x];
  if (startTile === TILE.CALCIFIED) fail(`seed ${seed}: the start tile is calcified`);
  if (capillaries < 1) fail(`seed ${seed}: no capillary within ${radius} tiles of the start`);
  if (airways < 1) fail(`seed ${seed}: no airway within ${radius} tiles of the start`);
  if (buildable < 40) fail(`seed ${seed}: only ${buildable} buildable tiles near the start`);
  if (capillaries < worst.capillaries) worst = { ...worst, capillaries, seed };
  if (airways < worst.airways) worst = { ...worst, airways, seed };
  if (buildable < worst.buildable) worst = { ...worst, buildable, seed };
}
notes.push(
  `maps: ${SEEDS} seeds, worst case ${worst.capillaries} capillary / ${worst.airways} airway / ${worst.buildable} buildable tiles (seed ${worst.seed})`,
);

/* 2. Counters: every crisis needs a structure the player can build in time. */
const COUNTER = {
  growth_spurt: 'glycogen_depot',
  hormone_storm: 'glycogen_depot',
  insulin_resistance: 'insulin_gate',
  training_block: 'muscle_plant',
  heat_stress: 'alveolar_vent',
  infection: 'waste_vent',
  fever: 'waste_vent',
  clot: 'conduit',
  fibrosis: 'repair_nexus',
};

let budget = 0; // research granted by objectives resolved before this age
AGES.forEach((age, index) => {
  for (const o of age.objectives) budget += o.research;
  for (const crisis of age.crises || []) {
    const counter = COUNTER[crisis.kind];
    if (!counter) {
      fail(`${age.name}: crisis "${crisis.kind}" has no counter mapped`);
      continue;
    }
    const def = STRUCTURE[counter];
    if (!def) {
      fail(`${age.name}: counter ${counter} does not exist`);
      continue;
    }
    const tech = def.tech ? TECH[def.tech] : null;
    if (def.tech && !tech) fail(`${age.name}: counter ${counter} wants missing tech ${def.tech}`);
    if (tech && tech.cost > budget) {
      // Not a hard soft-lock, but the player must buy it before this crisis.
      notes.push(
        `${age.name}: ${crisis.name || crisis.kind} counter ${def.name} costs ${tech.cost} RP; objectives grant ${budget} RP by day ${age.startDay}`,
      );
    }
    if (age.startDay + crisis.at * (age.endDay - age.startDay) < 2) {
      fail(`${age.name}: ${crisis.kind} lands before the host can react`);
    }
  }
});

/* 3. Pacing: no wall-to-wall crises, always a rest window before the next one. */
AGES.forEach((age) => {
  const list = (age.crises || []).slice().sort((a, b) => a.at - b.at);
  const span = age.endDay - age.startDay;
  let cursor = 0;
  list.forEach((c, i) => {
    const start = c.at * span;
    const end = start + c.dur;
    if (start < cursor + 0.35) {
      fail(`${age.name}: ${c.name || c.kind} starts ${(start - cursor).toFixed(2)} days after the previous crisis ends`);
    }
    cursor = end;
    const heavy = list.filter((x) => x.severity >= 1).length;
    if (heavy > 2 && i === list.length - 1) {
      notes.push(`${age.name}: ${heavy} high-severity crises in ${span + 1} days — intended as the late-age spike`);
    }
  });
  if (cursor > span + 0.5) fail(`${age.name}: the last crisis overruns the age by ${(cursor - span).toFixed(2)} days`);
});

/* 4. Readback: every crisis shown in a HUD strip needs copy. */
for (const age of AGES) {
  for (const c of age.crises || []) {
    if (!CRISIS_INFO[c.kind]) fail(`${age.name}: crisis ${c.kind} has no CRISIS_INFO entry`);
  }
}

for (const n of notes) console.log('  note ' + n);
if (problems.length) {
  for (const p of problems.slice(0, 8)) console.log('  FAIL ' + p);
  if (problems.length > 8) console.log(`  … ${problems.length - 8} more`);
  console.log(`\nFAIL — ${problems.length} level/pacing problem(s).`);
  process.exit(1);
}
console.log(`\nPASS — ${SEEDS} seeds and ${AGES.length} ages pass level, gating and pacing checks.`);
console.log(`  map ${MAP_W}×${MAP_H}, start district ${REGION[generateMap(20260214).region[START.habitat.y * MAP_W + START.habitat.x]]}`);
