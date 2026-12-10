import type { Difficulty } from '../types';
import type { BossFightResult } from '../modes/bossMode';

/**
 * The boss cards: Hyperion, the Sun That Walks, and three sealed cards; the
 * difficulty under them, with his best time for each; and the panel a fight
 * leaves behind. The cards are clicked, or driven by the arrow keys, or by the
 * d-pad and the left stick; Escape and Start are the lobby's, not ours.
 */

const LEVELS: { id: Difficulty; zh: string; en: string }[] = [
  { id: 'easy', zh: '简单', en: 'Easy' },
  { id: 'normal', zh: '普通', en: 'Normal' },
  { id: 'hard', zh: '困难', en: 'Hard' },
];

const SEALED = 3;
const PAD_FIRST = 380;
const PAD_REPEAT = 140;

const HYPERION_ART = `
<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="bq-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#170b22"/><stop offset=".55" stop-color="#421722"/><stop offset="1" stop-color="#0a0716"/>
    </linearGradient>
    <radialGradient id="bq-sun" cx="50%" cy="32%" r="52%">
      <stop offset="0" stop-color="#fff6d8"/><stop offset=".3" stop-color="#ffbe55"/>
      <stop offset=".62" stop-color="#ff6a1c" stop-opacity=".55"/><stop offset="1" stop-color="#ff5a1c" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="200" height="300" fill="url(#bq-sky)"/>
  <circle cx="100" cy="96" r="104" fill="url(#bq-sun)"/>
  <g stroke="#ffd27a" stroke-opacity=".5" stroke-width="1.4" stroke-linecap="round">
    <path d="M100 4v40M100 148v40M4 96h40M156 96h40M32 28l28 28M140 136l28 28M168 28l-28 28M60 136l-28 28"/>
  </g>
  <path d="M0 246c34-16 62-18 100-6s66 10 100-6v66H0z" fill="#120a18"/>
  <g fill="#0c0612">
    <circle cx="100" cy="118" r="11"/>
    <path d="M86 132h28l9 44h-11l-6-26h-6l-11 40H78l10-42z"/>
    <path d="M112 134l26-22 6 7-25 24z"/>
    <path d="M88 134l-24 17 5 8 24-15z"/>
  </g>
  <path d="M0 262c40-10 70-8 100 0s60 8 100 0v38H0z" fill="#07040c"/>
</svg>`;

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function bestLabel(best: number | null | undefined): string {
  return best !== null && best !== undefined && best > 0
    ? `最佳 ${clock(best)}<i>Best ${clock(best)}</i>`
    : `尚无纪录<i>No record yet</i>`;
}

export class BossUi {
  private view: 'select' | 'result' | null = null;
  private level: Difficulty = 'normal';
  private card = 0;
  private bests: Record<Difficulty, number | null> = { easy: null, normal: null, hard: null };
  private result: BossFightResult | null = null;
  private padPrev: boolean[] = [];
  private padDir = 0;
  private padAt = 0;
  private raf = 0;

