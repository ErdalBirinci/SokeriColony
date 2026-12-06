// Static content: resources, structures, technologies, ages and regions.
// Numbers here are balance data, read by the simulation each tick.

export const TICK = 0.1;
export const DAY_SECONDS = 40;
export const TICKS_PER_DAY = Math.round(DAY_SECONDS / TICK);

export const RESOURCES = ['glucose', 'oxygen', 'atp', 'glycogen', 'lactate', 'protein', 'lipids'];

export const RES = {
  glucose: { name: 'Glucose', short: 'GLU', color: '#f0b53f', unit: 'u' },
  oxygen: { name: 'Oxygen', short: 'O2', color: '#5ec4e8', unit: 'u' },
  atp: { name: 'ATP', short: 'ATP', color: '#63d59a', unit: 'u' },
  glycogen: { name: 'Glycogen', short: 'GLY', color: '#e08a4c', unit: 'u' },
  lactate: { name: 'Lactate', short: 'LAC', color: '#cc6f92', unit: 'u' },
  protein: { name: 'Protein', short: 'PRT', color: '#a99ae6', unit: 'u' },
  lipids: { name: 'Lipids', short: 'LIP', color: '#dcc46f', unit: 'u' },
};

export const TILE = { TISSUE: 0, VESSEL: 1, CAPILLARY: 2, AIRWAY: 3, CALCIFIED: 4 };

export const TILE_INFO = {
  [TILE.TISSUE]: { name: 'Tissue', buildable: true, blurb: 'Soft interstitial ground. Accepts any structure.' },
  [TILE.VESSEL]: { name: 'Vessel', buildable: true, blurb: 'High-flow blood channel. Pipe throughput +25%.' },
  [TILE.CAPILLARY]: { name: 'Capillary', buildable: true, blurb: 'Only Glucose Pumps can anchor here.' },
  [TILE.AIRWAY]: { name: 'Airway', buildable: true, blurb: 'Only Alveolar Vents can anchor here.' },
  [TILE.CALCIFIED]: { name: 'Calcified', buildable: false, blurb: 'Mineralised scar tissue. Nothing can be built.' },
};

export const REGIONS = {
  bloodstream: { name: 'Bloodstream', ink: '#8e6a72', tint: 'rgba(180,120,130,0.10)', bonus: 'Pipe flow +10%' },
  brain: { name: 'Brain Vault', ink: '#7a6ba8', tint: 'rgba(140,120,200,0.12)', bonus: 'Research +25%, only site for the Citadel' },
  liver: { name: 'Liver Depots', ink: '#a8783a', tint: 'rgba(200,150,80,0.13)', bonus: 'Glycogen capacity +50%' },
  muscle: { name: 'Muscle Grid', ink: '#a14a4a', tint: 'rgba(190,90,90,0.12)', bonus: 'Protein output +40%' },
};
export const REGION_ORDER = ['bloodstream', 'brain', 'liver', 'muscle'];

export const PIPE_CAP = 12;
export const CONDUIT_CAP = 30;
export const PIPE_RATE = 11; // units per second per pipe cell, per resource

