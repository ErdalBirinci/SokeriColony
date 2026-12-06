const KEY = 'sokeri:settings:v1';

export const DEFAULT_SETTINGS = {
  sound: true,
  reduceMotion: false,
  contrast: false,
  tutorialDone: false,
  tutorialStep: 0,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* Storage can be unavailable; settings simply do not persist. */
  }
}

export function applySettings(settings) {
  const root = document.documentElement;
  root.classList.toggle('reduce-motion', !!settings.reduceMotion);
  root.classList.toggle('high-contrast', !!settings.contrast);
}
