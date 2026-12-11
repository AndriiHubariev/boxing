import * as THREE from 'three';
import type { Fighter } from './Fighter';
import { V, UP } from '../core/util';

/** Pelvis height when upright. Glove poses in config are authored for a .9 m pelvis, so they shift with it. */
export const STAND_HIP = .97;

/** Where every joint of a fighter should be this frame, in world space. */
export interface Pose {
  /** joint targets: hip, chest (spine top), neck, head (centre), sL/sR shoulders, gL/gR glove centres, hL/hR hip joints, aL/aR ankles, fL/fR floor under feet, pel, abs */
  P: Record<string, THREE.Vector3>;
  /** pelvis orientation (yaw + knockdown fall) */
  pq: THREE.Quaternion;
  /** upper body orientation (twist, lean, slip tilt + fall) */
  uq: THREE.Quaternion;
  /** head orientation (upper body + whiplash) */
  hq: THREE.Quaternion;
  poles: { armL: THREE.Vector3; armR: THREE.Vector3; legL: THREE.Vector3; legR: THREE.Vector3 };
}

/** Turn a fighter's gameplay state into joint targets. Shared by every body renderer. */
export function computePose(b: Fighter): Pose {
  const yq = new THREE.Quaternion().setFromAxisAngle(UP, b.yaw);
  const L = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(yq).add(b.pos);
  const sl = b.slipT, asl = Math.abs(sl), bob = Math.sin(b.bobT) * .012;
  // standing hip height: legs only slightly bent; everything above moves with it
  const hipY = STAND_HIP - b.hd - asl * .07 + bob - (b.stun > 0 ? .05 : 0), dy = hipY - .9;
  const off = V(sl * .15, -asl * .06, 0), offW = off.clone().applyQuaternion(yq);
  const uq = new THREE.Quaternion().setFromEuler(new THREE.Euler(.07 + b.ln + asl * .12 + b.bhl, b.yaw + b.tw, -sl * .3, 'YXZ'));
  const hipW = L(0, hipY, 0);
  const U = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(uq).add(hipW).add(offW);

  const P: Record<string, THREE.Vector3> = {};
  P.hip = hipW.clone();
  P.chest = U(0, .3, 0);
  P.neck = U(0, .53, 0);
  P.abs = U(0, .16, .01);
  P.head = U(0, .69, .025).add(b.snap.clone().applyQuaternion(yq));
  P.sL = U(.2, .47, 0);
  P.sR = U(-.2, .47, 0);
  P.pel = L(0, hipY - .04, 0);
  P.hL = L(.1, hipY - .1, .01);
  P.hR = L(-.1, hipY - .1, -.01);
  const sp = Math.sin(b.phase), cp = Math.cos(b.phase), amp = Math.min(1, b.vel.length() / 1.2);
  const sx = b.move.x * .08 * amp, sz = b.move.z * .1 * amp;
  P.aL = L(.17 + sx * sp, .08 + Math.max(0, cp) * .05 * amp, .19 + sz * sp);
  P.fL = L(.17 + sx * sp, 0, .19 + sz * sp);
  P.aR = L(-.17 - sx * sp, .08 + Math.max(0, -cp) * .05 * amp, -.19 - sz * sp);
  P.fR = L(-.17 - sx * sp, 0, -.19 - sz * sp);
  P.gL = L(b.gL.x + off.x, b.gL.y + dy + off.y, b.gL.z);
  P.gR = L(b.gR.x + off.x, b.gR.y + dy + off.y, b.gR.z);

  const poles = {
    armL: V(.55, -1, -.35).lerp(V(1, .35, -.1), b.hookL),
    armR: V(-.55, -1, -.35).lerp(V(-1, .35, -.1), b.hookR),
    legL: V(.25, 0, 1),
    legR: V(-.25, 0, 1),
  };

  // knockdown: the whole body tips backwards around the feet
  const fq = new THREE.Quaternion();
  if (b.fall > .001) {
    fq.setFromAxisAngle(V(1, 0, 0).applyQuaternion(yq), -b.fall * 1.42);
    for (const k in P) P[k].sub(b.pos).applyQuaternion(fq).add(b.pos);
    uq.premultiply(fq);
  }
  const pq = fq.clone().multiply(yq);
  Object.values(poles).forEach(p => p.applyQuaternion(pq));
  const hq = uq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(b.snap.z * 2.6 - .05, b.snap.x * 2, -b.snap.x * 2.6, 'YXZ')));
  return { P, pq, uq, hq, poles };
}

/** Analytic two-bone IK. Returns [middle joint, reachable end]. */
export function ik(S: THREE.Vector3, T: THREE.Vector3, a: number, b: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const d = V().subVectors(T, S);
  let L = d.length();
  const mx = a + b - .003;
  if (L > mx) { d.multiplyScalar(mx / L); T = S.clone().add(d); L = mx; }
  L = Math.max(L, .06);
  const dir = d.clone().divideScalar(L);
  const x = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x));
  const pp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return [S.clone().addScaledVector(dir, x).addScaledVector(pp, h), T];
}
