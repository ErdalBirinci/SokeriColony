import { createRenderer } from './render/index.js';
import { UI } from './ui/ui.js';
import {
  createState, newStateFromSeed, placeBuilding, removeBuilding, removePipe, canPlace,
  buildingAt, pipeAt, tileAt, recomputeDerived, pushLog, findBuilding, toggleBuilding,
  costOf, drainGlobal, serialize, deserialize, recordAction,
} from './core/state.js';
import { step, activeCrises } from './core/sim.js';
import { TECH, TILE_INFO, REGIONS, RES, RESOURCES, STRUCTURE, TICKS_PER_DAY } from './core/content.js';
import { hashSeed } from './core/rng.js';
import { saveSlot, loadSlot, deleteSlot } from './core/save.js';
import { rebuildReplay, makeReplay, makeSaveFile } from './core/replay.js';
import { loadSettings, saveSettings, applySettings } from './settings.js';
import { AudioEngine } from './audio.js';
import { centerCamera, project, zoomAt } from './render/iso.js';
import { rotateBlueprint, mirrorBlueprint, encodeBlueprint, decodeBlueprint, describeBlueprint } from './core/blueprint.js';
import { drawMinimap } from './render/minimap.js';
import { buildDemo } from './demo.js';

const canvas = document.getElementById('world');
const renderer = createRenderer(canvas);
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCoords = document.getElementById('minimap-coords');
const params = new URLSearchParams(location.search);
const settings = loadSettings();
applySettings(settings);

