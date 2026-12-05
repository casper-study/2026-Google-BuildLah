import {
  ActionType,
  CommanderDecision,
  Faction,
  GridPos,
  Language,
  TileType,
  UnitOrder,
  UnitState,
} from '../types/simulation';
import {
  findNearestLegalTile,
  hasLineOfSight,
  inBounds,
  isWalkable,
  posKey,
} from './grid';
import { findFlankTile, findTacticalCoverTile } from './pathfinding';
import { ROLE_STATS } from './units';

export interface RawOrderInput {
  unit_id?: string;
  unitId?: string;
  action?: string;
  target_unit?: string | null;
  targetUnit?: string | null;
  target_x?: number | null;
  target_y?: number | null;
  target_pos?: { x?: number; y?: number } | null;
  targetPos?: { x?: number; y?: number } | null;
  reason?: string;
}

export interface RawCommanderPayload {
  situation_assessment?: string;
  situationAssessment?: string;
  tactical_intent?: string;
  tacticalIntent?: string;
  orders?: RawOrderInput[];
  replan_triggers?: string[];
  replanTriggers?: string[];
}

const VALID_ACTIONS: Set<ActionType> = new Set([
  'MOVE_TO',
  'TAKE_COVER',
  'ENGAGE',
  'SUPPRESS',
  'FLANK',
  'HOLD_AND_OVERWATCH',
]);

