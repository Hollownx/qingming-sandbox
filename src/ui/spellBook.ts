import type { SpellKey, SpellSpec } from '../types';
import { BAR_SLOTS, SPELL_MAP, spellSigilSvg, spellStudySvg } from '../spells/registry';

/**
 * The book of spells: every spell the mode allows on the left page, and on the
 * right what the pointed spell does, how it is cast, its ink study and its
 * medallion. A click takes a spell up; the right button held on a spell and
 * moved to a key ties it there; 1 to 9 ties the pointed spell at once. The
 * book itself remembers nothing: the game persists what `onAssign` is given.
 */

export interface SpellBookOptions {
  /** The spells this mode allows: fifteen in the sandbox, nine in a boss fight. */
  getBook(): SpellKey[];
  getBar(): SpellKey[];
  getActiveSlot(): number;
  onAssign(slot: number, key: SpellKey): void;
  onTake(key: SpellKey): void;
}

const PAD_FIRST = 380;
const PAD_REPEAT = 140;

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function castRow(label: string, labelEn: string, zh: string, en: string): string {
  return `<div class="cast"><b>${label}<i>${labelEn}</i></b><span>${esc(zh)}</span><i>${esc(en)}</i></div>`;
}

function castRows(spell: SpellSpec): string {
  const zh = spell.castZh;
  const en = spell.cast;
  if (typeof zh === 'string' || typeof en === 'string') {
    return castRow('施法', 'Cast', typeof zh === 'string' ? zh : zh.keys, typeof en === 'string' ? en : en.keys);
  }
  return castRow('键盘', 'Keys', zh.keys, en.keys) + castRow('手柄', 'Pad', zh.pad, en.pad);
}

export class SpellBook {
  open = false;

  private readonly el: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly stripEl: HTMLElement;
  private readonly tipsEl: HTMLElement;
  private readonly rightEl: HTMLElement;
  private readonly wheelEl: HTMLElement;

  private pointed: SpellKey | null = null;
  private carry: SpellKey | null = null;
  private carrySlot = -1;
  private sig = '';
  private turn = 0;
  private padPrev: boolean[] = [];
  private padDir = 0;
  private padAt = 0;
  private padKeys = false;
  private wheelSig = '';

