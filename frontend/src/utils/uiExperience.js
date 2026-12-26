// Nexus Studio — Dual UI Experience & Preset Manager
// Keeps Nexus Classic 100% intact while layering Nexus Studio via root data attributes.

export const STUDIO_PREFS_KEY = 'nexus_studio_prefs_v1';

export const DEFAULT_STUDIO_PREFS = {
  experience: 'classic', // 'classic' | 'studio'
  preset: 'core',        // 'core' | 'aurora' | 'editorial' | 'carbon' | 'pulse'
  colorMode: 'dark',     // 'dark' | 'light' | 'system'
  accent: 'indigo',      // 'indigo' | 'cyan' | 'emerald' | 'rose' | 'amber' | 'violet'
  density: 'comfortable', // 'compact' | 'comfortable' | 'spacious'
  motion: 'full',        // 'full' | 'reduced' | 'off'
  showPet: true,
  showFloatingDisguise: true
};

export const STUDIO_PRESETS = [
  {
    id: 'core',
    name: 'Nexus Studio Core',
    badge: 'Recommended',
    tagline: 'Modern slate & indigo ecosystem',
    description: 'Clean neutral surfaces, 16px rounded cards, restrained shadows, minimal glass, and balanced spacing across phone and desktop.',
    radius: '16px',
    surfaceStyle: 'Crisp layered',
    fontStyle: 'Inter / Manrope',
    navStyle: 'Adaptive rail & bottom bar',
    defaultMode: 'dark',
    preview: {
      bg: '#0d1117',
      surface: '#161b22',
      card: '#1c232d',
      border: 'rgba(148,163,184,0.18)',
      text: '#f1f5f9',
      muted: '#94a3b8',
      accent: '#6366f1',
      accentSoft: 'rgba(99,102,241,0.18)'
    }
  },
  {
    id: 'aurora',
    name: 'Aurora Glass',
    badge: 'Glass',
    tagline: 'Atmospheric violet, cyan & midnight blur',
    description: 'Translucent glass cards with 22px corners, soft ambient gradients, strong readable text contrast, and floating nav bars.',
    radius: '22px',
    surfaceStyle: 'Selective glass blur',
    fontStyle: 'Inter',
    navStyle: 'Floating translucent dock',
    defaultMode: 'dark',
    preview: {
      bg: '#090d1f',
      surface: 'rgba(20,27,56,0.72)',
      card: 'rgba(30,41,82,0.58)',
      border: 'rgba(167,139,250,0.28)',
      text: '#f5f3ff',
      muted: '#c4b5fd',
      accent: '#8b5cf6',
      accentSoft: 'rgba(56,189,248,0.20)'
    }
  },
  {
    id: 'editorial',
    name: 'Nexus Editorial',
    badge: 'Light',
    tagline: 'Ivory paper, charcoal ink & spacious calm',
    description: 'Minimal flat cards, thin hairline separators, warm ivory neutral surfaces, 12px radii, and crisp serif-ready headings.',
    radius: '12px',
    surfaceStyle: 'Flat editorial',
    fontStyle: 'Inter + Serif',
    navStyle: 'Clean open bar',
    defaultMode: 'light',
    preview: {
      bg: '#f7f4ee',
      surface: '#fffdf9',
      card: '#ffffff',
      border: 'rgba(28,25,23,0.12)',
      text: '#1c1917',
      muted: '#78716c',
      accent: '#334155',
      accentSoft: 'rgba(51,65,85,0.10)'
    }
  },
  {
    id: 'carbon',
    name: 'Nexus Carbon',
    badge: 'AMOLED',
    tagline: 'True black OLED clarity & compact speed',
    description: 'Pure #000000 backgrounds for OLED phones, flat high-contrast panels, crisp 14px corners, and zero heavy visual effects.',
    radius: '14px',
    surfaceStyle: 'Flat OLED black',
    fontStyle: 'Inter',
    navStyle: 'Minimal compact dock',
    defaultMode: 'dark',
    preview: {
      bg: '#000000',
      surface: '#0a0a0a',
      card: '#121212',
      border: 'rgba(255,255,255,0.14)',
      text: '#ffffff',
      muted: '#a1a1aa',
      accent: '#38bdf8',
      accentSoft: 'rgba(56,189,248,0.16)'
    }
  },
  {
    id: 'pulse',
    name: 'Nexus Pulse',
    badge: 'Futuristic',
    tagline: 'Deep navy, electric blue & crisp telemetry',
    description: 'Technical deep navy surfaces, thin illuminated borders, subtle cyan glow accents, and sharp Space Grotesk inspired geometry.',
    radius: '14px',
    surfaceStyle: 'Illuminated border',
    fontStyle: 'Space Grotesk / Inter',
    navStyle: 'Technical rail & HUD bar',
    defaultMode: 'dark',
    preview: {
      bg: '#050b18',
      surface: '#0a1428',
      card: '#0e1b34',
      border: 'rgba(34,211,238,0.32)',
      text: '#e0f2fe',
      muted: '#7dd3fc',
      accent: '#0ea5e9',
      accentSoft: 'rgba(34,211,238,0.18)'
    }
  }
];

