import { GoogleGenAI, Type } from '@google/genai';
import {
  CommanderDecision,
  FactionController,
  FactionPerceptionSnapshot,
  GeminiModelId,
} from '../../types/simulation';
import { RawCommanderPayload, validateDecision } from '../validator';

const ORDER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    situation_assessment: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence assessment of terrain, LoS, cover, and enemy positions.',
    },
    tactical_intent: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence squad tactical plan coordinating unit roles.',
    },
    orders: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          unit_id: { type: Type.STRING },
          action: {
            type: Type.STRING,
            enum: ['MOVE_TO', 'TAKE_COVER', 'ENGAGE', 'SUPPRESS', 'FLANK', 'HOLD_AND_OVERWATCH'],
          },
          target_unit: {
            type: Type.STRING,
            description: 'Enemy unit ID (e.g., E1) or empty string if none.',
          },
          target_x: { type: Type.INTEGER },
          target_y: { type: Type.INTEGER },
          reason: { type: Type.STRING },
        },
        required: ['unit_id', 'action', 'target_x', 'target_y', 'reason'],
      },
    },
    replan_triggers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['situation_assessment', 'tactical_intent', 'orders', 'replan_triggers'],
};

export interface GeminiControllerConfig {
  apiKey: string;
  model: GeminiModelId;
  systemPrompt: string;
  timeoutMs?: number;
}

export class GeminiCommanderController implements FactionController {
  public readonly faction;
  public readonly mode = 'LLM_COMMANDER' as const;
  private config: GeminiControllerConfig;
  private client: GoogleGenAI | null = null;
  private lastKey = '';

  constructor(faction: 'BLUE' | 'RED', config: GeminiControllerConfig) {
    this.faction = faction;
    this.config = config;
  }

  public updateConfig(next: Partial<GeminiControllerConfig>): void {
    this.config = { ...this.config, ...next };
  }

  private getClient(): GoogleGenAI {
    const key = this.config.apiKey.trim();
    if (!key) {
      throw new Error('Missing Gemini API Key');
    }
    if (!this.client || this.lastKey !== key) {
      this.client = new GoogleGenAI({ apiKey: key });
      this.lastKey = key;
    }
    return this.client;
  }

  public async decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision> {
    const start = performance.now();
    const ai = this.getClient();

    const userMessage = this.buildPromptPayload(snapshot);
    const isDeepReasoningModel =
      this.config.model === 'gemini-4-carbon' ||
      this.config.model === 'gemini-4-argon' ||
      this.config.model === 'gemini-2.5-pro';
    const timeoutMs = this.config.timeoutMs ?? (isDeepReasoningModel ? 35000 : 20000);

    const apiCall = ai.models.generateContent({
      model: this.config.model,
      contents: userMessage,
      config: {
        systemInstruction: this.config.systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: ORDER_SCHEMA,
        temperature: 0.25,
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Gemini request timed out after ${timeoutMs}ms`)), timeoutMs)
    );

    const response = await Promise.race([apiCall, timeoutPromise]);
    const text = response.text;
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }

    const parsed = JSON.parse(text) as RawCommanderPayload;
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
