import * as THREE from 'three';
import { rnd } from '../core/util';

const std = (c: number, r = .7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const RING = 3.35;

/** Venue: lights, ring, ropes, crowd and camera flashes. */
export class Arena {
  private crowdPts: [number, number, number][] = [];
  private flashes: { m: THREE.Mesh; t: number }[] = [];

  constructor(private scene: THREE.Scene) {
    scene.background = new THREE.Color(0x07080c);
    scene.fog = new THREE.Fog(0x07080c, 10, 30);
    this.lights();
    this.ring();
    this.crowd();
  }

  private lights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8090b0, 0x0c0c10, 1.25));
    const spot = new THREE.SpotLight(0xfff0dc, 7.5, 32, Math.PI / 5.2, .5, 0);
    spot.position.set(0, 12, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -.0003;
    spot.shadow.camera.near = 4;
    spot.shadow.camera.far = 16;
    s.add(spot, spot.target);
    const rimB = new THREE.DirectionalLight(0x4f8fff, 2.2);
    rimB.position.set(-6, 5, -6);
    const rimR = new THREE.DirectionalLight(0xff5040, 1.9);
    rimR.position.set(6, 5, 6);
    s.add(rimB, rimR);
  }

  private ring() {
    const s = this.scene;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(0x0b0c10, .95));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.9;
    floor.receiveShadow = true;
    s.add(floor);

    const plat = new THREE.Mesh(new THREE.BoxGeometry(7.8, .9, 7.8), std(0x15213d, .8));
    plat.position.y = -.45;
    plat.receiveShadow = true;
    s.add(plat);

    const canvas = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 7.4), new THREE.MeshStandardMaterial({ map: canvasTexture(), roughness: .9 }));
    canvas.rotation.set(-Math.PI / 2, 0, Math.PI);
    canvas.position.y = .003;
    canvas.receiveShadow = true;
    s.add(canvas);

    const postM = std(0xb8bcc4, .35, .8);
    const corners: [number, number, number][] = [[RING, RING, 0xd8302a], [-RING, -RING, 0x2a62d8], [RING, -RING, 0xeeeeee], [-RING, RING, 0xeeeeee]];
    for (const [x, z, col] of corners) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.65, 12), postM);
      p.position.set(x, .82, z);
      p.castShadow = true;
      s.add(p);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(.2, 1.1, .2), std(col, .6));
      pad.position.set(x * .985, .9, z * .985);
      pad.rotation.y = Math.PI / 4;
      pad.castShadow = true;
      s.add(pad);
    }
    const heights = [.45, .78, 1.1, 1.42], cols = [0xd8302a, 0xf2f2f2, 0x2a62d8, 0xf2f2f2];
    const rope = new THREE.CylinderGeometry(.024, .024, 2 * RING, 10);
    heights.forEach((h, i) => {
      const m = std(cols[i], .5);
      for (const [x, z, alongX] of [[0, RING, 1], [0, -RING, 1], [RING, 0, 0], [-RING, 0, 0]]) {
        const o = new THREE.Mesh(rope, m);
        o.position.set(x, h, z);
        o.rotation.set(alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
        o.castShadow = true;
        s.add(o);
      }
    });
    const apron = std(0x0f1a33, .7);
    for (const [x, z, w, d] of [[0, 3.92, 7.84, .04], [0, -3.92, 7.84, .04], [3.92, 0, .04, 7.84], [-3.92, 0, .04, 7.84]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, .9, d), apron);
      m.position.set(x, -.45, z);
      s.add(m);
    }
  }

  private crowd() {
    const s = this.scene;
    for (let r = 0; r < 8; r++) {
      const d = 5.6 + r * .9, y = -.9 + r * .48;
      for (let side = 0; side < 4; side++) {
        for (let t = -d; t <= d; t += rnd(.48, .62)) {
          if (Math.random() < .1) continue;
          const p = [[t, d], [t, -d], [d, t], [-d, t]][side];
          this.crowdPts.push([p[0] + rnd(-.08, .08), y, p[1] + rnd(-.08, .08)]);
        }
      }
    }
    const n = this.crowdPts.length;
    const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(.17, .21, .75, 7), std(0x888888, .9), n);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 8, 6), std(0x999999, .8), n);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    const shirts = [0x2b2f3a, 0x3a2020, 0x1f2b40, 0x34302a, 0x2a3a2e, 0x5a1d1d, 0x1d2f5a, 0x444444, 0x222222];
    const skins = [0x8a6450, 0x5e3f30, 0xb0866a, 0x7a5240, 0xc29a7c];
    this.crowdPts.forEach((p, i) => {
      m.makeTranslation(p[0], p[1] + .38, p[2]);
      bodies.setMatrixAt(i, m);
      m.makeTranslation(p[0], p[1] + .88, p[2]);
      heads.setMatrixAt(i, m);
      bodies.setColorAt(i, c.setHex(shirts[i % shirts.length]).multiplyScalar(rnd(.5, 1)));
      heads.setColorAt(i, c.setHex(skins[(i * 7) % skins.length]).multiplyScalar(rnd(.45, .8)));
    });
    s.add(bodies, heads);

    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });
    for (const [x, z] of [[2.4, 2.4], [-2.4, 2.4], [2.4, -2.4], [-2.4, -2.4]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(.9, .12, .9), lamp);
      l.position.set(x, 8.5, z);
      s.add(l);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(6.4, .15, 6.4), std(0x111111, .6, .4));
    truss.position.y = 8.7;
    s.add(truss);

    for (let i = 0; i < 8; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      f.visible = false;
      s.add(f);
      this.flashes.push({ m: f, t: 0 });
    }
  }

  /** Camera flashes pop more often while `excited` (knockdowns). */
  update(dt: number, excited: boolean) {
    for (const f of this.flashes) {
      f.t -= dt;
      if (f.t > 0) continue;
      f.m.visible = false;
      if (Math.random() < dt * (excited ? 6 : .8)) {
        const p = this.crowdPts[Math.floor(Math.random() * this.crowdPts.length)];
        f.m.position.set(p[0], p[1] + 1, p[2]);
        f.m.visible = true;
        f.t = .06;
      }
    }
  }
}

function canvasTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1024;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#d8d2c4';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * .05})`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  g.strokeStyle = 'rgba(20,30,60,.22)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(512, 512, 190, 0, 7);
  g.stroke();
  g.fillStyle = 'rgba(20,30,60,.2)';
  g.font = 'bold 74px Impact, Arial Black, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('НІЧНИЙ', 512, 470);
  g.fillText('РИНГ', 512, 555);
  g.fillStyle = 'rgba(120,40,30,.12)';
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    g.arc(rnd(300, 724), rnd(300, 724), rnd(2, 7), 0, 7);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
