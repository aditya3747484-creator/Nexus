export const NEXUS_THEMES = [
  {
    id: 'midnight',
    name: 'Nexus Midnight',
    shortName: 'Midnight',
    desc: 'Deep charcoal & navy with muted blue-violet accents',
    isDark: true,
    metaColor: '#080b16',
    swatches: ['#080b16', '#12182d', '#6366f1']
  },
  {
    id: 'paper',
    name: 'Nexus Paper',
    shortName: 'Paper',
    desc: 'Clean off-white & light grey with soft blue accents',
    isDark: false,
    metaColor: '#f5f6f8',
    swatches: ['#f5f6f8', '#ffffff', '#3b82f6']
  },
  {
    id: 'amoled',
    name: 'Nexus AMOLED',
    shortName: 'AMOLED',
    desc: 'True black & graphite with subtle emerald accents',
    isDark: true,
    metaColor: '#000000',
    swatches: ['#000000', '#0c0d0f', '#10b981']
  },
  {
    id: 'warm',
    name: 'Nexus Warm',
    shortName: 'Warm',
    desc: 'Warm cream & sand with muted terracotta accents',
    isDark: false,
    metaColor: '#f6f0e6',
    swatches: ['#f6f0e6', '#ede2d0', '#c0563c']
  },
  {
    id: 'aurora',
    name: 'Aurora Mint',
    shortName: 'Aurora',
    desc: 'Bioluminescent teal & northern-lights mint glow',
    isDark: true,
    metaColor: '#041418',
    swatches: ['#041418', '#0a252c', '#14b8a6']
  },
  {
    id: 'crimson',
    name: 'Crimson Velvet',
    shortName: 'Crimson',
    desc: 'Deep wine & velvet rose with warm ruby accents',
    isDark: true,
    metaColor: '#14060b',
    swatches: ['#14060b', '#230b14', '#f43f5e']
  },
  {
    id: 'cyber',
    name: 'Cyber Neon',
    shortName: 'Cyber',
    desc: 'Synthwave obsidian with electric magenta & violet',
    isDark: true,
    metaColor: '#090314',
    swatches: ['#090314', '#16092b', '#e879f9']
  },
  {
    id: 'ocean',
    name: 'Ocean Deep',
    shortName: 'Ocean',
    desc: 'Abyssal sapphire blue with crisp sky-cyan highlights',
    isDark: true,
    metaColor: '#040d1a',
    swatches: ['#040d1a', '#0a192f', '#38bdf8']
  },
  {
    id: 'lavender',
    name: 'Pastel Lavender',
    shortName: 'Lavender',
    desc: 'Soft daylight lilac & cloud white with plum accents',
    isDark: false,
    metaColor: '#f5f2fb',
    swatches: ['#f5f2fb', '#ffffff', '#8b5cf6']
  },
  {
    id: 'sunset',
    name: 'Sunset Amber',
    shortName: 'Sunset',
    desc: 'Warm dusk espresso with golden amber & coral glow',
    isDark: true,
    metaColor: '#140c06',
    swatches: ['#140c06', '#24160b', '#f59e0b']
  }
];

export const VALID_THEME_MODES = [
  'midnight',
  'paper',
  'amoled',
  'warm',
  'aurora',
  'crimson',
  'cyber',
  'ocean',
  'lavender',
  'sunset',
  'system'
];

export function normalizeThemeMode(mode) {
  if (!mode) return 'midnight';
  if (mode === 'dark') return 'midnight';
  if (mode === 'light') return 'paper';
  return VALID_THEME_MODES.includes(mode) ? mode : 'midnight';
}

export function resolveEffectiveTheme(mode) {
  const normalized = normalizeThemeMode(mode);
  if (normalized === 'system') {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'midnight' : 'paper';
  }
  return normalized;
}
