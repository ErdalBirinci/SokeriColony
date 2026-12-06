# SokeriColony

**A microscopic colony and logistics simulation inside the human body.**

Build a metabolic metropolis across the bloodstream, the liver depots, the muscle grid and the brain vault. Pump glucose, breathe oxygen, burn ATP, store glycogen, vent lactate — and keep the host alive through twenty-seven days of childhood, hormone storms, marathon training and a winter infection.

[**Play the game →**](https://erdalbirinci.github.io/SokeriColony/game/) · [**Landing page →**](https://erdalbirinci.github.io/SokeriColony/)

![SokeriColony colony view](assets/screenshots/game-overview.png)

No framework, no bundler, no server, no network requests. The entire simulation is static files, one `<canvas>` and a lot of arithmetic.

---

## Table of contents

- [What it is](#what-it-is)
- [Screenshot tour](#screenshot-tour)
- [The loop](#the-loop)
- [Resources](#resources)
- [Structures](#structures)
- [Logistics model](#logistics-model)
- [Regions](#regions)
- [Ages and crises](#ages-and-crises)
- [Technology tree](#technology-tree)
- [Determinism and saves](#determinism-and-saves)
- [Architecture](#architecture)
- [Running locally](#running-locally)
- [Verification](#verification)
- [Controls](#controls)
- [Design notes](#design-notes)
- [Roadmap](#roadmap)

---

## What it is

SokeriColony is an Oxygen Not Included–style colony sim where the map is a human body and the colony is a microscopic administration living inside it.

You place structures on an isometric grid, connect them with vessel pipes, and manage a chain of conversions:

```
glucose + oxygen  →  ATP + lactate          (mitochondria)
ATP               →  protein                (muscle power plants)
glucose + ATP     →  glycogen               (glycogen depots)
glycogen          →  glucose                (enzyme refineries)
lactate + ATP     →  ATP                    (fermentation chambers)
protein + ATP     →  viability              (repair nexus)
```

Every structure must touch the pipe network to exchange anything. Pipes are not decoration: each segment holds twelve units of each resource and moves them at a finite rate, so an under-built trunk starves the far end of a district no matter how many generators you stack.

The host changes the rules as it ages. Each of the five ages rewrites demand and intake multipliers and schedules its own crises. Survive day 27 and the colony is complete; reach zero viability and the host rejects it.

**Scope, honestly:** this is a complete, playable single-player prototype — 21 structures, 14 technologies, 5 ages, 7 resources, seeded map generation, 3 save slots plus autosave. It has no audio, no multiplayer, no account system and no server-side leaderboard.

---

## Screenshot tour

### The colony

Isometric canvas rendering, depth-sorted structures, live pipe ribbons tinted by the resource they carry, and a metabolic readout in the build rail.

![Colony overview](assets/screenshots/game-overview.png)

The inspector shows throughput, store contents, upkeep, connected region and the exact reason a structure is dead.

### Objectives and forecast

Each age carries three objectives and a crisis schedule. Sensor towers shorten the warning and soften the blow; without one, crises arrive unannounced.

![Objectives and forecast](assets/screenshots/game-objectives.png)

### Technology tree

Fourteen technologies, some chained behind others. Research comes from the Brain Citadel, signal arrays, population and completed objectives.

![Technology tree](assets/screenshots/tech-tree.png)

### Age transitions

Every age opens with a briefing: the new demand curve, the crises it schedules, and the state you are carrying into it.

![Age transition](assets/screenshots/era-infancy.png)

### Colony records

Three named slots plus an autosave, stored as JSON snapshots in IndexedDB with slot metadata (day, age, population, timestamp).

![Colony records](assets/screenshots/game-saves.png)

### Landing page

A light, editorial landing page introduces the project; the game itself is a dark medical instrument panel.

![Landing hero](assets/screenshots/landing-hero.png)

![Landing systems](assets/screenshots/landing-systems.png)

![Landing regions](assets/screenshots/landing-regions.png)

![Landing ages](assets/screenshots/landing-ages.png)

---

## The loop

1. **Draw inputs.** Glucose pumps must sit on a capillary tile; alveolar vents must sit on an airway tile. These are the only two ways resources enter the body's circulation.
2. **Convert.** Mitochondria turn glucose and oxygen into ATP and lactate. ATP is the only currency everything else runs on.
3. **Build.** Structures cost protein. Protein is made by muscle power plants burning ATP, and is siphoned from the circulation into the colony bank.
4. **Buffer.** Glycogen depots polymerise surplus glucose into glycogen (capacity 300, 450 in the liver, 720 with the densification tech) and hydrolyse it back when circulation glucose drops below 18 units.
5. **Vent.** Lactate accumulates in the pipes. Above 90 units pooled, every generator drops to 62% output. Lactate sluices must be built on a vessel tile and consume 1.6 units per second.
6. **Survive the age.** Crises change intake and demand multipliers for one to three in-game days. Viability falls when ATP demand goes unmet, oxygen runs short or lactate pools; it recovers when the host is stable.

One in-game day lasts **40 seconds** at 1× speed. A full run is 27 days — roughly 18 minutes at 1×, or much longer while paused and planning.

---

## Resources

| Resource | Code | Produced by | Consumed by | Notes |
| --- | --- | --- | --- | --- |
| Glucose | GLU | Glucose Pump (2.4/s) | Mitochondrion, Glycogen Depot | Entry resource; throttled up to 50% by insulin resistance |
| Oxygen | O2 | Alveolar Vent (2.6/s) | Mitochondrion | Entry resource; degraded by fever and heat stress |
| ATP | ATP | Mitochondrion (2.4/s), Ketone Generator (1.6/s), Fermentation (1.0/s) | Almost everything | Colony-wide circulation drain for population upkeep |
| Glycogen | GLY | Glycogen Depot (0.5/s) | Enzyme Refinery | Stored in depots, not in pipes alone |
| Lactate | LAC | Mitochondria (0.18/s), infections | Lactate Sluice, Fermentation Chamber | Above 90 pooled, generator efficiency falls to 62% |
| Protein | PRT | Muscle Power Plant (0.55/s, +40% in the muscle grid) | Construction, Stem Vat, Repair Nexus | Siphoned into the colony bank at up to 4/s |
| Lipids | LIP | Adipose Tap (0.3/s) | Ketone Generator | Drawn from a finite 900-unit adipose reserve |

Hovering a pipe in game shows exactly which resources it is carrying. The metabolic readout in the left rail shows ATP balance, oxygen intake, pooled lactate and protein output.

---

## Structures

Twenty-one structures across seven categories. Every one requires a pipe touching its footprint (the Brain Citadel is the exception: it is self-sufficient).

| Structure | Category | Size | Cost | Key numbers |
| --- | --- | --- | --- | --- |
| Vessel Pipe | Logistics | 1×1 | 3 PRT | 12 units/resource, 11 u/s transfer |
| Myelin Conduit | Logistics | 1×1 | 14 PRT + 10 ATP | 30 units/resource, 1.6× transfer |
| Insulin Receptor Gate | Logistics | 1×1 | 38 PRT + 12 ATP | Adjacent pipe flow ×1.8, 24-unit buffer |
| Glucose Pump | Intake | 1×1 | 16 PRT | 2.4 glucose/s, capillary tile only |
| Alveolar Vent | Intake | 1×1 | 16 PRT | 2.6 oxygen/s, airway tile only |
| Adipose Tap | Intake | 1×1 | 34 PRT | 0.3 lipids/s, drains a finite reserve |
| Mitochondrion | Power | 1×1 | 26 PRT + 10 ATP | 0.9 GLU + 0.9 O2 → 2.4 ATP + 0.18 LAC |
| Muscle Power Plant | Power | 2×2 | 48 PRT + 20 ATP | 1.8 ATP → 0.55 protein/s, +40% in muscle |
| Ketone Generator | Power | 2×2 | 72 PRT + 40 ATP | 0.35 lipids → 1.6 ATP/s, no oxygen |
| Fermentation Chamber | Power | 2×2 | 58 PRT + 20 ATP | 1.2 lactate + 0.2 ATP → 1.0 ATP/s |
| Glycogen Depot | Storage | 2×2 | 56 PRT | 300 glycogen (450 liver), auto buffer |
| Enzyme Refinery | Storage | 2×2 | 60 PRT + 18 ATP | 0.9 glycogen → 1.8 glucose/s |
| Vesicle Silo | Storage | 2×2 | 46 PRT | 80 units of each resource |
| Lactate Sluice | Support | 1×1 | 22 PRT | Vents 1.6 lactate/s, vessel tile only |
| Cell Habitat | Support | 2×2 | 42 PRT | +8 population cap, 0.35 ATP/s upkeep |
| Stem Cell Vat | Support | 2×2 | 64 PRT + 25 ATP | 0.5 ATP + 0.25 protein → +0.06 pop/s |
| Sensor Tower | Support | 2×2 | 52 PRT + 15 ATP | Earlier forecast, −12% crisis severity (max −40%) |
| Signal Array | Support | 2×2 | 58 PRT + 22 ATP | 0.4 ATP → 0.5 research/s |
| Tissue Repair Nexus | Support | 2×2 | 68 PRT + 30 ATP | 0.5 ATP + 0.3 protein → +0.35 viability/s |
| Immune Barracks | Defense | 2×2 | 62 PRT + 20 ATP | Builds immunity 0.5/s; cuts infection flood up to 60% |
| Brain Citadel | Command | 3×3 | 240 PRT + 80 ATP | +0.7 research/s, +6 pop cap, +0.03 viability/s, unique, Brain Vault only |

Structures can be powered down without being demolished, demolished for a 50% protein refund, and inspected for their current throughput. A structure with no touching pipe shows a warning instead of silently doing nothing.

---

## Logistics model

The circulation is a graph of pipe cells. Each cell holds up to 12 units of every resource (30 for conduits) and transfers at a finite rate.

Every tick, each pair of adjacent pipe cells is visited once in index order and **half the difference** between them is transferred, capped by the segment transfer rate. Producers push into adjacent cells when they have space; consumers pull from adjacent cells when they need input. The result is a deterministic pressure field: the trunk settles at the balance point between production and demand, and long runs take a moment to charge.

This has three consequences that shape the game:

- **Distance costs throughput.** A generator twelve tiles from the intake sees a thinner supply than one next to it. Buffer silos and gates fix this; more pumps also fix it.
- **Branches compete.** If total supply is below total demand, the nearest consumers win. When a district browns out, the answer is usually another intake or a bigger buffer, not another generator.
- **Back-pressure is real.** A generator with nowhere to push ATP throttles itself rather than burning glucose for nothing. Filling every pipe with ATP idles your mitochondria — that is what the metabolic readout's `0.0/s` means.

Flow rate is 11 units per second per segment at the base, ×1.25 with vesicle transport, ×1.15 with neural logistics, ×1.6 for conduits and ×1.8 for pipes touching an Insulin Receptor Gate. Pipe capacity scales with the glycogen-densification tech only for depots, not for pipes.

---

## Regions

The map is 44×36 tiles and is divided into four districts with different economics. Region borders are drawn in game, and the district name sits on the tissue.

| District | Position | Bonus | Constraint |
| --- | --- | --- | --- |
| Bloodstream | Central highways and the rest of the map | Pipe flow +10% (vessel tiles) | No exclusive structures; the default build space |
| Brain Vault | Northern tissue | Research generation | Only district that accepts the Brain Citadel |
| Liver Depots | Western tissue | Glycogen capacity ×1.5 | Long intake routes from the airway |
| Muscle Grid | Eastern tissue | Protein output ×1.4 | Continuous ATP draw, far from glucose |

Terrain types also constrain placement: **tissue** accepts anything, **vessel** tiles accept lactate sluices, **capillary** tiles accept glucose pumps, **airway** tiles accept alveolar vents and block pipes, and **calcified** scar tissue accepts nothing.

Map generation is seeded and deterministic: highways and the bronchial trunk are hand-placed so the tutorial district always works, while capillaries and calcified blobs are generated from the seed.

---

## Ages and crises

| Age | Days | Demand | Scheduled crises |
| --- | --- | --- | --- |
| Infancy | 1–3 | ×1.00 | None — the tutorial |
| Childhood | 4–8 | ×1.15 | Growth Spurt (demand +25%, growth halved) |
| Puberty | 9–14 | ×1.25 | Hormone Storm (intake −40%, demand +35%), Insulin Resistance (intake −50%), second storm |
| Marathon Training | 15–20 | ×1.40 | Training Block (demand +70%, protein −20%), Heat Stress, Race Pace |
| Winter Infection | 21–27 | ×1.50 | Pathogen Bloom (lactate injection, upkeep +20%), Fever, second wave |

Crisis severity is reduced by `mods.crisis` (insulin sensitivity tech −35%, anti-inflammatory protocol −20%) and by sensor towers (−12% each, capped at −40%). Immune Barracks build immunity up to 100; matured immunity cuts an infection's lactate flood and tissue damage by up to 60%.

Objectives are checked every tick. Each completed objective pays research and protein, and the objective panel lists rewards, active crises and the forecast.

---

## Technology tree

| Technology | Cost | Requires | Effect |
| --- | --- | --- | --- |
| Enzymatic Catalysis I | 70 | — | Generator output +15% |
| Vesicle Transport | 85 | — | Pipe transfer +25% |
| Glycogen Densification | 95 | Vesicle Transport | Depot capacity +60% |
| Insulin Sensitivity | 115 | Enzymatic Catalysis I | Crisis severity −35% |
| Receptor Relays | 145 | Vesicle Transport | Unlocks Insulin Receptor Gate |
| Ketogenesis | 135 | Enzymatic Catalysis I | Unlocks Adipose Tap and Ketone Generator |
| Sensor Grid | 165 | Vesicle Transport | Unlocks Sensor Tower and Signal Array |
| Cellular Division | 125 | Enzymatic Catalysis I | Unlocks Stem Cell Vat, +6 pop cap, +25% growth |
| Lactate Fermentation | 175 | Glycogen Densification | Unlocks Fermentation Chamber |
| Aerobic Optimisation II | 205 | Ketogenesis | Generator output +25%, oxygen use −10% |
| Anti-Inflammatory Protocol | 195 | Sensor Grid | Unlocks Immune Barracks, crisis severity −20% |
| Tissue Repair Nexus | 185 | Cellular Division | Unlocks Repair Nexus |
| Myelin Conduits | 225 | Receptor Relays | Unlocks Myelin Conduit |
| Neural Logistics | 265 | Myelin Conduits + Aerobic II | Pipe flow +15%, upkeep −10% |

Research accumulates from the Brain Citadel (0.7/s), signal arrays (0.5/s each), population (0.01/s per cell) and objectives.

---

## Determinism and saves

The simulation runs at a fixed **10 ticks per second**, driven by an accumulator in the render loop, and never reads wall-clock time, renderer state or `Math.random`. All randomness comes from a seeded mulberry32 instance stored in the save. Two colonies started from the same seed and given the same build order and purchases produce byte-identical state — the automated test asserts exactly that.

Saves are JSON snapshots in IndexedDB (`sokeriColony` database, `saves` store) with metadata: label, timestamp, day, age, population and seed. There are three named slots plus an autosave every 60 seconds. If IndexedDB is unavailable (some browsers refuse it on `file://`), the storage layer falls back to `localStorage` transparently.

![Save slots](assets/screenshots/game-saves.png)

---

## Architecture

```
index.html                  landing page (static, light, editorial)
assets/
  landing.css               landing styles
  hero.jpg                  generated hero art
  region-*.jpg              generated region art
  screenshots/              documentation screenshots
game/
  index.html                game shell (HUD, rail, inspector, modals)
  css/game.css              game interface styles
  js/main.js                boot, render loop, input, save orchestration
  js/demo.js                deterministic showcase colony (?demo=1)
  js/core/
    content.js              resources, 21 structures, 14 techs, 5 ages
    io.js                   structure input/output table and port geometry
    mapgen.js               seeded 44×36 map, districts, tutorial district
    state.js                state construction, placement rules, serialization
    logistics.js            pipe networks, equalisation, port transfer
    sim.js                  fixed-step metabolism, crises, viability, objectives
    save.js                 IndexedDB slots with localStorage fallback
    rng.js                  mulberry32 seeded PRNG
  js/render/
    iso.js                  diamond projection, picking, camera helpers
    renderer.js             tiles, regions, pipes, structures, overlays
  js/ui/
    ui.js                   HUD, build rail, inspector, modals, toasts
    icons.js                inline SVG icon set
tools/
  serve.mjs                 zero-dependency static server for local play
  smoke.mjs                 headless core test (determinism, saves, logistics)
```

Separation is strict: `core/*` never touches the DOM and is importable from Node, which is what makes the headless test possible. `render/*` reads state but never mutates it. `ui/*` reads state and calls explicit game actions.

Rendering is a single 2D canvas with a diamond projection (`(x−y)·32, (x+y)·16`), painter's-order depth sorting by `x + y + width + height`, and a camera with pan and cursor-anchored zoom. Tiles are gradient-filled diamonds with region tinting and boundary strokes; structures are extruded prisms with contact shadows, foundation plinths, mid-floor bands, per-type roof details and emblems.

---

## Running locally

The game is a static site, but ES modules need HTTP; opening `game/index.html` from the filesystem will not work.

```bash
# option 1: bundled zero-dependency server
node tools/serve.mjs 4181
# → http://127.0.0.1:4181/

# option 2: anything else static
python -m http.server 4181
npx serve .
```

Then open <http://127.0.0.1:4181/> for the landing page and <http://127.0.0.1:4181/game/> for the game.

Useful routes:

| Route | Purpose |
| --- | --- |
| `/game/` | Normal start (loads autosave if present) |
| `/game/?new=1` | Force a new random colony |
| `/game/?seed=marathon` | New colony from a named seed |
| `/game/?demo=1` | Pre-built showcase colony, paused |

---

## Verification

The core is tested headlessly with Node:

```bash
node tools/smoke.mjs
```

It asserts, among other things:

- starter colony boots with 6 cells, 12 pipes and a Brain Citadel;
- glucose, oxygen and ATP flow within 30 simulated seconds;
- two identical seeds produce identical serialized state after 1,200 ticks, and a different seed produces a different map;
- save → load → 400 ticks is byte-identical to running the same snapshot twice;
- a mitochondrion 14 tiles from the intake is fed through a pipe trunk;
- placement rules reject pumps on tissue, pipes on airways, structures on calcified tiles, a second citadel and the citadel outside the brain;
- all 21 structures have at least one legal tile on the generated map;
- seven simulated minutes of an active colony stay finite and above 60 viability;
- cutting both intakes drops viability and never produces NaN.

The simulation was also exercised in a real browser: new game → age briefing → placing pipes and structures → inspector → research purchase → save and load round-trip. The landing page and all game panels were rendered and inspected at desktop size.

What is **not** covered: automated end-to-end browser tests, mobile touch testing, and a 27-day full playthrough in one sitting. Balance values were tuned against short and mid-length runs, not against a large player sample.

---

## Controls

| Input | Action |
| --- | --- |
| Left drag | Pan the district |
| Right drag / middle drag | Pan |
| Wheel | Zoom toward the cursor |
| Left click | Select a structure, or place the current build |
| Shift + click | Keep building the same structure |
| Right click | Cancel build / deselect |
| `Space` | Pause and resume |
| `1` `2` `3` | Speed 1×, 2×, 4× |
| `D` | Demolish mode |
| `T` | Technology tree |
| `O` | Objectives and forecast |
| `?` / `H` | Field manual |
| `Esc` | Cancel build, close panel, deselect |
| `WASD` / arrows | Pan |

---

## Design notes

**Why pressure equalisation instead of pathfinding packets.** A pathfinding flow field sends every unit to the nearest sink, which quietly starves the second consumer on a trunk. Equalisation lets the whole network charge and every connected consumer draw from it, while still making distance and capacity matter. It is also cheap, order-independent and trivially deterministic.

**Why the colony has no central power grid.** ATP is a resource in the pipes. Power failures are therefore spatial: a broken trunk browns out one district, not the whole colony. That is what makes pipe layout a decision instead of a formality.

**Why the host's ages are the difficulty curve.** Discrete crises with telegraphs create planning windows: you build the depot before the storm, not during it. Sensor towers convert uncertainty into foresight, which is the most satisfying upgrade in the game.

**Known rough edges.** The ATP network can saturate between crises and show a flat `0.0/s` balance; generators throttle by design, but the readout could explain it better. The tutorial relies on the age briefings and the field manual rather than step-by-step pointers. Late-game pipe planning becomes dense and there is no blueprint or copy-paste tool yet.

---

## Roadmap

Things that would genuinely improve the game, in rough order of value:

1. **Ghost previews for multi-tile placement** and a pipe-laying drag tool, so trunks do not need one click per segment.
2. **Blueprint copy/paste** for repeating a district layout.
3. **A proper tutorial overlay** that walks through the first mitochondrion, the first sluice and the first storm.
4. **Audio**: low metabolic hum, a distinct alarm per crisis, pipe flow ambience.
5. **More ages**: pregnancy, recovery, old age, with slower, structural crises.
6. **Replay export**: the deterministic log of build commands would let a run be replayed or shared as a seed and an action list.
7. **Accessibility**: reduced-motion mode, colour-blind-safe resource palette, keyboard-only placement.

---

Built as a single static site. Simulation, not medicine.