const game = {
  state: null,
  renderer,
  ui: null,
  settings,
  audio: new AudioEngine(settings.sound),
  speed: 0,
  paused: true,
  started: false,
  selectedUid: null,
  lens: false,
  buildId: null,
  demolishMode: false,
  hover: null,
  ghost: null,
  dragging: false,
  suppressEra: false,
  blueprint: null,
  blueprintMode: null,
  blueprintRect: null,
  pipeDrag: null,
  keyCursor: null,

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

  setSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    applySettings(this.settings);
    if (key === 'sound') this.audio.setEnabled(value);
    if (key === 'tutorialDone' || key === 'tutorialStep') this.ui.tourKey = '';
    this.ui.sync();
  },

  beginBuild(id) {
    this.buildId = id;
    this.demolishMode = false;
    this.blueprintMode = null;
    this.ui.hideTooltip();
    canvas.classList.add('building');
    canvas.classList.remove('demolishing');
    const c = this.hover || this.keyCursor || renderer.pick(canvas.clientWidth / 2, canvas.clientHeight / 2);
    if (c && c.x >= 0) this.keyCursor = { x: c.x, y: c.y };
    this.syncKeyGhost();
    this.ui.sync();
  },
  cancelBuild() {
    this.buildId = null;
    this.demolishMode = false;
    this.blueprintMode = null;
    this.blueprintRect = null;
    this.pipeDrag = null;
    this.ghost = null;
    canvas.classList.remove('building', 'demolishing');
    this.ui.sync();
  },
  toggleDemolish() {
    this.demolishMode = !this.demolishMode;
    this.buildId = null;
    this.blueprintMode = null;
    this.ghost = null;
    canvas.classList.toggle('demolishing', this.demolishMode);
    canvas.classList.remove('building');
    this.ui.sync();
  },
  selectBuilding(uid) {
    this.selectedUid = uid;
    this.ui.sync();
  },

  zoomBy(factor) {
    if (!this.state) return;
    const rect = canvas.getBoundingClientRect();
    zoomAt(renderer.cam, canvas, rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  },

  toggleLens() {
    this.lens = !this.lens;
    if (this.ui) {
      this.ui.syncLens();
      this.ui.toast(this.lens ? 'Flow lens on: pipe load, direction and clot points.' : 'Flow lens off.', 'info');
    }
  },

  rotateLayout(dir = 1) {
    if (!this.blueprint) {
      if (this.ui) this.ui.toast('Copy an area first (C), then rotate it.', 'warn');
      return;
    }
    this.blueprint = rotateBlueprint(this.blueprint, dir);
    if (this.ui) {
      this.ui.sync();
      this.ui.toast(`Layout rotated to ${this.blueprint.w}×${this.blueprint.h}.`, 'info');
    }
  },

  mirrorLayout() {
    if (!this.blueprint) {
      if (this.ui) this.ui.toast('Copy an area first (C), then mirror it.', 'warn');
      return;
    }
    this.blueprint = mirrorBlueprint(this.blueprint);
    if (this.ui) {
      this.ui.sync();
      this.ui.toast('Layout mirrored.', 'info');
    }
  },

  blueprintCode() {
    if (!this.blueprint) return '';
    try {
      return encodeBlueprint(this.blueprint);
    } catch {
      return '';
    }
  },

  applyBlueprintCode(code) {
    try {
      const bp = decodeBlueprint(code);
      this.blueprint = bp;
      this.startBlueprintPaste();
      if (this.ui) this.ui.toast(`Layout imported: ${describeBlueprint(bp)}.`, 'good');
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err.message || String(err) };
    }
  },

  runSummary() {
    const state = this.state;
    if (!state) return '';
    const day = Math.floor(state.tick / TICKS_PER_DAY) + 1;
    const label = state.seedLabel || String(state.seed);
    const daily = label.startsWith('daily-') ? ` daily ${label.slice(6)}` : '';
    const outcome = state.victory ? 'survived 27 days' : `held out to day ${day}`;
    return `SokeriColony${daily} — ${outcome}, ${Math.round(state.colony.viability)} viability, ${Math.round(state.stats.peakPop)} peak cells, ${state.stats.built} structures. Seed ${label}.`;
  },

  retrySeed() {
    this.newGame(this.state.seedLabel || String(this.state.seed), this.state.host?.id || 'balanced');
  },

  startDaily() {
    const stamp = new Date().toISOString().slice(0, 10);
    this.newGame(`daily-${stamp}`, this.state?.host?.id || 'balanced');
    if (this.ui) this.ui.toast(`Daily host ${stamp}. Same seed for everyone today.`, 'good');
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
    this.audio.remove();
    this.ui.lastInspectorKey = '';
    this.ui.sync();
  },

  demolishAt(x, y) {
    const state = this.state;
    const b = buildingAt(state, x, y);
    if (b) return this.demolishBuilding(b.uid);
    if (this.demolishPipeAt(x, y)) return;
    this.ui.toast('Nothing to demolish here.', 'warn');
  },

  demolishPipeAt(x, y) {
    const state = this.state;
    if (!pipeAt(state, x, y)) return false;
    removePipe(state, x, y);
    recordAction(state, { t: 'unpipe', x, y });
    state.colony.proteinBank += 2;
    return true;
  },

  placeAt(x, y) {
    const state = this.state;
    const id = this.buildId;
    if (!id) return;
    const def = canPlace(state, id, x, y);
    if (!def.ok) {
      this.ui.toast(def.reason, 'warn');
      this.audio.error();
      return;
    }
    const r = placeBuilding(state, id, x, y);
    if (!r.ok) {
      this.ui.toast(r.reason, 'warn');
      this.audio.error();
      return;
    }
    if (id === 'pipe' || id === 'conduit') pushLog(state, `${id === 'conduit' ? 'Myelin conduit' : 'Vessel pipe'} laid.`, 'info');
    else pushLog(state, `${STRUCTURE[id]?.name || id} constructed.`, 'info');
    this.audio.place();
    if (!shiftHeld && id !== 'pipe' && id !== 'conduit') this.cancelBuild();
    else {
      this.ghost = { x, y, ok: canPlace(state, id, x, y).ok };
      if (this.keyCursor) this.keyCursor = { x, y };
      this.ui.sync();
    }
  },

  /** Lay a run of pipes from the last placed cell to the pointer, L-shaped. */
  layPipeTo(x, y) {
    const state = this.state;
    const id = this.buildId;
    if (!id || (id !== 'pipe' && id !== 'conduit')) return;
    const drag = this.pipeDrag;
    if (!drag) return;
    const from = drag.last || { x, y };
    const cells = [];
    let cx = from.x;
    let cy = from.y;
    const sx = Math.sign(x - cx);
    const sy = Math.sign(y - cy);
    while (cx !== x) {
      cx += sx;
      cells.push({ x: cx, y: cy });
    }
    while (cy !== y) {
      cy += sy;
      cells.push({ x: cx, y: cy });
    }
    let placed = 0;
    for (const c of cells) {
      const r = placeBuilding(state, id, c.x, c.y);
      if (r.ok) {
        placed++;
        drag.last = { x: c.x, y: c.y };
        continue;
      }
      if (/already runs|Occupied/.test(r.reason || '')) continue;
      if (/Not enough/.test(r.reason || '')) this.ui.toast(r.reason, 'warn');
      break;
    }
    if (placed) {
      this.ghost = { x, y, ok: canPlace(state, id, x, y).ok };
      this.audio.place();
    }
  },

  /* ---------- blueprints ---------- */

  startBlueprintCopy() {
    if (!this.state) return;
    this.cancelBuild();
    this.blueprintMode = 'copy';
    this.blueprintRect = null;
    canvas.classList.add('building');
    this.ui.toast('Drag a rectangle to copy that layout.', 'info');
    this.ui.sync();
  },

  startBlueprintPaste() {
    if (!this.blueprint) {
      this.ui.toast('Copy an area first (C).', 'warn');
      return;
    }
    this.buildId = null;
    this.demolishMode = false;
    this.blueprintMode = 'paste';
    this.ghost = null;
    canvas.classList.add('building');
    canvas.classList.remove('demolishing');
    this.ui.sync();
  },

  finishBlueprintCopy(a, b) {
    const ok = this.captureBlueprint(a, b);
    if (!ok) {
      this.blueprintMode = null;
      canvas.classList.remove('building');
      this.ui.sync();
      return;
    }
    this.blueprintMode = 'paste';
    this.ui.toast('Layout copied. Click to place it, Esc to stop.', 'good');
    this.ui.sync();
  },

  captureBlueprint(a, b) {
    const state = this.state;
    const x0 = Math.max(0, Math.min(a.x, b.x));
    const y0 = Math.max(0, Math.min(a.y, b.y));
    const x1 = Math.min(state.map.w - 1, Math.max(a.x, b.x));
    const y1 = Math.min(state.map.h - 1, Math.max(a.y, b.y));
    const pipes = [];
    const buildings = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * state.map.w + x;
        if (state.pipes[i]) pipes.push({ dx: x - x0, dy: y - y0, conduit: !!(state.conduits && state.conduits[i]) });
      }
    }
    for (const bd of state.buildings.slice().sort((p, q) => p.uid - q.uid)) {
      const def = STRUCTURE[bd.id];
      if (bd.x >= x0 && bd.y >= y0 && bd.x + def.w - 1 <= x1 && bd.y + def.h - 1 <= y1) {
        buildings.push({ dx: bd.x - x0, dy: bd.y - y0, id: bd.id });
      }
    }
    if (!pipes.length && !buildings.length) {
      this.ui.toast('Nothing to copy in that area.', 'warn');
      return false;
    }
    this.blueprint = { w: x1 - x0 + 1, h: y1 - y0 + 1, pipes, buildings };
    return true;
  },

  blueprintCost(bp) {
    let protein = 0;
    let atp = 0;
    for (const p of bp.pipes) {
      const c = costOf(this.state, p.conduit ? 'conduit' : 'pipe');
      protein += c.protein || 0;
      atp += c.atp || 0;
    }
    for (const b of bp.buildings) {
      const c = costOf(this.state, b.id);
      protein += c.protein || 0;
      atp += c.atp || 0;
    }
    return { protein, atp };
  },

  stampAt(x, y) {
    const bp = this.blueprint;
    if (!bp) return;
    const state = this.state;
    const cost = this.blueprintCost(bp);
    if (state.colony.proteinBank < cost.protein) {
      this.ui.toast(`Blueprint needs ${cost.protein} protein.`, 'warn');
      this.audio.error();
      return;
    }
    if (state.stock.atp < cost.atp) {
      this.ui.toast(`Blueprint needs ${cost.atp} ATP in circulation.`, 'warn');
      this.audio.error();
      return;
    }
    let placed = 0;
    let blocked = 0;
    for (const p of bp.pipes) {
      const r = placeBuilding(state, p.conduit ? 'conduit' : 'pipe', x + p.dx, y + p.dy);
      if (r.ok) placed++;
      else blocked++;
    }
    for (const b of bp.buildings) {
      const r = placeBuilding(state, b.id, x + b.dx, y + b.dy);
      if (r.ok) placed++;
      else blocked++;
    }
    if (!placed) {
      this.ui.toast('Nothing fits here.', 'warn');
      this.audio.error();
      return;
    }
    pushLog(state, `Blueprint stamped: ${placed} pieces${blocked ? `, ${blocked} blocked` : ''}.`, 'info');
    if (blocked) this.ui.toast(`${placed} placed, ${blocked} blocked.`, 'warn');
    this.audio.place();
    this.ui.sync();
  },

  syncKeyGhost() {
    if (!this.keyCursor || !this.buildId) return;
    const r = canPlace(this.state, this.buildId, this.keyCursor.x, this.keyCursor.y);
    this.ghost = { x: this.keyCursor.x, y: this.keyCursor.y, ok: r.ok, reason: r.reason };
    this.hover = { x: this.keyCursor.x, y: this.keyCursor.y };
  },

  moveKeyCursor(dx, dy) {
    if (!this.state) return;
    const base = this.keyCursor || this.hover || { x: 22, y: 21 };
    const x = Math.max(0, Math.min(this.state.map.w - 1, base.x + dx));
    const y = Math.max(0, Math.min(this.state.map.h - 1, base.y + dy));
    this.keyCursor = { x, y };
    this.ghost = null;
    this.syncKeyGhost();
    this.ui.sync();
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
    recordAction(state, { t: 'tech', id });
    recomputeDerived(state);
    state.netDirty = true;
    pushLog(state, `Research complete: ${t.name}.`, 'good');
    this.audio.tech();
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
    this.adoptState(r.state, 'Colony record loaded.');
    return r;
  },

  async deleteSave(id) {
    await deleteSlot(id);
    this.ui.toast('Slot cleared.', 'info');
  },

  adoptState(state, label) {
    this.state = state;
    this.selectedUid = null;
    this.buildId = null;
    this.demolishMode = false;
    this.blueprintMode = null;
    this.blueprintRect = null;
    this.pipeDrag = null;
    this.keyCursor = null;
    this.ghost = null;
    this.paused = true;
    this.speed = 1;
    this.suppressEra = false;
    canvas.classList.remove('building', 'demolishing');
    if (this.ui) {
      this.ui.lastInspectorKey = '';
      this.ui.lastLogKey = '';
      this.ui.lastTutorialKey = '';
      this.ui.modalKind = null;
      this.ui.el.modals.hidden = true;
      this.ui.el.modals.innerHTML = '';
      this.ui.renderBuildList();
      this.ui.sync();
      if (label) this.ui.toast(label, 'good');
    }
    this.renderer.centerOnStarter(state);
  },

  newGame(seedInput, trait = 'balanced') {
    const seed = seedInput ? hashSeed(String(seedInput)) : Math.floor(Math.random() * 1e9);
    const label = seedInput ? String(seedInput) : String(seed);
    const state = newStateFromSeed(seed, { trait, label });
    this.adoptState(state, null);
    // One step schedules the opening age so the player gets the briefing.
    step(state);
    if (this.ui) this.ui.sync();
    return state;
  },

  /* ---------- first run ---------- */

  showStart(hasSave) {
    const el = document.getElementById('start');
    if (!el) return;
    const cont = document.getElementById('start-continue');
    if (cont) {
      cont.hidden = !hasSave;
      cont.classList.toggle('primary', !!hasSave);
    }
    const tut = document.getElementById('start-tutorial');
    if (tut) tut.classList.toggle('primary', !hasSave);
    const actions = el.querySelector('.start-actions');
    if (actions) actions.classList.toggle('has-save', !!hasSave);
    this.paused = true;
    el.hidden = false;
    const first = document.getElementById(hasSave ? 'start-continue' : 'start-tutorial');
    if (first) window.setTimeout(() => first.focus({ preventScroll: true }), 80);
  },

  hideStart() {
    const el = document.getElementById('start');
    if (el) el.hidden = true;
  },

  chooseStart(mode) {
    this.frontDoor = false;
    this.hideStart();
    if (mode === 'tutorial') {
      // Step first: turning the tour on while it still sits on the last lesson
      // would complete it instantly.
      this.setSetting('tutorialStep', 0);
      this.setSetting('tutorialDone', false);
      this.ui.tourKey = '';
      this.newGame('');
      this.ui.syncTour();
      this.ui.toast('Guided start, lesson 1. Follow the card at the top.', 'info');
      this.flushEraBriefing();
      return;
    }
    if (mode === 'free') {
      this.setSetting('tutorialDone', true);
      this.newGame('');
      this.ui.sync();
      this.ui.toast('Free run. The field manual lives under ?.', 'info');
      this.flushEraBriefing();
      return;
    }
    // Continue: the autosave is already loaded and paused.
    this.ui.tourKey = '';
    this.ui.sync();
    this.flushEraBriefing();
  },

  /** The opening age briefing waits behind the start screen. */
  flushEraBriefing() {
    if (!this.ui || !this.ui.pendingEra) return;
    // Never stack the briefing on top of another dialog; it keeps waiting.
    if (this.ui.modalKind) return;
    this.pauseForModal();
    this.ui.openModal('era');
    this.ui.pendingEra = null;
  },

  /* ---------- exchange ---------- */

  download(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  exportSave() {
    const day = Math.floor(this.state.tick / TICKS_PER_DAY) + 1;
    this.download(`sokeri-day${day}-seed${this.state.seedLabel || this.state.seed}.json`, makeSaveFile(this.state, serialize));
    this.ui.toast('Save file exported.', 'good');
  },

  exportReplay() {
    const day = Math.floor(this.state.tick / TICKS_PER_DAY) + 1;
    this.download(`sokeri-replay-day${day}.json`, makeReplay(this.state));
    this.ui.toast(`Replay exported: seed plus ${(this.state.actions || []).length} commands.`, 'good');
  },

  async importData(data) {
    try {
      if (!data || typeof data !== 'object') return { ok: false, reason: 'Unreadable file.' };
      if (data.kind === 'sokeri-save' && data.state && data.state.map) {
        this.adoptState(deserialize(data.state), 'Imported colony.');
        return { ok: true };
      }
      if (Array.isArray(data.actions) && (Number.isFinite(data.seed) || data.seedLabel)) {
        const r = rebuildReplay(data);
        this.adoptState(r.state, `Replay rebuilt to day ${r.day}.`);
        if (r.skipped) this.ui.toast(`${r.skipped} commands could not be reproduced.`, 'warn');
        return { ok: true };
      }
      if (data.map && data.colony) {
        this.adoptState(deserialize(data), 'Imported colony.');
        return { ok: true };
      }
      return { ok: false, reason: 'Not a SokeriColony save or replay.' };
    } catch (err) {
      return { ok: false, reason: `Import failed: ${err.message || err}` };
    }
  },
};

