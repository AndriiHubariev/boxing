import { Fighter } from '../fighter/Fighter';
import { updateFighter, startPunch, slip, constrain, type CombatHooks } from '../fighter/combat';
import { AIController } from '../ai/AIController';
import { TUNING as T, DIFFICULTY, type DiffKey } from '../config/tuning';
import type { PlayerCommands } from '../input/Input';
import { V, clamp, rnd, fmtClock } from '../core/util';
import { emit } from '../core/events';

export type MatchState = 'menu' | 'ready' | 'fight' | 'count' | 'break' | 'over';

export interface RoundRecord {
  p: number; o: number;     // damage landed by player / opponent
  pk: number; ok: number;   // knockdowns suffered by player / opponent
  pl: number; pt: number;   // player landed / thrown
  ol: number; ot: number;
  pCap: number; oCap: number;
}

const START_Z = 1.3;

/** Rules of a bout: rounds, clock, knockdowns, referee count, judges. */
export class Match implements CombatHooks {
  state: MatchState = 'menu';
  diff: DiffKey = 'norm';
  round = 1;
  clock = T.roundLength;
  timeScale = 1;
  private slowT = 0;
  rounds: RoundRecord[] = [];
  downed: Fighter | null = null;
  count = 0;
  private countT = 0;
  meter = 0;
  tko = false;
  private readyT = 0;
  private timers: { t: number; fn: () => void }[] = [];

  constructor(public player: Fighter, public opp: Fighter, private ai: AIController) {
    player.reset(-START_Z, true);
    opp.reset(START_Z, true);
  }

  live() { return this.state === 'fight'; }

  private after(t: number, fn: () => void) { this.timers.push({ t, fn }); }

  newFight(diff: DiffKey) {
    this.diff = diff;
    this.timers = [];
    this.player.reset(-START_Z, true);
    this.opp.reset(START_Z, true);
    this.opp.dmgMul = DIFFICULTY[diff].dmg;
    this.player.dmgMul = 1;
    this.round = 1;
    this.rounds = [];
    this.tko = false;
    this.startRound();
    emit('bell', { times: 1 });
  }

  private startRound() {
    this.player.reset(-START_Z, false);
    this.opp.reset(START_Z, false);
    this.ai.reset();
    this.clock = T.roundLength;
    this.state = 'ready';
    this.readyT = 1.6;
    emit('roundStart', { round: this.round });
    emit('pop', { text: `Раунд ${this.round}` });
  }

  nextRound() {
    this.round++;
    for (const b of [this.player, this.opp]) {
      b.cap = Math.min(100, b.cap + 10);
      b.health = Math.min(b.cap, b.health + 35);
      b.stam = 100;
      b.body = Math.min(100, b.body + 25);
    }
    this.startRound();
    emit('bell', { times: 1 });
  }

  knockdown(d: Fighter, a: Fighter) {
    d.down = true;
    d.punch = null;
    d.queue = null;
    d.health = 0;
    d.blocking = false;
    d.rkd++;
    d.kdTotal++;
    a.stats.kd++;
    this.state = 'count';
    this.downed = d;
    this.count = 0;
    this.countT = -1.3;
    this.meter = 0;
    this.slowT = 1.1;
    d.getUpAt = Math.min(11, 2 + d.kdTotal * 2.1 + (100 - d.cap) / 22 + rnd(0, 3) - (this.diff === 'easy' && d === this.opp ? 1 : 0));
    a.vel.addScaledVector(a.awayFrom(d), 2.2);
    if (d.rkd >= T.knockdownsForTko) this.tko = true;
    emit('knockdown', { a, d });
    emit('pop', { text: 'НОКДАУН!', cls: 'red' });
  }

  private getUp(d: Fighter) {
    d.down = false;
    d.cap = Math.max(T.minCap, d.cap - 12);
    d.health = Math.max(18, d.cap * .55);
    d.body = Math.max(d.body, 45);
    d.stam = Math.max(d.stam, 55);
    d.stun = 0;
    this.state = 'ready';
    this.readyT = 1.4;
    // separate the fighters around the spot where it happened
    const { player: p, opp: o } = this;
    const m = V().addVectors(p.pos, o.pos).multiplyScalar(.5);
    m.x = clamp(m.x, -1.6, 1.6);
    m.z = clamp(m.z, -1.6, 1.6);
    const dir = V().subVectors(o.pos, p.pos).setY(0).normalize();
    p.pos.copy(m).addScaledVector(dir, -1.15);
    o.pos.copy(m).addScaledVector(dir, 1.15);
    emit('getup', { d });
    emit('pop', { text: 'Бій!' });
  }

  private updateCount(dt: number, cmd: PlayerCommands) {
    const d = this.downed!;
    this.countT += dt;
    if (this.countT >= 1) {
      this.countT -= 1;
      this.count++;
      emit('count', { n: this.count });
    }
    if (d === this.player) {
      this.meter = Math.max(0, this.meter - dt * .28) + cmd.mash * .12 / (1 + .35 * (d.kdTotal - 1));
      if (!this.tko && this.meter >= 1 && this.count >= 2) return this.getUp(d);
    } else if (!this.tko && d.getUpAt < 10 && this.count >= Math.max(2, Math.floor(d.getUpAt))) {
      return this.getUp(d);
    }
    if (this.tko && this.count >= 3) return this.endFight(d === this.player ? 'lose' : 'win', 'TKO');
    if (this.count >= 10) this.endFight(d === this.player ? 'lose' : 'win', 'KO');
  }

