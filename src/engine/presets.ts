import { Faction, GridPos, Language, TileType, UnitRole, UnitState } from '../types/simulation';
import { createEmptyGrid, isAdjacentToAnyCover } from './grid';
import { ROLE_STATS } from './units';

export interface PresetScenario {
  id: string;
  name: Record<Language, string>;
  description: Record<Language, string>;
  defaultCommand: Record<Language, string>;
  build: () => {
    grid: TileType[][];
    units: UnitState[];
  };
}

function makeUnit(
  id: string,
  faction: Faction,
  role: UnitRole,
  pos: GridPos,
  grid: TileType[][]
): UnitState {
  const stats = ROLE_STATS[role];
  return {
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
    inCover: isAdjacentToAnyCover(grid, pos),
  };
}

function paintRect(
  grid: TileType[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tile: TileType
): void {
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if (grid[y] && grid[y][x] !== undefined) {
        grid[y][x] = tile;
      }
    }
  }
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'crossroad_ambush',
    name: { zh: '十字巷戰 (預設)', en: 'Crossroad Ambush' },
    description: {
      zh: '3v3 標準小隊巷戰：中路半掩體對峙、左側牆體迂迴路線與右側減速瓦礫區。',
      en: '3v3 urban skirmish with central half-cover, left flanking alley, and right rubble zone.',
    },
    defaultCommand: {
      zh: 'H1 正面壓制中路掩體，S1 遠距警戒，A1 利用左側牆體包抄敵軍側翼並奪取 ★。',
      en: 'H1 suppress center cover, S1 hold long-range Overwatch, A1 flank via the left wall toward ★.',
    },
    build: () => {
      const grid = createEmptyGrid(16, 12);
      // Left wall separating flank alley from mid-lane
      paintRect(grid, 4, 2, 4, 7, 'WALL');
      // Right building block
      paintRect(grid, 11, 3, 12, 6, 'WALL');
      // Central cover islands
      paintRect(grid, 6, 5, 8, 5, 'HALF_COVER');
      paintRect(grid, 6, 8, 7, 8, 'HALF_COVER');
      paintRect(grid, 9, 3, 10, 3, 'HALF_COVER');
      paintRect(grid, 1, 5, 2, 5, 'HALF_COVER');
      // Difficult rubble on right flank
      paintRect(grid, 13, 4, 14, 7, 'DIFFICULT');
      // Objective
      grid[1][13] = 'OBJECTIVE';

      const units: UnitState[] = [
        makeUnit('H1', 'BLUE', 'HEAVY', { x: 6, y: 9 }, grid),
        makeUnit('A1', 'BLUE', 'ASSAULT', { x: 2, y: 10 }, grid),
        makeUnit('S1', 'BLUE', 'SNIPER', { x: 10, y: 10 }, grid),
        makeUnit('E1', 'RED', 'HEAVY', { x: 7, y: 4 }, grid),
        makeUnit('E2', 'RED', 'ASSAULT', { x: 10, y: 2 }, grid),
        makeUnit('E3', 'RED', 'SNIPER', { x: 13, y: 1 }, grid),
      ];
      return { grid, units };
    },
  },
  {
    id: 'corridor_breach',
    name: { zh: '走廊突破 (劇本 A：動態開牆)', en: 'Corridor Breach (Demo A)' },
    description: {
      zh: '中央重兵封鎖狹長走廊。試著在戰鬥中途用橡皮擦拆掉左側牆壁 (x=3) 製造缺口，觀察 AI 立刻改道包抄！',
      en: 'Heavily defended central choke. Erase part of the left wall (x=3) mid-battle to watch the AI spot the breach!',
    },
    defaultCommand: {
      zh: '測試敵方中路火力強度，尋找可行的突破側翼並消滅守軍。',
      en: 'Probe the center choke point, look for any viable flanking breach, and neutralize defenders.',
    },
    build: () => {
      const grid = createEmptyGrid(16, 12);
      // Long vertical left wall (user can breach this mid-battle!)
      paintRect(grid, 3, 1, 3, 10, 'WALL');
      // Right solid wall creating central corridor
      paintRect(grid, 11, 1, 11, 10, 'WALL');
      // Central defensive line
      paintRect(grid, 5, 4, 9, 4, 'HALF_COVER');
      paintRect(grid, 5, 8, 6, 8, 'HALF_COVER');
      paintRect(grid, 8, 8, 9, 8, 'HALF_COVER');
      grid[1][7] = 'OBJECTIVE';

      const units: UnitState[] = [
        makeUnit('H1', 'BLUE', 'HEAVY', { x: 6, y: 9 }, grid),
        makeUnit('A1', 'BLUE', 'ASSAULT', { x: 4, y: 10 }, grid),
        makeUnit('A2', 'BLUE', 'ASSAULT', { x: 9, y: 9 }, grid),
        makeUnit('E1', 'RED', 'HEAVY', { x: 6, y: 3 }, grid),
        makeUnit('E2', 'RED', 'HEAVY', { x: 8, y: 3 }, grid),
        makeUnit('E3', 'RED', 'SNIPER', { x: 7, y: 1 }, grid),
      ];
      return { grid, units };
    },
  },
  {
    id: 'stronghold_assault',
    name: { zh: '據點強攻 (劇本 B：雙翼包夾)', en: 'Stronghold Assault (Demo B)' },
    description: {
      zh: '敵軍駐守上方強化據點，由 1 重裝 + 2 突擊手執行雙翼包夾與壓制協同。',
      en: 'Fortified northern compound defended by 3 hostiles against 1 Heavy + 2 Assaults.',
    },
    defaultCommand: {
      zh: '重裝正面壓制據點入口，兩名突擊手分從左右翼切入清除守軍。',
      en: 'Heavy pins the stronghold entrance while both Assaults execute a double-wing flank.',
    },
    build: () => {
      const grid = createEmptyGrid(16, 12);
      // Compound walls with side entrances
      paintRect(grid, 4, 3, 11, 3, 'HALF_COVER');
      paintRect(grid, 4, 1, 4, 2, 'WALL');
      paintRect(grid, 11, 1, 11, 2, 'WALL');
      // Mid approach cover
      paintRect(grid, 7, 7, 8, 7, 'HALF_COVER');
      paintRect(grid, 2, 6, 3, 6, 'HALF_COVER');
      paintRect(grid, 12, 6, 13, 6, 'HALF_COVER');
      paintRect(grid, 5, 5, 5, 6, 'WALL');
      paintRect(grid, 10, 5, 10, 6, 'WALL');
      grid[1][7] = 'OBJECTIVE';

      const units: UnitState[] = [
        makeUnit('H1', 'BLUE', 'HEAVY', { x: 7, y: 9 }, grid),
        makeUnit('A1', 'BLUE', 'ASSAULT', { x: 2, y: 9 }, grid),
        makeUnit('A2', 'BLUE', 'ASSAULT', { x: 13, y: 9 }, grid),
        makeUnit('E1', 'RED', 'HEAVY', { x: 7, y: 2 }, grid),
        makeUnit('E2', 'RED', 'ASSAULT', { x: 5, y: 2 }, grid),
        makeUnit('E3', 'RED', 'ASSAULT', { x: 10, y: 2 }, grid),
      ];
      return { grid, units };
    },
  },
  {
    id: 'solo_operative',
    name: { zh: '孤狼潛行突破 (單一 NPC)', en: 'Solo Operative (1v3)' },
    description: {
      zh: '展示 AI 如何指揮單一突擊手利用多房間牆體切斷敵方火網，逐個擊破 3 名分散守衛。',
      en: 'Showcases single-NPC AI tactics: breaking crossfire LoS with walls and picking off 3 scattered guards.',
    },
    defaultCommand: {
      zh: '單兵潛行滲透，避免同時面對多名敵軍，善用掩體逐個擊破並抵達 ★。',
      en: 'Solo stealth: isolate targets using walls to avoid crossfire and reach ★.',
    },
    build: () => {
      const grid = createEmptyGrid(16, 12);
      // Multi-room layout
      paintRect(grid, 5, 0, 5, 4, 'WALL');
      paintRect(grid, 5, 7, 5, 10, 'WALL');
      paintRect(grid, 10, 2, 10, 8, 'WALL');
      paintRect(grid, 7, 5, 8, 5, 'HALF_COVER');
      paintRect(grid, 2, 4, 3, 4, 'HALF_COVER');
      paintRect(grid, 12, 4, 13, 4, 'HALF_COVER');
      grid[1][14] = 'OBJECTIVE';

      const units: UnitState[] = [
        makeUnit('A1', 'BLUE', 'ASSAULT', { x: 1, y: 10 }, grid),
        makeUnit('E1', 'RED', 'ASSAULT', { x: 3, y: 2 }, grid),
        makeUnit('E2', 'RED', 'ASSAULT', { x: 8, y: 4 }, grid),
        makeUnit('E3', 'RED', 'SNIPER', { x: 13, y: 2 }, grid),
      ];
      return { grid, units };
    },
  },
];
