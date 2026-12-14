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
  }
];

export const VALID_THEME_MODES = ['midnight', 'paper', 'amoled', 'warm', 'system'];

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
