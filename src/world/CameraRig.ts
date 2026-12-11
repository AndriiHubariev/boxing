import * as THREE from 'three';
import type { Match } from '../match/Match';
import { V, rnd, damp } from '../core/util';

/** Over-the-shoulder and TV-side cameras, knockdown close-up, menu orbit, shake. */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(55, 1, .05, 80);
  mode: 0 | 1 = 0;
  private shake = 0;
  private pos = V(0, 3, -6);
  private look = V(0, 1.2, 0);
  private t = 0;

  resize(w: number, h: number) {
    this.cam.aspect = w / h;
    this.cam.fov = w < h ? 72 : 55;
    this.cam.updateProjectionMatrix();
  }

  toggle() { this.mode = this.mode ? 0 : 1; }

  kick(amount: number) { this.shake = Math.max(this.shake, amount); }

  update(dt: number, m: Match) {
    this.t += dt;
    const p = m.player.pos, o = m.opp.pos;
    const lk = V().addVectors(p, o).multiplyScalar(.5).setY(1.3);
    let tgt: THREE.Vector3;
    if (m.state === 'menu' || m.state === 'over') {
      const a = this.t * .12;
      tgt = V(Math.sin(a) * 5, 2.6, Math.cos(a) * 5);
      lk.set(0, 1.2, 0);
    } else if (m.state === 'count' && m.downed) {
      tgt = m.downed.pos.clone().add(V(1.8, 1.6, 1.8));
      lk.copy(m.downed.pos).setY(.5);
    } else {
      const f = V().subVectors(o, p).setY(0);
      if (f.lengthSq() < 1e-6) f.set(0, 0, 1);
      f.normalize();
      const left = V(f.z, 0, -f.x);
      if (this.mode === 0) {
        tgt = p.clone().addScaledVector(f, -1.95).addScaledVector(left, -.55).setY(1.95);
        lk.addScaledVector(f, .15);
      } else {
        tgt = lk.clone().addScaledVector(left, -4).setY(2.2);
      }
    }
    this.pos.lerp(tgt, damp(5, dt));
    this.look.lerp(lk, damp(7, dt));
    this.shake *= Math.exp(-dt * 9);
    this.cam.position.copy(this.pos).add(V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(this.shake));
    this.cam.lookAt(this.look);
  }
}
