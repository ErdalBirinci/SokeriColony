import { STRUCTURE } from '../core/content.js';
import { portCells } from '../core/io.js';
import { liveCirculation } from '../core/logistics.js';

const count = (s, id) => (s.buildingCounts && s.buildingCounts[id]) || 0;

/** Glucose pumps whose ports touch the live circulation, not a stray pipe. */
function pumpsOnCirculation(s) {
  const live = liveCirculation(s);
  if (!live.size) return 0;
  let onNet = 0;
  for (const b of s.buildings || []) {
    if (b.id !== 'glucose_pump' || b.on === false) continue;
    if (portCells(s, b).some((p) => live.has(p.i))) onNet++;
  }
  return onNet;
}

/**
 * The guided start.
 *
 * A new administration is taught one idea at a time: each lesson names the
 * mechanic, says why it matters, and asks for one concrete action that the
 * colony state can verify. Purely explanatory lessons are `manual`, so the
 * player advances them by reading and pressing Continue; action lessons clear
 * themselves the moment the state satisfies `check`.
 *
 * `target` is the HUD element the lesson points at, and `action` is what the
 * "Show me" button does for the player (arm a build, open a panel, set speed).
 */
export const TUTORIAL_STEPS = [
  {
    id: 'welcome',
    title: 'You are the administration',
    body:
      'This is a colony of cells living inside a human body. Your job is to keep the host — and the colony — alive for twenty-seven days. The map is the host\'s tissue; the glowing lines on it are your circulation.',
    why: 'Nothing here is abstract. Every structure must be connected to that circulation before it can work.',
    task: 'Drag to pan, scroll to zoom, and get a feel for the tissue.',
    target: '#world',
    manual: true,
  },
  {
    id: 'workspace',
    title: 'Your three tools',
    body:
      'The rail on the left is the build catalogue: pick a structure, then click the map to place it. Selecting a finished structure opens its inspector on the right. Technology (T), Objectives (O) and this manual (?) live along the bottom of the rail.',
    why: 'Most confusion in this game comes from not knowing where a control lives.',
    task: 'Glance over the rail. It is already open on Logistics.',
    target: '#buildbar',
    manual: true,
  },
  {
    id: 'clock',
    title: 'Start the host clock',
    body:
      'The simulation arrives paused, so you can plan in peace. Press 1× (or Space) to let time run. One day lasts forty seconds and the campaign is twenty-seven days long. Pause whenever you need to think.',
    why: 'Building while paused is free of upkeep — the colony only pays while time runs.',
    task: 'Unpause the clock at 1×.',
    target: '#speeds',
    action: 'speed:1',
    // Without a live game the clock lesson is satisfied, so the state-derived
    // progress helper never parks on it.
    check: (s, game) => !game || (!game.paused && game.speed >= 1),
  },
  {
    id: 'resources',
    title: 'Seven resources, one circulation',
    body:
      'Glucose and oxygen are drawn out of the host. Mitochondria burn them into ATP, and ATP pays for everything. Protein pays for buildings. Glycogen buffers surplus glucose, lipids are a backup fuel, and lactate is exhaust you have to vent.',
    why: 'If a number on the strip sits at zero, something downstream has already stopped working.',
    task: 'Read the resource strip at the top of the screen.',
    target: '#resource-strip',
    manual: true,
  },
  {
    id: 'viability',
    title: 'Viability is the score',
    body:
      'The bar at the top left is the host\'s tolerance for you. It falls when ATP demand goes unmet, when oxygen runs short, or when lactate pools. At zero the host rejects the colony and the run ends.',
    why: 'You lose slowly, not suddenly: the bar warns you for minutes before it becomes fatal.',
    task: 'Find the viability bar.',
    target: '.vital',
    manual: true,
  },
  {
    id: 'pipes',
    title: 'Extend the circulation',
    body:
      'Structures only exchange resources through pipes that physically touch them. Pick Vessel Pipe and drag across tissue to lay a run. Every segment holds twelve units of each resource, so long thin lines starve at the far end.',
    why: 'This is the single most important habit in the game: connect first, build second.',
    task: 'Lay at least six new pipe segments.',
    target: '#build-list',
    action: 'build:pipe',
    check: (s) => (s.pipesCount || 0) >= 18,
  },
  {
    id: 'intake',
    title: 'Draw glucose from the host',
    body:
      'A Glucose Pump anchors to a capillary tile and pulls glucose into your network through the pipes that touch it. Beside dead pipe — or no pipe at all — it produces nothing. One pump is enough for the starting colony, but not once you add generators.',
    why: 'Intake is the top of the whole chain. If glucose stops arriving, everything below it stops too.',
    task: 'Build a second Glucose Pump on the ringed capillary so it touches a live pipe. If that tile is not on the circulation yet, lay the dashed run first.',
    target: '#build-list',
    tile: 'capillary',
    action: 'build:glucose_pump',
    // Both pumps have to sit on the pump-fed circulation: a second pump built
    // off the network is dead weight and must not clear the lesson.
    check: (s) => count(s, 'glucose_pump') >= 2 && pumpsOnCirculation(s) >= 2,
  },
  {
    id: 'generator',
    title: 'Burn glucose into ATP',
    body:
      'The Mitochondrion turns glucose and oxygen into ATP and lactate. It only runs while a pipe touches it and both inputs actually reach its port.',
    why: 'This is the engine of the run. Everything else exists to feed it or clean up after it.',
    task: 'Build a second Mitochondrion and connect it to your pipes.',
    target: '#build-list',
    action: 'build:mitochondrion',
    check: (s) => count(s, 'mitochondrion') >= 2,
  },
  {
    id: 'exhaust',
    title: 'Vent the exhaust',
    body:
      'Every generator produces lactate. Past ninety units in circulation, generators drop to 62% output — a quiet, colony-wide slowdown. A Lactate Sluice on a vessel tile dumps it back into the host.',
    why: 'Lactate is the trap that ends most first runs. Vent it before it becomes a crisis.',
    task: 'Build a Lactate Sluice on a vessel tile.',
    target: '#build-list',
    action: 'build:waste_vent',
    check: (s) => count(s, 'waste_vent') >= 1,
  },
  {
    id: 'protein',
    title: 'Make your own protein',
    body:
      'Every structure costs protein. Muscle Power Plants spend surplus ATP to produce it, and they work forty percent harder inside the Muscle Grid.',
    why: 'A colony without protein production is a colony that cannot rebuild after a crisis.',
    task: 'Build a Muscle Power Plant in the Muscle Grid.',
    target: '#build-list',
    action: 'build:muscle_plant',
    check: (s) => count(s, 'muscle_plant') >= 1,
  },
  {
    id: 'research',
    title: 'Spend research',
    body:
      'The Brain Citadel and Signal Arrays generate research over time. Technology makes the whole colony more efficient: more ATP per mitochondrion, softer crises, bigger pipes.',
    why: 'Research compounds. The earlier you start, the less every later problem costs.',
    task: 'Research any technology.',
    target: '#btn-tech',
    action: 'open:tech',
    check: (s) => (s.techs || []).length >= 1,
  },
  {
    id: 'growth',
    title: 'Grow the administration',
    body:
      'Population is capped by habitats and the citadel. Each cell adds research and a trickle of ATP, but also demand. A Cell Habitat raises the cap by eight cells.',
    why: 'Growth is how you afford the later ages — but it is also how you outgrow your supply.',
    task: 'Build a Cell Habitat and reach nine cells.',
    target: '#build-list',
    action: 'build:habitat',
    // Population reaches nine on its own, so the build itself has to count:
    // the colony starts with one habitat and the lesson asks for a second.
    check: (s) => count(s, 'habitat') >= 2 && (s.colony ? s.colony.pop : 0) >= 9,
  },
  {
    id: 'survive',
    title: 'Reach Childhood',
    body:
      'Ages change the pressure. Infancy is forgiving, Childhood raises demand, puberty brings hormone storms. The first crisis lands at the end of Infancy — check Objectives (O) to see what each age asks of you.',
    why: 'The run is a sequence of ages, not one long grind. Prepare for the next one during the quiet.',
    task: 'Keep the colony alive until Childhood begins.',
    target: '#day-val',
    action: 'speed:2',
    // Childhood is the first age change, so the lesson ends on the transition
    // itself rather than on a day number reached minutes earlier.
    check: (s) => (s.era || 0) >= 1,
  },
];

