import React, { useEffect } from 'react';
import { Moon, Palette, Sun } from 'lucide-react';
import { RAINBOW_THEMES } from '../config/appConfig';
import { RainbowThemeId, ThemeSettings } from '../types';

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function getContrastText(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

function darkenHex(hex: string, factor = 0.82): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.max(0, Math.round(rgb.r * factor));
  const g = Math.max(0, Math.round(rgb.g * factor));
  const b = Math.max(0, Math.round(rgb.b * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

function lightenSoftHex(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#e2e8f0';
  const r = Math.round(rgb.r + (255 - rgb.r) * 0.86);
  const g = Math.round(rgb.g + (255 - rgb.g) * 0.86);
  const b = Math.round(rgb.b + (255 - rgb.b) * 0.86);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

export function applyThemeToDocument(theme: ThemeSettings): void {
  const root = document.documentElement;
  if (theme.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  let accent = '#0f766e';
  let strong = '#115e59';
  let soft = '#ccfbf1';
  let softText = '#134e4a';
  let contrast = '#ffffff';

  if (theme.rainbowId === 'custom') {
    accent = theme.customColor || '#0f766e';
    strong = darkenHex(accent, 0.82);
    soft = lightenSoftHex(accent);
    softText = darkenHex(accent, 0.65);
    contrast = getContrastText(accent);
  } else {
    const preset = RAINBOW_THEMES.find((t) => t.id === theme.rainbowId) || RAINBOW_THEMES[3];
    accent = preset.accent;
    strong = preset.strong;
    soft = preset.soft;
    softText = preset.softText;
    contrast = preset.contrast;
  }

  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-strong', strong);
  root.style.setProperty('--accent-soft', soft);
  root.style.setProperty('--accent-soft-text', softText);
  root.style.setProperty('--accent-contrast', contrast);
  const rgb = hexToRgb(accent);
  if (rgb) {
    root.style.setProperty('--accent-ring', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`);
  }
}

interface ThemeCustomizerProps {
  theme: ThemeSettings;
  onChange: (next: ThemeSettings) => void;
}

export const ThemeCustomizer: React.FC<ThemeCustomizerProps> = ({ theme, onChange }) => {
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setRainbow = (id: RainbowThemeId) => {
    onChange({ ...theme, rainbowId: id });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 mr-1">
          <Palette className="w-4 h-4" />
          রংধনু থিম:
        </span>
        {RAINBOW_THEMES.map((preset) => {
          const active = theme.rainbowId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setRainbow(preset.id)}
              title={preset.label}
              aria-label={`থিম ${preset.label}`}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-transform whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                active
                  ? 'border-slate-900 dark:border-white scale-105 shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 hover:scale-105'
              }`}
              style={{
                backgroundColor: active ? preset.accent : undefined,
                color: active ? preset.contrast : undefined,
              }}
            >
              <span
                className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: preset.accent }}
              />
              {preset.label}
            </button>
          );
        })}

        <label className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
          <span>নিজের রঙ</span>
          <input
            type="color"
            aria-label="নিজের পছন্দের রঙ বাছাই করুন"
            value={theme.customColor}
            onChange={(e) =>
              onChange({
                ...theme,
                rainbowId: 'custom',
                customColor: e.target.value,
              })
            }
            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() =>
          onChange({
            ...theme,
            mode: theme.mode === 'light' ? 'dark' : 'light',
          })
        }
        className="tap-target inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
      >
        {theme.mode === 'light' ? (
          <>
            <Moon className="w-4 h-4" />
            ডার্ক মোড
          </>
        ) : (
          <>
            <Sun className="w-4 h-4 text-amber-400" />
            লাইট মোড
          </>
        )}
      </button>
    </div>
  );
};