export function validateDecision(params: {
  raw: RawCommanderPayload;
  grid: TileType[][];
  units: UnitState[];
  faction: Faction;
  turn: number;
  source: 'GEMINI' | 'MOCK' | 'FSM';
  language: Language;
  latencyMs?: number;
  rawAsciiSnapshot?: string;
}): CommanderDecision {
  const { raw, grid, units, faction, turn, source, language, latencyMs, rawAsciiSnapshot } = params;

  const allies = units.filter((u) => u.faction === faction && u.hp > 0);
  const enemies = units.filter((u) => u.faction !== faction && u.hp > 0);
  const enemyById = new Map(enemies.map((e) => [e.id, e]));

  // Reserve enemy tiles so allies don't walk on top of living enemies
  const occupiedDestinations = new Set<string>(enemies.map((e) => posKey(e.pos)));

  const rawOrdersByUnit = new Map<string, RawOrderInput>();
  for (const ro of raw.orders ?? []) {
    const uid = (ro.unit_id ?? ro.unitId ?? '').trim();
    if (uid) rawOrdersByUnit.set(uid, ro);
  }

  const finalOrders: UnitOrder[] = [];

  for (const ally of allies) {
    const ro = rawOrdersByUnit.get(ally.id);
    const rawAction = (ro?.action ?? 'HOLD_AND_OVERWATCH').toUpperCase() as ActionType;
    let action: ActionType = VALID_ACTIONS.has(rawAction) ? rawAction : 'HOLD_AND_OVERWATCH';

    let targetUnitId = ro?.target_unit ?? ro?.targetUnit ?? null;
    if (targetUnitId && !enemyById.has(targetUnitId)) {
      // Try case-insensitive match or fallback
      const matched = enemies.find((e) => e.id.toLowerCase() === targetUnitId?.toLowerCase());
      targetUnitId = matched ? matched.id : null;
    }

    const rawX = ro?.target_x ?? ro?.target_pos?.x ?? ro?.targetPos?.x;
    const rawY = ro?.target_y ?? ro?.target_pos?.y ?? ro?.targetPos?.y;
    let candidatePos: GridPos | null =
      typeof rawX === 'number' && typeof rawY === 'number' && Number.isFinite(rawX) && Number.isFinite(rawY)
        ? { x: Math.round(rawX), y: Math.round(rawY) }
        : null;

    let adjustedNote: string | undefined;

    // Validate ENGAGE / SUPPRESS targets
    if ((action === 'ENGAGE' || action === 'SUPPRESS') && !targetUnitId) {
      const visible = enemies.find((e) => hasLineOfSight(grid, ally.pos, e.pos));
      if (visible) {
        targetUnitId = visible.id;
      } else if (enemies.length > 0 && candidatePos) {
        action = 'MOVE_TO';
      } else {
        action = 'HOLD_AND_OVERWATCH';
      }
    }

    const refEnemy = targetUnitId ? enemyById.get(targetUnitId) : enemies[0];

    // If AI asked to FLANK without specifying an explicit valid tile, compute flank tile
    if (action === 'FLANK' && (!candidatePos || !isWalkable(grid, candidatePos))) {
      if (refEnemy) {
        candidatePos =
          findFlankTile(
            grid,
            ally.pos,
            refEnemy.pos,
            'AUTO',
            ROLE_STATS[ally.role].range,
            occupiedDestinations
          ) ?? ally.pos;
      } else {
        candidatePos = ally.pos;
      }
    }

    // If AI asked to TAKE_COVER on an obstacle itself or omitted coords, snap to cover tile
    if (action === 'TAKE_COVER' && (!candidatePos || !isWalkable(grid, candidatePos))) {
      if (refEnemy) {
        const coverTile = findTacticalCoverTile(
          grid,
          ally.pos,
          refEnemy.pos,
          5,
          occupiedDestinations,
          ROLE_STATS[ally.role].range
        );
        if (coverTile) {
          if (candidatePos) {
            adjustedNote =
              language === 'zh'
                ? `座標 (${candidatePos.x},${candidatePos.y}) 不可通行，自動校正至掩體旁 (${coverTile.x},${coverTile.y})`
                : `Adjusted invalid tile (${candidatePos.x},${candidatePos.y}) to nearby cover (${coverTile.x},${coverTile.y})`;
          }
          candidatePos = coverTile;
        }
      }
    }

    // Default target position to current position for stationary/engage actions if omitted
    if (!candidatePos) {
      candidatePos = { ...ally.pos };
    }

    // Legality & collision check
    const outOfBounds = !inBounds(grid, candidatePos);
    const blockedTile = !outOfBounds && !isWalkable(grid, candidatePos);
    const alreadyTaken = occupiedDestinations.has(posKey(candidatePos));

    if (outOfBounds || blockedTile || alreadyTaken) {
      const snapped = findNearestLegalTile(grid, candidatePos, occupiedDestinations);
      if (!adjustedNote && (outOfBounds || blockedTile)) {
        adjustedNote =
          language === 'zh'
            ? `原目標 (${candidatePos.x},${candidatePos.y}) 為障礙或越界，已吸附至 (${snapped.x},${snapped.y})`
            : `Snapped illegal target (${candidatePos.x},${candidatePos.y}) to legal tile (${snapped.x},${snapped.y})`;
      }
      candidatePos = snapped;
    }

    occupiedDestinations.add(posKey(candidatePos));

    const defaultReason =
      language === 'zh'
        ? action === 'HOLD_AND_OVERWATCH'
          ? '維持現有位置警戒掩護隊友。'
          : '依戰術教範執行預設站位調整。'
        : action === 'HOLD_AND_OVERWATCH'
          ? 'Holding position on Overwatch to cover squadmates.'
          : 'Executing fallback tactical positioning.';

    finalOrders.push({
      unitId: ally.id,
      action,
      targetUnit: targetUnitId,
      targetPos: candidatePos,
      reason: ro?.reason?.trim() || defaultReason,
      adjustedNote,
    });
  }

  return {
    id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    turn,
    situationAssessment:
      raw.situation_assessment?.trim() ||
      raw.situationAssessment?.trim() ||
      (language === 'zh' ? '已完成戰場地形與敵我態勢掃描。' : 'Battlefield terrain and force disposition assessed.'),
    tacticalIntent:
      raw.tactical_intent?.trim() ||
      raw.tacticalIntent?.trim() ||
      (language === 'zh' ? '依各兵種職責協同推進與掩護接戰。' : 'Coordinating squad roles for cover-based engagement.'),
    orders: finalOrders,
    replanTriggers: raw.replan_triggers ?? raw.replanTriggers ?? [],
    latencyMs,
    source,
    rawAsciiSnapshot,
  };
}