export const STRUCTURES = [
  {
    id: 'pipe',
    name: 'Vessel Pipe',
    cat: 'logistics',
    w: 1, h: 1,
    cost: { protein: 3 },
    upkeep: 0,
    tint: '#c9556f',
    glyph: 'pipe',
    desc: 'A single blood channel. Carries every resource, but only twelve units of each per segment.',
    stats: 'Capacity 12 per resource · 11 u/s transfer',
  },
  {
    id: 'conduit',
    name: 'Myelin Conduit',
    cat: 'logistics',
    w: 1, h: 1,
    cost: { protein: 14, atp: 10 },
    upkeep: 0,
    tech: 'myelin_conduit',
    tint: '#8f7fd6',
    glyph: 'conduit',
    desc: 'Sheathed high-capacity trunk. Same footprint, two and a half times the capacity and a faster pulse.',
    stats: 'Capacity 30 per resource · 18 u/s transfer',
  },
  {
    id: 'glucose_pump',
    name: 'Glucose Pump',
    cat: 'intake',
    w: 1, h: 1,
    cost: { protein: 16 },
    upkeep: 0,
    tile: 'capillary',
    tint: '#e0a63a',
    glyph: 'pump',
    desc: 'Anchors to a capillary and draws glucose out of the host circulation. Insulin spikes throttle it hard.',
    stats: 'Produce 2.4 glucose/s · capillary tile only',
  },
  {
    id: 'alveolar_vent',
    name: 'Alveolar Vent',
    cat: 'intake',
    w: 1, h: 1,
    cost: { protein: 16 },
    upkeep: 0,
    tile: 'airway',
    tint: '#4fa9cc',
    glyph: 'vent',
    desc: 'A bronchial exchange port. Oxygen enters the colony here and nowhere else.',
    stats: 'Produce 2.6 oxygen/s · airway tile only',
  },
  {
    id: 'adipose_tap',
    name: 'Adipose Tap',
    cat: 'intake',
    w: 1, h: 1,
    cost: { protein: 34 },
    upkeep: 0,
    tech: 'ketogenesis',
    tint: '#d3b95a',
    glyph: 'tap',
    desc: 'Taps the host fat reserve for lipids. The reserve is finite: every drum you draw is gone for good.',
    stats: 'Produce 0.30 lipids/s · drains the fat reserve',
  },
  {
    id: 'mitochondrion',
    name: 'Mitochondrion',
    cat: 'power',
    w: 1, h: 1,
    cost: { protein: 26, atp: 10 },
    upkeep: 0,
    tint: '#58c98e',
    glyph: 'mito',
    desc: 'The workhorse of the colony: glucose and oxygen in, ATP and lactate out. Stops dead when either input runs dry.',
    stats: '0.9 glucose + 0.9 O2 → 2.4 ATP + 0.18 lactate per second',
  },
  {
    id: 'muscle_plant',
    name: 'Muscle Power Plant',
    cat: 'power',
    w: 2, h: 2,
    cost: { protein: 48, atp: 20 },
    upkeep: 0,
    region: 'muscle',
    tint: '#c96a6a',
    glyph: 'muscle',
    desc: 'Converts surplus ATP into contractile protein. In the Muscle Grid it works forty percent harder.',
    stats: '1.8 ATP → 0.55 protein/s · Muscle Grid +40%',
  },
  {
    id: 'ketone_generator',
    name: 'Ketone Generator',
    cat: 'power',
    w: 2, h: 2,
    cost: { protein: 72, atp: 40 },
    upkeep: 0,
    tech: 'ketogenesis',
    tint: '#b9a04a',
    glyph: 'ketone',
    desc: 'Burns lipids without oxygen. The backup grid that keeps the citadel lit during an oxygen crisis.',
    stats: '0.35 lipids → 1.6 ATP/s · no oxygen required',
  },
  {
    id: 'lactate_fermenter',
    name: 'Fermentation Chamber',
    cat: 'power',
    w: 2, h: 2,
    cost: { protein: 58, atp: 20 },
    upkeep: 0,
    tech: 'fermentation',
    tint: '#a85f80',
    glyph: 'ferment',
    desc: 'Recovers a little ATP from your own exhaust. Trades throughput for waste pressure relief.',
    stats: '1.2 lactate + 0.2 ATP → 1.0 ATP/s',
  },
  {
    id: 'glycogen_depot',
    name: 'Glycogen Depot',
    cat: 'storage',
    w: 2, h: 2,
    cost: { protein: 56 },
    upkeep: 0.12,
    region: 'liver',
    tint: '#dd9450',
    glyph: 'depot',
    desc: 'Polymerises surplus glucose into glycogen and hydrolyses it back when the pipes run thin. The Liver doubles its capacity.',
    stats: 'Store 300 glycogen · Liver Depots +50% · auto buffer',
  },
  {
    id: 'enzyme_refinery',
    name: 'Enzyme Refinery',
    cat: 'storage',
    w: 2, h: 2,
    cost: { protein: 60, atp: 18 },
    upkeep: 0.1,
    tech: 'glycogen_dense',
    tint: '#c4825c',
    glyph: 'ferment',
    desc: 'Floods the circulation with free glucose by hydrolysing stored glycogen. The emergency burst for hormone storms and missed breakfasts.',
    stats: '0.9 glycogen → 1.8 glucose/s',
  },
  {
    id: 'vesicle_silo',
    name: 'Vesicle Silo',
    cat: 'storage',
    w: 2, h: 2,
    cost: { protein: 46 },
    upkeep: 0,
    tint: '#8fa9b8',
    glyph: 'silo',
    desc: 'A general buffer for every resource class. Smooths the spikes that would otherwise starve a generator.',
    stats: 'Store 80 of each resource',
  },
  {
    id: 'insulin_gate',
    name: 'Insulin Receptor Gate',
    cat: 'logistics',
    w: 1, h: 1,
    cost: { protein: 38, atp: 12 },
    upkeep: 0.05,
    tech: 'relay_gates',
    tint: '#caa24c',
    glyph: 'gate',
    desc: 'A receptor-controlled relay. Doubles transfer through every pipe it touches and holds a small reserve.',
    stats: 'Adjacent pipe flow ×1.8 · store 24 each',
  },
  {
    id: 'signal_array',
    name: 'Signal Array',
    cat: 'support',
    w: 2, h: 2,
    cost: { protein: 58, atp: 22 },
    upkeep: 0.4,
    tech: 'sensor_grid',
    tint: '#8fa2c9',
    glyph: 'sensor',
    desc: 'Paracrine antenna array. Turns a steady ATP draw into research, so the colony keeps learning during quiet days.',
    stats: '0.4 ATP → 0.5 research/s',
  },
  {
    id: 'waste_vent',
    name: 'Lactate Sluice',
    cat: 'support',
    w: 1, h: 1,
    cost: { protein: 22 },
    upkeep: 0.05,
    tile: 'vessel',
    tint: '#b8607f',
    glyph: 'sluice',
    desc: 'Dumps lactate back into the host vessel. Without one, your own exhaust poisons every generator.',
    stats: 'Vent 1.6 lactate/s · vessel tile only',
  },
  {
    id: 'habitat',
    name: 'Cell Habitat',
    cat: 'support',
    w: 2, h: 2,
    cost: { protein: 42 },
    upkeep: 0.35,
    tint: '#6fa8c9',
    glyph: 'habitat',
    desc: 'Housing for eight working cells. Each resident consumes ATP and produces a trickle of research.',
    stats: '+8 population cap · upkeep 0.35 ATP/s',
  },
  {
    id: 'stem_vat',
    name: 'Stem Cell Vat',
    cat: 'support',
    w: 2, h: 2,
    cost: { protein: 64, atp: 25 },
    upkeep: 0.25,
    tech: 'cellular_division',
    tint: '#7fc7b4',
    glyph: 'stem',
    desc: 'Mitotic nursery. Spends protein and ATP to accelerate population growth beyond the natural rate.',
    stats: '0.5 ATP + 0.25 protein/s → +0.06 pop/s',
  },
  {
    id: 'sensor_tower',
    name: 'Sensor Tower',
    cat: 'support',
    w: 2, h: 2,
    cost: { protein: 52, atp: 15 },
    upkeep: 0.2,
    tech: 'sensor_grid',
    tint: '#79a8b5',
    glyph: 'sensor',
    desc: 'Watches host chemistry. Each tower announces crises earlier and shaves severity across the whole colony.',
    stats: 'Forecast +6h earlier · crisis severity −12% (stacks to −40%)',
  },
  {
    id: 'repair_nexus',
    name: 'Tissue Repair Nexus',
    cat: 'support',
    w: 2, h: 2,
    cost: { protein: 68, atp: 30 },
    upkeep: 0.2,
    tech: 'repair_nexus',
    tint: '#c38fb0',
    glyph: 'repair',
    desc: 'Spends protein and ATP to knit the host tissue back together, restoring colony viability.',
    stats: '0.5 ATP + 0.3 protein/s → +0.35 viability/s',
  },
  {
    id: 'immune_barracks',
    name: 'Immune Barracks',
    cat: 'defense',
    w: 2, h: 2,
    cost: { protein: 62, atp: 20 },
    upkeep: 0.45,
    tech: 'immune_protocol',
    tint: '#d08a6a',
    glyph: 'immune',
    desc: 'Musters phagocyte patrols. Immunity blunts infection waves and shortens their duration.',
    stats: 'Build immunity 0.5/s · reduces infection loss',
  },
  {
    id: 'brain_citadel',
    name: 'Brain Citadel',
    cat: 'command',
    w: 3, h: 3,
    cost: { protein: 240, atp: 80 },
    upkeep: 0,
    region: 'brain',
    unique: true,
    tint: '#9b8ede',
    glyph: 'citadel',
    desc: 'The seat of the colony administration. Generates research, raises population cap and slowly stabilises the host.',
    stats: '+0.7 research/s · +6 pop cap · +0.03 viability/s · Brain Vault only',
  },
];

