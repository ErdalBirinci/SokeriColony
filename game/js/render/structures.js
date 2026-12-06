/**
 * Per-structure detail kits for the WebGL renderer.
 *
 * The shared foundation is drawn by gl.js; everything above the plinth is
 * composed here so each structure has its own silhouette, machinery and
 * material story. Only two primitives exist: axis-aligned boxes (`part`) and
 * vertical cylinders (`tube`). Coordinates are tile units, z is the renderer's
 * world height, and every kit stays inside dims.bx..bx+bw / by..by+bh except
 * thin masts and beacons.
 *
 * Materials: 0 matte, 0.5-0.9 painted, 1.2-1.5 steel trim, >1.5 polished
 * metal, >2.0 dark glass. Emissive stays on lamps, cores and gauges.
 */

const Z0 = 2.2;

/* --------------------------------------------------------------- helpers */

function deck(k, inset = 0.05) {
  const { part, palette, dims } = k;
  part(dims.bx + inset, dims.by + inset, Z0, dims.bw - inset * 2, dims.bh - inset * 2, 0.32, palette.dark, 0.25, palette.dark, 0);
}

function ladder(k, x, y, z, height, width = 0.16) {
  const { part, palette } = k;
  const rail = 0.035;
  part(x, y, z, rail, width, height, palette.frame, 1.3, palette.dark, 0);
  part(x + 0.09, y, z, rail, width, height, palette.frame, 1.3, palette.dark, 0);
  for (let i = 1; i < 5; i++) {
    part(x + 0.01, y + width * 0.2, z + (height / 5) * i, 0.08, width * 0.6, 0.03, palette.steel, 1.5, palette.dark, 0);
  }
}

function gauge(k, x, y, z, size = 0.14) {
  const { tube, part, palette, e } = k;
  tube(x, y, z, size, size, 0.08, palette.brass, 1.7, palette.lit, 0.45 * e);
  part(x + size * 0.35, y + size * 0.44, z + 0.08, size * 0.34, 0.02, 0.02, palette.lit, 1.8, palette.lit, 0.8 * e, 0.7);
}

function stripe(k, x, y, z, width) {
  const { part, palette, e } = k;
  part(x, y, z, width, 0.02, 0.07, palette.brass, 0.8, palette.lit, 0.18 * e);
  for (let i = 0; i < 4; i++) {
    part(x + 0.02 + i * (width / 4), y - 0.004, z, width / 8, 0.028, 0.075, palette.dark, 0.2, palette.dark, 0);
  }
}

function valveWheel(k, x, y, z, size = 0.3) {
  const { tube, part, palette, e } = k;
  tube(x, y, z, size, size, 0.06, palette.brass, 1.7, palette.lit, 0.5 * e);
  for (let i = 0; i < 4; i++) {
    part(x + size * 0.5 - 0.02, y + size * 0.5 - 0.02, z + 0.06, size * 0.92, 0.025, 0.025, palette.steel, 1.5, palette.dark, 0, (Math.PI / 4) * i);
  }
  tube(x + size * 0.44, y + size * 0.44, z + 0.06, 0.07, 0.07, 0.06, palette.steel, 1.6, palette.lit, 0.4 * e);
}

function bolts(k, x, y, z, count, span, axis = 'x') {
  const { part, palette } = k;
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const ox = axis === 'x' ? x + span * t : x;
    const oy = axis === 'x' ? y : y + span * t;
    part(ox, oy, z, 0.045, 0.045, 0.05, palette.steel, 1.6, palette.dark, 0);
  }
}

function pipeRun(k, x, y, z, length, size = 0.09, axis = 'x', color = null) {
  const { part, palette } = k;
  const c = color || palette.steel;
  if (axis === 'x') part(x, y, z, length, size, size, c, 1.4, palette.tint, 0.15 * k.e);
  else part(x, y, z, size, length, size, c, 1.4, palette.tint, 0.15 * k.e);
}

/* ------------------------------------------------------------------ kits */

function glucosePump(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  tube(cx - 0.2, cy - 0.2, Z0 + 0.32, 0.4, 0.4, H * 0.46, body, 0.5, tint, 0.05);
  tube(cx - 0.24, cy - 0.24, Z0 + 0.32 + H * 0.46, 0.48, 0.48, 0.5, cap, 1.4, glow, 0.22 * e);
  part(cx - 0.06, cy - 0.06, Z0 + 0.82 + H * 0.46, 0.12, 0.12, 0.22, steel, 1.6, glow, 0.5 * e, 0.4);
  // Intake hood and suction hose.
  part(dims.bx + dims.bw * 0.56, dims.by - 0.015, Z0 + 0.55, dims.bw * 0.38, 0.22, 0.65, frame, 1.2, tint, 0.08);
  part(dims.bx + dims.bw * 0.6, dims.by - 0.045, Z0 + 0.5, 0.09, 0.09, 0.75, dark, 0.2, dark, 0);
  for (let i = 0; i < 3; i++) {
    tube(dims.bx + dims.bw * 0.68 + i * 0.055, dims.by + 0.02, Z0 + 0.26 + i * 0.19, 0.1, 0.1, 0.18, brass, 1.5, tint, 0.1);
  }
  // Discharge elbow, gauge and status lamp.
  pipeRun(k, dims.bx - 0.02, cy - 0.04, Z0 + H * 0.34, 0.16, 0.1, 'x', brass);
  part(dims.bx - 0.02, cy + 0.02, Z0 + H * 0.34 - 0.02, 0.05, 0.05, 0.16, steel, 1.5, tint, 0.1);
  gauge(k, cx - 0.07, cy + 0.1, Z0 + H * 0.52, 0.15);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.72, 0.04, 0.04, 0.05, lit, 2.0, glow, 1.1 * e);
  part(cx - 0.1, cy - 0.1, Z0 + H * 0.72, 0.2, 0.2, 0.25, glass, 2.3, dark, 0);
  bolts(k, dims.bx + 0.02, dims.by + 0.02, Z0 + 0.34, 3, dims.bw - 0.04);
}

