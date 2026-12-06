import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import {
  createState, newStateFromSeed, placeBuilding, removeBuilding, removePipe, canPlace,
  buildingAt, pipeAt, tileAt, recomputeDerived, pushLog, findBuilding, toggleBuilding,
  costOf, drainGlobal,
} from './core/state.js';
import { step } from './core/sim.js';
import { TECH, TILE_INFO, REGIONS, RES, RESOURCES, STRUCTURE } from './core/content.js';
import { hashSeed } from './core/rng.js';
import { saveSlot, loadSlot, deleteSlot } from './core/save.js';
import { centerCamera, project } from './render/iso.js';
import { buildDemo } from './demo.js';

const canvas = document.getElementById('world');
const renderer = new Renderer(canvas);
const params = new URLSearchParams(location.search);

const game = {
  state: null,
  renderer,
  ui: null,
  speed: 0,
  paused: true,
  started: false,
  selectedUid: null,
  buildId: null,
  demolishMode: false,
  hover: null,
  ghost: null,
  dragging: false,
  suppressEra: false,

  effectiveSpeed() {
    return this.paused ? 0 : this.speed;
  },
  setSpeed(n) {
    if (n === 0) {
      this.paused = true;
      this.speed = this.speed || 1;
    } else {
      this.paused = false;
      this.speed = n;
    }
  },
  togglePause() {
    if (this.paused) {
      this.paused = false;
      this.speed = this.speed || 1;
    } else {
      this.paused = true;
    }
  },
  pauseForModal() {
    this.modalWasPaused = this.paused;
    this.paused = true;
  },
  resumeFromModal() {
    if (!this.modalWasPaused) this.paused = false;
  },
  beginBuild(id) {
    const def = { glucose_pump: 'capillary', alveolar_vent: 'airway', waste_vent: 'vessel' };
    void def;
    this.buildId = id;
    this.demolishMode = false;
    this.ui.hideTooltip();
    canvas.classList.add('building');
    canvas.classList.remove('demolishing');
    this.ui.sync();
  },
  cancelBuild() {
    this.buildId = null;
    this.demolishMode = false;
    this.ghost = null;
    canvas.classList.remove('building', 'demolishing');
    this.ui.sync();
  },
  toggleDemolish() {
    this.demolishMode = !this.demolishMode;
    this.buildId = null;
    this.ghost = null;
    canvas.classList.toggle('demolishing', this.demolishMode);
    canvas.classList.remove('building');
    this.ui.sync();
  },
  selectBuilding(uid) {
    this.selectedUid = uid;
    this.ui.sync();
  },
  toggleSelectedPower() {
    if (!this.selectedUid) return;
    toggleBuilding(this.state, this.selectedUid);
    this.ui.lastInspectorKey = '';
    this.ui.sync();
  },
  demolishSelected() {
    if (this.selectedUid) this.demolishBuilding(this.selectedUid);
  },

  demolishBuilding(uid) {
    const state = this.state;
    const b = findBuilding(state, uid);
    if (!b) return;
    const cost = costOf(state, b.id);
    const refund = Math.floor((cost.protein || 0) * 0.5);
    removeBuilding(state, uid);
    state.colony.proteinBank += refund;
    pushLog(state, `Demolished ${b.id.replace(/_/g, ' ')}. Recovered ${refund} protein.`, 'info');
    if (this.selectedUid === uid) this.selectedUid = null;
    this.ui.lastInspectorKey = '';
    this.ui.sync();
  },

  demolishAt(x, y) {
    const state = this.state;
    const b = buildingAt(state, x, y);
    if (b) return this.demolishBuilding(b.uid);
    const pipe = pipeAt(state, x, y);
    if (pipe) {
      removePipe(state, x, y);
      state.colony.proteinBank += 2;
      pushLog(state, 'Pipe recovered.', 'info');
      return;
    }
    this.ui.toast('Nothing to demolish here.', 'warn');
  },

  placeAt(x, y) {
    const state = this.state;
    const id = this.buildId;
    if (!id) return;
    const def = canPlace(state, id, x, y);
    if (!def.ok) {
      this.ui.toast(def.reason, 'warn');
      return;
    }
    const r = placeBuilding(state, id, x, y);
    if (!r.ok) {
      this.ui.toast(r.reason, 'warn');
      return;
    }
    if (id === 'pipe' || id === 'conduit') pushLog(state, `${id === 'conduit' ? 'Myelin conduit' : 'Vessel pipe'} laid.`, 'info');
    else pushLog(state, `${STRUCTURE[id]?.name || id} constructed.`, 'info');
    if (!shiftHeld && id !== 'pipe' && id !== 'conduit') this.cancelBuild();
    else {
      this.ghost = { x, y, ok: canPlace(state, id, x, y).ok };
      this.ui.sync();
    }
  },

  buyTech(id) {
    const state = this.state;
    const t = TECH[id];
    if (!t) return { ok: false, reason: 'Unknown technology' };
    if (state.techs.includes(id)) return { ok: false, reason: 'Already researched' };
    if (t.req.some((r) => !state.techs.includes(r))) return { ok: false, reason: 'Prerequisites missing' };
    if (state.colony.research < t.cost) return { ok: false, reason: 'Not enough research' };
    state.colony.research -= t.cost;
    state.techs.push(id);
    recomputeDerived(state);
    state.netDirty = true;
    pushLog(state, `Research complete: ${t.name}.`, 'good');
    this.ui.toast(`Researched ${t.name}.`, 'good');
    this.ui.renderBuildList();
    return { ok: true };
  },

  async save(id) {
    const r = await saveSlot(id, this.state);
    if (r.ok) this.ui.toast('Colony record saved.', 'good');
    else this.ui.toast('Save failed: browser storage is unavailable.', 'bad');
    return r;
  },

  async autosave() {
    const r = await saveSlot('auto', this.state);
    if (!r.ok) this.ui.toast('Autosave failed: storage unavailable.', 'warn');
  },

  async load(id) {
    const r = await loadSlot(id);
    if (!r.ok) return r;
    this.state = r.state;
    this.selectedUid = null;
    this.buildId = null;
    this.demolishMode = false;
    this.paused = true;
    this.speed = 1;
    if (this.ui) {
      this.ui.lastInspectorKey = '';
      this.ui.lastLogKey = '';
      this.ui.renderBuildList();
      this.ui.toast('Colony record loaded.', 'good');
      this.ui.sync();
    }
    this.renderer.centerOnStarter(this.state);
    return r;
  },

  async deleteSave(id) {
    await deleteSlot(id);
    this.ui.toast('Slot cleared.', 'info');
  },

  newGame(seedInput) {
    const seed = seedInput ? hashSeed(String(seedInput)) : Math.floor(Math.random() * 1e9);
    const state = newStateFromSeed(seed);
    state.seedLabel = seedInput ? String(seedInput) : String(seed);
    this.state = state;
    this.selectedUid = null;
    this.buildId = null;
    this.demolishMode = false;
    this.paused = true;
    this.speed = 1;
    this.suppressEra = false;
    if (this.ui) {
      this.ui.lastInspectorKey = '';
      this.ui.lastLogKey = '';
      this.ui.renderBuildList();
      this.ui.sync();
    }
    this.renderer.centerOnStarter(state);
    return state;
  },
};