export const STRUCTURE = Object.fromEntries(STRUCTURES.map((s) => [s.id, s]));

export const CATEGORIES = [
  { id: 'logistics', name: 'Logistics' },
  { id: 'intake', name: 'Intake' },
  { id: 'power', name: 'Power' },
  { id: 'storage', name: 'Storage' },
  { id: 'support', name: 'Support' },
  { id: 'defense', name: 'Defense' },
  { id: 'command', name: 'Command' },
];

export const TECHS = [
  {
    id: 'enzymatic_i', name: 'Enzymatic Catalysis I', cost: 70, req: [],
    desc: 'Re-fold mitochondrial complex II. All generators produce 15% more ATP.',
  },
  {
    id: 'vesicle_transport', name: 'Vesicle Transport', cost: 85, req: [],
    desc: 'Coatomer-assisted vesicle traffic. Pipe transfer rate +25%.',
  },
  {
    id: 'glycogen_dense', name: 'Glycogen Densification', cost: 95, req: ['vesicle_transport'],
    desc: 'Branching enzyme overexpression. Glycogen depots hold 60% more.',
  },
  {
    id: 'insulin_sensitivity', name: 'Insulin Sensitivity', cost: 115, req: ['enzymatic_i'],
    desc: 'Restore receptor affinity. Hormone storms and insulin resistance hit 35% softer.',
  },
  {
    id: 'relay_gates', name: 'Receptor Relays', cost: 145, req: ['vesicle_transport'],
    desc: 'Unlocks the Insulin Receptor Gate, a throughput relay for congested junctions.',
    unlocks: ['insulin_gate'],
  },
  {
    id: 'ketogenesis', name: 'Ketogenesis', cost: 135, req: ['enzymatic_i'],
    desc: 'Unlocks the Adipose Tap and the Ketone Generator: power without oxygen.',
    unlocks: ['adipose_tap', 'ketone_generator'],
  },
  {
    id: 'sensor_grid', name: 'Sensor Grid', cost: 165, req: ['vesicle_transport'],
    desc: 'Unlocks Sensor Towers. Crises are announced earlier and hit 12% softer per tower.',
    unlocks: ['sensor_tower'],
  },
  {
    id: 'cellular_division', name: 'Cellular Division', cost: 125, req: ['enzymatic_i'],
    desc: 'Unlocks the Stem Cell Vat. Population cap +6 and growth 25% faster.',
    unlocks: ['stem_vat'],
  },
  {
    id: 'fermentation', name: 'Lactate Fermentation', cost: 175, req: ['glycogen_dense'],
    desc: 'Unlocks the Fermentation Chamber, turning your own exhaust back into ATP.',
    unlocks: ['lactate_fermenter'],
  },
  {
    id: 'aerobic_ii', name: 'Aerobic Optimisation II', cost: 205, req: ['ketogenesis'],
    desc: 'Tighter cristae packing. Generators produce 25% more ATP and use 10% less oxygen.',
  },
  {
    id: 'immune_protocol', name: 'Anti-Inflammatory Protocol', cost: 195, req: ['sensor_grid'],
    desc: 'Unlocks Immune Barracks. Infection severity −20% and faster immune muster.',
    unlocks: ['immune_barracks'],
  },
  {
    id: 'repair_nexus', name: 'Tissue Repair Nexus', cost: 185, req: ['cellular_division'],
    desc: 'Unlocks the Repair Nexus, which converts protein into colony viability.',
    unlocks: ['repair_nexus'],
  },
  {
    id: 'myelin_conduit', name: 'Myelin Conduits', cost: 225, req: ['relay_gates'],
    desc: 'Unlocks the Myelin Conduit: 30 units per resource and 18 u/s per segment.',
    unlocks: ['conduit'],
  },
  {
    id: 'neural_logistics', name: 'Neural Logistics', cost: 265, req: ['myelin_conduit', 'aerobic_ii'],
    desc: 'Autonomic scheduling. All pipe flow +15% and colony upkeep −10%.',
  },
];

