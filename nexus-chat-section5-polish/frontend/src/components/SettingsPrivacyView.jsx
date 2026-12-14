import { useState } from 'react';
import { Settings, ShieldCheck } from 'lucide-react';
import AccountSettings from './AccountSettings.jsx';
import SecurityDashboard from './SecurityDashboard.jsx';

export default function SettingsPrivacyView({
  user,
  onUserUpdated,
  themeMode,
  onThemeChange,
  onLogout
}) {
  const [subTab, setSubTab] = useState('account'); // 'account' | 'security'

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      <div className="shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-4 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('account')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
              subTab === 'account'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            Account &amp; Theme
          </button>

          <button
            type="button"
            onClick={() => setSubTab('security')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
              subTab === 'security'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacy &amp; Sessions
          </button>
        </div>
      </div>

      {subTab === 'account' ? (
        <AccountSettings
          user={user}
          onUserUpdated={onUserUpdated}
          themeMode={themeMode}
          onThemeChange={onThemeChange}
          onOpenSecurity={() => setSubTab('security')}
          onLogout={onLogout}
        />
      ) : (
        <SecurityDashboard />
      )}
    </div>
  );
}
