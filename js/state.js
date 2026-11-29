// Tiny reactive store with localStorage persistence.

const STORAGE_KEY = 'hanging-orbit:v1';
const PERSISTED = ['credits', 'plan', 'videos', 'uploads', 'selectedCharacterId', 'sidebarCollapsed'];

const defaults = {
  view: 'new',
  credits: 3,
  plan: 'Free',
  selectedCharacterId: 'elena',
  uploads: [],          // [{ id, name, image, createdAt }]
  prompt: '',
  videos: [],           // [{ id, characterId, characterName, image, prompt, theme, createdAt, durationMs }]
  activeVideoId: null,  // null => example preview
  generating: null,     // { progress, stage } | null
  sidebarCollapsed: false,
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { ...defaults, ...saved };
  } catch {
    return { ...defaults };
  }
}

let state = load();
const listeners = new Set();

export function getState() { return state; }

export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  const prev = state;
  state = { ...state, ...next };
  persist();
  listeners.forEach((fn) => fn(state, prev));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist() {
  const out = {};
  PERSISTED.forEach((k) => { out[k] = state[k]; });
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); } catch { /* quota: uploads too big */ }
}

export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  state = { ...defaults };
  listeners.forEach((fn) => fn(state, {}));
}