export const TECH = Object.fromEntries(TECHS.map((t) => [t.id, t]));

// Age definitions. Days are absolute, 1-based. Crises are fractions of the age.
export const AGES = [
  {
    id: 'infancy',
    name: 'Infancy',
    startDay: 1,
    endDay: 3,
    subtitle: 'First breath',
    brief:
      'The host is small and forgiving. Learn the loop: draw glucose, breathe oxygen, burn ATP, vent lactate. Nothing here can kill you quickly.',
    demand: 1.0,
    objectives: [
      {
        id: 'i1',
        text: 'Anchor a Glucose Pump on a capillary in the Liver district',
        research: 40,
        protein: 40,
        check: (s) => s.buildings.some((b) => b.id === 'glucose_pump' && ['bloodstream', 'brain', 'liver', 'muscle'][s.map.region[b.y * s.map.w + b.x]] === 'liver'),
      },
      { id: 'i2', text: 'Raise population to 8 cells', research: 35, protein: 30, check: (s) => s.pop >= 8 },
      { id: 'i3', text: 'Build a second Mitochondrion', research: 40, protein: 35, check: (s) => count(s, 'mitochondrion') >= 2 },
    ],
    crises: [],
  },
  {
    id: 'childhood',
    name: 'Childhood',
    startDay: 4,
    endDay: 8,
    subtitle: 'Growth curve',
    brief:
      'The host is doubling. Demand climbs faster than your intake, and the first growth spurt will test whether you built storage or just generation.',
    demand: 1.15,
    objectives: [
      { id: 'c1', text: 'Store 120 glycogen', research: 60, protein: 50, check: (s) => s.stock.glycogen >= 120 },
      { id: 'c2', text: 'Reach 16 cells', research: 55, protein: 45, check: (s) => s.pop >= 16 },
      { id: 'c3', text: 'Own four Mitochondria', research: 60, protein: 55, check: (s) => count(s, 'mitochondrion') >= 4 },
    ],
    crises: [
      { kind: 'growth_spurt', at: 0.45, dur: 1.1, severity: 1, name: 'Growth Spurt' },
    ],
  },
  {
    id: 'puberty',
    name: 'Puberty',
    startDay: 9,
    endDay: 14,
    subtitle: 'Hormone storm',
    brief:
      'Signalling goes chaotic. Glucose intake collapses in waves while demand spikes. Buffers are no longer optional infrastructure — they are the plan.',
    demand: 1.25,
    objectives: [
      { id: 'p1', text: 'Build two Glycogen Depots', research: 80, protein: 60, check: (s) => count(s, 'glycogen_depot') >= 2 },
      { id: 'p2', text: 'Survive a hormone storm with viability above 60', research: 90, protein: 70, check: (s) => s.stats.stormsSurvived >= 1 && s.viability > 60 },
      { id: 'p3', text: 'Reach 24 cells', research: 85, protein: 70, check: (s) => s.pop >= 24 },
    ],
    crises: [
      { kind: 'hormone_storm', at: 0.22, dur: 1.0, severity: 1, name: 'Hormone Storm' },
      { kind: 'insulin_resistance', at: 0.55, dur: 1.1, severity: 0.9, name: 'Insulin Resistance' },
      { kind: 'hormone_storm', at: 0.86, dur: 0.7, severity: 0.9, name: 'Second Storm' },
    ],
  },
  {
    id: 'marathon',
    name: 'Marathon Training',
    startDay: 15,
    endDay: 20,
    subtitle: 'Sustained load',
    brief:
      'The host runs. ATP demand stays elevated for days, and periodic training blocks push it far past your baseline. Efficiency and ketone fallback decide this age.',
    demand: 1.4,
    objectives: [
      { id: 'm1', text: 'Own a Ketone Generator and an Adipose Tap', research: 110, protein: 90, check: (s) => has(s, 'ketone_generator') && has(s, 'adipose_tap') },
      { id: 'm2', text: 'Hold 300 protein in reserve', research: 105, protein: 80, check: (s) => s.stock.protein >= 300 },
      { id: 'm3', text: 'Sustain viability above 75 for a full day', research: 120, protein: 90, check: (s) => s.stats.stableDays >= 1 },
    ],
    crises: [
      { kind: 'training_block', at: 0.18, dur: 1.4, severity: 1, name: 'Training Block' },
      { kind: 'heat_stress', at: 0.56, dur: 1.1, severity: 1, name: 'Heat Stress' },
      { kind: 'clot', at: 0.86, dur: 0.7, severity: 0.9, name: 'Vascular Clot' },
    ],
  },
  {
    id: 'infection',
    name: 'Winter Infection',
    startDay: 21,
    endDay: 27,
    subtitle: 'Systemic siege',
    brief:
      'A pathogen settles in. Lactate floods the circulation, oxygen exchange degrades, and the host burns hotter. Vent the waste, muster immunity, and outlast it.',
    demand: 1.5,
    objectives: [
      { id: 'w1', text: 'Build an Immune Barracks', research: 140, protein: 100, check: (s) => has(s, 'immune_barracks') },
      { id: 'w2', text: 'Run three Lactate Sluices at once', research: 130, protein: 90, check: (s) => count(s, 'waste_vent') >= 3 },
      { id: 'w3', text: 'Finish the age with viability above 70', research: 160, protein: 120, check: (s) => s.day > 26 && s.viability >= 70 },
    ],
    crises: [
      { kind: 'infection', at: 0.1, dur: 2.4, severity: 1, name: 'Pathogen Bloom' },
      { kind: 'fibrosis', at: 0.56, dur: 0.15, severity: 1, name: 'Fibrotic Scarring' },
      { kind: 'fever', at: 0.68, dur: 1.1, severity: 1, name: 'Fever' },
      { kind: 'infection', at: 0.93, dur: 0.4, severity: 0.85, name: 'Second Wave' },
    ],
  },
];

