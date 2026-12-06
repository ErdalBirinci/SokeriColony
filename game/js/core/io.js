// Structure input/output table. Rates are per second, before modifiers.
export const IO = {
  glucose_pump: { produce: { glucose: 2.4 } },
  alveolar_vent: { produce: { oxygen: 2.6 } },
  adipose_tap: { produce: { lipids: 0.3 } },
  mitochondrion: { consume: { glucose: 0.9, oxygen: 0.9 }, produce: { atp: 2.4, lactate: 0.18 } },
  muscle_plant: { consume: { atp: 1.8 }, produce: { protein: 0.55 } },
  ketone_generator: { consume: { lipids: 0.35 }, produce: { atp: 1.6 } },
  lactate_fermenter: { consume: { lactate: 1.2, atp: 0.2 }, produce: { atp: 1.0 } },
  glycogen_depot: { consume: { glucose: 0.6, atp: 0.15 }, produce: { glycogen: 0.5 } },
  enzyme_refinery: { consume: { glycogen: 0.9 }, produce: { glucose: 1.8 } },
  signal_array: { consume: { atp: 0.4 } },
  waste_vent: { consume: { lactate: 1.6 } },
  habitat: { consume: { atp: 0.35 } },
  stem_vat: { consume: { atp: 0.5, protein: 0.25 } },
  sensor_tower: { consume: { atp: 0.2 } },
  repair_nexus: { consume: { atp: 0.5, protein: 0.3 } },
  immune_barracks: { consume: { atp: 0.45 } },
  brain_citadel: {},
  vesicle_silo: { store: true },
  insulin_gate: { store: true },
  pipe: {},
  conduit: {},
};

export const STORED_RESOURCES = ['glucose', 'oxygen', 'atp', 'glycogen', 'protein', 'lipids'];

export function portCells(state, b) {
  const def = state.defs[b.id];
  const out = [];
  const { w, h } = def;
  for (let x = b.x; x < b.x + w; x++) {
    if (b.y - 1 >= 0) out.push({ x, y: b.y - 1, i: (b.y - 1) * state.map.w + x });
    if (b.y + h < state.map.h) out.push({ x, y: b.y + h, i: (b.y + h) * state.map.w + x });
  }
  for (let y = b.y; y < b.y + h; y++) {
    if (b.x - 1 >= 0) out.push({ x: b.x - 1, y, i: y * state.map.w + (b.x - 1) });
    if (b.x + w < state.map.w) out.push({ x: b.x + w, y, i: y * state.map.w + (b.x + w) });
  }
  return out;
}

export function footprint(b, w, h) {
  const cells = [];
  for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) cells.push({ x, y });
  return cells;
}

export function wantedResources(state, b) {
  const def = state.defs[b.id];
  const io = IO[b.id] || {};
  const out = new Set(Object.keys(io.consume || {}));
  if (def.id === 'glycogen_depot') out.add('glycogen');
  if (def.id === 'enzyme_refinery') out.add('glycogen');
  if (def.id === 'repair_nexus' || def.id === 'stem_vat') out.add('protein');
  if (def.id === 'lactate_fermenter' || def.id === 'waste_vent') out.add('lactate');
  if (io.store) for (const r of STORED_RESOURCES) out.add(r);
  return out;
}
