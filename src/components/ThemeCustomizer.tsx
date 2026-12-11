import { Palette, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_SHOWROOM_THEME,
  LED_GRADIENT_PRESETS,
  PLANK_GROOVE_OPTIONS,
  PLAQUE_FONT_OPTIONS,
  PLAQUE_STYLE_OPTIONS,
  THEME_PRESETS,
  WOOD_TEXTURE_OPTIONS,
  type PlaqueFontId,
  type PlaqueStyleId,
  type ShowroomTheme,
} from '../types/theme';

export interface ThemeCustomizerProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ShowroomTheme;
  onChange: (next: ShowroomTheme) => void;
}

interface ColorFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

function ColorField({ id, label, value, onChange }: ColorFieldProps) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/4 px-2.5 py-1.5 transition-colors hover:border-white/18 hover:bg-white/7"
    >
      <span className="truncate text-[12px] font-medium text-[#ede6d6]">{label}</span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-[#b7aa92]">
          {value}
        </span>
        <span className="relative h-5 w-5 overflow-hidden rounded-full border border-white/30 shadow-xs">
          <input
            id={id}
            data-testid={`theme-input-${id}`}
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute -inset-1.5 h-8 w-8 cursor-pointer border-0 bg-transparent p-0"
          />
        </span>
      </span>
    </label>
  );
}

