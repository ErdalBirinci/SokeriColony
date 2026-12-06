import { project, diamondPath, visibleBounds, screenToTile } from './iso.js';
import { TILE, REGIONS, RES, STRUCTURE, RESOURCES } from '../core/content.js';

const PALETTE = {
  bgTop: '#1d1219',
  bgBottom: '#0b0709',
  tissue: '#31222b',
  vessel: '#3d1a23',
  capillary: '#40252f',
  airway: '#1a2a33',
  calcified: '#38352f',
  pipe: '#b25a70',
};

const HEIGHTS = {
  mitochondrion: 30,
  muscle_plant: 34,
  ketone_generator: 36,
  lactate_fermenter: 32,
  glycogen_depot: 40,
  enzyme_refinery: 34,
  vesicle_silo: 30,
  insulin_gate: 24,
  glucose_pump: 28,
  alveolar_vent: 28,
  adipose_tap: 24,
  waste_vent: 20,
  habitat: 30,
  stem_vat: 32,
  sensor_tower: 58,
  signal_array: 40,
  repair_nexus: 30,
  immune_barracks: 34,
  brain_citadel: 76,
};

const EMBLEM = {
  mito: 'M', muscle: 'II', ketone: 'K', ferment: 'F', depot: 'G', silo: 'S',
  gate: 'R', pump: 'P', vent: 'O', tap: 'A', sluice: 'L', habitat: 'H',
  stem: 'C', sensor: 'T', repair: 'N', immune: 'I', citadel: 'B', pipe: '·', conduit: '·',
};

