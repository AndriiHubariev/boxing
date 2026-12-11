import * as THREE from 'three';
import './styles.css';
import { Fighter } from './fighter/Fighter';
import { FighterRig } from './fighter/FighterRig';
import { FighterModel, loadBoxerTemplate } from './fighter/FighterModel';
import boxerGlb from './assets/models/boxer.glb?inline';
import { AIController } from './ai/AIController';
import { Match } from './match/Match';
import { Input } from './input/Input';
import { Arena } from './world/Arena';
import { CameraRig } from './world/CameraRig';
import { Sound } from './audio/Sound';
import { Ui } from './ui/Ui';
import { on } from './core/events';

// --- rendering ---
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#c') as HTMLCanvasElement, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
const arena = new Arena(scene);
const camera = new CameraRig();

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

// --- fighters & match ---
const player = new Fighter('Ти', { skin: 0xc58a68, trunk: 0x1d55c9, belt: 0xf2f2f2, glove: 0x1d55c9, hair: 0x2a1d14 });
const opp = new Fighter('Марко', { skin: 0x7a4a33, trunk: 0xb5161a, belt: 0xe0b23a, glove: 0xc0141a, hair: 0x0d0907 });
let rigs: { update(f: Fighter): void }[] = [];
// Skinned Blender model; the primitive rig is the fallback if it fails to load.
const goBtn = document.querySelector('#goBtn') as HTMLButtonElement;
goBtn.disabled = true;
goBtn.textContent = 'Завантаження боксерів…';
loadBoxerTemplate(boxerGlb)
  .then(tpl => { rigs = [new FighterModel(scene, tpl, player.look), new FighterModel(scene, tpl, opp.look)]; })
  .catch(err => {
    console.error('Boxer model failed to load, using primitive bodies', err);
    rigs = [new FighterRig(scene, player.look), new FighterRig(scene, opp.look)];
  })
  .finally(() => { goBtn.disabled = false; goBtn.textContent = 'Почати бій'; });
const match = new Match(player, opp, new AIController());
const input = new Input(() => match.state !== 'menu');
const sound = new Sound();

const ui = new Ui({
  start: diff => { sound.unlock(); match.newFight(diff); },
  next: () => { sound.unlock(); match.nextRound(); },
  again: () => match.newFight(match.diff),
});

// --- feedback wiring: gameplay emits, presentation reacts ---
on('throw', ({ f }) => sound.swish(f === player ? .5 : .35));
on('blocked', () => sound.thud(.25, true));
on('slipped', ({ d }) => { if (d === player) ui.pop('Ухил — контруй!', 'cy'); });
on('hit', ({ a, d, dmg, counter }) => {
  const k = dmg / 8;
  sound.thud(Math.min(1, .35 + k * .45), false);
  camera.kick((d === player ? .06 : .035) * k);
  if (d === player) ui.hurtFlash(.15 + k * .25);
  if (counter && a === player) ui.pop('КОНТРУДАР!', 'gold');
  else if (counter && d === player) ui.pop('Зловив контру', 'red');
  if (dmg >= 12) sound.crowdSwell(.5);
});
on('knockdown', () => sound.crowdSwell(1));
on('count', () => sound.thud(.15, true));
on('bell', ({ times }) => sound.bell(times));
on('pop', ({ text, cls }) => ui.pop(text, cls));
on('roundEnd', ({ record }) => ui.showRoundBreak(match.round, record));
on('fightEnd', ({ title, text, delay }) => {
  sound.crowdSwell(1);
  setTimeout(() => ui.showResult(title, text, player, opp), delay * 1000);
});

// --- main loop ---
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;

  const cmd = input.poll(t);
  if (cmd.toggleCamera) camera.toggle();
  if (cmd.start) { sound.unlock(); ui.pressPrimary(); }

  match.update(dt, cmd);
  rigs[0]?.update(player);
  rigs[1]?.update(opp);
  arena.update(dt, match.state === 'count');
  camera.update(dt, match);
  ui.update(match, input.stick, t);
  renderer.render(scene, camera.cam);
}
requestAnimationFrame(frame);

// handy for debugging in the console
Object.assign(window, { match });
