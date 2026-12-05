import React from 'react';
import {
  Cpu,
  KeyRound,
  Languages,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Sparkles,
  Zap,
  Clock,
} from 'lucide-react';
import {
  AiBackendMode,
  Language,
  SimulationMode,
  SimulationStatus,
} from '../types/simulation';
import { PRESET_SCENARIOS } from '../engine/presets';
import { UI_TEXT } from '../i18n';

interface TopBarProps {
  language: Language;
  onToggleLanguage: () => void;
  mode: SimulationMode;
  onChangeMode: (mode: SimulationMode) => void;
  status: SimulationStatus;
  speedMultiplier: 0.5 | 1 | 2;
  onChangeSpeed: (speed: 0.5 | 1 | 2) => void;
  isAiThinking: boolean;
  turnAnimating: boolean;
  onStepTurn: () => void;
  onTogglePlayPause: () => void;
  onReset: () => void;
  activePresetId: string;
  onSelectPreset: (id: string) => void;
  aiBackendMode: AiBackendMode;
  onChangeAiBackend: (mode: AiBackendMode) => void;
  hasApiKey: boolean;
  onOpenApiKeyModal: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  language,
  onToggleLanguage,
  mode,
  onChangeMode,
  status,
  speedMultiplier,
  onChangeSpeed,
  isAiThinking,
  turnAnimating,
  onStepTurn,
  onTogglePlayPause,
  onReset,
  activePresetId,
  onSelectPreset,
  aiBackendMode,
  onChangeAiBackend,
  hasApiKey,
  onOpenApiKeyModal,
}) => {
  const t = UI_TEXT[language];
  const isFinished = status === 'BLUE_WIN' || status === 'RED_WIN';

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-2 text-xs">
      {/* Brand */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 items-center justify-center rounded-md border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
          <Cpu className="h-4 w-4" />
        </div>
        <div>
          <div className="flex items-center gap-1.5 font-mono text-sm font-bold tracking-wider text-slate-100">
            {t.appTitle}
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
              MVP
            </span>
          </div>
          <div className="text-[10px] text-slate-400">{t.appSubtitle}</div>
        </div>
      </div>

      {/* Mode Switch + Playback */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => onChangeMode('TURN_BASED')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 font-medium transition ${
              mode === 'TURN_BASED'
                ? 'bg-cyan-500/20 text-cyan-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {t.turnBased}
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('REAL_TIME')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 font-medium transition ${
              mode === 'REAL_TIME'
                ? 'bg-amber-500/20 text-amber-300 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            {t.realTime}
          </button>
        </div>

        {mode === 'TURN_BASED' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isAiThinking || turnAnimating || isFinished}
              onClick={onStepTurn}
              className="flex items-center gap-1 rounded-md bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <StepForward className="h-3.5 w-3.5" />
              {t.stepTurn}
            </button>
            <button
              type="button"
              disabled={isFinished}
              onClick={onTogglePlayPause}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium transition ${
                status === 'RUNNING'
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
              } disabled:opacity-45`}
            >
              {status === 'RUNNING' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {status === 'RUNNING' ? t.pause : t.autoRun}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isFinished}
              onClick={onTogglePlayPause}
              className={`flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition ${
                status === 'RUNNING'
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              } disabled:opacity-45`}
            >
              {status === 'RUNNING' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {status === 'RUNNING' ? t.pause : t.startBattle}
            </button>
            <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
              {([0.5, 1, 2] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed(spd)}
                  className={`rounded px-1.5 py-1 font-mono text-[11px] transition ${
                    speedMultiplier === spd
                      ? 'bg-slate-700 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 transition hover:border-slate-600 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t.reset}
        </button>
      </div>

      {/* Presets + AI Engine + Language */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-400">{t.presetLabel}:</span>
          <select
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 outline-none focus:border-cyan-500"
          >
            {PRESET_SCENARIOS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name[language]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => onChangeAiBackend('GEMINI')}
            className={`flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
              aiBackendMode === 'GEMINI'
                ? 'bg-indigo-500/25 text-indigo-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            {t.geminiMode}
          </button>
          <button
            type="button"
            onClick={() => onChangeAiBackend('MOCK')}
            className={`rounded px-2 py-1 font-medium transition ${
              aiBackendMode === 'MOCK'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.mockMode}
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenApiKeyModal}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 transition ${
            hasApiKey
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          <KeyRound className="h-3 w-3" />
          <span>{hasApiKey ? t.apiKeyConfigured : t.apiKeyMissing}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-300 hover:border-slate-600"
          title="Switch Language / 切換語言"
        >
          <Languages className="h-3.5 w-3.5 text-cyan-400" />
          <span className="font-mono">{language === 'zh' ? '繁中' : 'EN'}</span>
        </button>
      </div>
    </header>
  );
};
