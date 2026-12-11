import type { Fighter } from '../fighter/Fighter';
import type { PunchType } from '../config/punches';
import type { DiffDef } from '../config/tuning';
import { startPunch, slip } from '../fighter/combat';
import { clamp, rnd, pick } from '../core/util';

type Combo = [PunchType, boolean][];
const c = (...xs: (PunchType | [PunchType, 1])[]): Combo => xs.map(x => (Array.isArray(x) ? [x[0], true] : [x, false]));

const COMBOS: Combo[] = [
  c('jab'), c('jab', 'cross'), c('jab', 'jab', 'cross'), c('jab', 'cross', 'hook'),
  c('cross', 'hook'), c(['hook', 1], 'hook'), c('jab', 'upper'), c('upper', 'hook'),
  c(['jab', 1], 'cross'), c(['cross', 1], 'hook'), c('jab', ['cross', 1], 'hook'),
  c('jab', 'cross', 'hook', 'hookR'), c('hook', 'hookR'), c('upperL', 'cross'),
  c('jab', ['hookR', 1]), c('cross', 'hook', 'upper'),
];

/** Opponent brain: reacts to incoming punches, manages distance, throws combos. */
export class AIController {
  private think = 1;
  private plan: Combo = [];
  private react = 0;
  private kind: 'slip' | 'block' = 'block';
  private blockT = 0;
  private dir = 1;
  private dirT = 0;
  private want = 1;

  reset() {
    this.plan = [];
    this.think = 1;
    this.react = 0;
    this.blockT = 0;
  }

  update(b: Fighter, o: Fighter, dt: number, D: DiffDef) {
    // react to the punch the opponent just started
    if (o.punch && !o.punch.seen) {
      o.punch.seen = true;
      const chance = D.react * (b.health < 40 ? 1.2 : 1) * (b.stun > 0 ? .3 : 1);
      if (Math.random() < chance) {
        this.react = D.delay * rnd(.8, 1.3);
        this.kind = o.punch.p.kind === 'straight' && !o.punch.body && Math.random() < .45 ? 'slip' : 'block';
      }
    }
    if (this.react > 0) {
      this.react -= dt;
      if (this.react <= 0) {
        if (this.kind === 'slip') slip(b, Math.random() < .5 ? 1 : -1);
        else this.blockT = rnd(.35, .6);
      }
    }
    this.blockT -= dt;
    b.blocking = this.blockT > 0 || (b.stam < 15 && !this.plan.length);

    // footwork: hold a preferred distance and circle
    const dist = b.distanceTo(o);
    this.dirT -= dt;
    if (this.dirT <= 0) {
      this.dir = Math.random() < .5 ? -1 : 1;
      this.dirT = rnd(.8, 2.4);
      this.want = .95 + (b.health < 35 ? .45 : 0) + rnd(-.1, .2) - D.aggr * .12;
    }
    b.move.set(this.dir * .55, 0, clamp((dist - this.want) * 2.5, -1, 1));

    // execute the current combo
    if (this.plan.length && b.stun <= 0 && (!b.punch || (b.punch.done && !b.queue))) {
      const [t, body] = this.plan.shift()!;
      startPunch(b, t, body);
    }

    // choose the next combo
    this.think -= dt;
    if (this.think <= 0 && !this.plan.length && !b.punch) {
      this.think = D.cool * rnd(.6, 1.4) * (1.5 - b.stam / 100 * .6);
      if (dist < 1.18 && b.stam > 12 && b.stun <= 0) {
        let pool = COMBOS.filter(cb => dist < .92 || cb[0][0] === 'jab' || cb[0][0] === 'cross');
        if (o.stun > 0 || o.stam < 25) pool = pool.filter(cb => cb.length > 1);
        let plan: Combo = pick(pool).map(([t, bd]) => [t, bd]);
        if (o.blocking && Math.random() < .5) plan = plan.map(([t]) => [t, Math.random() < .6]);
        this.plan = plan;
        if (Math.random() < D.aggr * .5) this.think *= .5;
      }
    }
  }
}