// Renderer camera helper.
renderer.centerOnStarter = (state) => {
  centerCamera(renderer.cam, canvas, 26, 21.5, 1.22);
};

/** Pick the nearest structure to a touch point, using screen distance. */
function buildingNearScreen(px, py) {
  if (!game.state) return null;
  const rect = canvas.getBoundingClientRect();
  const cam = renderer.cam;
  const limit = Math.max(18, 22 * cam.zoom);
  let best = null;
  let bestDist = Infinity;
  for (const bd of game.state.buildings) {
    const def = STRUCTURE[bd.id];
    const p = project(bd.x + def.w / 2, bd.y + def.h / 2);
    const sx = rect.left + rect.width / 2 + cam.x + p.x * cam.zoom;
    const sy = rect.top + rect.height / 2 + cam.y + p.y * cam.zoom;
    const d = Math.hypot(sx - px, sy - py);
    if (d < limit && d < bestDist) {
      best = bd;
      bestDist = d;
    }
  }
  return best;
}

/* ---------- boot ---------- */
async function boot() {
  const seedParam = params.get('seed');
  const demo = params.get('demo') === '1';
  const daily = params.get('daily') === '1';
  const forceTutorial = params.get('tutorial') === '1';
  const fresh = params.get('new') === '1';
  const traitParam = params.get('trait');
  // Modes that already know which colony to open skip the start screen.
  let direct = demo || daily || fresh || !!seedParam;
  let resumable = false;

  if (demo) {
    const state = newStateFromSeed(20260214);
    buildDemo(state);
    state.recordActions = false;
    game.state = state;
    game.suppressEra = true;
    game.paused = true;
    game.speed = 1;
  } else if (daily) {
    game.newGame(`daily-${new Date().toISOString().slice(0, 10)}`, traitParam || 'balanced');
  } else if (fresh || seedParam) {
    game.newGame(seedParam || '', traitParam || 'balanced');
  } else {
    const autos = await loadSlot('auto').catch(() => ({ ok: false }));
    if (autos && autos.ok) {
      game.state = autos.state;
      game.paused = true;
      game.speed = 1;
      resumable = true;
    } else {
      game.newGame('', traitParam || 'balanced');
    }
  }

  game.demo = demo;
  // True until the player picks a mode: the first age briefing waits for that.
  game.frontDoor = !direct || forceTutorial;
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

  // The front door: tutorial, free run, or the colony already in this browser.
  const onStart = (id, mode) => document.getElementById(id)?.addEventListener('click', () => game.chooseStart(mode));
  onStart('start-tutorial', 'tutorial');
  onStart('start-free', 'free');
  onStart('start-continue', 'continue');
  if (forceTutorial) {
    game.chooseStart('tutorial');
  } else if (!direct) {
    game.showStart(resumable);
  }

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
let miniAcc = 0;
let miniDrag = false;

function frame(now) {
  const dt = Math.min(0.2, (now - last) / 1000);
  last = now;
  // Browsers throttle background tabs unevenly; skip the whole frame so the
  // simulation does not fast-forward and the GPU stays idle.
  if (document.hidden) {
    requestAnimationFrame(frame);
    return;
  }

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
    renderer.adapt?.(dt * 1000);
    renderer.render(game.state, now, {
      hover: game.hover,
      lens: game.lens,
      selected: game.selectedUid,
      buildId: game.buildId,
      ghost: game.ghost,
      keyCursor: game.keyCursor,
      blueprintRect: game.blueprintRect,
      blueprintGhost: game.blueprintMode === 'paste' ? { x: game.hover?.x ?? -99, y: game.hover?.y ?? -99, w: game.blueprint?.w || 0, h: game.blueprint?.h || 0 } : null,
      contrast: game.settings.contrast,
      reduceMotion: game.settings.reduceMotion,
    });
    uiAcc += dt;
    if (uiAcc >= 0.1) {
      uiAcc = 0;
      game.ui.sync();
      if (game.audio) game.audio.crisisPulse(activeCrises(game.state).length > 0);
    }
    miniAcc += dt;
    if (miniAcc >= 0.22 && minimapCanvas) {
      miniAcc = 0;
      drawMinimap(minimapCanvas, game.state, renderer.cam, canvas.clientWidth, canvas.clientHeight);
    }
  }
  requestAnimationFrame(frame);
}

