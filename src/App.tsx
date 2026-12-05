import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiBackendMode,
  EditorBrush,
  EngineSnapshot,
  GeminiModelId,
  Language,
  SimulationMode,
} from './types/simulation';
import { SimulationEngine } from './engine/simulationEngine';
import { getDefaultSystemPrompt } from './i18n';
import { TopBar } from './components/TopBar';
import { MapEditorPalette } from './components/MapEditorPalette';
import { TacticalCanvas } from './components/TacticalCanvas';
import { AiBrainPanel } from './components/AiBrainPanel';
import { ApiKeyModal } from './components/ApiKeyModal';

export function App() {
  const engineRef = useRef<SimulationEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new SimulationEngine('');
  }

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() => engineRef.current!.getSnapshot());
  const [language, setLanguage] = useState<Language>('zh');
  const [aiBackendMode, setAiBackendMode] = useState<AiBackendMode>('MOCK');
  const [geminiModel, setGeminiModel] = useState<GeminiModelId>('gemini-4-hydrogen');
  const [apiKey, setApiKey] = useState<string>('');
  const [serverKeyReady, setServerKeyReady] = useState<boolean>(false);
  const [systemPrompt, setSystemPrompt] = useState<string>(() => getDefaultSystemPrompt('zh'));
  const [apiModalOpen, setApiModalOpen] = useState(false);

  const [brush, setBrush] = useState<EditorBrush>({ kind: 'TILE', tile: 'HALF_COVER' });
  const [showOverlays, setShowOverlays] = useState(true);
  const [showVisionHover, setShowVisionHover] = useState(true);
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null);

  const syncSnapshot = useCallback(() => {
    if (engineRef.current) {
      setSnapshot(engineRef.current.getSnapshot());
    }
  }, []);

  // Query server runtime configuration (stateless check for GEMINI_API_KEY env var)
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { serverKeyConfigured?: boolean } | null) => {
        if (cancelled || !data) return;
        if (data.serverKeyConfigured) {
          setServerKeyReady(true);
          setAiBackendMode('GEMINI');
          engineRef.current?.setAiConfig({
            backendMode: 'GEMINI',
            serverKeyConfigured: true,
          });
          syncSnapshot();
        }
      })
      .catch(() => {
        // Offline/fallback mode remains active when /api/config is unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [syncSnapshot]);

  // Poll UI snapshot at 10Hz so Real-Time fast loop never causes 60FPS React re-renders
  useEffect(() => {
    const timer = window.setInterval(() => {
      syncSnapshot();
    }, 100);
    return () => window.clearInterval(timer);
  }, [syncSnapshot]);

  // Turn-Based Auto Run loop (with exponential backoff on transient AI errors)
  useEffect(() => {
    if (snapshot.mode !== 'TURN_BASED' || snapshot.status !== 'RUNNING') return;
    if (snapshot.isAiThinking || snapshot.turnAnimating) return;

    const delayMs = snapshot.retryBackoffMs > 0 ? snapshot.retryBackoffMs : 350;
    const handle = window.setTimeout(() => {
      const engine = engineRef.current;
      if (engine && engine.mode === 'TURN_BASED' && engine.status === 'RUNNING') {
        void engine.stepTurn().then(syncSnapshot);
      }
    }, delayMs);

    return () => window.clearTimeout(handle);
  }, [
    snapshot.mode,
    snapshot.status,
    snapshot.isAiThinking,
    snapshot.turnAnimating,
    snapshot.turn,
    snapshot.retryBackoffMs,
    snapshot.consecutiveAiFailures,
    syncSnapshot,
  ]);

  const handleToggleLanguage = () => {
    const nextLang: Language = language === 'zh' ? 'en' : 'zh';
    const prevDefault = getDefaultSystemPrompt(language);
    const nextPrompt =
      systemPrompt.trim() === prevDefault.trim() ? getDefaultSystemPrompt(nextLang) : systemPrompt;

    setLanguage(nextLang);
    setSystemPrompt(nextPrompt);
    engineRef.current?.setAiConfig({ language: nextLang, systemPrompt: nextPrompt });
    syncSnapshot();
  };

  const handleChangeMode = (mode: SimulationMode) => {
    engineRef.current?.setMode(mode);
    syncSnapshot();
  };

  const handleStepTurn = () => {
    void engineRef.current?.stepTurn().then(syncSnapshot);
    syncSnapshot();
  };

  const handleTogglePlayPause = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.status === 'RUNNING') {
      engine.status = 'PAUSED';
    } else {
      engine.status = 'RUNNING';
      if (engine.mode === 'TURN_BASED' && !engine.isAiThinking && !engine.turnAnimating) {
        void engine.stepTurn().then(syncSnapshot);
      }
    }
    syncSnapshot();
  };

  const handleReset = () => {
    engineRef.current?.resetScenario();
    syncSnapshot();
  };

  const handleSelectPreset = (presetId: string) => {
    engineRef.current?.loadPreset(presetId);
    syncSnapshot();
  };

  const handleChangeAiBackend = (mode: AiBackendMode) => {
    if (mode === 'GEMINI' && !serverKeyReady && !apiKey.trim()) {
      setApiModalOpen(true);
      return;
    }
    setAiBackendMode(mode);
    engineRef.current?.setAiConfig({ backendMode: mode });
    syncSnapshot();
  };

  const handleSaveApiKey = (key: string) => {
    setApiKey(key);
    const nextBackend: AiBackendMode = key || serverKeyReady ? 'GEMINI' : 'MOCK';
    setAiBackendMode(nextBackend);
    engineRef.current?.setAiConfig({
      apiKey: key,
      serverKeyConfigured: serverKeyReady,
      backendMode: nextBackend,
    });
    syncSnapshot();
  };

  const handleChangeGeminiModel = (model: GeminiModelId) => {
    setGeminiModel(model);
    engineRef.current?.setAiConfig({ model });
  };

  const handleApplySystemPrompt = (prompt: string) => {
    setSystemPrompt(prompt);
    engineRef.current?.setAiConfig({ systemPrompt: prompt });
  };

  const handleIssueCommand = (cmd: string) => {
    engineRef.current?.issueUserCommand(cmd);
    syncSnapshot();
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      <TopBar
        language={language}
        onToggleLanguage={handleToggleLanguage}
        mode={snapshot.mode}
        onChangeMode={handleChangeMode}
        status={snapshot.status}
        speedMultiplier={snapshot.speedMultiplier}
        onChangeSpeed={(spd) => {
          engineRef.current?.setSpeed(spd);
          syncSnapshot();
        }}
        isAiThinking={snapshot.isAiThinking}
        turnAnimating={snapshot.turnAnimating}
        onStepTurn={handleStepTurn}
        onTogglePlayPause={handleTogglePlayPause}
        onReset={handleReset}
        activePresetId={snapshot.activePresetId}
        onSelectPreset={handleSelectPreset}
        aiBackendMode={aiBackendMode}
        onChangeAiBackend={handleChangeAiBackend}
        hasApiKey={serverKeyReady || Boolean(apiKey.trim())}
        onOpenApiKeyModal={() => setApiModalOpen(true)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <MapEditorPalette
          language={language}
          brush={brush}
          onSelectBrush={setBrush}
          showOverlays={showOverlays}
          onToggleOverlays={() => setShowOverlays((v) => !v)}
          showVisionHover={showVisionHover}
          onToggleVisionHover={() => setShowVisionHover((v) => !v)}
          onClearTerrain={() => {
            engineRef.current?.clearTerrain();
            syncSnapshot();
          }}
          onClearUnits={() => {
            engineRef.current?.clearUnits();
            syncSnapshot();
          }}
        />

        <TacticalCanvas
          engineRef={engineRef as React.MutableRefObject<SimulationEngine>}
          snapshot={snapshot}
          language={language}
          brush={brush}
          showOverlays={showOverlays}
          showVisionHover={showVisionHover}
          hoveredUnitId={hoveredUnitId}
          onHoverUnit={setHoveredUnitId}
          onEngineMutated={syncSnapshot}
          onReset={handleReset}
        />

        <AiBrainPanel
          language={language}
          snapshot={snapshot}
          aiBackendMode={aiBackendMode}
          geminiModel={geminiModel}
          onChangeGeminiModel={handleChangeGeminiModel}
          onSwitchToMock={() => handleChangeAiBackend('MOCK')}
          systemPrompt={systemPrompt}
          onApplySystemPrompt={handleApplySystemPrompt}
          onIssueCommand={handleIssueCommand}
          hoveredUnitId={hoveredUnitId}
          onHoverUnit={setHoveredUnitId}
        />
      </div>

      <ApiKeyModal
        isOpen={apiModalOpen}
        language={language}
        currentKey={apiKey}
        serverKeyReady={serverKeyReady}
        onClose={() => setApiModalOpen(false)}
        onSaveKey={handleSaveApiKey}
        onUseMock={() => handleChangeAiBackend('MOCK')}
      />
    </div>
  );
}

export default App;
