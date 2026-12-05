import {
  AiBackendMode,
  CombatEffect,
  CombatLogEntry,
  CommanderDecision,
  EngineSnapshot,
  Faction,
  FactionController,
  GeminiModelId,
  GridPos,
  Language,
  SimulationMode,
  SimulationStatus,
  TileType,
  UnitOrder,
  UnitRole,
  UnitState,
} from '../types/simulation';
import { getDefaultSystemPrompt } from '../i18n';
import {
  cloneGrid,
  distanceBetween,
  evaluateCoverAgainst,
  findObjectives,
  hasLineOfSight,
  inBounds,
  isAdjacentToAnyCover,
  isWalkable,
  posKey,
} from './grid';
import { findPathAStar } from './pathfinding';
import { PRESET_SCENARIOS } from './presets';
import { buildPerceptionSnapshot } from './spatialEncoder';
import { ROLE_STATS } from './units';
import { FsmTacticalController } from './controllers/fsmController';
import { MockTacticalController } from './controllers/mockCommanderController';
import { GeminiCommanderController } from './controllers/geminiController';

export class SimulationEngine {
  public width = 16;
  public height = 12;
  public grid: TileType[][] = [];
  public units: UnitState[] = [];
  public effects: CombatEffect[] = [];

  public mode: SimulationMode = 'TURN_BASED';
  public status: SimulationStatus = 'IDLE';
  public turn = 0;
  public elapsedSeconds = 0;
  public speedMultiplier: 0.5 | 1 | 2 = 1;
  public objectiveHoldSeconds = 0;
  public readonly objectiveHoldTargetSeconds = 4.0;

  public language: Language = 'zh';
  public aiBackendMode: AiBackendMode = 'MOCK';
  public geminiModel: GeminiModelId = 'gemini-4-hydrogen';
  public apiKey = '';
  public serverKeyConfigured = false;
  public systemPrompt = getDefaultSystemPrompt('zh');
  public userCommand = '';

  public isAiThinking = false;
  public aiError: string | null = null;
  public consecutiveAiFailures = 0;
  public retryBackoffMs = 0;
  public latestDecision: CommanderDecision | null = null;
  public decisionHistory: CommanderDecision[] = [];
  public combatLog: CombatLogEntry[] = [];
  public activePresetId = 'crossroad_ambush';

  // Turn-based animation state
  public turnAnimating = false;
  private turnAnimRemaining = 0;
  private turnQueuedFire = false;

  // Dual-loop scheduling state
  private lastBlueAiCallTime = -999;
  private lastRedFsmCallTime = -999;
  private realTimeNextAllowedAiTime = 0;
  private urgentReplan = false;
  private terrainDirtyAt: number | null = null;
  private lastKnownBlueCount = 0;
  private lastKnownRedCount = 0;
  private lastVisibleEnemyIds = new Set<string>();

  // Faction Controllers (clean abstraction for future AI vs. AI)
  private mockBlueController = new MockTacticalController('BLUE');
  private geminiBlueController: GeminiCommanderController;
  private redController: FactionController = new FsmTacticalController('RED');

  constructor(initialApiKey = '') {
    this.apiKey = initialApiKey;
    this.geminiBlueController = new GeminiCommanderController('BLUE', {
      apiKey: initialApiKey,
      useServerKey: this.serverKeyConfigured,
      model: this.geminiModel,
      simulationMode: this.mode,
      systemPrompt: this.systemPrompt,
    });
    if (initialApiKey.trim()) {
      this.aiBackendMode = 'GEMINI';
    }
    this.loadPreset('crossroad_ambush');
  }

  public getBlueController(): FactionController {
    return this.aiBackendMode === 'GEMINI' ? this.geminiBlueController : this.mockBlueController;
  }

  public setAiConfig(params: {
    backendMode?: AiBackendMode;
    apiKey?: string;
    serverKeyConfigured?: boolean;
    model?: GeminiModelId;
    systemPrompt?: string;
    language?: Language;
  }): void {
    if (params.backendMode !== undefined) this.aiBackendMode = params.backendMode;
    if (params.apiKey !== undefined) this.apiKey = params.apiKey;
    if (params.serverKeyConfigured !== undefined) this.serverKeyConfigured = params.serverKeyConfigured;
    if (params.model !== undefined) this.geminiModel = params.model;
    if (params.systemPrompt !== undefined) this.systemPrompt = params.systemPrompt;
    if (params.language !== undefined) this.language = params.language;

    this.geminiBlueController.updateConfig({
      apiKey: this.apiKey,
      useServerKey: this.serverKeyConfigured,
      model: this.geminiModel,
      simulationMode: this.mode,
      systemPrompt: this.systemPrompt,
    });
    this.aiError = null;
    this.consecutiveAiFailures = 0;
    this.retryBackoffMs = 0;
    this.realTimeNextAllowedAiTime = 0;
  }

