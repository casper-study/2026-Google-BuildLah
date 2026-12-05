import {
  CommanderDecision,
  FactionController,
  FactionPerceptionSnapshot,
  GeminiModelId,
} from '../../types/simulation';
import { RawCommanderPayload, validateDecision } from '../validator';

export interface GeminiControllerConfig {
  apiKey: string;
  useServerKey?: boolean;
  model: GeminiModelId;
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
    const isDeepReasoningModel =
      this.config.model === 'gemini-4-carbon' ||
      this.config.model === 'gemini-4-argon' ||
      this.config.model === 'gemini-2.5-pro';
    const timeoutMs = this.config.timeoutMs ?? (isDeepReasoningModel ? 35000 : 20000);

    const abortController = new AbortController();
    const timer = setTimeout(() => abortController.abort(), timeoutMs);

    let parsed: RawCommanderPayload;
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
          systemPrompt: this.config.systemPrompt,
          userMessage,
        }),
        signal: abortController.signal,
      });

      const payload = (await response.json()) as { decision?: RawCommanderPayload; error?: string };
      if (!response.ok || !payload.decision) {
        throw new Error(payload.error || `Gemini API request failed (HTTP ${response.status})`);
      }
      parsed = payload.decision;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Gemini request timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    const latencyMs = Math.round(performance.now() - start);

    return validateDecision({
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
  }

  private buildPromptPayload(snapshot: FactionPerceptionSnapshot): string {
    const structuredSummary = {
      turn: snapshot.turn,
      elapsed_seconds: snapshot.elapsedSeconds,
      grid_size: { width: snapshot.gridWidth, height: snapshot.gridHeight },
      commander_directive: snapshot.userCommand || 'Achieve mission objectives and eliminate hostile threats.',
      objectives: snapshot.objectives,
      friendly_squad: snapshot.friendlyUnits,
      known_enemies: snapshot.knownEnemies,
      previous_intent: snapshot.previousDecision?.tacticalIntent ?? null,
    };

    return [
      '=== TACTICAL GRID ASCII MAP ===',
      snapshot.asciiMap,
      '',
      '=== STRUCTURED BATTLEFIELD STATE (JSON) ===',
      JSON.stringify(structuredSummary, null, 2),
      '',
      snapshot.language === 'zh'
        ? '請根據以上地圖與戰況，以繁體中文輸出戰情判讀與戰術構想，並為每位存活友軍指派合法座標的動作指令。'
        : 'Analyze the grid and state above, then output concise English tactical reasoning and legal coordinate orders for every surviving friendly unit.',
    ].join('\n');
  }
}
