// Nexus Studio — Centralized Floating Element Manager
// Coordinates disguise button, pet widget, mini-player, and overlays so nothing overlaps.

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

  // Detect small-phone compact viewport for smart pet defaults
  const syncViewport = () => {
    const isSmallPhone = window.innerWidth < 430;
    root.setAttribute('data-nx-small-phone', isSmallPhone ? 'true' : 'false');
  };
  syncViewport();
  window.addEventListener('resize', syncViewport, { passive: true });

  // Detect mobile software keyboard via visualViewport
  if (window.visualViewport) {
    let baseHeight = window.visualViewport.height;
    const onResize = () => {
      const current = window.visualViewport.height;
      // Refresh baseline when orientation changes
      if (current > baseHeight) baseHeight = current;
      const keyboardOpen = baseHeight - current > 140;
      root.setAttribute('data-nx-keyboard', keyboardOpen ? 'open' : 'closed');
    };
    window.visualViewport.addEventListener('resize', onResize, { passive: true });
  }
}