  constructor(root: HTMLElement, private readonly opts: SpellBookOptions) {
    this.el = document.createElement('div');
    this.el.id = 'book';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="leaf l">
        <div class="head"><b>法术书</b><i>Book of spells</i></div>
        <div class="grid"></div>
        <div class="strip"></div>
        <div class="tips"></div>
      </div>
      <div class="leaf r"></div>
      <div class="wheel" hidden></div>`;
    root.appendChild(this.el);

    this.gridEl = this.el.querySelector('.grid') as HTMLElement;
    this.stripEl = this.el.querySelector('.strip') as HTMLElement;
    this.tipsEl = this.el.querySelector('.tips') as HTMLElement;
    this.rightEl = this.el.querySelector('.leaf.r') as HTMLElement;
    this.wheelEl = this.el.querySelector('.wheel') as HTMLElement;

    this.tipsEl.innerHTML =
      `<p><b>点击</b>法术：拿起它<i>Click a spell to take it up</i></p>` +
      `<p><b>右键按住</b>法术，移到键位上松手：系到那个键<i>Hold the right button on a spell, flick to a key and let go to tie it there</i></p>` +
      `<p><b>1 – 9</b>：把所指法术系到该键<i>1 to 9 ties the spell you point at to that key</i></p>` +
      `<p><b>Tab</b> / <b>Esc</b>：合上<i>shuts the book</i></p>`;

    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointermove', (e) => this.onMove(e));
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener(
      'wheel',
      (e) => {
        if (!this.open) return;
        e.preventDefault();
        this.stepPointed(e.deltaY > 0 ? 1 : -1);
      },
      { passive: false },
    );
    window.addEventListener('pointerup', () => this.drop());
    window.addEventListener('pointercancel', () => this.drop());
    window.addEventListener('blur', () => this.drop());
  }

  toggle(): void {
    if (this.open) this.close();
    else this.openBook();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.carry = null;
    this.carrySlot = -1;
    this.padKeys = false;
    this.padPrev = [];
    this.el.hidden = true;
  }

  handleKey(code: string): boolean {
    if (code === 'Tab') {
      this.toggle();
      return true;
    }
    if (!this.open) return false;
    if (code === 'Escape') {
      if (this.carry) this.cancelCarry();
      else this.close();
      return true;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      if (this.pointed) this.opts.onAssign(Number(digit[1]) - 1, this.pointed);
      return true;
    }
    const per = this.perRow();
    switch (code) {
      case 'ArrowLeft':
        this.stepPointed(-1);
        return true;
      case 'ArrowRight':
        this.stepPointed(1);
        return true;
      case 'ArrowUp':
        this.stepPointed(-per);
        return true;
      case 'ArrowDown':
        this.stepPointed(per);
        return true;
      case 'Enter':
      case 'NumpadEnter':
      case 'Space':
        if (this.pointed) this.opts.onTake(this.pointed);
        return true;
      default:
        return false;
    }
  }

  step(dt: number): void {
    if (!this.open) return;
    if (this.turn > 0) {
      this.turn -= dt;
      if (this.turn <= 0) this.rightEl.classList.remove('turn');
    }
    const book = this.opts.getBook();
    const bar = this.opts.getBar();
    const sig = `${book.join(',')}|${bar.join(',')}|${this.opts.getActiveSlot()}`;
    if (sig !== this.sig) this.render();
    this.pollPad();
  }

  private openBook(): void {
    this.open = true;
    this.el.hidden = false;
    this.padPrev = [];
    this.padDir = 0;
    const book = this.opts.getBook();
    if (!this.pointed || !book.includes(this.pointed)) {
      this.pointed = this.opts.getBar()[this.opts.getActiveSlot()] ?? book[0] ?? null;
    }
    this.render();
  }

  private perRow(): number {
    return this.opts.getBook().length > 9 ? 5 : 3;
  }

  private stepPointed(step: number): void {
    const book = this.opts.getBook();
    if (book.length === 0) return;
    const at = this.pointed ? book.indexOf(this.pointed) : 0;
    const next = Math.min(book.length - 1, Math.max(0, (at < 0 ? 0 : at) + step));
    this.pointAt(book[next]);
  }

  private pointAt(key: SpellKey): void {
    if (this.pointed === key) return;
    this.pointed = key;
    this.turn = 0.28;
    this.rightEl.classList.add('turn');
    for (const cell of this.gridEl.querySelectorAll<HTMLElement>('.cell')) {
      cell.classList.toggle('at', cell.dataset.k === key);
    }
    this.renderRight();
  }

  private onMove(e: PointerEvent): void {
    if (!this.open) return;
    if (this.carry) {
      this.carrySlot = this.keyUnder(e.clientX, e.clientY);
      this.renderWheel();
      return;
    }
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.cell');
    const key = cell?.dataset.k as SpellKey | undefined;
    if (key && SPELL_MAP[key]) this.pointAt(key);
  }

  private onDown(e: PointerEvent): void {
    if (!this.open || e.button !== 2) return;
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.cell');
    const key = cell?.dataset.k as SpellKey | undefined;
    if (!key || !SPELL_MAP[key]) return;
    this.carry = key;
    this.carrySlot = -1;
    this.pointAt(key);
    this.renderWheel();
    e.preventDefault();
  }

  private onClick(e: MouseEvent): void {
    if (!this.open || this.carry) return;
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>('.cell');
    const key = cell?.dataset.k as SpellKey | undefined;
    if (key && SPELL_MAP[key]) {
      this.pointAt(key);
      this.opts.onTake(key);
      return;
    }
    const slot = target.closest<HTMLElement>('.slot');
    if (slot && this.pointed) this.opts.onAssign(Number(slot.dataset.s), this.pointed);
  }

  private drop(): void {
    if (!this.carry) return;
    const key = this.carry;
    const slot = this.carrySlot;
    this.carry = null;
    this.carrySlot = -1;
    this.renderWheel();
    if (slot >= 0) this.opts.onAssign(slot, key);
  }

  private cancelCarry(): void {
    this.carry = null;
    this.carrySlot = -1;
    this.padKeys = false;
    this.renderWheel();
  }

  private keyUnder(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    this.wheelEl.querySelectorAll<HTMLElement>('.wkey').forEach((el) => {
      const box = el.getBoundingClientRect();
      const d = Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
      if (d < bestD) {
        bestD = d;
        best = Number(el.dataset.s);
      }
    });
    return best;
  }

  private pollPad(): void {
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
    const now = performance.now();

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
      if (this.padKeys && this.carry) {
        const key = this.carry;
        const slot = this.carrySlot;
        this.cancelCarry();
        if (slot >= 0) this.opts.onAssign(slot, key);
      } else if (this.pointed) {
        this.opts.onTake(this.pointed);
      }
    } else if (edge(2)) {
      if (this.pointed) {
        this.carry = this.pointed;
        this.carrySlot = Math.max(0, this.opts.getBar().indexOf(this.pointed));
        this.padKeys = true;
        this.renderWheel();
      }
    } else if (edge(1)) {
      if (this.carry) this.cancelCarry();
      else this.close();
    } else if (edge(8)) {
      this.close();
    }
    this.padPrev = down;
  }

  private padMove(dir: number): void {
    if (this.padKeys && this.carry) {
      this.carrySlot = Math.min(BAR_SLOTS - 1, Math.max(0, this.carrySlot + (dir === 2 ? 1 : dir === -2 ? -1 : dir)));
      this.renderWheel();
      return;
    }
    const per = this.perRow();
    if (dir === -2) this.stepPointed(-per);
    else if (dir === 2) this.stepPointed(per);
    else this.stepPointed(dir);
  }

  private render(): void {
    const book = this.opts.getBook();
    const bar = this.opts.getBar();
    const active = this.opts.getActiveSlot();
    this.sig = `${book.join(',')}|${bar.join(',')}|${active}`;
    if (!this.pointed || !book.includes(this.pointed)) this.pointed = bar[active] ?? book[0] ?? null;

    this.gridEl.style.setProperty('--per', String(this.perRow()));
    this.gridEl.innerHTML = book
      .map((key) => {
        const spell = SPELL_MAP[key];
        const slot = bar.indexOf(key);
        return (
          `<button class="cell${key === this.pointed ? ' at' : ''}" data-k="${key}" style="--c:${spell.colour}">` +
          `${spellSigilSvg(spell, 46)}` +
          `<span class="nm">${esc(spell.zh)}</span><span class="en">${esc(spell.name)}</span>` +
          `${slot >= 0 ? `<span class="key">${slot + 1}</span>` : ''}</button>`
        );
      })
      .join('');

    this.stripEl.innerHTML =
      `<span class="lbl">键位 <i>Keys</i></span>` +
      bar
        .slice(0, BAR_SLOTS)
        .map((key, i) => {
          const spell = SPELL_MAP[key];
          return (
            `<button class="slot${i === active ? ' on' : ''}" data-s="${i}" style="--c:${spell.colour}">` +
            `${spellSigilSvg(spell, 26)}<span class="n">${i + 1}</span></button>`
          );
        })
        .join('');

    this.renderRight();
    this.renderWheel();
  }

  private renderRight(): void {
    const key = this.pointed;
    if (!key) {
      this.rightEl.innerHTML = '';
      return;
    }
    const spell = SPELL_MAP[key];
    const bar = this.opts.getBar();
    const keys: string[] = [];
    bar.forEach((k, i) => {
      if (k === key) keys.push(String(i + 1));
    });
    this.rightEl.innerHTML =
      `<div class="study">${spellStudySvg(spell)}</div>` +
      `<div class="medal" style="--c:${spell.colour}">${spellSigilSvg(spell, 84)}</div>` +
      `<h3>${esc(spell.zh)}</h3>` +
      `<div class="en">${esc(spell.name)}</div>` +
      `<p class="says">${esc(spell.saysZh)}</p>` +
      `<p class="says en">${esc(spell.says)}</p>` +
      castRows(spell) +
      `<div class="where"><b>键位</b><span>${keys.length ? keys.join(' · ') : '未系 · on no key'}</span></div>`;
  }

  private renderWheel(): void {
    const carry = this.carry;
    const sig = carry ? `${carry}:${this.carrySlot}` : '';
    if (sig === this.wheelSig) return;
    this.wheelSig = sig;
    this.wheelEl.hidden = !carry;
    if (!carry) return;
    const spell = SPELL_MAP[carry];
    const bar = this.opts.getBar();
    this.wheelEl.innerHTML =
      `<span class="carried" style="--c:${spell.colour}">${spellSigilSvg(spell, 34)}<b>${esc(spell.zh)}</b><i>${esc(spell.name)}</i></span>` +
      bar
        .slice(0, BAR_SLOTS)
        .map((key, i) => {
          const s = SPELL_MAP[key];
          return (
            `<button class="wkey${i === this.carrySlot ? ' at' : ''}" data-s="${i}" style="--c:${s.colour}">` +
            `${spellSigilSvg(s, 30)}<span class="n">${i + 1}</span></button>`
          );
        })
        .join('');
  }
}
