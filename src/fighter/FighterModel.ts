import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Fighter, FighterLook } from './Fighter';
import { computePose, ik } from './pose';
import { V } from '../core/util';

/** Glove centre sits this far past the wrist (must match blender/build_boxer.py GLOVE_OFF). */
const GLOVE_OFF = .045;

type Side = 'L' | 'R';
const SIDES: Side[] = ['L', 'R'];

/** Each driven bone, the joint it points at in the rest pose, and its rest "reference" axis. */
const CHAIN: [bone: string, child: string, restRef: [number, number, number]][] = [
  ['hips', 'spine', [0, 0, 1]],
  ['spine', 'chest', [0, 0, 1]],
  ['chest', 'neck', [0, 0, 1]],
  ['neck', 'head', [0, 0, 1]],
  ['head', 'head_end', [0, 0, 1]],
  ...SIDES.flatMap(s => [
    // arms: reference = the way the elbow bends (backwards in the A-pose)
    ['upperarm_' + s, 'forearm_' + s, [0, 0, -1]],
    ['forearm_' + s, 'hand_' + s, [0, 0, -1]],
    ['hand_' + s, 'hand_end_' + s, [0, 0, -1]],
    // legs: reference = the way the knee bends (forwards)
    ['thigh_' + s, 'shin_' + s, [0, 0, 1]],
    ['shin_' + s, 'foot_' + s, [0, 0, 1]],
    ['foot_' + s, 'foot_end_' + s, [0, 1, 0]],
  ] as [string, string, [number, number, number]][]),
];

interface Rest { q: THREE.Quaternion; dir: THREE.Vector3; basisInv: THREE.Quaternion }

const m4 = new THREE.Matrix4();
const tx = V(), ty = V(), tz = V();
function basis(dir: THREE.Vector3, ref: THREE.Vector3, out = new THREE.Quaternion()) {
  ty.copy(dir).normalize();
  tx.copy(ref).addScaledVector(ty, -ref.dot(ty));
  if (tx.lengthSq() < 1e-8) tx.set(1, 0, 0).addScaledVector(ty, -ty.x);
  tx.normalize();
  tz.crossVectors(tx, ty);
  return out.setFromRotationMatrix(m4.makeBasis(tx, ty, tz));
}

/**
 * The model ships inside the JS bundle as a base64 data URL (see main.ts) so the
 * game works on hosts that only serve web file types. Decoded here without fetch().
 */
export async function loadBoxerTemplate(dataUrl: string) {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return gltf.scene;
}

/**
 * Skinned boxer from Blender. Same input as FighterRig (the Fighter's pose state);
 * every frame it aims each bone at the joint targets from computePose.
 */
export class FighterModel {
  private root: THREE.Object3D;
  private bones: Record<string, THREE.Bone> = {};
  private rest: Record<string, Rest> = {};
  private len: Record<string, number> = {};

  constructor(scene: THREE.Scene, template: THREE.Object3D, look: FighterLook) {
    this.root = cloneSkinned(template);
    const colors: Record<string, number> = {
      skin: look.skin, trunks: look.trunk, gloves: look.glove, waistband: look.belt, hair: look.hair,
    };
    this.root.traverse(o => {
      if ((o as THREE.Bone).isBone) this.bones[o.name] = o as THREE.Bone;
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) {
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => {
          const c = (m as THREE.MeshStandardMaterial).clone();
          const base = m.name.replace(/\.\d+$/, '');
          if (colors[base] !== undefined) c.color.setHex(colors[base]);
          if (base === 'skin') c.roughness = .5;
          if (base === 'gloves') { c.roughness = .28; c.metalness = .05; }
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      }
    });
    scene.add(this.root);
    this.root.updateMatrixWorld(true);

    const wp = (n: string) => this.bones[n].getWorldPosition(V());
    for (const [name, child, ref] of CHAIN) {
      const q = this.bones[name].getWorldQuaternion(new THREE.Quaternion());
      const dir = wp(child).sub(wp(name));
      this.len[name] = dir.length();
      this.rest[name] = { q, dir: dir.normalize(), basisInv: basis(dir, V(...ref)).invert() };
    }
  }

  private wq = new THREE.Quaternion();
  private pq = new THREE.Quaternion();

  /** Rotate `name` so its rest direction points along `dir`, with its reference axis toward `ref`. */
  private aimDir(name: string, dir: THREE.Vector3, ref: THREE.Vector3) {
    const bone = this.bones[name], r = this.rest[name];
    basis(dir, ref, this.wq).multiply(r.basisInv).multiply(r.q);
    bone.parent!.getWorldQuaternion(this.pq);
    bone.quaternion.copy(this.pq.invert().multiply(this.wq));
    bone.updateMatrixWorld(true);
  }

  private aimAt(name: string, target: THREE.Vector3, ref: THREE.Vector3) {
    this.aimDir(name, V().subVectors(target, this.bones[name].getWorldPosition(V())), ref);
  }

  update(b: Fighter) {
    const { P, pq, uq, hq, poles } = computePose(b);
    const up = (q: THREE.Quaternion) => V(0, 1, 0).applyQuaternion(q);
    const fwd = (q: THREE.Quaternion) => V(0, 0, 1).applyQuaternion(q);

    // pelvis: placed and oriented directly
    const hips = this.bones.hips;
    hips.position.copy(hips.parent!.worldToLocal(P.hip.clone()));
    hips.updateMatrixWorld(true);
    this.aimDir('hips', up(pq), fwd(pq));

    // spine chain follows the upper-body targets
    const torsoFwd = fwd(uq);
    this.aimAt('spine', P.chest, torsoFwd);
    this.aimAt('chest', P.neck, torsoFwd);
    this.aimAt('neck', P.head.clone().addScaledVector(up(hq), -.07), torsoFwd);
    this.aimDir('head', up(hq), fwd(hq));

    for (const s of SIDES) {
      // arm: IK from the real shoulder to the glove centre
      const pole = s === 'L' ? poles.armL : poles.armR;
      const S = this.bones['upperarm_' + s].getWorldPosition(V());
      const fore = this.len['forearm_' + s];
      const [E, G] = ik(S, P['g' + s], this.len['upperarm_' + s], fore + GLOVE_OFF, pole);
      const foreDir = V().subVectors(G, E).normalize();
      this.aimAt('upperarm_' + s, E, pole);
      this.aimDir('forearm_' + s, foreDir, pole);
      this.aimDir('hand_' + s, foreDir, pole);

      // leg: IK from the real hip joint to the ankle
      const lp = s === 'L' ? poles.legL : poles.legR;
      const Hj = this.bones['thigh_' + s].getWorldPosition(V());
      const [K, A] = ik(Hj, P['a' + s], this.len['thigh_' + s], this.len['shin_' + s], lp);
      this.aimAt('thigh_' + s, K, lp);
      this.aimAt('shin_' + s, A, lp);
      this.aimDir('foot_' + s, this.rest['foot_' + s].dir.clone().applyQuaternion(pq), up(pq));
    }
  }
}
