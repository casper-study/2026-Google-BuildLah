import React from 'react';
import {
  Eraser,
  Eye,
  Flag,
  Layers,
  Shield,
  Square,
  Trash2,
  UserX,
  Waves,
} from 'lucide-react';
import { EditorBrush, Language } from '../types/simulation';
import { UI_TEXT } from '../i18n';

interface MapEditorPaletteProps {
  language: Language;
  brush: EditorBrush;
  onSelectBrush: (brush: EditorBrush) => void;
  showOverlays: boolean;
  onToggleOverlays: () => void;
  showVisionHover: boolean;
  onToggleVisionHover: () => void;
  onClearTerrain: () => void;
  onClearUnits: () => void;
}

function isSameBrush(a: EditorBrush, b: EditorBrush): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'TILE' && b.kind === 'TILE') return a.tile === b.tile;
  if (a.kind === 'UNIT' && b.kind === 'UNIT') return a.faction === b.faction && a.role === b.role;
  return true;
}

export const MapEditorPalette: React.FC<MapEditorPaletteProps> = ({
  language,
  brush,
  onSelectBrush,
  showOverlays,
  onToggleOverlays,
  showVisionHover,
  onToggleVisionHover,
  onClearTerrain,
  onClearUnits,
}) => {
  const t = UI_TEXT[language];

  const terrainTools: { brush: EditorBrush; label: string; symbol: React.ReactNode; badgeClass: string }[] = [
    {
      brush: { kind: 'TILE', tile: 'WALL' },
      label: t.tileNames.WALL,
      symbol: <Square className="h-3.5 w-3.5 fill-slate-400 text-slate-300" />,
      badgeClass: 'text-slate-200',
    },
    {
      brush: { kind: 'TILE', tile: 'HALF_COVER' },
      label: t.tileNames.HALF_COVER,
      symbol: <Shield className="h-3.5 w-3.5 text-cyan-300" />,
      badgeClass: 'text-cyan-200',
    },
    {
      brush: { kind: 'TILE', tile: 'DIFFICULT' },
      label: t.tileNames.DIFFICULT,
      symbol: <Waves className="h-3.5 w-3.5 text-amber-400" />,
      badgeClass: 'text-amber-200',
    },
    {
      brush: { kind: 'TILE', tile: 'OBJECTIVE' },
      label: t.tileNames.OBJECTIVE,
      symbol: <Flag className="h-3.5 w-3.5 text-yellow-400" />,
      badgeClass: 'text-yellow-300',
    },
    {
      brush: { kind: 'ERASE' },
      label: language === 'zh' ? '橡皮擦 (清除)' : 'Eraser',
      symbol: <Eraser className="h-3.5 w-3.5 text-rose-300" />,
      badgeClass: 'text-rose-200',
    },
  ];

  const blueUnits: { brush: EditorBrush; label: string; glyph: string }[] = [
    { brush: { kind: 'UNIT', faction: 'BLUE', role: 'ASSAULT' }, label: t.roleNames.ASSAULT, glyph: '●' },
    { brush: { kind: 'UNIT', faction: 'BLUE', role: 'SNIPER' }, label: t.roleNames.SNIPER, glyph: '▲' },
    { brush: { kind: 'UNIT', faction: 'BLUE', role: 'HEAVY' }, label: t.roleNames.HEAVY, glyph: '⬡' },
  ];

  const redUnits: { brush: EditorBrush; label: string; glyph: string }[] = [
    { brush: { kind: 'UNIT', faction: 'RED', role: 'ASSAULT' }, label: `${t.roleNames.ASSAULT}`, glyph: '♦A' },
    { brush: { kind: 'UNIT', faction: 'RED', role: 'SNIPER' }, label: `${t.roleNames.SNIPER}`, glyph: '♦S' },
    { brush: { kind: 'UNIT', faction: 'RED', role: 'HEAVY' }, label: `${t.roleNames.HEAVY}`, glyph: '♦H' },
  ];

  return (
    <aside className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-r border-slate-800 bg-slate-950/90 p-3 text-xs">
      <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {t.mapTools}
      </div>

      {/* Terrain Tools */}
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-slate-500">{t.terrainSection}</div>
        {terrainTools.map((item, idx) => {
          const active = isSameBrush(brush, item.brush);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectBrush(item.brush)}
              className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                active
                  ? 'border-cyan-500 bg-cyan-500/15 text-white'
                  : 'border-slate-800/80 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              {item.symbol}
              <span className={`truncate ${item.badgeClass}`}>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Friendly Tokens */}
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-cyan-400/80">{t.friendlySection}</div>
        {blueUnits.map((item, idx) => {
          const active = isSameBrush(brush, item.brush);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectBrush(item.brush)}
              className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                active
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800/80 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="w-5 text-center font-mono text-sm font-bold text-cyan-400">
                {item.glyph}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Enemy Tokens */}
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-orange-400/80">{t.enemySection}</div>
        {redUnits.map((item, idx) => {
          const active = isSameBrush(brush, item.brush);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectBrush(item.brush)}
              className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                active
                  ? 'border-orange-400 bg-orange-500/20 text-orange-100'
                  : 'border-slate-800/80 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="w-5 text-center font-mono text-xs font-bold text-orange-400">
                {item.glyph}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overlays */}
      <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
        <div className="text-[11px] font-medium text-slate-500">{t.overlaysSection}</div>
        <label className="flex cursor-pointer items-center gap-2 text-slate-300 hover:text-white">
          <input
            type="checkbox"
            checked={showOverlays}
            onChange={onToggleOverlays}
            className="accent-cyan-500"
          />
          <Layers className="h-3.5 w-3.5 text-cyan-400" />
          <span className="text-[11px]">{t.showOverlays}</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-slate-300 hover:text-white">
          <input
            type="checkbox"
            checked={showVisionHover}
            onChange={onToggleVisionHover}
            className="accent-cyan-500"
          />
          <Eye className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-[11px]">{t.showVision}</span>
        </label>
      </div>

      {/* Utilities */}
      <div className="grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2.5">
        <button
          type="button"
          onClick={onClearTerrain}
          className="flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:border-rose-500/50 hover:text-rose-200"
        >
          <Trash2 className="h-3 w-3" />
          {t.clearWalls}
        </button>
        <button
          type="button"
          onClick={onClearUnits}
          className="flex items-center justify-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:border-rose-500/50 hover:text-rose-200"
        >
          <UserX className="h-3 w-3" />
          {t.clearUnits}
        </button>
      </div>

      <p className="mt-auto rounded-md border border-slate-800/70 bg-slate-900/50 p-2 text-[11px] leading-relaxed text-slate-400">
        {t.editHint}
      </p>
    </aside>
  );
};
