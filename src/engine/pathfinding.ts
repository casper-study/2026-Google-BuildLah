import { GridPos, TileType } from '../types/simulation';
import {
  distanceBetween,
  evaluateCoverAgainst,
  hasLineOfSight,
  inBounds,
  isWalkable,
  posKey,
} from './grid';

interface NodeRecord {
  pos: GridPos;
  g: number;
  f: number;
  parent: string | null;
}

const DIRECTIONS = [
  { x: 1, y: 0, cost: 1 },
  { x: -1, y: 0, cost: 1 },
  { x: 0, y: 1, cost: 1 },
  { x: 0, y: -1, cost: 1 },
  { x: 1, y: 1, cost: Math.SQRT2 },
  { x: 1, y: -1, cost: Math.SQRT2 },
  { x: -1, y: 1, cost: Math.SQRT2 },
  { x: -1, y: -1, cost: Math.SQRT2 },
];

export function findPathAStar(
  grid: TileType[][],
  start: GridPos,
  goal: GridPos,
  blockedKeys: Set<string> = new Set()
): GridPos[] {
  if (!inBounds(grid, start) || !inBounds(grid, goal)) return [];
  if (start.x === goal.x && start.y === goal.y) return [];

  const startKey = posKey(start);
  const goalKey = posKey(goal);

  const open = new Map<string, NodeRecord>();
  const closed = new Set<string>();
  const allNodes = new Map<string, NodeRecord>();

  const startNode: NodeRecord = {
    pos: start,
    g: 0,
    f: distanceBetween(start, goal),
    parent: null,
  };
  open.set(startKey, startNode);
  allNodes.set(startKey, startNode);

  let bestPartialNode: NodeRecord = startNode;
  let bestPartialDist = distanceBetween(start, goal);

  while (open.size > 0) {
    let currentKey = '';
    let current: NodeRecord | null = null;
    for (const [k, node] of open.entries()) {
      if (!current || node.f < current.f) {
        current = node;
        currentKey = k;
      }
    }
    if (!current) break;

    if (currentKey === goalKey) {
      return reconstructPath(allNodes, currentKey, startKey);
    }

    open.delete(currentKey);
    closed.add(currentKey);

    const distToGoal = distanceBetween(current.pos, goal);
    if (distToGoal < bestPartialDist) {
      bestPartialDist = distToGoal;
      bestPartialNode = current;
    }

    for (const d of DIRECTIONS) {
      const next: GridPos = { x: current.pos.x + d.x, y: current.pos.y + d.y };
      if (!isWalkable(grid, next)) continue;

      const nextKey = posKey(next);
      if (closed.has(nextKey)) continue;

      // Prevent diagonal corner cutting across walls/half-cover
      if (d.x !== 0 && d.y !== 0) {
        const adj1 = { x: current.pos.x + d.x, y: current.pos.y };
        const adj2 = { x: current.pos.x, y: current.pos.y + d.y };
        if (!isWalkable(grid, adj1) || !isWalkable(grid, adj2)) {
          continue;
        }
      }

      if (nextKey !== goalKey && blockedKeys.has(nextKey)) {
        continue;
      }
      if (nextKey === goalKey && blockedKeys.has(nextKey)) {
        continue;
      }

      const tileMultiplier = grid[next.y][next.x] === 'DIFFICULT' ? 2.0 : 1.0;
      const tentativeG = current.g + d.cost * tileMultiplier;
      const existing = allNodes.get(nextKey);

      if (!existing || tentativeG < existing.g) {
        const nextNode: NodeRecord = {
          pos: next,
          g: tentativeG,
          f: tentativeG + distanceBetween(next, goal),
          parent: currentKey,
        };
        allNodes.set(nextKey, nextNode);
        open.set(nextKey, nextNode);
      }
    }
  }

  // Fallback: move toward closest reachable cell if goal is blocked/sealed
  if (bestPartialNode.pos.x !== start.x || bestPartialNode.pos.y !== start.y) {
    return reconstructPath(allNodes, posKey(bestPartialNode.pos), startKey);
  }
  return [];
}

