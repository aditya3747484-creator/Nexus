import { useState, useEffect } from 'react';
import {
  Sparkles,
  Check,
  RotateCcw,
  Eye,
  Sun,
  Moon,
  Monitor,
  Smartphone,
  Laptop
} from 'lucide-react';
import {
  STUDIO_PRESETS,
  STUDIO_ACCENTS,
  loadStudioPrefs,
  saveStudioPrefs,
  applyStudioPrefsToDom,
  resetStudioPrefs
} from '../utils/uiExperience.js';

function MiniPreview({ preset }) {
  const p = preset.preview;
  return (
    <div className="flex items-end gap-2 w-full">
      {/* Desktop Mockup */}
      <div
        className="flex-1 h-20 rounded-lg border overflow-hidden flex"
        style={{ background: p.bg, borderColor: p.border }}
      >
        <div
          className="w-6 border-r flex flex-col items-center gap-1.5 py-2 shrink-0"
          style={{ background: p.surface, borderColor: p.border }}
        >
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.accent }} />
          <span className="w-2 h-1 rounded-full opacity-40" style={{ background: p.muted }} />
          <span className="w-2 h-1 rounded-full opacity-40" style={{ background: p.muted }} />
          <span className="w-2 h-1 rounded-full opacity-40" style={{ background: p.muted }} />
        </div>
        <div className="flex-1 p-1.5 flex flex-col gap-1.5">
          <div className="h-2.5 w-16 rounded-full opacity-80" style={{ background: p.text }} />
          <div className="grid grid-cols-2 gap-1 flex-1">
            <div className="rounded border" style={{ background: p.card, borderColor: p.border }} />
            <div className="rounded border" style={{ background: p.accentSoft, borderColor: p.border }} />
          </div>
        </div>
      </div>

      {/* Phone Mockup */}
      <div
        className="w-11 h-20 rounded-lg border overflow-hidden flex flex-col shrink-0"
        style={{ background: p.bg, borderColor: p.border }}
      >
        <div className="h-3 border-b px-1 flex items-center" style={{ background: p.surface, borderColor: p.border }}>
          <span className="w-2 h-1 rounded-full" style={{ background: p.accent }} />
        </div>
        <div className="flex-1 p-1 flex flex-col gap-1">
          <div className="h-5 rounded border" style={{ background: p.card, borderColor: p.border }} />
          <div className="flex-1 rounded border" style={{ background: p.accentSoft, borderColor: p.border }} />
        </div>
        <div className="h-2.5 border-t flex items-center justify-around px-0.5" style={{ background: p.surface, borderColor: p.border }}>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: p.accent }} />
          <span className="w-1 h-1 rounded-full opacity-50" style={{ background: p.muted }} />
          <span className="w-1 h-1 rounded-full opacity-50" style={{ background: p.muted }} />
        </div>
      </div>
    </div>
  );
}

