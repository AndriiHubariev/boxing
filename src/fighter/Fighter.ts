import * as THREE from 'three';
import type { PunchDef, PunchType } from '../config/punches';
import { V } from '../core/util';

export interface ActivePunch {
  p: PunchDef;
  type: PunchType;
  body: boolean;
  t: number;
  slow: number;
  done: boolean;
  /** set once the AI has had its chance to react to it */
  seen?: boolean;
}

export interface FighterStats { thrown: number; landed: number; power: number; dmg: number; kd: number }
export interface FighterLook { skin: number; trunk: number; belt: number; glove: number; hair: number }

/** Pure gameplay state of one boxer. Rendering lives in FighterRig. */
export class Fighter {
  // transform & motion
  pos = V();
  vel = V();
  yaw = 0;
  /** desired movement in local space: x = left, z = forward, each -1..1 */
  move = V();
  bobT = Math.random() * 6;
  phase = 0;

  // animated pose (local frame)
  gL = V();
  gR = V();
  tw = 0;
  ln = 0;
  hd = 0;
  bhl = 0;
  hookL = 0;
  hookR = 0;
  snap = V();
  snapV = V();

  // defence
  slip = 0;
  slipT = 0;
  slipTimer = 0;
  slipCd = 0;
  block = 0;
  blocking = false;

  // offence
  punch: ActivePunch | null = null;
  queue: [PunchType, boolean] | null = null;

  // condition
  health = 100;
  cap = 100;
  body = 100;
  stam = 100;
  stun = 0;
  down = false;
  fall = 0;
  lastHit = 9;
  counterWin = 0;
  kdTotal = 0;
  getUpAt = 0;
  dmgMul = 1;

  // scoring
  stats: FighterStats = { thrown: 0, landed: 0, power: 0, dmg: 0, kd: 0 };
  rd = 0;
  rkd = 0;
  rl = 0;
  rt = 0;

  constructor(public name: string, public look: FighterLook) {}

  /** Put the fighter in their corner of the centre line. `full` also resets the whole fight. */
  reset(z: number, full: boolean) {
    this.pos.set(0, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = z < 0 ? 0 : Math.PI;
    this.punch = null;
    this.queue = null;
    this.stun = 0;
    this.down = false;
    this.fall = 0;
    this.lastHit = 9;
    this.counterWin = 0;
    this.snap.set(0, 0, 0);
    this.snapV.set(0, 0, 0);
    this.slip = this.slipT = this.slipTimer = 0;
    this.block = 0;
    this.blocking = false;
    this.rd = this.rkd = this.rl = this.rt = 0;
    if (full) {
      this.health = this.cap = this.body = this.stam = 100;
      this.kdTotal = 0;
      this.stats = { thrown: 0, landed: 0, power: 0, dmg: 0, kd: 0 };
    }
  }

  distanceTo(o: Fighter) {
    return this.pos.distanceTo(o.pos);
  }

  /** Unit vector pointing away from `o`, flattened to the floor. */
  awayFrom(o: Fighter, out = new THREE.Vector3()) {
    return out.subVectors(this.pos, o.pos).setY(0).normalize();
  }
}
