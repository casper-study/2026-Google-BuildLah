import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  ListChecks,
  RotateCcw,
  Send,
  Settings2,
  Terminal,
} from 'lucide-react';
import {
  ActionType,
  AiBackendMode,
  EngineSnapshot,
  GeminiModelId,
  Language,
} from '../types/simulation';
import { getDefaultSystemPrompt, TACTICAL_TEMPLATES, UI_TEXT } from '../i18n';

interface AiBrainPanelProps {
  language: Language;
  snapshot: EngineSnapshot;
  aiBackendMode: AiBackendMode;
  geminiModel: GeminiModelId;
  onChangeGeminiModel: (model: GeminiModelId) => void;
  onSwitchToMock: () => void;
  systemPrompt: string;
  onApplySystemPrompt: (prompt: string) => void;
  onIssueCommand: (cmd: string) => void;
  hoveredUnitId: string | null;
  onHoverUnit: (unitId: string | null) => void;
}

const ACTION_BADGE_CLASS: Record<ActionType, string> = {
  MOVE_TO: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  TAKE_COVER: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  ENGAGE: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  SUPPRESS: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  FLANK: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  HOLD_AND_OVERWATCH: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
};

export const AiBrainPanel: React.FC<AiBrainPanelProps> = ({
  language,
  snapshot,
  aiBackendMode,
  geminiModel,
  onChangeGeminiModel,
  onSwitchToMock,
  systemPrompt,
  onApplySystemPrompt,
  onIssueCommand,
  hoveredUnitId,
  onHoverUnit,
}) => {
  const t = UI_TEXT[language];
  const [commandDraft, setCommandDraft] = useState(snapshot.userCommand);
  const [promptEditorOpen, setPromptEditorOpen] = useState(false);
  const [promptDraft, setPromptDraft] = useState(systemPrompt);
  const [promptSavedFlash, setPromptSavedFlash] = useState(false);
  const [showAscii, setShowAscii] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(true);

  useEffect(() => {
    setCommandDraft(snapshot.userCommand);
  }, [snapshot.userCommand]);

  useEffect(() => {
    setPromptDraft(systemPrompt);
  }, [systemPrompt]);

  const defaultPrompt = getDefaultSystemPrompt(language);
  const isPromptModified = systemPrompt.trim() !== defaultPrompt.trim();

  const handleSubmitCommand = (e: React.FormEvent) => {
    e.preventDefault();
    onIssueCommand(commandDraft);
  };

  const handleApplyPrompt = () => {
    onApplySystemPrompt(promptDraft);
    setPromptSavedFlash(true);
    setTimeout(() => setPromptSavedFlash(false), 1200);
  };

  const handleResetPrompt = () => {
    const def = getDefaultSystemPrompt(language);
    setPromptDraft(def);
    onApplySystemPrompt(def);
  };

  const decision = snapshot.latestDecision;

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-slate-800 bg-slate-950/95 text-xs lg:w-[410px]">
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-wide text-cyan-300">
          <Brain className="h-4 w-4 text-cyan-400" />
          {t.aiBrainTitle}
        </div>
        {aiBackendMode === 'GEMINI' ? (
          <select
            value={geminiModel}
            onChange={(e) => onChangeGeminiModel(e.target.value as GeminiModelId)}
            className="rounded border border-indigo-500/40 bg-indigo-950/40 px-1.5 py-0.5 font-mono text-[11px] text-indigo-200 outline-none"
          >
            <optgroup label="Gemini 4 Series" className="bg-slate-900 text-slate-100">
              <option value="gemini-4-live" className="bg-slate-900 text-slate-100">
                gemini-4-live (Ultra-Fast)
              </option>
              <option value="gemini-4-hydrogen" className="bg-slate-900 text-slate-100">
                gemini-4-hydrogen (Fast)
              </option>
              <option value="gemini-4-neon" className="bg-slate-900 text-slate-100">
                gemini-4-neon (Balanced)
              </option>
              <option value="gemini-4-argon" className="bg-slate-900 text-slate-100">
                gemini-4-argon (Reasoning)
              </option>
              <option value="gemini-4-carbon" className="bg-slate-900 text-slate-100">
                gemini-4-carbon (Deep)
              </option>
            </optgroup>
          </select>
        ) : (
          <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
            MOCK AI
          </span>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* Error / Backoff Alert */}
        {snapshot.aiError && (
          <div className="flex flex-col gap-1.5 rounded-md border border-rose-500/50 bg-rose-950/40 p-2.5 text-rose-200">
            <div className="flex items-center justify-between gap-1.5 font-semibold text-rose-300">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>API Error</span>
              </span>
              {snapshot.retryBackoffMs > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                  {language === 'zh'
                    ? `退避 ${(snapshot.retryBackoffMs / 1000).toFixed(0)}s`
                    : `Backoff ${(snapshot.retryBackoffMs / 1000).toFixed(0)}s`}
                </span>
              )}
            </div>
            <p className="break-words text-[11px] text-rose-200/90">{snapshot.aiError}</p>
            {aiBackendMode === 'GEMINI' && (
              <button
                type="button"
                onClick={onSwitchToMock}
                className="self-start rounded bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
              >
                {language === 'zh' ? '切換至離線 Mock AI 繼續體驗' : 'Switch to Offline Mock AI'}
              </button>
            )}
          </div>
        )}

        {/* Commander Input Bar */}
        <form onSubmit={handleSubmitCommand} className="space-y-2">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={commandDraft}
              onChange={(e) => setCommandDraft(e.target.value)}
              placeholder={t.commanderInputPlaceholder}
              className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              className="flex shrink-0 items-center gap-1 rounded-md bg-cyan-500/20 px-2.5 py-1.5 font-medium text-cyan-300 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/30"
            >
              <Send className="h-3 w-3" />
              {t.issueOrder}
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {TACTICAL_TEMPLATES[language].map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setCommandDraft(tpl.command);
                  onIssueCommand(tpl.command);
                }}
                className="rounded border border-slate-800 bg-slate-900/80 px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </form>

        {/* Collapsible System Prompt Editor */}
        <div className="rounded-md border border-slate-800 bg-slate-900/50">
          <button
            type="button"
            onClick={() => setPromptEditorOpen((v) => !v)}
            className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[11px] font-medium text-slate-300 hover:text-white"
          >
            <span className="flex items-center gap-1.5">
              <Settings2 className="h-3.5 w-3.5 text-amber-400" />
              {t.promptEditorToggle}
              {isPromptModified && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                  {t.promptModified}
                </span>
              )}
            </span>
            {promptEditorOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>

          {promptEditorOpen && (
            <div className="space-y-2 border-t border-slate-800 p-2.5">
              <textarea
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                rows={9}
                className="w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-200 outline-none focus:border-cyan-500"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleResetPrompt}
                  className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  {t.resetPrompt}
                </button>
                <button
                  type="button"
                  onClick={handleApplyPrompt}
                  className="flex items-center gap-1 rounded bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Check className="h-3 w-3" />
                  {promptSavedFlash ? 'OK!' : t.applyPrompt}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Live AI Reasoning */}
        <section className="space-y-2 rounded-md border border-slate-800 bg-slate-900/60 p-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-200">
              <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              {t.liveReasoning}
            </span>
            {decision && (
              <span className="font-mono text-[10px] text-slate-400">
                {decision.modelUsed ?? decision.source} • {decision.latencyMs ?? 0}ms
              </span>
            )}
          </div>

          {decision?.fallbackNote && (
            <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-[10px] text-amber-200">
              ⚡ {decision.fallbackNote}
            </div>
          )}

          {snapshot.isAiThinking && (
            <div className="animate-pulse rounded border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 font-mono text-[11px] text-indigo-300">
              &gt; {t.thinking}
            </div>
          )}

          {decision ? (
            <div className="space-y-2 text-[11px] leading-relaxed">
              <div className="rounded border border-slate-800 bg-slate-950/80 p-2">
                <div className="mb-0.5 font-mono text-[10px] uppercase text-slate-500">
                  {t.situationLabel}
                </div>
                <p className="text-slate-200">{decision.situationAssessment}</p>
              </div>
              <div className="rounded border border-cyan-900/50 bg-cyan-950/20 p-2">
                <div className="mb-0.5 font-mono text-[10px] uppercase text-cyan-400/80">
                  {t.intentLabel}
                </div>
                <p className="text-cyan-100">{decision.tacticalIntent}</p>
              </div>

              {decision.replanTriggers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[10px] text-slate-500">{t.triggersLabel}:</span>
                  {decision.replanTriggers.map((trig, i) => (
                    <span
                      key={i}
                      className="rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-400"
                    >
                      {trig}
                    </span>
                  ))}
                </div>
              )}

              {decision.rawAsciiSnapshot && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAscii((v) => !v)}
                    className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-cyan-300"
                  >
                    <Code2 className="h-3 w-3" />
                    {t.viewAscii}
                  </button>
                  {showAscii && (
                    <pre className="mt-1 overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] leading-tight text-slate-300">
                      {decision.rawAsciiSnapshot}
                    </pre>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="rounded border border-dashed border-slate-800 p-3 text-center text-[11px] text-slate-500">
              {t.idlePromptHint}
            </p>
          )}
        </section>

        {/* Active Squad Orders */}
        <section className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-300">
            <ListChecks className="h-3.5 w-3.5 text-cyan-400" />
            {t.squadOrders}
          </div>

          {decision && decision.orders.length > 0 ? (
            <div className="space-y-1.5">
              {decision.orders.map((order) => {
                const isHovered = hoveredUnitId === order.unitId;
                return (
                  <div
                    key={order.unitId}
                    onMouseEnter={() => onHoverUnit(order.unitId)}
                    onMouseLeave={() => onHoverUnit(null)}
                    className={`rounded-md border p-2 transition ${
                      isHovered
                        ? 'border-cyan-400 bg-cyan-950/30'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                          {order.unitId}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            ACTION_BADGE_CLASS[order.action]
                          }`}
                        >
                          {t.actionNames[order.action]}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {order.targetUnit ? `→ ${order.targetUnit} ` : ''}
                        {order.targetPos ? `(${order.targetPos.x},${order.targetPos.y})` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-300">{order.reason}</p>
                    {order.adjustedNote && (
                      <p className="mt-1 font-mono text-[10px] text-amber-300">
                        * {order.adjustedNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Decision Timeline */}
        <div className="rounded-md border border-slate-800 bg-slate-900/40">
          <button
            type="button"
            onClick={() => setTimelineOpen((v) => !v)}
            className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
          >
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              {t.decisionTimeline} ({snapshot.decisionHistory.length})
            </span>
            {timelineOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          {timelineOpen && (
            <div className="max-h-48 space-y-1.5 overflow-y-auto border-t border-slate-800 p-2">
              {snapshot.decisionHistory.map((d) => (
                <div key={d.id} className="rounded border border-slate-800/80 bg-slate-950/70 p-1.5 text-[10px]">
                  <div className="flex justify-between font-mono text-slate-500">
                    <span>
                      {t.turnLabel} {d.turn} [{d.source}]
                    </span>
                    <span>{d.latencyMs ?? 0}ms</span>
                  </div>
                  <div className="mt-0.5 text-slate-300">{d.tacticalIntent}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Combat Log */}
        <div className="rounded-md border border-slate-800 bg-slate-900/40">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
          >
            <span>
              {t.combatLog} ({snapshot.combatLog.length})
            </span>
            {logOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          {logOpen && (
            <div className="max-h-36 space-y-1 overflow-y-auto border-t border-slate-800 p-2 font-mono text-[10px]">
              {snapshot.combatLog.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === 'VICTORY'
                      ? 'text-yellow-300'
                      : entry.level === 'WARN'
                        ? 'text-rose-300'
                        : entry.level === 'COMBAT'
                          ? 'text-orange-300'
                          : entry.level === 'AI'
                            ? 'text-cyan-300'
                            : 'text-slate-400'
                  }
                >
                  [{entry.turn}] {entry.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