function reconstructPath(
  allNodes: Map<string, NodeRecord>,
  endKey: string,
  startKey: string
): GridPos[] {
  const path: GridPos[] = [];
  let cursorKey: string | null = endKey;
  while (cursorKey && cursorKey !== startKey) {
    const node = allNodes.get(cursorKey);
    if (!node) break;
    path.push(node.pos);
    cursorKey = node.parent;
  }
  return path.reverse();
}

export function findTacticalCoverTile(
  grid: TileType[][],
  origin: GridPos,
  threatPos: GridPos,
  maxRadius: number,
  occupiedKeys: Set<string>,
  preferredMaxRange?: number
): GridPos | null {
  let bestTile: GridPos | null = null;
  let bestScore = -Infinity;

  const height = grid.length;
  const width = grid[0]?.length ?? 0;

  for (let y = Math.max(0, origin.y - maxRadius); y <= Math.min(height - 1, origin.y + maxRadius); y++) {
    for (let x = Math.max(0, origin.x - maxRadius); x <= Math.min(width - 1, origin.x + maxRadius); x++) {
      const candidate = { x, y };
      if (!isWalkable(grid, candidate)) continue;
      const key = posKey(candidate);
      if (occupiedKeys.has(key) && (candidate.x !== origin.x || candidate.y !== origin.y)) continue;

      const cover = evaluateCoverAgainst(grid, candidate, threatPos);
      if (cover === 'NONE') continue;

      const los = hasLineOfSight(grid, candidate, threatPos);
      const distFromOrigin = distanceBetween(origin, candidate);
      const distToThreat = distanceBetween(candidate, threatPos);

      let score = cover === 'HALF_COVER' ? 10 : 6;
      score += los ? 5 : -2;
      score -= distFromOrigin * 0.7;
      if (preferredMaxRange !== undefined && distToThreat > preferredMaxRange) {
        score -= (distToThreat - preferredMaxRange) * 1.5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestTile = candidate;
      }
    }
  }

  return bestTile;
}

export function findFlankTile(
  grid: TileType[][],
  unitPos: GridPos,
  targetPos: GridPos,
  side: 'LEFT' | 'RIGHT' | 'AUTO',
  idealRange: number,
  occupiedKeys: Set<string>
): GridPos | null {
  const vx = unitPos.x - targetPos.x;
  const vy = unitPos.y - targetPos.y;
  const baseAngle = Math.atan2(vy, vx);

  const offsets =
    side === 'LEFT'
      ? [Math.PI * 0.45, Math.PI * 0.65, -Math.PI * 0.45]
      : side === 'RIGHT'
        ? [-Math.PI * 0.45, -Math.PI * 0.65, Math.PI * 0.45]
        : [Math.PI * 0.5, -Math.PI * 0.5, Math.PI * 0.7, -Math.PI * 0.7];

  let bestTile: GridPos | null = null;
  let bestScore = -Infinity;
  const clampedRange = Math.max(2.5, Math.min(idealRange - 0.5, 5));

  for (const offset of offsets) {
    for (const r of [clampedRange, clampedRange - 1, clampedRange + 1]) {
      const cx = Math.round(targetPos.x + Math.cos(baseAngle + offset) * r);
      const cy = Math.round(targetPos.y + Math.sin(baseAngle + offset) * r);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const candidate = { x: cx + dx, y: cy + dy };
          if (!isWalkable(grid, candidate)) continue;
          const key = posKey(candidate);
          if (occupiedKeys.has(key) && (candidate.x !== unitPos.x || candidate.y !== unitPos.y)) continue;

          const path = findPathAStar(grid, unitPos, candidate, occupiedKeys);
          if (path.length === 0 && (candidate.x !== unitPos.x || candidate.y !== unitPos.y)) continue;

          const los = hasLineOfSight(grid, candidate, targetPos);
          const cover = evaluateCoverAgainst(grid, candidate, targetPos);
          let score = los ? 8 : 1;
          score += cover === 'HALF_COVER' ? 6 : cover === 'CORNER_COVER' ? 3 : 0;
          score -= path.length * 0.45;
          if (score > bestScore) {
            bestScore = score;
            bestTile = candidate;
          }
        }
      }
    }
  }

  return bestTile;
}
