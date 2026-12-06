import { project, diamondPath, visibleBounds, screenToTile } from './iso.js';
import { TILE, REGIONS, RES, STRUCTURE, RESOURCES } from '../core/content.js';

/*
 * SokeriColony renderer, second generation.
 *
 * Visual language: a cold graphite body with a single emissive accent per
 * structure, glass roofs, a lit rim on every top face, capsule pipe tubes with
 * travelling packets, and an icon badge instead of a placeholder letter.
 */

const C = {
  bgTop: '#2c2444',
  bgBottom: '#141020',
  // Pastel diorama floor: the two tissue tones differ just enough to break up
  // banding, never enough to read as a checkerboard.
  tissue: '#413953',
  tissueAlt: '#443b57',
  vessel: '#6a3550',
  capillary: '#63494c',
  airway: '#2f5a6c',
  calcified: '#4b4a58',
  ink: '#f8f3ff',
  graphite: '#2f2a41',
};

const HEIGHTS = {
  mitochondrion: 34,
  muscle_plant: 38,
  ketone_generator: 40,
  lactate_fermenter: 36,
  glycogen_depot: 44,
  enzyme_refinery: 38,
  vesicle_silo: 34,
  insulin_gate: 28,
  glucose_pump: 30,
  alveolar_vent: 30,
  adipose_tap: 26,
  waste_vent: 22,
  habitat: 32,
  stem_vat: 36,
  sensor_tower: 62,
  signal_array: 46,
  repair_nexus: 32,
  immune_barracks: 38,
  brain_citadel: 84,
};

const REGION_LABEL_POS = {
  brain: [26, 3],
  liver: [8, 21],
  muscle: [38, 21],
  bloodstream: [20, 31],
};

const REGION_LINE = {
  brain: 'rgba(150, 170, 255, 0.5)',
  liver: 'rgba(240, 190, 110, 0.45)',
  muscle: 'rgba(255, 130, 140, 0.45)',
  bloodstream: 'rgba(120, 210, 230, 0.18)',
};

const CONTRAST_RES = {
  glucose: '#0072b2',
  oxygen: '#56b4e9',
  atp: '#e69f00',
  glycogen: '#009e73',
  lactate: '#cc79a7',
  protein: '#d55e00',
  lipids: '#f0e442',
};

