import { UnitRole } from '../types/simulation';

export interface RoleStatBlock {
  maxHp: number;
  range: number;
  moveSpeed: number; // cells per second in Real-Time
  turnMovePoints: number; // max steps per turn in Turn-Based
  fireCooldown: number; // seconds between shots
  damage: number;
  accuracy: number;
  suppressionPower: number;
}

export const ROLE_STATS: Record<UnitRole, RoleStatBlock> = {
  ASSAULT: {
    maxHp: 100,
    range: 5.5,
    moveSpeed: 3.2,
    turnMovePoints: 4,
    fireCooldown: 0.85,
    damage: 24,
    accuracy: 0.78,
    suppressionPower: 0.22,
  },
  SNIPER: {
    maxHp: 70,
    range: 11.5,
    moveSpeed: 2.3,
    turnMovePoints: 3,
    fireCooldown: 1.75,
    damage: 46,
    accuracy: 0.9,
    suppressionPower: 0.28,
  },
  HEAVY: {
    maxHp: 150,
    range: 6.5,
    moveSpeed: 2.0,
    turnMovePoints: 3,
    fireCooldown: 0.6,
    damage: 16,
    accuracy: 0.66,
    suppressionPower: 0.55,
  },
};
