export const TW = 64;
export const TH = 32;

export function project(x, y) {
  return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) };
}

export function unproject(px, py) {
  const a = px / (TW / 2);
  const b = py / (TH / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function createCamera() {
  return { x: 0, y: 0, zoom: 1 };
}

export function canvasPoint(canvas, ev) {
  const rect = canvas.getBoundingClientRect();
  return { x: ev.clientX - rect.left, y: ev.clientY - rect.top, rect };
}

export function screenToTile(cam, canvas, clientX, clientY) {
  const p = canvasPoint(canvas, { clientX, clientY });
  const px = (p.x - p.rect.width / 2 - cam.x) / cam.zoom;
  const py = (p.y - p.rect.height / 2 - cam.y) / cam.zoom;
  const t = unproject(px, py);
  return { x: Math.floor(t.x), y: Math.floor(t.y) };
}

export function zoomAt(cam, canvas, clientX, clientY, factor) {
  const p = canvasPoint(canvas, { clientX, clientY });
  const before = {
    x: (p.x - p.rect.width / 2 - cam.x) / cam.zoom,
    y: (p.y - p.rect.height / 2 - cam.y) / cam.zoom,
  };
  cam.zoom = Math.max(0.42, Math.min(2.1, cam.zoom * factor));
  cam.x = p.x - p.rect.width / 2 - before.x * cam.zoom;
  cam.y = p.y - p.rect.height / 2 - before.y * cam.zoom;
}

export function centerCamera(cam, canvas, tileX, tileY, zoom = 1.05) {
  const p = project(tileX + 0.5, tileY + 0.5);
  cam.zoom = zoom;
  cam.x = -p.x * cam.zoom;
  cam.y = -p.y * cam.zoom;
}

export function diamondPath(ctx, x, y, w = 1, h = 1) {
  const a = project(x, y);
  const b = project(x + w, y);
  const c = project(x + w, y + h);
  const d = project(x, y + h);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  return [a, b, c, d];
}

export function visibleBounds(cam, canvas, mapW, mapH) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const corners = [
    screenToTile(cam, canvas, 0, 0),
    screenToTile(cam, canvas, w, 0),
    screenToTile(cam, canvas, 0, h),
    screenToTile(cam, canvas, w, h),
  ];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }
  return {
    x0: Math.max(0, minX - 4),
    x1: Math.min(mapW - 1, maxX + 4),
    y0: Math.max(0, minY - 4),
    y1: Math.min(mapH - 1, maxY + 4),
  };
}
