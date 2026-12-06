# Art direction — SokeriColony

The colony is drawn entirely at runtime: there are no texture files, no atlases and
no imported models. The shared plinth, materials and draw loop live in
`game/js/render/gl.js`; each structure's detail kit lives in
`game/js/render/structures.js`. This document is the single source of truth for how
the world should look. Change a kit by changing this file first.

## Style formula

> Biological machinery rendered as a dark industrial diorama: matte graphite
> housings, thin luminous seams, and one saturated accent per district. Toy-like
> proportions, serious materials.

Two rules keep it coherent:

1. **Silhouette first.** Every structure must be identifiable as a black shape at
   32 px. Kits read by outline (tower, sphere, turret, gatetower), never by colour.
2. **Light is the detail.** Detail comes from rim light, seam lines and emissive
   cores, not from small geometry. Panel noise below ~0.15 world units is invisible
   at gameplay zoom and is not worth the vertices.

## Palette

| Role | Hex | Use |
| --- | --- | --- |
| Housing | `#2b333d` | Default body; graphite with a blue bias |
| Housing shadow | `#1a2028` | Lower third of facades, underside plates |
| Roof | `#3d4650` | Recessed top faces, rendered darker than walls |
| Seam | `#121820` | Thin panel lines, every third of a facade |
| Accent — bloodstream | `#5eead4` | Glucose, pipes, logistics glow |
| Accent — brain | `#a78bfa` | Command, signal, memory |
| Accent — liver | `#f5c26b` | Storage, conversion |
| Accent — muscle | `#fb7185` | Defence, exertion |
| Hostile | `#b5455e` | Crises, blocked routes, stalled work |

Warm accents (`#f5c26b`) and cool accents (`#5eead4`) never share a single kit;
a building belongs to one district accent plus neutral graphite.

## Materials

| Material | Albedo | Behaviour |
| --- | --- | --- |
| Housing | `#2b333d` | Matte, flat shading, no specular |
| Glazing | `#12202b` | Near-black pane; only a single highlight strip reads |
| Emissive core | Accent | Feeds bloom at luminance > 0.85; never larger than 15 % of the kit |
| Pipe casing | Graphite + 12 % accent | Cylinder, 0.15 radius, carries the accent core at 0.4 radius |
| Ground | Region tint | Faceted tiles, flat shaded, seams read as the grid |

## Shape language

- **1×1 kits** are a single readable object on a plinth; height 0.9–1.4 tiles.
- **2×2 kits** are a plinth plus a primary mass and one asymmetric attachment, so
  the silhouette never becomes a cube. Height 1.7–3.3 tiles.
- **3×3 kits** (Brain Citadel) are the only pyramidal, three-tier forms; nothing
  else may out-rank them vertically (4.1 tiles including the spire).
- Pipes are always horizontal, always thinner than a facade module, and always
  paired with a dark casing so they do not read as timber planks.
- No kit uses a pure sphere or a pure cone; every primitive is at least bevelled
  by stacking two differently scaled meshes.

## Per-kit brief

| Structure | Kit | Silhouette test |
| --- | --- | --- |
| Vessel Pipe, Myelin Conduit | Pad + capsule + node collar | Rounded node, not a box; casing reads at 32 px |
| Glucose Pump | Pump head + intake hood + discharge elbow | Vertical pump with a side hood |
| Alveolar Vent | Louvered exchange stack + fan ring | Stack with a bright fan cap |
| Adipose Tap | Three shrinking drums over a tap body | Mushroom with a gauge |
| Mitochondrion | Glowing core inside radial cristae | Three ribs visible at 32 px |
| Insulin Receptor Gate | Two posts + glass gate leaf + valve wheel | Keyhole frame |
| Muscle Power Plant | Twin contractile bundles + finned heat block | Two unequal tanks with piston rods |
| Ketone Generator | Fuel drums + flare stack + manifold | Drum cluster beside one tall flare |
| Fermentation Chamber | Round tank + banding + agitator + vent | Round tank with a motor on top |
| Glycogen Depot | Two ribbed silos + connecting trunk + ladder | Unequal cylinders, one clearly taller |
| Enzyme Refinery | Refinery block + three flues + condenser coil | Comb silhouette |
| Vesicle Silo | Three pressure vessels + relief header | Three unequal cylinders |
| Signal Array | Three dishes on yokes + equipment cabinet | Dish cluster on a low body |
| Cell Habitat | Two-tier domestic block + stair core + window bands | Domestic, smallest 2×2 |
| Stem Cell Vat | Glass bioreactor in a cradle + stirrer | Bright vertical bar |
| Sensor Tower | Lattice mast + radar dish + equipment hut | Thin spike with a dish |
| Tissue Repair Nexus | Wide platform + surgical hub + articulated lamps | Low, wide, calm |
| Immune Barracks | Bunker + turret ring + barrel | One clear gun barrel |
| Brain Citadel | Three setback tiers + colonnade + antenna spire | Only pyramid in the game |

## Production gates

A kit ships only when all four hold:

1. It passes its silhouette test as a flat black render at 32 px.
2. Its accent covers under 20 % of its pixels; the housing still dominates.
3. At 1.0 zoom no face is brighter than `#7c8894` and none darker than `#0d1218`
   apart from emissive cores and glazing.
4. It passes the demo scene (`?demo=1`, 30 structures) at 2× DPR without dropping
   the renderer below its minimum scale, and its kit stays within the per-structure
   part budget the draw loop was sized for.

## Source and licensing

All art is project-owned procedural geometry. No third-party meshes, textures,
fonts or generated raster assets are bundled. The manifest in
`design/assets.csv` records this per asset so a future store build can prove
provenance.
