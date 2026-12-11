import * as THREE from 'three';
import type { Fighter, FighterLook } from './Fighter';
import { computePose, ik } from './pose';
import { V, UP, FWD } from '../core/util';

/**
 * Procedural stand-in body: primitives placed each frame with 2-bone IK.
 * Step 2 of the roadmap replaces this with a skinned Blender model; it reads
 * the same Fighter pose fields (gL, gR, tw, ln, hd, slipT, snap, fall ...).
 */
const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const SPH = new THREE.SphereGeometry(1, 22, 16);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SIDES = ['L', 'R'] as const;

const std = (c: number, r = .6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

function seg(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = V().subVectors(b, a);
  const L = d.length() || 1e-4;
  m.position.copy(a).addScaledVector(d, .5);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(L));
  m.scale.set(r, L, r);
}

export class FighterRig {
  private M: Record<string, THREE.Mesh> = {};

  constructor(scene: THREE.Scene, look: FighterLook) {
    const mt = {
      skin: std(look.skin, .55), trunk: std(look.trunk, .55), belt: std(look.belt, .45),
      glove: std(look.glove, .3, .05), shoe: std(0x15151a, .5), sock: std(0xeeeeee, .85), hair: std(look.hair, .95),
    };
    const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = x.receiveShadow = true;
      scene.add(x);
      this.M[name] = x;
      return x;
    };
    add('chest', SPH, mt.skin).scale.set(.2, .24, .13);
    add('abs', SPH, mt.skin).scale.set(.155, .16, .115);
    add('pel', CYL, mt.trunk);
    add('belt', CYL, mt.belt);
    add('neck', CYL, mt.skin);
    add('head', SPH, mt.skin).scale.set(.1, .122, .112);
    add('hair', SPH, mt.hair).scale.set(.104, .08, .114);
    add('nose', SPH, mt.skin).scale.set(.018, .025, .02);
    for (const s of SIDES) {
      add('sh' + s, SPH, mt.skin).scale.setScalar(.072);
      add('ua' + s, CYL, mt.skin);
      add('el' + s, SPH, mt.skin).scale.setScalar(.047);
      add('fa' + s, CYL, mt.skin);
      add('gl' + s, SPH, mt.glove).scale.set(.088, .088, .115);
      add('cu' + s, CYL, mt.glove);
      add('th' + s, CYL, mt.skin);
      add('tl' + s, CYL, mt.trunk);
      add('kn' + s, SPH, mt.skin).scale.setScalar(.062);
      add('sn' + s, CYL, mt.skin);
      add('so' + s, CYL, mt.sock);
      add('fo' + s, BOX, mt.shoe).scale.set(.1, .08, .27);
    }
  }

  update(b: Fighter) {
    const M = this.M;
    const { P, pq, uq, hq, poles } = computePose(b);
    P.chest = P.chest.clone().add(V(0, .07, 0).applyQuaternion(uq));
    P.neck = P.neck.clone().add(V(0, .02, .01).applyQuaternion(uq));
    M.chest.position.copy(P.chest); M.chest.quaternion.copy(uq);
    M.abs.position.copy(P.abs); M.abs.quaternion.copy(uq);
    M.pel.position.copy(P.pel); M.pel.quaternion.copy(pq); M.pel.scale.set(.165, .22, .125);
    M.belt.position.copy(P.pel).add(V(0, .11, 0).applyQuaternion(pq)); M.belt.quaternion.copy(pq); M.belt.scale.set(.168, .05, .128);

    seg(M.neck, P.neck, P.head.clone().add(V(0, -.07, 0).applyQuaternion(hq)), .055);
    M.head.position.copy(P.head); M.head.quaternion.copy(hq);
    M.hair.position.copy(P.head).add(V(0, .04, -.012).applyQuaternion(hq)); M.hair.quaternion.copy(hq);
    M.nose.position.copy(P.head).add(V(0, -.01, .108).applyQuaternion(hq)); M.nose.quaternion.copy(hq);

    for (const s of SIDES) {
      const [E, G] = ik(P['s' + s], P['g' + s], .28, .27, s === 'L' ? poles.armL : poles.armR);
      M['sh' + s].position.copy(P['s' + s]);
      seg(M['ua' + s], P['s' + s], E, .05);
      M['el' + s].position.copy(E);
      seg(M['fa' + s], E, G, .043);
      const dir = V().subVectors(G, E).normalize();
      M['gl' + s].position.copy(G);
      M['gl' + s].quaternion.setFromUnitVectors(FWD, dir);
      seg(M['cu' + s], G.clone().addScaledVector(dir, -.15), G.clone().addScaledVector(dir, -.06), .058);

      const [K, A] = ik(P['h' + s], P['a' + s], .45, .46, s === 'L' ? poles.legL : poles.legR);
      seg(M['th' + s], P['h' + s], K, .075);
      seg(M['tl' + s], P['h' + s], P['h' + s].clone().lerp(K, .42), .094);
      M['kn' + s].position.copy(K);
      seg(M['sn' + s], K, A, .056);
      seg(M['so' + s], A.clone().lerp(K, .18), A, .06);
      M['fo' + s].position.copy(P['f' + s]).add(V(0, .04, .05).applyQuaternion(pq));
      M['fo' + s].quaternion.copy(pq);
    }
  }
}