function alveolarVent(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glow, lit, tint, dark } = palette;
  deck(k);
  part(cx - 0.26, cy - 0.26, Z0 + 0.32, 0.52, 0.52, H * 0.34, body, 0.5, tint, 0.05);
  part(cx - 0.2, cy - 0.2, Z0 + 0.32 + H * 0.34, 0.4, 0.4, 0.16, frame, 1.3, tint, 0.1);
  // Louvered exchange stack.
  tube(cx - 0.16, cy - 0.16, Z0 + 0.32 + H * 0.5, 0.32, 0.32, H * 0.42, steel, 1.4, tint, 0.06);
  for (let i = 0; i < 5; i++) {
    part(cx - 0.22, cy - 0.2, Z0 + 0.55 + H * 0.5 + i * 0.12, 0.44, 0.034, 0.06, cap, 1.4, glow, 0.18 * e);
  }
  // Fan ring and hub.
  tube(cx - 0.22, cy - 0.22, Z0 + H * 0.92, 0.44, 0.44, 0.18, cap, 1.5, glow, 0.35 * e);
  tube(cx - 0.06, cy - 0.06, Z0 + H * 0.94, 0.12, 0.12, 0.1, lit, 1.8, glow, 0.75 * e);
  // Intake canopy and grille.
  part(cx - 0.3, cy - 0.02, Z0 + H * 0.72, 0.6, 0.18, 0.08, frame, 1.3, tint, 0.1);
  for (let i = 0; i < 4; i++) {
    part(cx - 0.26 + i * 0.14, cy - 0.04, Z0 + H * 0.42, 0.05, 0.06, 0.32, dark, 0.2, dark, 0);
  }
  part(cx - 0.03, cy - 0.03, Z0 + H * 0.98, 0.06, 0.06, 0.07, lit, 2.0, glow, 1.2 * e);
}

function adiposeTap(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  tube(cx - 0.12, cy - 0.12, Z0 + 0.32, 0.24, 0.24, H * 0.34, steel, 1.4, tint, 0.08);
  // Dome built from three shrinking drums so it reads as a mushroom.
  tube(cx - 0.3, cy - 0.3, Z0 + H * 0.55, 0.6, 0.6, H * 0.2, body, 0.55, tint, 0.05);
  tube(cx - 0.24, cy - 0.24, Z0 + H * 0.75, 0.48, 0.48, H * 0.12, cap, 1.3, glow, 0.2 * e);
  tube(cx - 0.16, cy - 0.16, Z0 + H * 0.87, 0.32, 0.32, H * 0.08, cap, 1.3, glow, 0.28 * e);
  part(cx - 0.03, cy - 0.03, Z0 + H * 0.95, 0.06, 0.06, 0.05, lit, 2.0, glow, 1.0 * e);
  // Tap body, spout and sample gauge.
  part(cx - 0.08, cy + 0.12, Z0 + H * 0.42, 0.16, 0.16, 0.42, brass, 1.5, tint, 0.15);
  part(cx - 0.05, cy + 0.26, Z0 + H * 0.36, 0.1, 0.1, 0.1, brass, 1.6, glow, 0.25 * e);
  gauge(k, cx - 0.32, cy - 0.08, Z0 + H * 0.45, 0.13);
  stripe(k, dims.bx + 0.02, dims.by + dims.bh - 0.2, Z0 + 0.36, dims.bw - 0.04);
  part(cx - 0.22, cy - 0.02, Z0 + H * 0.3, 0.44, 0.04, 0.05, glass, 2.2, dark, 0);
}

function mitochondrion(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark } = palette;
  deck(k);
  tube(cx - 0.16, cy - 0.16, Z0 + 0.32, 0.32, 0.32, H * 0.56, frame, 1.3, tint, 0.1);
  tube(cx - 0.09, cy - 0.09, Z0 + 0.32, 0.18, 0.18, H * 0.6, lit, 1.8, glow, 0.9 * e);
  // Cristae: radial fins around the core.
  for (let i = 0; i < 6; i++) {
    part(cx - 0.03, cy - 0.26, Z0 + 0.45, 0.06, 0.52, H * 0.48, body, 0.5, tint, 0.06, (Math.PI / 3) * i);
  }
  tube(cx - 0.24, cy - 0.24, Z0 + 0.32 + H * 0.52, 0.48, 0.48, 0.3, cap, 1.5, glow, 0.3 * e);
  tube(cx - 0.14, cy - 0.14, Z0 + 0.32 + H * 0.62, 0.28, 0.28, 0.35, steel, 1.5, tint, 0.1);
  // Heat sink ribs and exhaust stub.
  for (let i = 0; i < 3; i++) {
    part(cx - 0.22, cy - 0.18 + i * 0.14, Z0 + H * 0.8, 0.44, 0.05, 0.24, frame, 1.3, tint, 0.08);
  }
  tube(cx + 0.16, cy + 0.14, Z0 + H * 0.5, 0.08, 0.08, H * 0.28, dark, 0.2, dark, 0);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.98, 0.05, 0.05, 0.06, lit, 2.0, glow, 1.2 * e);
  bolts(k, dims.bx + 0.02, dims.by + 0.02, Z0 + 0.34, 4, dims.bw - 0.04);
}

function insulinGate(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  part(dims.bx, dims.by + 0.06, Z0 + 0.32, 0.12, dims.bh - 0.12, H * 0.66, frame, 1.3, tint, 0.1);
  part(dims.bx + dims.bw - 0.12, dims.by + 0.06, Z0 + 0.32, 0.12, dims.bh - 0.12, H * 0.66, frame, 1.3, tint, 0.1);
  part(dims.bx, dims.by + 0.06, Z0 + 0.32 + H * 0.62, dims.bw, 0.12, 0.18, cap, 1.4, glow, 0.28 * e);
  // Gate leaf: a dark receptor pane between the posts.
  part(dims.bx + 0.12, dims.by + 0.14, Z0 + 0.34, dims.bw - 0.24, 0.06, H * 0.5, glass, 2.25, dark, 0);
  part(cx - 0.02, dims.by + 0.1, Z0 + H * 0.35, 0.04, 0.08, H * 0.4, lit, 1.8, glow, 0.55 * e);
  valveWheel(k, cx - 0.16, dims.by + 0.02, Z0 + 0.32 + H * 0.7, 0.32);
  tube(cx - 0.06, cy - 0.06, Z0 + 0.32 + H * 0.76, 0.12, 0.12, 0.12, steel, 1.6, tint, 0.2);
  part(dims.bx + 0.16, dims.by + dims.bh - 0.14, Z0 + H * 0.3, 0.06, 0.06, 0.06, lit, 2.0, glow, 1.0 * e);
  part(dims.bx + dims.bw - 0.22, dims.by + dims.bh - 0.14, Z0 + H * 0.3, 0.06, 0.06, 0.06, brass, 1.7, glow, 0.7 * e);
  pipeRun(k, dims.bx - 0.02, cy - 0.03, Z0 + H * 0.16, 0.2, 0.08, 'x', brass);
  bolts(k, dims.bx + 0.02, dims.by + 0.02, Z0 + 0.34, 6, dims.bw - 0.04);
}