  private endRound() {
    emit('bell', { times: 2 });
    const { player: p, opp: o } = this;
    const record: RoundRecord = { p: p.rd, o: o.rd, pk: p.rkd, ok: o.rkd, pl: p.rl, pt: p.rt, ol: o.rl, ot: o.rt, pCap: p.cap, oCap: o.cap };
    this.rounds.push(record);
    this.state = 'break';
    const last = this.round >= T.rounds;
    if (last) this.after(1.4, () => this.endFight(null, 'DEC'));
    else this.after(1.3, () => emit('roundEnd', { record, last }));
  }

  /** Three judges score 10-9 rounds; close rounds can go either way. */
  private judge(): [number, number][] {
    return [0, 1, 2].map(() => {
      let a = 0, b = 0;
      for (const r of this.rounds) {
        const diff = r.p - r.o, close = Math.abs(diff) < .12 * (r.p + r.o) + 2;
        let w = close ? (Math.random() < .5 + clamp(diff * .04, -.3, .3) ? 1 : -1) : Math.sign(diff);
        if (r.p + r.o < 1) w = 0;
        a += (w >= 0 ? 10 : 9) - r.ok;
        b += (w <= 0 ? 10 : 9) - r.pk;
      }
      return [a, b] as [number, number];
    });
  }

  private endFight(res: 'win' | 'lose' | null, how: 'KO' | 'TKO' | 'DEC') {
    this.state = 'over';
    let title: string, text: string;
    if (how === 'DEC') {
      const cards = this.judge();
      const wins = cards.filter(x => x[0] > x[1]).length, loss = cards.filter(x => x[0] < x[1]).length;
      const cs = cards.map(x => `${x[0]}–${x[1]}`).join(', ');
      const kind = (w: number, l: number) => (w === 3 ? 'одностайне' : l ? 'роздільне' : 'більшістю');
      if (wins > loss) { title = 'Перемога'; text = `Рішенням суддів (${kind(wins, loss)}): ${cs}`; }
      else if (loss > wins) { title = 'Поразка'; text = `Рішенням суддів (${kind(loss, wins)}): ${cs}`; }
      else { title = 'Нічия'; text = `Судді: ${cs}`; }
    } else {
      title = res === 'win' ? (how === 'KO' ? 'Нокаут!' : 'Технічний нокаут') : (how === 'KO' ? 'Тебе нокаутовано' : 'Технічна поразка');
      text = `${how} у ${this.round}-му раунді, ${fmtClock(T.roundLength - this.clock)} хвилини`;
    }
    emit('bell', { times: 3 });
    emit('fightEnd', { title, text, delay: how === 'DEC' ? .2 : 1.6 });
  }

  private applyCommands(cmd: PlayerCommands) {
    const p = this.player;
    p.move.set(cmd.moveX, 0, cmd.moveZ);
    p.blocking = cmd.block;
    for (const [t, body] of cmd.punches) startPunch(p, t, body);
    if (cmd.slipTap) slip(p, cmd.slipTap);
    if (cmd.lean !== null && !p.down && p.stun <= 0 && Math.abs(cmd.lean) > 0) {
      p.slip = cmd.lean;
      p.slipTimer = .08;
      p.stam = Math.max(0, p.stam - .06);
    }
  }

  /** `rdt` is real seconds; the match applies its own slow motion. */
  update(rdt: number, cmd: PlayerCommands) {
    for (const tm of this.timers) tm.t -= rdt;
    const due = this.timers.filter(tm => tm.t <= 0);
    this.timers = this.timers.filter(tm => tm.t > 0);
    due.forEach(tm => tm.fn());

    if (this.slowT > 0) { this.slowT -= rdt; this.timeScale = .3; }
    else this.timeScale += (1 - this.timeScale) * (1 - Math.exp(-rdt * 4));
    const dt = rdt * this.timeScale;
    const { player: p, opp: o } = this;

    if (this.state === 'fight') {
      this.applyCommands(cmd);
      this.ai.update(o, p, dt, DIFFICULTY[this.diff]);
      updateFighter(p, o, dt, true, this);
      updateFighter(o, p, dt, true, this);
      this.clock -= dt;
      if (this.clock <= 0 && this.state === 'fight') { this.clock = 0; this.endRound(); }
    } else {
      for (const f of [p, o]) { f.move.set(0, 0, 0); f.blocking = false; }
      updateFighter(p, o, dt, false, this);
      updateFighter(o, p, dt, false, this);
      if (this.state === 'count') this.updateCount(dt, cmd);
      if (this.state === 'ready') {
        this.readyT -= dt;
        if (this.readyT <= 0) {
          this.state = 'fight';
          if (this.clock >= T.roundLength - .01) emit('pop', { text: 'Бій!' });
        }
      }
    }
    constrain(p, o);
  }
}
