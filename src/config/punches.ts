/**
 * Punch definitions. Positions are in the fighter's local frame:
 * +x = fighter's LEFT (lead side for orthodox), +y = up from the floor, +z = toward the opponent.
 * Timings are seconds at full stamina: w = wind-up, s = strike travel, hd = hold at full extension, r = recovery.
 * Values were tuned in the browser prototype; change them here only.
 */
export type PunchType = 'jab' | 'cross' | 'hook' | 'hookR' | 'upperL' | 'upper';
export type PunchKind = 'straight' | 'hook' | 'upper';
export type Hand = 'L' | 'R';
export type Vec3 = readonly [number, number, number];

export interface PunchDef {
  name: string;
  h: Hand;
  w: number;
  s: number;
  hd: number;
  r: number;
  cost: number;
  dmg: number;
  reach: number;
  wind: Vec3 | null;
  hit: Vec3;
  /** torso twist at end of wind-up / at impact */
  tw: readonly [number, number];
  /** forward lean at end of wind-up / at impact */
  ln: readonly [number, number];
  kind: PunchKind;
}

export const PUNCHES: Record<PunchType, PunchDef> = {
  jab:    { name: 'Джеб',           h: 'L', w: .035, s: .075, hd: .04, r: .15, cost: 4, dmg: 4,  reach: 1.12, wind: null,             hit: [.06, 1.55, .8],   tw: [0, -.18],   ln: [0, .06],    kind: 'straight' },
  cross:  { name: 'Прямий',         h: 'R', w: .06,  s: .09,  hd: .05, r: .21, cost: 7, dmg: 8,  reach: 1.16, wind: [-.17, 1.48, .12], hit: [-.03, 1.56, .84], tw: [-.1, .55],   ln: [0, .14],    kind: 'straight' },
  hook:   { name: 'Хук лівою',      h: 'L', w: .1,   s: .1,   hd: .05, r: .23, cost: 8, dmg: 10, reach: .9,   wind: [.46, 1.47, .26],  hit: [-.1, 1.53, .55],  tw: [.25, -.5],   ln: [.02, .08],  kind: 'hook' },
  hookR:  { name: 'Хук правою',     h: 'R', w: .12,  s: .11,  hd: .05, r: .25, cost: 9, dmg: 11, reach: .9,   wind: [-.46, 1.47, .18], hit: [.1, 1.53, .55],   tw: [-.3, .6],    ln: [.02, .1],   kind: 'hook' },
  upperL: { name: 'Аперкот лівою',  h: 'L', w: .1,   s: .09,  hd: .05, r: .24, cost: 8, dmg: 9,  reach: .82,  wind: [.16, 1.07, .28],  hit: [.03, 1.63, .55],  tw: [.2, -.3],    ln: [.2, -.03],  kind: 'upper' },
  upper:  { name: 'Аперкот правою', h: 'R', w: .12,  s: .1,   hd: .05, r: .26, cost: 9, dmg: 11, reach: .82,  wind: [-.16, 1.05, .25], hit: [-.03, 1.64, .55], tw: [-.25, .4],   ln: [.22, -.04], kind: 'upper' },
};

export const GUARD = { L: [.13, 1.46, .3] as Vec3, R: [-.15, 1.5, .2] as Vec3 };
export const BLOCK_GUARD = { L: [.085, 1.62, .25] as Vec3, R: [-.085, 1.62, .25] as Vec3 };

/** Body shots: hands aim this much lower, torso leans and knees bend more. */
export const BODY_SHOT = { drop: -.42, lean: .24, hip: .12 };
