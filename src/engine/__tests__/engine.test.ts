import { describe, expect, it } from 'vitest';
import {
  createEmptyGrid,
  evaluateCoverAgainst,
  hasLineOfSight,
} from '../grid';
import { findPathAStar } from '../pathfinding';
import { validateDecision } from '../validator';
import { SimulationEngine } from '../simulationEngine';

describe('Grid LoS and Cover Mechanics', () => {
  it('blocks Line of Sight across WALL but allows LoS across HALF_COVER', () => {
    const grid = createEmptyGrid(8, 8);
    grid[3][3] = 'WALL';
    expect(hasLineOfSight(grid, { x: 1, y: 3 }, { x: 5, y: 3 })).toBe(false);

    grid[3][3] = 'HALF_COVER';
    expect(hasLineOfSight(grid, { x: 1, y: 3 }, { x: 5, y: 3 })).toBe(true);
  });

  it('evaluates directional HALF_COVER when facing attacker and NONE when flanked', () => {
    const grid = createEmptyGrid(8, 8);
    grid[3][4] = 'HALF_COVER';
    // Defender at (4,4), cover directly north at (4,3)
    expect(evaluateCoverAgainst(grid, { x: 4, y: 4 }, { x: 4, y: 1 })).toBe('HALF_COVER');
    // Attacker flanking from the south (4,7) bypasses north half-cover
    expect(evaluateCoverAgainst(grid, { x: 4, y: 4 }, { x: 4, y: 7 })).toBe('NONE');
  });
});

describe('A* Pathfinding', () => {
  it('routes around WALL without diagonal corner cutting', () => {
    const grid = createEmptyGrid(6, 6);
    grid[2][2] = 'WALL';
    grid[3][2] = 'WALL';
    grid[2][3] = 'WALL';

    const path = findPathAStar(grid, { x: 1, y: 2 }, { x: 4, y: 2 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 4, y: 2 });

    // Ensure no step lands on wall
    for (const step of path) {
      expect(grid[step.y][step.x]).not.toBe('WALL');
    }
  });

  it('prefers EMPTY detour over costly DIFFICULT terrain when shorter in movement cost', () => {
    const grid = createEmptyGrid(6, 5);
    // Direct horizontal path has 4 difficult tiles (cost 8.0)
    grid[2][1] = 'DIFFICULT';
    grid[2][2] = 'DIFFICULT';
    grid[2][3] = 'DIFFICULT';
    grid[2][4] = 'DIFFICULT';

    const path = findPathAStar(grid, { x: 0, y: 2 }, { x: 5, y: 2 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 5, y: 2 });
    // Should route via row 1 or row 3 instead of stepping straight through all 4 difficult tiles
    const difficultSteps = path.filter((p) => grid[p.y][p.x] === 'DIFFICULT').length;
    expect(difficultSteps).toBe(0);
  });
});

describe('Anti-Hallucination Validator', () => {
  it('snaps wall/out-of-bounds targets to legal walkable tiles and prevents overlaps', () => {
    const engine = new SimulationEngine();
    const decision = validateDecision({
      raw: {
        situation_assessment: 'Test assessment',
        tactical_intent: 'Test intent',
        orders: [
          {
            unit_id: 'H1',
            action: 'MOVE_TO',
            target_x: 4,
            target_y: 4, // WALL in crossroad_ambush!
            reason: 'Move to wall',
          },
          {
            unit_id: 'A1',
            action: 'MOVE_TO',
            target_x: 99, // Out of bounds!
            target_y: -5,
            reason: 'Out of bounds',
          },
          // Intentionally omit S1 to test missing-unit order fill
        ],
      },
      grid: engine.grid,
      units: engine.units,
      faction: 'BLUE',
      turn: 1,
      source: 'GEMINI',
      language: 'en',
    });

    expect(decision.orders.length).toBe(3);

    const h1Order = decision.orders.find((o) => o.unitId === 'H1')!;
    expect(h1Order.adjustedNote).toBeTruthy();
    expect(engine.grid[h1Order.targetPos!.y][h1Order.targetPos!.x]).not.toBe('WALL');

    const a1Order = decision.orders.find((o) => o.unitId === 'A1')!;
    expect(a1Order.adjustedNote).toBeTruthy();
    expect(a1Order.targetPos!.x).toBeGreaterThanOrEqual(0);
    expect(a1Order.targetPos!.x).toBeLessThan(engine.width);

    // Ensure no two units share the same destination
    const destKeys = new Set(decision.orders.map((o) => `${o.targetPos!.x},${o.targetPos!.y}`));
    expect(destKeys.size).toBe(3);
  });
});

describe('SimulationEngine Turn-Based & Real-Time Execution', () => {
  it('executes a Turn-Based step with Mock AI Commander', async () => {
    const engine = new SimulationEngine();
    expect(engine.turn).toBe(0);

    await engine.stepTurn();
    expect(engine.turn).toBe(1);
    expect(engine.latestDecision).not.toBeNull();
    expect(engine.decisionHistory.length).toBe(1);

    const blueUnits = engine.units.filter((u) => u.faction === 'BLUE');
    expect(blueUnits.every((u) => u.currentOrder !== null)).toBe(true);
  });

  it('runs Real-Time ticks smoothly and recalculates paths on mid-battle tile edits', async () => {
    const engine = new SimulationEngine();
    engine.loadPreset('corridor_breach');
    engine.setMode('REAL_TIME');
    engine.status = 'RUNNING';

    for (let i = 0; i < 20; i++) {
      engine.tick(0.1);
    }
    await new Promise((r) => setTimeout(r, 180));
    for (let i = 0; i < 15; i++) {
      engine.tick(0.1);
    }

    expect(engine.elapsedSeconds).toBeGreaterThan(2.0);
    expect(engine.latestDecision).not.toBeNull();

    // Simulate user erasing a wall at (3,5) mid-battle to open left breach
    const erased = engine.eraseAt({ x: 3, y: 5 });
    expect(erased).toBe(true);
    expect(engine.grid[5][3]).toBe('EMPTY');
  });

  it('computes capped exponential backoff delays for auto-run and real-time retries', () => {
    const engine = new SimulationEngine();
    expect(engine.computeBackoffMs(1)).toBe(3000);
    expect(engine.computeBackoffMs(2)).toBe(6000);
    expect(engine.computeBackoffMs(3)).toBe(12000);
    expect(engine.computeBackoffMs(4)).toBe(24000);
    expect(engine.computeBackoffMs(5)).toBe(30000);
  });
});