function musclePlant(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Twin contractile bundles, one taller than the other.
  tube(dims.bx + 0.1, dims.by + 0.14, Z0 + 0.32, 0.52, 0.52, H * 0.48, body, 0.55, tint, 0.04);
  tube(dims.bx + 0.74, dims.by + 0.12, Z0 + 0.32, 0.44, 0.44, H * 0.58, body, 0.55, tint, 0.04);
  for (let i = 0; i < 3; i++) {
    tube(dims.bx + 0.07, dims.by + 0.11, Z0 + 0.45 + i * H * 0.14, 0.58, 0.58, 0.06, frame, 1.4, tint, 0.12);
    tube(dims.bx + 0.72, dims.by + 0.1, Z0 + 0.45 + i * H * 0.17, 0.48, 0.48, 0.06, frame, 1.4, tint, 0.12);
  }
  // Piston rods and crossheads.
  tube(dims.bx + 0.3, dims.by + 0.34, Z0 + 0.32 + H * 0.48, 0.12, 0.12, H * 0.24, steel, 1.7, tint, 0.08);
  part(dims.bx + 0.2, dims.by + 0.24, Z0 + 0.32 + H * 0.68, 0.32, 0.32, 0.16, cap, 1.4, glow, 0.3 * e);
  tube(dims.bx + 0.92, dims.by + 0.28, Z0 + 0.32 + H * 0.58, 0.1, 0.1, H * 0.2, steel, 1.7, tint, 0.08);
  part(dims.bx + 0.84, dims.by + 0.2, Z0 + 0.32 + H * 0.74, 0.26, 0.26, 0.14, cap, 1.4, glow, 0.3 * e);
  // Heat block with fins, cable run and control cabinet.
  part(dims.bx + 0.06, dims.by + 0.86, Z0 + 0.32, dims.bw - 0.12, 0.32, H * 0.2, frame, 1.2, tint, 0.06);
  for (let i = 0; i < 5; i++) {
    part(dims.bx + 0.12 + i * 0.22, dims.by + 0.84, Z0 + 0.5, 0.05, 0.36, H * 0.16, steel, 1.5, tint, 0.08);
  }
  pipeRun(k, dims.bx + 0.4, dims.by + 0.02, Z0 + H * 0.3, dims.bw - 0.6, 0.07, 'x', dark);
  part(dims.bx + 0.02, dims.by + dims.bh - 0.3, Z0 + 0.32, 0.3, 0.26, H * 0.3, body, 0.5, tint, 0.04);
  part(dims.bx + 0.1, dims.by + dims.bh - 0.32, Z0 + 0.32 + H * 0.2, 0.14, 0.03, 0.1, lit, 1.8, glow, 0.7 * e);
  stripe(k, dims.bx + 0.4, dims.by + dims.bh - 0.05, Z0 + 0.34, dims.bw - 0.5);
  part(cx - 0.03, cy - 0.03, Z0 + H * 0.96, 0.05, 0.05, 0.06, lit, 2.0, glow, 1.0 * e);
}

function ketoneGenerator(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  part(dims.bx + 0.12, dims.by + 0.36, Z0 + 0.32, dims.bw - 0.5, dims.bh - 0.62, H * 0.52, body, 0.5, tint, 0.04);
  part(dims.bx + 0.16, dims.by + 0.4, Z0 + 0.32 + H * 0.5, dims.bw - 0.58, 0.28, 0.12, cap, 1.4, glow, 0.22 * e);
  // Fuel drums.
  for (let i = 0; i < 2; i++) {
    const x = dims.bx + 0.12 + i * 0.38;
    const h = H * (0.3 + i * 0.06);
    tube(x, dims.by + dims.bh - 0.48, Z0 + 0.32, 0.3, 0.3, h, body, 0.5, tint, 0.04);
    tube(x - 0.02, dims.by + dims.bh - 0.5, Z0 + 0.32 + h, 0.34, 0.34, 0.08, cap, 1.4, glow, 0.2 * e);
    tube(x + 0.01, dims.by + dims.bh - 0.47, Z0 + 0.32 + h * 0.4, 0.28, 0.28, 0.05, brass, 1.6, tint, 0.1);
  }
  // Flare stack with a hot tip.
  tube(dims.bx + dims.bw - 0.3, dims.by + 0.18, Z0 + 0.32, 0.14, 0.14, H * 1.05 + 8, steel, 1.5, tint, 0.1);
  part(dims.bx + dims.bw - 0.32, dims.by + 0.16, Z0 + 0.32 + H * 1.05 + 6, 0.18, 0.18, 0.22, lit, 2.0, glow, 1.3 * e);
  for (let i = 0; i < 3; i++) {
    tube(dims.bx + dims.bw - 0.32, dims.by + 0.16, Z0 + 0.5 + i * H * 0.3, 0.17, 0.17, 0.05, frame, 1.4, tint, 0.1);
  }
  // Valve wheel, manifold and vents.
  valveWheel(k, dims.bx + dims.bw - 0.64, dims.by + 0.12, Z0 + H * 0.5, 0.26);
  pipeRun(k, dims.bx + 0.2, dims.by + 0.3, Z0 + H * 0.3, dims.bw - 0.9, 0.08, 'x', brass);
  pipeRun(k, dims.bx + 0.2, dims.by + 0.3, Z0 + H * 0.3, dims.bw - 0.9, 0.04, 'x', glow);
  for (let i = 0; i < 3; i++) {
    part(dims.bx + 0.6 + i * 0.16, dims.by + 0.2, Z0 + H * 0.6, 0.09, 0.14, 0.1, dark, 0.2, dark, 0);
  }
  lampTop(k);
}

