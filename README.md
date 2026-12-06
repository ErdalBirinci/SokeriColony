# SokeriColony

**A microscopic colony and logistics simulation inside the human body.**

Build a metabolic metropolis across the bloodstream, the liver depots, the muscle grid and the brain vault. Pump glucose, breathe oxygen, burn ATP, store glycogen, vent lactate — and keep the host alive through twenty-seven days of childhood, hormone storms, marathon training and a winter infection.

[**Play the game →**](https://erdalbirinci.github.io/SokeriColony/game/) · [**Landing page →**](https://erdalbirinci.github.io/SokeriColony/)

![SokeriColony colony view](assets/screenshots/game-overview.webp)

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
- [Host profiles and goals](#host-profiles-and-goals)
- [Onboarding, blueprints and exchange](#onboarding-blueprints-and-exchange)
- [Audio and accessibility](#audio-and-accessibility)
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

**Scope, honestly:** this is a complete, playable single-player prototype — 21 structures, 14 technologies, 5 ages, 7 resources, seeded map generation, 3 save slots plus autosave, a thirteen-lesson guided start, a full field manual, area blueprints, a clickable host map, four host profiles, optional host goals, synthesised audio, accessibility settings and exportable saves and replays. It has no multiplayer, no account system and no server-side leaderboard.

---

## Screenshot tour

### The colony

Isometric canvas rendering, depth-sorted structures, live pipe ribbons tinted by the resource they carry, and a metabolic readout in the build rail.

![Colony overview](assets/screenshots/game-overview.webp)

Every one of the 21 structures has a hand-built detail kit in `render/structures.js`: twin contractile bundles and a finned heat block for the muscle plant, ribbed silos and a ladder for the glycogen depot, a lattice mast and radar dish for the sensor tower, a three-tier colonnade and spire for the citadel. Kits are assembled from the same graphite, steel, glass and emissive materials, sit on a shared plinth, and are tall enough to read as buildings rather than props. Starving structures raise a warning arc on their foundation instead of a permanent halo. Pipes are drawn as capsule tubes with a resource-tinted core and a travelling packet.

The inspector shows throughput, store contents, upkeep, connected region and the exact reason a structure is dead. Selection draws roof brackets and corner posts around the actual volume; hover prints the tile coordinate. The host map in the bottom-right corner is a live minimap — click or drag it to fly the camera there. Everything runs on flat ES modules with no build step; the terrain is flat-shaded and the renderer scales its drawing buffer and particle budget instead of dropping frames. The `?demo=1` scene places 30 structures across all seven categories for a visual and performance pass.

### The start screen

One card, three ways in: **Start the tutorial**, **Free run**, or **Continue your colony** when an autosave exists. The colony is already simulated behind the card, and the first age briefing waits until a mode is picked, so a new player never lands in a running clock and a modal at the same time.

### Guided start

Thirteen lessons, one at a time, in a card that floats over the top of the map. Each lesson names the mechanic, says why it matters, and asks for one concrete action the colony state can verify — lay six pipe segments, build a second pump, vent lactate, research anything, reach day 3. **Show me** arms the build or opens the panel the lesson is about, and **Point it out** draws a mint ring around the control it means — or a mint diamond on the map cell the structure belongs on. Map marks only consider tiles the live circulation reaches: the pump lesson rings a free capillary that already touches your pipes, and when no such capillary exists it rings the one the shortest pipe run reaches and draws that run as dashed cells, so **Show me** arms Vessel Pipe first and the structure works the moment it lands. That lesson clears only once the new pump's ports actually touch the live circulation, so a pump built away from the network — or on a stray line of pipe — does not count. Age briefings that land mid-lesson wait for the lesson to clear before they open. Action lessons clear themselves the moment the state satisfies them; explanatory lessons advance with **Continue**. The tour ends with a graduation card that summarises the six habits the run depends on, and the menu can replay it from lesson one.

Below the build rail sit the blueprint controls: copy an area, rotate it, mirror it, share it as a code, or paste a layout from another colony and stamp it anywhere it fits.

### Objectives and forecast

Each age carries three objectives and a crisis schedule. Sensor towers shorten the warning and soften the blow; without one, crises arrive unannounced.

![Objectives and forecast](assets/screenshots/game-objectives.webp)

### Technology tree

Fourteen technologies, some chained behind others. Research comes from the Brain Citadel, signal arrays, population and completed objectives.

![Technology tree](assets/screenshots/tech-tree.webp)

### Age transitions

Every age opens with a briefing: the new demand curve, the crises it schedules, and the state you are carrying into it.

![Age transition](assets/screenshots/era-infancy.webp)

### Colony records

Three named slots plus an autosave, stored as JSON snapshots in IndexedDB with slot metadata (day, age, population, timestamp).

![Colony records](assets/screenshots/game-saves.webp)

### Settings

Sound, reduced motion and a colour-blind-safe palette, stored locally rather than in the save.

![Settings](assets/screenshots/game-settings.webp)

### Landing page

The landing page uses the game's own language: a live colony window, the resource ticker, the three-move loop, the full 21-structure catalogue (filterable), the four districts and the five-age run — all before you press Play.

![Landing hero](assets/screenshots/landing-hero.webp)

![Landing systems](assets/screenshots/landing-systems.webp)

![Landing regions](assets/screenshots/landing-regions.webp)

![Landing ages](assets/screenshots/landing-ages.webp)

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
| Marathon Training | 15–20 | ×1.40 | Training Block (demand +70%, protein −20%), Heat Stress, Vascular Clot (seals two pipe segments) |
| Winter Infection | 21–27 | ×1.50 | Pathogen Bloom (local lactate flood, upkeep +20%), Fibrotic Scarring (calcifies one buildable tile), Fever, second wave |

Crisis severity is reduced by `mods.crisis` (insulin sensitivity tech −35%, anti-inflammatory protocol −20%) and by sensor towers (−12% each, capped at −40%). Immune Barracks build immunity up to 100; matured immunity cuts an infection's lactate flood and tissue damage by up to 60%.

Three crises are spatial instead of global. A **vascular clot** blocks two pipe segments for its duration, which splits the network until you reroute around it. **Fibrotic scarring** turns one buildable tissue tile into permanent calcified ground. A **pathogen bloom** injects lactate into a local cluster of tiles and marks the flooded cells on the map, so the immune response has a place as well as a number.

Objectives are checked every tick. Each completed objective pays research and protein, and the objective panel lists rewards, active crises and the forecast.

---

## Host profiles and goals

A colony is founded with one of four host profiles, which rewrites the baseline pressure of the entire run:

| Profile | Demand | Intake | Protein | Crisis severity | Start | Adipose reserve |
| --- | --- | --- | --- | --- | --- | --- |
| Balanced | ×1.00 | ×1.00 | ×1.00 | ×1.00 | 100 viability | 900 |
| Athlete | ×1.20 | ×1.08 | ×1.10 | ×1.00 | 100 viability | 1100 |
| Insulin-Resistant | ×1.00 | ×0.80 | ×1.00 | ×1.20 | 100 viability | 1350 |
| Convalescent | ×0.95 | ×1.00 | ×1.00 | ×1.00 | 85 viability | 720 |

The profile is chosen when a colony is founded and stored in the save and the replay, so the same seed under a different profile is a different run.

On top of the age objectives, every seed offers **two optional host goals**, drawn deterministically from a pool of eight: reach 40 cells, hold 400 glycogen, run six mitochondria, cover the host with three sensor towers, bank 500 protein, enter day 15 with under 10 pooled lactate, hold 90 viability on day 20, or mature immunity to 80 before winter. They pay research and protein, and are listed under the age objectives.

## Onboarding, blueprints and exchange

**Guided start.** The front door offers a tutorial run, a free run, or the colony already saved in this browser. The tutorial is thirteen lessons checked against live state (18 pipe segments, a second glucose pump on the live circulation, a second mitochondrion, a lactate sluice, a muscle power plant, one technology, nine cells, day 3) interleaved with explanatory lessons on the workspace, the clock, the seven resources and viability. Progress is stored in settings (`tutorialStep`, `tutorialDone`), so a reload resumes the same lesson, and every lesson is a state predicate rather than a scripted sequence — the same card works on a free run if it is replayed. **Show me** performs the lesson's action (arm the structure, open the market, start the clock); **End tour** drops to free play and leaves the manual in place.

**Field manual.** Under **?**: what the game is, the four-step loop, the seven resources and where each comes from, the physical circulation model (twelve units per segment, ports, throughput), the four districts, structures by role, every crisis and its answer, research and objectives, the full control list, and a "if something is stuck" diagnosis table.

**Pipe runs.** Selecting Vessel Pipe or Myelin Conduit and dragging lays an L-shaped run from the last cell toward the pointer, spending protein per segment and stopping at calcified tissue, airways or a structure. Demolish mode supports the same drag to remove a run of pipes.

**Blueprints.** `C` starts an area copy: drag a rectangle and every pipe, conduit and structure fully inside it is captured (`3×2 · 6 pipes · 2 structures` is shown in the rail). `R` rotates the copy, `M` mirrors it, and **Code** turns it into a short `SCB1.…` share string that another colony can paste back. The copy arms paste mode; clicking stamps the layout with the full cost charged per piece and reports how many pieces were blocked. `Esc` leaves either mode.

**Exchange.** The colony records screen exports the current snapshot as a JSON save, or exports a **replay**: the seed, the host profile and the ordered list of every build, demolish, unpipe and research command with the tick it was issued. Importing a replay rebuilds the colony by stepping the simulation and applying each command on its original tick, which is exact because the simulation is deterministic.

## Audio and accessibility

All audio is synthesised at runtime with WebAudio — there are no sound files and no network requests. A low two-oscillator hum with a slow breathing LFO sits under filtered noise representing flow; placing and demolishing structures, researching, completing objectives and entering an age each have their own short cue, and active crises pulse a two-tone alarm. The context is created on the first pointer gesture, following browser autoplay rules, and the speaker button in the top bar mutes it.

Accessibility lives in Settings:

- **Reduced motion** stops interface transitions and freezes the canvas time value, which disables pulsing glows and animated emblems.
- **High-contrast palette** switches pipe ribbons and resource labels to the Okabe–Ito colour-blind-safe palette and strengthens panel borders and log text.
- **Keyboard placement**: with a structure selected, arrow keys move a dashed placement cursor and `Enter` builds or demolishes at it. `C` and `V` drive blueprints. The cursor is drawn on the map so its position is never ambiguous.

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

![Save slots](assets/screenshots/game-saves.webp)

---

## Architecture

```
index.html                  landing page (static, dark, game-first)
assets/
  landing.css               landing styles (dark HUD)
  screenshots/              documentation screenshots (1500 px WebP)
game/
  index.html                game shell (HUD, rail, inspector, modals)
  css/game.css              game interface styles
  js/main.js                boot, render loop, input, blueprints, exchange
  js/demo.js                deterministic showcase colony (?demo=1)
  js/audio.js               synthesised WebAudio bed, cues and alarms
  js/settings.js            persisted sound, motion and palette settings
  js/core/
    replay.js               seed + command log export and rebuild
    blueprint.js            rotate, mirror, encode/decode layout codes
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
    index.js                renderer factory (WebGL2, ?gl=0 for the 2D path)
    gl.js                   WebGL2 scene: plinths, lighting, shadows, bloom,
                            particles, per-age grade, HUD overlay
    structures.js           per-structure detail kits (21 builders)
    renderer.js             Canvas2D fallback renderer (tiles, pipes, overlays)
  js/ui/
    ui.js                   HUD, build rail, inspector, modals, toasts
    tutorial.js             thirteen-lesson guided start, derived from state
    icons.js                inline SVG icon set
.github/workflows/
  ci.yml                    runs the headless core test on every push
  pages.yml                 builds and deploys the static site to Pages
tools/
  serve.mjs                 zero-dependency static server for local play
  smoke.mjs                 headless core test (determinism, saves, logistics,
                            blueprints, spatial crises)
  level-check.mjs           map feasibility, crisis counters and pacing checks
  balance.mjs               seeded 27-day sweep across host profiles
docs/
  art-direction.md          silhouette, palette and material rules for the 3D kits
design/
  assets.csv                per-kit provenance manifest (all procedural, project-owned)
```

Separation is strict: `core/*` never touches the DOM and is importable from Node, which is what makes the headless test possible. `render/*` reads state but never mutates it. `ui/*` reads state and calls explicit game actions.

The world is drawn by a WebGL2 renderer (`render/gl.js`) that keeps the same diamond projection (`(x−y)·32, (x+y)·16`), so picking, the minimap and every HUD overlay stay on the original camera maths. One instanced mesh shader draws each structure's plinth and its own detail kit (tanks, silos, flues, masts, glazing, lit rims), a second instanced pass draws the tile floor with a shadow map, real per-tile type and region tint (the tissue floor is one continuous surface, not a checkerboard), and additive point particles carry sparks along the pipe network. The whole scene is drawn into a 4× multisampled buffer and resolved before bloom, so diamonds, roofs and pipes stay smooth at gameplay zoom. The detail kits were moved out of the renderer into `structures.js`, so a silhouette can be changed without touching the draw loop. A post chain runs a bright pass, two blur iterations, bloom, a per-age colour grade, vignette and film grain; contrast mode switches palette and the whole scene fades to a red edge as viability drops. A small overlay canvas draws region labels, hover, selection brackets, blueprints and stalled-building markers.

Everything is budget-scaled (drawing buffer is capped around 3.4 Mpx) and falls back to the Canvas2D renderer when WebGL2 is missing; `?gl=0` forces the old path, `?raw=1` and `?flat=1` disable post and lighting for debugging.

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
node tools/level-check.mjs
node tools/balance.mjs --seeds 4 --days 27
```

It asserts, among other things:

- starter colony boots with 6 cells, 12 pipes and a Brain Citadel;
- glucose, oxygen and ATP flow within 30 simulated seconds;
- two identical seeds produce identical serialized state after 1,200 ticks, and a different seed produces a different map;
- save → load → 400 ticks is byte-identical to running the same snapshot twice;
- 80 generated maps keep the hand-authored tutorial anchors (capillary pump, airway vent), a capillary and an airway within 14 tiles of the start, and at least 40 buildable tiles around it;
- every crisis has a counter structure, no crisis lands before day 2 of its age, and no crisis starts within 0.35 days of the previous one ending;
- a mitochondrion 14 tiles from the intake is fed through a pipe trunk;
- placement rules reject pumps on tissue, pipes on airways, structures on calcified tiles, a second citadel and the citadel outside the brain;
- all 21 structures have at least one legal tile on the generated map;
- seven simulated minutes of an active colony stay finite and above 60 viability;
- cutting both intakes drops viability and never produces NaN;
- blueprint rotation, mirroring and share-code round-trips preserve every piece, and a corrupt code is rejected;
- a clot seals pipe segments, holds their contents and clears when it expires;
- fibrosis calcifies a buildable tile, and a pathogen bloom marks local flood cells;
- run history is sampled for the end-of-run viability chart.

The balance sweep runs four seeds across all four host profiles for the full 27 days, reports wins, defeats, timeout, median end day, median structures built, and the first persistent failure cause. It is a crash and pacing check, not an auto-player: the policy is deliberately simple, so its win rate is a floor rather than a prediction of human play.

Additional checks run in the browser during development:

- **Replay equality.** A recorded run rebuilt from seed, host profile and command log reached the same tick, protein bank, stock levels and RNG state as the original.
- **Blueprints.** A 4×2 area captured 4 pipes and stamped 4 more, charging 12 protein and logging each placement.
- **Pipe runs and demolish drags.** Synthetic pointer events laid a run of three segments and then removed pipes along the same drag path, recording the commands.
- **Keyboard placement.** Arrow keys moved the cursor one tile and `Enter` built a mitochondrion, charging its 26 protein.
- **Settings and training.** Sound, reduced motion and high-contrast classes applied and persisted to `localStorage`; skipping training hid the card for good.
- **Exchange.** A save file round-tripped through import with tick, host profile and pipe count intact, and a replay rebuilt to its recorded end tick.

What is **not** covered: automated end-to-end browser tests, a real-mouse drag (the run and blueprint drags were driven with synthetic pointer events), a physical touch device (pinch and tap were exercised with synthetic pointer events in Chromium at 390×844 and 390×667), screen-reader verification, and a 27-day full playthrough in one sitting. Balance values were tuned against the seeded sweep and short runs, not against a large player sample.

---

## Controls

| Input | Action |
| --- | --- |
| Left drag | Pan the district (or lay pipes while a pipe is selected) |
| Right drag / middle drag | Pan |
| Pinch / two-finger drag | Zoom / pan on touch screens |
| Wheel | Zoom toward the cursor |
| Left click | Select a structure, or place the current build |
| Shift + click | Keep building the same structure |
| Right click | Cancel build / deselect |
| `Space` | Pause and resume |
| `1` `2` `3` | Speed 1×, 2×, 4× |
| Arrows + `Enter` | Move the placement cursor, then build or demolish |
| `C` / `V` | Copy an area / paste the copied layout |
| `R` / `M` | Rotate / mirror the copied layout |
| `L` | Toggle the flow lens |
| `D` | Demolish mode (drag to remove a pipe run) |
| `T` | Technology tree |
| `O` | Objectives, host goals and forecast |
| `?` / `H` | Field manual |
| `Esc` | Cancel build or blueprint, close panel, deselect |
| `WASD` / arrows | Pan (when not placing) |

---

## Design notes

**Why pressure equalisation instead of pathfinding packets.** A pathfinding flow field sends every unit to the nearest sink, which quietly starves the second consumer on a trunk. Equalisation lets the whole network charge and every connected consumer draw from it, while still making distance and capacity matter. It is also cheap, order-independent and trivially deterministic.

**Why the colony has no central power grid.** ATP is a resource in the pipes. Power failures are therefore spatial: a broken trunk browns out one district, not the whole colony. That is what makes pipe layout a decision instead of a formality.

**Why the host's ages are the difficulty curve.** Discrete crises with telegraphs create planning windows: you build the depot before the storm, not during it. Sensor towers convert uncertainty into foresight, which is the most satisfying upgrade in the game.

**Known rough edges.** The ATP network can saturate between crises and show a flat `0.0/s` balance; generators throttle by design, but the readout could explain it better. The training card and map hint are derived from colony state, so a hand-edited save can show a stale step. Late-game pipe planning is still dense even with blueprints. The detail kits add geometry: the renderer scales its buffer and spark budget, but a high-DPR phone is the tightest performance budget.

---

## Roadmap

Pipe dragging, touch camera controls, blueprints with rotation, mirroring and share codes, training, audio, replays, accessibility and CI are implemented. What is still worth doing:

1. **More ages**: recovery, old age, a second host, with slower structural crises rather than new multipliers.
2. **Deeper audio**: mix the hum and the alarm against a per-age ambient bed, and duck the alarm while paused.
3. **Moddable content**: structures and technologies are already plain data in `content.js`; a JSON loader would let a seed pack define new districts.
4. **Run telemetry export**: the viability curve is sampled in state, but it is not yet exported with the replay or shown as a comparison between runs.
5. **Screen-reader pass** on the build rail and inspector, above the current keyboard and ARIA support.
6. **Real-device performance pass** for high-DPR phones, with a frame-time overlay instead of the current budget heuristics.

---

Built as a single static site. Simulation, not medicine.