/* ---------- input ---------- */
let pointer = { down: false, moved: false, consumed: false, lastX: 0, lastY: 0, startX: 0, startY: 0, panning: false };
let shiftHeld = false;
const keys = new Set();
const touchPoints = new Map();
let pinch = null;

window.addEventListener('keydown', (e) => {
  shiftHeld = e.shiftKey;
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) keys.add(k);
  const modals = document.getElementById('modals');
  if (modals && !modals.hidden) return;
  const start = document.getElementById('start');
  if (start && !start.hidden) return;

  const arrows = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
  if (arrows[k] && (game.buildId || game.demolishMode)) {
    e.preventDefault();
    game.moveKeyCursor(arrows[k][0], arrows[k][1]);
    return;
  }
  if (k === 'enter' && game.keyCursor && (game.buildId || game.demolishMode)) {
    e.preventDefault();
    if (game.buildId) game.placeAt(game.keyCursor.x, game.keyCursor.y);
    else game.demolishAt(game.keyCursor.x, game.keyCursor.y);
    return;
  }
  if (k === 'l') {
    game.toggleLens();
    return;
  }
  if (k === 'r') {
    game.rotateLayout(1);
    return;
  }
  if (k === 'm') {
    game.mirrorLayout();
    return;
  }
  if (k === 'c') {
    e.preventDefault();
    game.startBlueprintCopy();
    return;
  }
  if (k === 'v') {
    e.preventDefault();
    game.startBlueprintPaste();
  }
});
window.addEventListener('keyup', (e) => {
  shiftHeld = e.shiftKey;
  keys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => keys.clear());

window.addEventListener('pointerdown', () => game.audio?.ensure(), { once: true });

document.addEventListener('visibilitychange', () => {
  const ctx = game.audio?.ctx;
  if (!ctx) return;
  if (document.hidden) ctx.suspend?.().catch(() => {});
  else if (game.settings.sound) ctx.resume?.().catch(() => {});
});

canvas.addEventListener('pointerdown', (e) => {
  game.audio?.ensure();
  try {
    canvas.setPointerCapture?.(e.pointerId);
  } catch {
    /* Synthetic or already-released pointers cannot be captured. */
  }
  if (e.pointerType === 'touch') {
    touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchPoints.size === 2 && !game.buildId && !game.demolishMode && !game.blueprintMode) {
      const [a, b] = [...touchPoints.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      pointer.panning = true;
      pointer.moved = true;
      pointer.consumed = true;
      canvas.classList.remove('dragging');
      return;
    }
    if (pinch) return;
  }
  pointer.down = true;
  pointer.moved = false;
  pointer.consumed = false;
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  pointer.startX = e.clientX;
  pointer.startY = e.clientY;
  pointer.panning = e.button === 1 || e.button === 2 || e.shiftKey;
  if (e.button === 0 && !pointer.panning) canvas.classList.add('dragging');
  if (e.button !== 0 || pointer.panning || !game.state) return;

  const tile = renderer.pick(e.clientX, e.clientY);
  if (game.blueprintMode === 'copy') {
    game.blueprintRect = { a: tile, b: tile };
    return;
  }
  if (game.blueprintMode === 'paste') {
    game.stampAt(tile.x, tile.y);
    pointer.consumed = true;
    return;
  }
  if (game.buildId === 'pipe' || game.buildId === 'conduit') {
    game.pipeDrag = { last: null };
    game.placeAt(tile.x, tile.y);
    if (game.buildId) game.pipeDrag.last = { x: tile.x, y: tile.y };
    else game.pipeDrag = null;
    pointer.consumed = true;
    return;
  }
  if (game.demolishMode && pipeAt(game.state, tile.x, tile.y)) {
    game.pipeDrag = { demolish: true, last: tile };
    game.demolishPipeAt(tile.x, tile.y);
    pointer.moved = true;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' && touchPoints.has(e.pointerId)) {
    touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touchPoints.size >= 2) {
      const [a, b] = [...touchPoints.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const factor = Math.max(0.75, Math.min(1.35, dist / pinch.dist));
      zoomAt(renderer.cam, canvas, cx, cy, factor);
      renderer.cam.x += cx - pinch.cx;
      renderer.cam.y += cy - pinch.cy;
      pinch = { dist, cx, cy };
      return;
    }
  }
  const dx = e.clientX - pointer.lastX;
  const dy = e.clientY - pointer.lastY;
  const tile = renderer.pick(e.clientX, e.clientY);

  if (pointer.down) {
    if (game.blueprintRect) {
      game.blueprintRect.b = tile;
    } else if (game.pipeDrag) {
      if (game.pipeDrag.demolish) game.demolishPipeAt(tile.x, tile.y);
      else game.layPipeTo(tile.x, tile.y);
    } else {
      const travel = Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY);
      const slop = e.pointerType === 'touch' ? 10 : 4;
      if (pointer.panning || travel > slop) {
        pointer.panning = true;
        pointer.moved = true;
        renderer.cam.x += dx;
        renderer.cam.y += dy;
      }
    }
  }
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;

  game.hover = tile;
  if (minimapCoords) minimapCoords.textContent = `${tile.x}, ${tile.y}`;
  updateGhost(tile);
  updatePointerTooltip(tile, e.clientX, e.clientY);
});

canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') {
    touchPoints.delete(e.pointerId);
    if (touchPoints.size < 2 && pinch) {
      pointer.moved = true;
      pinch = null;
    }
  }
  const wasDrag = pointer.moved || !!game.pipeDrag;
  pointer.down = false;
  pointer.panning = false;
  canvas.classList.remove('dragging');
  if (game.blueprintRect) {
    const rect = game.blueprintRect;
    game.blueprintRect = null;
    if (rect) game.finishBlueprintCopy(rect.a, rect.b);
    return;
  }
  if (game.pipeDrag) {
    game.pipeDrag = null;
    return;
  }
  if (pointer.consumed) return;
  if (!wasDrag && e.button === 0 && game.state) {
    const tile = renderer.pick(e.clientX, e.clientY);
    if (game.buildId) game.placeAt(tile.x, tile.y);
    else if (game.demolishMode) game.demolishAt(tile.x, tile.y);
    else {
      let b = buildingAt(game.state, tile.x, tile.y);
      // A phone tap on a small roof rarely lands on the ground-tile centre.
      if (!b && e.pointerType === 'touch') b = buildingNearScreen(e.clientX, e.clientY);
      game.selectBuilding(b ? b.uid : null);
    }
  }
});

canvas.addEventListener('pointercancel', (e) => {
  touchPoints.delete(e.pointerId);
  if (touchPoints.size < 2) pinch = null;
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
  if (game.buildId || game.demolishMode || game.blueprintMode) game.cancelBuild();
  else game.selectBuilding(null);
});

