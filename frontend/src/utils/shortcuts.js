// Customizable keyboard shortcuts stored in localStorage (zero-lag, bed-friendly!)

const STORAGE_KEY = 'nexus_custom_shortcuts_v1';

export const SHORTCUT_ACTIONS = [
  { id: 'palette', label: 'Quick Command Palette', description: 'Open fast search & jump bar', defaultKey: 'Ctrl+K' },
  { id: 'home', label: 'Go to Home', description: 'Jump straight to Home', defaultKey: 'Alt+H' },
  { id: 'chat', label: 'Go to Chat', description: 'Open Chat & focus message box', defaultKey: 'Alt+C' },
  { id: 'gallery', label: 'Go to Gallery', description: 'Browse shared photos', defaultKey: 'Alt+G' },
  { id: 'music', label: 'Go to Music / NexTune', description: 'Open music player', defaultKey: 'Alt+M' },
  { id: 'settings', label: 'Go to Settings', description: 'Open Settings & Privacy', defaultKey: 'Alt+S' },
  { id: 'launcher', label: 'Toggle App Launcher', description: 'Open or close the menu drawer', defaultKey: 'Alt+L' },
  { id: 'disguise', label: 'Instant Disguise', description: 'Switch to Disguise screen immediately', defaultKey: 'Alt+D' },
  { id: 'nexeco', label: 'Open NexEco Notes', description: 'Quick jump to NexEco Notes (if allowed)', defaultKey: 'Alt+E' }
];

const RESERVED_COMBOS = new Set([
  'Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+R', 'Ctrl+Q', 'Ctrl+Tab', 'Ctrl+Shift+T', 'Ctrl+Shift+W'
]);

export function getDefaultShortcuts() {
  const map = {};
  for (const a of SHORTCUT_ACTIONS) map[a.id] = a.defaultKey;
  return map;
}

export function loadShortcuts() {
  const defaults = getDefaultShortcuts();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveShortcuts(map) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('nexus-shortcuts-changed', { detail: map }));
  } catch {}
}

export function resetShortcuts() {
  const defaults = getDefaultShortcuts();
  saveShortcuts(defaults);
  return defaults;
}

export function isReservedCombo(combo) {
  return RESERVED_COMBOS.has(combo);
}

export function eventToCombo(e) {
  const key = e.key;
  if (!key || ['Control', 'Alt', 'Shift', 'Meta'].includes(key)) return null;

  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && parts.length > 0) parts.push('Shift');

  const normalizedKey =
    key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalizedKey);
  return parts.join('+');
}

export function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function matchShortcutAction(e, bindings) {
  const combo = eventToCombo(e);
  if (!combo) return null;

  const typing = isTypingTarget(e.target);
  const hasModifier = e.ctrlKey || e.metaKey || e.altKey;

  // Never hijack normal letter keys while user is typing in Chat/inputs
  if (typing && !hasModifier) return null;

  for (const action of SHORTCUT_ACTIONS) {
    if (bindings[action.id] && bindings[action.id].toLowerCase() === combo.toLowerCase()) {
      return action.id;
    }
  }
  return null;
}
