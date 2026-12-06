// Headless verification of the deterministic core. Run: node tools/smoke.mjs
import { newStateFromSeed, serialize, deserialize, placeBuilding, addPipe, canPlace, tileAt, recomputeDerived } from '../game/js/core/state.js';
import { simulate, step } from '../game/js/core/sim.js';
import { TILE, STRUCTURES, TECHS } from '../game/js/core/content.js';
import { rotateBlueprint, mirrorBlueprint, encodeBlueprint, decodeBlueprint } from '../game/js/core/blueprint.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}
function finite(state) {
  const vals = [state.colony.viability, state.colony.pop, state.colony.proteinBank, state.atpRatio];
  return vals.every((v) => Number.isFinite(v)) && Object.values(state.stock).every((v) => Number.isFinite(v) && v >= -1e-6);
}

console.log('SokeriColony core smoke test');
console.log('\n[1] boot + 30s of simulation');
const a = newStateFromSeed(12345);
check('starter population', a.colony.pop === 6, `pop=${a.colony.pop}`);
check('starter pipes', a.pipesCount === 12, `pipes=${a.pipesCount}`);
check('citadel present', a.buildingCounts.brain_citadel === 1);
simulate(a, 300);
check('viability healthy after 30s', a.colony.viability > 90, `viability=${a.colony.viability.toFixed(1)}`);
check('ATP accumulated', a.stock.atp > 5, `atp=${a.stock.atp.toFixed(1)}`);
check('glucose flowing', a.rates.glucoseIn > 0.6, `rate=${a.rates.glucoseIn.toFixed(2)}`);
check('oxygen flowing', a.stock.oxygen > 5, `oxygen=${a.stock.oxygen.toFixed(1)}`);
check('all values finite', finite(a));
check('mitochondrion produced ATP', a.rates.atpProduced > 1, `rate=${a.rates.atpProduced.toFixed(2)}`);

console.log('\n[2] determinism: identical seeds diverge only by input');
const b = newStateFromSeed(12345);
const c = newStateFromSeed(999);
simulate(b, 1200);
simulate(c, 1200);
const a2 = newStateFromSeed(12345);
simulate(a2, 1200);
check('same seed, same state', JSON.stringify(serialize(b)) === JSON.stringify(serialize(a2)));
check('different seed, different map', JSON.stringify(serialize(b).map) !== JSON.stringify(serialize(c).map));

console.log('\n[3] save / load round-trip is stable');
const saved = serialize(b);
const loaded = deserialize(JSON.parse(JSON.stringify(saved)));
simulate(loaded, 400);
const b2 = deserialize(JSON.parse(JSON.stringify(saved)));
simulate(b2, 400);
check('round-trip resumes identically', JSON.stringify(serialize(loaded)) === JSON.stringify(serialize(b2)));
check('round-trip keeps population', Math.abs(loaded.colony.pop - b.colony.pop) < 2, `pop=${loaded.colony.pop.toFixed(1)} vs ${b.colony.pop.toFixed(1)}`);

console.log('\n[4] logistics: a distant mitochondrion is fed through a 12-tile line');
const d = newStateFromSeed(4242);
simulate(d, 200);
// Run a 14-tile trunk south and east through the guaranteed tutorial district.
const pipeChain = [];
addPipe(d, 20, 23, true);
addPipe(d, 20, 24, true);
for (let x = 21; x <= 33; x++) addPipe(d, x, 24, true);
const placed = placeBuilding(d, 'mitochondrion', 33, 23, { free: true });
check('far mitochondrion placed', placed.ok, placed.reason || '');
simulate(d, 500);
check('far mitochondrion running', placed.building.efficiency > 0.3, `eff=${placed.building?.efficiency?.toFixed(2)}`);
const farMito = d.buildings.filter((x) => x.id === 'mitochondrion');
check('both mitochondria fed', farMito.every((m) => m.efficiency > 0.3), farMito.map((m) => m.efficiency.toFixed(2)).join(','));

console.log('\n[5] placement rules');
const e = newStateFromSeed(777);
e.techs = TECHS.map((t) => t.id);
recomputeDerived(e);
check('glucose pump rejected on tissue', !canPlace(e, 'glucose_pump', 20, 21).ok);
check('glucose pump allowed on capillary', canPlace(e, 'glucose_pump', 25, 20).ok);
check('citadel rejected outside brain', !canPlace(e, 'brain_citadel', 20, 22).ok);
check('second citadel rejected', !canPlace(e, 'brain_citadel', 16, 4).ok);
check('calcified tile blocked', (() => {
  for (let y = 0; y < e.map.h; y++) for (let x = 0; x < e.map.w; x++) if (tileAt(e, x, y) === TILE.CALCIFIED) return !canPlace(e, 'mitochondrion', x, y).ok;
  return true;
})());
check('pipe blocked on airway', !canPlace(e, 'pipe', 31, 10).ok);
check('pipe allowed on tissue', canPlace(e, 'pipe', 24, 20).ok);

console.log('\n[6] every structure can be placed somewhere');
for (const def of STRUCTURES) {
  if (def.region === 'brain' && def.unique) continue;
  let ok = false;
  for (let y = 0; y < e.map.h && !ok; y++) {
    for (let x = 0; x < e.map.w && !ok; x++) {
      if (canPlace(e, def.id, x, y).ok) ok = true;
    }
  }
  check(`${def.id} has a legal tile`, ok);
}

