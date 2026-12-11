import * as THREE from 'three';
import { Fighter, type ActivePunch } from './Fighter';
import { PUNCHES, GUARD, BLOCK_GUARD, BODY_SHOT, type PunchType } from '../config/punches';
import { TUNING as T } from '../config/tuning';
import { V, clamp, lerp, damp, ease } from '../core/util';
import { emit } from '../core/events';

/** What combat needs from the match running it. */
export interface CombatHooks {
  /** Punches only land while the round is live. */
  live(): boolean;
  knockdown(d: Fighter, a: Fighter): void;
}

export function startPunch(b: Fighter, type: PunchType, body: boolean) {
  if (b.down || b.stun > 0) return;
  if (b.punch) {
    // buffer one follow-up once the current punch has landed: that is how combos chain
    if (b.punch.done && !b.queue) b.queue = [type, body];
    return;
  }
  const p = PUNCHES[type];
  b.punch = { p, type, body, t: 0, slow: 1 + .55 * (1 - b.stam / 100), done: false };
  b.stam = Math.max(0, b.stam - p.cost);
  b.stats.thrown++;
  b.rt++;
  emit('throw', { f: b });
}

export function slip(b: Fighter, dir: number) {
  if (b.slipCd > 0 || b.down || b.stun > 0) return;
  b.slip = dir;
  b.slipTimer = T.slipTime;
  b.slipCd = T.slipCooldown;
  b.stam = Math.max(0, b.stam - T.slipCost);
}

function resolveHit(a: Fighter, d: Fighter, pu: ActivePunch, hooks: CombatHooks) {
  const p = pu.p;
  if (d.down || !hooks.live()) return;
  if (a.distanceTo(d) > p.reach) {
    a.stam = Math.max(0, a.stam - T.whiffCost);
    return;
  }
  const head = !pu.body;
  if (head && p.kind === 'straight' && Math.abs(d.slipT) > .5) {
    a.stam = Math.max(0, a.stam - T.whiffCost);
    d.counterWin = T.counterWindow;
    emit('slipped', { a, d });
    return;
  }
  const counter = !!(d.punch && !d.punch.done);
  let dmg = p.dmg * (.4 + .6 * a.stam / 100)
    * (counter ? T.counterMul : 1)
    * (a.counterWin > 0 ? T.counterWindowMul : 1)
    * a.dmgMul
    * (d.stun > 0 ? 1.15 : 1);

  const blocked = d.block > .6 && d.stun <= 0 && !d.punch;
  if (blocked && head) {
    d.health -= dmg * T.blockedHeadMul;
    d.stam = Math.max(0, d.stam - p.cost * .9);
    d.snapV.z -= .5;
    d.lastHit = 0;
    emit('blocked', { a, d });
    return;
  }
  if (blocked) dmg *= T.blockedBodyMul;

  a.stats.landed++;
  a.rl++;
  if (p.dmg >= 8) a.stats.power++;
  a.stats.dmg += dmg;
  a.rd += dmg;
  d.lastHit = 0;

  const k = dmg / 8;
  if (head) {
    d.health -= dmg;
    d.cap = Math.max(T.minCap, d.cap - dmg * T.capLossPerDamage);
    d.stam = Math.max(0, d.stam - dmg * .4);
    if (p.kind === 'straight') d.snapV.z -= 2.2 * k;
    else if (p.kind === 'hook') { d.snapV.x += (p.h === 'L' ? 2.6 : -2.6) * k; d.snapV.z -= .6 * k; }
    else { d.snapV.y += 1.4 * k; d.snapV.z -= 1.6 * k; }
  } else {
    d.body -= dmg * 1.2;
    d.stam = Math.max(0, d.stam - dmg * 1.3);
    d.health -= dmg * .2;
    d.bhl = .35;
  }
  d.vel.addScaledVector(d.awayFrom(a), .5 + k * .6);
  if (dmg >= 9 || counter) d.stun = Math.max(d.stun, .3 + dmg / 32);

  emit('hit', { a, d, dmg, head, counter, p });
  if (d.health <= 0 || d.body <= 0) hooks.knockdown(d, a);
}

const tmpF = V(), tmpL = V();