export const STUDIO_ACCENTS = [
  { id: 'indigo', label: 'Indigo', color: '#6366f1' },
  { id: 'cyan', label: 'Cyan', color: '#06b6d4' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'rose', label: 'Rose', color: '#f43f5e' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
  { id: 'violet', label: 'Violet', color: '#8b5cf6' }
];

const listeners = new Set();

export function loadStudioPrefs() {
  if (typeof window === 'undefined') return { ...DEFAULT_STUDIO_PREFS };
  try {
    const raw = window.localStorage.getItem(STUDIO_PREFS_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STUDIO_PREFS,
      ...(parsed && typeof parsed === 'object' ? parsed : {})
    };
  } catch {
    return { ...DEFAULT_STUDIO_PREFS };
  }
}

export function resolveColorMode(colorMode) {
  if (colorMode === 'light' || colorMode === 'dark') return colorMode;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function applyStudioPrefsToDom(prefs) {
  if (typeof document === 'undefined') return;
  const p = { ...DEFAULT_STUDIO_PREFS, ...(prefs || {}) };
  const root = document.documentElement;
  const resolvedMode = resolveColorMode(p.colorMode);

  root.setAttribute('data-nx-ui', p.experience === 'studio' ? 'studio' : 'classic');
  root.setAttribute('data-nx-preset', p.preset || 'core');
  root.setAttribute('data-nx-mode', resolvedMode);
  root.setAttribute('data-nx-accent', p.accent || 'indigo');
  root.setAttribute('data-nx-density', p.density || 'comfortable');
  root.setAttribute('data-nx-motion', p.motion || 'full');
  root.setAttribute('data-nx-pet', p.showPet === false ? 'hidden' : 'shown');
  root.setAttribute('data-nx-disguise', p.showFloatingDisguise === false ? 'hidden' : 'shown');
}

export function saveStudioPrefs(nextPrefs) {
  const merged = { ...DEFAULT_STUDIO_PREFS, ...(nextPrefs || {}) };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STUDIO_PREFS_KEY, JSON.stringify(merged));
    } catch {
      // ignore quota errors
    }
  }
  applyStudioPrefsToDom(merged);
  listeners.forEach((fn) => {
    try { fn(merged); } catch { /* ignore */ }
  });
  return merged;
}

export function resetStudioPrefs() {
  return saveStudioPrefs({ ...DEFAULT_STUDIO_PREFS });
}

export function subscribeStudioPrefs(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initStudioPrefs() {
  const prefs = loadStudioPrefs();
  applyStudioPrefsToDom(prefs);

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      const latest = loadStudioPrefs();
      if (latest.colorMode === 'system') applyStudioPrefsToDom(latest);
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
  }
  return prefs;
}
