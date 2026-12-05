import {
  CommanderDecision,
  FactionController,
  FactionPerceptionSnapshot,
  GeminiModelId,
  SimulationMode,
} from '../../types/simulation';
import { RawCommanderPayload, validateDecision } from '../validator';

export interface GeminiControllerConfig {
  apiKey: string;
  useServerKey?: boolean;
  model: GeminiModelId;
  simulationMode?: SimulationMode;
  systemPrompt: string;
  timeoutMs?: number;
}

export class GeminiCommanderController implements FactionController {
  public readonly faction;
  public readonly mode = 'LLM_COMMANDER' as const;
  private config: GeminiControllerConfig;

  constructor(faction: 'BLUE' | 'RED', config: GeminiControllerConfig) {
    this.faction = faction;
    this.config = config;
  }

  public updateConfig(next: Partial<GeminiControllerConfig>): void {
    this.config = { ...this.config, ...next };
  }

  public async decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision> {
    const start = performance.now();
    const trimmedKey = this.config.apiKey.trim();

    if (!this.config.useServerKey && !trimmedKey) {
      throw new Error('Missing Gemini API Key (set GEMINI_API_KEY on server or enter a session key).');
    }

    const userMessage = this.buildPromptPayload(snapshot);
    const simMode = this.config.simulationMode ?? 'TURN_BASED';
    const isDeepReasoningModel =
      this.config.model === 'gemini-4-carbon' || this.config.model === 'gemini-4-argon';
    const defaultTimeout =
      simMode === 'REAL_TIME' ? 20000 : isDeepReasoningModel ? 60000 : 45000;
    const timeoutMs = this.config.timeoutMs ?? defaultTimeout;

    const abortController = new AbortController();
    const timer = setTimeout(() => abortController.abort(), timeoutMs);

    let parsed: RawCommanderPayload;
    let modelUsed: string = this.config.model;
    let fallbackFrom: string | null = null;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (trimmedKey) {
        headers['x-gemini-api-key'] = trimmedKey;
      }

      const response = await fetch('/api/tactical-decide', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: this.config.model,
          mode: simMode,
          systemPrompt: this.config.systemPrompt,
          userMessage,
        }),
        signal: abortController.signal,
      });

      const payload = (await response.json()) as {
        decision?: RawCommanderPayload;
        modelUsed?: string;
        fallbackFrom?: string | null;
        error?: string;
      };
      if (!response.ok || !payload.decision) {
        throw new Error(payload.error || `Gemini API request failed (HTTP ${response.status})`);
      }
      parsed = payload.decision;
      if (payload.modelUsed) modelUsed = payload.modelUsed;
      fallbackFrom = payload.fallbackFrom ?? null;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Gemini request timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    const latencyMs = Math.round(performance.now() - start);

    const validated = validateDecision({
      raw: parsed,
      grid: snapshot.grid,
      units: snapshot.friendlyUnits
        .map((u) => ({
          id: u.id,
          faction: snapshot.faction,
          role: u.role,
          pos: u.pos,
          renderPos: u.pos,
          facing: 0,
          hp: u.hp,
          maxHp: u.maxHp,
          suppression: u.suppressed ? 0.5 : 0,
          fireCooldown: 0,
          path: [],
          currentOrder: null,
          alertState: 'ENGAGED' as const,
          inCover: u.inCover,
        }))
        .concat(
          snapshot.knownEnemies.map((e) => ({
            id: e.id,
            faction: snapshot.faction === 'BLUE' ? ('RED' as const) : ('BLUE' as const),
            role: e.role,
            pos: e.pos,
            renderPos: e.pos,
            facing: 0,
            hp: e.hp,
            maxHp: e.maxHp,
            suppression: 0,
            fireCooldown: 0,
            path: [],
            currentOrder: null,
            alertState: 'ENGAGED' as const,
            inCover: e.inCover,
          }))
        ),
      faction: snapshot.faction,
      turn: snapshot.turn,
      source: 'GEMINI',
      language: snapshot.language,
      latencyMs,
      rawAsciiSnapshot: snapshot.asciiMap,
    });

    validated.modelUsed = modelUsed;
    if (fallbackFrom) {
      validated.fallbackNote =
        snapshot.language === 'zh'
          ? `${fallbackFrom} 擁擠或逾時，已自動降級至 ${modelUsed}`
          : `${fallbackFrom} congested/timed out; fell back to ${modelUsed}`;
    }

    return validated;
  }

  private buildPromptPayload(snapshot: FactionPerceptionSnapshot): string {
    const structuredSummary = {
      turn: snapshot.turn,
      t: snapshot.elapsedSeconds,
      grid: [snapshot.gridWidth, snapshot.gridHeight],
      directive: snapshot.userCommand || 'Achieve mission objectives and eliminate hostile threats.',
      objectives: snapshot.objectives,
      squad: snapshot.friendlyUnits,
      enemies: snapshot.knownEnemies,
      prev_intent: snapshot.previousDecision?.tacticalIntent ?? null,
    };

    return [
      '=== GRID ===',
      snapshot.asciiMap,
      '=== STATE JSON ===',
      JSON.stringify(structuredSummary),
      snapshot.language === 'zh'
        ? '請以繁體中文輸出簡短戰情判讀與構想，並為每位存活友軍指派合法座標指令。'
        : 'Output concise English reasoning and legal coordinate orders for every surviving friendly unit.',
    ].join('\n');
  }
}