window.addEventListener('resize', () => renderer.resize());

/* ---------- minimap navigation ---------- */
function focusFromMinimap(e) {
  if (!game.state || !minimapCanvas) return;
  const rect = minimapCanvas.getBoundingClientRect();
  const tx = ((e.clientX - rect.left) / rect.width) * game.state.map.w;
  const ty = ((e.clientY - rect.top) / rect.height) * game.state.map.h;
  centerCamera(renderer.cam, canvas, tx, ty, renderer.cam.zoom);
}

if (minimapCanvas) {
  minimapCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    miniDrag = true;
    try {
      minimapCanvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    focusFromMinimap(e);
  });
  minimapCanvas.addEventListener('pointermove', (e) => {
    if (miniDrag) focusFromMinimap(e);
  });
  window.addEventListener('pointerup', () => {
    miniDrag = false;
  });
}

function updateGhost(tile) {
  if (!game.state || !game.buildId) {
    if (!game.keyCursor || !game.buildId) game.ghost = null;
    return;
  }
  const r = canPlace(game.state, game.buildId, tile.x, tile.y);
  game.ghost = { x: tile.x, y: tile.y, ok: r.ok, reason: r.reason };
}

function updatePointerTooltip(tile, cx, cy) {
  if (!game.state) return;
  if (game.buildId || game.blueprintMode) {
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
  if (game.buildId || game.demolishMode) return;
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