// Renderer camera helper.
renderer.centerOnStarter = (state) => {
  centerCamera(renderer.cam, canvas, 26, 21.5, 1.22);
};

/* ---------- boot ---------- */
async function boot() {
  const seedParam = params.get('seed');
  const demo = params.get('demo') === '1';

  if (demo) {
    const state = newStateFromSeed(20260214);
    buildDemo(state);
    game.state = state;
    game.suppressEra = true;
    game.paused = true;
    game.speed = 1;
  } else if (params.get('new') === '1' || seedParam) {
    game.newGame(seedParam || '');
  } else {
    const autos = await loadSlot('auto').catch(() => ({ ok: false }));
    if (autos && autos.ok) {
      game.state = autos.state;
      game.paused = true;
      game.speed = 1;
    } else {
      game.newGame('');
    }
  }

  game.ui = new UI(game);
  game.ui.mount();
  game.ui.renderBuildList();
  renderer.centerOnStarter(game.state);

  // First step schedules the age so the opening panel has real data.
  step(game.state);
  if (demo) {
    game.state.messages = {};
    game.speed = 0;
    game.paused = true;
  }

  game.started = true;
  game.ui.sync();
  const bootEl = document.getElementById('boot');
  bootEl.classList.add('hide');
  setTimeout(() => {
    bootEl.hidden = true;
  }, 550);

  // Demo scenes let screenshots show a mature colony without player input.
  if (demo) {
    game.state.messages = {};
    game.ui.sync();
  }

  requestAnimationFrame(frame);
}

