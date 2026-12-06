import { RESOURCES, PIPE_CAP, CONDUIT_CAP, PIPE_RATE } from './content.js';
import { portCells, wantedResources } from './io.js';

/** A clot seals a segment until its crisis ends. */
export function pipeBlocked(state, i) {
  const b = state.blockedPipes && state.blockedPipes[i];
  return !!b && state.tick < b.until;
}

// Multi-source BFS from every structure that wants a resource. Each pipe cell
// stores the distance to the nearest sink, so flow always runs downhill.
export function rebuildNetworks(state) {
  const W = state.map.w;
  const H = state.map.h;
  const size = W * H;
  const comp = new Int32Array(size).fill(-1);
  const pipeCells = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  const pipeSet = new Set(pipeCells);

  const queue = new Int32Array(pipeCells.length || 1);
  let compCount = 0;
  for (const start of pipeCells) {
    if (comp[start] !== -1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    comp[start] = compCount;
    while (head < tail) {
      const i = queue[head++];
      const x = i % W;
      const y = (i - x) / W;
      if (x > 0) add(i - 1);
      if (x < W - 1) add(i + 1);
      if (y > 0) add(i - W);
      if (y < H - 1) add(i + W);
      function add(n) {
        if (pipeSet.has(n) && comp[n] === -1) {
          comp[n] = compCount;
          queue[tail++] = n;
        }
      }
    }
    compCount++;
  }

  const cap = new Float32Array(size).fill(PIPE_CAP);
  const boost = new Float32Array(size).fill(1);
  for (const i of pipeCells) {
    const isConduit = state.conduits && state.conduits[i];
    cap[i] = isConduit ? CONDUIT_CAP : PIPE_CAP;
    boost[i] = isConduit ? 1.6 : 1;
  }

  for (const b of state.buildings) {
    if (b.id !== 'insulin_gate' || !b.on) continue;
    for (const p of portCells(state, b)) {
      if (state.pipes[p.i] !== undefined) boost[p.i] = Math.max(boost[p.i], 1.8);
    }
  }

  const dist = {};
  const order = {};
  for (const res of RESOURCES) {
    const d = new Int32Array(size).fill(-1);
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    for (const b of state.buildings) {
      if (!b.on) continue;
      if (!wantedResources(state, b).has(res)) continue;
      for (const p of portCells(state, b)) {
        if (state.pipes[p.i] !== undefined && d[p.i] === -1) {
          d[p.i] = 0;
          q[tail++] = p.i;
        }
      }
    }
    const tryVisit = (n, nd) => {
      if (state.pipes[n] === undefined || d[n] !== -1) return;
      d[n] = nd;
      q[tail++] = n;
    };
    while (head < tail) {
      const i = q[head++];
      const x = i % W;
      const y = (i - x) / W;
      const nd = d[i] + 1;
      if (x > 0) tryVisit(i - 1, nd);
      if (x < W - 1) tryVisit(i + 1, nd);
      if (y > 0) tryVisit(i - W, nd);
      if (y < H - 1) tryVisit(i + W, nd);
    }
    dist[res] = d;
    const list = pipeCells.filter((i) => d[i] >= 0);
    list.sort((a, b) => (d[a] - d[b]) || (a - b));
    order[res] = list;
  }

  state.nets = { comp, compCount, cap, boost, dist, order };
  state.netDirty = false;
}

// Deterministic pressure equalisation. Each pair of adjacent segments is visited
// once per tick in index order and half of the difference is transferred, capped
// by the segment transfer rate. Producers fill, consumers drain, and the trunk
// settles at the balanced pressure between them.
export function flowStep(state, dt) {
  if (!state.nets || state.netDirty) rebuildNetworks(state);
  const { cap, boost } = state.nets;
  const W = state.map.w;
  const H = state.map.h;
  const cells = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  const base = PIPE_RATE * state.mods.pipe * dt;

  for (const res of RESOURCES) {
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k];
      const bag = state.pipes[i];
      if (!bag) continue;
      if (pipeBlocked(state, i)) continue;
      const x = i % W;
      const y = (i - x) / W;
      const rateHere = base * boost[i];
      if (x < W - 1 && state.pipes[i + 1]) balance(res, i, i + 1, rateHere);
      if (y < H - 1 && state.pipes[i + W]) balance(res, i, i + W, rateHere);
    }
  }

  function balance(res, a, b, rate) {
    const ab = state.pipes[a];
    const bb = state.pipes[b];
    if (!ab || !bb) return;
    if (pipeBlocked(state, a) || pipeBlocked(state, b)) return;
    const diff = ab[res] - bb[res];
    if (Math.abs(diff) < 1e-9) return;
    if (diff > 0) {
      const room = cap[b] - bb[res];
      const move = Math.min(diff * 0.5, room, rate);
      if (move > 0) {
        ab[res] -= move;
        bb[res] += move;
      }
    } else {
      const room = cap[a] - ab[res];
      const move = Math.min(-diff * 0.5, room, rate);
      if (move > 0) {
        bb[res] -= move;
        ab[res] += move;
      }
    }
  }
}