  public loadPreset(presetId: string): void {
    const preset = PRESET_SCENARIOS.find((p) => p.id === presetId) ?? PRESET_SCENARIOS[0];
    this.activePresetId = preset.id;
    const built = preset.build();
    this.grid = cloneGrid(built.grid);
    this.height = this.grid.length;
    this.width = this.grid[0]?.length ?? 16;
    this.units = built.units;
    this.userCommand = preset.defaultCommand[this.language];
    this.resetRuntimeState();
    this.addLog(
      this.language === 'zh'
        ? `已載入戰場劇本：${preset.name.zh}`
        : `Loaded scenario: ${preset.name.en}`,
      'INFO'
    );
  }

  public resetScenario(): void {
    const currentCmd = this.userCommand;
    this.loadPreset(this.activePresetId);
    if (currentCmd.trim()) {
      this.userCommand = currentCmd;
    }
  }

  private resetRuntimeState(): void {
    this.status = 'IDLE';
    this.turn = 0;
    this.elapsedSeconds = 0;
    this.objectiveHoldSeconds = 0;
    this.effects = [];
    this.isAiThinking = false;
    this.aiError = null;
    this.consecutiveAiFailures = 0;
    this.retryBackoffMs = 0;
    this.latestDecision = null;
    this.decisionHistory = [];
    this.combatLog = [];
    this.turnAnimating = false;
    this.turnAnimRemaining = 0;
    this.turnQueuedFire = false;
    this.lastBlueAiCallTime = -999;
    this.lastRedFsmCallTime = -999;
    this.realTimeNextAllowedAiTime = 0;
    this.urgentReplan = true;
    this.terrainDirtyAt = null;
    this.lastKnownBlueCount = this.units.filter((u) => u.faction === 'BLUE' && u.hp > 0).length;
    this.lastKnownRedCount = this.units.filter((u) => u.faction === 'RED' && u.hp > 0).length;
    this.lastVisibleEnemyIds = new Set();
  }

  public setMode(mode: SimulationMode): void {
    this.mode = mode;
    if (this.status === 'RUNNING') {
      this.status = 'PAUSED';
    }
    this.turnAnimating = false;
    this.consecutiveAiFailures = 0;
    this.retryBackoffMs = 0;
    this.realTimeNextAllowedAiTime = 0;
    this.geminiBlueController.updateConfig({ simulationMode: mode });
  }

  public computeBackoffMs(failures: number): number {
    return Math.min(30000, 3000 * Math.pow(2, Math.max(0, failures - 1)));
  }

  public setSpeed(speed: 0.5 | 1 | 2): void {
    this.speedMultiplier = speed;
  }

  public setTile(pos: GridPos, tile: TileType): boolean {
    if (!inBounds(this.grid, pos)) return false;
    // Prevent placing solid blocks directly onto living units
    if ((tile === 'WALL' || tile === 'HALF_COVER') && this.units.some((u) => u.hp > 0 && u.pos.x === pos.x && u.pos.y === pos.y)) {
      return false;
    }
    if (this.grid[pos.y][pos.x] === tile) return false;
    this.grid[pos.y][pos.x] = tile;
    this.onTerrainOrUnitModified();
    return true;
  }

  public placeUnit(pos: GridPos, faction: Faction, role: UnitRole): boolean {
    if (!isWalkable(this.grid, pos)) return false;
    // Replace existing unit at pos if present, or refuse if occupied
    const existingIdx = this.units.findIndex((u) => u.hp > 0 && u.pos.x === pos.x && u.pos.y === pos.y);
    if (existingIdx >= 0) {
      this.units.splice(existingIdx, 1);
    }

    const prefix = faction === 'RED' ? 'E' : role === 'ASSAULT' ? 'A' : role === 'SNIPER' ? 'S' : 'H';
    let idx = 1;
    while (this.units.some((u) => u.id === `${prefix}${idx}`)) {
      idx++;
    }
    const id = `${prefix}${idx}`;
    const stats = ROLE_STATS[role];

    this.units.push({
      id,
      faction,
      role,
      pos: { ...pos },
      renderPos: { ...pos },
      facing: faction === 'BLUE' ? -Math.PI / 4 : (3 * Math.PI) / 4,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      suppression: 0,
      fireCooldown: 0,
      path: [],
      currentOrder: null,
      alertState: 'IDLE',
      inCover: isAdjacentToAnyCover(this.grid, pos),
    });

    this.onTerrainOrUnitModified();
    return true;
  }