function lactateFermenter(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Round fermentation tank with banding.
  tube(cx - 0.4, cy - 0.4, Z0 + 0.32, 0.8, 0.8, H * 0.56, body, 0.55, tint, 0.04);
  for (let i = 0; i < 3; i++) {
    tube(cx - 0.42, cy - 0.42, Z0 + 0.45 + i * H * 0.16, 0.84, 0.84, 0.06, frame, 1.4, tint, 0.1);
  }
  tube(cx - 0.28, cy - 0.28, Z0 + 0.32 + H * 0.56, 0.56, 0.56, 0.12, cap, 1.4, glow, 0.25 * e);
  // Agitator motor and shaft.
  tube(cx - 0.14, cy - 0.14, Z0 + 0.32 + H * 0.68, 0.28, 0.28, H * 0.14, steel, 1.5, tint, 0.08);
  part(cx - 0.02, cy - 0.02, Z0 + 0.32 + H * 0.82, 0.04, 0.04, H * 0.28, steel, 1.6, tint, 0.05);
  // Vent stack, inlet/outlet and sample tap.
  tube(dims.bx + dims.bw - 0.22, dims.by + 0.2, Z0 + 0.32, 0.12, 0.12, H * 0.8, steel, 1.4, tint, 0.08);
  part(dims.bx + dims.bw - 0.24, dims.by + 0.18, Z0 + 0.32 + H * 0.8, 0.16, 0.16, 0.1, cap, 1.4, glow, 0.3 * e);
  pipeRun(k, dims.bx + 0.1, dims.by + 0.24, Z0 + H * 0.24, 0.45, 0.09, 'x', brass);
  pipeRun(k, dims.bx + dims.bw - 0.4, dims.by + dims.bh - 0.2, Z0 + H * 0.18, 0.3, 0.08, 'x', brass);
  gauge(k, dims.bx + 0.18, dims.by + dims.bh - 0.36, Z0 + H * 0.38, 0.14);
  ladder(k, dims.bx + 0.16, dims.by + 0.46, Z0 + 0.32, H * 0.5);
  lampTop(k);
}

function glycogenDepot(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Two ribbed silos of unequal height.
  tube(dims.bx + 0.08, dims.by + 0.18, Z0 + 0.32, 0.6, 0.6, H * 0.62, body, 0.55, tint, 0.04);
  tube(dims.bx + 0.66, dims.by + 0.1, Z0 + 0.32, 0.46, 0.46, H * 0.8, body, 0.55, tint, 0.04);
  for (let i = 0; i < 4; i++) {
    tube(dims.bx + 0.05, dims.by + 0.15, Z0 + 0.48 + i * H * 0.13, 0.66, 0.66, 0.05, frame, 1.4, tint, 0.09);
  }
  for (let i = 0; i < 3; i++) {
    tube(dims.bx + 0.63, dims.by + 0.07, Z0 + 0.5 + i * H * 0.2, 0.52, 0.52, 0.05, frame, 1.4, tint, 0.09);
  }
  tube(dims.bx + 0.02, dims.by + 0.14, Z0 + 0.32 + H * 0.62, 0.72, 0.72, 0.1, cap, 1.4, glow, 0.2 * e);
  tube(dims.bx + 0.6, dims.by + 0.06, Z0 + 0.32 + H * 0.8, 0.58, 0.58, 0.1, cap, 1.4, glow, 0.25 * e);
  // Connecting trunk, hatch, gauge strip and ladder.
  pipeRun(k, dims.bx + 0.5, dims.by + 0.44, Z0 + H * 0.36, 0.4, 0.08, 'x', brass);
  tube(dims.bx + 0.28, dims.by + 0.4, Z0 + 0.32 + H * 0.7, 0.18, 0.18, 0.06, steel, 1.6, tint, 0.1);
  part(dims.bx + 0.4, dims.by + 0.46, Z0 + 0.32 + H * 0.76, 0.04, 0.02, H * 0.3, lit, 1.8, glow, 0.5 * e);
  ladder(k, dims.bx + 0.12, dims.by + 0.5, Z0 + 0.32, H * 0.58);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.94, 0.05, 0.05, 0.06, lit, 2.0, glow, 1.0 * e);
  stripe(k, dims.bx + 0.42, dims.by + 0.62, Z0 + 0.34, 0.34);
}

function enzymeRefinery(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  part(dims.bx + 0.08, dims.by + 0.3, Z0 + 0.32, dims.bw - 0.16, dims.bh - 0.5, H * 0.38, body, 0.5, tint, 0.04);
  part(dims.bx + 0.12, dims.by + 0.26, Z0 + 0.32 + H * 0.38, dims.bw - 0.24, 0.24, 0.1, cap, 1.4, glow, 0.2 * e);
  // Comb of three flues.
  const flues = [0.7, 1.02, 0.86];
  for (let i = 0; i < 3; i++) {
    const x = dims.bx + 0.16 + i * 0.4;
    tube(x, dims.by + 0.1, Z0 + 0.32, 0.14, 0.14, H * flues[i], steel, 1.4, tint, 0.08);
    tube(x - 0.025, dims.by + 0.075, Z0 + 0.32 + H * flues[i], 0.19, 0.19, 0.08, cap, 1.4, glow, 0.3 * e);
    part(x - 0.01, dims.by + 0.09, Z0 + 0.32 + H * flues[i] + 0.07, 0.16, 0.16, 0.06, lit, 1.8, glow, 0.7 * e);
  }
  // Condenser coil: stacked rings around the middle flue.
  for (let i = 0; i < 4; i++) {
    tube(dims.bx + 0.42, dims.by + 0.36, Z0 + H * 0.35 + i * 0.12, 0.44, 0.44, 0.04, brass, 1.6, tint, 0.1);
  }
  pipeRun(k, dims.bx + 0.1, dims.by + 0.62, Z0 + H * 0.2, dims.bw - 0.3, 0.08, 'x', brass);
  part(dims.bx + 0.16, dims.by + dims.bh - 0.24, Z0 + 0.32, 0.36, 0.16, H * 0.2, frame, 1.3, tint, 0.08);
  part(dims.bx + 0.22, dims.by + dims.bh - 0.26, Z0 + 0.32 + H * 0.12, 0.18, 0.03, 0.06, lit, 1.8, glow, 0.7 * e);
  stripe(k, dims.bx + 0.18, dims.by + dims.bh - 0.03, Z0 + 0.34, dims.bw - 0.4);
}

