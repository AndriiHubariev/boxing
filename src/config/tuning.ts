/** Global gameplay numbers (tuned in the prototype). */
export const TUNING = {
  roundLength: 60,
  rounds: 3,
  ringHalf: 2.85,
  minDistance: .62,

  moveSpeed: 1.75,
  moveSpeedBlocking: 1.05,

  staminaRegen: 13,
  staminaRegenBlocking: 5,
  blockDrain: 1.5,
  whiffCost: 3,
  slipCost: 3,
  slipTime: .38,
  slipCooldown: .55,

  healthRegen: 1.6,
  healthRegenDelay: 1.6,
  bodyRegen: .5,
  capLossPerDamage: .3,
  minCap: 20,

  counterMul: 1.6,
  counterWindowMul: 1.35,
  counterWindow: .75,
  blockedHeadMul: .08,
  blockedBodyMul: .6,

  knockdownsForTko: 3,
};

export type DiffKey = 'easy' | 'norm' | 'hard';
export interface DiffDef { react: number; delay: number; cool: number; aggr: number; dmg: number }

export const DIFFICULTY: Record<DiffKey, DiffDef> = {
  easy: { react: .22, delay: .22, cool: 1.15, aggr: .3, dmg: .8 },
  norm: { react: .4, delay: .15, cool: .8, aggr: .6, dmg: 1 },
  hard: { react: .6, delay: .1, cool: .55, aggr: .9, dmg: 1.15 },
};
