import { STRUCTURE, REGIONS, TILE } from '../core/content.js';
import { unproject } from './iso.js';

/**
 * Top-down host map: regions as tinted blocks, structures as chips, and the
 * current camera frustum drawn back into grid space.
 */
export function drawMinimap(canvas, state, cam, viewW, viewH) {
  if (!canvas || !state) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const { map } = state;
  const sx = W / map.w;
  const sy = H / map.h;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(6, 10, 15, 0.92)';
  ctx.fillRect(0, 0, W, H);

  const regFill = {
    bloodstream: 'rgba(110, 150, 180, 0.12)',
    brain: 'rgba(135, 145, 225, 0.16)',
    liver: 'rgba(225, 185, 115, 0.15)',
    muscle: 'rgba(225, 125, 135, 0.15)',
  };
  const regKeys = ['bloodstream', 'brain', 'liver', 'muscle'];

  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      const i = y * map.w + x;
      const t = map.tiles[i];
      let fill = regFill[regKeys[map.region[i]]];
      if (t === TILE.CALCIFIED) fill = 'rgba(90, 100, 110, 0.35)';
      else if (t === TILE.AIRWAY) fill = 'rgba(80, 180, 215, 0.35)';
      else if (t === TILE.VESSEL) fill = 'rgba(215, 80, 110, 0.4)';
      else if (t === TILE.CAPILLARY) fill = 'rgba(215, 160, 110, 0.35)';
      ctx.fillStyle = fill;
      ctx.fillRect(x * sx, y * sy, sx + 0.4, sy + 0.4);
    }
  }

  // Pipes as a faint network.
  for (const key of Object.keys(state.pipes)) {
    const i = Number(key);
    const x = i % map.w;
    const y = Math.floor(i / map.w);
    ctx.fillStyle = 'rgba(255, 170, 195, 0.5)';
    ctx.fillRect(x * sx, y * sy, Math.max(1, sx * 0.55), Math.max(1, sy * 0.55));
  }

  // Structures.
  for (const b of state.buildings) {
    const def = STRUCTURE[b.id];
    ctx.fillStyle = def.tint;
    ctx.globalAlpha = b.on === false ? 0.3 : 0.6;
    ctx.fillRect(b.x * sx, (b.y) * sy, Math.max(2, def.w * sx), Math.max(2, def.h * sy));
    ctx.globalAlpha = 1;
  }

  // Camera footprint: unproject the four screen corners into grid space.
  const corners = [
    unproject((0 - viewW / 2 - cam.x) / cam.zoom, (0 - viewH / 2 - cam.y) / cam.zoom),
    unproject((viewW - viewW / 2 - cam.x) / cam.zoom, (0 - viewH / 2 - cam.y) / cam.zoom),
    unproject((viewW - viewW / 2 - cam.x) / cam.zoom, (viewH - viewH / 2 - cam.y) / cam.zoom),
    unproject((0 - viewW / 2 - cam.x) / cam.zoom, (viewH - viewH / 2 - cam.y) / cam.zoom),
  ];
  ctx.beginPath();
  ctx.moveTo(corners[0].x * sx, corners[0].y * sy);
  for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x * sx, corners[i].y * sy);
  ctx.closePath();
  ctx.fillStyle = 'rgba(120, 235, 255, 0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140, 240, 255, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Region tick marks.
  ctx.fillStyle = 'rgba(230, 244, 250, 0.28)';
  ctx.font = '600 6px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const [key, [x, y]] of Object.entries({ brain: [26, 3], liver: [8, 21], muscle: [38, 21], bloodstream: [20, 31] })) {
    ctx.fillText(key.slice(0, 3).toUpperCase(), x * sx, y * sy);
  }
}