function vesicleSilo(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Three pressure vessels, tallest in the middle.
  const vessels = [
    { x: 0.04, h: 0.46, d: 0.38 },
    { x: 0.47, h: 0.68, d: 0.42 },
    { x: 0.9, h: 0.54, d: 0.36 },
  ];
  vessels.forEach((v, i) => {
    const x = dims.bx + v.x;
    tube(x, dims.by + 0.16, Z0 + 0.32, v.d, v.d, H * v.h, body, 0.6, tint, 0.04);
    tube(x - 0.02, dims.by + 0.14, Z0 + 0.32 + H * v.h, v.d + 0.04, v.d + 0.04, 0.12, cap, 1.4, glow, 0.22 * e);
    tube(x + 0.03, dims.by + 0.19, Z0 + 0.32 + H * v.h * 0.45, v.d - 0.06, v.d - 0.06, 0.05, brass, 1.5, tint, 0.08);
    tube(x + v.d * 0.2, dims.by + 0.16 + v.d * 0.2, Z0 + 0.32 + H * v.h + 0.12, 0.07, 0.07, 0.2, steel, 1.6, tint, 0.1);
    part(x + v.d * 0.16, dims.by + 0.16 + v.d * 0.16, Z0 + 0.34 + H * v.h + 0.3, 0.05, 0.05, 0.05, lit, 2.0, glow, 0.9 * e);
  });
  // Manifold and relief header.
  pipeRun(k, dims.bx + 0.2, dims.by + 0.06, Z0 + H * 0.22, dims.bw - 0.36, 0.08, 'x', brass);
  pipeRun(k, dims.bx + 0.18, dims.by + 0.02, Z0 + H * 0.24, dims.bw - 0.32, 0.035, 'x', glow);
  part(dims.bx + 0.12, dims.by + 0.05, Z0 + H * 0.15, 0.05, 0.06, 0.08, steel, 1.5, tint, 0.1);
  part(dims.bx + 0.18, dims.by + dims.bh - 0.2, Z0 + 0.32, 0.32, 0.16, H * 0.18, frame, 1.3, tint, 0.08);
  gauge(k, dims.bx + 0.24, dims.by + dims.bh - 0.28, Z0 + H * 0.12, 0.12);
  bolts(k, dims.bx + 0.04, dims.by + 0.02, Z0 + 0.35, 5, dims.bw - 0.08);
}

function signalArray(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Equipment cabinet.
  part(dims.bx + 0.1, dims.by + dims.bh - 0.5, Z0 + 0.32, dims.bw - 0.4, 0.4, H * 0.28, body, 0.5, tint, 0.04);
  part(dims.bx + 0.16, dims.by + dims.bh - 0.52, Z0 + 0.32 + H * 0.18, 0.22, 0.03, 0.08, lit, 1.8, glow, 0.8 * e);
  part(dims.bx + 0.06, dims.by + dims.bh - 0.48, Z0 + H * 0.06, 0.04, 0.03, H * 0.24, steel, 1.5, tint, 0.1);
  // Three dishes on yokes: stacked discs read as shallow parabolas in iso.
  const dishes = [
    { x: 0.3, y: 0.34, r: 0.5, h: 0.62 },
    { x: 0.78, y: 0.26, r: 0.4, h: 0.48 },
    { x: 0.98, y: 0.64, r: 0.32, h: 0.4 },
  ];
  dishes.forEach((d, i) => {
    const x = dims.bx + d.x;
    const y = dims.by + d.y;
    part(x - 0.02, y - 0.02, Z0 + 0.32, 0.05, 0.05, H * d.h, steel, 1.5, tint, 0.1);
    const r = d.r;
    tube(x - r * 0.5, y - r * 0.5, Z0 + 0.32 + H * d.h, r, r, 0.07, frame, 1.5, glow, 0.2 * e);
    tube(x - r * 0.38, y - r * 0.38, Z0 + 0.32 + H * d.h + 0.07, r * 0.76, r * 0.76, 0.05, cap, 1.4, tint, 0.08);
    tube(x - 0.03, y - 0.03, Z0 + 0.32 + H * d.h + 0.12, 0.06, 0.06, 0.16, brass, 1.6, lit, 0.5 * e);
    part(x - 0.015, y - 0.015, Z0 + 0.32 + H * d.h + 0.28, 0.03, 0.03, 0.05, lit, 2.0, glow, 0.9 * e);
    part(x + r * 0.1, y - 0.02, Z0 + H * 0.2, 0.02, 0.02, 0.02, brass, 1.5, dark, 0);
    void i;
  });
  // Cable run to the mast.
  part(dims.bx + 0.42, dims.by + 0.44, Z0 + 0.36, 0.5, 0.025, 0.03, dark, 0.2, dark, 0);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.96, 0.04, 0.04, 0.05, lit, 2.0, glow, 1.0 * e);
}

function wasteVent(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Outflow into the host vessel.
  part(dims.bx - 0.06, cy - 0.12, Z0 + 0.2, dims.bw * 0.7, 0.24, 0.3, dark, 0.2, dark, 0);
  for (let i = 0; i < 5; i++) {
    part(dims.bx - 0.02, cy - 0.1 + i * 0.045, Z0 + 0.26, dims.bw * 0.56, 0.02, 0.05, steel, 1.5, tint, 0.12);
  }
  // Valve body and flow meter.
  tube(cx - 0.16, cy - 0.16, Z0 + 0.32, 0.32, 0.32, H * 0.34, body, 0.55, tint, 0.05);
  tube(cx - 0.2, cy - 0.2, Z0 + 0.32 + H * 0.34, 0.4, 0.4, 0.1, cap, 1.4, glow, 0.25 * e);
  valveWheel(k, cx - 0.11, cy - 0.11, Z0 + H * 0.42, 0.22);
  gauge(k, cx - 0.06, cy + 0.12, Z0 + H * 0.26, 0.12);
  // Exhaust stack and warning plate.
  tube(dims.bx + dims.bw - 0.2, dims.by + 0.1, Z0 + 0.32, 0.1, 0.1, H * 0.6, steel, 1.4, tint, 0.1);
  tube(dims.bx + dims.bw - 0.22, dims.by + 0.08, Z0 + 0.32 + H * 0.6, 0.14, 0.14, 0.08, cap, 1.4, glow, 0.3 * e);
  stripe(k, dims.bx + 0.02, dims.by + dims.bh - 0.16, Z0 + 0.34, dims.bw - 0.34);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.8, 0.04, 0.04, 0.05, lit, 2.0, glow, 1.0 * e);
}