/** Advance one fighter: recovery, punch animation, defence, movement, facing. */
export function updateFighter(b: Fighter, o: Fighter, dt: number, canAct: boolean, hooks: CombatHooks) {
  b.stun = Math.max(0, b.stun - dt);
  b.lastHit += dt;
  b.counterWin = Math.max(0, b.counterWin - dt);
  b.slipCd = Math.max(0, b.slipCd - dt);
  b.bobT += dt * (b.stam < 30 ? 7 : 4.5);
  b.fall = lerp(b.fall, b.down ? 1 : 0, damp(b.down ? 4 : 3, dt));

  if (!b.down) {
    if (!b.punch) b.stam = Math.min(100, b.stam + dt * (b.blocking ? T.staminaRegenBlocking : T.staminaRegen) * (.45 + .55 * b.body / 100));
    if (b.blocking) b.stam = Math.max(0, b.stam - dt * T.blockDrain);
    if (b.lastHit > T.healthRegenDelay) b.health = Math.min(b.cap, b.health + dt * T.healthRegen);
    b.body = Math.min(100, b.body + dt * T.bodyRegen);
  }

  // guard pose
  b.block = lerp(b.block, b.blocking && !b.punch && !b.down && b.stun <= 0 ? 1 : 0, damp(22, dt));
  const br = Math.sin(b.bobT * 1.3) * .012;
  let gL = V(...GUARD.L).lerp(V(...BLOCK_GUARD.L), b.block).add(V(0, br, 0));
  let gR = V(...GUARD.R).lerp(V(...BLOCK_GUARD.R), b.block).add(V(0, -br, 0));
  if (b.stun > 0) { gL.y -= .12; gR.y -= .1; gL.x += .05; gR.x -= .05; }
  if (b.stam < 20 && !b.blocking) { gL.y -= .08; gR.y -= .06; }

  // punch timeline
  let tw = 0, ln = 0, hd = 0, hookL = 0, hookR = 0;
  const pu = b.punch;
  if (pu) {
    const p = pu.p;
    pu.t += dt / pu.slow;
    const t = pu.t, by = pu.body ? BODY_SHOT.drop : 0;
    const G = (p.h === 'L' ? gL : gR).clone();
    const W = p.wind ? V(...p.wind).add(V(0, by, 0)) : G.clone().add(V(0, 0, -.04));
    const H = V(...p.hit).add(V(0, by, 0));
    const T1 = p.w, T2 = T1 + p.s, T3 = T2 + p.hd, T4 = T3 + p.r;
    const lb = pu.body ? BODY_SHOT.lean : 0, hb = pu.body ? BODY_SHOT.hip : 0;
    let pos: THREE.Vector3, k: number;
    if (t < T1) { k = ease(t / T1); pos = G.lerp(W, k); tw = p.tw[0] * k; ln = p.ln[0] * k; }
    else if (t < T2) { k = 1 - (1 - (t - T1) / p.s) ** 3; pos = W.lerp(H, k); tw = lerp(p.tw[0], p.tw[1], k); ln = lerp(p.ln[0], p.ln[1] + lb, k); hd = hb * k; }
    else if (t < T3) { pos = H; tw = p.tw[1]; ln = p.ln[1] + lb; hd = hb; }
    else { k = ease(Math.min(1, (t - T3) / p.r)); pos = H.lerp(G, k); tw = lerp(p.tw[1], 0, k); ln = lerp(p.ln[1] + lb, 0, k); hd = hb * (1 - k); }
    if (p.kind === 'hook' && t < T3 + p.r * .5) { if (p.h === 'L') hookL = 1; else hookR = 1; }
    if (p.h === 'L') gL = pos; else gR = pos;

    if (!pu.done && t >= T2) { pu.done = true; resolveHit(b, o, pu, hooks); }
    if (b.punch === pu) {
      if (t >= T4) {
        b.punch = null;
        if (b.queue) { const q = b.queue; b.queue = null; startPunch(b, q[0], q[1]); }
      } else if (b.queue && t >= T3 + p.r * .45) {
        const q = b.queue; b.queue = null; b.punch = null; startPunch(b, q[0], q[1]);
      }
    }
  }
  b.gL.lerp(gL, damp(40, dt));
  b.gR.lerp(gR, damp(40, dt));
  b.tw = lerp(b.tw, tw, damp(30, dt));
  b.ln = lerp(b.ln, ln, damp(30, dt));
  b.hd = lerp(b.hd, hd, damp(20, dt));
  b.hookL = lerp(b.hookL, hookL, damp(25, dt));
  b.hookR = lerp(b.hookR, hookR, damp(25, dt));
  b.bhl = lerp(b.bhl, 0, damp(5, dt));

  // slip / lean
  b.slipTimer -= dt;
  b.slipT = lerp(b.slipT, b.slipTimer > 0 ? b.slip : 0, damp(16, dt));

  // head whiplash spring
  b.snapV.addScaledVector(b.snap, -150 * dt).multiplyScalar(Math.exp(-dt * 14));
  b.snap.addScaledVector(b.snapV, dt);

  // footwork
  tmpF.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
  tmpL.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
  const tv = V();
  if (canAct && !b.down) {
    tv.addScaledVector(tmpF, b.move.z).addScaledVector(tmpL, b.move.x);
    if (tv.length() > 1) tv.normalize();
    tv.multiplyScalar((b.blocking ? T.moveSpeedBlocking : T.moveSpeed) * (.6 + .4 * b.stam / 100) * (b.stun > 0 ? .4 : 1) * (b.punch ? .55 : 1));
  }
  b.vel.lerp(tv, damp(9, dt));
  b.pos.addScaledVector(b.vel, dt);
  b.phase += dt * b.vel.length() * 9;

  // always square up to the opponent
  if (!b.down) {
    const ty = Math.atan2(o.pos.x - b.pos.x, o.pos.z - b.pos.z);
    const dy = ((ty - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    b.yaw += dy * damp(12, dt);
  }
}

/** Keep both fighters inside the ropes and out of each other. */
export function constrain(a: Fighter, b: Fighter) {
  for (const f of [a, b]) {
    f.pos.x = clamp(f.pos.x, -T.ringHalf, T.ringHalf);
    f.pos.z = clamp(f.pos.z, -T.ringHalf, T.ringHalf);
  }
  if (a.down || b.down) return;
  const d = V().subVectors(b.pos, a.pos).setY(0), L = d.length();
  if (L < T.minDistance) {
    d.normalize().multiplyScalar((T.minDistance - L) / 2);
    b.pos.add(d);
    a.pos.sub(d);
  }
}