  public eraseAt(pos: GridPos): boolean {
    if (!inBounds(this.grid, pos)) return false;
    const unitIdx = this.units.findIndex((u) => u.hp > 0 && u.pos.x === pos.x && u.pos.y === pos.y);
    if (unitIdx >= 0) {
      this.units.splice(unitIdx, 1);
      this.onTerrainOrUnitModified();
      return true;
    }
    if (this.grid[pos.y][pos.x] !== 'EMPTY') {
      this.grid[pos.y][pos.x] = 'EMPTY';
      this.onTerrainOrUnitModified();
      return true;
    }
    return false;
  }

  public clearTerrain(): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        this.grid[y][x] = 'EMPTY';
      }
    }
    this.onTerrainOrUnitModified();
  }

  public clearUnits(): void {
    this.units = [];
    this.latestDecision = null;
    this.onTerrainOrUnitModified();
  }

  private onTerrainOrUnitModified(): void {
    // Recompute unit cover states and re-route active A* paths immediately
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      u.inCover = isAdjacentToAnyCover(this.grid, u.pos);
      if (u.currentOrder?.targetPos) {
        const blocked = this.getBlockedKeysForUnit(u.id);
        u.path = findPathAStar(this.grid, u.pos, u.currentOrder.targetPos, blocked);
      }
    }
    this.terrainDirtyAt = this.elapsedSeconds;
    this.urgentReplan = true;
  }

  public issueUserCommand(command: string): void {
    this.userCommand = command.trim();
    this.urgentReplan = true;
    this.consecutiveAiFailures = 0;
    this.retryBackoffMs = 0;
    this.realTimeNextAllowedAiTime = 0;
    this.addLog(
      this.language === 'zh'
        ? `指揮官指令更新：「${this.userCommand}」`
        : `Commander directive updated: "${this.userCommand}"`,
      'AI'
    );
  }

  private getBlockedKeysForUnit(unitId: string): Set<string> {
    const blocked = new Set<string>();
    for (const other of this.units) {
      if (other.hp > 0 && other.id !== unitId) {
        blocked.add(posKey(other.pos));
      }
    }
    return blocked;
  }

  /**
   * Executes one discrete Turn-Based round:
   * 1) Calls BLUE AI Commander + RED FSM synchronously
   * 2) Applies orders & computes A* paths
   * 3) Queues smooth step-by-step animation + combat resolution
   */
  public async stepTurn(): Promise<void> {
    if (this.status === 'BLUE_WIN' || this.status === 'RED_WIN') return;
    if (this.isAiThinking || this.turnAnimating) return;

    this.aiError = null;
    this.isAiThinking = true;

    try {
      const blueAlive = this.units.some((u) => u.faction === 'BLUE' && u.hp > 0);
      const redAlive = this.units.some((u) => u.faction === 'RED' && u.hp > 0);
      if (!blueAlive || !redAlive) {
        this.checkWinConditions(0);
        return;
      }

      const [blueDecision, redDecision] = await Promise.all([
        this.requestFactionDecision('BLUE'),
        this.requestFactionDecision('RED'),
      ]);

      this.turn += 1;
      blueDecision.turn = this.turn;
      this.consecutiveAiFailures = 0;
      this.retryBackoffMs = 0;

      this.applyCommanderDecision('BLUE', blueDecision);
      this.applyCommanderDecision('RED', redDecision);

      // Advance Turn-Based movement immediately in logical grid, while renderPos interpolates smoothly
      this.executeTurnMovementPhase();
      this.turnAnimating = true;
      this.turnAnimRemaining = 0.55;
      this.turnQueuedFire = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.aiError = msg;
      this.consecutiveAiFailures += 1;
      const isMissingKey = msg.includes('GEMINI_API_KEY') || msg.includes('Missing Gemini API Key');

      if (isMissingKey || this.consecutiveAiFailures >= 5) {
        this.retryBackoffMs = 0;
        if (this.status === 'RUNNING') this.status = 'PAUSED';
        this.addLog(`AI Error: ${msg}`, 'WARN');
      } else {
        this.retryBackoffMs = this.computeBackoffMs(this.consecutiveAiFailures);
        const sec = (this.retryBackoffMs / 1000).toFixed(0);
        this.addLog(
          this.language === 'zh'
            ? `AI 請求失敗 (${msg})，指數退避 ${sec}s 後重試（第 ${this.consecutiveAiFailures} 次）`
            : `AI error (${msg}); retrying after ${sec}s backoff (attempt ${this.consecutiveAiFailures})`,
          'WARN'
        );
      }
    } finally {
      this.isAiThinking = false;
    }
  }

  private executeTurnMovementPhase(): void {
    // Move units up to their turnMovePoints along their A* paths without overlapping
    const claimedTiles = new Set<string>(
      this.units.filter((u) => u.hp > 0).map((u) => posKey(u.pos))
    );

    for (const unit of this.units) {
      if (unit.hp <= 0) continue;
      // Decay suppression each turn
      unit.suppression = Math.max(0, unit.suppression - 0.35);
      const stats = ROLE_STATS[unit.role];
      let budget = unit.suppression > 0.35 ? Math.max(1, stats.turnMovePoints - 2) : stats.turnMovePoints;

      while (budget > 0 && unit.path.length > 0) {
        const nextStep = unit.path[0];
        const stepKey = posKey(nextStep);
        if (!isWalkable(this.grid, nextStep) || claimedTiles.has(stepKey)) {
          break;
        }
        const moveCost = this.grid[nextStep.y][nextStep.x] === 'DIFFICULT' ? 2 : 1;
        if (moveCost > budget && budget < stats.turnMovePoints) break;

        claimedTiles.delete(posKey(unit.pos));
        unit.facing = Math.atan2(nextStep.y - unit.pos.y, nextStep.x - unit.pos.x);
        unit.pos = { ...nextStep };
        claimedTiles.add(stepKey);
        unit.path.shift();
        budget -= moveCost;
      }

      unit.inCover = isAdjacentToAnyCover(this.grid, unit.pos);
    }
  }

  private executeTurnCombatPhase(): void {
    // Resolve attacks for all living units
    const livingUnits = this.units.filter((u) => u.hp > 0);
    for (const unit of livingUnits) {
      if (unit.hp <= 0) continue;
      this.tryUnitFire(unit, true);
    }
    this.elapsedSeconds += 1.5;
    this.checkWinConditions(1.5);
  }

  /**
   * Advances animations in Turn-Based mode, or runs both Fast Loop & Slow Loop in Real-Time mode.
   */
  public tick(rawDtSeconds: number): void {
    const dt = Math.min(0.1, Math.max(0.001, rawDtSeconds));
    this.updateEffects(dt);

    if (this.mode === 'TURN_BASED') {
      // Smoothly interpolate renderPos toward pos
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        const dx = u.pos.x - u.renderPos.x;
        const dy = u.pos.y - u.renderPos.y;
        const factor = Math.min(1, dt * 10);
        u.renderPos.x += dx * factor;
        u.renderPos.y += dy * factor;
      }

      if (this.turnAnimating) {
        this.turnAnimRemaining -= dt;
        if (this.turnAnimRemaining <= 0.2 && this.turnQueuedFire) {
          this.turnQueuedFire = false;
          this.executeTurnCombatPhase();
        }
        if (this.turnAnimRemaining <= 0) {
          this.turnAnimating = false;
          for (const u of this.units) {
            u.renderPos = { ...u.pos };
          }
        }
      }
      return;
    }

    // REAL-TIME MODE
    if (this.status !== 'RUNNING') return;

    const scaledDt = dt * this.speedMultiplier;
    this.elapsedSeconds += scaledDt;

    // 1. Fast Loop: Smooth movement, cooldowns, suppression decay, firing
    this.runFastLoop(scaledDt);

    // 2. Slow Loop: Non-blocking asynchronous AI Commander + Enemy FSM updates
    this.maybeTriggerSlowLoop();

    // 3. Win/Loss evaluation
    this.checkWinConditions(scaledDt);
  }

  private runFastLoop(dt: number): void {
    const living = this.units.filter((u) => u.hp > 0);

    for (const unit of living) {
      if (unit.hp <= 0) continue;
      const stats = ROLE_STATS[unit.role];

      // Decay suppression & fire cooldown
      unit.suppression = Math.max(0, unit.suppression - dt * 0.22);
      unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);

      // Move along A* path continuously
      if (unit.path.length > 0) {
        const nextCell = unit.path[0];
        const occupiedByOther = living.some(
          (other) => other.id !== unit.id && other.hp > 0 && other.pos.x === nextCell.x && other.pos.y === nextCell.y
        );

        if (!isWalkable(this.grid, nextCell)) {
          // Re-path around newly placed obstacle
          const goal = unit.currentOrder?.targetPos ?? unit.path[unit.path.length - 1];
          unit.path = goal ? findPathAStar(this.grid, unit.pos, goal, this.getBlockedKeysForUnit(unit.id)) : [];
        } else if (!occupiedByOther) {
          const speedPenalty =
            (this.grid[unit.pos.y]?.[unit.pos.x] === 'DIFFICULT' ? 0.5 : 1.0) *
            (unit.suppression > 0.35 ? 0.55 : 1.0);
          const speed = stats.moveSpeed * speedPenalty;

          const dx = nextCell.x - unit.renderPos.x;
          const dy = nextCell.y - unit.renderPos.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 0.001) {
            unit.facing = Math.atan2(dy, dx);
          }

          if (dist <= speed * dt) {
            unit.renderPos = { x: nextCell.x, y: nextCell.y };
            unit.pos = { ...nextCell };
            unit.path.shift();
            unit.inCover = isAdjacentToAnyCover(this.grid, unit.pos);
          } else {
            unit.renderPos.x += (dx / dist) * speed * dt;
            unit.renderPos.y += (dy / dist) * speed * dt;
            // Update logical pos when crossing cell center
            const rounded = { x: Math.round(unit.renderPos.x), y: Math.round(unit.renderPos.y) };
            if (
              isWalkable(this.grid, rounded) &&
              !living.some((o) => o.id !== unit.id && o.hp > 0 && o.pos.x === rounded.x && o.pos.y === rounded.y)
            ) {
              unit.pos = rounded;
              unit.inCover = isAdjacentToAnyCover(this.grid, unit.pos);
            }
          }
        } else {
          // Wait or lightly re-path around teammate
          const goal = unit.currentOrder?.targetPos;
          if (goal && unit.path.length > 1) {
            unit.path = findPathAStar(this.grid, unit.pos, goal, this.getBlockedKeysForUnit(unit.id));
          }
        }
      } else {
        // Snap renderPos cleanly to pos when stationary
        unit.renderPos.x += (unit.pos.x - unit.renderPos.x) * Math.min(1, dt * 12);
        unit.renderPos.y += (unit.pos.y - unit.renderPos.y) * Math.min(1, dt * 12);
      }

      // Combat firing when cooldown ready
      if (unit.fireCooldown <= 0) {
        this.tryUnitFire(unit, false);
      }
    }
  }

  private tryUnitFire(unit: UnitState, isTurnBased: boolean): void {
    const stats = ROLE_STATS[unit.role];
    const enemies = this.units.filter((u) => u.faction !== unit.faction && u.hp > 0);
    if (enemies.length === 0) return;

    // Prefer order's targetUnit if valid, visible, and in range
    const orderTargetId = unit.currentOrder?.targetUnit;
    let target = orderTargetId ? enemies.find((e) => e.id === orderTargetId) : undefined;

    const visibleInRange = enemies
      .filter((e) => distanceBetween(unit.pos, e.pos) <= stats.range && hasLineOfSight(this.grid, unit.pos, e.pos))
      .sort((a, b) => distanceBetween(unit.pos, a.pos) - distanceBetween(unit.pos, b.pos));

    if (!target || distanceBetween(unit.pos, target.pos) > stats.range || !hasLineOfSight(this.grid, unit.pos, target.pos)) {
      // Opportunistic fire / Overwatch / self-defense
      const action = unit.currentOrder?.action;
      if (
        action === 'MOVE_TO' &&
        unit.path.length > 2 &&
        unit.faction === 'BLUE' &&
        unit.role === 'ASSAULT'
      ) {
        // Flanking assault units sprint unless enemy is very close
        target = visibleInRange.find((e) => distanceBetween(unit.pos, e.pos) <= 3.5);
      } else {
        target = visibleInRange[0];
      }
    }

    if (!target) return;

    // Face target and fire!
    unit.facing = Math.atan2(target.pos.y - unit.pos.y, target.pos.x - unit.pos.x);
    unit.fireCooldown = stats.fireCooldown;
    unit.alertState = 'ENGAGED';
    if (target.faction === 'RED') {
      target.alertState = 'ENGAGED';
    }

    const isSuppressive = unit.currentOrder?.action === 'SUPPRESS';
    const cover = evaluateCoverAgainst(this.grid, target.pos, unit.pos);
    const dist = distanceBetween(unit.pos, target.pos);

    let hitChance = stats.accuracy;
    if (unit.suppression > 0.35) hitChance -= 0.25;
    if (cover === 'HALF_COVER') hitChance -= 0.35;
    if (cover === 'CORNER_COVER') hitChance -= 0.2;
    if (dist > stats.range * 0.8) hitChance -= 0.1;
    if (isSuppressive) hitChance -= 0.15;
    hitChance = Math.max(0.18, Math.min(0.95, hitChance));

    // Apply suppression regardless of direct hit
    const suppAmount = isSuppressive ? stats.suppressionPower : stats.suppressionPower * 0.45;
    target.suppression = Math.min(1, target.suppression + suppAmount);

    // Tracer visual effect
    const tracerColor = isSuppressive
      ? '#fbbf24'
      : unit.faction === 'BLUE'
        ? '#22d3ee'
        : '#f97316';
    this.effects.push({
      id: `tr-${Date.now()}-${Math.random()}`,
      kind: 'TRACER',
      from: { ...unit.renderPos },
      to: { ...target.renderPos },
      color: tracerColor,
      ttl: 0.24,
      maxTtl: 0.24,
      isSuppression: isSuppressive,
    });

    const roll = Math.random();
    if (roll <= hitChance) {
      let dmg = stats.damage * (isTurnBased ? 1.15 : 1.0);
      if (isSuppressive) dmg *= 0.65;
      if (cover === 'HALF_COVER') dmg *= 0.65;
      if (cover === 'CORNER_COVER') dmg *= 0.8;
      dmg = Math.max(4, Math.round(dmg));

      target.hp = Math.max(0, target.hp - dmg);
      target.lastDamageTurn = this.turn;

      this.effects.push({
        id: `ring-${Date.now()}-${Math.random()}`,
        kind: 'RING',
        from: { ...target.renderPos },
        color: '#ef4444',
        ttl: 0.3,
        maxTtl: 0.3,
      });
      this.effects.push({
        id: `pop-${Date.now()}-${Math.random()}`,
        kind: 'POPUP',
        from: { x: target.renderPos.x, y: target.renderPos.y - 0.35 },
        color: cover !== 'NONE' ? '#38bdf8' : '#f87171',
        text: cover !== 'NONE' ? `-${dmg} COVER` : `-${dmg}`,
        ttl: 0.75,
        maxTtl: 0.75,
      });

      if (target.hp <= 0) {
        this.addLog(
          this.language === 'zh'
            ? `${unit.id} 擊倒了 ${target.id}！`
            : `${unit.id} neutralized ${target.id}!`,
          'COMBAT'
        );
        this.urgentReplan = true;
      }
    } else {
      this.effects.push({
        id: `pop-${Date.now()}-${Math.random()}`,
        kind: 'POPUP',
        from: { x: target.renderPos.x, y: target.renderPos.y - 0.35 },
        color: '#94a3b8',
        text: isSuppressive ? 'PINNED' : 'MISS',
        ttl: 0.6,
        maxTtl: 0.6,
      });
    }
  }

  private maybeTriggerSlowLoop(): void {
    // Enemy FSM updates every 1.1s
    if (this.elapsedSeconds - this.lastRedFsmCallTime >= 1.1) {
      this.lastRedFsmCallTime = this.elapsedSeconds;
      void this.requestFactionDecision('RED').then((dec) => {
        this.applyCommanderDecision('RED', dec);
      });
    }

    if (this.isAiThinking) return;
    if (this.elapsedSeconds < this.realTimeNextAllowedAiTime) return;

    const timeSinceLast = this.elapsedSeconds - this.lastBlueAiCallTime;
    const terrainDebounced =
      this.terrainDirtyAt !== null && this.elapsedSeconds - this.terrainDirtyAt >= 0.55;

    // Detect key combat events (casualty or newly spotted enemy)
    const blueCount = this.units.filter((u) => u.faction === 'BLUE' && u.hp > 0).length;
    const redCount = this.units.filter((u) => u.faction === 'RED' && u.hp > 0).length;
    const currentlyVisible = new Set<string>();
    for (const b of this.units.filter((u) => u.faction === 'BLUE' && u.hp > 0)) {
      for (const r of this.units.filter((u) => u.faction === 'RED' && u.hp > 0)) {
        if (hasLineOfSight(this.grid, b.pos, r.pos)) currentlyVisible.add(r.id);
      }
    }

    let eventInterrupt = false;
    if (blueCount !== this.lastKnownBlueCount || redCount !== this.lastKnownRedCount) {
      eventInterrupt = true;
    }
    for (const eid of currentlyVisible) {
      if (!this.lastVisibleEnemyIds.has(eid)) {
        eventInterrupt = true;
      }
    }

    const shouldTrigger =
      this.lastBlueAiCallTime < 0 ||
      (this.urgentReplan && (this.terrainDirtyAt === null || terrainDebounced) && timeSinceLast >= 1.0) ||
      (eventInterrupt && timeSinceLast >= 1.8) ||
      timeSinceLast >= 3.6;

    if (!shouldTrigger) return;

    this.lastBlueAiCallTime = this.elapsedSeconds;
    this.urgentReplan = false;
    this.terrainDirtyAt = null;
    this.lastKnownBlueCount = blueCount;
    this.lastKnownRedCount = redCount;
    this.lastVisibleEnemyIds = currentlyVisible;

    this.isAiThinking = true;
    this.aiError = null;

    void this.requestFactionDecision('BLUE')
      .then((decision) => {
        this.consecutiveAiFailures = 0;
        this.retryBackoffMs = 0;
        this.realTimeNextAllowedAiTime = 0;
        if (this.status === 'RUNNING' || this.status === 'PAUSED') {
          this.applyCommanderDecision('BLUE', decision);
        }
      })
      .catch(async (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.consecutiveAiFailures += 1;
        this.retryBackoffMs = this.computeBackoffMs(this.consecutiveAiFailures);
        this.realTimeNextAllowedAiTime = this.elapsedSeconds + this.retryBackoffMs / 1000;
        this.aiError = msg;
        this.addLog(
          this.language === 'zh'
            ? `雲端指揮逾時/擁擠，退避 ${(this.retryBackoffMs / 1000).toFixed(0)}s 並由本地引擎暫代本輪`
            : `Cloud AI timeout/congestion; backing off ${(this.retryBackoffMs / 1000).toFixed(0)}s with local fallback`,
          'WARN'
        );

        // Graceful local Mock AI fallback so Real-Time units never stall during backoff
        try {
          const snapshot = buildPerceptionSnapshot({
            faction: 'BLUE',
            grid: this.grid,
            units: this.units,
            turn: this.turn,
            elapsedSeconds: this.elapsedSeconds,
            userCommand: this.userCommand,
            language: this.language,
            previousDecision: this.latestDecision,
          });
          const localDecision = await this.mockBlueController.decideOrders(snapshot);
          localDecision.fallbackNote =
            this.language === 'zh'
              ? `雲端逾時，本輪由本地戰術引擎接管（退避 ${(this.retryBackoffMs / 1000).toFixed(0)}s）`
              : `Cloud timeout; local tactical engine took over (${(this.retryBackoffMs / 1000).toFixed(0)}s backoff)`;
          if (this.status === 'RUNNING' || this.status === 'PAUSED') {
            this.applyCommanderDecision('BLUE', localDecision);
          }
        } catch {
          // Keep existing unit orders if fallback also fails
        }
      })
      .finally(() => {
        this.isAiThinking = false;
      });
  }

  private async requestFactionDecision(faction: Faction): Promise<CommanderDecision> {
    const controller = faction === 'BLUE' ? this.getBlueController() : this.redController;
    const snapshot = buildPerceptionSnapshot({
      faction,
      grid: this.grid,
      units: this.units,
      turn: this.turn,
      elapsedSeconds: this.elapsedSeconds,
      userCommand: faction === 'BLUE' ? this.userCommand : '',
      language: this.language,
      previousDecision: faction === 'BLUE' ? this.latestDecision : null,
    });
    return controller.decideOrders(snapshot);
  }

  private applyCommanderDecision(faction: Faction, decision: CommanderDecision): void {
    const orderByUnit = new Map<string, UnitOrder>(decision.orders.map((o) => [o.unitId, o]));

    for (const unit of this.units) {
      if (unit.faction !== faction || unit.hp <= 0) continue;
      const order = orderByUnit.get(unit.id);
      if (!order) continue;

      unit.currentOrder = order;
      if (order.targetPos) {
        const blocked = this.getBlockedKeysForUnit(unit.id);
        unit.path = findPathAStar(this.grid, unit.pos, order.targetPos, blocked);
      } else {
        unit.path = [];
      }

      if (order.targetUnit) {
        const enemy = this.units.find((u) => u.id === order.targetUnit && u.hp > 0);
        if (enemy) {
          unit.facing = Math.atan2(enemy.pos.y - unit.pos.y, enemy.pos.x - unit.pos.x);
        }
      }
    }

    if (faction === 'BLUE') {
      this.latestDecision = decision;
      this.decisionHistory = [decision, ...this.decisionHistory].slice(0, 30);
      this.addLog(
        `[${decision.source}] ${decision.tacticalIntent}`,
        'AI'
      );
    }
  }

  private checkWinConditions(dt: number): void {
    const blueAlive = this.units.filter((u) => u.faction === 'BLUE' && u.hp > 0);
    const redAlive = this.units.filter((u) => u.faction === 'RED' && u.hp > 0);

    if (blueAlive.length === 0 && this.units.some((u) => u.faction === 'BLUE')) {
      this.status = 'RED_WIN';
      this.addLog(
        this.language === 'zh' ? '友軍全滅，紅方獲勝。' : 'All friendly units eliminated. Red victory.',
        'VICTORY'
      );
      return;
    }

    if (redAlive.length === 0 && this.units.some((u) => u.faction === 'RED')) {
      this.status = 'BLUE_WIN';
      this.addLog(
        this.language === 'zh' ? '敵軍全數殲滅，藍方任務勝利！' : 'All hostiles neutralized. Blue victory!',
        'VICTORY'
      );
      return;
    }

    const objectives = findObjectives(this.grid);
    if (objectives.length > 0 && blueAlive.length > 0) {
      const blueOnObj = blueAlive.some((b) =>
        objectives.some((o) => distanceBetween(b.pos, o) <= 0.6)
      );
      const redContesting = redAlive.some((r) =>
        objectives.some((o) => distanceBetween(r.pos, o) <= 1.5)
      );

      if (blueOnObj && !redContesting) {
        this.objectiveHoldSeconds += this.mode === 'TURN_BASED' ? 2.0 : dt;
        if (this.objectiveHoldSeconds >= this.objectiveHoldTargetSeconds) {
          this.status = 'BLUE_WIN';
          this.addLog(
            this.language === 'zh' ? '成功佔領目標點 ★，藍方任務達成！' : 'Objective ★ secured! Blue victory!',
            'VICTORY'
          );
        }
      } else {
        this.objectiveHoldSeconds = Math.max(0, this.objectiveHoldSeconds - dt * 0.5);
      }
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const eff = this.effects[i];
      eff.ttl -= dt;
      if (eff.kind === 'POPUP') {
        eff.from.y -= dt * 0.45;
      }
      if (eff.ttl <= 0) {
        this.effects.splice(i, 1);
      }
    }
  }

  private addLog(text: string, level: CombatLogEntry['level']): void {
    this.combatLog = [
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        turn: this.turn,
        text,
        level,
      },
      ...this.combatLog,
    ].slice(0, 60);
  }

  public getSnapshot(): EngineSnapshot {
    return {
      width: this.width,
      height: this.height,
      grid: this.grid,
      units: this.units.map((u) => ({
        ...u,
        pos: { ...u.pos },
        renderPos: { ...u.renderPos },
        path: u.path.map((p) => ({ ...p })),
      })),
      mode: this.mode,
      status: this.status,
      turn: this.turn,
      elapsedSeconds: this.elapsedSeconds,
      speedMultiplier: this.speedMultiplier,
      objectiveHoldSeconds: this.objectiveHoldSeconds,
      objectiveHoldTargetSeconds: this.objectiveHoldTargetSeconds,
      isAiThinking: this.isAiThinking,
      aiError: this.aiError,
      retryBackoffMs: this.retryBackoffMs,
      consecutiveAiFailures: this.consecutiveAiFailures,
      userCommand: this.userCommand,
      latestDecision: this.latestDecision,
      decisionHistory: this.decisionHistory,
      combatLog: this.combatLog,
      activePresetId: this.activePresetId,
      turnAnimating: this.turnAnimating,
    };
  }
}