function habitat(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark } = palette;
  deck(k);
  // Domestic block with a recessed upper floor.
  part(dims.bx + 0.06, dims.by + 0.16, Z0 + 0.32, dims.bw - 0.12, dims.bh - 0.34, H * 0.42, body, 0.55, tint, 0.04);
  part(dims.bx + 0.14, dims.by + 0.24, Z0 + 0.32 + H * 0.42, dims.bw - 0.28, dims.bh - 0.5, H * 0.3, body, 0.55, tint, 0.04);
  part(dims.bx + 0.08, dims.by + 0.18, Z0 + 0.32 + H * 0.71, dims.bw - 0.16, dims.bh - 0.38, 0.12, cap, 1.4, glow, 0.18 * e);
  // Two window rows and balcony slabs.
  for (let i = 0; i < 4; i++) {
    part(dims.bx + 0.14 + i * 0.28, dims.by + 0.115, Z0 + 0.45 + H * 0.14, 0.2, 0.02, 0.14, lit, 1.8, glow, 0.45 * e);
    part(dims.bx + 0.2 + i * 0.26, dims.by + 0.20, Z0 + 0.45 + H * 0.48, 0.16, 0.02, 0.12, glass, 2.1, glow, 0.25 * e);
  }
  for (let i = 0; i < 3; i++) {
    part(dims.bx + 0.1 + i * 0.38, dims.by + 0.08, Z0 + 0.32 + H * 0.4, 0.3, 0.08, 0.05, frame, 1.3, tint, 0.08);
  }
  // Stair core, door and roof vent.
  part(dims.bx + dims.bw - 0.26, dims.by + 0.08, Z0 + 0.32, 0.2, 0.26, H * 0.86, frame, 1.2, tint, 0.1);
  for (let i = 0; i < 4; i++) {
    part(dims.bx + dims.bw - 0.24, dims.by + 0.1, Z0 + 0.4 + i * H * 0.18, 0.16, 0.2, 0.04, cap, 1.3, tint, 0.1);
  }
  part(cx - 0.08, dims.by + 0.11, Z0 + 0.32, 0.16, 0.03, 0.3, glass, 2.2, dark, 0);
  tube(cx - 0.08, cy + 0.16, Z0 + 0.32 + H * 0.72, 0.16, 0.16, 0.18, steel, 1.5, tint, 0.1);
  part(cx, cy + 0.18, Z0 + 0.32 + H * 0.72 + 0.1, 0.02, 0.02, 0.05, lit, 2.0, glow, 0.6 * e);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.92, 0.04, 0.04, 0.05, lit, 2.0, glow, 1.0 * e);
}

function stemVat(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Cradle and glass bioreactor.
  part(dims.bx + 0.04, dims.by + 0.4, Z0 + 0.32, 0.16, dims.bh - 0.8, H * 0.3, frame, 1.3, tint, 0.08);
  part(dims.bx + dims.bw - 0.2, dims.by + 0.4, Z0 + 0.32, 0.16, dims.bh - 0.8, H * 0.3, frame, 1.3, tint, 0.08);
  tube(cx - 0.3, cy - 0.3, Z0 + 0.32 + H * 0.16, 0.6, 0.6, H * 0.54, glass, 2.4, dark, 0);
  tube(cx - 0.13, cy - 0.13, Z0 + 0.32 + H * 0.2, 0.26, 0.26, H * 0.44, lit, 1.8, glow, 0.6 * e);
  // Stirrer, motor and bubble column.
  tube(cx - 0.14, cy - 0.14, Z0 + 0.32 + H * 0.7, 0.28, 0.28, H * 0.12, steel, 1.5, tint, 0.08);
  part(cx - 0.02, cy - 0.02, Z0 + 0.32 + H * 0.7, 0.04, 0.04, 0.12, brass, 1.6, glow, 0.4 * e);
  for (let i = 0; i < 3; i++) {
    part(cx - 0.1 + i * 0.07, cy - 0.06, Z0 + 0.4 + i * H * 0.12, 0.06, 0.06, 0.06, lit, 2.0, glow, 0.8 * e);
  }
  tube(dims.bx + dims.bw - 0.24, dims.by + 0.24, Z0 + 0.32, 0.1, 0.1, H * 0.5, brass, 1.5, tint, 0.1);
  part(cx - 0.34, cy - 0.34, Z0 + 0.32 + H * 0.16, 0.68, 0.68, 0.06, cap, 1.4, glow, 0.3 * e);
  part(dims.bx + 0.2, dims.by + 0.14, Z0 + 0.32, 0.3, 0.12, H * 0.18, body, 0.5, tint, 0.04);
  part(dims.bx + 0.26, dims.by + 0.12, Z0 + 0.32 + H * 0.1, 0.16, 0.03, 0.06, lit, 1.8, glow, 0.7 * e);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.94, 0.05, 0.05, 0.06, lit, 2.0, glow, 1.1 * e);
}