const REGION_LABEL_POS = {
  brain: [26, 3],
  liver: [8, 21],
  muscle: [38, 21],
  bloodstream: [20, 31],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 1.1 };
    this.hover = null;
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
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, w * 0.4, h);
    bg.addColorStop(0, PALETTE.bgTop);
    bg.addColorStop(1, PALETTE.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    const bounds = visibleBounds(cam, this.canvas, state.map.w, state.map.h);
    this.drawTiles(state, ctx, bounds, time);
    this.drawRegionBorders(state, ctx, bounds);
    this.drawPipes(state, ctx, time);
    this.drawBuildings(state, ctx, bounds, time);
    this.drawRegionLabels(state, ctx, bounds);
    this.drawOverlays(state, ctx, ui, time);

    ctx.restore();
    this.drawVignette(ctx, state);
  }

  drawTiles(state, ctx, b, time) {
    const { tiles, region, w } = state.map;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * w + x;
        const t = tiles[i];
        const regKey = ['bloodstream', 'brain', 'liver', 'muscle'][region[i]];
        const reg = REGIONS[regKey];

        let base = PALETTE.tissue;
        if (t === TILE.VESSEL) base = PALETTE.vessel;
        else if (t === TILE.CAPILLARY) base = PALETTE.capillary;
        else if (t === TILE.AIRWAY) base = PALETTE.airway;
        else if (t === TILE.CALCIFIED) base = PALETTE.calcified;

        const corners = diamondPath(ctx, x, y);
        const g = ctx.createLinearGradient(corners[0].x, corners[0].y, corners[2].x, corners[2].y);
        g.addColorStop(0, shade(base, 0.1));
        g.addColorStop(1, shade(base, -0.14));
        ctx.fillStyle = g;
        ctx.fill();

        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = reg.tint;
        ctx.fill();
        ctx.restore();

        if (t === TILE.TISSUE || t === TILE.CALCIFIED) {
          const seed = (x * 73856093) ^ (y * 19349663);
          const n = (seed >>> 0) % 4;
          const c = project(x + 0.5, y + 0.5);
          // Sparse cell bodies give the tissue a sense of depth.
          if ((seed >>> 3) % 11 === 0) {
            ctx.save();
            ctx.globalAlpha = 0.5;
            ctx.strokeStyle = 'rgba(255, 226, 210, 0.075)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(c.x + 6, c.y + 3, 30, 14, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255, 226, 210, 0.028)';
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 226, 210, 0.1)';
            ctx.beginPath();
            ctx.ellipse(c.x + 4, c.y + 2, 4.5, 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          for (let k = 0; k < n; k++) {
            const hx = ((seed >>> (k * 4)) & 15) / 15 - 0.5;
            const hy = ((seed >>> (k * 3 + 5)) & 15) / 15 - 0.5;
            ctx.fillStyle = `rgba(255,232,214,${0.035 + (k % 3) * 0.015})`;
            ctx.beginPath();
            ctx.ellipse(c.x + hx * 32, c.y + hy * 13, 2.4, 1.2, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        if (t === TILE.CALCIFIED) {
          ctx.strokeStyle = 'rgba(255,244,226,0.1)';
          ctx.lineWidth = 0.9;
          const c = project(x + 0.5, y + 0.5);
          ctx.beginPath();
          ctx.moveTo(c.x - 13, c.y - 1);
          ctx.lineTo(c.x - 4, c.y + 5);
          ctx.lineTo(c.x + 7, c.y - 5);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(255,220,196,0.045)';
        ctx.lineWidth = 0.6;
        diamondPath(ctx, x, y);
        ctx.stroke();

        if (t === TILE.VESSEL) {
          const c = project(x + 0.5, y + 0.5);
          const pulse = 0.16 + 0.1 * Math.sin(time * 0.0018 + x * 0.8 + y * 0.4);
          ctx.save();
          ctx.globalAlpha = pulse;
          ctx.fillStyle = '#ff738c';
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 15, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (t === TILE.CAPILLARY) {
          const c = project(x + 0.5, y + 0.5);
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.strokeStyle = '#f0a9be';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x - 16, c.y);
          ctx.lineTo(c.x + 16, c.y);
          ctx.stroke();
          ctx.restore();
        }

        if (t === TILE.AIRWAY) {
          const c = project(x + 0.5, y + 0.5);
          ctx.save();
          ctx.globalAlpha = 0.16 + 0.08 * Math.sin(time * 0.0014 + y * 0.9);
          ctx.fillStyle = '#83dcf2';
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 12, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  drawRegionBorders(state, ctx, b) {
    const { region, w } = state.map;
    const colors = { brain: 'rgba(170,150,240,0.4)', liver: 'rgba(226,170,96,0.38)', muscle: 'rgba(222,120,120,0.36)', bloodstream: 'rgba(210,140,160,0.12)' };
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * w + x;
        const reg = region[i];
        const p = project(x, y);
        const pR = project(x + 1, y);
        const pB = project(x, y + 1);
        const key = ['bloodstream', 'brain', 'liver', 'muscle'][reg];
        const differs = (nx, ny) => nx < 0 || ny < 0 || nx >= state.map.w || ny >= state.map.h || region[ny * w + nx] !== reg;
        ctx.save();
        ctx.strokeStyle = colors[key];
        ctx.lineWidth = 1.2;
        if (differs(x - 1, y)) {
          ctx.beginPath();
          ctx.moveTo((p.x + project(x, y + 1).x) / 2, (p.y + pB.y) / 2);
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

  drawPipes(state, ctx, time) {
    const W = state.map.w;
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
      if (x < W - 1 && cellSet.has(i + 1)) links.push(project(x + 1.5, y + 0.5));
      if (x > 0 && cellSet.has(i - 1)) links.push(project(x - 0.5, y + 0.5));
      if (y < state.map.h - 1 && cellSet.has(i + W)) links.push(project(x + 0.5, y + 1.5));
      if (y > 0 && cellSet.has(i - W)) links.push(project(x + 0.5, y - 0.5));
      const conduit = state.conduits && state.conduits[i];
      const width = conduit ? 9 : 6.5;

      // Dark trough under the ribbon.
      ctx.strokeStyle = 'rgba(12, 6, 9, 0.75)';
      ctx.lineWidth = width + 3;
      for (const p of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + 1);
        ctx.lineTo(p.x, p.y + 1);
        ctx.stroke();
      }

      ctx.strokeStyle = conduit ? 'rgba(166, 150, 232, 0.85)' : 'rgba(190, 92, 116, 0.85)';
      ctx.lineWidth = width;
      for (const p of links) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      if (dominant) {
        ctx.save();
        ctx.strokeStyle = (this.contrast && CONTRAST_RES[dominant]) || RES[dominant].color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = width * 0.34;
        for (const p of links) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 2;
        ctx.setLineDash([2, 10]);
        ctx.lineDashOffset = -(time * 0.04 + i * 2.5) % 12;
        for (const p of links) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Junction stud.
      ctx.fillStyle = conduit ? '#c3b6ff' : '#eaa2b4';
      ctx.beginPath();
      ctx.arc(a.x, a.y, conduit ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,10,14,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawBuildings(state, ctx, b, time) {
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
    for (const bd of list) this.drawBuilding(state, ctx, bd, time);
  }

  drawBuilding(state, ctx, bd, time) {
    const def = STRUCTURE[bd.id];
    const h = HEIGHTS[bd.id] || 28;
    const tint = def.tint;
    const stalled = bd.on === false || bd.stalled;

    const base = project(bd.x, bd.y);
    const right = project(bd.x + def.w, bd.y);
    const front = project(bd.x + def.w, bd.y + def.h);
    const left = project(bd.x, bd.y + def.h);
    const cx = (base.x + right.x + front.x + left.x) / 4;
    const cy = (base.y + right.y + front.y + left.y) / 4;

    // Contact shadow.
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#080407';
    diamondPath(ctx, bd.x + 0.04, bd.y + 0.06, def.w, def.h);
    ctx.fill();
    ctx.restore();

    // Foundation plinth.
    diamondPath(ctx, bd.x + 0.05, bd.y + 0.05, def.w - 0.1, def.h - 0.1);
    ctx.fillStyle = '#150d12';
    ctx.fill();
    ctx.strokeStyle = shade(tint, -0.62);
    ctx.lineWidth = 1;
    ctx.stroke();

    if (!stalled) {
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 24);
      glow.addColorStop(0, hexA(tint, 0.14));
      glow.addColorStop(1, hexA(tint, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 30, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const up = (p) => ({ x: p.x, y: p.y - h });
    const bR = up(right);
    const bF = up(front);
    const bL = up(left);
    const bB = up(base);

    // Left (front-left) face.
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(front.x, front.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bL.x, bL.y);
    ctx.closePath();
    const gL = ctx.createLinearGradient(bL.x, bL.y, left.x, left.y);
    gL.addColorStop(0, shade(tint, -0.4));
    gL.addColorStop(1, shade(tint, -0.72));
    ctx.fillStyle = gL;
    ctx.fill();

    // Right (front-right) face.
    ctx.beginPath();
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.closePath();
    const gR = ctx.createLinearGradient(bF.x, bF.y, front.x, front.y);
    gR.addColorStop(0, shade(tint, -0.55));
    gR.addColorStop(1, shade(tint, -0.82));
    ctx.fillStyle = gR;
    ctx.fill();

    // Vertical corner accent.
    ctx.beginPath();
    ctx.moveTo(front.x, front.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.strokeStyle = hexA(tint, 0.5);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Mid-floor band on both faces.
    const bandY = h * 0.45;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y - bandY);
    ctx.lineTo(front.x, front.y - bandY);
    ctx.lineTo(right.x, right.y - bandY);
    ctx.strokeStyle = 'rgba(255, 240, 226, 0.13)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Top plate.
    ctx.beginPath();
    ctx.moveTo(bB.x, bB.y);
    ctx.lineTo(bR.x, bR.y);
    ctx.lineTo(bF.x, bF.y);
    ctx.lineTo(bL.x, bL.y);
    ctx.closePath();
    const gT = ctx.createLinearGradient(bB.x, bB.y, bF.x, bF.y);
    gT.addColorStop(0, shade(tint, 0.16));
    gT.addColorStop(0.55, shade(tint, -0.02));
    gT.addColorStop(1, shade(tint, -0.18));
    ctx.fillStyle = gT;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 246, 236, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Inset top outline for a machined look.
    diamondPath(ctx, bd.x + 0.18, bd.y + 0.18, Math.max(0.3, def.w - 0.36), Math.max(0.3, def.h - 0.36));
    ctx.save();
    ctx.translate(0, -h);
    ctx.strokeStyle = 'rgba(255, 246, 236, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    this.drawDetail(ctx, bd, def, { cx, cy, h, tint, time, stalled, bB, bR, bF, bL });

    this.drawEmblem(ctx, def.glyph, cx, cy - h * 0.55, time, stalled);

    if (stalled) {
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.18 * Math.sin(time * 0.006);
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.55, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawDetail(ctx, bd, def, g) {
    const { cx, cy, h, tint, time, stalled } = g;
    const topY = cy - h;
    const glow = stalled ? '#ff8f8f' : 'rgba(255,246,232,0.85)';

    if (def.id === 'brain_citadel') {
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 22;
        const hh = 46 - Math.abs(i - 1) * 12;
        ctx.beginPath();
        ctx.moveTo(cx + ox, topY + 8);
        ctx.lineTo(cx + ox + 9, topY + 8 - hh);
        ctx.lineTo(cx + ox - 9, topY + 8 - hh);
        ctx.closePath();
        const sg = ctx.createLinearGradient(cx + ox, topY, cx + ox, topY - hh);
        sg.addColorStop(0, shade(tint, 0.05));
        sg.addColorStop(1, shade(tint, 0.45));
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,244,232,0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, topY - 44, 3, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
    }

    if (def.id === 'sensor_tower' || def.id === 'signal_array') {
      ctx.beginPath();
      ctx.moveTo(cx, topY + 4);
      ctx.lineTo(cx, topY - 30);
      ctx.strokeStyle = shade(tint, 0.35);
      ctx.lineWidth = 2.2;
      ctx.stroke();
      for (let r = 0; r < 2; r++) {
        ctx.beginPath();
        ctx.arc(cx, topY - 32, 7 + r * 7, -0.9, 0.9);
        ctx.strokeStyle = hexA(tint, 0.5 - r * 0.18);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, topY - 33, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(time * 0.004);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (def.id === 'muscle_plant' || def.id === 'ketone_generator' || def.id === 'lactate_fermenter') {
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 14, topY + 10);
        ctx.lineTo(cx + i * 14, topY - 4);
        ctx.strokeStyle = 'rgba(255,240,226,0.28)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    if (def.id === 'mitochondrion') {
      ctx.beginPath();
      ctx.ellipse(cx, topY + 6, 13, 6, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,240,222,0.4)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 8, topY + 4);
      ctx.lineTo(cx - 3, topY + 9);
      ctx.lineTo(cx + 2, topY + 3);
      ctx.lineTo(cx + 8, topY + 7);
      ctx.strokeStyle = 'rgba(150,255,200,0.8)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    if (def.id === 'glycogen_depot' || def.id === 'vesicle_silo' || def.id === 'enzyme_refinery') {
      for (let r = 0; r < 2; r++) {
        for (let c = -1; c <= 1; c++) {
          ctx.beginPath();
          ctx.ellipse(cx + c * 12, topY + 3 + r * 9, 4.6, 2.6, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 216, 156, ${0.3 + 0.14 * ((c + r + 2) % 2)})`;
          ctx.fill();
        }
      }
    }

    if (def.id === 'alveolar_vent' || def.id === 'glucose_pump') {
      ctx.beginPath();
      ctx.arc(cx, topY + 5, 10, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,244,230,0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, topY + 5, 5, 0, Math.PI * 2);
      ctx.fillStyle = def.id === 'glucose_pump' ? 'rgba(246,190,84,0.65)' : 'rgba(120,210,240,0.6)';
      ctx.fill();
    }

    if (def.id === 'habitat' || def.id === 'stem_vat') {
      for (let c = -1; c <= 1; c++) {
        const hh = 8 + (c + 1) * 3;
        ctx.beginPath();
        ctx.moveTo(cx + c * 13 - 5, topY + 8);
        ctx.lineTo(cx + c * 13 - 5, topY + 8 - hh);
        ctx.arc(cx + c * 13, topY + 8 - hh, 5, Math.PI, 0);
        ctx.lineTo(cx + c * 13 + 5, topY + 8);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,246,232,0.16)';
        ctx.fill();
      }
    }
  }

  drawEmblem(ctx, glyph, cx, cy) {
    const label = EMBLEM[glyph];
    if (!label) return;
    ctx.save();
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(30, 18, 22, 0.32)';
    ctx.fillText(label, cx + 0.6, cy + 0.6);
    ctx.fillStyle = 'rgba(255, 250, 242, 0.9)';
    ctx.fillText(label, cx, cy);
    ctx.restore();
  }

  drawRegionLabels(state, ctx, b) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const [key, [x, y]] of Object.entries(REGION_LABEL_POS)) {
      if (x < b.x0 - 2 || x > b.x1 + 2 || y < b.y0 - 2 || y > b.y1 + 2) continue;
      const p = project(x + 0.5, y + 0.5);
      const reg = REGIONS[key];
      ctx.font = '500 12px Georgia, "Times New Roman", serif';
      ctx.fillStyle = key === 'bloodstream' ? 'rgba(220,190,196,0.22)' : hexA(reg.ink, 0.5);
      ctx.fillText(key === 'bloodstream' ? 'B L O O D S T R E A M' : key.toUpperCase().split('').join(' '), p.x, p.y);
      ctx.font = '400 8px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(235, 214, 200, 0.3)';
      ctx.fillText(reg.bonus, p.x, p.y + 12);
    }
    ctx.restore();
  }

  drawOverlays(state, ctx, ui, time) {
    const hover = ui.hover;
    if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < state.map.w && hover.y < state.map.h) {
      ctx.save();
      diamondPath(ctx, hover.x, hover.y);
      ctx.strokeStyle = 'rgba(255, 226, 196, 0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 226, 196, 0.08)';
      ctx.fill();
      ctx.restore();
    }

    if (ui.selected) {
      const bd = state.buildings.find((x) => x.uid === ui.selected);
      if (bd) {
        const def = STRUCTURE[bd.id];
        ctx.save();
        diamondPath(ctx, bd.x, bd.y, def.w, def.h);
        ctx.strokeStyle = 'rgba(255, 214, 160, 0.95)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    if (ui.ghost && ui.buildId) {
      const def = STRUCTURE[ui.buildId];
      if (def) {
        const g = ui.ghost;
        ctx.save();
        ctx.globalAlpha = 0.7;
        diamondPath(ctx, g.x, g.y, def.w, def.h);
        ctx.fillStyle = g.ok ? 'rgba(120, 235, 170, 0.22)' : 'rgba(255, 96, 96, 0.24)';
        ctx.fill();
        ctx.strokeStyle = g.ok ? 'rgba(140, 255, 190, 0.95)' : 'rgba(255, 120, 120, 0.95)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        const p = project(g.x + def.w / 2, g.y + def.h / 2);
        this.drawEmblem(ctx, def.glyph, p.x, p.y - 8, time, false);
        ctx.restore();
      }
    }

    if (ui.keyCursor) {
      ctx.save();
      diamondPath(ctx, ui.keyCursor.x, ui.keyCursor.y);
      ctx.strokeStyle = 'rgba(130, 220, 255, 0.95)';
      ctx.lineWidth = 2;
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
      ctx.fillStyle = 'rgba(130, 200, 255, 0.13)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 215, 255, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    if (ui.blueprintGhost && ui.blueprintGhost.w > 0) {
      const g = ui.blueprintGhost;
      ctx.save();
      diamondPath(ctx, g.x, g.y, g.w, g.h);
      ctx.fillStyle = 'rgba(120, 235, 170, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 255, 190, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVignette(ctx, state) {
    const { w, h } = this;
    const g = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.45, w / 2, h * 0.45, Math.max(w, h) * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const v = state.colony.viability;
    if (v < 55) {
      const a = ((55 - v) / 55) * 0.45;
      const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.72);
      rg.addColorStop(0, 'rgba(120,0,20,0)');
      rg.addColorStop(1, `rgba(150,10,30,${a})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

// Okabe-Ito: distinguishable for the common forms of colour blindness.
const CONTRAST_RES = {
  glucose: '#0072b2',
  oxygen: '#56b4e9',
  atp: '#e69f00',
  glycogen: '#009e73',
  lactate: '#cc79a7',
  protein: '#d55e00',
  lipids: '#f0e442',
};

function shade(hex, amt) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const n = parseInt(full, 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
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
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
