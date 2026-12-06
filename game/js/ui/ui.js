import { icon } from './icons.js';
import {
  RES, RESOURCES, STRUCTURES, STRUCTURE, CATEGORIES, TECHS, TECH, AGES, CRISIS_INFO,
  TILE_INFO, TILE, REGIONS, TICKS_PER_DAY, HOST_TRAITS, HOST_TRAIT_ORDER, GOAL_POOL,
} from '../core/content.js';
import { project } from '../render/iso.js';
import { costOf, canAfford, regionAtCell, tileAt } from '../core/state.js';
import { activeCrises, nextCrises, depotCapacity } from '../core/sim.js';
import { portsConnected } from '../core/logistics.js';
import { listSlots, describeSlot, SLOT_IDS } from '../core/save.js';
import {
  TUTORIAL_STEPS, TUTORIAL_LENGTH, stepAt, stepIndex, stepComplete, parseAction, tutorialProgress,
} from './tutorial.js';

const fmt = (n, d = 1) => {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
  if (Math.abs(n) >= 100) return Math.round(n).toString();
  return n.toFixed(d);
};
const clockLabel = (ticks) => {
  const totalHours = (ticks / TICKS_PER_DAY) * 24;
  const h = Math.max(0, Math.round(totalHours));
  return `${h}h`;
};

export class UI {
  constructor(game) {
    this.game = game;
    this.cat = 'logistics';
    this.lastLogKey = '';
    this.lastInspectorKey = '';
    this.pendingEra = null;
    this.modalKind = null;
    this.lastTutorialKey = '';
    this.lastInspectorUid = null;
    this.lastCoachKey = '';
    this.coachDismissed = new Set();
    this.tourKey = '';
    this.highlightTimer = null;
    this.advancing = false;
  }

  mount() {
    this.el = {
      viabilityBar: document.getElementById('viability-bar'),
      viabilityVal: document.getElementById('viability-val'),
      popVal: document.getElementById('pop-val'),
      researchVal: document.getElementById('research-val'),
      dayVal: document.getElementById('day-val'),
      ageVal: document.getElementById('age-val'),
      ageSub: document.getElementById('age-sub'),
      resourceStrip: document.getElementById('resource-strip'),
      speeds: document.getElementById('speeds'),
      buildList: document.getElementById('build-list'),
      catTabs: document.getElementById('cat-tabs'),
      inspector: document.getElementById('inspector'),
      topbar: document.getElementById('topbar'),
      buildbar: document.getElementById('buildbar'),
      sheetBtn: document.getElementById('btn-sheet'),
      bpRotate: document.getElementById('btn-bp-rotate'),
      bpMirror: document.getElementById('btn-bp-mirror'),
      bpCode: document.getElementById('btn-bp-code'),
      lensBtn: document.getElementById('btn-lens'),
      lensLegend: document.getElementById('lens-legend'),
      zoomIn: document.getElementById('zoom-in'),
      zoomOut: document.getElementById('zoom-out'),
      zoomReset: document.getElementById('zoom-reset'),
      coach: document.getElementById('coach'),
      srStatus: document.getElementById('sr-status'),
      logFeed: document.getElementById('log-feed'),
      crisisStrip: document.getElementById('crisis-strip'),
      toasts: document.getElementById('toast-stack'),
      modals: document.getElementById('modals'),
      tooltip: document.getElementById('tooltip'),
      btnCancel: document.getElementById('btn-cancel'),
      btnDemolish: document.getElementById('btn-demolish'),
      readout: document.getElementById('metabolic-readout'),
      boot: document.getElementById('boot'),
      tour: document.getElementById('tour'),
      tourRing: document.getElementById('tour-ring'),
      tourPath: document.getElementById('tour-path'),
      bpCopy: document.getElementById('btn-bp-copy'),
      bpPaste: document.getElementById('btn-bp-paste'),
      bpInfo: document.getElementById('bp-info'),
      btnSound: document.getElementById('btn-sound'),
    };

    this.el.inspector.setAttribute('role', 'region');
    this.el.inspector.setAttribute('aria-label', 'Structure inspector');
    this.buildChips();
    this.buildTabs();
    this.renderBuildList();
    this.bind();
  }

  buildChips() {
    this.el.resourceStrip.innerHTML = RESOURCES.map(
      (r) => `<div class="chip" data-res="${r}" role="listitem" title="${RES[r].name}">
        ${icon(r)}
        <div class="chip-body">
          <span class="chip-val" data-val="${r}">0</span>
          <span class="chip-short">${RES[r].short}</span>
        </div>
      </div>`,
    ).join('');
  }

  buildTabs() {
    this.el.catTabs.innerHTML = CATEGORIES.map(
      (c) => `<button type="button" role="tab" data-cat="${c.id}" class="${c.id === this.cat ? 'on' : ''}">${c.name}</button>`,
    ).join('');
  }

  renderBuildList() {
    const state = this.game.state;
    const items = STRUCTURES.filter((s) => s.cat === this.cat);
    this.el.buildList.innerHTML = items
      .map((def) => {
        const cost = def.cost || {};
        const costText = [cost.protein ? `${cost.protein} PRT` : '', cost.atp ? `${cost.atp} ATP` : '']
          .filter(Boolean)
          .join('<br>');
        const locked = def.tech && !state.techs.includes(def.tech);
        const costLabel = [cost.protein ? `${cost.protein} protein` : '', cost.atp ? `${cost.atp} ATP` : ''].filter(Boolean).join(' and ');
        const label = `${def.name}. ${costLabel || 'No cost'}${locked ? ', locked' : ''}`;
        return `<button type="button" class="build-item ${locked ? 'locked' : ''}" data-build="${def.id}" aria-label="${escapeAttr(label)}" aria-pressed="false">
          ${icon(def.glyph)}
          <span class="name">${def.name}</span>
          <span class="meta">${def.stats ? def.stats.split('·')[0].trim() : ''}</span>
          <span class="cost">${costText || '—'}</span>
          ${locked ? `<span class="lock">${TECH[def.tech]?.name || 'Locked'}</span>` : ''}
        </button>`;
      })
      .join('');
    this.updateBuildStates();
  }

