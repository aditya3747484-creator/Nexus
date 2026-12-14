export const NEXUS_LAYOUTS = [
  {
    id: 'classic',
    name: 'Classic Dock',
    badge: 'Balanced',
    desc: 'Left sidebar on desktop, clean bottom bar on mobile'
  },
  {
    id: 'macos',
    name: 'Floating Glass Dock',
    badge: 'macOS',
    desc: 'Centered floating glass pill dock at the bottom on every screen'
  },
  {
    id: 'command',
    name: 'Top Command Bar',
    badge: 'Wide',
    desc: 'Sleek horizontal top navigation bar with full-width canvas'
  },
  {
    id: 'rail',
    name: 'Icon Rail Studio',
    badge: 'Compact',
    desc: 'Ultra-slim icon rail on the left to maximize screen space'
  },
  {
    id: 'righthand',
    name: 'Right-Handed Pro',
    badge: 'Ergonomic',
    desc: 'Navigation dock flipped to the right side for thumb & mouse reach'
  },
  {
    id: 'bento',
    name: 'Bento Command',
    badge: 'Grid',
    desc: 'Top bar paired with an oversized 3-column Bento Home grid'
  },
  {
    id: 'split',
    name: 'Editorial Split',
    badge: 'Magazine',
    desc: 'Dual-column split Home with pinned hero & live activity side-by-side'
  },
  {
    id: 'minimal',
    name: 'Zen Minimal',
    badge: 'Focus',
    desc: 'Centered distraction-free canvas with floating pill navigation'
  },
  {
    id: 'cyberhud',
    name: 'Cyber HUD',
    badge: 'Neon',
    desc: 'Sharp tactical HUD frames, glowing borders, and high-contrast grid'
  },
  {
    id: 'pocket',
    name: 'Pocket Stream',
    badge: 'Mobile-First',
    desc: 'Oversized rounded touch cards with a floating bottom quick-dock'
  }
];

export const VALID_LAYOUTS = NEXUS_LAYOUTS.map((l) => l.id);

export function normalizeLayout(layout) {
  return VALID_LAYOUTS.includes(layout) ? layout : 'classic';
}