let last = performance.now();
let acc = 0;
let uiAcc = 0;

function frame(now) {
  const dt = Math.min(0.2, (now - last) / 1000);
  last = now;

  if (game.state && !game.paused) {
    acc += dt * game.speed;
    let steps = 0;
    while (acc >= 0.1 && steps < 16) {
      step(game.state);
      acc -= 0.1;
      steps++;
    }
    if (steps === 16) acc = 0;
    if (game.state.autosaveRequest) {
      game.state.autosaveRequest = false;
      game.autosave();
    }
  } else {
    acc = 0;
  }

  if (game.state) {
    renderer.render(game.state, now, {
      hover: game.hover,
      selected: game.selectedUid,
      buildId: game.buildId,
      ghost: game.ghost,
    });
    uiAcc += dt;
    if (uiAcc >= 0.1) {
      uiAcc = 0;
      game.ui.sync();
    }
  }
  requestAnimationFrame(frame);
}

/* ---------- input ---------- */
let pointer = { down: false, moved: false, lastX: 0, lastY: 0, startX: 0, startY: 0, panning: false };
let shiftHeld = false;
const keys = new Set();

window.addEventListener('keydown', (e) => {
  shiftHeld = e.shiftKey;
  if (e.target.matches('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) keys.add(k);
});
window.addEventListener('keyup', (e) => {
  shiftHeld = e.shiftKey;
  keys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture?.(e.pointerId);
  pointer.down = true;
  pointer.moved = false;
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  pointer.startX = e.clientX;
  pointer.startY = e.clientY;
  pointer.panning = e.button === 1 || e.button === 2 || e.shiftKey;
  if (e.button === 0 && !pointer.panning) canvas.classList.add('dragging');
});

canvas.addEventListener('pointermove', (e) => {
  const dx = e.clientX - pointer.lastX;
  const dy = e.clientY - pointer.lastY;
  if (pointer.down) {
    const travel = Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY);
    if (pointer.panning || travel > 4) {
      pointer.panning = true;
      pointer.moved = true;
      renderer.cam.x += dx;
      renderer.cam.y += dy;
    }
  }
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;

  const tile = renderer.pick(e.clientX, e.clientY);
  game.hover = tile;
  updateGhost(tile);
  updatePointerTooltip(tile, e.clientX, e.clientY);
});

canvas.addEventListener('pointerup', (e) => {
  const wasDrag = pointer.moved;
  pointer.down = false;
  pointer.panning = false;
  canvas.classList.remove('dragging');
  if (!wasDrag && e.button === 0 && game.state) {
    const tile = renderer.pick(e.clientX, e.clientY);
    if (game.buildId) game.placeAt(tile.x, tile.y);
    else if (game.demolishMode) game.demolishAt(tile.x, tile.y);
    else {
      const b = buildingAt(game.state, tile.x, tile.y);
      game.selectBuilding(b ? b.uid : null);
    }
  }
});

canvas.addEventListener('pointerleave', () => {
  game.hover = null;
  game.ghost = null;
  game.ui.hideTooltip();
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = Math.exp(-e.deltaY * 0.0012);
  const cam = renderer.cam;
  const before = {
    x: (e.clientX - canvas.clientWidth / 2 - cam.x) / cam.zoom,
    y: (e.clientY - canvas.clientHeight / 2 - cam.y) / cam.zoom,
  };
  cam.zoom = Math.max(0.42, Math.min(2.1, cam.zoom * factor));
  cam.x = e.clientX - canvas.clientWidth / 2 - before.x * cam.zoom;
  cam.y = e.clientY - canvas.clientHeight / 2 - before.y * cam.zoom;
  game.hover = renderer.pick(e.clientX, e.clientY);
  updateGhost(game.hover);
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (game.buildId || game.demolishMode) game.cancelBuild();
  else game.selectBuilding(null);
});

window.addEventListener('resize', () => renderer.resize());

function updateGhost(tile) {
  if (!game.state || !game.buildId) {
    game.ghost = null;
    return;
  }
  const r = canPlace(game.state, game.buildId, tile.x, tile.y);
  game.ghost = { x: tile.x, y: tile.y, ok: r.ok, reason: r.reason };
}

function updatePointerTooltip(tile, cx, cy) {
  if (!game.state) return;
  if (game.buildId) {
    game.ui.hideTooltip();
    return;
  }
  if (tile.x < 0 || tile.y < 0 || tile.x >= game.state.map.w || tile.y >= game.state.map.h) {
    game.ui.hideTooltip();
    return;
  }
  const b = buildingAt(game.state, tile.x, tile.y);
  if (b) {
    const def = game.state.defs[b.id];
    const status = !b.on ? 'Powered down' : b.stalled ? 'Stalled — inputs missing' : 'Operating';
    const eff = b.efficiency !== undefined ? `<span>${Math.round((b.efficiency || 0) * 100)}% throughput</span>` : '';
    game.ui.showTooltip(`<b>${def.name}</b><span>${status}</span><br>${eff}`, cx, cy);
    return;
  }
  const pipe = pipeAt(game.state, tile.x, tile.y);
  if (pipe) {
    const parts = RESOURCES.filter((r) => pipe[r] > 0.05)
      .map((r) => `${RES[r].short} ${pipe[r].toFixed(1)}`)
      .join(' · ');
    game.ui.showTooltip(`<b>Vessel pipe</b><span>${parts || 'Empty'}</span>`, cx, cy);
    return;
  }
  const t = tileAt(game.state, tile.x, tile.y);
  const info = TILE_INFO[t];
  const region = regionAt(tile.x, tile.y);
  game.ui.showTooltip(`<b>${info.name}</b><span>${REGIONS[region].name} — ${REGIONS[region].bonus}</span>`, cx, cy);
}

function regionAt(x, y) {
  const idx = y * game.state.map.w + x;
  return ['bloodstream', 'brain', 'liver', 'muscle'][game.state.map.region[idx]];
}

// Keyboard camera panning.
setInterval(() => {
  if (!game.state) return;
  const cam = renderer.cam;
  const speed = 14;
  if (keys.has('w') || keys.has('arrowup')) cam.y += speed;
  if (keys.has('s') || keys.has('arrowdown')) cam.y -= speed;
  if (keys.has('a') || keys.has('arrowleft')) cam.x += speed;
  if (keys.has('d') || keys.has('arrowright')) cam.x -= speed;
}, 16);

window.__sokeri = game;

boot().catch((err) => {
  console.error(err);
  const boot = document.getElementById('boot');
  if (boot) {
    boot.classList.remove('hide');
    boot.innerHTML = `<div class="boot-inner"><h1>The host did not start</h1><p>${String(err.message || err)}</p><p style="text-transform:none;letter-spacing:0">Serve this folder over HTTP to run the simulation.</p></div>`;
  }
});
