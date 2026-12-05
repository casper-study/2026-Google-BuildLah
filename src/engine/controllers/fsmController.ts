import {
  CommanderDecision,
  FactionController,
  FactionPerceptionSnapshot,
  UnitOrder,
} from '../../types/simulation';
import { distanceBetween, hasLineOfSight, posKey } from '../grid';
import { findTacticalCoverTile } from '../pathfinding';
import { ROLE_STATS } from '../units';

/**
 * Rule-based FSM controller used for the enemy faction (RED) in MVP.
 * Implements the unified FactionController interface so RED can be swapped
 * to a second GeminiCommanderController for AI vs. AI in the future.
 */
export class FsmTacticalController implements FactionController {
  public readonly faction;
  public readonly mode = 'FSM' as const;

  constructor(faction: 'BLUE' | 'RED' = 'RED') {
    this.faction = faction;
  }

  public async decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision> {
    const { friendlyUnits, knownEnemies, grid, objectives, turn } = snapshot;
    const occupied = new Set<string>(knownEnemies.map((e) => posKey(e.pos)));

    const anyUnitSpottedEnemy = friendlyUnits.some((u) => u.visibleEnemies.length > 0);
    const detectionRadius = anyUnitSpottedEnemy ? 16 : 9.5;
    const orders: UnitOrder[] = [];

    for (const unit of friendlyUnits) {
      const stats = ROLE_STATS[unit.role];
      const hpRatio = unit.hp / unit.maxHp;

      // Find nearest enemy (preferring visible ones within detection radius)
      const visibleTarget = unit.visibleEnemies[0];
      const nearestKnown = [...knownEnemies].sort(
        (a, b) => distanceBetween(unit.pos, a.pos) - distanceBetween(unit.pos, b.pos)
      )[0];

      if (!visibleTarget && (!nearestKnown || nearestKnown.minDistanceToSquad > detectionRadius)) {
        // Patrol / Hold near objective
        const obj = objectives[0];
        if (obj && distanceBetween(unit.pos, obj) > 4) {
          occupied.add(posKey(obj));
          orders.push({
            unitId: unit.id,
            action: 'HOLD_AND_OVERWATCH',
            targetUnit: null,
            targetPos: { ...unit.pos },
            reason: 'Patrol & guard objective sector.',
          });
        } else {
          occupied.add(posKey(unit.pos));
          orders.push({
            unitId: unit.id,
            action: 'HOLD_AND_OVERWATCH',
            targetUnit: null,
            targetPos: { ...unit.pos },
            reason: 'Holding perimeter on alert.',
          });
        }
        continue;
      }

      const threat = visibleTarget
        ? knownEnemies.find((e) => e.id === visibleTarget.id) ?? nearestKnown
        : nearestKnown;

      if (!threat) {
        occupied.add(posKey(unit.pos));
        orders.push({
          unitId: unit.id,
          action: 'HOLD_AND_OVERWATCH',
          targetUnit: null,
          targetPos: { ...unit.pos },
          reason: 'No active threats.',
        });
        continue;
      }

      // Low HP retreat to nearby cover
      if (hpRatio < 0.35) {
        const coverTile = findTacticalCoverTile(grid, unit.pos, threat.pos, 5, occupied, stats.range);
        const dest = coverTile ?? unit.pos;
        occupied.add(posKey(dest));
        orders.push({
          unitId: unit.id,
          action: 'TAKE_COVER',
          targetUnit: threat.id,
          targetPos: dest,
          reason: 'Low HP: seeking cover.',
        });
        continue;
      }

      const dist = distanceBetween(unit.pos, threat.pos);
      const hasLoS = hasLineOfSight(grid, unit.pos, threat.pos);

      if (hasLoS && dist <= stats.range) {
        const action = unit.role === 'HEAVY' ? 'SUPPRESS' : 'ENGAGE';
        // Step into adjacent cover if exposed and cover is 1-2 steps away
        if (!unit.inCover) {
          const nearCover = findTacticalCoverTile(grid, unit.pos, threat.pos, 2, occupied, stats.range);
          if (nearCover) {
            occupied.add(posKey(nearCover));
            orders.push({
              unitId: unit.id,
              action,
              targetUnit: threat.id,
              targetPos: nearCover,
              reason: `FSM: Stepping to nearby cover & ${action.toLowerCase()} ${threat.id}.`,
            });
            continue;
          }
        }
        occupied.add(posKey(unit.pos));
        orders.push({
          unitId: unit.id,
          action,
          targetUnit: threat.id,
          targetPos: { ...unit.pos },
          reason: `FSM: ${action} ${threat.id} in LoS.`,
        });
        continue;
      }

      // Close distance toward cover with LoS
      const advanceCover = findTacticalCoverTile(grid, unit.pos, threat.pos, 6, occupied, stats.range);
      if (advanceCover) {
        occupied.add(posKey(advanceCover));
        orders.push({
          unitId: unit.id,
          action: 'TAKE_COVER',
          targetUnit: threat.id,
          targetPos: advanceCover,
          reason: `FSM: Advancing to cover toward ${threat.id}.`,
        });
      } else {
        occupied.add(posKey(threat.pos));
        orders.push({
          unitId: unit.id,
          action: 'MOVE_TO',
          targetUnit: threat.id,
          targetPos: { ...unit.pos },
          reason: `FSM: Advancing to engage ${threat.id}.`,
        });
      }
    }

    return {
      id: `fsm-${Date.now()}`,
      timestamp: Date.now(),
      turn,
      situationAssessment: 'Enemy FSM tactical update.',
      tacticalIntent: 'Hold perimeter and return fire from cover.',
      orders,
      replanTriggers: [],
      source: 'FSM',
    };
  }
}
