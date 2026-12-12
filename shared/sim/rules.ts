/**
 * Gameplay tuning numbers. Shared so the client can predict exactly what the server decides.
 * Distances in meters, times in seconds, oil in units (0–100).
 */
export const RULES = {
  tickHz: 30,

  playerRadius: 0.4,
  walkSpeed: 4,
  sprintSpeed: 6.5,
  carrySpeedMultiplier: 0.7,
  downedSpeed: 1.3,
  jumpSpeed: 5.5,
  gravity: 18,

  oilMax: 100,
  oilDrainPerSecond: 0.9,
  oilSprintDrainPerSecond: 2.2,
  oilCanAmount: 45,

  shareRatePerSecond: 22,
  shareRange: 2.6,
  shareMinGiverOil: 8,
  reviveOil: 15,

  interactRange: 2.2,
  raftRadius: 5.5,
  bellRange: 2.5,

  runSeconds: 480,

  gloomSpeed: 2.7,
  gloomFleeSpeed: 3.6,
  gloomContactRange: 0.9,
  gloomOilDamage: 25,
  gloomMax: 14,
  gloomDespawnDistance: 45,
  /** Glooms flee inside this fraction of a lantern's radius. Falls over the run: they get bolder. */
  /** Glooms keep away from a lantern with more oil than this; it rises as the tide nears. */
  gloomCourageStart: 25,
  gloomCourageEnd: 60,
};

export const FIXED_DT = 1 / RULES.tickHz;

/** Radius in meters that a lantern lights. Gameplay (glooms) and rendering both use it. */
export function lightRadius(oil: number, downed: boolean): number {
  if (downed) return 1.5;
  return 2.5 + (Math.max(0, Math.min(RULES.oilMax, oil)) / RULES.oilMax) * 9.5;
}

export interface SpeedFactors {
  sprint: boolean;
  carrying: boolean;
  downed: boolean;
  oil: number;
}

export function moveSpeed(f: SpeedFactors): number {
  if (f.downed) return RULES.downedSpeed;
  const base = f.sprint && f.oil > 0 ? RULES.sprintSpeed : RULES.walkSpeed;
  return f.carrying ? base * RULES.carrySpeedMultiplier : base;
}

/** Oil above which a lantern keeps glooms away, at a moment in the run (0 = start, 1 = end). */
export function gloomCourageOil(runProgress: number): number {
  const t = Math.max(0, Math.min(1, runProgress));
  return RULES.gloomCourageStart + (RULES.gloomCourageEnd - RULES.gloomCourageStart) * t;
}

/** Seconds between gloom spawns: rare at the start, frequent near the end. */
export function gloomSpawnInterval(runProgress: number): number {
  return Math.max(2.2, 8 - 5.8 * Math.max(0, Math.min(1, runProgress)));
}
