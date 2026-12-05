export type TileType = 'EMPTY' | 'WALL' | 'HALF_COVER' | 'DIFFICULT' | 'OBJECTIVE';

export type Faction = 'BLUE' | 'RED';

export type UnitRole = 'ASSAULT' | 'SNIPER' | 'HEAVY';

export type ActionType =
  | 'MOVE_TO'
  | 'TAKE_COVER'
  | 'ENGAGE'
  | 'SUPPRESS'
  | 'FLANK'
  | 'HOLD_AND_OVERWATCH';

export type SimulationMode = 'TURN_BASED' | 'REAL_TIME';

export type SimulationStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'BLUE_WIN' | 'RED_WIN';

export type AiBackendMode = 'GEMINI' | 'MOCK';

export type GeminiModelId =
  | 'gemini-4-live'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-argon'
  | 'gemini-4-carbon';

export type Language = 'zh' | 'en';

export type CoverLevel = 'NONE' | 'CORNER_COVER' | 'HALF_COVER';

export interface GridPos {
  x: number;
  y: number;
}

export interface UnitOrder {
  unitId: string;
  action: ActionType;
  targetUnit?: string | null;
  targetPos?: GridPos | null;
  reason: string;
  adjustedNote?: string;
}

export interface CommanderDecision {
  id: string;
  timestamp: number;
  turn: number;
  situationAssessment: string;
  tacticalIntent: string;
  orders: UnitOrder[];
  replanTriggers: string[];
  latencyMs?: number;
  source: 'GEMINI' | 'MOCK' | 'FSM';
  modelUsed?: string;
  fallbackNote?: string;
  rawAsciiSnapshot?: string;
}

export interface UnitState {
  id: string;
  faction: Faction;
  role: UnitRole;
  pos: GridPos;
  renderPos: { x: number; y: number };
  facing: number;
  hp: number;
  maxHp: number;
  suppression: number; // 0..1; > 0.35 indicates suppressed
  fireCooldown: number;
  path: GridPos[];
  currentOrder: UnitOrder | null;
  alertState: 'IDLE' | 'SUSPICIOUS' | 'ENGAGED';
  inCover: boolean;
  lastDamageTurn?: number;
  shotsFired?: number;
}

export interface CombatEffect {
  id: string;
  kind: 'TRACER' | 'RING' | 'POPUP';
  from: { x: number; y: number };
  to?: { x: number; y: number };
  color: string;
  ttl: number;
  maxTtl: number;
  isSuppression?: boolean;
  text?: string;
}

export interface CombatLogEntry {
  id: string;
  timestamp: number;
  turn: number;
  text: string;
  level: 'INFO' | 'COMBAT' | 'AI' | 'WARN' | 'VICTORY';
}

export interface VisibleEnemyInfo {
  id: string;
  role: UnitRole;
  pos: GridPos;
  hp: number;
  maxHp: number;
  distance: number;
  inCover: boolean;
  coverFromMe: CoverLevel;
}

export interface FriendlyUnitSummary {
  id: string;
  role: UnitRole;
  pos: GridPos;
  hp: number;
  maxHp: number;
  suppressed: boolean;
  inCover: boolean;
  currentAction: ActionType | null;
  visibleEnemies: VisibleEnemyInfo[];
  nearbyCoverTiles: GridPos[];
}

export interface KnownEnemySummary {
  id: string;
  role: UnitRole;
  pos: GridPos;
  hp: number;
  maxHp: number;
  inCover: boolean;
  visibleToAnyAlly: boolean;
  minDistanceToSquad: number;
}

export interface FactionPerceptionSnapshot {
  faction: Faction;
  turn: number;
  elapsedSeconds: number;
  gridWidth: number;
  gridHeight: number;
  grid: TileType[][];
  asciiMap: string;
  friendlyUnits: FriendlyUnitSummary[];
  knownEnemies: KnownEnemySummary[];
  objectives: GridPos[];
  userCommand: string;
  language: Language;
  previousDecision: CommanderDecision | null;
}

export interface FactionController {
  faction: Faction;
  mode: 'LLM_COMMANDER' | 'FSM';
  decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision>;
}

export type EditorBrush =
  | { kind: 'TILE'; tile: TileType }
  | { kind: 'UNIT'; faction: Faction; role: UnitRole }
  | { kind: 'ERASE' };

export interface EngineSnapshot {
  width: number;
  height: number;
  grid: TileType[][];
  units: UnitState[];
  mode: SimulationMode;
  status: SimulationStatus;
  turn: number;
  elapsedSeconds: number;
  speedMultiplier: 0.5 | 1 | 2;
  objectiveHoldSeconds: number;
  objectiveHoldTargetSeconds: number;
  isAiThinking: boolean;
  aiError: string | null;
  retryBackoffMs: number;
  consecutiveAiFailures: number;
  userCommand: string;
  latestDecision: CommanderDecision | null;
  decisionHistory: CommanderDecision[];
  combatLog: CombatLogEntry[];
  activePresetId: string;
  turnAnimating: boolean;
}