/** Producers that emit floating motes. */
const EMITTERS = new Set([
  'glucose_pump', 'alveolar_vent', 'mitochondrion', 'muscle_plant',
  'ketone_generator', 'lactate_fermenter', 'enzyme_refinery', 'adipose_tap',
  'brain_citadel',
]);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 1.1, targetZoom: 1.1 };
    this.hover = null;
    this.shadowSprite = makeShadowSprite();
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.w = w;
    this.h = h;
  }

  pick(clientX, clientY) {
    return screenToTile(this.cam, this.canvas, clientX, clientY);
  }

  render(state, time, ui) {
    const ctx = this.ctx;
    const { cam, w, h, dpr } = this;
    this.contrast = !!ui.contrast;
    if (ui.reduceMotion) time = 0;
    const t = time / 1000;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Background: deep cold gradient with two soft light pools.
    const bg = ctx.createLinearGradient(0, 0, w * 0.35, h);
    bg.addColorStop(0, C.bgTop);
    bg.addColorStop(1, C.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const pool = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.42, Math.max(w, h) * 0.7);
    pool.addColorStop(0, 'rgba(124, 242, 216, 0.10)');
    pool.addColorStop(0.45, 'rgba(255, 158, 196, 0.06)');
    pool.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    const bounds = visibleBounds(cam, this.canvas, state.map.w, state.map.h);
    this.drawTiles(state, ctx, bounds, t);
    this.drawRegionBorders(state, ctx, bounds, t);
    this.drawPipes(state, ctx, t);
    this.drawBuildings(state, ctx, bounds, t);
    this.drawRegionLabels(state, ctx, bounds);
    this.drawOverlays(state, ctx, ui, t);

    ctx.restore();
    this.drawVignette(ctx, state, t);
  }

  /* ---------------- terrain ---------------- */

  drawTiles(state, ctx, b, t) {
    const { tiles, region, w } = state.map;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * w + x;
        const tile = tiles[i];
        const regKey = ['bloodstream', 'brain', 'liver', 'muscle'][region[i]];
        const reg = REGIONS[regKey];

        let base = (x + y) % 2 === 0 ? C.tissue : C.tissueAlt;
        if (tile === TILE.VESSEL) base = C.vessel;
        else if (tile === TILE.CAPILLARY) base = C.capillary;
        else if (tile === TILE.AIRWAY) base = C.airway;
        else if (tile === TILE.CALCIFIED) base = C.calcified;

        const corners = diamondPath(ctx, x, y);
        ctx.fillStyle = base;
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = reg.tint;
        ctx.fill();
        ctx.restore();

        // Lit top-left edge and a hairline seam: flat, cheap, modern.
        ctx.strokeStyle = 'rgba(214, 204, 255, 0.045)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        ctx.lineTo(corners[3].x, corners[3].y);
        ctx.lineTo(corners[2].x, corners[2].y);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(206, 196, 255, 0.028)';
        ctx.lineWidth = 0.7;
        diamondPath(ctx, x, y);
        ctx.stroke();

        if (tile === TILE.VESSEL) {
          const c = project(x + 0.5, y + 0.5);
          const pulse = 0.5 + 0.25 * Math.sin(t * 1.8 + x * 0.8 + y * 0.4);
          ctx.save();
          ctx.strokeStyle = `rgba(255, 92, 128, ${0.28 * pulse})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(c.x - 17, c.y + 1);
          ctx.lineTo(c.x + 17, c.y - 1);
          ctx.stroke();
          ctx.globalAlpha = 0.4 * pulse;
          ctx.strokeStyle = '#ff8ba3';
          ctx.lineWidth = 5;
          ctx.globalAlpha *= 0.35;
          ctx.stroke();
          ctx.restore();
        }

        if (tile === TILE.CAPILLARY) {
          const c = project(x + 0.5, y + 0.5);
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 200, 140, 0.42)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(c.x - 16, c.y);
          ctx.quadraticCurveTo(c.x, c.y + 3, c.x + 16, c.y);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 225, 180, 0.5)';
          ctx.beginPath();
          ctx.arc(c.x + 9, c.y + 1.4, 1.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (tile === TILE.AIRWAY) {
          const c = project(x + 0.5, y + 0.5);
          ctx.save();
          const a = 0.18 + 0.1 * Math.sin(t * 1.4 + y * 0.9);
          ctx.fillStyle = `rgba(110, 220, 255, ${a})`;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 13, 5.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(150, 235, 255, ${a + 0.12})`;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 8, 3.4, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (tile === TILE.CALCIFIED) {
          const c = project(x + 0.5, y + 0.5);
          ctx.save();
          ctx.strokeStyle = 'rgba(200, 215, 230, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x - 12, c.y - 1);
          ctx.lineTo(c.x - 4, c.y + 5);
          ctx.lineTo(c.x + 6, c.y - 4);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  drawRegionBorders(state, ctx, b, t) {
    const { region, w } = state.map;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * w + x;
        const reg = region[i];
        const p = project(x, y);
        const pR = project(x + 1, y);
        const pB = project(x, y + 1);
        const key = ['bloodstream', 'brain', 'liver', 'muscle'][reg];
        const differs = (nx, ny) => nx < 0 || ny < 0 || nx >= state.map.w || ny >= state.map.h || region[ny * w + nx] !== reg;
        if (!differs(x - 1, y) && !differs(x, y - 1)) continue;
        ctx.save();
        ctx.strokeStyle = REGION_LINE[key];
        ctx.lineWidth = 1.1;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -t * 6;
        if (differs(x - 1, y)) {
          ctx.beginPath();
          ctx.moveTo((p.x + pB.x) / 2, (p.y + pB.y) / 2);
          ctx.lineTo((p.x + pR.x) / 2, (p.y + pR.y) / 2);
          ctx.stroke();
        }
        if (differs(x, y - 1)) {
          ctx.beginPath();
          ctx.moveTo((p.x + pR.x) / 2, (p.y + pR.y) / 2);
          ctx.lineTo((project(x + 1, y + 1).x + pR.x) / 2, (project(x + 1, y + 1).y + pR.y) / 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  /* ---------------- pipes ---------------- */

  drawPipes(state, ctx, t) {
    const W = state.map.w;
    const H = state.map.h;
    const cells = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
    const cellSet = new Set(cells);
    ctx.lineCap = 'round';

    for (const i of cells) {
      const x = i % W;
      const y = (i - x) / W;
      const bag = state.pipes[i];
      let dominant = null;
      let best = 1.2;
      for (const r of RESOURCES) {
        if (bag[r] > best && r !== 'lactate') {
          best = bag[r];
          dominant = r;
        }
      }
      const a = project(x + 0.5, y + 0.5);
      const links = [];
      if (x < W - 1 && cellSet.has(i + 1)) links.push({ p: project(x + 1.5, y + 0.5), n: i + 1 });
      if (x > 0 && cellSet.has(i - 1)) links.push({ p: project(x - 0.5, y + 0.5), n: i - 1 });
      if (y < H - 1 && cellSet.has(i + W)) links.push({ p: project(x + 0.5, y + 1.5), n: i + W });
      if (y > 0 && cellSet.has(i - W)) links.push({ p: project(x + 0.5, y - 0.5), n: i - W });
      const conduit = state.conduits && state.conduits[i];
      const width = conduit ? 9.5 : 7;
      const accent = conduit ? '#b9a6ff' : '#ff9db2';

      // Casing.
      ctx.strokeStyle = 'rgba(4, 7, 11, 0.9)';
      ctx.lineWidth = width + 4;
      for (const l of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + 1.5);
        ctx.lineTo(l.p.x, l.p.y + 1.5);
        ctx.stroke();
      }

      // Tube body.
      ctx.strokeStyle = conduit ? 'rgba(120, 110, 190, 0.55)' : 'rgba(120, 60, 78, 0.6)';
      ctx.lineWidth = width;
      for (const l of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(l.p.x, l.p.y);
        ctx.stroke();
      }

      // Emissive core: a wide soft halo plus a crisp centre line.
      const color = dominant ? (this.contrast && CONTRAST_RES[dominant]) || RES[dominant].color : accent;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = dominant ? 0.22 : 0.16;
      ctx.lineWidth = width * 1.1;
      for (const l of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(l.p.x, l.p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = dominant ? 0.9 : 0.6;
      ctx.lineWidth = width * 0.26;
      for (const l of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(l.p.x, l.p.y);
        ctx.stroke();
      }
      ctx.restore();

      // A single travelling packet per link keeps the network legible.
      if (links.length && i % 2 === 0) {
        const r = dominant || 'atp';
        const rc = (this.contrast && CONTRAST_RES[r]) || RES[r].color;
        for (const l of links) {
          const other = state.pipes[l.n] || {};
          const forward = (bag[r] || 0) >= (other[r] || 0);
          const phase = (t * (conduit ? 0.5 : 0.3) + (i % 5) * 0.21) % 1;
          const u = forward ? phase : 1 - phase;
          const px = a.x + (l.p.x - a.x) * u;
          const py = a.y + (l.p.y - a.y) * u;
          ctx.fillStyle = rc;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(px, py, 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      // Junction stud.
      ctx.fillStyle = conduit ? '#d9ccff' : '#ffc4d2';
      ctx.beginPath();
      ctx.arc(a.x, a.y, conduit ? 2.6 : 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(32, 27, 47, 0.88)';
      ctx.beginPath();
      ctx.arc(a.x, a.y, conduit ? 1.1 : 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------------- buildings ---------------- */

  drawBuildings(state, ctx, b, t) {
    const list = state.buildings
      .filter((bd) => {
        const def = STRUCTURE[bd.id];
        return bd.x + def.w >= b.x0 - 1 && bd.x <= b.x1 + 1 && bd.y + def.h >= b.y0 - 1 && bd.y <= b.y1 + 1;
      })
      .sort((p, q) => {
        const dp = p.x + p.y + STRUCTURE[p.id].w + STRUCTURE[p.id].h;
        const dq = q.x + q.y + STRUCTURE[q.id].w + STRUCTURE[q.id].h;
        return dp - dq || p.uid - q.uid;
      });
    for (const bd of list) this.drawBuilding(state, ctx, bd, t);
  }

  drawBuilding(state, ctx, bd, t) {
    const def = STRUCTURE[bd.id];
    const h = HEIGHTS[bd.id] || 30;
    const tint = def.tint;
    const stalled = bd.on === false || bd.stalled;
    const accent = stalled ? '#ff7a7a' : tint;

    const base = project(bd.x, bd.y);
    const right = project(bd.x + def.w, bd.y);
    const front = project(bd.x + def.w, bd.y + def.h);
    const left = project(bd.x, bd.y + def.h);
    const cx = (base.x + right.x + front.x + left.x) / 4;
    const cy = (base.y + right.y + front.y + left.y) / 4;

    // Ground shadow from a cached sprite.
    ctx.save();
    ctx.globalAlpha = 0.5 + Math.min(0.2, def.w * 0.04);
    ctx.drawImage(this.shadowSprite, cx - 62, cy - 14, 124, 56);
    ctx.restore();

    // Foundation.
    diamondPath(ctx, bd.x + 0.06, bd.y + 0.06, def.w - 0.12, def.h - 0.12);
    const fg = ctx.createLinearGradient(base.x, base.y, front.x, front.y);
    fg.addColorStop(0, '#3a3350');
    fg.addColorStop(1, '#2a2540');
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = hexA(accent, 0.28);
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Top geometry.
    const up = (p) => ({ x: p.x, y: p.y - h });
    const bR = up(right);
    const bF = up(front);
    const bL = up(left);
    const bB = up(base);

    // Left face.
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(front.x, front.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bL.x, bL.y);
    ctx.closePath();
    const gL = ctx.createLinearGradient(bL.x, bL.y, left.x, left.y);
    gL.addColorStop(0, mix(tint, C.graphite, 0.5));
    gL.addColorStop(1, mix(tint, C.graphite, 0.82));
    ctx.fillStyle = gL;
    ctx.fill();

    // Right face.
    ctx.beginPath();
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.closePath();
    const gR = ctx.createLinearGradient(bF.x, bF.y, front.x, front.y);
    gR.addColorStop(0, mix(tint, C.graphite, 0.66));
    gR.addColorStop(1, mix(tint, C.graphite, 0.93));
    ctx.fillStyle = gR;
    ctx.fill();

    // Lit corner.
    ctx.beginPath();
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.strokeStyle = hexA(accent, stalled ? 0.3 : 0.55);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Horizontal light band.
    const bandY = h * 0.42;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y - bandY);
    ctx.lineTo(front.x, front.y - bandY);
    ctx.lineTo(right.x, right.y - bandY);
    ctx.strokeStyle = hexA(accent, stalled ? 0.08 : 0.18);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glass roof.
    ctx.beginPath();
    ctx.moveTo(bB.x, bB.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bL.x, bL.y);
    ctx.closePath();
    const gT = ctx.createLinearGradient(bB.x, bB.y, bF.x, bF.y);
    gT.addColorStop(0, mix(tint, '#3a3352', 0.42));
    gT.addColorStop(0.5, mix(tint, '#332d49', 0.58));
    gT.addColorStop(1, mix(tint, '#2b2640', 0.7));
    ctx.fillStyle = gT;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stalled ? 'rgba(255, 140, 140, 0.55)' : 'rgba(220, 245, 255, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Emissive rim under the roof.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bL.x, bL.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.strokeStyle = hexA(accent, 0.2);
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bL.x, bL.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.strokeStyle = hexA(accent, 0.95);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // Specular sweep across the glass.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bB.x, bB.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bL.x, bL.y);
    ctx.closePath();
    const sg = ctx.createLinearGradient(bB.x, bB.y, bF.x, bF.y);
    sg.addColorStop(0.12, 'rgba(255, 255, 255, 0)');
    sg.addColorStop(0.34, 'rgba(255, 255, 255, 0.13)');
    sg.addColorStop(0.52, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();

    // Inset roof line.
    ctx.save();
    ctx.translate(0, -h);
    diamondPath(ctx, bd.x + 0.2, bd.y + 0.2, Math.max(0.3, def.w - 0.4), Math.max(0.3, def.h - 0.4));
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // Larger structures get a stepped upper tier so the skyline has mass
    // instead of a field of identical cubes.
    const tierLift = def.w * def.h >= 4 && def.id !== 'brain_citadel' ? h * 0.34 : 0;
    if (tierLift > 0) {
      const ix = bd.x + def.w * 0.24;
      const iy = bd.y + def.h * 0.24;
      const iw = def.w * 0.52;
      const ih = def.h * 0.52;
      const p = (x, y, z) => {
        const q = project(x, y);
        return { x: q.x, y: q.y - z };
      };
      const u0 = p(ix, iy, h);
      const u1 = p(ix + iw, iy, h);
      const u2 = p(ix + iw, iy + ih, h);
      const u3 = p(ix, iy + ih, h);
      const t0 = p(ix, iy, h + tierLift);
      const t1 = p(ix + iw, iy, h + tierLift);
      const t2 = p(ix + iw, iy + ih, h + tierLift);
      const t3 = p(ix, iy + ih, h + tierLift);

      ctx.beginPath();
      ctx.moveTo(u3.x, u3.y);
      ctx.lineTo(u2.x, u2.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.closePath();
      const lg = ctx.createLinearGradient(t3.x, t3.y, u3.x, u3.y);
      lg.addColorStop(0, mix(tint, C.graphite, 0.58));
      lg.addColorStop(1, mix(tint, C.graphite, 0.86));
      ctx.fillStyle = lg;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(u2.x, u2.y);
      ctx.lineTo(u1.x, u1.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.closePath();
      const rg2 = ctx.createLinearGradient(t2.x, t2.y, u2.x, u2.y);
      rg2.addColorStop(0, mix(tint, C.graphite, 0.72));
      rg2.addColorStop(1, mix(tint, C.graphite, 0.93));
      ctx.fillStyle = rg2;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(t0.x, t0.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.closePath();
      const tg = ctx.createLinearGradient(t0.x, t0.y, t2.x, t2.y);
      tg.addColorStop(0, hexA(accent, 0.42));
      tg.addColorStop(1, hexA(accent, 0.1));
      ctx.fillStyle = tg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(225, 245, 255, 0.4)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    this.drawFaceDetail(ctx, bd, def, { cx, cy, h, tint: accent, t, stalled, left, right, front, bF, bR });

    this.drawKit(ctx, bd, def, { cx, cy, h: h + tierLift, tint: accent, t, stalled, bB, bR, bF, bL });

    // Icon badge.
    this.drawBadge(ctx, def.glyph, cx, cy - h - tierLift - 4, 9.5, accent, stalled);

    // Starvation reads as a pulsing strip along the foundation's front edges,
    // so it hugs the building instead of floating across the facade.
    if (bd.efficiency !== undefined && !stalled && bd.efficiency < 0.6) {
      const eff = Math.max(0, Math.min(1, bd.efficiency || 0));
      const warm = eff > 0.4;
      const pulse = 0.45 + 0.22 * Math.sin(t * 3.2 + bd.x);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = warm ? `rgba(245, 194, 107, ${pulse})` : `rgba(251, 113, 133, ${pulse + 0.2})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(front.x, front.y);
      ctx.lineTo(right.x, right.y);
      ctx.stroke();
      ctx.strokeStyle = warm ? 'rgba(255, 226, 170, 0.9)' : 'rgba(255, 190, 200, 0.9)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(front.x, front.y);
      ctx.lineTo(right.x, right.y);
      ctx.stroke();
      ctx.restore();
    }

    // Status LED.
    if (stalled) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t * 5);
      ctx.fillStyle = '#ff6b6b';
      ctx.shadowColor = '#ff6b6b';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(cx, cy - h - tierLift - 22, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (EMITTERS.has(def.id) && !stalled && (bd.efficiency ?? 1) > 0.18) {
      this.drawMotes(ctx, cx, cy - h, t, bd.uid, accent);
    }
  }

  drawMotes(ctx, cx, cy, t, uid, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      const life = ((t * 0.22 + uid * 0.37 + i * 0.33) % 1);
      const rise = life * 26;
      const drift = Math.sin((t + uid + i) * 1.6) * 7;
      ctx.globalAlpha = (1 - life) * 0.55;
      ctx.beginPath();
      ctx.arc(cx + drift, cy - 6 - rise, 1.5 - life * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- per-structure kits ---------------- */

  drawKit(ctx, bd, def, g) {
    const { cx, cy, h, tint, t, stalled } = g;
    const topY = cy - h;
    const glow = stalled ? '#ff8f8f' : tint;
    const line = (pts, width = 2, alpha = 0.75) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = hexA('#eaf7ff', alpha);
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    };

    switch (def.id) {
      case 'brain_citadel': {
        // A tapered core tower rising out of the roof, with signal rings.
        const tw = 1.02;
        const tx = bd.x + 1.5 - tw / 2;
        const ty = bd.y + 1.5 - tw / 2;
        const p3 = (x, y, z) => {
          const q = project(x, y);
          return { x: q.x, y: q.y - z };
        };
        const z0 = h;
        const z1 = h + 44;
        const c0 = p3(tx, ty, z0);
        const c1 = p3(tx + tw, ty, z0);
        const c2 = p3(tx + tw, ty + tw, z0);
        const c3 = p3(tx, ty + tw, z0);
        const d2 = p3(tx + tw, ty + tw, z1);
        const d3 = p3(tx, ty + tw, z1);
        const d1 = p3(tx + tw, ty, z1);
        const d0 = p3(tx, ty, z1);

        ctx.beginPath();
        ctx.moveTo(c3.x, c3.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.lineTo(d3.x, d3.y);
        ctx.closePath();
        ctx.fillStyle = mix(tint, C.graphite, 0.42);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(c2.x, c2.y);
        ctx.lineTo(c1.x, c1.y);
        ctx.lineTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.closePath();
        ctx.fillStyle = mix(tint, C.graphite, 0.68);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(d0.x, d0.y);
        ctx.lineTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.lineTo(d3.x, d3.y);
        ctx.closePath();
        ctx.fillStyle = hexA(tint, 0.55);
        ctx.fill();
        ctx.strokeStyle = 'rgba(230, 250, 255, 0.6)';
        ctx.lineWidth = 0.9;
        ctx.stroke();

        ctx.save();
        const col = ctx.createLinearGradient(cx, topY - 6, cx, topY - 58);
        col.addColorStop(0, hexA(tint, 0.15));
        col.addColorStop(0.6, hexA(tint, 0.9));
        col.addColorStop(1, 'rgba(235, 255, 255, 0.95)');
        ctx.fillStyle = col;
        ctx.fillRect(cx - 1.4, topY - 58, 2.8, 48);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(cx, topY - 14 - i * 14, 7 - i * 1.4, 3 - i * 0.5, 0, 0, Math.PI * 2);
          ctx.strokeStyle = hexA(tint, 0.65 - i * 0.12);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, topY - 62, 3.4 + Math.sin(t * 2) * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = '#eaffff';
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'sensor_tower': {
        line([[cx, topY + 4], [cx, topY - 30]], 2.4, 0.6);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, topY - 34, 9, -0.35, Math.PI + 0.35);
        ctx.strokeStyle = hexA(tint, 0.9);
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.strokeStyle = hexA(tint, 0.4);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, topY - 34, 14, -0.5, Math.PI + 0.5);
        ctx.stroke();
        const sweep = t * 1.3;
        ctx.beginPath();
        ctx.moveTo(cx, topY - 34);
        ctx.lineTo(cx + Math.cos(sweep) * 15, topY - 34 + Math.sin(sweep) * 6);
        ctx.strokeStyle = hexA('#dffbff', 0.5);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'signal_array': {
        line([[cx, topY + 4], [cx, topY - 26]], 2, 0.55);
        ctx.save();
        for (let r = 0; r < 3; r++) {
          const a = 0.6 - r * 0.16 + Math.sin(t * 2 - r) * 0.12;
          ctx.beginPath();
          ctx.arc(cx, topY - 26, 6 + r * 6, -1.05, 1.05);
          ctx.strokeStyle = hexA(tint, a);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.fillStyle = glow;
        ctx.shadowColor = glow;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, topY - 26, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'mitochondrion': {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 2, 14, 7, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(32, 27, 47, 0.60)';
        ctx.fill();
        ctx.strokeStyle = hexA(tint, 0.8);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 9, topY + 3);
        ctx.lineTo(cx - 4, topY - 2);
        ctx.lineTo(cx + 1, topY + 4);
        ctx.lineTo(cx + 6, topY - 1);
        ctx.lineTo(cx + 9, topY + 3);
        ctx.strokeStyle = '#c9ffe3';
        ctx.lineWidth = 1.4;
        ctx.shadowColor = tint;
        ctx.shadowBlur = 7;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'muscle_plant': {
        for (let i = -1; i <= 1; i++) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx + i * 15, topY + 2, 7, Math.PI * 0.15, Math.PI * 0.85);
          ctx.strokeStyle = hexA(tint, 0.75);
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx + i * 15, topY + 2, 3, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(30, 25, 44, 0.75)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(235, 250, 255, 0.4)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'ketone_generator':
      case 'lactate_fermenter': {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 3, 16, 8, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(tint, 0.65);
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 3, 10, 5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexA('#eaf7ff', 0.3);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, topY + 3, 4 + Math.sin(t * 2.4) * 1.2, 0, Math.PI * 2);
        ctx.fillStyle = hexA(tint, 0.55);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'glycogen_depot':
      case 'vesicle_silo': {
        for (let r = 0; r < 2; r++) {
          for (let c = -1; c <= 1; c++) {
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(cx + c * 13, topY + 2 + r * 9, 4.6, 2.6, 0, 0, Math.PI * 2);
            ctx.fillStyle = hexA(tint, 0.55 - r * 0.12);
            ctx.fill();
            ctx.strokeStyle = 'rgba(240, 250, 255, 0.35)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
            ctx.restore();
          }
        }
        break;
      }
      case 'enzyme_refinery': {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - 12, topY + 1);
        ctx.lineTo(cx + 12, topY + 1);
        ctx.lineTo(cx + 5, topY + 10);
        ctx.lineTo(cx - 5, topY + 10);
        ctx.closePath();
        ctx.fillStyle = hexA(tint, 0.35);
        ctx.fill();
        ctx.strokeStyle = 'rgba(235, 250, 255, 0.45)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, topY + 12);
        ctx.lineTo(cx, topY + 16);
        ctx.strokeStyle = hexA(tint, 0.8);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'glucose_pump': {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 3, 11, 5.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(30, 25, 44, 0.65)';
        ctx.fill();
        ctx.strokeStyle = hexA(tint, 0.85);
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, topY + 3, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = hexA(tint, 0.5);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx, topY - 2);
        ctx.lineTo(cx, topY + 8);
        ctx.strokeStyle = 'rgba(12, 18, 24, 0.75)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'alveolar_vent': {
        ctx.save();
        for (let r = 0; r < 3; r++) {
          ctx.beginPath();
          ctx.arc(cx - 6 + r * 6, topY + 2, 6, Math.PI * 1.15, Math.PI * 1.85);
          ctx.strokeStyle = hexA(tint, 0.75 - r * 0.12);
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'adipose_tap': {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, topY - 4);
        ctx.quadraticCurveTo(cx + 7, topY + 3, cx, topY + 8);
        ctx.quadraticCurveTo(cx - 7, topY + 3, cx, topY - 4);
        ctx.fillStyle = hexA(tint, 0.45);
        ctx.fill();
        ctx.strokeStyle = hexA('#f6ffcf', 0.6);
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'waste_vent': {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, topY + 2, 7, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(tint, 0.7);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 5, topY + 2);
        ctx.lineTo(cx + 5, topY + 2);
        ctx.moveTo(cx, topY - 3);
        ctx.lineTo(cx, topY + 7);
        ctx.strokeStyle = 'rgba(240, 250, 255, 0.4)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'insulin_gate': {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 2, 11, 5.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(tint, 0.8);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, topY + 2, 6, 3, 0, 0, Math.PI * 2);
        ctx.fillStyle = hexA(tint, 0.4);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'habitat':
      case 'stem_vat': {
        for (let c = -1; c <= 1; c++) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx + c * 13 - 5, topY + 6);
          ctx.lineTo(cx + c * 13 - 5, topY + 6 - 7);
          ctx.arc(cx + c * 13, topY + 6 - 7, 5, Math.PI, 0);
          ctx.lineTo(cx + c * 13 + 5, topY + 6);
          ctx.closePath();
          ctx.fillStyle = hexA(tint, 0.22);
          ctx.fill();
          ctx.strokeStyle = 'rgba(235, 250, 255, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'repair_nexus': {
        ctx.save();
        ctx.strokeStyle = hexA('#d8fff2', 0.8);
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 6, topY + 2);
        ctx.lineTo(cx + 6, topY + 2);
        ctx.moveTo(cx, topY - 4);
        ctx.lineTo(cx, topY + 8);
        ctx.shadowColor = tint;
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'immune_barracks': {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, topY - 5);
        ctx.lineTo(cx + 8, topY - 1);
        ctx.lineTo(cx + 8, topY + 5);
        ctx.quadraticCurveTo(cx, topY + 11, cx - 8, topY + 5);
        ctx.lineTo(cx - 8, topY - 1);
        ctx.closePath();
        ctx.fillStyle = hexA(tint, 0.28);
        ctx.fill();
        ctx.strokeStyle = hexA('#ffe6ea', 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        break;
      }
      default:
        break;
    }
  }

  /** Front-face fittings: portholes, gauges and windows that read at 1×1. */
  drawFaceDetail(ctx, bd, def, g) {
    const { h, tint, t, stalled, left, right, front } = g;
    if (h < 18) return;
    const scale = Math.min(1.35, 0.75 + def.w * 0.2);
    const lfx = (left.x + front.x) / 2;
    const lfy = (left.y + front.y) / 2 - h * 0.45;
    const rfx = (front.x + right.x) / 2;
    const rfy = (front.y + right.y) / 2 - h * 0.45;

    const ring = (x, y, r, alpha, spin) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = hexA(tint, alpha);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(spin) * r * 0.8, y + Math.sin(spin) * r * 0.5);
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };

    const lights = (x, y, n, spread) => {
      ctx.save();
      for (let i = 0; i < n; i++) {
        const on = !stalled && (i / n) < 0.85;
        ctx.fillStyle = on ? hexA(tint, 0.85) : 'rgba(255, 255, 255, 0.12)';
        const px = x - spread / 2 + (i / Math.max(1, n - 1)) * spread;
        ctx.beginPath();
        ctx.roundRect(px - 1.4, y - 1.6, 2.8, 3.2, 1);
        ctx.fill();
      }
      ctx.restore();
    };

    switch (def.id) {
      case 'glucose_pump':
      case 'adipose_tap':
        ring(lfx, lfy, 4.6 * scale, 0.55, t * 2.2);
        break;
      case 'alveolar_vent':
        ctx.save();
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(lfx - 4.5, lfy - 3 + i * 3);
          ctx.lineTo(lfx + 4.5, lfy - 3 + i * 3);
          ctx.strokeStyle = 'rgba(230, 248, 255, 0.35)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
        break;
      case 'waste_vent':
        ring(rfx, rfy, 3.4 * scale, 0.5, -t * 1.6);
        break;
      case 'habitat':
      case 'stem_vat':
        lights(rfx, rfy, 3, 14 * scale);
        break;
      case 'immune_barracks':
        lights(rfx, rfy, 4, 16 * scale);
        lights(lfx, lfy, 3, 12 * scale);
        break;
      case 'sensor_tower':
      case 'signal_array':
        lights(rfx, rfy, 3, 10 * scale);
        break;
      case 'muscle_plant':
      case 'ketone_generator':
      case 'lactate_fermenter':
        ring(rfx, rfy, 4.2 * scale, 0.45, t * 1.4);
        break;
      default:
        break;
    }
  }

  /* ---------------- icon badges ---------------- */

  drawBadge(ctx, glyph, cx, cy, r, accent, stalled) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24, 20, 36, 0.88)';
    ctx.fill();
    ctx.strokeStyle = stalled ? 'rgba(255, 130, 130, 0.65)' : hexA(accent, 0.7);
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
    this.drawIcon(ctx, glyph, cx, cy, r * 1.25, stalled ? '#ffc0c0' : '#f4fbff');
  }

  drawIcon(ctx, glyph, cx, cy, s, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const u = s / 6;
    switch (glyph) {
      case 'pump':
        ctx.beginPath();
        ctx.arc(0, u * 0.6, u * 2.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -u * 3.2);
        ctx.lineTo(0, -u * 0.4);
        ctx.stroke();
        break;
      case 'vent':
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(-u * 2 + i * u * 2, u * 0.4, u * 1.8, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }
        break;
      case 'tap':
        ctx.beginPath();
        ctx.moveTo(0, -u * 3);
        ctx.quadraticCurveTo(u * 2.6, u * 0.4, 0, u * 2.8);
        ctx.quadraticCurveTo(-u * 2.6, u * 0.4, 0, -u * 3);
        ctx.stroke();
        break;
      case 'mito':
        ctx.beginPath();
        ctx.ellipse(0, 0, u * 3.2, u * 1.9, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-u * 1.8, 0);
        ctx.lineTo(-u * 0.7, -u * 1.2);
        ctx.lineTo(u * 0.4, u * 0.9);
        ctx.lineTo(u * 1.7, -u * 0.6);
        ctx.stroke();
        break;
      case 'muscle':
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(-u * 1.4 + i * u * 1.6, -u * 2.2);
          ctx.lineTo(u * 1.2 + i * u * 1.6, 0);
          ctx.lineTo(-u * 1.4 + i * u * 1.6, u * 2.2);
          ctx.stroke();
        }
        break;
      case 'ketone':
      case 'ferment':
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 2;
          const px = Math.cos(a) * u * 2.6;
          const py = Math.sin(a) * u * 2.6;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        break;
      case 'depot':
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.roundRect(-u * 2.6, i * u * 1.7 - u * 0.5, u * 5.2, u * 1.1, u * 0.5);
          ctx.stroke();
        }
        break;
      case 'silo':
        ctx.beginPath();
        ctx.roundRect(-u * 2.2, -u * 1.8, u * 4.4, u * 4.2, u * 0.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -u * 1.8, u * 2.2, u * 0.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'gate':
        ctx.beginPath();
        ctx.arc(0, 0, u * 2.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, u * 1.2, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'refinery':
        ctx.beginPath();
        ctx.moveTo(-u * 2.6, -u * 1.8);
        ctx.lineTo(u * 2.6, -u * 1.8);
        ctx.lineTo(u * 1, u * 0.6);
        ctx.lineTo(u * 1, u * 2.4);
        ctx.stroke();
        break;
      case 'sluice':
        ctx.beginPath();
        ctx.arc(0, 0, u * 2.4, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const a = (Math.PI * 2 * i) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * u * 2.4, Math.sin(a) * u * 2.4);
          ctx.stroke();
        }
        break;
      case 'habitat':
        ctx.beginPath();
        ctx.arc(0, u * 0.8, u * 2.8, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-u * 2.8, u * 0.8);
        ctx.lineTo(u * 2.8, u * 0.8);
        ctx.stroke();
        break;
      case 'stem':
        ctx.beginPath();
        ctx.arc(-u * 1.3, 0, u * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(u * 1.3, 0, u * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-u * 0.4, 0);
        ctx.lineTo(u * 0.4, 0);
        ctx.stroke();
        break;
      case 'sensor':
        ctx.beginPath();
        ctx.arc(0, 0, u * 2.6, -Math.PI * 0.2, Math.PI * 1.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, u * 1.3, -Math.PI * 0.2, Math.PI * 1.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, u * 0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'signal':
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0, u * 0.6, u * (1 + i * 1.2), -Math.PI * 0.78, -Math.PI * 0.22);
          ctx.stroke();
        }
        break;
      case 'repair':
        ctx.beginPath();
        ctx.moveTo(-u * 2.4, 0);
        ctx.lineTo(u * 2.4, 0);
        ctx.moveTo(0, -u * 2.4);
        ctx.lineTo(0, u * 2.4);
        ctx.stroke();
        break;
      case 'immune':
        ctx.beginPath();
        ctx.moveTo(0, -u * 2.6);
        ctx.lineTo(u * 2.2, -u * 1.2);
        ctx.lineTo(u * 2.2, u * 0.8);
        ctx.quadraticCurveTo(0, u * 3, -u * 2.2, u * 0.8);
        ctx.lineTo(-u * 2.2, -u * 1.2);
        ctx.closePath();
        ctx.stroke();
        break;
      case 'citadel':
        ctx.beginPath();
        ctx.moveTo(0, -u * 3);
        ctx.lineTo(u * 2.2, u * 2.4);
        ctx.lineTo(-u * 2.2, u * 2.4);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -u * 3, u * 0.55, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'pipe':
      case 'conduit':
      default:
        ctx.beginPath();
        ctx.moveTo(-u * 2.6, 0);
        ctx.lineTo(u * 2.6, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-u * 2.6, 0, u * 0.7, 0, Math.PI * 2);
        ctx.arc(u * 2.6, 0, u * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }

  /* ---------------- labels & overlays ---------------- */

  drawRegionLabels(state, ctx, b) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const [key, [x, y]] of Object.entries(REGION_LABEL_POS)) {
      if (x < b.x0 - 2 || x > b.x1 + 2 || y < b.y0 - 2 || y > b.y1 + 2) continue;
      const p = project(x + 0.5, y + 0.5);
      const reg = REGIONS[key];
      const text = key === 'bloodstream' ? 'BLOODSTREAM' : key.toUpperCase();
      ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(8, 13, 19, 0.55)';
      ctx.beginPath();
      ctx.roundRect(p.x - tw / 2 - 8, p.y - 12, tw + 16, 17, 8);
      ctx.fill();
      ctx.strokeStyle = hexA(reg.ink, 0.22);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = hexA(reg.ink, 0.75);
      ctx.fillText(text, p.x, p.y);
      ctx.font = '400 7.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(220, 236, 244, 0.38)';
      ctx.fillText(reg.bonus, p.x, p.y + 20);
    }
    ctx.restore();
  }

  drawOverlays(state, ctx, ui, t) {
    const hover = ui.hover;
    if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < state.map.w && hover.y < state.map.h && !ui.ghost) {
      ctx.save();
      diamondPath(ctx, hover.x, hover.y);
      ctx.fillStyle = 'rgba(120, 225, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 235, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    if (ui.selected) {
      const bd = state.buildings.find((x) => x.uid === ui.selected);
      if (bd) {
        const def = STRUCTURE[bd.id];
        const hh = (HEIGHTS[bd.id] || 30) + (def.w * def.h >= 4 && bd.id !== 'brain_citadel' ? (HEIGHTS[bd.id] || 30) * 0.34 : 0);
        const at = (x, y) => {
          const p = project(x, y);
          return { x: p.x, y: p.y - hh };
        };
        const ground = [project(bd.x, bd.y), project(bd.x + def.w, bd.y), project(bd.x + def.w, bd.y + def.h), project(bd.x, bd.y + def.h)];
        const roof = [at(bd.x, bd.y), at(bd.x + def.w, bd.y), at(bd.x + def.w, bd.y + def.h), at(bd.x, bd.y + def.h)];

        ctx.save();
        // Vertical posts from the foundation to the roof.
        ctx.strokeStyle = 'rgba(140, 240, 255, 0.35)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(ground[i].x, ground[i].y);
          ctx.lineTo(roof[i].x, roof[i].y);
          ctx.stroke();
        }

        // Roof brackets.
        ctx.strokeStyle = 'rgba(150, 250, 255, 0.95)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const c = roof[i];
          const prev = roof[(i + 3) % 4];
          const next = roof[(i + 1) % 4];
          const lp = { x: c.x + (prev.x - c.x) * 0.26, y: c.y + (prev.y - c.y) * 0.26 };
          const ln = { x: c.x + (next.x - c.x) * 0.26, y: c.y + (next.y - c.y) * 0.26 };
          ctx.beginPath();
          ctx.moveTo(lp.x, lp.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(ln.x, ln.y);
          ctx.stroke();
        }

        // Front base edges only: the back edges would cross the facade.
        ctx.strokeStyle = 'rgba(140, 235, 255, 0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ground[3].x, ground[3].y);
        ctx.lineTo(ground[2].x, ground[2].y);
        ctx.lineTo(ground[1].x, ground[1].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (ui.ghost && ui.buildId) {
      const def = STRUCTURE[ui.buildId];
      if (def) {
        const g = ui.ghost;
        ctx.save();
        diamondPath(ctx, g.x, g.y, def.w, def.h);
        ctx.fillStyle = g.ok ? 'rgba(94, 234, 212, 0.16)' : 'rgba(255, 96, 96, 0.18)';
        ctx.fill();
        ctx.strokeStyle = g.ok ? 'rgba(120, 255, 225, 0.95)' : 'rgba(255, 120, 120, 0.95)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.lineDashOffset = -t * 20;
        ctx.stroke();
        ctx.setLineDash([]);
        const p = project(g.x + def.w / 2, g.y + def.h / 2);
        this.drawIcon(ctx, def.glyph, p.x, p.y - 2, 9, g.ok ? '#d8fff7' : '#ffd6d6');
        ctx.restore();
      }
    }

    if (ui.keyCursor) {
      ctx.save();
      diamondPath(ctx, ui.keyCursor.x, ui.keyCursor.y);
      ctx.strokeStyle = 'rgba(140, 235, 255, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.restore();
    }

    if (ui.blueprintRect) {
      const { a, b } = ui.blueprintRect;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(a.x - b.x) + 1;
      const h = Math.abs(a.y - b.y) + 1;
      ctx.save();
      diamondPath(ctx, x, y, w, h);
      ctx.fillStyle = 'rgba(130, 200, 255, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(160, 225, 255, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    if (ui.blueprintGhost && ui.blueprintGhost.w > 0) {
      const g = ui.blueprintGhost;
      ctx.save();
      diamondPath(ctx, g.x, g.y, g.w, g.h);
      ctx.fillStyle = 'rgba(94, 234, 212, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 255, 225, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVignette(ctx, state, t) {
    const { w, h } = this;
    const g = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.4, w / 2, h * 0.45, Math.max(w, h) * 0.92);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const v = state.colony.viability;
    if (v < 55) {
      const a = ((55 - v) / 55) * 0.5;
      const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
      rg.addColorStop(0, 'rgba(120,0,20,0)');
      rg.addColorStop(1, `rgba(150,10,30,${a * (0.85 + 0.15 * Math.sin(t * 2))})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

/* ---------------- colour helpers ---------------- */

function makeShadowSprite() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 32, 4, 64, 32, 62);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  x.fillStyle = g;
  x.beginPath();
  x.ellipse(64, 32, 62, 30, 0, 0, Math.PI * 2);
  x.fill();
  return c;
}

function parse(hex) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex, amt) {
  let [r, g, b] = parse(hex);
  if (amt >= 0) {
    r += (255 - r) * amt;
    g += (255 - g) * amt;
    b += (255 - b) * amt;
  } else {
    r *= 1 + amt;
    g *= 1 + amt;
    b *= 1 + amt;
  }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

function hexA(hex, alpha) {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function mix(a, b, amount) {
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const t = Math.max(0, Math.min(1, amount));
  return `rgb(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)})`;
}