export const TUTORIAL_LENGTH = TUTORIAL_STEPS.length;

export function stepAt(index) {
  const i = Math.max(0, Math.min(TUTORIAL_LENGTH - 1, Number(index) || 0));
  return TUTORIAL_STEPS[i];
}

export function stepIndex(settings) {
  const raw = settings ? Number(settings.tutorialStep) : 0;
  return Math.max(0, Math.min(TUTORIAL_LENGTH, Number.isFinite(raw) ? raw : 0));
}

/** Safe predicate: a half-loaded save must never break the lesson card. */
export function stepComplete(step, state, game) {
  if (!step || !state) return false;
  if (!step.check) return false;
  try {
    return !!step.check(state, game);
  } catch {
    return false;
  }
}

/**
 * State-derived progress, kept for the contextual field hint: the first lesson
 * whose action is still unsatisfied.
 */
export function tutorialProgress(state) {
  if (!state) return { index: 0, total: TUTORIAL_LENGTH, complete: false, step: TUTORIAL_STEPS[0] };
  let index = TUTORIAL_LENGTH;
  for (let i = 0; i < TUTORIAL_LENGTH; i++) {
    if (!stepComplete(TUTORIAL_STEPS[i], state, null)) {
      index = i;
      break;
    }
  }
  return {
    index,
    total: TUTORIAL_LENGTH,
    complete: index >= TUTORIAL_LENGTH,
    step: TUTORIAL_STEPS[Math.min(index, TUTORIAL_LENGTH - 1)],
  };
}

/** "build:pipe" -> { kind: 'build', id: 'pipe' } */
export function parseAction(action) {
  if (!action) return null;
  const [kind, arg] = String(action).split(':');
  if (kind === 'build' && STRUCTURE[arg]) return { kind, id: arg, def: STRUCTURE[arg] };
  return { kind, arg };
}