function sensorTower(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  part(dims.bx + 0.1, dims.by + dims.bh - 0.56, Z0 + 0.32, 0.56, 0.42, H * 0.26, body, 0.5, tint, 0.04);
  part(dims.bx + 0.16, dims.by + dims.bh - 0.58, Z0 + 0.32 + H * 0.16, 0.24, 0.03, 0.08, lit, 1.8, glow, 0.7 * e);
  // Lattice mast: four legs and cross braces.
  const mx = dims.bx + 0.54;
  const my = dims.by + 0.38;
  for (let i = 0; i < 4; i++) {
    const ox = (i % 2) * 0.28;
    const oy = Math.floor(i / 2) * 0.28;
    part(mx + ox, my + oy, Z0 + 0.32, 0.05, 0.05, H * 0.86, steel, 1.5, tint, 0.08);
  }
  for (let h = 1; h <= 3; h++) {
    const z = Z0 + 0.32 + (H * 0.86 * h) / 4;
    part(mx - 0.02, my - 0.02, z, 0.34, 0.04, 0.04, frame, 1.4, tint, 0.1);
    part(mx - 0.02, my + 0.26, z, 0.34, 0.04, 0.04, frame, 1.4, tint, 0.1);
    part(mx - 0.02, my + 0.12, z, 0.04, 0.22, 0.04, frame, 1.4, tint, 0.1);
  }
  // Radar dish and feed horn.
  tube(mx + 0.05, my + 0.05, Z0 + 0.32 + H * 0.88, 0.56, 0.56, 0.06, frame, 1.5, glow, 0.2 * e);
  tube(mx + 0.11, my + 0.11, Z0 + 0.32 + H * 0.88 + 0.06, 0.44, 0.44, 0.05, cap, 1.4, tint, 0.08);
  tube(mx + 0.22, my + 0.22, Z0 + 0.32 + H * 0.88 + 0.11, 0.1, 0.1, 0.22, brass, 1.6, lit, 0.5 * e);
  part(mx + 0.24, my + 0.24, Z0 + 0.32 + H * 0.88 + 0.34, 0.06, 0.06, 0.12, lit, 2.0, glow, 1.2 * e);
  part(mx + 0.3, my + 0.3, Z0 + 0.32 + H * 0.94, 0.05, 0.05, 0.08, brass, 1.6, glow, 0.7 * e);
  // Cable down the mast.
  part(mx + 0.34, my + 0.04, Z0 + 0.36, 0.025, 0.025, H * 0.8, dark, 0.2, dark, 0);
  gauge(k, dims.bx + 0.18, dims.by + dims.bh - 0.42, Z0 + H * 0.1, 0.12);
  bolts(k, dims.bx + 0.04, dims.by + 0.02, Z0 + 0.35, 5, dims.bw - 0.08);
}

function repairNexus(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Low, wide platform with a central surgical hub.
  part(dims.bx + 0.06, dims.by + 0.4, Z0 + 0.32, dims.bw - 0.12, dims.bh - 0.8, H * 0.2, body, 0.5, tint, 0.04);
  tube(cx - 0.22, cy - 0.22, Z0 + 0.32 + H * 0.2, 0.44, 0.44, H * 0.28, frame, 1.3, tint, 0.08);
  tube(cx - 0.28, cy - 0.28, Z0 + 0.32 + H * 0.44, 0.56, 0.56, 0.08, cap, 1.4, glow, 0.25 * e);
  // Two articulated arms with surgical lamps.
  const arms = [
    { x: dims.bx + 0.16, y: dims.by + 0.26, dx: 0.34, dz: H * 0.34 },
    { x: dims.bx + dims.bw - 0.62, y: dims.by + 0.26, dx: 0.34, dz: H * 0.26 },
  ];
  arms.forEach((a, i) => {
    part(a.x, a.y, Z0 + 0.32 + H * 0.28, 0.1, 0.1, a.dz, steel, 1.5, tint, 0.08);
    part(a.x + a.dx * 0.5, a.y + 0.03, Z0 + 0.32 + H * 0.28 + a.dz, a.dx + 0.08, 0.08, 0.08, frame, 1.4, tint, 0.1, i ? -0.3 : 0.3);
    tube(a.x + a.dx, a.y + 0.24, Z0 + 0.32 + H * 0.28 + a.dz - 0.12, 0.2, 0.2, 0.08, steel, 1.6, tint, 0.1);
    part(a.x + a.dx + 0.03, a.y + 0.27, Z0 + 0.32 + H * 0.28 + a.dz - 0.16, 0.12, 0.12, 0.03, lit, 2.0, glow, 1.0 * e);
  });
  // Supply cabinet, cable coils and status ring.
  part(dims.bx + dims.bw - 0.26, dims.by + dims.bh - 0.44, Z0 + 0.32, 0.24, 0.26, H * 0.26, body, 0.5, tint, 0.05);
  for (let i = 0; i < 3; i++) {
    tube(dims.bx + 0.2 + i * 0.12, dims.by + dims.bh - 0.22, Z0 + 0.34, 0.1, 0.1, 0.04, brass, 1.5, tint, 0.15);
  }
  tube(cx - 0.06, cy - 0.06, Z0 + 0.32 + H * 0.5, 0.12, 0.12, 0.1, lit, 1.9, glow, 0.8 * e);
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.8, 0.04, 0.04, 0.05, lit, 2.0, glow, 1.0 * e);
}

function immuneBarracks(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Bunker with a stepped roof.
  part(dims.bx + 0.06, dims.by + 0.14, Z0 + 0.32, dims.bw - 0.12, dims.bh - 0.3, H * 0.36, body, 0.5, tint, 0.04);
  part(dims.bx + 0.16, dims.by + 0.24, Z0 + 0.32 + H * 0.36, dims.bw - 0.32, dims.bh - 0.44, H * 0.12, frame, 1.2, tint, 0.08);
  part(dims.bx + 0.06, dims.by + dims.bh - 0.3, Z0 + 0.34, dims.bw - 0.12, 0.12, 0.05, cap, 1.4, glow, 0.2 * e);
  // Turret ring, head and barrel.
  tube(cx - 0.24, cy - 0.24, Z0 + 0.32 + H * 0.48, 0.48, 0.48, H * 0.12, steel, 1.5, tint, 0.08);
  part(cx - 0.22, cy - 0.18, Z0 + 0.32 + H * 0.6, 0.44, 0.36, H * 0.2, body, 0.55, tint, 0.05);
  part(cx + 0.2, cy - 0.04, Z0 + 0.32 + H * 0.66, 0.34, 0.06, 0.06, dark, 1.2, dark, 0, -0.22);
  part(cx + 0.2, cy + 0.02, Z0 + 0.32 + H * 0.64, 0.3, 0.05, 0.05, steel, 1.6, tint, 0.1, -0.22);
  // Shield emitter posts.
  const posts = [
    [dims.bx + 0.08, dims.by + 0.08],
    [dims.bx + dims.bw - 0.2, dims.by + 0.08],
    [dims.bx + 0.08, dims.by + dims.bh - 0.24],
    [dims.bx + dims.bw - 0.2, dims.by + dims.bh - 0.24],
  ];
  posts.forEach(([x, y]) => {
    part(x, y, Z0 + 0.32, 0.1, 0.1, H * 0.3, frame, 1.4, tint, 0.08);
    tube(x, y - 0.02, Z0 + 0.32 + H * 0.3, 0.14, 0.14, 0.08, brass, 1.6, glow, 0.6 * e);
    part(x + 0.04, y + 0.02, Z0 + 0.32 + H * 0.38, 0.03, 0.03, 0.04, lit, 2.0, glow, 1.0 * e);
  });
  // Ammo drums and warning lamps.
  for (let i = 0; i < 2; i++) {
    tube(dims.bx + 0.12 + i * 0.18, dims.by + 0.44, Z0 + 0.32, 0.16, 0.16, H * 0.2, body, 0.5, tint, 0.04);
  }
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.9, 0.05, 0.05, 0.06, lit, 2.0, glow, 1.2 * e);
  stripe(k, dims.bx + 0.12, dims.by + dims.bh - 0.14, Z0 + 0.34, dims.bw - 0.24);
}

