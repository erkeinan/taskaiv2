// User preferences, matching the old app's settings.
export const DEFAULT_PREFS = {
  theme: 'system', // system | light | dark
  fontSize: 'medium', // small | medium | large
  accent: 'plum', // '#rrggbb', or a name from an earlier version
  celebration: 'stars', // confetti | balloons | stars | bubbles | none
  direction: 'all', // all = every side, up = bottom to top, down = top to bottom
  fxVersion: 2,
  memoryMode: null, // null = not asked yet | auto = the AI learns on its own | manual = only what the user types
  sort: 'due', // due | newest | oldest | title
  remindMinutes: 10,
  voiceMode: 'record', // record | conversation
  voiceLanguages: [],
};

// Ready-made theme colors; the user can also pick any other one. Saved as '#rrggbb'.
export const PALETTE = ['#7b4f8b', '#5b3fd6', '#2f6f9f', '#1877f2', '#0e8f9c', '#1f8a6b', '#4f7d63', '#6b8e23', '#a8640a', '#e0620d', '#d63031', '#d6336c', '#b0405e', '#8d5a3b', '#5b6b85', '#333a45'];
// names saved by earlier versions
const OLD_NAMES = { sage: '#4f7d63', ocean: '#2f6f9f', plum: '#7b4f8b', amber: '#a8640a', rose: '#b0405e' };
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
export const baseColor = (accent) => (isHex(accent) ? accent.toLowerCase() : OLD_NAMES[accent] || PALETTE[0]);

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (hex, other, k) => toHex(toRgb(hex).map((v, i) => v + (toRgb(other)[i] - v) * k));
function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Same color, made dark enough for light mode or light enough for dark mode, so text always reads well.
export function themeColor(accent, dark) {
  const base = baseColor(accent);
  for (let k = 0; k <= 1; k += 0.02) {
    const c = mix(base, dark ? '#ffffff' : '#000000', k);
    const l = luminance(c);
    if (dark ? l >= 0.36 : l <= 0.135) return c;
  }
  return base;
}

export const VOICE_LANGUAGES = [
  'he', 'en', 'es', 'ar', 'fr', 'de', 'it', 'pt', 'ru', 'uk', 'zh', 'ja', 'ko', 'hi', 'tr', 'nl', 'pl', 'el', 'th', 'vi',
];

export function mergePrefs(profile) {
  const p = { ...DEFAULT_PREFS, ...(profile?.prefs || {}) };
  if (profile?.theme) p.theme = profile.theme;
  if (profile?.accent) p.accent = profile.accent;
  if (profile?.celebration) p.celebration = profile.celebration;
  if (profile?.remind_minutes != null) p.remindMinutes = profile.remind_minutes;
  return upgradePrefs(p, profile?.prefs);
}

// Celebrations now open to every side; saved settings from before that move to it once.
export function upgradePrefs(p, saved) {
  return saved?.fxVersion ? p : { ...p, direction: 'all', fxVersion: 2 };
}

// Splits a prefs object into profile columns + the prefs json column.
export function prefsToProfile(p) {
  const { theme, accent, celebration, remindMinutes, ...rest } = p;
  return { theme, accent, celebration, remind_minutes: remindMinutes, prefs: rest };
}

export function isDark(theme) {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export function applyPrefs(p) {
  const root = document.documentElement;
  const dark = isDark(p.theme);
  root.dataset.mode = dark ? 'dark' : 'light';
  const color = themeColor(p.accent, dark);
  root.style.setProperty('--on-accent', dark ? '#17131c' : '#ffffff');
  // the Inbox greeting always has white text, so it uses the dark version of the color
  root.style.setProperty('--hero', themeColor(p.accent, false));
  root.style.setProperty('--accent', color);
  root.style.setProperty('--accent-soft', `color-mix(in srgb, ${color} ${dark ? 22 : 12}%, ${dark ? '#1d1a21' : '#ffffff'})`);
  root.style.setProperty('--fs', { small: '0.9', medium: '1', large: '1.15' }[p.fontSize] || '1');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
}
