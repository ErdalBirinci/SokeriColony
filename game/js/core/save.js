import { serialize, deserialize } from './state.js';

const DB_NAME = 'sokeriColony';
const STORE = 'saves';
const LS_PREFIX = 'sokeriColony:save:';
export const SLOT_IDS = ['slot1', 'slot2', 'slot3', 'auto'];

let dbPromise = null;
let idbBroken = false;

function openDb() {
  if (idbBroken) return Promise.reject(new Error('IndexedDB unavailable'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      idbBroken = true;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (err) {
      idbBroken = true;
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      idbBroken = true;
      reject(req.error || new Error('IndexedDB open failed'));
    };
    req.onblocked = () => {
      idbBroken = true;
      reject(new Error('IndexedDB blocked'));
    };
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let result;
        try {
          result = fn(store);
        } catch (err) {
          reject(err);
          return;
        }
        t.oncomplete = () => resolve(result && result.__value !== undefined ? result.__value : result);
        t.onerror = () => reject(t.error || new Error('IndexedDB transaction failed'));
        t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
      }),
  );
}

export async function saveSlot(id, state, label) {
  const payload = {
    id,
    label: label || id,
    savedAt: Date.now(),
    day: Math.floor(state.tick / 400) + 1,
    era: state.era ?? 0,
    pop: Math.floor(state.colony.pop),
    seed: state.seed,
    data: JSON.stringify(serialize(state)),
  };
  try {
    await tx('readwrite', (store) => {
      store.put(payload);
      return { __value: true };
    });
    return { ok: true, backend: 'indexeddb' };
  } catch {
    try {
      localStorage.setItem(LS_PREFIX + id, JSON.stringify(payload));
      return { ok: true, backend: 'localstorage' };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }
}

export async function listSlots() {
  let items = [];
  try {
    const res = await tx('readonly', (store) => {
      const out = { __value: [] };
      const req = store.getAll();
      req.onsuccess = () => {
        out.__value = req.result || [];
      };
      return out;
    });
    items = res || [];
  } catch {
    items = [];
  }
  for (const id of SLOT_IDS) {
    try {
      const raw = localStorage.getItem(LS_PREFIX + id);
      if (raw && !items.some((s) => s.id === id)) {
        const parsed = JSON.parse(raw);
        items.push(parsed);
      }
    } catch {
      /* ignore */
    }
  }
  const order = Object.fromEntries(SLOT_IDS.map((id, i) => [id, i]));
  items.sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
  return items.map(({ data, ...meta }) => ({ ...meta, hasData: !!data }));
}

export async function loadSlot(id) {
  try {
    const res = await tx('readonly', (store) => {
      const out = { __value: null };
      const req = store.get(id);
      req.onsuccess = () => {
        out.__value = req.result || null;
      };
      return out;
    });
    if (res && res.data) {
      return { ok: true, state: deserialize(JSON.parse(res.data)), meta: { ...res, data: undefined } };
    }
  } catch {
    /* fall through to localStorage */
  }
  try {
    const raw = localStorage.getItem(LS_PREFIX + id);
    if (!raw) return { ok: false, error: 'Empty slot' };
    const parsed = JSON.parse(raw);
    return { ok: true, state: deserialize(JSON.parse(parsed.data)), meta: { ...parsed, data: undefined } };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function deleteSlot(id) {
  try {
    await tx('readwrite', (store) => {
      store.delete(id);
      return { __value: true };
    });
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(LS_PREFIX + id);
  } catch {
    /* ignore */
  }
  return { ok: true };
}

export function describeSlot(meta) {
  if (!meta || !meta.savedAt) return 'Empty';
  const d = new Date(meta.savedAt);
  const pad = (n) => String(n).padStart(2, '0');
  return `Day ${meta.day ?? '?'} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