  constructor(
    private readonly mount: HTMLElement,
    private readonly onFight: (difficulty: Difficulty) => void,
    private readonly onBack: () => void,
    private readonly onAgain: (difficulty: Difficulty) => void,
  ) {
    this.mount.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!el || !this.active()) return;
      const act = el.dataset.act;
      if (act === 'card') this.pickCard(Number(el.dataset.i));
      else if (act === 'level') this.pickLevel(el.dataset.l as Difficulty);
      else if (act === 'back' || act === 'leave') this.onBack();
      else if (act === 'again' && this.result) this.onAgain(this.result.difficulty);
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active()) return;
      const action = e.code === 'KeyR' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space';
      // A key still held from the fight must not start the next one.
      if (action && e.repeat) return;
      if (this.view === 'result') {
        if (e.code === 'KeyR' && this.result) {
          e.preventDefault();
          this.onAgain(this.result.difficulty);
        }
        return;
      }
      switch (e.code) {
        case 'ArrowLeft':
          this.focusCard(this.card - 1);
          break;
        case 'ArrowRight':
          this.focusCard(this.card + 1);
          break;
        case 'ArrowUp':
          this.pickLevel(LEVELS[Math.max(0, LEVELS.findIndex((l) => l.id === this.level) - 1)].id);
          break;
        case 'ArrowDown':
          this.pickLevel(LEVELS[Math.min(LEVELS.length - 1, LEVELS.findIndex((l) => l.id === this.level) + 1)].id);
          break;
        case 'Enter':
        case 'NumpadEnter':
        case 'Space':
          e.preventDefault();
          this.launch();
          break;
        default:
          return;
      }
    });

    const observer = new MutationObserver(() => this.sync());
    observer.observe(this.mount, { attributes: true });
    if (this.mount.parentElement) observer.observe(this.mount.parentElement, { attributes: true });
  }

  renderSelect(difficulty: Difficulty, bests: Record<Difficulty, number | null>): void {
    this.view = 'select';
    this.level = difficulty;
    this.bests = { ...bests };
    this.card = 0;
    this.render();
    this.sync();
  }

  renderResult(r: BossFightResult): void {
    this.view = 'result';
    this.result = r;
    this.render();
    this.sync();
  }

  /** Only while our cards are the thing on screen. */
  private active(): boolean {
    return this.view !== null && this.mount.isConnected && !this.mount.hidden && this.mount.getClientRects().length > 0;
  }

  private sync(): void {
    if (this.active()) {
      if (!this.raf) {
        const tick = (now: number) => {
          this.raf = requestAnimationFrame(tick);
          this.pollPad(now);
        };
        this.raf = requestAnimationFrame(tick);
      }
      return;
    }
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.padPrev = [];
    this.padDir = 0;
  }

  /** Which card is pointed at; only the first one is not sealed. */
  private focusCard(i: number): void {
    this.card = Math.min(SEALED, Math.max(0, i));
    this.mark();
  }

  private pickCard(i: number): void {
    this.focusCard(i);
    this.launch();
  }

  private launch(): void {
    if (this.card > 0) {
      const el = this.mount.querySelectorAll<HTMLElement>('.card')[this.card];
      if (el) {
        el.classList.remove('no');
        void el.offsetWidth;
        el.classList.add('no');
      }
      return;
    }
    this.onFight(this.level);
  }

  private pickLevel(level: Difficulty): void {
    if (this.level === level) return;
    this.level = level;
    this.render();
  }

  private mark(): void {
    this.mount.querySelectorAll<HTMLElement>('.card').forEach((el, i) => el.classList.toggle('at', i === this.card));
    this.mount.querySelectorAll<HTMLElement>('.lv').forEach((el) => el.classList.toggle('at', el.dataset.l === this.level));
  }

  private pollPad(now: number): void {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected && p.buttons.length > 9) {
        pad = p;
        break;
      }
    }
    if (!pad) {
      this.padPrev = [];
      return;
    }
    const down = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    const x = pad.axes[0] ?? 0;
    const y = pad.axes[1] ?? 0;
    const dirX = (down[15] ? 1 : 0) - (down[14] ? 1 : 0) + (x > 0.55 ? 1 : 0) - (x < -0.55 ? 1 : 0);
    const dirY = (down[13] ? 1 : 0) - (down[12] ? 1 : 0) + (y > 0.55 ? 1 : 0) - (y < -0.55 ? 1 : 0);
    const dir = dirY !== 0 ? dirY * 2 : dirX;
    const edge = (i: number) => down[i] === true && this.padPrev[i] !== true;

    if (dir !== 0) {
      if (dir !== this.padDir) {
        this.padDir = dir;
        this.padAt = now + PAD_FIRST;
        this.padMove(dir);
      } else if (now >= this.padAt) {
        this.padAt = now + PAD_REPEAT;
        this.padMove(dir);
      }
    } else {
      this.padDir = 0;
    }

    if (edge(0)) {
      if (this.view === 'result') {
        if (this.result) this.onAgain(this.result.difficulty);
      } else {
        this.launch();
      }
    } else if (edge(1)) {
      this.onBack();
    }
    this.padPrev = down;
  }

  private padMove(dir: number): void {
    if (this.view === 'result') return;
    if (dir === -2 || dir === 2) {
      const at = LEVELS.findIndex((l) => l.id === this.level);
      const next = Math.min(LEVELS.length - 1, Math.max(0, at + (dir === 2 ? 1 : -1)));
      this.pickLevel(LEVELS[next].id);
    } else {
      this.focusCard(this.card + dir);
    }
  }

  private render(): void {
    if (this.view === 'result' && this.result) {
      const r = this.result;
      const level = LEVELS.find((l) => l.id === r.difficulty) ?? LEVELS[1];
      this.mount.innerHTML = `
        <div class="boss-result">
          <div class="head">${r.victory ? '胜利 <i>Victory</i>' : '落败 <i>Defeat</i>'}</div>
          <div class="time">${clock(r.elapsed)}</div>
          <div class="best${r.isNewBest ? ' new' : ''}">${
            r.isNewBest ? '新纪录 <i>New best</i>' : bestLabel(r.bestTime)
          }</div>
          <div class="stats">
            <div><span>用时 <i>Time</i></span><b>${clock(r.elapsed)}</b></div>
            <div><span>受伤 <i>Damage taken</i></span><b>${r.damageTaken}</b></div>
            <div><span>难度 <i>Difficulty</i></span><b>${level.zh} <i>${level.en}</i></b></div>
          </div>
          <div class="actions">
            <button class="act again" data-act="again"><span class="pill">R</span>再战一场 <i>Fight again</i></button>
            <button class="act leave" data-act="leave"><span class="pill">Esc</span>离开 <i>Leave</i></button>
          </div>
        </div>`;
      return;
    }

    const sealed = Array.from({ length: SEALED }, (_, i) => `
      <button class="card sealed" data-act="card" data-i="${i + 1}"><span class="tilt">
        <span class="art sealed-art"></span>
        <span class="q">?</span>
        <span class="plate"><small>敬请期待 <i>Coming soon</i></small></span>
      </span></button>`).join('');

    this.mount.innerHTML = `
      <div class="bosses">
        <div class="head">首领战 <i>Boss fights</i></div>
        <div class="row">
          <button class="card at" data-act="card" data-i="0"><span class="tilt">
            <span class="art">${HYPERION_ART}</span>
            <span class="sun"></span>
            <span class="shine"></span>
            <span class="best">${bestLabel(this.bests[this.level])}</span>
            <span class="plate"><b>Hyperion, the Sun That Walks</b><small>行走的太阳 · 许珀里翁</small></span>
          </span></button>
          ${sealed}
        </div>
        <div class="levels">${LEVELS.map(
          (l) =>
            `<button class="lv${l.id === this.level ? ' at' : ''}" data-act="level" data-l="${l.id}">` +
            `<b>${l.zh}</b><i>${l.en}</i><small>${bestLabel(this.bests[l.id])}</small></button>`,
        ).join('')}</div>
        <p class="blurb">Hyperion 的生命为一千；你带六次冲刺。<i>Hyperion has a thousand life; you carry six dashes.</i></p>
        <button class="act back" data-act="back"><span class="pill">Esc</span>返回 <i>Back</i></button>
      </div>`;
    this.mark();
  }
}