export function ThemeCustomizer({ isOpen, onClose, theme, onChange }: ThemeCustomizerProps) {
  if (!isOpen) return null;

  const updateKey = <K extends keyof ShowroomTheme>(key: K, val: ShowroomTheme[K]) => {
    onChange({ ...theme, [key]: val });
  };

  const handleSelectPlaqueStyle = (nextStyle: PlaqueStyleId) => {
    if (nextStyle === theme.plaqueStyle) return;
    const bgLow = theme.plaqueBg.toLowerCase();
    const isDarkObsidianDefault =
      bgLow === '#0f1312' || bgLow === '#171918' || bgLow === '#0d100f';

    if (nextStyle === 'linen-olive' && isDarkObsidianDefault) {
      onChange({
        ...theme,
        plaqueStyle: nextStyle,
        plaqueBg: '#556347',
        plaqueBorder: '#cbbba7',
        plaqueText: '#36422c',
        plaqueSubText: '#657258',
      });
      return;
    }

    if (nextStyle !== 'linen-olive' && bgLow === '#556347') {
      onChange({
        ...theme,
        plaqueStyle: nextStyle,
        plaqueBg: DEFAULT_SHOWROOM_THEME.plaqueBg,
        plaqueBorder: DEFAULT_SHOWROOM_THEME.plaqueBorder,
        plaqueText: DEFAULT_SHOWROOM_THEME.plaqueText,
        plaqueSubText: DEFAULT_SHOWROOM_THEME.plaqueSubText,
      });
      return;
    }

    updateKey('plaqueStyle', nextStyle);
  };

  return (
    <aside
      data-testid="theme-customizer-drawer"
      aria-label="Kleur- en stijlinstellingen"
      className="fixed top-16 right-3 z-50 flex max-h-[calc(100dvh-5.5rem)] w-[316px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-[#c6a064]/28 bg-[#0b1b15]/94 text-[#f4eee1] shadow-[0_24px_60px_rgba(0,12,8,0.48)] backdrop-blur-xl sm:right-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-[#d6b373]" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-[#faf4e8]">
            Stijl &amp; Kleuren
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="theme-reset-button"
            onClick={() => onChange(DEFAULT_SHOWROOM_THEME)}
            title="Standaardwaarden herstellen"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[#d6c9b2] transition-colors hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluit stijlpaneel"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#d6c9b2] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
        {/* Curated Presets */}
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c6a064]">
            Voorinstellingen
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`theme-preset-${preset.id}`}
                onClick={() => onChange(preset.theme)}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-[11px] font-semibold text-[#f0e9da] transition-colors hover:border-[#c6a064]/55 hover:bg-white/10"
              >
                <span className="flex items-center gap-1">
                  <span
                    className="h-3 w-3 rounded-full border border-white/25"
                    style={{ backgroundColor: preset.theme.wallColor }}
                  />
                  <span
                    className="h-3 w-3 rounded-full border border-white/25"
                    style={{ backgroundColor: preset.theme.tableTint }}
                  />
                  <span
                    className="h-3 w-3 rounded-full border border-white/25"
                    style={{ backgroundColor: preset.theme.plaqueBg }}
                  />
                </span>
                <span className="truncate">{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Wood / Tabletop Material & Plank Grooves */}
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c6a064]">
            Tafelblad &amp; Plank-kieren
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {WOOD_TEXTURE_OPTIONS.map((opt) => {
              const selected = theme.woodTexture === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-wood-${opt.id}`}
                  aria-pressed={selected}
                  onClick={() => updateKey('woodTexture', opt.id)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selected
                      ? 'border-[#d6b373] bg-[#c6a064]/20 text-white'
                      : 'border-white/10 bg-white/4 text-[#e2dac8] hover:border-white/25 hover:bg-white/8'
                  }`}
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-white/30"
                    style={{
                      background: `repeating-linear-gradient(115deg, ${opt.swatch} 0px, ${opt.swatch} 3px, ${opt.grainSwatch} 4px, ${opt.swatch} 6px)`,
                    }}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {PLANK_GROOVE_OPTIONS.map((opt) => {
              const selected = theme.plankGrooveStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-groove-${opt.id}`}
                  aria-pressed={selected}
                  onClick={() => updateKey('plankGrooveStyle', opt.id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    selected
                      ? 'border-[#d6b373] bg-[#c6a064]/20 text-white'
                      : 'border-white/10 bg-white/4 text-[#e2dac8] hover:border-white/25 hover:bg-white/8'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <ColorField
            id="plankGrooveColor"
            label="Kierkleur (tussen planken)"
            value={theme.plankGrooveColor}
            onChange={(v) => updateKey('plankGrooveColor', v)}
          />
          <ColorField
            id="tableTint"
            label="Tafel kleur / tint"
            value={theme.tableTint}
            onChange={(v) => updateKey('tableTint', v)}
          />
        </div>

        {/* Showroom & Lighting */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c6a064]">
            Showroom &amp; Licht
          </p>
          <ColorField
            id="pageBg"
            label="Achtergrond"
            value={theme.pageBg}
            onChange={(v) => updateKey('pageBg', v)}
          />
          <ColorField
            id="wallColor"
            label="Stuc-muur"
            value={theme.wallColor}
            onChange={(v) => updateKey('wallColor', v)}
          />
          <ColorField
            id="skirtingColor"
            label="Lijn achter tafel"
            value={theme.skirtingColor}
            onChange={(v) => updateKey('skirtingColor', v)}
          />
          <ColorField
            id="lightColor"
            label="Reflectielicht"
            value={theme.lightColor}
            onChange={(v) => updateKey('lightColor', v)}
          />
        </div>

        {/* Plaque & Font */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c6a064]">
            Bordje &amp; Lettertype
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {PLAQUE_STYLE_OPTIONS.map((opt) => {
              const selected = theme.plaqueStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`theme-plaque-style-${opt.id}`}
                  aria-pressed={selected}
                  onClick={() => handleSelectPlaqueStyle(opt.id)}
                  className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selected
                      ? opt.id === 'linen-olive'
                        ? 'border-[#9fb38c] bg-[#556347]/35 text-white'
                        : 'border-[#ffb338] bg-[#ff8c24]/18 text-white'
                      : 'border-white/10 bg-white/4 text-[#e2dac8] hover:border-white/25 hover:bg-white/8'
                  }`}
                >
                  {opt.id === 'linen-olive' ? (
                    <span
                      className="flex h-4 w-7 shrink-0 items-center justify-center border border-[#cbbba7]/60 bg-[#556347] p-[2.5px]"
                      style={{ borderRadius: '2px 7px 2px 7px' }}
                    >
                      <span
                        className="h-full w-full bg-white"
                        style={{ borderRadius: '1px 4px 1px 4px' }}
                      />
                    </span>
                  ) : opt.id === 'led-minimal' ? (
                    <span
                      className="flex h-4 w-7 shrink-0 items-center justify-center rounded-full p-[1.5px]"
                      style={{
                        background: `linear-gradient(120deg, ${theme.plaqueLedStart} 0%, ${theme.plaqueLedEnd} 100%)`,
                      }}
                    >
                      <span className="h-full w-full rounded-full bg-[#111514]" />
                    </span>
                  ) : (
                    <span className="flex h-4 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[#c6a064] bg-[#0b2319] p-[2px]">
                      <span className="h-full w-full border border-[#c6a064]/50" />
                    </span>
                  )}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <label className="flex flex-col gap-1 rounded-lg border border-white/8 bg-white/4 px-2.5 py-2">
            <span className="text-[11px] font-medium text-[#d6c9b2]">Lettertype (bordje &amp; koppen)</span>
            <select
              data-testid="theme-select-plaqueFont"
              value={theme.plaqueFont}
              onChange={(e) => updateKey('plaqueFont', e.target.value as PlaqueFontId)}
              className="rounded-md border border-white/14 bg-[#07130e] px-2 py-1.5 text-xs font-medium text-[#faf4e8] outline-none focus:border-[#c6a064]"
            >
              {PLAQUE_FONT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <ColorField
            id="plaqueBg"
            label="Bordje kleur"
            value={theme.plaqueBg}
            onChange={(v) => updateKey('plaqueBg', v)}
          />
          {theme.plaqueStyle === 'led-minimal' ? (
            <>
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                {LED_GRADIENT_PRESETS.map((preset) => {
                  const isActive =
                    theme.plaqueLedStart.toLowerCase() === preset.start.toLowerCase() &&
                    theme.plaqueLedEnd.toLowerCase() === preset.end.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`theme-led-preset-${preset.id}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        onChange({
                          ...theme,
                          plaqueLedStart: preset.start,
                          plaqueLedEnd: preset.end,
                        })
                      }
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        isActive
                          ? 'border-white/55 bg-white/14 text-white'
                          : 'border-white/10 bg-white/4 text-[#e2dac8] hover:border-white/25 hover:bg-white/8'
                      }`}
                    >
                      <span
                        className="h-3 w-5 shrink-0 rounded-full border border-white/30"
                        style={{
                          background: `linear-gradient(90deg, ${preset.start} 0%, ${preset.end} 100%)`,
                        }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
              <ColorField
                id="plaqueLedStart"
                label="LED gradient kleur 1"
                value={theme.plaqueLedStart}
                onChange={(v) => updateKey('plaqueLedStart', v)}
              />
              <ColorField
                id="plaqueLedEnd"
                label="LED gradient kleur 2"
                value={theme.plaqueLedEnd}
                onChange={(v) => updateKey('plaqueLedEnd', v)}
              />
            </>
          ) : (
            <>
              <ColorField
                id="plaqueBorder"
                label="Bordje rand"
                value={theme.plaqueBorder}
                onChange={(v) => updateKey('plaqueBorder', v)}
              />
              <ColorField
                id="plaqueText"
                label="Bordje titelkleur"
                value={theme.plaqueText}
                onChange={(v) => updateKey('plaqueText', v)}
              />
              <ColorField
                id="plaqueSubText"
                label="Bordje subtekst"
                value={theme.plaqueSubText}
                onChange={(v) => updateKey('plaqueSubText', v)}
              />
            </>
          )}
        </div>

        {/* UI Text & Accent */}
        <div className="space-y-1.5 pb-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c6a064]">
            Interface &amp; Tekst
          </p>
          <ColorField
            id="pageText"
            label="Tekstkleur"
            value={theme.pageText}
            onChange={(v) => updateKey('pageText', v)}
          />
          <ColorField
            id="accentColor"
            label="Accentkleur"
            value={theme.accentColor}
            onChange={(v) => updateKey('accentColor', v)}
          />
        </div>
      </div>
    </aside>
  );
}
