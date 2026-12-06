# Art direction — SokeriColony

The colony is drawn entirely at runtime: there are no texture files, no atlases and
no imported models. The shared plinth, materials and draw loop live in
`game/js/render/gl.js`; each structure's detail kit lives in
`game/js/render/structures.js`. This document is the single source of truth for how
the world should look. Change a kit by changing this file first.

## Style formula

> Biological machinery rendered as a pastel-lit microscopic diorama: matte slate
> housings tinted by one soft district accent each, a warm lavender tissue floor,
> and rounded, toy-like masses. Modern and friendly, never neon.
>
> The floor is one continuous organic surface. There is no checkerboard and no
> drawn tile lattice; the grid is implied by a single soft pip per cell and only
> becomes explicit as the hover and build-footprint highlight.

Two rules keep it coherent:

1. **Silhouette first.** Every structure must be identifiable as a black shape at
   32 px. Kits read by outline (tower, sphere, turret, gatetower), never by colour.
2. **Light is the detail.** Detail comes from rim light, seam lines and emissive
   cores, not from small geometry. Panel noise below ~0.15 world units is invisible
   at gameplay zoom and is not worth the vertices.

## Palette

| Role | Hex | Use |
| --- | --- | --- |
| Housing | `#3a3448` | Default body; slate with a violet bias, four parts accent |
| Housing shadow | `#211d2e` | Lower third of facades, underside plates |
| Roof | `#463f5b` | Light lid faces, so every silhouette has a soft top edge |
| Seam | `#6d6590` | Panel lines every third of a facade, plus a bevel on each corner |
| Floor — tissue | `#6b5f86` | Warm lavender ground, mottled, no tile borders |
| Floor — vessel | `#8a4a5c` | Pulsing blood channel |
| Floor — airway | `#3f7a8c` | Cool alveolar patch with a soft radial glow |
| Floor — capillary | `#7d6a68` | Warm intake patch |
| Floor — calcified | `#6d6f7a` | Grey scar with hairline cracks |
| Accent — bloodstream | `#7cf2d8` | Glucose, pipes, logistics glow, UI accent |
| Accent — brain | `#a78bfa` | Command, signal, memory |
| Accent — liver | `#ffd29b` | Storage, conversion |
| Accent — muscle | `#ff9ec4` | Defence, exertion |
| Hostile | `#ff8fa3` | Crises, blocked routes, stalled work |

Warm accents (`#ffd29b`) and cool accents (`#7cf2d8`) never share a single kit;
a building belongs to one district accent plus neutral slate. The interface uses
the same mint accent on a warm plum glass ground, so HUD and world read as one
material system.

## Materials

| Material | Albedo | Behaviour |
| --- | --- | --- |
| Housing | `#2b333d` | Matte, flat shading, no specular |
| Glazing | `#17323c` | Cool pane with a sky gradient, never a black hole |
| Emissive core | Accent | Feeds bloom at luminance > 0.85; never larger than 15 % of the kit |
| Pipe casing | Slate + 34 % accent | Cylinder, 0.15 radius, carries the accent core at 0.4 radius |
| Ground | Region + tile tint | Continuous surface; large slow tone drift only |
| Frame | 4× MSAA | The scene resolves into the post chain, so no edge stair-steps |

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
