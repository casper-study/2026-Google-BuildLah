import {
  Faction,
  FactionPerceptionSnapshot,
  FriendlyUnitSummary,
  GridPos,
  KnownEnemySummary,
  Language,
  TileType,
  UnitState,
  CommanderDecision,
} from '../types/simulation';
import {
  distanceBetween,
  evaluateCoverAgainst,
  findObjectives,
  hasLineOfSight,
  inBounds,
  isAdjacentToAnyCover,
  isWalkable,
} from './grid';

function tileChar(tile: TileType): string {
  switch (tile) {
    case 'WALL':
      return '#';
    case 'HALF_COVER':
      return '=';
    case 'DIFFICULT':
      return '~';
    case 'OBJECTIVE':
      return '★';
    default:
      return '.';
  }
}

export function encodeAsciiMap(grid: TileType[][], units: UnitState[]): string {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;

  const unitAt = new Map<string, string>();
  for (const u of units) {
    if (u.hp > 0) {
      unitAt.set(`${u.pos.x},${u.pos.y}`, u.id);
    }
  }

  const headerCols = Array.from({ length: width }, (_, x) => x.toString().padStart(2, ' ')).join(' ');
  const lines: string[] = [`    ${headerCols}`];

  for (let y = 0; y < height; y++) {
    const rowLabel = y.toString().padStart(2, ' ');
    const cells: string[] = [];
    for (let x = 0; x < width; x++) {
      const uid = unitAt.get(`${x},${y}`);
      if (uid) {
        cells.push(uid.slice(0, 2).padStart(2, ' '));
      } else {
        cells.push(` ${tileChar(grid[y][x])}`);
      }
    }
    lines.push(`${rowLabel}  ${cells.join(' ')}`);
  }

  return lines.join('\n');
}

function findNearbyCoverCoords(grid: TileType[][], origin: GridPos, radius = 4): GridPos[] {
  const candidates: { pos: GridPos; dist: number }[] = [];
  for (let y = origin.y - radius; y <= origin.y + radius; y++) {
    for (let x = origin.x - radius; x <= origin.x + radius; x++) {
      const p = { x, y };
      if (!inBounds(grid, p) || !isWalkable(grid, p)) continue;
      if (isAdjacentToAnyCover(grid, p)) {
        candidates.push({ pos: p, dist: distanceBetween(origin, p) });
      }
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates.slice(0, 2).map((c) => c.pos);
}

export function buildPerceptionSnapshot(params: {
  faction: Faction;
  grid: TileType[][];
  units: UnitState[];
  turn: number;
  elapsedSeconds: number;
  userCommand: string;
  language: Language;
  previousDecision: CommanderDecision | null;
}): FactionPerceptionSnapshot {
  const { faction, grid, units, turn, elapsedSeconds, userCommand, language, previousDecision } = params;
  const aliveAllies = units.filter((u) => u.faction === faction && u.hp > 0);
  const aliveEnemies = units.filter((u) => u.faction !== faction && u.hp > 0);

  const friendlyUnits: FriendlyUnitSummary[] = aliveAllies.map((ally) => {
    const visibleEnemies = aliveEnemies
      .filter((enemy) => hasLineOfSight(grid, ally.pos, enemy.pos))
      .map((enemy) => ({
        id: enemy.id,
        role: enemy.role,
        pos: { ...enemy.pos },
        hp: Math.round(enemy.hp),
        maxHp: enemy.maxHp,
        distance: Number(distanceBetween(ally.pos, enemy.pos).toFixed(1)),
        inCover: evaluateCoverAgainst(grid, enemy.pos, ally.pos) !== 'NONE',
        coverFromMe: evaluateCoverAgainst(grid, enemy.pos, ally.pos),
      }))
      .sort((a, b) => a.distance - b.distance);

    return {
      id: ally.id,
      role: ally.role,
      pos: { ...ally.pos },
      hp: Math.round(ally.hp),
      maxHp: ally.maxHp,
      suppressed: ally.suppression > 0.35,
      inCover: ally.inCover,
      currentAction: ally.currentOrder?.action ?? null,
      visibleEnemies,
      nearbyCoverTiles: findNearbyCoverCoords(grid, ally.pos, 4),
    };
  });

  const knownEnemies: KnownEnemySummary[] = aliveEnemies.map((enemy) => {
    const visibleToAnyAlly = aliveAllies.some((ally) => hasLineOfSight(grid, ally.pos, enemy.pos));
    const minDist =
      aliveAllies.length > 0
        ? Math.min(...aliveAllies.map((ally) => distanceBetween(ally.pos, enemy.pos)))
        : 99;
    return {
      id: enemy.id,
      role: enemy.role,
      pos: { ...enemy.pos },
      hp: Math.round(enemy.hp),
      maxHp: enemy.maxHp,
      inCover: enemy.inCover,
      visibleToAnyAlly,
      minDistanceToSquad: Number(minDist.toFixed(1)),
    };
  });

  return {
    faction,
    turn,
    elapsedSeconds: Number(elapsedSeconds.toFixed(1)),
    gridWidth: grid[0]?.length ?? 0,
    gridHeight: grid.length,
    grid,
    asciiMap: encodeAsciiMap(grid, units),
    friendlyUnits,
    knownEnemies,
    objectives: findObjectives(grid),
    userCommand,
    language,
    previousDecision,
  };
}