  bind() {
    this.el.speeds.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-speed]');
      if (!b) return;
      this.game.setSpeed(Number(b.dataset.speed));
    });

    document.getElementById('btn-menu').addEventListener('click', () => this.openMenu());
    this.el.btnSound.addEventListener('click', () => this.game.setSetting('sound', !this.game.settings.sound));
    this.el.bpCopy.addEventListener('click', () => this.game.startBlueprintCopy());
    this.el.bpPaste.addEventListener('click', () => this.game.startBlueprintPaste());
    this.el.bpRotate.addEventListener('click', () => this.game.rotateLayout(1));
    this.el.bpMirror.addEventListener('click', () => this.game.mirrorLayout());
    this.el.bpCode.addEventListener('click', () => this.openBlueprintCode());
    this.el.lensBtn.addEventListener('click', () => this.game.toggleLens());
    this.el.sheetBtn.addEventListener('click', () => this.toggleSheet());
    this.el.zoomIn.addEventListener('click', () => this.game.zoomBy(1.25));
    this.el.zoomOut.addEventListener('click', () => this.game.zoomBy(0.8));
    this.el.zoomReset.addEventListener('click', () => this.game.renderer.centerOnStarter?.(this.game.state));
    this.el.coach.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="coach-dismiss"]')) return;
      const p = tutorialProgress(this.game.state);
      this.coachDismissed.add(p.index);
      this.el.coach.hidden = true;
      this.lastCoachKey = '';
    });
    this.el.tour.addEventListener('click', (e) => {
      const act = e.target.closest('[data-action]');
      if (!act) return;
      const a = act.dataset.action;
      if (a === 'tour-next') this.advanceTour(true);
      else if (a === 'tour-show') this.showStep();
      else if (a === 'tour-highlight') this.highlightForStep(this.currentStep());
      else if (a === 'tour-end') this.endTour();
    });
    this.el.modals.addEventListener('change', (e) => {
      if (e.target.id !== 'import-file') return;
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) this.importFile(file);
    });
    document.getElementById('btn-tech').addEventListener('click', () => this.openModal('tech'));
    document.getElementById('btn-objectives').addEventListener('click', () => this.openModal('objectives'));
    document.getElementById('btn-help').addEventListener('click', () => this.openModal('manual'));
    this.el.btnDemolish.addEventListener('click', () => this.game.toggleDemolish());
    this.el.btnCancel.addEventListener('click', () => this.game.cancelBuild());

    this.el.catTabs.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-cat]');
      if (!b) return;
      this.cat = b.dataset.cat;
      for (const tab of this.el.catTabs.children) tab.classList.toggle('on', tab.dataset.cat === this.cat);
      this.renderBuildList();
    });

    this.el.buildList.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-build]');
      if (!b) return;
      const def = STRUCTURE[b.dataset.build];
      if (def.tech && !this.game.state.techs.includes(def.tech)) {
        this.toast(`${TECH[def.tech]?.name || 'This structure'} must be researched first.`, 'warn');
        return;
      }
      this.game.beginBuild(b.dataset.build);
    });

    this.el.inspector.addEventListener('click', (e) => {
      const act = e.target.closest('[data-action]');
      if (!act) return;
      const { action } = act.dataset;
      if (action === 'close-inspector') this.game.selectBuilding(null);
      if (action === 'power') this.game.toggleSelectedPower();
      if (action === 'demolish') this.game.demolishSelected();
    });

    // The phone inspector has to live between the header and the build sheet,
    // and both of those change height with wrapping, tabs and safe areas.
    window.addEventListener('resize', () => {
      this.placeInspector();
      this.clearHighlight();
    });
    if (window.ResizeObserver) {
      this.hudObserver = new ResizeObserver(() => this.placeInspector());
      this.hudObserver.observe(this.el.topbar);
      this.hudObserver.observe(this.el.buildbar);
    }

    this.el.modals.addEventListener('click', (e) => {
      if (e.target === this.el.modals) {
        if (this.modalKind === 'era' || this.modalKind === 'end') return;
        this.closeModal();
        return;
      }
      const close = e.target.closest('[data-close]');
      if (close) {
        this.closeModal();
        return;
      }
      const act = e.target.closest('[data-action]');
      if (!act) return;
      this.handleModalAction(act);
    });

    document.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (this.modalKind && k === 'tab') {
        this.trapModalFocus(e);
        return;
      }
      const startEl = document.getElementById('start');
      if (startEl && !startEl.hidden) return;
      if (k === 'escape') {
        if (this.modalKind && this.modalKind !== 'era' && this.modalKind !== 'end') this.closeModal();
        else if (this.game.buildId || this.game.demolishMode) this.game.cancelBuild();
        else this.game.selectBuilding(null);
        return;
      }
      if (this.modalKind === 'era' || this.modalKind === 'end') return;
      if (k === ' ') {
        e.preventDefault();
        this.game.togglePause();
      }
      if (k === '1') this.game.setSpeed(1);
      if (k === '2') this.game.setSpeed(2);
      if (k === '3') this.game.setSpeed(4);
      if (k === 'b') this.el.catTabs.querySelector('button')?.focus();
      if (k === 'd') this.game.toggleDemolish();
      if (k === 't') this.openModal('tech');
      if (k === 'o') this.openModal('objectives');
      if (k === '?' || k === 'h') this.openModal('manual');
    });
  }

  /* ---------- per-frame-ish sync ---------- */
  sync() {
    const state = this.game.state;
    if (!state) return;
    const day = Math.floor(state.tick / TICKS_PER_DAY) + 1;
    const age = AGES[state.era ?? 0] || AGES[0];

    for (const r of RESOURCES) {
      const el = this.el.resourceStrip.querySelector(`[data-val="${r}"]`);
      if (el) el.textContent = fmt(state.stock[r] ?? 0);
      const chip = el?.closest('.chip');
      if (chip) {
        chip.classList.toggle('alert', r === 'lactate' && (state.stock.lactate || 0) > 70);
        chip.classList.toggle('good', r === 'atp' && (state.rates?.atpProduced || 0) > (state.rates?.atpConsumed || 0));
      }
    }

    const v = state.colony.viability;
    this.el.viabilityBar.style.width = `${Math.max(0, Math.min(100, v))}%`;
    this.el.viabilityBar.className = v < 35 ? 'bad' : v < 65 ? 'warn' : '';
    this.el.viabilityVal.textContent = Math.round(v);
    this.el.popVal.textContent = `${Math.floor(state.colony.pop)} / ${state.popCap}`;
    this.el.researchVal.textContent = Math.floor(state.colony.research);
    this.el.dayVal.textContent = day;
    this.el.ageVal.textContent = age.name;
    this.el.ageSub.textContent = age.subtitle;

    for (const b of this.el.speeds.children) {
      b.classList.toggle('on', Number(b.dataset.speed) === this.game.effectiveSpeed());
    }

    this.updateBuildStates();
    this.syncReadout();
    this.syncInspector();
    this.syncLens();
    // A canceled build must not leave a marker on the map.
    if (this.mapHighlight && !this.game.buildId) this.clearHighlight();
    this.syncCoach();
    this.syncLog();
    this.syncCrisis();
    this.syncTour();
    this.syncBlueprint();
    this.syncSound();
    this.consumeMessages();
  }

  /* ---------- guided start ---------- */

  /** The tour runs until the player finishes or ends it. Demo scenes skip it. */
  tourActive() {
    const g = this.game;
    if (!g || !g.state || g.demo) return false;
    return !g.settings.tutorialDone;
  }

  currentStep() {
    return stepAt(stepIndex(this.game.settings));
  }

  syncTour() {
    const el = this.el.tour;
    if (!el) return;
    // Toasts move out of the lesson card's way while the tour is on.
    document.documentElement.classList.toggle('tour-on', this.tourActive());
    if (!this.tourActive()) {
      if (!el.hidden) el.hidden = true;
      this.clearHighlight();
      this.tourKey = '';
      return;
    }
    const i = stepIndex(this.game.settings);
    if (i >= TUTORIAL_LENGTH) {
      this.completeTour();
      return;
    }
    const step = TUTORIAL_STEPS[i];
    const key = `${i}:${step.id}`;
    if (key !== this.tourKey) {
      this.tourKey = key;
      this.clearHighlight();
      const dots = TUTORIAL_STEPS.map((s, n) => `<i class="${n < i ? 'done' : n === i ? 'now' : ''}"></i>`).join('');
      el.innerHTML = `
        <div class="tour-top">
          <span>Guided start <b>${i + 1}/${TUTORIAL_LENGTH}</b></span>
          <span class="tour-dots" aria-hidden="true">${dots}</span>
          <button type="button" class="tour-close" data-action="tour-end">End tour</button>
        </div>
        <h3>${escapeHtml(step.title)}</h3>
        <p class="tour-body">${escapeHtml(step.body)}</p>
        <p class="tour-why">${escapeHtml(step.why || '')}</p>
        <p class="tour-task"><b>Your move</b><span>${escapeHtml(step.task)}</span></p>
        <div class="tour-actions">
          ${step.action ? '<button type="button" class="btn primary" data-action="tour-show">Show me</button>' : ''}
          ${step.manual ? '<button type="button" class="btn primary" data-action="tour-next">Continue</button>' : '<span class="tour-hint">Clear the task to move on</span>'}
          ${step.target && !step.action ? '<button type="button" class="btn" data-action="tour-highlight">Point it out</button>' : ''}
          <span class="spacer"></span>
          ${step.manual ? '' : '<button type="button" class="btn small" data-action="tour-next">Skip lesson</button>'}
        </div>`;
      el.hidden = false;
      // On a phone the open rail leaves no map to build on, so build lessons
      // start with the sheet folded; "Show me" unfolds it again.
      if (step.action && step.action.startsWith('build') && window.matchMedia('(max-width: 620px)').matches) {
        const bar = this.el.buildbar;
        if (bar && !bar.classList.contains('peek')) this.toggleSheet();
      }
      this.announce(`Lesson ${i + 1} of ${TUTORIAL_LENGTH}. ${step.title}`);
    }
    this.syncMapHighlight();
    if (!step.manual && stepComplete(step, this.game.state, this.game)) this.advanceTour();
  }

  advanceTour(silent = false) {
    if (this.advancing) return;
    this.advancing = true;
    const next = stepIndex(this.game.settings) + 1;
    this.clearHighlight();
    if (next >= TUTORIAL_LENGTH) {
      this.advancing = false;
      this.completeTour();
      return;
    }
    this.tourKey = '';
    this.game.setSetting('tutorialStep', next);
    if (!silent) this.toast(`Lesson cleared. Next: ${TUTORIAL_STEPS[next].title}.`, 'good');
    this.syncTour();
    this.advancing = false;
    // An age briefing that arrived mid-lesson waits for this break.
    this.game.flushEraBriefing();
  }

  completeTour() {
    if (this.game.settings.tutorialDone) return;
    this.game.setSetting('tutorialDone', true);
    this.game.setSetting('tutorialStep', TUTORIAL_LENGTH);
    if (this.el.tour) this.el.tour.hidden = true;
    this.clearHighlight();
    this.openModal('graduation');
    this.announce('Guided start complete.');
  }

  endTour() {
    this.game.setSetting('tutorialDone', true);
    if (this.el.tour) this.el.tour.hidden = true;
    this.clearHighlight();
    this.toast('Guided start ended. The field manual is under ? any time.', 'warn');
    this.game.flushEraBriefing();
  }

  restartTour() {
    if (this.modalKind) this.closeModal();
    // Step first: the tour must not wake up on the final lesson.
    this.game.setSetting('tutorialStep', 0);
    this.game.setSetting('tutorialDone', false);
    this.tourKey = '';
    this.syncTour();
    this.toast('Guided start restarted at lesson 1.', 'good');
  }

  /** "Show me" arms the build or opens the panel the lesson is about. */
  showStep() {
    const step = this.currentStep();
    if (!step) return;
    const act = parseAction(step.action);
    if (act && act.kind === 'build') {
      // A tap tile the circulation cannot reach yet is useless until vessels
      // arrive, so arm the pipe first and point at the run to lay.
      const site = step.tile ? this.bestTileFor(step.tile) : null;
      const laying = !!(site && site.via && site.via.length);
      this.armBuild(laying ? 'pipe' : act.id);
      this.toast(
        laying
          ? `Vessel Pipe armed. Lay the dashed run to the ringed tile, then build the ${act.def.name}.`
          : `${act.def.name} armed. Click the map to place it.`,
        'info',
      );
      this.highlightForStep(step);
      return;
    }
    if (act && act.kind === 'open') {
      this.openModal(act.arg);
      return;
    }
    if (act && act.kind === 'speed') this.game.setSpeed(Number(act.arg) || 1);
    this.highlightForStep(step);
  }

  /** Select a structure in the catalogue and arm it for placement. */
  armBuild(id) {
    const def = STRUCTURE[id];
    if (!def) return;
    this.cat = def.cat;
    for (const tab of this.el.catTabs.children) tab.classList.toggle('on', tab.dataset.cat === this.cat);
    this.renderBuildList();
    this.game.beginBuild(id);
  }

  /** Point at a map cell when the lesson names one, otherwise at the HUD. */
  highlightForStep(step) {
    if (!step) return;
    if (step.tile) {
      const site = this.bestTileFor(step.tile);
      if (site) {
        this.highlightTile(site);
        return;
      }
    }
    this.highlight(step.target);
  }

  /**
   * The pipe component the colony actually runs on: the largest connected run.
   * A stray island of pipe is not circulation, and a tap on it does nothing.
   */
  mainNetwork(state) {
    const W = state.map.w;
    const H = state.map.h;
    const cells = Object.keys(state.pipes).map(Number);
    const comp = new Int32Array(W * H).fill(-1);
    const queue = new Int32Array(cells.length || 1);
    let count = 0;
    let main = -1;
    let size = 0;
    for (const start of cells) {
      if (comp[start] !== -1) continue;
      const id = count++;
      let head = 0;
      let tail = 0;
      let here = 0;
      queue[tail++] = start;
      comp[start] = id;
      while (head < tail) {
        const i = queue[head++];
        here++;
        const x = i % W;
        const y = (i - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (state.pipes[n] !== undefined && comp[n] === -1) {
            comp[n] = id;
            queue[tail++] = n;
          }
        }
      }
      if (here > size) {
        size = here;
        main = id;
      }
    }
    return { comp, main, size };
  }

  /**
   * How many new segments separate each reachable tile from the circulation:
   * `dist` is the run still to lay, `prev` walks back to a live pipe. A tile
   * stays at -1 when no pipe can get there (airway, scar, structure in the way,
   * or a tap tile the structure itself will occupy).
   */
  pipeReach(state, net, occupied, avoidTile) {
    const W = state.map.w;
    const H = state.map.h;
    const dist = new Int32Array(W * H).fill(-1);
    const prev = new Int32Array(W * H).fill(-1);
    const queue = new Int32Array(W * H);
    let head = 0;
    let tail = 0;
    if (net.size) {
      for (const i of Object.keys(state.pipes).map(Number)) {
        if (net.comp[i] !== net.main) continue;
        dist[i] = 0;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % W;
      const y = (i - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (dist[n] !== -1 || state.pipes[n] !== undefined || occupied.has(n)) continue;
        const t = state.map.tiles[n];
        if (t === TILE.AIRWAY || t === TILE.CALCIFIED || t === avoidTile) continue;
        dist[n] = dist[i] + 1;
        prev[n] = i;
        queue[tail++] = n;
      }
    }
    return { dist, prev };
  }

  /** The new segments from the network out to `cell`, in laying order. */
  pipeRun(W, dist, prev, cell) {
    const out = [];
    let i = cell;
    while (i !== -1 && dist[i] > 0) {
      const x = i % W;
      out.push({ x, y: (i - x) / W });
      i = prev[i];
    }
    return out.reverse();
  }

  /**
   * The best free tile of a kind for the lesson's structure, preferring one the
   * live circulation already reaches so the structure works the moment it
   * lands. Otherwise it picks the tile a short pipe run would reach and returns
   * that run, so the player is shown where to extend instead of guessing.
   */
  bestTileFor(kind) {
    const s = this.game.state;
    const cam = this.game.renderer?.cam;
    const canvas = this.game.canvas || document.getElementById('world');
    if (!s || !cam || !canvas) return null;
    const want = { capillary: TILE.CAPILLARY, airway: TILE.AIRWAY, vessel: TILE.VESSEL }[kind];
    if (want === undefined) return null;
    const W = s.map.w;
    const H = s.map.h;
    const occupied = new Set();
    for (const b of s.buildings) {
      const d = STRUCTURE[b.id] || { w: 1, h: 1 };
      for (let y = b.y; y < b.y + (d.h || 1); y++) {
        for (let x = b.x; x < b.x + (d.w || 1); x++) occupied.add(y * W + x);
      }
    }
    const net = this.mainNetwork(s);
    const { dist, prev } = this.pipeReach(s, net, occupied, want);
    let best = null;
    let bestRun = Infinity;
    let bestScore = Infinity;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (s.map.tiles[i] !== want) continue;
        if (s.pipes[i] !== undefined || occupied.has(i)) continue;
        // Reach through a touching pipe, or through the shortest run of new
        // segments from a neighbouring tile. `run` stays Infinity when neither
        // connects, and such a tile is never marked.
        let run = Infinity;
        let from = -1;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (s.pipes[n] !== undefined) {
            if (net.size && net.comp[n] === net.main) {
              run = 0;
              from = n;
              break;
            }
            continue;
          }
          if (dist[n] !== -1 && dist[n] + 1 < run) {
            run = dist[n] + 1;
            from = n;
          }
        }
        if (run === Infinity || run > bestRun) continue;
        // Cam is measured from the canvas centre, so an offset of zero is
        // the middle of the screen the player is looking at.
        const px = (x - y) * 32 * cam.zoom + cam.x;
        const py = (x + y) * 16 * cam.zoom + cam.y;
        const score = Math.hypot(px, py);
        if (run < bestRun || score < bestScore) {
          bestRun = run;
          bestScore = score;
          best = { x, y, via: run > 0 ? this.pipeRun(W, dist, prev, from) : [] };
        }
      }
    }
    return best;
  }

  /** Client-pixel box of one map diamond. */
  tileScreenRect(x, y) {
    const canvas = this.game.canvas || document.getElementById('world');
    const cam = this.game.renderer?.cam;
    if (!canvas || !cam) return null;
    const r = canvas.getBoundingClientRect();
    const cx = r.left + r.width / 2 + cam.x;
    const cy = r.top + r.height / 2 + cam.y;
    const pts = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([tx, ty]) => {
      const p = project(tx, ty);
      return { x: cx + p.x * cam.zoom, y: cy + p.y * cam.zoom };
    });
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      left: Math.min(...xs),
      top: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  }

  highlightTile(site) {
    const ring = this.el.tourRing;
    if (!site || !ring) return;
    const via = Array.isArray(site.via) ? site.via : [];
    const rect = this.tileScreenRect(site.x, site.y);
    if (!rect) return;
    const pad = 70;
    if (rect.left < pad || rect.top < 150 || rect.left + rect.width > window.innerWidth - pad || rect.top + rect.height > window.innerHeight - 110) {
      // Frame the middle of the run, so the tap tile and the pipes that have to
      // reach it are both on screen.
      const cam = this.game.renderer.cam;
      const far = via.length ? via[0] : site;
      const p = project((site.x + far.x) / 2 + 0.5, (site.y + far.y) / 2 + 0.5);
      cam.x = -p.x * cam.zoom;
      cam.y = -p.y * cam.zoom;
    }
    this.mapHighlight = { x: site.x, y: site.y, via };
    ring.classList.add('tile');
    this.positionMapRing();
    clearTimeout(this.highlightTimer);
    // Long enough to place the building; the lesson ending clears it sooner.
    this.highlightTimer = window.setTimeout(() => this.clearHighlight(), 45000);
  }

  positionMapRing() {
    const mh = this.mapHighlight;
    const ring = this.el.tourRing;
    if (!mh || !ring) return;
    this.positionMapPath();
    const r = this.tileScreenRect(mh.x, mh.y);
    if (!r) return;
    ring.style.left = `${r.left}px`;
    ring.style.top = `${r.top}px`;
    ring.style.width = `${r.width}px`;
    ring.style.height = `${r.height}px`;
    ring.hidden = false;
  }

  /** Dashed cells over the pipe run the lesson wants laid before it is built. */
  positionMapPath() {
    const layer = this.el.tourPath;
    const mh = this.mapHighlight;
    if (!layer) return;
    const via = (mh && mh.via) || [];
    if (!via.length) {
      layer.hidden = true;
      return;
    }
    while (layer.children.length > via.length) layer.lastElementChild.remove();
    while (layer.children.length < via.length) layer.appendChild(document.createElement('i'));
    layer.hidden = false;
    for (let k = 0; k < via.length; k++) {
      const r = this.tileScreenRect(via[k].x, via[k].y);
      const cell = layer.children[k];
      if (!r) {
        cell.style.display = 'none';
        continue;
      }
      cell.style.display = '';
      cell.style.left = `${r.left}px`;
      cell.style.top = `${r.top}px`;
      cell.style.width = `${r.width}px`;
      cell.style.height = `${r.height}px`;
    }
  }

  syncMapHighlight() {
    if (!this.mapHighlight) return;
    if (!this.tourActive()) {
      this.clearHighlight();
      return;
    }
    this.positionMapRing();
  }

  /** A mint ring over a HUD element; it fades on its own. */
  highlight(selector) {
    if (!selector) return;
    const target = document.querySelector(selector);
    const ring = this.el.tourRing;
    if (!target || !ring) return;
    const bar = this.el.buildbar;
    if (bar && bar.classList.contains('peek') && bar.contains(target)) this.toggleSheet();
    const r = target.getBoundingClientRect();
    if (!r.width || !r.height) return;
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
    ring.hidden = false;
    target.classList.add('tour-lit');
    clearTimeout(this.highlightTimer);
    this.highlightTimer = window.setTimeout(() => this.clearHighlight(), 4200);
  }

  clearHighlight() {
    this.mapHighlight = null;
    if (this.el && this.el.tourRing) {
      this.el.tourRing.hidden = true;
      this.el.tourRing.classList.remove('tile');
    }
    if (this.el && this.el.tourPath) {
      this.el.tourPath.hidden = true;
      this.el.tourPath.replaceChildren();
    }
    document.querySelectorAll('.tour-lit').forEach((n) => n.classList.remove('tour-lit'));
    clearTimeout(this.highlightTimer);
    this.highlightTimer = null;
  }

  syncBlueprint() {
    if (!this.el.bpPaste) return;
    const bp = this.game.blueprint;
    this.el.bpPaste.disabled = !bp;
    this.el.bpCopy.classList.toggle('active', this.game.blueprintMode === 'copy');
    this.el.bpPaste.classList.toggle('active', this.game.blueprintMode === 'paste');
    const info = !bp
      ? 'copy a layout to reuse it'
      : `${bp.w}×${bp.h} · ${bp.pipes.length} pipes · ${bp.buildings.length} structures`;
    if (this.el.bpInfo.textContent !== info) this.el.bpInfo.textContent = info;
  }

  syncSound() {
    if (!this.el.btnSound) return;
    const on = !!this.game.settings.sound;
    this.el.btnSound.setAttribute('aria-pressed', String(on));
    this.el.btnSound.classList.toggle('muted', !on);
  }

  updateBuildStates() {
    const state = this.game.state;
    for (const el of this.el.buildList.querySelectorAll('[data-build]')) {
      const def = STRUCTURE[el.dataset.build];
      const locked = def.tech && !state.techs.includes(def.tech);
      const cost = costOf(state, def.id);
      const poor = !canAfford(state, def.id);
      el.classList.toggle('locked', !!locked);
      el.classList.toggle('poor', !locked && poor);
      el.classList.toggle('sel', this.game.buildId === def.id);
      el.setAttribute('aria-pressed', String(this.game.buildId === def.id));
      el.setAttribute('aria-disabled', String(!!locked));
    }
    this.el.btnCancel.hidden = !this.game.buildId && !this.game.demolishMode;
    this.el.btnDemolish.classList.toggle('active', this.game.demolishMode);
  }

  syncReadout() {
    const state = this.game.state;
    const r = state.rates || {};
    const netRaw = (r.atpProduced || 0) - (r.atpConsumed || 0);
    const net = Math.abs(netRaw) < 0.05 ? 0 : netRaw;
    const lac = state.stock.lactate || 0;
    const rows = [
      ['ATP balance', `${net > 0 ? '+' : ''}${fmt(net)}/s`, net > 0 ? 'pos' : net < 0 ? 'neg' : ''],
      ['Oxygen intake', `${fmt(r.oxygenIn || 0)}/s`, 'pos'],
      ['Lactate pooled', `${fmt(lac)} u`, lac > 70 ? 'neg' : lac > 40 ? 'warn' : ''],
      ['Protein output', `${fmt(r.proteinIn || 0)}/s`, 'pos'],
    ];
    this.el.readout.innerHTML = `<div class="readout-head">Metabolic readout</div>` +
      rows.map(([k, v, cls]) => `<div class="readout-row"><span>${k}</span><b class="${cls}">${v}</b></div>`).join('');
  }

  syncInspector() {
    const state = this.game.state;
    const uid = this.game.selectedUid;
    const key = uid ? `b:${uid}:${state.buildings.find((b) => b.uid === uid)?.on}` : '';
    if (!uid) {
      if (this.lastInspectorUid !== null) this.announce('Inspector closed.');
      this.lastInspectorUid = null;
      this.el.inspector.hidden = true;
      this.lastInspectorKey = '';
      return;
    }
    const wasHidden = this.el.inspector.hidden;
    this.el.inspector.hidden = false;
    if (wasHidden) this.placeInspector();
    if (this.lastInspectorUid !== uid) {
      this.lastInspectorUid = uid;
      const def = STRUCTURE[state.buildings.find((x) => x.uid === uid)?.id];
      if (def) this.announce(`${def.name} selected. Inspector open.`);
    }
    if (key !== this.lastInspectorKey) {
      this.lastInspectorKey = key;
      const b = state.buildings.find((x) => x.uid === uid);
      if (!b) {
        this.el.inspector.hidden = true;
        return;
      }
      this.el.inspector.innerHTML = this.buildingHtml(state, b);
    }
    this.updateInspectorValues();
  }

  placeInspector() {
    const el = this.el?.inspector;
    if (!el) return;
    if (window.innerWidth > 620) {
      el.style.removeProperty('--insp-top');
      el.style.removeProperty('--insp-max');
      return;
    }
    const top = Math.round(this.el.topbar.getBoundingClientRect().bottom + 10);
    const sheetTop = Math.round(this.el.buildbar.getBoundingClientRect().top - 10);
    el.style.setProperty('--insp-top', `${top}px`);
    el.style.setProperty('--insp-max', `${Math.max(0, sheetTop - top)}px`);
  }

  stalledReasons(state, b) {
    const def = STRUCTURE[b.id];
    const out = [];
    if (def.id !== 'brain_citadel' && !portsConnected(state, b)) out.push('No pipe touches this footprint.');
    if (!b.on) out.push('The administration has powered it down.');
    if (b.stalled) out.push('Its last tick could not pull the upkeep or input it needs.');
    if ((state.stock.lactate || 0) > 90) out.push(`Lactate is pooled at ${Math.round(state.stock.lactate)}; every generator is throttled to 62%.`);
    if ((state.atpRatio ?? 1) < 0.9) out.push('ATP demand is unmet across the circulation. Add a trunk, a buffer or another generator.');
    if ((state.o2Ratio ?? 1) < 0.6) out.push('Oxygen intake is low; check the airway route and the alveolar vents.');
    if ((state.efficiency ?? 1) < 0.95) out.push('Waste pressure is cutting generator efficiency.');
    return out.slice(0, 3);
  }

  buildingHtml(state, b) {
    const def = STRUCTURE[b.id];
    const connected = portsConnected(state, b);
    const reasons = b.stalled || !connected ? this.stalledReasons(state, b) : [];
    const status = !b.on
      ? '<span class="status off"><i></i>Powered down</span>'
      : b.stalled
        ? '<span class="status stall"><i></i>Stalled</span>'
        : '<span class="status run"><i></i>Operating</span>';
    const rows = [];
    if (def.upkeep) rows.push(['Upkeep', `${def.upkeep} ATP/s`, 'upkeep']);
    if (b.efficiency !== undefined && !['habitat', 'brain_citadel', 'sensor_tower'].includes(def.id)) {
      rows.push(['Throughput', `${Math.round((b.efficiency || 0) * 100)}%`, 'eff']);
    }
    if (def.id === 'glycogen_depot') rows.push(['Glycogen', `${Math.round(b.store.glycogen || 0)} / ${Math.round(depotCapacity(state, b))}`, 'gly']);
    if (def.id === 'vesicle_silo' || def.id === 'insulin_gate') {
      rows.push(['Stored', `${Math.round(RESOURCES.reduce((s, r) => s + (b.store[r] || 0), 0))} units`, 'stored']);
    }
    const storeBars = [];
    if (def.id === 'glycogen_depot') {
      const cap = depotCapacity(state, b);
      storeBars.push(this.storeBar('Glycogen', b.store.glycogen || 0, cap, RES.glycogen.color, 'gly'));
    }
    if (def.id === 'vesicle_silo' || def.id === 'insulin_gate') {
      for (const r of RESOURCES) {
        if (r === 'lactate') continue;
        if ((b.store[r] || 0) > 0.2) storeBars.push(this.storeBar(RES[r].short, b.store[r], def.id === 'insulin_gate' ? 24 : 80, RES[r].color));
      }
    }
    return `
      <div class="insp-head">
        ${icon(def.glyph)}
        <div>
          <h2>${def.name}</h2>
          <small>${def.cat} · ${def.w}×${def.h}</small>
        </div>
        <button class="insp-close" data-action="close-inspector" aria-label="Close">✕</button>
      </div>
      <div class="insp-body">
        ${status}
        ${reasons.length ? `<div class="insp-reasons"><b>Diagnosis</b>${reasons.map((r) => `<span>${escapeHtml(r)}</span>`).join('')}</div>` : ''}
        <p class="insp-desc">${def.desc}</p>
        ${!connected && def.id !== 'brain_citadel' ? '<p class="insp-desc" style="color:#e2a0a0">No pipe touches this structure. Connect it to the circulation.</p>' : ''}
        <div class="insp-stats">
          ${rows.map(([k, val, key]) => `<div class="stat-row"><span>${k}</span><b data-k="${key}">${val}</b></div>`).join('')}
          <div class="stat-row"><span>Region</span><b>${REGIONS[regionAtCell(state, b.x, b.y)].name}</b></div>
        </div>
        ${storeBars.join('')}
        <div class="insp-actions">
          <button data-action="power">${b.on ? 'Power down' : 'Power up'}</button>
          <button data-action="demolish" class="danger">Demolish</button>
        </div>
      </div>`;
  }

  storeBar(label, value, max, color, key = '') {
    const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
    return `<div class="storebar" data-bar="${key}"><label><span>${label}</span><span data-k="barlabel">${Math.round(value)} / ${Math.round(max)}</span></label>
      <div class="track"><i style="width:${pct}%;background:${color}"></i></div></div>`;
  }

  updateInspectorValues() {
    const state = this.game.state;
    const b = state.buildings.find((x) => x.uid === this.game.selectedUid);
    if (!b) return;
    const def = STRUCTURE[b.id];
    const set = (key, text) => {
      const el = this.el.inspector.querySelector(`[data-k="${key}"]`);
      if (el) el.textContent = text;
    };
    if (def.upkeep) set('upkeep', `${def.upkeep} ATP/s`);
    if (b.efficiency !== undefined && !['habitat', 'brain_citadel', 'sensor_tower'].includes(def.id)) {
      set('eff', `${Math.round((b.efficiency || 0) * 100)}%`);
    }
    if (def.id === 'glycogen_depot') {
      const cap = depotCapacity(state, b);
      set('gly', `${Math.round(b.store.glycogen || 0)} / ${Math.round(cap)}`);
      const label = this.el.inspector.querySelector('[data-bar="gly"] [data-k="barlabel"]');
      if (label) label.textContent = `${Math.round(b.store.glycogen || 0)} / ${Math.round(cap)}`;
      const bar = this.el.inspector.querySelector('[data-bar="gly"] .track i');
      if (bar) bar.style.width = `${Math.min(100, ((b.store.glycogen || 0) / cap) * 100)}%`;
    }
    if (def.id === 'vesicle_silo' || def.id === 'insulin_gate') {
      set('stored', `${Math.round(RESOURCES.reduce((s, r) => s + (b.store[r] || 0), 0))} units`);
    }
  }

  syncLog() {
    const state = this.game.state;
    const last = state.log[state.log.length - 1];
    const key = `${state.log.length}:${last?.t}`;
    if (key === this.lastLogKey) return;
    this.lastLogKey = key;
    const entries = state.log.slice(-3);
    this.el.logFeed.innerHTML = entries
      .map((l) => `<div class="log-line ${l.kind}"><i></i><span>${escapeHtml(l.text)}</span></div>`)
      .join('');
  }

  syncCrisis() {
    const state = this.game.state;
    const active = activeCrises(state);
    if (!active.length) {
      this.el.crisisStrip.hidden = true;
      return;
    }
    this.el.crisisStrip.hidden = false;
    const c = active[0];
    const info = CRISIS_INFO[c.kind] || { name: c.name };
    const remaining = c.endTick - state.tick;
    this.el.crisisStrip.innerHTML = `<span class="dot"></span><b>${info.name}</b><span>${info.blurb || ''}</span><span style="opacity:.6">${clockLabel(remaining)} left</span>`;
  }

  consumeMessages() {
    const state = this.game.state;
    const m = state.messages || {};
    if (m.era) {
      this.pendingEra = m.era;
      this.game.audio?.chime();
      delete m.era;
      // The start screen owns the first frame; the briefing opens after it.
      // During the tour the briefing waits for the lesson to clear.
      if (this.game.started && !this.game.frontDoor && !this.tourActive()) {
        this.game.pauseForModal();
        this.openModal('era');
      }
    }
    if (m.objective) {
      this.toast(`Objective complete — ${m.objective.text} (+${m.objective.research} research)`, 'good');
      this.game.audio?.tech();
      delete m.objective;
    }
    if (m.goal) {
      this.toast(`Host goal complete — ${m.goal.text} (+${m.goal.research} RP${m.goal.protein ? `, +${m.goal.protein} PRT` : ''})`, 'good');
      this.game.audio?.tech();
      delete m.goal;
    }
    if (m.crisisWarning) {
      this.toast(`Forecast: ${m.crisisWarning.name} in ${clockLabel(m.crisisWarning.ticks)}.`, 'warn');
      delete m.crisisWarning;
    }
    if (m.crisis) {
      this.toast(`${m.crisis.name} has begun.`, 'bad');
      this.game.audio?.alarm();
      delete m.crisis;
    }
    if (m.defeat || m.victory) {
      this.game.audio?.chime();
      this.game.pauseForModal();
      this.openModal('end');
      delete m.defeat;
      delete m.victory;
    }
  }

  toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.el.toasts.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .4s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 420);
    }, 5200);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove();
  }

  showTooltip(html, x, y) {
    const t = this.el.tooltip;
    t.innerHTML = html;
    t.hidden = false;
    const pad = 14;
    const gap = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    // Prefer the lower-right of the cursor, but flip to the other side and clamp
    // so the box can never leave the viewport, however close to the edge it is.
    let left = x + pad;
    if (left + w > vw - gap) left = x - pad - w;
    left = Math.max(gap, Math.min(left, vw - w - gap));
    let top = y + pad;
    if (top + h > vh - gap) top = y - pad - h;
    top = Math.max(gap, Math.min(top, vh - h - gap));
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
  }

  hideTooltip() {
    this.el.tooltip.hidden = true;
  }

  /* ---------- HUD helpers ---------- */

  toggleSheet() {
    const bar = this.el.buildbar;
    if (!bar) return;
    const peek = !bar.classList.contains('peek');
    bar.classList.toggle('peek', peek);
    this.el.sheetBtn.setAttribute('aria-expanded', String(!peek));
    this.el.sheetBtn.textContent = peek ? 'Build' : 'Minimize';
    this.placeInspector();
    this.syncCoach();
    this.announce(peek ? 'Build sheet minimised.' : 'Build sheet expanded.');
  }

  syncLens() {
    if (!this.el.lensBtn) return;
    const on = !!this.game.lens;
    this.el.lensBtn.classList.toggle('active', on);
    this.el.lensBtn.setAttribute('aria-pressed', String(on));
    this.el.lensLegend.hidden = !on;
  }

  syncCoach() {
    const el = this.el.coach;
    if (!el || !this.game.state) return;
    // The lesson card already carries the same guidance.
    if (this.tourActive()) {
      if (!el.hidden) el.hidden = true;
      this.lastCoachKey = '';
      return;
    }
    // The inspector already explains the selected structure; two overlapping
    // cards in the same band would hide each other. On phones the expanded
    // sheet carries the same training card, so the floating hint is only for
    // map-first play (sheet minimised); on desktop the sheet is always there.
    const phone = window.innerWidth <= 620;
    const duplicatingCard = !phone || (this.el.buildbar && !this.el.buildbar.classList.contains('peek'));
    if ((this.el.inspector && !this.el.inspector.hidden) || duplicatingCard) {
      if (!el.hidden) el.hidden = true;
      this.lastCoachKey = '';
      return;
    }
    const p = tutorialProgress(this.game.state);
    const hidden = p.complete || this.game.settings.tutorialDone || this.coachDismissed.has(p.index);
    if (hidden) {
      el.hidden = true;
      return;
    }
    const key = `coach:${p.index}`;
    if (key === this.lastCoachKey) return;
    this.lastCoachKey = key;
    el.innerHTML = `<span class="coach-step">Field hint ${p.index + 1}/${p.total}</span>
      <p><b>${escapeHtml(p.step.title)}</b> ${escapeHtml(p.step.body)}</p>
      <button type="button" class="coach-x" data-action="coach-dismiss">Got it</button>`;
    el.hidden = false;
  }

  announce(text) {
    const el = this.el.srStatus;
    if (!el) return;
    el.textContent = '';
    window.setTimeout(() => {
      if (this.el.srStatus) this.el.srStatus.textContent = text;
    }, 20);
  }

  copyText(text, okMessage) {
    const done = () => this.toast(okMessage, 'good');
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        done();
      } catch {
        this.toast('Copy failed. Select the text and copy it manually.', 'warn');
      }
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
    else fallback();
  }

  /* ---------- modals ---------- */
  openMenu() {
    this.openModal('menu');
  }

  openModal(kind, payload) {
    if (!this.modalKind) this.modalReturnFocus = document.activeElement;
    this.modalKind = kind;
    this.el.modals.hidden = false;
    if (kind === 'saves') {
      this.renderSaves();
    } else {
      this.el.modals.innerHTML = this.modalHtml(kind, payload);
    }
    // A dialog must own focus, or a keyboard/gamepad player is stranded behind it.
    const first = this.el.modals.querySelector('button:not([disabled]), [href], input, select, [tabindex]:not([tabindex="-1"])');
    if (first) first.focus({ preventScroll: true });
  }

  closeModal() {
    const wasEra = this.modalKind === 'era';
    this.el.modals.hidden = true;
    this.el.modals.innerHTML = '';
    this.modalKind = null;
    if (this.modalReturnFocus && this.modalReturnFocus.focus) this.modalReturnFocus.focus({ preventScroll: true });
    this.modalReturnFocus = null;
    if (wasEra) this.game.setSpeed(1);
    else this.game.resumeFromModal();
  }

  trapModalFocus(e) {
    const nodes = [...this.el.modals.querySelectorAll('button:not([disabled]), [href], input, select, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || !this.el.modals.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !this.el.modals.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }

  refreshModal() {
    if (!this.modalKind) return;
    if (this.modalKind === 'saves') {
      this.renderSaves();
      return;
    }
    this.el.modals.innerHTML = this.modalHtml(this.modalKind);
  }

  modalHtml(kind) {
    if (kind === 'tech') return this.techModal();
    if (kind === 'objectives') return this.objectivesModal();
    if (kind === 'manual') return this.manualModal();
    if (kind === 'menu') return this.menuModal();
    if (kind === 'settings') return this.settingsModal();
    if (kind === 'era') return this.eraModal();
    if (kind === 'end') return this.endModal();
    if (kind === 'blueprint') return this.blueprintModal();
    if (kind === 'graduation') return this.graduationModal();
    return '';
  }

  shell(kind, eyebrow, title, body, foot = '', cls = '') {
    return `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${escapeAttr(title)}">
      <div class="modal-head">
        <div><div class="eyebrow">${eyebrow}</div><h2>${title}</h2></div>
        <button class="modal-close" data-close aria-label="Close">✕</button>
      </div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
    </div>`;
  }

  menuModal() {
    const body = `
      <p class="manual-note">The simulation pauses while this menu is open, unless the age or outcome panel is showing.</p>
      <div class="slots">
        <div class="slot"><div><h3>Resume</h3><small>Return to the colony</small></div><div class="slot-actions"><button class="btn small primary" data-close>Resume</button></div></div>
        <div class="slot"><div><h3>Guided start</h3><small>Replay the tutorial, lesson by lesson</small></div><div class="slot-actions"><button class="btn small" data-action="restart-tour">Replay tour</button></div></div>
        <div class="slot"><div><h3>Save and load</h3><small>Three named slots plus autosave</small></div><div class="slot-actions"><button class="btn small" data-action="open-saves">Open slots</button></div></div>
        <div class="slot"><div><h3>Technology</h3><small>${this.game.state.colony.research.toFixed(0)} research available</small></div><div class="slot-actions"><button class="btn small" data-action="open-tech">Research</button></div></div>
        <div class="slot"><div><h3>Objectives and forecast</h3><small>${AGES[this.game.state.era ?? 0].name}</small></div><div class="slot-actions"><button class="btn small" data-action="open-objectives">View</button></div></div>
        <div class="slot"><div><h3>Field manual</h3><small>Controls, supply rules, crises</small></div><div class="slot-actions"><button class="btn small" data-action="open-manual">Open</button></div></div>
        <div class="slot"><div><h3>Settings</h3><small>Sound, reduced motion, contrast palette</small></div><div class="slot-actions"><button class="btn small" data-action="open-settings">Adjust</button></div></div>
        <div class="slot"><div><h3>Host profile</h3><small>${this.hostSummary()}</small></div><div class="slot-actions"><button class="btn small" data-action="open-objectives">Host goals</button></div></div>
        <div class="slot"><div><h3>Daily host</h3><small>Today's seed, identical for everyone</small></div><div class="slot-actions"><button class="btn small" data-action="new-daily">Start daily</button></div></div>
        <div class="slot"><div><h3>Abandon colony</h3><small>Start a new host with a fresh seed</small></div><div class="slot-actions"><button class="btn small danger" data-action="open-saves">New colony</button></div></div>
      </div>`;
    return this.shell('menu', 'Administration', 'Paused', body, `<span style="margin-right:auto;color:var(--faint);font-size:10px">SokeriColony · deterministic build</span><button class="btn" data-close>Resume</button>`);
  }

  techModal() {
    const state = this.game.state;
    const research = state.colony.research;
    const cards = TECHS.map((t) => {
      const owned = state.techs.includes(t.id);
      const missing = t.req.filter((r) => !state.techs.includes(r));
      const locked = missing.length > 0;
      const afford = research >= t.cost && !owned && !locked;
      return `<div class="tech-card ${owned ? 'owned' : ''} ${locked ? 'locked' : ''} ${afford ? 'afford' : ''}">
        <h3>${t.name}</h3>
        <p>${t.desc}</p>
        <div class="req">${owned ? 'Researched' : locked ? `Requires ${missing.map((m) => TECH[m].name).join(', ')}` : 'Available to research'}</div>
        <div class="row">
          <span class="cost">${t.cost} research</span>
          <button class="btn small ${afford ? 'primary' : ''}" data-action="buy-tech" data-id="${t.id}" ${owned || !afford ? 'disabled' : ''}>${owned ? 'Researched' : locked ? 'Locked' : 'Research'}</button>
        </div>
      </div>`;
    }).join('');
    const body = `<div class="tech-top"><b>${Math.floor(research)}</b><span>research available</span></div><div class="tech-grid">${cards}</div>`;
    return this.shell('tech', 'Section 01', 'Technology tree', body, `<button class="btn" data-close>Close</button>`, 'wide');
  }

  objectivesModal() {
    const state = this.game.state;
    const age = AGES[state.era ?? 0];
    const objs = age.objectives
      .map((o) => {
        const done = !!state.objectives[o.id];
        return `<div class="obj ${done ? 'done' : ''}"><span class="tick">✓</span><span>${o.text}</span><span class="reward">+${o.research} RP · +${o.protein} PRT</span></div>`;
      })
      .join('');
    const active = activeCrises(state);
    const sensors = state.buildingCounts['sensor_tower'] || 0;
    const upcoming = nextCrises(state, 3);
    let forecast = '';
    if (!upcoming.length) {
      forecast = '<p class="manual-note" style="margin:0">No further crises are scheduled in this age.</p>';
    } else if (sensors > 0) {
      forecast = upcoming
        .map((c) => `<div class="crisis-row"><b>${CRISIS_INFO[c.kind]?.name || c.name}</b><span>${CRISIS_INFO[c.kind]?.blurb || ''}</span><span class="when">${clockLabel(c.startTick - state.tick)}</span></div>`)
        .join('');
    } else {
      forecast = '<p class="manual-note" style="margin:0">No sensor grid. Crises arrive without warning until a Sensor Tower watches the host.</p>';
    }
    const activeHtml = active.length
      ? active.map((c) => `<div class="crisis-row"><b style="color:#f0a3a3">${CRISIS_INFO[c.kind]?.name || c.name}</b><span>${CRISIS_INFO[c.kind]?.blurb || ''}</span><span class="when">${clockLabel(c.endTick - state.tick)} left</span></div>`).join('')
      : '<p class="manual-note" style="margin:0">The host is currently stable.</p>';
    const host = HOST_TRAITS[state.host?.id] || HOST_TRAITS.balanced;
    const goals = (state.goals || [])
      .map((g) => {
        const def = GOAL_POOL.find((x) => x.id === g.id);
        if (!def) return '';
        return `<div class="obj ${g.done ? 'done' : ''}"><span class="tick">✓</span><span>${def.text}</span><span class="reward">+${def.research} RP${def.protein ? ` · +${def.protein} PRT` : ''}</span></div>`;
      })
      .join('');
    const body = `
      <p class="section-label">${age.name} · day ${age.startDay}–${age.endDay}</p>
      <p class="manual-note">${age.brief}</p>
      <p class="section-label">Host profile · ${host.name}</p>
      <p class="manual-note">${host.blurb}</p>
      <p class="section-label">Objectives</p>
      <div class="obj-list">${objs}</div>
      <p class="section-label" style="margin-top:14px">Host goals · optional</p>
      <div class="obj-list">${goals || '<p class="manual-note" style="margin:0">No optional goals in this run.</p>'}</div>
      <p class="section-label">Active crises</p>
      ${activeHtml}
      <p class="section-label" style="margin-top:16px">Forecast ${sensors ? `· ${sensors} sensor tower${sensors > 1 ? 's' : ''}` : ''}</p>
      ${forecast}`;
    return this.shell('objectives', 'Section 02', 'Objectives and forecast', body, `<button class="btn" data-close>Close</button>`);
  }

  graduationModal() {
    const rows = [
      ['Connect first.', 'A structure only works through a pipe that touches one of its ports. Lay the pipe before you place the building.'],
      ['Four things in balance.', 'Glucose and oxygen come in, ATP pays for everything, lactate has to go out. If one stops moving, look downstream of it.'],
      ['Vent before ninety.', 'Above 90 pooled lactate every generator drops to 62% output. A sluice on a vessel tile is the cheapest insurance in the game.'],
      ['Protein is the build budget.', 'Muscle Power Plants convert surplus ATP into protein, and work 40% harder in the Muscle Grid.'],
      ['Read the diagnostics.', 'The metabolic readout under the rail shows ATP balance, oxygen intake and pooled lactate. The flow lens (L) shows which pipes are saturated.'],
      ['Prepare in the quiet.', 'Objectives (O) lists what the current age wants and what is coming. Build for the next crisis, not the last one.'],
    ];
    const body = `<div class="era-modal">
      <div class="grad-hero">
        <div class="grad-badge" aria-hidden="true">✓</div>
        <h1>You know the loop.</h1>
        <p>Guided start complete — the colony is yours now.</p>
      </div>
      <div class="grad-grid">
        ${rows.map(([b, text], i) => `<div class="grad-row"><span>${i + 1}</span><div><b>${b}</b> ${text}</div></div>`).join('')}
      </div>
      <p class="manual-note">The same rules hold for all twenty-seven days. If you forget something, the field manual is under <b>?</b> and the objectives panel under <b>O</b>.</p>
    </div>`;
    return this.shell(
      'graduation',
      'Guided start',
      'Lesson complete',
      body,
      `<button class="btn primary" data-action="open-objectives">Open objectives</button><button class="btn" data-action="open-manual">Field manual</button><button class="btn small" data-close>Back to the colony</button>`,
      'slim',
    );
  }

  manualModal() {
    const body = `
      <div class="man-section">
        <h3>What you are doing</h3>
        <p>You are the administration of a colony of cells inside a human body. A run lasts <b>twenty-seven days</b> across five ages, and one day is forty seconds of simulation. You never move cells directly: you place structures, connect them with pipes, and keep the host's chemistry inside the range it can tolerate.</p>
        <p>The only number that ends a run is <b>viability</b>, the bar at the top left. It falls while ATP demand goes unmet, while oxygen runs short, and while lactate pools. At zero the host rejects the colony.</p>
      </div>

      <div class="man-cols">
        <div class="man-section">
          <h3>The loop, in four steps</h3>
          <div class="man-list">
            <div class="man-row"><b>1 · Draw</b><span>Glucose Pumps on capillary tiles and Alveolar Vents on airway tiles pull glucose and oxygen out of the host.</span></div>
            <div class="man-row"><b>2 · Burn</b><span>Mitochondria turn glucose and oxygen into ATP and lactate. ATP pays upkeep, construction and every conversion.</span></div>
            <div class="man-row"><b>3 · Build</b><span>Protein pays for structures. Muscle Power Plants make protein from surplus ATP; the Muscle Grid adds 40%.</span></div>
            <div class="man-row"><b>4 · Clean</b><span>Lactate Sluices on vessel tiles dump exhaust back into the host before it throttles every generator.</span></div>
          </div>
        </div>
        <div class="man-section">
          <h3>Resources</h3>
          <div class="man-list">
            <div class="man-row"><b>Glucose</b><span>Fuel. Drawn by pumps, buffered by Glycogen Depots.</span></div>
            <div class="man-row"><b>Oxygen</b><span>Fuel. Only vents bring it in; fever and heat crises cut it.</span></div>
            <div class="man-row"><b>ATP</b><span>Spending power for upkeep, building and conversions.</span></div>
            <div class="man-row"><b>Glycogen</b><span>Stored glucose — the buffer that carries a storm.</span></div>
            <div class="man-row"><b>Lactate</b><span>Exhaust. Above 90 in circulation, generators run at 62%.</span></div>
            <div class="man-row"><b>Protein</b><span>Building material for every structure.</span></div>
            <div class="man-row"><b>Lipids</b><span>Backup fuel. Ketone Generators burn it without oxygen.</span></div>
          </div>
        </div>
      </div>

      <div class="man-section">
        <h3>Circulation is physical</h3>
        <p>A structure works only while a pipe touches its port. A pipe segment holds <b>twelve units</b> of every resource and moves them at 11 units per second; a Myelin Conduit holds thirty at 18 u/s. Vessel tiles add 25% throughput, and an Insulin Receptor Gate boosts every pipe it touches.</p>
        <p>That means distance and branching are real costs. One long thin line starves the far end, a single junction feeding six buildings saturates, and a clot can cut a whole district. Build loops and short spurs, and keep storage near where the demand is.</p>
      </div>

      <div class="man-cols">
        <div class="man-section">
          <h3>Districts</h3>
          <div class="man-list">
            <div class="man-row"><b>Bloodstream</b><span>Open tissue. Pipe flow +10%. Good for the trunk.</span></div>
            <div class="man-row"><b>Brain Vault</b><span>Research +25%. The only site for the Brain Citadel.</span></div>
            <div class="man-row"><b>Liver Depots</b><span>Glycogen capacity +50%. Put storage here.</span></div>
            <div class="man-row"><b>Muscle Grid</b><span>Protein output +40%. Put Muscle Plants here.</span></div>
          </div>
        </div>
        <div class="man-section">
          <h3>Structures by role</h3>
          <div class="man-list">
            <div class="man-row"><b>Logistics</b><span>Vessel Pipe, Myelin Conduit, Insulin Gate. The network itself.</span></div>
            <div class="man-row"><b>Intake</b><span>Glucose Pump (capillary), Alveolar Vent (airway), Adipose Tap (lipids).</span></div>
            <div class="man-row"><b>Power</b><span>Mitochondrion, Muscle Plant, Ketone Generator, Fermentation Chamber.</span></div>
            <div class="man-row"><b>Storage</b><span>Glycogen Depot, Enzyme Refinery, Vesicle Silo.</span></div>
            <div class="man-row"><b>Support</b><span>Lactate Sluice, Cell Habitat, Stem Vat, Sensor Tower, Repair Nexus, Signal Array.</span></div>
            <div class="man-row"><b>Defence</b><span>Immune Barracks — blunts infection waves.</span></div>
            <div class="man-row"><b>Command</b><span>Brain Citadel — research, population cap, slow healing.</span></div>
          </div>
        </div>
      </div>

      <div class="man-section">
        <h3>Crises and how to answer them</h3>
        <div class="man-list">
          <div class="man-row"><b>Hormone storm</b><span>Glucose intake −40%, ATP demand +35%. Answer with glycogen and a second intake line.</span></div>
          <div class="man-row"><b>Insulin resistance</b><span>Glucose intake −50%. Depots and the Enzyme Refinery carry you.</span></div>
          <div class="man-row"><b>Training block</b><span>ATP demand +70%. Ketone Generators and stored ATP.</span></div>
          <div class="man-row"><b>Fever / heat</b><span>Demand up, oxygen down. Extra vents and cooler generation.</span></div>
          <div class="man-row"><b>Infection</b><span>Lactate floods in. Sluices plus an Immune Barracks.</span></div>
          <div class="man-row"><b>Clot</b><span>Seals two pipe segments. Reroute the trunk around it.</span></div>
          <div class="man-row"><b>Fibrosis</b><span>Calcifies a tile for the rest of the run. Build around the scar.</span></div>
        </div>
        <p>Sensor Towers announce crises six hours earlier each and soften them by 12%, up to 40%. The forecast lives in the objectives panel.</p>
      </div>

      <div class="man-cols">
        <div class="man-section">
          <h3>Research and objectives</h3>
          <p>The Citadel, Signal Arrays and population generate research. Technologies are permanent, colony-wide improvements — cheaper than fixing the same shortage twice.</p>
          <p>Each age has three objectives and a forecast. Completing one pays research and protein immediately. Two optional host goals are drawn per run and shown in the same panel.</p>
        </div>
        <div class="man-section">
          <h3>If something is stuck</h3>
          <div class="man-list">
            <div class="man-row"><b>ATP negative</b><span>Add a mitochondrion, or check that glucose and oxygen actually reach it.</span></div>
            <div class="man-row"><b>Oxygen 0</b><span>You need another Alveolar Vent on an airway tile.</span></div>
            <div class="man-row"><b>Lactate rising</b><span>Build a Lactate Sluice on a vessel tile, or a Fermentation Chamber.</span></div>
            <div class="man-row"><b>Building idle</b><span>Select it: the inspector names the missing input. The flow lens (L) shows saturated pipes.</span></div>
          </div>
        </div>
      </div>

      <div class="man-section">
        <h3>Controls</h3>
        <div class="man-cols">
          <div class="man-list">
            <div class="man-row"><b>Drag</b><span>Pan the district</span></div>
            <div class="man-row"><b>Wheel / pinch</b><span>Zoom toward the cursor</span></div>
            <div class="man-row"><b>Click</b><span>Select a structure</span></div>
            <div class="man-row"><b>Space</b><span>Pause and resume</span></div>
            <div class="man-row"><b>1 / 2 / 3</b><span>Speed 1×, 2×, 4×</span></div>
            <div class="man-row"><b>Drag build</b><span>Lay a run of pipes, or demolish along one</span></div>
          </div>
          <div class="man-list">
            <div class="man-row"><b>Arrows + Enter</b><span>Place with the keyboard</span></div>
            <div class="man-row"><b>D</b><span>Demolish mode</span></div>
            <div class="man-row"><b>Esc</b><span>Cancel build, close panel</span></div>
            <div class="man-row"><b>T / O / ?</b><span>Technology, objectives, manual</span></div>
            <div class="man-row"><b>C / V</b><span>Copy an area, then paste the layout</span></div>
            <div class="man-row"><b>L</b><span>Flow lens: pipe load at a glance</span></div>
          </div>
        </div>
        <p>Saves: three named slots plus autosave, stored in this browser. A run can be exported and shared from the menu.</p>
      </div>`;
    return this.shell('manual', 'Section 03', 'Field manual', body, `<button class="btn" data-close>Back to the colony</button>`, 'wide');
  }

  eraModal() {
    const m = this.pendingEra || { name: AGES[this.game.state.era]?.name, subtitle: '', brief: '' };
    const age = AGES[this.game.state.era ?? 0];
    const body = `<div class="era-modal">
      <div class="era-kicker">Age ${(this.game.state.era ?? 0) + 1} of ${AGES.length} · days ${age.startDay}–${age.endDay}</div>
      <h1>${m.name}</h1>
      <div class="era-sub">${m.subtitle || age.subtitle}</div>
      <p>${m.brief || age.brief}</p>
      <div class="end-stats">
        <div><b>${Math.floor(this.game.state.colony.pop)}</b><small>cells</small></div>
        <div><b>${Math.floor(this.game.state.colony.viability)}</b><small>viability</small></div>
        <div><b>${Math.floor(this.game.state.colony.research)}</b><small>research</small></div>
      </div>
    </div>`;
    return this.shell('era', 'Next age', m.name, body, `<button class="btn primary" data-close>Enter ${m.name}</button>`, 'slim era-shell');
  }

  viabilitySpark(state) {
    const history = Array.isArray(state.history) ? state.history : [];
    if (history.length < 2) return '';
    const w = 320;
    const h = 64;
    const pts = history.map((row, i) => {
      const x = (i / (history.length - 1)) * w;
      const y = h - (Math.max(0, Math.min(100, row[1] ?? 100)) / 100) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Viability over the run">
      <path d="M0,${h} L${pts.join(' L')} L${w},${h} Z" class="spark-fill"></path>
      <polyline points="${pts.join(' ')}" class="spark-line"></polyline>
    </svg>`;
  }

  endModal() {
    const state = this.game.state;
    const victory = state.victory;
    const day = Math.floor(state.tick / TICKS_PER_DAY) + 1;
    const stats = state.stats || {};
    const causes = [
      ['ATP starvation', stats.lowAtpSeconds || 0],
      ['oxygen debt', stats.lowO2Seconds || 0],
      ['lactate pooling', stats.highLactateSeconds || 0],
    ]
      .filter(([, sec]) => sec > 5)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
    const duration = (sec) => (sec < 90 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`);
    const causeText = victory
      ? 'The circulation held through every scheduled crisis.'
      : causes.length
        ? `Main pressure: ${causes.map(([name, sec]) => `${name} (${duration(sec)})`).join(' and ')}.`
        : 'No single pressure dominated; accumulated crisis damage ended the run.';
    const daily = (state.seedLabel || '').startsWith('daily-');
    const body = `<div class="era-modal end-modal">
      <div class="era-kicker">${victory ? 'The host holds' : 'Administration lost'}${daily ? ' · daily host' : ''}</div>
      <h1>${victory ? 'Twenty-seven days.' : 'Viability zero.'}</h1>
      <div class="era-sub">${victory ? 'A colony the body keeps' : 'The host rejected the colony'}</div>
      <p>${victory ? 'Every crisis passed through your pipes and out again. The body is still standing, and the colony is part of it now.' : 'The circulation emptied, the generators went quiet, and the tissue closed over the last of the settlement. The run below shows where the pressure came from.'}</p>
      ${this.viabilitySpark(state)}
      <p class="end-cause">${escapeHtml(causeText)}</p>
      <div class="end-stats">
        <div><b>${day}</b><small>days</small></div>
        <div><b>${Math.floor(stats.peakPop ?? state.colony.pop)}</b><small>peak cells</small></div>
        <div><b>${stats.built ?? 0}</b><small>structures</small></div>
        <div><b>${Math.round(stats.minViability ?? state.colony.viability)}</b><small>lowest viability</small></div>
      </div>
      <p class="end-share">${escapeHtml(this.game.runSummary())}</p>
    </div>`;
    return this.shell(
      'end',
      'Outcome',
      victory ? 'Colony complete' : 'Colony lost',
      body,
      `<button class="btn primary" data-action="retry-seed">Retry seed</button><button class="btn" data-action="new-daily">Daily host</button><button class="btn small" data-action="copy-summary">Copy summary</button><button class="btn small" data-action="new-game">New colony</button><button class="btn small" data-action="open-saves">Load a save</button>`,
      'slim',
    );
  }

  openBlueprintCode() {
    if (!this.game.blueprint) {
      this.toast('Copy an area first (C), then share the code.', 'warn');
      return;
    }
    this.openModal('blueprint');
  }

  blueprintModal() {
    const bp = this.game.blueprint;
    const code = this.game.blueprintCode();
    const body = `<p class="manual-note">A layout code carries the copied area, not the colony. Paste one and press Use pasted code to arm paste mode, then click anywhere it fits.</p>
      <p class="section-label">${bp.w}×${bp.h} · ${bp.pipes.length} pipes · ${bp.buildings.length} structures</p>
      <textarea id="bp-code" class="code-box" spellcheck="false" aria-label="Layout code">${escapeHtml(code)}</textarea>
      <div class="row" style="gap:8px;margin-top:10px">
        <button class="btn small" data-action="copy-bp-code">Copy code</button>
        <button class="btn small primary" data-action="import-bp-code">Use pasted code</button>
      </div>`;
    return this.shell('blueprint', 'Exchange', 'Layout code', body, `<button class="btn" data-close>Close</button>`);
  }

  async renderSaves() {
    const slots = await listSlots();
    if (this.modalKind !== 'saves') return;
    const byId = Object.fromEntries(slots.map((s) => [s.id, s]));
    const row = (id, label) => {
      const meta = byId[id];
      return `<div class="slot">
        <div><h3>${label}</h3><small>${describeSlot(meta)}${meta && meta.pop !== undefined ? ` · ${meta.pop} cells · ${AGES[meta.era]?.name || ''}` : ''}</small></div>
        <div class="slot-actions">
          <button class="btn small" data-action="save-slot" data-slot="${id}" ${id === 'auto' ? 'disabled' : ''}>Save</button>
          <button class="btn small" data-action="load-slot" data-slot="${id}" ${meta ? '' : 'disabled'}>Load</button>
          <button class="btn small danger" data-action="del-slot" data-slot="${id}" ${meta ? '' : 'disabled'}>✕</button>
        </div>
      </div>`;
    };
    const traitOptions = HOST_TRAIT_ORDER.map(
      (id) => `<option value="${id}"${id === (this.game.state.host?.id || 'balanced') ? ' selected' : ''}>${HOST_TRAITS[id].name}</option>`,
    ).join('');
    const body = `
      <p class="section-label">Save slots · IndexedDB</p>
      <div class="slots">
        ${row('slot1', 'Slot I')}
        ${row('slot2', 'Slot II')}
        ${row('slot3', 'Slot III')}
        ${row('auto', 'Autosave')}
      </div>
      <p class="section-label">Exchange</p>
      <div class="slots">
        <div class="slot"><div><h3>Export current colony</h3><small>Snapshot JSON that can be imported on another machine</small></div>
          <div class="slot-actions"><button class="btn small" data-action="export-save">Save file</button><button class="btn small" data-action="export-replay">Replay file</button></div></div>
        <div class="slot"><div><h3>Import</h3><small>Accepts a save file or a replay (seed + commands)</small></div>
          <div class="slot-actions"><button class="btn small" data-action="import-save">Choose file</button></div></div>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" hidden />
      <p class="section-label">New colony</p>
      <div class="newgame">
        <input id="seed-input" placeholder="seed (blank for random)" aria-label="Seed" />
        <select id="trait-select" aria-label="Host profile">${traitOptions}</select>
        <button class="btn primary" data-action="new-game">Start new host</button>
      </div>
      <p class="manual-note" style="margin-top:14px;font-size:10.5px">Saves are deterministic snapshots. The same seed, host profile and build order always produce the same host.</p>`;
    this.el.modals.innerHTML = this.shell('saves', 'Administration', 'Colony records', body, `<button class="btn" data-close>Back</button>`);
  }

  hostSummary() {
    const state = this.game.state;
    const host = HOST_TRAITS[state.host?.id] || HOST_TRAITS.balanced;
    const done = (state.goals || []).filter((g) => g.done).length;
    return `${host.name} · ${done}/${(state.goals || []).length} host goals met`;
  }

  settingsModal() {
    const s = this.game.settings;
    const row = (label, sub, action, on) => `<div class="slot"><div><h3>${label}</h3><small>${sub}</small></div>
      <div class="slot-actions"><button class="btn small ${on ? 'primary' : ''}" data-action="${action}" aria-pressed="${on}">${on ? 'On' : 'Off'}</button></div></div>`;
    const body = `
      <p class="section-label">Audio</p>
      <div class="slots">${row('Sound', 'Metabolic hum, build cues, crisis alarms', 'toggle-sound', s.sound)}</div>
      <p class="section-label">Accessibility</p>
      <div class="slots">
        ${row('Reduced motion', 'Stops pulsing glows and long interface transitions', 'toggle-motion', s.reduceMotion)}
        ${row('High-contrast palette', 'Colour-blind-safe resource palette in the map and the readouts', 'toggle-contrast', s.contrast)}
      </div>
      <p class="section-label">Keyboard placement</p>
      <p class="manual-note">Select a structure, then use the arrow keys to move the placement cursor and Enter to build. C copies an area, V pastes it, Esc leaves the mode.</p>`;
    return this.shell('settings', 'System', 'Settings', body, `<button class="btn" data-close>Back</button>`);
  }

  async importFile(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      this.closeModal();
      const r = await this.game.importData(data);
      if (!r.ok) this.toast(r.reason || 'That file could not be read.', 'bad');
    } catch {
      this.toast('That file is not a SokeriColony save or replay.', 'bad');
    }
  }

  handleModalAction(act) {
    const a = act.dataset.action;
    if (a === 'open-tech') return this.openModal('tech');
    if (a === 'open-objectives') return this.openModal('objectives');
    if (a === 'open-manual') return this.openModal('manual');
    if (a === 'restart-tour') return this.restartTour();
    if (a === 'open-saves') return this.openModal('saves');
    if (a === 'open-settings') return this.openModal('settings');
    if (a === 'toggle-sound' || a === 'toggle-motion' || a === 'toggle-contrast') {
      const key = { 'toggle-sound': 'sound', 'toggle-motion': 'reduceMotion', 'toggle-contrast': 'contrast' }[a];
      this.game.setSetting(key, !this.game.settings[key]);
      this.refreshModal();
      return;
    }
    if (a === 'export-save') {
      this.game.exportSave();
      return;
    }
    if (a === 'export-replay') {
      this.game.exportReplay();
      return;
    }
    if (a === 'import-save') {
      const input = this.el.modals.querySelector('#import-file');
      if (input) input.click();
      return;
    }
    if (a === 'buy-tech') {
      const r = this.game.buyTech(act.dataset.id);
      if (!r.ok) this.toast(r.reason || 'Cannot research that yet.', 'warn');
      this.refreshModal();
      return;
    }
    if (a === 'new-game') {
      const input = document.getElementById('seed-input');
      const seed = input && input.value.trim() ? input.value.trim() : '';
      const trait = document.getElementById('trait-select')?.value || 'balanced';
      this.closeModal();
      this.game.newGame(seed, trait);
      return;
    }
    if (a === 'copy-bp-code') {
      const code = this.game.blueprintCode();
      if (code) this.copyText(code, 'Layout code copied.');
      return;
    }
    if (a === 'import-bp-code') {
      const box = this.el.modals.querySelector('#bp-code');
      const r = this.game.applyBlueprintCode(box ? box.value : '');
      if (!r.ok) this.toast(r.reason || 'That code could not be read.', 'warn');
      else this.closeModal();
      return;
    }
    if (a === 'copy-summary') {
      this.copyText(this.game.runSummary(), 'Run summary copied.');
      return;
    }
    if (a === 'retry-seed') {
      this.closeModal();
      this.game.retrySeed();
      return;
    }
    if (a === 'new-daily') {
      this.closeModal();
      this.game.startDaily();
      return;
    }
    if (a === 'save-slot') {
      this.game.save(act.dataset.slot).then(() => this.renderSaves());
      return;
    }
    if (a === 'load-slot') {
      this.game.load(act.dataset.slot).then((r) => {
        if (r.ok) this.closeModal();
        else this.toast(`Could not load: ${r.error || 'empty slot'}`, 'bad');
      });
      return;
    }
    if (a === 'del-slot') {
      this.game.deleteSave(act.dataset.slot).then(() => this.renderSaves());
    }
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s);
}
export { escapeHtml };