console.log('\n[7] seven simulated minutes with an active colony');
const f = newStateFromSeed(2026);
simulate(f, 300);
// Build a working little district.
const additions = [
  ['mitochondrion', 24, 21],
  ['pipe', 29, 23], ['pipe', 29, 24], ['pipe', 29, 25],
  ['waste_vent', 29, 26],
  ['muscle_plant', 34, 20],
];
for (const [id, x, y] of additions) {
  const r = placeBuilding(f, id, x, y, { free: true });
  if (!r.ok) console.log(`    note: ${id} at ${x},${y}: ${r.reason}`);
}
const before = f.colony.proteinBank;
simulate(f, 4200);
check('viability survives', f.colony.viability > 60, `viability=${f.colony.viability.toFixed(1)}`);
check('no NaN after 7 minutes', finite(f));
check('protein economy moved', f.colony.proteinBank > 0, `bank=${f.colony.proteinBank.toFixed(1)}`);
check('pipes drained of lactate', f.stock.lactate < 120, `lactate=${f.stock.lactate.toFixed(1)}`);
check('era advanced', f.era >= 1, `era=${f.era}`);
check('day counter', Math.floor(f.tick / 400) + 1 >= 8, `tick=${f.tick}`);

console.log('\n[8] starvation is survivable but costly (no silent NaN)');
const g = newStateFromSeed(31337);
for (const bld of g.buildings.slice()) {
  if (['glucose_pump', 'alveolar_vent'].includes(bld.id)) bld.on = false;
}
const v0 = g.colony.viability;
simulate(g, 6000);
check('viability drops when intake is cut', g.colony.viability < v0, `${g.colony.viability.toFixed(1)} < ${v0}`);
check('starvation stays finite', (simulate(g, 2400), finite(g)));

console.log('\n[9] tech tree + structures data sanity');
check('all unlock targets exist', (await import('../game/js/core/content.js')).TECHS.every((t) => (t.unlocks || []).every((u) => STRUCTURES.some((s) => s.id === u))));
check('structure ids unique', new Set(STRUCTURES.map((s) => s.id)).size === STRUCTURES.length);

console.log('\n[10] blueprints: rotate, mirror and share codes');
const bp = {
  w: 3,
  h: 2,
  pipes: [{ dx: 0, dy: 0, conduit: false }, { dx: 2, dy: 1, conduit: true }],
  buildings: [{ id: 'mitochondrion', dx: 1, dy: 0 }],
};
const rotated = rotateBlueprint(bp, 1);
check('rotation swaps dimensions', rotated.w === 2 && rotated.h === 3);
check('rotation keeps every piece', rotated.pipes.length === 2 && rotated.buildings.length === 1);
check('rotation maps the corner', rotated.pipes[0].dx === 1 && rotated.pipes[0].dy === 0);
const back = rotateBlueprint(rotated, -1);
check('counter-rotation restores layout', JSON.stringify(back.pipes) === JSON.stringify(bp.pipes));
const mirrored = mirrorBlueprint(bp);
check('mirror flips x', mirrored.pipes[1].dx === 0 && mirrored.buildings[0].dx === 1);
const shareCode = encodeBlueprint(bp);
const decoded = decodeBlueprint(shareCode);
check('share code round-trips', JSON.stringify(decoded) === JSON.stringify(bp));
let badCode = false;
try {
  decodeBlueprint('SCB1.not-base64');
} catch {
  badCode = true;
}
check('bad share code is rejected', badCode);

console.log('\n[11] spatial crises: clots seal pipes, fibrosis scars tiles, blooms pool lactate');
const h1 = newStateFromSeed(777);
simulate(h1, 50);
const clot = { kind: 'clot', name: 'Test Clot', startTick: h1.tick + 1, endTick: h1.tick + 120, severity: 1, warned: true, began: false, ended: false, era: 0 };
h1.crises.push(clot);
step(h1);
const blockedKeys = Object.keys(h1.blockedPipes);
check('clot seals pipe segments', blockedKeys.length > 0, `blocked=${blockedKeys.length}`);
const blockedIndex = Number(blockedKeys[0]);
const held = h1.pipes[blockedIndex].glucose;
step(h1);
check('sealed segment does not exchange', Math.abs(h1.pipes[blockedIndex].glucose - held) < 1e-6);
clot.endTick = h1.tick + 1;
step(h1);
step(h1);
check('clot clears when the crisis ends', Object.keys(h1.blockedPipes).length === 0);

const h2 = newStateFromSeed(778);
simulate(h2, 50);
const scarsBefore = Array.from(h2.map.tiles).filter((t) => t === TILE.CALCIFIED).length;
h2.crises.push({ kind: 'fibrosis', name: 'Test Scar', startTick: h2.tick + 1, endTick: h2.tick + 80, severity: 1, warned: true, began: false, ended: false, era: 0 });
step(h2);
const scarsAfter = Array.from(h2.map.tiles).filter((t) => t === TILE.CALCIFIED).length;
check('fibrosis calcifies a buildable tile', scarsAfter > scarsBefore, `${scarsBefore} -> ${scarsAfter}`);

const h3 = newStateFromSeed(779);
simulate(h3, 50);
h3.crises.push({ kind: 'infection', name: 'Test Bloom', startTick: h3.tick + 1, endTick: h3.tick + 400, severity: 1, warned: true, began: false, ended: false, era: 0 });
step(h3);
check('pathogen bloom marks local flood cells', Object.keys(h3.floodCells).length > 0);
simulate(h3, 60);
check('run history is sampled', Array.isArray(h3.history) && h3.history.length > 0, `samples=${h3.history?.length || 0}`);

console.log(failures === 0 ? '\nPASS — core simulation is deterministic and stable.' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
