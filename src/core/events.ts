import type { Fighter } from '../fighter/Fighter';
import type { PunchDef } from '../config/punches';
import type { RoundRecord } from '../match/Match';

/** Everything gameplay announces; audio, UI and camera listen. */
export interface GameEvents {
  throw: { f: Fighter };
  hit: { a: Fighter; d: Fighter; dmg: number; head: boolean; counter: boolean; p: PunchDef };
  blocked: { a: Fighter; d: Fighter };
  slipped: { a: Fighter; d: Fighter };
  knockdown: { a: Fighter; d: Fighter };
  getup: { d: Fighter };
  count: { n: number };
  bell: { times: number };
  roundStart: { round: number };
  roundEnd: { record: RoundRecord; last: boolean };
  fightEnd: { title: string; text: string; delay: number };
  pop: { text: string; cls?: string };
}

type Handler<T> = (e: T) => void;
const handlers: { [K in keyof GameEvents]?: Handler<GameEvents[K]>[] } = {};

export function on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>) {
  ((handlers[type] ??= []) as Handler<GameEvents[K]>[]).push(fn);
}

export function emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]) {
  (handlers[type] as Handler<GameEvents[K]>[] | undefined)?.forEach(fn => fn(e));
}
