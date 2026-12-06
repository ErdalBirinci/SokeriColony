import { TICKS_PER_DAY } from '../core/content.js';

const count = (s, id) => (s.buildingCounts && s.buildingCounts[id]) || 0;

/**
 * Field training: the six things a new administration has to learn before the
 * first age ends. Steps are derived from the colony, so they work on any save.
 */
export const TUTORIAL_STEPS = [
  {
    id: 'pipes',
    title: 'Extend the circulation',
    body: 'Select Vessel Pipe and drag across tissue. Lay at least six new segments beyond the starter line.',
    done: (s) => (s.pipesCount || 0) >= 18,
  },
  {
    id: 'mito',
    title: 'Add a generator',
    body: 'Place a Mitochondrion touching the new trunk so the colony can burn the glucose it draws.',
    done: (s) => count(s, 'mitochondrion') >= 2,
  },
  {
    id: 'sluice',
    title: 'Vent the exhaust',
    body: 'A Lactate Sluice on a vessel tile clears exhaust before it uncouples every generator.',
    done: (s) => count(s, 'waste_vent') >= 1,
  },
  {
    id: 'muscle',
    title: 'Start protein production',
    body: 'A Muscle Power Plant in the muscle grid turns ATP into the protein every structure costs.',
    done: (s) => count(s, 'muscle_plant') >= 1,
  },
  {
    id: 'pop',
    title: 'Grow the administration',
    body: 'Reach 10 cells. Population adds research and draws a trickle of ATP.',
    done: (s) => s.colony.pop >= 10,
  },
  {
    id: 'age',
    title: 'Survive into Childhood',
    body: 'Reach day 4 with the colony alive. The first age ends on its own.',
    done: (s) => Math.floor(s.tick / TICKS_PER_DAY) + 1 >= 4,
  },
];

export function tutorialProgress(state) {
  if (!state) return { index: 0, total: TUTORIAL_STEPS.length, complete: false, step: TUTORIAL_STEPS[0] };
  let index = TUTORIAL_STEPS.length;
  for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
    let ok = false;
    try {
      ok = !!TUTORIAL_STEPS[i].done(state);
    } catch {
      ok = false;
    }
    if (!ok) {
      index = i;
      break;
    }
  }
  return {
    index,
    total: TUTORIAL_STEPS.length,
    complete: index >= TUTORIAL_STEPS.length,
    step: TUTORIAL_STEPS[Math.min(index, TUTORIAL_STEPS.length - 1)],
  };
}
