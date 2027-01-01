import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import './styles/nexus-studio.css';
import './styles/mobile-perf.css';
import './styles/classic-home-clean.css';
import { initStudioPrefs } from './utils/uiExperience.js';

import { initFloatingManager } from './utils/floatingManager.js';

initStudioPrefs();
initFloatingManager();

class NexusErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen nx-bg flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl border nx-card p-6 text-center space-y-4">
            <div className="text-base font-semibold">Nexus hit a snag</div>
            <p className="text-xs nx-text-muted break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl nx-accent-bg text-sm font-medium"
            >
              Reload Nexus
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const FEDORA_URL = 'https://fedora.tailb01a30.ts.net:8443';
const SECONDARY_URL = 'https://nexus-secondary.onrender.com';

async function redirectIfFedoraReachable() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (!host.endsWith('.pages.dev')) return false;
  if (new URLSearchParams(window.location.search).has('stay')) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${FEDORA_URL}/api/health`, {
      mode: 'cors',
      cache: 'no-store',
      signal: controller.signal
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data?.secondaryRouting?.secondaryUrl) {
        try { localStorage.setItem('nexus_secondary_config', JSON.stringify(data.secondaryRouting)); } catch {}
      }
      if (data?.status === 'ok' && data?.secondaryRouting?.routingMode !== 'secondary') {
        window.location.replace(`${FEDORA_URL}${window.location.pathname}${window.location.search}`);
        return true;
      }
    }
  } catch (err) {
    console.warn('[Nexus Entry] Fedora unreachable, booting Secondary:', err?.message || err);
    // Fedora offline — seed Secondary fallback cleanly for fresh Incognito sessions
    try {
      const existing = JSON.parse(localStorage.getItem('nexus_secondary_config') || 'null');
      localStorage.setItem(
        'nexus_secondary_config',
        JSON.stringify({
          secondaryUrl: existing?.secondaryUrl || SECONDARY_URL,
          routingMode: existing?.routingMode || 'auto'
        })
      );
      sessionStorage.setItem('nexus_active_target', 'secondary');
    } catch {}
  } finally {
    clearTimeout(timer);
  }
  return false;
}

redirectIfFedoraReachable().then((redirecting) => {
  if (redirecting) return;
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <NexusErrorBoundary>
        <App />
      </NexusErrorBoundary>
    </React.StrictMode>
  );
});
