import { ref } from 'vue';

import { THEME_COLORS } from '../utils/constants';

export type ThemePreference = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'user-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const preference = ref<ThemePreference>(readPreference());
const resolvedTheme = ref<'light' | 'dark'>('light');
const controlTheme = ref<'light' | 'dark'>('light');
let visiblePosition = 0;

/** Parse a saved theme preference. */
function parsePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Read the saved preference, defaulting to the system theme. */
function readPreference(): ThemePreference {
  try {
    return parsePreference(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** Resolve the current preference without changing document styles. */
function desiredTheme(): 'light' | 'dark' {
  return preference.value === 'dark' || (preference.value === 'system' && media.matches)
    ? 'dark'
    : 'light';
}

type Color = [number, number, number, number];
let frame: number | undefined;
let animatedNames: string[] = [];

/** Read only the managed color tokens, once at each end of a transition. */
function readPalette(): Map<string, Color> {
  const style = getComputedStyle(document.documentElement);
  const palette = new Map<string, Color>();
  for (const key of Object.keys(THEME_COLORS)) {
    const name = `--${key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}`;
    const value = style.getPropertyValue(name).trim();
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      palette.set(name, [
        parseInt(value.slice(1, 3), 16),
        parseInt(value.slice(3, 5), 16),
        parseInt(value.slice(5, 7), 16),
        1,
      ]);
    } else if (/^rgba?\(/.test(value)) {
      const channels = value.match(/[\d.]+/g)?.map(Number);
      if (channels && (channels.length === 3 || channels.length === 4))
        palette.set(name, [channels[0]!, channels[1]!, channels[2]!, channels[3] ?? 1]);
    }
  }
  return palette;
}

/** Remove this transition's temporary values after the exact target is reached. */
function finishTransition() {
  const root = document.documentElement;
  for (const name of animatedNames) root.style.removeProperty(name);
  animatedNames = [];
  // Resolve the final palette before restoring normal hover/layout transitions.
  void root.offsetWidth;
  root.classList.remove('theme-transitioning');
  frame = undefined;
  visiblePosition = resolvedTheme.value === 'dark' ? 1 : 0;
  controlTheme.value = resolvedTheme.value;
}

/** Move every color along the same 500ms day/night progress, including reversals. */
function applyTheme(animate = false) {
  const root = document.documentElement;
  const theme = desiredTheme();
  if (animate && root.dataset.theme === theme) return;
  const from = animate ? readPalette() : new Map<string, Color>();
  if (frame !== undefined) cancelAnimationFrame(frame);
  root.classList.add('theme-transitioning');
  for (const name of animatedNames) root.style.removeProperty(name);
  root.dataset.theme = theme;
  resolvedTheme.value = theme;
  root.style.colorScheme = theme;
  const to = animate ? readPalette() : new Map<string, Color>();
  animatedNames = [...to.keys()].filter((name) => from.has(name));
  if (
    !animate ||
    animatedNames.length === 0 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    finishTransition();
    return;
  }

  const fromPosition = visiblePosition;
  const targetPosition = theme === 'dark' ? 1 : 0;
  const start = performance.now();
  const render = (now: number) => {
    const time = Math.min(1, (now - start) / 500);
    // Match the approved preview's shared smoothstep curve and sRGB interpolation.
    const progress = time * time * (3 - 2 * time);
    for (const name of animatedNames) {
      const first = from.get(name)!;
      const last = to.get(name)!;
      const color = first.map((value, index) => value + (last[index]! - value) * progress);
      root.style.setProperty(name, `rgba(${color.join(',')})`);
    }
    visiblePosition = fromPosition + (targetPosition - fromPosition) * progress;
    controlTheme.value = visiblePosition >= 0.5 ? 'dark' : 'light';
    if (time < 1) frame = requestAnimationFrame(render);
    else finishTransition();
  };
  render(start);
}

applyTheme();
media.addEventListener('change', () => {
  if (preference.value === 'system') applyTheme(true);
});
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  try {
    preference.value = parsePreference(localStorage.getItem(STORAGE_KEY));
  } catch {
    preference.value = parsePreference(event.newValue);
  }
  applyTheme(true);
});

/** Expose the shared theme preference and setter. */
export function useTheme() {
  /** Update the theme preference. */
  function setTheme(value: string) {
    if (value !== 'system' && value !== 'light' && value !== 'dark') return;
    preference.value = value;
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // Keep the current choice for this session when storage is unavailable.
    }
    applyTheme(true);
  }
  /** Toggle the latest requested mode, including multiple choices in the same event turn. */
  function toggleTheme() {
    setTheme(desiredTheme() === 'dark' ? 'light' : 'dark');
  }
  return { preference, resolvedTheme, controlTheme, setTheme, toggleTheme };
}