export const CRISIS_INFO = {
  growth_spurt: {
    name: 'Growth Spurt',
    blurb: 'Host demand up 25%, population growth halved.',
    color: '#c9863c',
  },
  hormone_storm: {
    name: 'Hormone Storm',
    blurb: 'Glucose intake down 40%, ATP demand up 35%.',
    color: '#b5455e',
  },
  insulin_resistance: {
    name: 'Insulin Resistance',
    blurb: 'Glucose intake down 50%.',
    color: '#c07a2e',
  },
  training_block: {
    name: 'Training Block',
    blurb: 'ATP demand up 70%, protein output down 20%.',
    color: '#a84040',
  },
  heat_stress: {
    name: 'Heat Stress',
    blurb: 'All demand up 25%, oxygen intake down 20%.',
    color: '#c96a3f',
  },
  infection: {
    name: 'Infection',
    blurb: 'Lactate injected into the circulation, upkeep up 20%.',
    color: '#8f4a72',
  },
  fever: {
    name: 'Fever',
    blurb: 'Demand up 25%, oxygen intake down 15%.',
    color: '#b5523a',
  },
  clot: {
    name: 'Vascular Clot',
    blurb: 'A clot seals two pipe segments. Reroute the trunk around it or lose that supply line.',
    color: '#b83c4a',
    spatial: 'pipes',
  },
  fibrosis: {
    name: 'Fibrotic Scarring',
    blurb: 'Scar tissue calcifies a buildable tile for the rest of the run.',
    color: '#9a8f7a',
    spatial: 'tiles',
  },
};