// Total free space for a resource in the pipes touching a structure.
export function freeSpace(state, b, res) {
  let total = 0;
  const cap = state.nets ? state.nets.cap : null;
  for (const p of portCells(state, b)) {
    const bag = state.pipes[p.i];
    if (!bag || pipeBlocked(state, p.i)) continue;
    total += (cap ? cap[p.i] : PIPE_CAP) - bag[res];
  }
  return Math.max(0, total);
}

export function pullFromPorts(state, b, res, amount) {
  if (amount <= 0) return 0;
  let need = amount;
  for (const p of portCells(state, b)) {
    if (need <= 0) break;
    const bag = state.pipes[p.i];
    if (!bag || pipeBlocked(state, p.i)) continue;
    const take = Math.min(bag[res], need);
    bag[res] -= take;
    need -= take;
  }
  return amount - need;
}

export function pushToPorts(state, b, res, amount) {
  if (amount <= 0) return 0;
  let left = amount;
  const cap = state.nets ? state.nets.cap : null;
  for (const p of portCells(state, b)) {
    if (left <= 0) break;
    const bag = state.pipes[p.i];
    if (!bag || pipeBlocked(state, p.i)) continue;
    const limit = cap ? cap[p.i] : PIPE_CAP;
    const free = limit - bag[res];
    if (free <= 0) continue;
    const give = Math.min(free, left);
    bag[res] += give;
    left -= give;
  }
  return amount - left;
}

export function portsConnected(state, b) {
  for (const p of portCells(state, b)) if (state.pipes[p.i] !== undefined) return true;
  return false;
}

/**
 * The pipe run the colony actually lives on: the connected component a working
 * Glucose Pump sits on. Glucose enters the network there, so an island of pipe
 * with no intake on it carries nothing and is not circulation. Falls back to
 * the largest component only when no pump is connected at all.
 * Returns a Set of pipe cell indices.
 */
export function liveCirculation(state) {
  const pipes = state.pipes || {};
  const W = state.map.w;
  const H = state.map.h;
  const intake = new Set();
  for (const b of state.buildings || []) {
    if (b.id !== 'glucose_pump' || b.on === false) continue;
    for (const p of portCells(state, b)) if (pipes[p.i] !== undefined) intake.add(p.i);
  }
  const seen = new Set();
  let largest = null;
  let fed = null;
  for (const key of Object.keys(pipes)) {
    const start = Number(key);
    if (seen.has(start)) continue;
    const comp = new Set([start]);
    const stack = [start];
    seen.add(start);
    let hasIntake = false;
    while (stack.length) {
      const i = stack.pop();
      if (intake.has(i)) hasIntake = true;
      const x = i % W;
      const y = (i - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (pipes[n] === undefined || seen.has(n)) continue;
        seen.add(n);
        comp.add(n);
        stack.push(n);
      }
    }
    if (!largest || comp.size > largest.size) largest = comp;
    if (hasIntake && (!fed || comp.size > fed.size)) fed = comp;
  }
  return fed || largest || new Set();
}

export function injectGlobal(state, res, amount) {
  const keys = Object.keys(state.pipes).map(Number).sort((a, b) => a - b);
  if (!keys.length) return 0;
  const cap = state.nets ? state.nets.cap : null;
  let left = amount;
  let guard = 0;
  while (left > 1e-6 && guard < keys.length * 2) {
    for (const i of keys) {
      if (left <= 1e-6) break;
      if (pipeBlocked(state, i)) continue;
      const bag = state.pipes[i];
      const limit = cap ? cap[i] : PIPE_CAP;
      const free = limit - bag[res];
      if (free <= 0) continue;
      const give = Math.min(free, left);
      bag[res] += give;
      left -= give;
    }
    guard++;
  }
  return amount - left;
}

/** Fill a specific cluster of segments, used by local pathogen blooms. */
export function injectLocal(state, cells, res, amount) {
  if (!cells || !cells.length || amount <= 0) return 0;
  const cap = state.nets ? state.nets.cap : null;
  let left = amount;
  let guard = 0;
  while (left > 1e-6 && guard < 4) {
    for (const i of cells) {
      if (left <= 1e-6) break;
      const bag = state.pipes[i];
      if (!bag || pipeBlocked(state, i)) continue;
      const free = (cap ? cap[i] : PIPE_CAP) - bag[res];
      if (free <= 0) continue;
      const give = Math.min(free, left, Math.max(0.4, amount / cells.length));
      bag[res] += give;
      left -= give;
    }
    guard++;
  }
  return amount - left;
}
