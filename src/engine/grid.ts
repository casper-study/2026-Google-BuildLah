import { CoverLevel, GridPos, TileType } from '../types/simulation';

export const DEFAULT_GRID_WIDTH = 16;
export const DEFAULT_GRID_HEIGHT = 12;

export function createEmptyGrid(
  width = DEFAULT_GRID_WIDTH,
  height = DEFAULT_GRID_HEIGHT
): TileType[][] {
  return Array.from({ length: height }, () => Array<TileType>(width).fill('EMPTY'));
}

export function cloneGrid(grid: TileType[][]): TileType[][] {
  return grid.map((row) => [...row]);
}

export function posKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}

export function inBounds(grid: TileType[][], pos: GridPos): boolean {
  return pos.y >= 0 && pos.y < grid.length && pos.x >= 0 && pos.x < (grid[0]?.length ?? 0);
}

export function isWalkable(grid: TileType[][], pos: GridPos): boolean {
  if (!inBounds(grid, pos)) return false;
  const tile = grid[pos.y][pos.x];
  return tile === 'EMPTY' || tile === 'DIFFICULT' || tile === 'OBJECTIVE';
}

export function distanceBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Supercover grid raycast for Line of Sight (LoS).
 * WALL blocks LoS; HALF_COVER, DIFFICULT, OBJECTIVE, and EMPTY allow LoS.
 */
export function hasLineOfSight(grid: TileType[][], from: GridPos, to: GridPos): boolean {
  if (!inBounds(grid, from) || !inBounds(grid, to)) return false;
  if (from.x === to.x && from.y === to.y) return true;

  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1;
  const sy = from.y < to.y ? 1 : -1;

  let x = from.x;
  let y = from.y;
  let err = dx - dy;

  while (x !== to.x || y !== to.y) {
    // Check current intermediate cell (excluding endpoints)
    if ((x !== from.x || y !== from.y) && (x !== to.x || y !== to.y)) {
      if (grid[y][x] === 'WALL') return false;
    }

    const e2 = 2 * err;
    const stepX = e2 > -dy;
    const stepY = e2 < dx;

    // On exact diagonal transitions, prevent seeing through solid diagonal walls
    if (stepX && stepY) {
      const nx = x + sx;
      const ny = y + sy;
      const wallA = inBounds(grid, { x: nx, y }) && grid[y][nx] === 'WALL';
      const wallB = inBounds(grid, { x, y: ny }) && grid[ny][x] === 'WALL';
      if (wallA && wallB) return false;
    }

    if (stepX) {
      err -= dy;
      x += sx;
    }
    if (stepY) {
      err += dx;
      y += sy;
    }
  }

  return true;
}

/**
 * Evaluates directional cover for defender against a specific attacker.
 * Checks cells adjacent to defender in the direction of the attacker.
 */
export function evaluateCoverAgainst(
  grid: TileType[][],
  defenderPos: GridPos,
  attackerPos: GridPos
): CoverLevel {
  const dx = Math.sign(attackerPos.x - defenderPos.x);
  const dy = Math.sign(attackerPos.y - defenderPos.y);

  const checkPositions: GridPos[] = [];
  if (dx !== 0) checkPositions.push({ x: defenderPos.x + dx, y: defenderPos.y });
  if (dy !== 0) checkPositions.push({ x: defenderPos.x, y: defenderPos.y + dy });

  let foundCorner = false;
  for (const cp of checkPositions) {
    if (!inBounds(grid, cp)) continue;
    const tile = grid[cp.y][cp.x];
    if (tile === 'HALF_COVER') return 'HALF_COVER';
    if (tile === 'WALL') foundCorner = true;
  }

  return foundCorner ? 'CORNER_COVER' : 'NONE';
}

export function isAdjacentToAnyCover(grid: TileType[][], pos: GridPos): boolean {
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  return dirs.some((d) => {
    const np = { x: pos.x + d.x, y: pos.y + d.y };
    if (!inBounds(grid, np)) return false;
    const tile = grid[np.y][np.x];
    return tile === 'HALF_COVER' || tile === 'WALL';
  });
}

export function findObjectives(grid: TileType[][]): GridPos[] {
  const result: GridPos[] = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 'OBJECTIVE') {
        result.push({ x, y });
      }
    }
  }
  return result;
}

export function findNearestLegalTile(
  grid: TileType[][],
  target: GridPos,
  occupiedKeys: Set<string>
): GridPos {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const clamped: GridPos = {
    x: Math.max(0, Math.min(width - 1, Math.round(target.x))),
    y: Math.max(0, Math.min(height - 1, Math.round(target.y))),
  };

  if (isWalkable(grid, clamped) && !occupiedKeys.has(posKey(clamped))) {
    return clamped;
  }

  const visited = new Set<string>([posKey(clamped)]);
  const queue: GridPos[] = [clamped];
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: 1, y: -1 },
    { x: -1, y: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const next = { x: cur.x + d.x, y: cur.y + d.y };
      if (!inBounds(grid, next)) continue;
      const key = posKey(next);
      if (visited.has(key)) continue;
      visited.add(key);

      if (isWalkable(grid, next) && !occupiedKeys.has(key)) {
        return next;
      }
      queue.push(next);
    }
  }

  return clamped;
}
