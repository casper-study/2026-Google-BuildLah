import {
  CommanderDecision,
  FactionController,
  FactionPerceptionSnapshot,
  GridPos,
  UnitOrder,
} from '../../types/simulation';
import { distanceBetween, hasLineOfSight, isWalkable, posKey } from '../grid';
import { findFlankTile, findPathAStar, findTacticalCoverTile } from '../pathfinding';
import { ROLE_STATS } from '../units';

/**
 * Offline Mock AI Commander that performs dynamic spatial heuristics on the actual
 * grid and user command so the entire UX works cleanly without a Gemini API key.
 */
export class MockTacticalController implements FactionController {
  public readonly faction;
  public readonly mode = 'LLM_COMMANDER' as const;

  constructor(faction: 'BLUE' | 'RED' = 'BLUE') {
    this.faction = faction;
  }

  public async decideOrders(snapshot: FactionPerceptionSnapshot): Promise<CommanderDecision> {
    const start = performance.now();
    // Simulate lightweight realistic thinking delay in UI without blocking
    await new Promise((r) => setTimeout(r, 120));

    const { friendlyUnits, knownEnemies, grid, objectives, userCommand, language, turn, asciiMap } =
      snapshot;
    const isZh = language === 'zh';
    const cmdLower = userCommand.toLowerCase();

    const prefersLeft = cmdLower.includes('左') || cmdLower.includes('left');
    const prefersRight = cmdLower.includes('右') || cmdLower.includes('right');
    const prefersHold = cmdLower.includes('固守') || cmdLower.includes('hold') || cmdLower.includes('overwatch');
    const prefersAssault = cmdLower.includes('強攻') || cmdLower.includes('assault') || cmdLower.includes('衝');

    const occupied = new Set<string>(knownEnemies.map((e) => posKey(e.pos)));
    const orders: UnitOrder[] = [];

    const primaryObj: GridPos | null = objectives[0] ?? null;
    const primaryEnemy =
      [...knownEnemies].sort((a, b) => {
        if (a.visibleToAnyAlly !== b.visibleToAnyAlly) return a.visibleToAnyAlly ? -1 : 1;
        return a.minDistanceToSquad - b.minDistanceToSquad;
      })[0] ?? null;

    // Detect if a left-side corridor is open (useful for dynamic breach demos!)
    let leftCorridorOpen = false;
    if (friendlyUnits.length > 0 && primaryEnemy) {
      const sampleLeftTile = { x: 2, y: Math.max(1, Math.min(grid.length - 2, primaryEnemy.pos.y)) };
      if (isWalkable(grid, sampleLeftTile)) {
        const leftPath = findPathAStar(grid, friendlyUnits[0].pos, sampleLeftTile, occupied);
        leftCorridorOpen = leftPath.length > 0 && leftPath.length <= 16;
      }
    }

    const soloMode = friendlyUnits.length === 1;

    for (const unit of friendlyUnits) {
      const stats = ROLE_STATS[unit.role];
      const hpRatio = unit.hp / unit.maxHp;
      const visibleTarget = unit.visibleEnemies[0];
      const targetEnemy = visibleTarget
        ? knownEnemies.find((e) => e.id === visibleTarget.id) ?? primaryEnemy
        : primaryEnemy;

      // Low HP fallback
      if (hpRatio < 0.35 && targetEnemy) {
        const retreatTile =
          findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 5, occupied, stats.range) ??
          unit.nearbyCoverTiles[0] ??
          unit.pos;
        occupied.add(posKey(retreatTile));
        orders.push({
          unitId: unit.id,
          action: 'TAKE_COVER',
          targetUnit: targetEnemy.id,
          targetPos: retreatTile,
          reason: isZh
            ? `血量降至 ${Math.round(hpRatio * 100)}%，立即撤至掩體 (${retreatTile.x},${retreatTile.y}) 保存戰力。`
            : `HP critical (${Math.round(hpRatio * 100)}%); falling back to cover at (${retreatTile.x},${retreatTile.y}).`,
        });
        continue;
      }

      // No enemies left -> secure objective
      if (!targetEnemy) {
        const dest = primaryObj && isWalkable(grid, primaryObj) ? primaryObj : unit.pos;
        occupied.add(posKey(dest));
        orders.push({
          unitId: unit.id,
          action: primaryObj ? 'MOVE_TO' : 'HOLD_AND_OVERWATCH',
          targetUnit: null,
          targetPos: dest,
          reason: isZh
            ? primaryObj
              ? `敵情已清除，推進至目標點 ★ (${dest.x},${dest.y}) 完成佔領。`
              : '周邊無敵軍威脅，維持原地警戒。'
            : primaryObj
              ? `Sector clear; advancing to secure objective ★ at (${dest.x},${dest.y}).`
              : 'No enemy threats detected; holding Overwatch.',
        });
        continue;
      }

      // Hold & Overwatch mode
      if (prefersHold) {
        const holdCover =
          findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 4, occupied, stats.range) ?? unit.pos;
        occupied.add(posKey(holdCover));
        const canShoot =
          hasLineOfSight(grid, holdCover, targetEnemy.pos) &&
          distanceBetween(holdCover, targetEnemy.pos) <= stats.range;
        orders.push({
          unitId: unit.id,
          action: canShoot && unit.role === 'HEAVY' ? 'SUPPRESS' : 'HOLD_AND_OVERWATCH',
          targetUnit: canShoot ? targetEnemy.id : null,
          targetPos: holdCover,
          reason: isZh
            ? `遵照固守指令，佔據掩體 (${holdCover.x},${holdCover.y}) 進入警戒火網。`
            : `Holding Overwatch from cover at (${holdCover.x},${holdCover.y}) per directive.`,
        });
        continue;
      }

