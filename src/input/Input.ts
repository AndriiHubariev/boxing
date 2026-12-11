import type { PunchType } from '../config/punches';
import { clamp } from '../core/util';

/** One frame of player intent, from keyboard and gamepad combined. */
export interface PlayerCommands {
  moveX: number;
  moveZ: number;
  block: boolean;
  punches: [PunchType, boolean][];
  /** tap-slip direction from Q/E: +1 left, -1 right */
  slipTap: number;
  /** analog lean from LT + left stick, -1..1, or null when not leaning */
  lean: number | null;
  /** get-up presses while knocked down */
  mash: number;
  toggleCamera: boolean;
  start: boolean;
}

export interface StickView { x: number; y: number; label: string; labelAt: number; connected: boolean }

const KEY_PUNCH: Record<string, PunchType> = {
  KeyJ: 'jab', KeyK: 'cross', KeyL: 'hook', KeyO: 'hookR', KeyU: 'upperL', KeyI: 'upper',
};
const BTN_PUNCH: [number, PunchType][] = [[2, 'jab'], [3, 'cross'], [1, 'hook'], [0, 'upper']];
export const PUNCH_LABEL: Record<PunchType, string> = {
  jab: 'Джеб', cross: 'Прямий', hook: 'Хук лівою', hookR: 'Хук правою', upperL: 'Аперкот лівою', upper: 'Аперкот правою',
};

interface GestureStart { sx: number; sy: number; t: number }

/**
 * Right-stick punch gestures (y is "up" positive):
 *  flick up / up-left  -> jab        flick up-right      -> cross
 *  arc from left to up -> lead hook  arc from right to up -> rear hook
 *  from down to up     -> uppercut (left of centre = lead hand)
 * A punch fires the moment the stick reaches the top, so there is no release lag.
 */
export function classifyGesture(sx: number, sy: number, x: number, prev: GestureStart | null): PunchType {
  if (sy > .55 && prev) {
    if (prev.sy < -.5) return prev.sx > .15 ? 'upper' : 'upperL';
    if (prev.sx < -.5) return 'hook';
    if (prev.sx > .5) return 'hookR';
  }
  if (sy > .55) return x > .35 ? 'cross' : 'jab';
  if (sy < -.5) return sx > .15 ? 'upper' : 'upperL';
  if (sx < -.5) return 'hook';
  if (sx > .5) return 'hookR';
  return x > .35 ? 'cross' : 'jab';
}

export class Input {
  private keys: Record<string, boolean> = {};
  private pending: PlayerCommands = Input.empty();
  private padPrev: boolean[] = [];
  private gs = { on: false, sx: 0, sy: 0, fired: false };
  private prevGesture: GestureStart | null = null;
  stick: StickView = { x: 0, y: 0, label: '', labelAt: 0, connected: false };

  static empty(): PlayerCommands {
    return { moveX: 0, moveZ: 0, block: false, punches: [], slipTap: 0, lean: null, mash: 0, toggleCamera: false, start: false };
  }

  constructor(private preventKeys: () => boolean) {
    addEventListener('keydown', e => {
      if (this.preventKeys() && ['Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true;
      const p = KEY_PUNCH[e.code];
      if (p) { this.pending.punches.push([p, this.shift]); this.pending.mash++; }
      if (e.code === 'Space') this.pending.mash++;
      if (e.code === 'KeyQ') this.pending.slipTap = 1;
      if (e.code === 'KeyE') this.pending.slipTap = -1;
      if (e.code === 'KeyC') this.pending.toggleCamera = true;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
  }

  private get shift() { return !!(this.keys.ShiftLeft || this.keys.ShiftRight); }

  /** Collect everything since the last call. `now` is seconds. */
  poll(now: number): PlayerCommands {
    const k = this.keys;
    const out = this.pending;
    this.pending = Input.empty();
    out.moveX = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
    out.moveZ = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    out.block = !!k.Space;
    this.pollPad(out, now);
    return out;
  }

  private pollPad(out: PlayerCommands, now: number) {
    const gp = (navigator.getGamepads ? navigator.getGamepads() : []).find(Boolean);
    this.stick.connected = !!gp;
    if (!gp) return;
    const bt = (i: number) => !!gp.buttons[i]?.pressed;
    const edge = (i: number) => { const v = bt(i), p = this.padPrev[i]; this.padPrev[i] = v; return v && !p; };
    const body = bt(4);
    const punch = (t: PunchType) => {
      out.punches.push([t, body]);
      out.mash++;
      this.stick.label = (body ? 'Корпус: ' : '') + PUNCH_LABEL[t];
      this.stick.labelAt = now;
    };

    for (const [i, t] of BTN_PUNCH) if (edge(i)) punch(t);
    if (edge(9)) out.start = true;
    if (edge(8)) out.toggleCamera = true;

    // right stick gestures
    const rx = gp.axes[2] || 0, ry = -(gp.axes[3] || 0), m = Math.hypot(rx, ry);
    this.stick.x = rx;
    this.stick.y = ry;
    const gs = this.gs;
    if (!gs.on) {
      if (m > .4) { gs.on = true; gs.sx = rx / m; gs.sy = ry / m; gs.fired = false; }
    } else {
      if (!gs.fired && m > .8 && ry / m > .55) {
        gs.fired = true;
        const prev = this.prevGesture && now - this.prevGesture.t < .3 ? this.prevGesture : null;
        punch(classifyGesture(gs.sx, gs.sy, rx / m, prev));
        this.prevGesture = null;
      }
      if (m < .3) {
        gs.on = false;
        // a wind-up that came back through the centre (down -> up) still counts for the next flick
        if (!gs.fired) this.prevGesture = { sx: gs.sx, sy: gs.sy, t: now };
      }
    }

    // LT + left stick = analog lean; otherwise the left stick moves
    const lt = gp.buttons[6]?.value ?? 0, lx = gp.axes[0] || 0, ly = gp.axes[1] || 0;
    if (lt > .35) {
      out.lean = Math.abs(lx) > .2 ? clamp(-lx * 1.15, -1, 1) : 0;
      out.moveX = out.moveZ = 0;
    } else {
      if (Math.abs(lx) > .2) out.moveX = -lx;
      if (Math.abs(ly) > .2) out.moveZ = -ly;
    }
    out.block = out.block || bt(7) || bt(5);
  }
}
