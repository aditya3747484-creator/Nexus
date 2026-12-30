// Nexus Studio — Centralized Floating Element Manager
// Coordinates disguise button, pet widget, mini-player, and overlays without flicker.

let initialized = false;
let overlayCount = 0;

function updateOverlayAttr() {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-nx-overlay', overlayCount > 0 ? 'open' : 'closed');
}

export function setFloatingOverlayOpen(isOpen) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-nx-overlay', isOpen ? 'open' : 'closed');
}

export function pushFloatingOverlay() {
  overlayCount += 1;
  updateOverlayAttr();
  return () => {
    overlayCount = Math.max(0, overlayCount - 1);
    updateOverlayAttr();
  };
}

export function initFloatingManager() {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;

  const root = document.documentElement;
  root.setAttribute('data-nx-keyboard', 'closed');
  root.setAttribute('data-nx-overlay', 'closed');

  const syncViewport = () => {
    root.setAttribute('data-nx-small-phone', window.innerWidth < 430 ? 'true' : 'false');
  };
  syncViewport();
  window.addEventListener('resize', syncViewport, { passive: true });

  if (window.visualViewport) {
    let baseHeight = window.visualViewport.height;
    let kbTimer = null;
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        baseHeight = window.visualViewport?.height || window.innerHeight;
        root.setAttribute('data-nx-keyboard', 'closed');
      }, 250);
    }, { passive: true });

    const onResize = () => {
      if (kbTimer) clearTimeout(kbTimer);
      kbTimer = setTimeout(() => {
        const current = window.visualViewport?.height || window.innerHeight;
        if (current > baseHeight) baseHeight = current;
        const keyboardOpen = baseHeight - current > 160;
        root.setAttribute('data-nx-keyboard', keyboardOpen ? 'open' : 'closed');
      }, 60);
    };
    window.visualViewport.addEventListener('resize', onResize, { passive: true });
  }
}