      // Role-specific modern squad tactics
      if (unit.role === 'HEAVY') {
        const canSee = hasLineOfSight(grid, unit.pos, targetEnemy.pos);
        const inRange = distanceBetween(unit.pos, targetEnemy.pos) <= stats.range;
        if (canSee && inRange) {
          const coverPos =
            unit.inCover
              ? unit.pos
              : findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 3, occupied, stats.range) ?? unit.pos;
          occupied.add(posKey(coverPos));
          orders.push({
            unitId: unit.id,
            action: 'SUPPRESS',
            targetUnit: targetEnemy.id,
            targetPos: coverPos,
            reason: isZh
              ? `重裝正面火力壓制 ${targetEnemy.id}，限制敵軍視野與移動以掩護側翼隊友。`
              : `Pinning ${targetEnemy.id} with suppressive fire to cover flanking squadmates.`,
          });
        } else {
          const frontCover =
            findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 6, occupied, stats.range) ??
            targetEnemy.pos;
          occupied.add(posKey(frontCover));
          orders.push({
            unitId: unit.id,
            action: 'TAKE_COVER',
            targetUnit: targetEnemy.id,
            targetPos: frontCover,
            reason: isZh
              ? `推進至中路掩體 (${frontCover.x},${frontCover.y}) 建立正面壓制陣地。`
              : `Advancing to frontal cover (${frontCover.x},${frontCover.y}) to establish suppression base.`,
          });
        }
        continue;
      }

      if (unit.role === 'SNIPER') {
        const canSee = hasLineOfSight(grid, unit.pos, targetEnemy.pos);
        const dist = distanceBetween(unit.pos, targetEnemy.pos);
        if (canSee && dist <= stats.range && unit.inCover) {
          occupied.add(posKey(unit.pos));
          orders.push({
            unitId: unit.id,
            action: 'ENGAGE',
            targetUnit: targetEnemy.id,
            targetPos: { ...unit.pos },
            reason: isZh
              ? `狙擊陣地視野清晰（距離 ${dist.toFixed(1)}），對 ${targetEnemy.id} 實施精準點殺。`
              : `Clear LoS at ${dist.toFixed(1)}m; engaging ${targetEnemy.id} with precision fire.`,
          });
        } else {
          const sniperPerch =
            findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 6, occupied, stats.range) ?? unit.pos;
          occupied.add(posKey(sniperPerch));
          orders.push({
            unitId: unit.id,
            action: canSee ? 'ENGAGE' : 'HOLD_AND_OVERWATCH',
            targetUnit: canSee ? targetEnemy.id : null,
            targetPos: sniperPerch,
            reason: isZh
              ? `佔據遠距掩體 (${sniperPerch.x},${sniperPerch.y}) 架設長程警戒射界。`
              : `Relocating to elevated cover (${sniperPerch.x},${sniperPerch.y}) for long-range Overwatch.`,
          });
        }
        continue;
      }

      // ASSAULT role (or solo operative)
      const dist = distanceBetween(unit.pos, targetEnemy.pos);
      const canSee = hasLineOfSight(grid, unit.pos, targetEnemy.pos);

      if (soloMode && canSee && dist <= stats.range && unit.inCover) {
        occupied.add(posKey(unit.pos));
        orders.push({
          unitId: unit.id,
          action: 'ENGAGE',
          targetUnit: targetEnemy.id,
          targetPos: { ...unit.pos },
          reason: isZh
            ? `單兵憑藉掩體優勢逐個擊破 ${targetEnemy.id}，避免同時暴露在多名敵軍火網。`
            : `Engaging isolated target ${targetEnemy.id} from cover to avoid crossfire.`,
        });
        continue;
      }

      if (prefersAssault && canSee && dist <= stats.range) {
        occupied.add(posKey(unit.pos));
        orders.push({
          unitId: unit.id,
          action: 'ENGAGE',
          targetUnit: targetEnemy.id,
          targetPos: { ...unit.pos },
          reason: isZh
            ? `正面突擊接戰 ${targetEnemy.id}，快速壓縮敵軍防線。`
            : `Direct assault engagement on ${targetEnemy.id}.`,
        });
        continue;
      }

      const flankSide: 'LEFT' | 'RIGHT' | 'AUTO' = prefersLeft
        ? 'LEFT'
        : prefersRight
          ? 'RIGHT'
          : leftCorridorOpen
            ? 'LEFT'
            : 'AUTO';

      const flankTile =
        findFlankTile(grid, unit.pos, targetEnemy.pos, flankSide, stats.range, occupied) ??
        findTacticalCoverTile(grid, unit.pos, targetEnemy.pos, 6, occupied, stats.range) ??
        primaryObj ??
        unit.pos;

      occupied.add(posKey(flankTile));
      const willSee = hasLineOfSight(grid, flankTile, targetEnemy.pos);

      if (canSee && dist <= 3.5 && unit.inCover && !prefersLeft && !prefersRight) {
        orders.push({
          unitId: unit.id,
          action: 'ENGAGE',
          targetUnit: targetEnemy.id,
          targetPos: { ...unit.pos },
          reason: isZh
            ? `已切入近距離掩體，對 ${targetEnemy.id} 進行近戰突擊射擊。`
            : `At close cover range; engaging ${targetEnemy.id}.`,
        });
      } else {
        orders.push({
          unitId: unit.id,
          action: 'FLANK',
          targetUnit: targetEnemy.id,
          targetPos: flankTile,
          reason: isZh
            ? leftCorridorOpen && flankSide === 'LEFT'
              ? `偵測左側通道暢通，沿側翼迂迴至 (${flankTile.x},${flankTile.y}) 包抄 ${targetEnemy.id}。`
              : `沿牆體掩護繞側推進至 (${flankTile.x},${flankTile.y})${willSee ? '並取得側射視野' : ''}。`
            : leftCorridorOpen && flankSide === 'LEFT'
              ? `Exploiting open left corridor to flank ${targetEnemy.id} via (${flankTile.x},${flankTile.y}).`
              : `Flanking via cover to (${flankTile.x},${flankTile.y}) against ${targetEnemy.id}.`,
        });
      }
    }

    const visibleCount = knownEnemies.filter((e) => e.visibleToAnyAlly).length;
    const assessment = isZh
      ? `場上偵測 ${knownEnemies.length} 名敵軍（${visibleCount} 名位於我方直接視野內）。${
          leftCorridorOpen ? '左側戰術通道處於暢通狀態，可作為迂迴突破口。' : '正面地形掩體交錯，需避免開闊地暴露。'
        }${userCommand ? ` 已納入指揮官指令：「${userCommand}」。` : ''}`
      : `Detected ${knownEnemies.length} hostile(s) (${visibleCount} in direct LoS). ${
          leftCorridorOpen ? 'Left flank corridor is open for maneuver.' : 'Frontal lanes feature cover; avoid open-ground exposure.'
        }${userCommand ? ` Incorporating order: "${userCommand}".` : ''}`;

    const intent = isZh
      ? soloMode
        ? '單兵滲透戰術：善用牆體切斷敵方視線，依託掩體逐個擊破。'
        : prefersHold
          ? '全員轉入掩體防禦警戒，以交叉火力殲滅進犯敵軍。'
          : '執行「正面壓制 + 側翼包抄」協同戰術：重裝/狙擊牽制敵方視線，突擊手側襲並奪取目標。'
      : soloMode
        ? 'Solo infiltration: break crossfire LoS using walls and pick off isolated enemies from cover.'
        : prefersHold
          ? 'Defensive Overwatch: anchor in cover and establish overlapping fields of fire.'
          : 'Fix and Flank: Heavy/Sniper pin and watch frontal lanes while Assault maneuvers around enemy blind spots.';

    const latencyMs = Math.max(18, Math.round(performance.now() - start));

    return {
      id: `mock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      turn,
      situationAssessment: assessment,
      tacticalIntent: intent,
      orders,
      replanTriggers: isZh
        ? ['發現新敵軍或通道變化', '任一單位血量低於 35%', '單位抵達目標格位']
        : ['New hostile or breach detected', 'Unit HP < 35%', 'Unit reaches waypoint'],
      latencyMs,
      source: 'MOCK',
      rawAsciiSnapshot: asciiMap,
    };
  }
}