export default function SelectYourUiPanel() {
  const [saved, setSaved] = useState(() => loadStudioPrefs());
  const [draft, setDraft] = useState(() => loadStudioPrefs());
  const [previewing, setPreviewing] = useState(false);

  // Clean up temporary live preview if user leaves without clicking Apply
  useEffect(() => {
    return () => {
      if (previewing) {
        applyStudioPrefsToDom(loadStudioPrefs());
      }
    };
  }, [previewing]);

  const updateDraft = (patch, livePreview = true) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (livePreview) {
      setPreviewing(true);
      applyStudioPrefsToDom(next);
    }
  };

  const handleApply = () => {
    const persisted = saveStudioPrefs(draft);
    setSaved(persisted);
    setDraft(persisted);
    setPreviewing(false);
  };

  const handleCancel = () => {
    setDraft(saved);
    applyStudioPrefsToDom(saved);
    setPreviewing(false);
  };

  const handleReset = () => {
    const reset = resetStudioPrefs();
    setSaved(reset);
    setDraft(reset);
    setPreviewing(false);
  };

  const hasChanges = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-5 sm:p-6 space-y-5 mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            <h2 className="text-base font-semibold">Select Your UI</h2>
          </div>
          <p className="text-xs nx-text-muted mt-0.5">
            Switch instantly between <strong>Nexus Classic</strong> and the new <strong>Nexus Studio</strong> experience with 5 visual presets — zero reload, zero data loss.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs nx-text-muted hover:text-[var(--nx-text)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      {/* Dual UI Experience Switcher */}
      <div className="grid grid-cols-2 gap-2.5">
        {[
          {
            id: 'classic',
            title: 'Nexus Classic',
            desc: 'Your current themes, layouts & familiar design.'
          },
          {
            id: 'studio',
            title: 'Nexus Studio',
            desc: 'New flagship design system with 5 curated presets.'
          }
        ].map((exp) => {
          const active = draft.experience === exp.id;
          return (
            <button
              key={exp.id}
              type="button"
              onClick={() => updateDraft({ experience: exp.id })}
              className={`text-left p-3.5 rounded-2xl border transition-all ${
                active
                  ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                  : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{exp.title}</span>
                {active && <Check className="h-4 w-4 text-[var(--nx-accent)] shrink-0" />}
              </div>
              <p className="text-[11px] nx-text-muted mt-1 leading-snug">{exp.desc}</p>
            </button>
          );
        })}
      </div>

      {/* 5 Nexus Studio Presets */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">Studio Presets (5)</span>
          <span className="nx-text-muted inline-flex items-center gap-1.5">
            <Laptop className="h-3.5 w-3.5" /> Desktop + <Smartphone className="h-3.5 w-3.5" /> Phone
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {STUDIO_PRESETS.map((preset) => {
            const active = draft.experience === 'studio' && draft.preset === preset.id;
            return (
              <div
                key={preset.id}
                onClick={() => updateDraft({ experience: 'studio', preset: preset.id, colorMode: preset.defaultMode })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    updateDraft({ experience: 'studio', preset: preset.id, colorMode: preset.defaultMode });
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-3.5 space-y-2.5 transition-all ${
                  active
                    ? 'border-[var(--nx-accent)] ring-1 ring-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                    : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                }`}
              >
                <MiniPreview preset={preset} />
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold flex items-center gap-1.5 truncate">
                      <span>{preset.name}</span>
                    </div>
                    <div className="text-[11px] nx-text-muted truncate">{preset.tagline}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                    active ? 'nx-accent-bg' : 'border border-[var(--nx-border)] nx-text-muted'
                  }`}>
                    {active ? 'Active' : preset.badge}
                  </span>
                </div>
                <p className="text-[11px] nx-text-muted leading-snug">{preset.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Studio Customization Controls */}
      {draft.experience === 'studio' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--nx-border)]">
          {/* Color Mode */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Color Mode</div>
            <div className="inline-flex rounded-xl border border-[var(--nx-border)] p-1 gap-1 w-full">
              {[
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'System', icon: Monitor }
              ].map((m) => {
                const Icon = m.icon;
                const active = draft.colorMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateDraft({ colorMode: m.id })}
                    className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium ${
                      active ? 'nx-accent-bg' : 'nx-text-muted hover:text-[var(--nx-text)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Accent Color</div>
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {STUDIO_ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  title={a.label}
                  onClick={() => updateDraft({ accent: a.id })}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    draft.accent === a.id ? 'scale-110 border-white shadow-md' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: a.color }}
                />
              ))}
            </div>
          </div>

          {/* Density */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Interface Density</div>
            <div className="inline-flex rounded-xl border border-[var(--nx-border)] p-1 gap-1 w-full">
              {['compact', 'comfortable', 'spacious'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => updateDraft({ density: d })}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium capitalize ${
                    draft.density === d ? 'nx-accent-bg' : 'nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Motion */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Animation Intensity</div>
            <div className="inline-flex rounded-xl border border-[var(--nx-border)] p-1 gap-1 w-full">
              {['full', 'reduced', 'off'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateDraft({ motion: m })}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium capitalize ${
                    draft.motion === m ? 'nx-accent-bg' : 'nx-text-muted hover:text-[var(--nx-text)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Floating Controls */}
          <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showPet !== false}
                onChange={(e) => updateDraft({ showPet: e.target.checked })}
                className="accent-indigo-500"
              />
              <span>Show Pet Widget</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showFloatingDisguise !== false}
                onChange={(e) => updateDraft({ showFloatingDisguise: e.target.checked })}
                className="accent-indigo-500"
              />
              <span>Show Floating Disguise Button</span>
            </label>
          </div>
        </div>
      )}

      {/* Apply / Cancel Live Preview Bar */}
      {(hasChanges || previewing) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--nx-border)]">
          <span className="text-xs text-amber-400 inline-flex items-center gap-1.5 font-medium">
            <Eye className="h-3.5 w-3.5" />
            Live preview active — click Apply to save
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              Apply UI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