function has(s, id) {
  return s.buildingCounts[id] > 0;
}
function count(s, id) {
  return s.buildingCounts[id] || 0;
}

/**
 * Host traits rewrite the run's baseline pressure. They are chosen when the
 * colony is founded and stored in the save so a replay reproduces them.
 */
export const HOST_TRAITS = {
  balanced: {
    id: 'balanced',
    name: 'Balanced',
    blurb: 'A healthy, unremarkable host. The intended baseline run.',
    demand: 1,
    intake: 1,
    protein: 1,
    crisis: 1,
    viability: 100,
    lipids: 900,
  },
  athlete: {
    id: 'athlete',
    name: 'Athlete',
    blurb: 'High turnover: ATP demand +20%, but glucose and protein supply +10%.',
    demand: 1.2,
    intake: 1.08,
    protein: 1.1,
    crisis: 1,
    viability: 100,
    lipids: 1100,
  },
  diabetic: {
    id: 'diabetic',
    name: 'Insulin-Resistant',
    blurb: 'Glucose intake -20% and crises 20% harsher, but adipose reserves are 50% larger.',
    demand: 1,
    intake: 0.8,
    protein: 1,
    crisis: 1.2,
    viability: 100,
    lipids: 1350,
  },
  convalescent: {
    id: 'convalescent',
    name: 'Convalescent',
    blurb: 'Fragile start at 85 viability with slightly lower demand and thin reserves.',
    demand: 0.95,
    intake: 1,
    protein: 1,
    crisis: 1,
    viability: 85,
    lipids: 720,
  },
};

