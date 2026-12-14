import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <NexusErrorBoundary>
      <App />
    </NexusErrorBoundary>
  </React.StrictMode>
);
