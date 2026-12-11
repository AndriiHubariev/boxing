import type { Match, RoundRecord } from '../match/Match';
import type { Fighter } from '../fighter/Fighter';
import type { StickView } from '../input/Input';
import type { DiffKey } from '../config/tuning';
import { TUNING } from '../config/tuning';
import { clamp, fmtClock } from '../core/util';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

const rows = (data: (string | number)[][]) =>
  data.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');

/** All DOM: HUD bars, pop-up text, count, stick widget and the three screens. */
export class Ui {
  private diff: DiffKey = 'norm';

  constructor(handlers: { start(diff: DiffKey): void; next(): void; again(): void }) {
    document.querySelectorAll<HTMLButtonElement>('#diff button').forEach(b =>
      b.addEventListener('click', () => {
        document.querySelectorAll('#diff button').forEach(x => x.classList.toggle('on', x === b));
        this.diff = b.dataset.d as DiffKey;
      }));
    $('#goBtn').addEventListener('click', () => { $('#start').hidden = true; this.showHud(); handlers.start(this.diff); });
    $('#nextBtn').addEventListener('click', () => { $('#brk').hidden = true; handlers.next(); });
    $('#againBtn').addEventListener('click', () => { $('#over').hidden = true; handlers.again(); });
  }

  /** Gamepad Start does whatever the visible screen's main button does. */
  pressPrimary() {
    for (const [ov, btn] of [['#start', '#goBtn'], ['#brk', '#nextBtn'], ['#over', '#againBtn']])
      if (!$(ov).hidden) { $(btn).click(); return; }
  }

  private showHud() {
    for (const id of ['#hud', '#keys', '#keysGp', '#stick']) $(id).classList.add('on');
  }

  pop(text: string, cls = '') {
    const e = $('#pop');
    e.textContent = text;
    e.className = '';
    void e.offsetWidth;
    e.className = 'on ' + cls;
  }

  hurtFlash(strength: number) {
    const f = $('#flash');
    f.style.boxShadow = `inset 0 0 160px 40px rgba(220,0,0,${Math.min(.6, strength)})`;
    setTimeout(() => { f.style.boxShadow = 'inset 0 0 160px 40px rgba(220,0,0,0)'; }, 90);
  }

  showRoundBreak(round: number, r: RoundRecord) {
    $('#bTitle').textContent = `Кінець раунду ${round}`;
    $('#bBody').innerHTML = rows([
      ['Влучні / викинуті', `${r.pl} / ${r.pt}`, `${r.ol} / ${r.ot}`],
      ['Сила влучань', Math.round(r.p), Math.round(r.o)],
      ['Нокдауни', r.ok, r.pk],
      ['Здоров\'я (макс.)', Math.round(r.pCap), Math.round(r.oCap)],
    ]);
    $('#brk').hidden = false;
    $('#nextBtn').focus();
  }

  showResult(title: string, text: string, p: Fighter, o: Fighter) {
    const pc = (f: Fighter) => (f.stats.thrown ? Math.round(f.stats.landed / f.stats.thrown * 100) + '%' : '—');
    $('#oTitle').textContent = title;
    $('#oRes').textContent = text;
    $('#oBody').innerHTML = rows([
      ['Влучні / викинуті', `${p.stats.landed} / ${p.stats.thrown}`, `${o.stats.landed} / ${o.stats.thrown}`],
      ['Точність', pc(p), pc(o)],
      ['Силові влучання', p.stats.power, o.stats.power],
      ['Нокдауни', p.stats.kd, o.stats.kd],
    ]);
    $('#over').hidden = false;
    $('#againBtn').focus();
  }

  update(m: Match, stick: StickView, now: number) {
    document.body.classList.toggle('gp', stick.connected);
    const w = (id: string, v: number) => { $(id).style.width = clamp(v, 0, 100) + '%'; };
    const { player: p, opp: o } = m;
    w('#pHp', p.health); w('#pCap', p.cap); w('#pSt', p.stam); w('#pBd', p.body);
    w('#oHp', o.health); w('#oCap', o.cap); w('#oSt', o.stam); w('#oBd', o.body);
    $('#clk').textContent = fmtClock(m.clock);
    $('#rnd').textContent = `Раунд ${m.round} з ${TUNING.rounds}`;

    // referee count
    const counting = m.state === 'count' && m.count > 0;
    $('#count').style.display = counting ? 'block' : 'none';
    if (counting) {
      $('#cnum').textContent = String(m.count);
      const mine = m.downed === p;
      $('#meter').style.display = mine ? 'block' : 'none';
      $('#mfill').style.width = Math.min(100, m.meter * 100) + '%';
      $('#ctxt').textContent = m.tko ? 'Третій нокдаун у раунді' : mine ? 'Тисни удари, щоб встати' : 'Рефері рахує';
    }

    // stick widget
    $('#sDot').style.transform = `translate(${stick.x * 34}px,${-stick.y * 34}px)`;
    const name = $('#sName');
    if (name.dataset.at !== String(stick.labelAt)) {
      name.dataset.at = String(stick.labelAt);
      name.textContent = stick.label;
      name.classList.remove('hit');
      void name.offsetWidth;
      name.classList.add('hit');
    }
    if (now - stick.labelAt > 1.5 && name.textContent) name.textContent = '';
  }
}