function brainCitadel(k) {
  const { part, tube, palette, dims, cx, cy, H, e } = k;
  const { body, frame, cap, steel, glass, glow, lit, tint, dark, brass } = palette;
  deck(k);
  // Three setback tiers, the only pyramid in the game.
  const tiers = [
    { x: 0, y: 0, w: 1, h: 1, z: H * 0.3 },
    { x: 0.16, y: 0.16, w: 0.68, h: 0.68, z: H * 0.25 },
    { x: 0.31, y: 0.31, w: 0.38, h: 0.38, z: H * 0.2 },
  ];
  let z = Z0 + 0.32;
  tiers.forEach((tr, i) => {
    const x = dims.bx + dims.bw * tr.x;
    const y = dims.by + dims.bh * tr.y;
    const w = dims.bw * tr.w;
    const h = dims.bh * tr.h;
    part(x, y, z, w, h, tr.z, body, 0.55, tint, 0.05);
    part(x + 0.04, y + 0.04, z + tr.z - 0.14, w - 0.08, h - 0.08, 0.14, cap, 1.4, glow, 0.28 * e);
    part(x + 0.08, y + 0.08, z + tr.z * 0.52, w - 0.16, 0.02, 0.09, lit, 1.8, glow, 0.45 * e);
    // Window ribbon on the front face.
    for (let j = 0; j < 3; j++) {
      part(x + 0.12 + j * ((w - 0.24) / 2.4), y - 0.01, z + tr.z * 0.66, 0.16, 0.02, 0.08, lit, 1.8, glow, 0.5 * e);
    }
    z += tr.z;
  });
  // Colonnade around the middle tier.
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    part(dims.bx + dims.bw * 0.16 + t * dims.bw * 0.6, dims.by + dims.bh * 0.14, Z0 + 0.32 + H * 0.3, 0.06, 0.06, H * 0.18, frame, 1.4, tint, 0.1);
    part(dims.bx + dims.bw * 0.16 + t * dims.bw * 0.6, dims.by + dims.bh * 0.82, Z0 + 0.32 + H * 0.3, 0.06, 0.06, H * 0.18, frame, 1.4, tint, 0.1);
  }
  // Crown: antenna array, beacon and spire.
  tube(cx - 0.12, cy - 0.12, z, 0.24, 0.24, H * 0.08, steel, 1.5, tint, 0.1);
  part(cx - 0.03, cy - 0.03, z + H * 0.08, 0.06, 0.06, H * 0.24, frame, 1.5, glow, 0.6 * e);
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i;
    part(cx - 0.03, cy - 0.03, z + H * 0.1, 0.04, 0.04, H * 0.12, brass, 1.6, tint, 0.1, a);
  }
  part(cx - 0.04, cy - 0.04, z + H * 0.32, 0.08, 0.08, 0.12, lit, 2.0, glow, 1.4 * e);
  part(cx - 0.02, cy - 0.02, z + H * 0.44, 0.04, 0.04, 0.1, lit, 2.0, glow, 1.0 * e);
  // Buttresses at the base.
  for (let i = 0; i < 4; i++) {
    const x = dims.bx + (i % 2 ? dims.bw - 0.18 : 0.02);
    const y = dims.by + (i > 1 ? dims.bh - 0.18 : 0.02);
    part(x, y, Z0 + 0.32, 0.16, 0.16, H * 0.16, frame, 1.2, tint, 0.08);
    part(x + 0.02, y + 0.02, Z0 + 0.32 + H * 0.14, 0.12, 0.12, 0.08, cap, 1.4, glow, 0.2 * e);
  }
}

function lampTop(k) {
  const { part, palette, cx, cy, H, e } = k;
  part(cx - 0.02, cy - 0.02, Z0 + H * 0.94, 0.05, 0.05, 0.06, palette.lit, 2.0, palette.glow, 1.0 * e);
}

/* --------------------------------------------------------------- export */

export function buildStructureDetail(kit, bd, def, time) {
  const { part, tube, mix, palette, dims } = kit;
  const k = {
    part,
    tube,
    mix,
    palette,
    dims,
    time,
    e: dims.e ?? 1,
    H: dims.H || 30,
    cx: dims.bx + dims.bw / 2,
    cy: dims.by + dims.bh / 2,
  };
  switch (bd.id) {
    case 'glucose_pump': glucosePump(k); break;
    case 'alveolar_vent': alveolarVent(k); break;
    case 'adipose_tap': adiposeTap(k); break;
    case 'mitochondrion': mitochondrion(k); break;
    case 'insulin_gate': insulinGate(k); break;
    case 'muscle_plant': musclePlant(k); break;
    case 'ketone_generator': ketoneGenerator(k); break;
    case 'lactate_fermenter': lactateFermenter(k); break;
    case 'glycogen_depot': glycogenDepot(k); break;
    case 'enzyme_refinery': enzymeRefinery(k); break;
    case 'vesicle_silo': vesicleSilo(k); break;
    case 'signal_array': signalArray(k); break;
    case 'waste_vent': wasteVent(k); break;
    case 'habitat': habitat(k); break;
    case 'stem_vat': stemVat(k); break;
    case 'sensor_tower': sensorTower(k); break;
    case 'repair_nexus': repairNexus(k); break;
    case 'immune_barracks': immuneBarracks(k); break;
    case 'brain_citadel': brainCitadel(k); break;
    default: break;
  }
}