export const HOST_TRAIT_ORDER = ['balanced', 'athlete', 'diabetic', 'convalescent'];

/**
 * Optional host goals: two are drawn per run from this pool, seeded so the same
 * seed always offers the same pair.
 */
export const GOAL_POOL = [
  {
    id: 'pop40',
    text: 'Grow the administration to 40 cells.',
    research: 220,
    protein: 140,
    check: (s) => s.colony.pop >= 40,
  },
  {
    id: 'gly400',
    text: 'Hold 400 glycogen in depots at once.',
    research: 180,
    protein: 120,
    check: (s) => s.stock.glycogen >= 400,
  },
  {
    id: 'mito6',
    text: 'Operate six mitochondria at the same time.',
    research: 160,
    protein: 110,
    check: (s) => count(s, 'mitochondrion') >= 6,
  },
  {
    id: 'sensor3',
    text: 'Cover the host with three sensor towers.',
    research: 200,
    protein: 100,
    check: (s) => count(s, 'sensor_tower') >= 3,
  },
  {
    id: 'protein500',
    text: 'Bank 500 protein in the administration.',
    research: 180,
    protein: 0,
    check: (s) => s.colony.proteinBank >= 500,
  },
  {
    id: 'lactate0',
    text: 'Reach day 15 with under 10 pooled lactate.',
    research: 210,
    protein: 120,
    check: (s) => s.tick >= 14 * TICKS_PER_DAY && s.stock.lactate < 10,
  },
  {
    id: 'viable20',
    text: 'Hold viability at 90 or better on day 20.',
    research: 250,
    protein: 150,
    check: (s) => s.tick >= 19 * TICKS_PER_DAY && s.colony.viability >= 90,
  },
  {
    id: 'immune80',
    text: 'Mature immunity to 80 before the winter.',
    research: 190,
    protein: 130,
    check: (s) => s.tick < 20 * TICKS_PER_DAY && s.colony.immunity >= 80,
  },
];

export function goalsForSeed(seed) {
  const a = Math.abs(Math.floor(seed)) % GOAL_POOL.length;
  let b = Math.floor(Math.abs(Math.floor(seed)) / GOAL_POOL.length) % GOAL_POOL.length;
  if (b === a) b = (b + 1) % GOAL_POOL.length;
  return [GOAL_POOL[a], GOAL_POOL[b]].map((g) => ({ id: g.id, done: false }));
}

export function goalDef(id) {
  return GOAL_POOL.find((g) => g.id === id) || null;
}
