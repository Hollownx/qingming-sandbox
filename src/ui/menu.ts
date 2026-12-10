import type { CameraMode, QualitySetting, Settings } from '../types';
import { DEFAULT_SETTINGS, loadSettings, nextCamera, nextQuality, saveSettings } from '../settings';

/**
 * The lobby: three ways to play, then Controls, Settings and Credits; the same
 * column serves the pause page, and a wide mount beside it holds the boss cards.
 * Keyboard, mouse and gamepad all drive it, and the buttons it shows are the ones
 * of whichever device was touched last.
 */

export type MenuPage = 'main' | 'pause' | 'controls' | 'settings' | 'credits' | 'bosses' | 'result';

export interface MenuCallbacks {
  onStartSandbox(): void;
  onStartDuel(): void;
  onOpenBosses(): void;
  onResume(): void;
  onResetWorld(): void;
  onBackToTitle(): void;
  getSettings(): Settings;
  /** The game applies the settings and saves them. */
  onSettingsChanged(s: Settings): void;
}

type Device = 'keys' | 'pad';

interface Choice {
  zh: string;
  en: string;
  sub?: string;
  badge?: string;
  key?: string;
  value?: () => string;
  /** 0..1 position of a slider's handle. */
  slide?: () => number;
  set?: (fraction: number) => void;
  nudge?: (dir: number) => void;
  act?: () => void;
}

interface Bind {
  keys: string;
  pad: string;
  zh: string;
  en: string;
}

const SANDBOX_BINDS: Bind[] = [
  { keys: 'W A S D', pad: '左摇杆', zh: '移动', en: 'Move' },
  { keys: '鼠标', pad: '右摇杆', zh: '视角', en: 'Look' },
  { keys: '空格', pad: 'A', zh: '跳跃，空中再按一次', en: 'Jump, and again in the air' },
  { keys: 'Shift', pad: 'B', zh: '冲刺；按住为疾跑', en: 'Dash. Held on, sprint' },
  { keys: '左键', pad: 'RT', zh: '施法；按住蓄力', en: 'Cast; hold for more' },
  { keys: '1 – 9 或滚轮', pad: 'LB / RB', zh: '切换法术', en: 'Change spell' },
  { keys: 'Tab', pad: 'Back', zh: '法术书', en: 'The book of spells' },
  { keys: 'R', pad: 'Y 按住', zh: '重置草原', en: 'Reset the meadow' },
];

const DUEL_BINDS: Bind[] = [
  { keys: 'W A S D', pad: '左摇杆', zh: '移动', en: 'Move' },
  { keys: '空格', pad: 'A', zh: '跳跃，空中再按一次', en: 'Jump, and again in the air' },
  { keys: 'Shift', pad: 'B', zh: '冲刺', en: 'Dash' },
  { keys: '左键 轻点', pad: 'RB 轻点', zh: '雷电', en: 'Lightning' },
  { keys: '左键 按住', pad: 'RB 按住', zh: '火球，蓄得越久越大', en: 'Fire, larger the longer' },
  { keys: '右键', pad: 'LT', zh: '护盾', en: 'Ward' },
  { keys: 'F', pad: 'X', zh: '石墙', en: 'Wall of stone' },
  { keys: 'Q 或滚轮', pad: 'Y', zh: '爆阵', en: 'Explosion' },
  { keys: 'E 按住', pad: 'LB 按住', zh: '霜息', en: 'Frost' },
];

const BOSS_BINDS: Bind[] = [
  { keys: 'Q', pad: 'L3', zh: '空中下坠', en: 'Drop, in the air' },
  { keys: 'Shift', pad: 'B', zh: '冲刺，共六次', en: 'Dash; six of them' },
  { keys: '1 – 9', pad: 'LB / RB', zh: '切换法术', en: 'Change spell' },
  { keys: 'Tab', pad: 'Back', zh: '法术书（仅九式）', en: 'The book of spells (nine only)' },
];

const SHARED_BINDS: Bind[] = [
  { keys: 'P 或 Esc', pad: 'Start', zh: '菜单', en: 'Pause' },
  { keys: 'V', pad: 'R3', zh: '切换视角', en: 'Change the view' },
  { keys: 'M', pad: '—', zh: '声音开关', en: 'Sound on or off' },
  { keys: 'H', pad: '—', zh: '摄像头手势开关', en: 'Camera gestures on or off' },
];

/** What the six hand signs do once gestures are on. */
const GESTURE_BINDS: Bind[] = [
  { keys: '✌️ 剑指', pad: '—', zh: '按住施法', en: 'Hold the cast button' },
  { keys: '✊ 握拳', pad: '—', zh: '副键', en: 'Secondary button' },
  { keys: '🖐️ 张掌', pad: '—', zh: '待命', en: 'Idle' },
  { keys: '🤘 道印', pad: '—', zh: '下一个法术', en: 'Next spell' },
  { keys: '🤏 捏合', pad: '—', zh: '上一个法术', en: 'Previous spell' },
  { keys: '👍 竖拇指', pad: '—', zh: '冲刺', en: 'Dash' },
];

const QUALITY_LABEL: Record<QualitySetting, string> = {
  auto: '自动 Auto',
  high: '高 High',
  medium: '中 Medium',
  low: '低 Low',
};

const CAMERA_LABEL: Record<CameraMode, string> = {
  third: '第三人称 Third',
  shoulder: '越肩 Shoulder',
  first: '第一人称 First',
};

const PAD_FIRST = 380;
const PAD_REPEAT = 140;

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export class LobbyMenu {
  visible = false;

  private readonly root: HTMLElement;
  private readonly tag: HTMLElement;
  private readonly body: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly wide: HTMLElement;

  private page: MenuPage = 'main';
  /** The page Controls, Settings and Credits go back to. */
  private home: 'main' | 'pause' = 'main';
  private device: Device = 'keys';
  private settings: Settings = loadSettings();
  private choices: Choice[] = [];
  private focus = 0;
  private readonly focusOf: Partial<Record<MenuPage, number>> = {};
  private sig = '';
  private drag = -1;
  private hideTimer = 0;
  private raf = 0;
  private padPrev: boolean[] = [];
  private padDir = 0;
  private padAt = 0;

  constructor(root: HTMLElement, private readonly cb: MenuCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'lobby';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="col">
        <div class="kicker">Small Magic</div>
        <div class="title">小魔法</div>
        <div class="tag"></div>
        <div class="body"></div>
        <div class="foot"></div>
      </div>
      <div class="wide" hidden></div>`;
    root.appendChild(this.root);

    this.tag = this.root.querySelector('.tag') as HTMLElement;
    this.body = this.root.querySelector('.body') as HTMLElement;
    this.foot = this.root.querySelector('.foot') as HTMLElement;
    this.wide = this.root.querySelector('.wide') as HTMLElement;

    this.body.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
      if (btn) this.act(Number(btn.dataset.i));
    });
    this.body.addEventListener('mousemove', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
      if (btn) this.setFocus(Number(btn.dataset.i));
    });
    this.body.addEventListener('pointerdown', (e) => {
      const bar = (e.target as HTMLElement).closest<HTMLElement>('.bar');
      const btn = bar?.closest<HTMLButtonElement>('button[data-i]');
      if (!btn || !this.choices[Number(btn.dataset.i)]?.set) return;
      this.drag = Number(btn.dataset.i);
      this.setFocus(this.drag);
      this.dragTo(e.clientX);
      e.preventDefault();
    });
    window.addEventListener('pointermove', (e) => {
      if (this.drag >= 0) this.dragTo(e.clientX);
    });
    const endDrag = () => {
      this.drag = -1;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
    window.addEventListener('keydown', () => this.setDevice('keys'));
    window.addEventListener('pointerdown', () => this.setDevice('keys'));
  }

  getWideMount(): HTMLElement {
    return this.wide;
  }

  show(page: MenuPage): void {
    if (page === 'main' || page === 'pause') this.home = page;
    if (page === 'settings') this.settings = { ...this.cb.getSettings() };
    this.page = page;
    this.visible = true;
    window.clearTimeout(this.hideTimer);
    this.root.hidden = false;
    this.root.classList.remove('gone');
    this.focus = this.focusOf[page] ?? 0;
    this.render();
    this.start();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.drag = -1;
    this.root.classList.add('gone');
    this.hideTimer = window.setTimeout(() => {
      if (!this.visible) this.root.hidden = true;
    }, 450);
    this.stop();
  }

  handleKey(code: string): boolean {
    if (!this.visible) return false;
    if (this.page === 'bosses' || this.page === 'result') {
      if (code !== 'Escape' && code !== 'Start') return false;
      this.cb.onBackToTitle();
      return true;
    }
    switch (code) {
      case 'ArrowUp':
      case 'KeyW':
        this.move(-1);
        return true;
      case 'ArrowDown':
      case 'KeyS':
        this.move(1);
        return true;
      case 'ArrowLeft':
      case 'KeyA':
        this.nudge(-1);
        return true;
      case 'ArrowRight':
      case 'KeyD':
        this.nudge(1);
        return true;
      case 'Enter':
      case 'NumpadEnter':
      case 'Space':
        this.act(this.focus);
        return true;
      case 'Escape':
      case 'Backspace':
        this.back();
        return true;
      case 'KeyR':
        if (this.page !== 'pause') return false;
        this.cb.onResetWorld();
        return true;
      default:
        return false;
    }
  }

  private start(): void {
    if (this.raf) return;
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      this.pollPad(now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stop(): void {
    if (!this.raf) return;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.padPrev = [];
    this.padDir = 0;
  }

  /** The pad drives the menu as the keys do; a held direction repeats. */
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
    const start = down[9] === true && this.padPrev[9] !== true;
    const choose = down[0] === true && this.padPrev[0] !== true;
    const leave = down[1] === true && this.padPrev[1] !== true;
    this.padPrev = down;

    if (down.some(Boolean) || dir !== 0) this.setDevice('pad');
    if (!this.visible) return;

    const wide = this.page === 'bosses' || this.page === 'result';
    if (start) {
      if (wide) this.cb.onBackToTitle();
      else this.back();
    } else if (!wide) {
      if (dir !== 0) {
        if (dir !== this.padDir) {
          this.padDir = dir;
          this.padAt = now + PAD_FIRST;
          if (dir === -2) this.move(-1);
          else if (dir === 2) this.move(1);
          else this.nudge(dir);
        } else if (now >= this.padAt) {
          this.padAt = now + PAD_REPEAT;
          if (dir === -2) this.move(-1);
          else if (dir === 2) this.move(1);
          else this.nudge(dir);
        }
      } else {
        this.padDir = 0;
      }
      if (choose) this.act(this.focus);
      else if (leave) this.back();
    }
  }

  private setDevice(device: Device): void {
    if (this.device === device) return;
    this.device = device;
    if (this.visible) this.render();
  }

  private move(step: number): void {
    const n = this.choices.length;
    if (n === 0) return;
    this.setFocus((((this.focus + step) % n) + n) % n);
  }

  private setFocus(idx: number): void {
    if (idx === this.focus || !this.choices[idx]) return;
    this.focus = idx;
    this.focusOf[this.page] = idx;
    for (const btn of this.body.querySelectorAll<HTMLButtonElement>('button[data-i]')) {
      btn.classList.toggle('at', Number(btn.dataset.i) === idx);
    }
  }

  private nudge(dir: number): void {
    const choice = this.choices[this.focus];
    if (!choice?.nudge) return;
    choice.nudge(dir);
    this.render();
  }

  private act(idx: number): void {
    const choice = this.choices[idx];
    if (!choice) return;
    this.focus = idx;
    this.focusOf[this.page] = idx;
    if (choice.act) choice.act();
    else if (choice.nudge) this.nudge(1);
  }

  private back(): void {
    if (this.page === 'pause') this.cb.onResume();
    else if (this.page !== 'main') this.show(this.home);
  }

  private dragTo(clientX: number): void {
    const choice = this.choices[this.drag];
    const bar = this.body.querySelector<HTMLElement>(`button[data-i="${this.drag}"] .bar`);
    if (!choice?.set || !bar) return;
    const box = bar.getBoundingClientRect();
    choice.set(clamp01((clientX - box.left) / Math.max(1, box.width)));
    this.render();
  }

  private commit(): void {
    saveSettings(this.settings);
    this.cb.onSettingsChanged({ ...this.settings });
  }

  private bindRows(list: Bind[]): string {
    const device = this.device;
    return list
      .map(
        (b) =>
          `<div class="krow"><b>${esc(device === 'keys' ? b.keys : b.pad)}</b>` +
          `<span>${esc(b.zh)}<i>${esc(b.en)}</i></span></div>`,
      )
      .join('');
  }

  private pageContent(): { tag: string; html: string; choices: Choice[] } {
    const back: Choice = {
      zh: '返回',
      en: 'Back',
      key: this.device === 'keys' ? 'Esc' : 'B',
      act: () => this.back(),
    };
    switch (this.page) {
      case 'pause':
        return {
          tag: '暂停 · Paused',
          html: '',
          choices: [
            { zh: '继续', en: 'Resume', key: this.device === 'keys' ? 'Esc' : 'B', act: () => this.cb.onResume() },
            { zh: '重置草原', en: 'Reset the meadow', key: 'R', act: () => this.cb.onResetWorld() },
            { zh: '设置', en: 'Settings', act: () => this.show('settings') },
            { zh: '操作', en: 'Controls', act: () => this.show('controls') },
            { zh: '回到标题', en: 'Back to the title', act: () => this.cb.onBackToTitle() },
          ],
        };
      case 'controls':
        return {
          tag: '操作 · Controls',
          html:
            `<div class="keys">` +
            `<h4>沙盒 <i>The sandbox</i></h4>${this.bindRows(SANDBOX_BINDS)}` +
            `<h4>决斗 <i>The duel</i></h4>${this.bindRows(DUEL_BINDS)}` +
            `<h4>首领战 <i>Boss fights</i></h4>${this.bindRows(BOSS_BINDS)}` +
            `<h4>通用 <i>Always</i></h4>${this.bindRows(SHARED_BINDS)}` +
            `<h4>摄像头手势 <i>Camera gestures</i></h4>${this.bindRows(GESTURE_BINDS)}` +
            `</div>`,
          choices: [back],
        };
      case 'settings': {
        const s = this.settings;
        return {
          tag: '设置 · Settings',
          html: '',
          choices: [
            {
              zh: '音量',
              en: 'Volume',
              value: () => `${Math.round(s.volume * 100)}%`,
              slide: () => s.volume,
              set: (f) => {
                s.volume = f;
                this.commit();
              },
              nudge: (d) => {
                s.volume = clamp01(Math.round((s.volume + d * 0.05) * 100) / 100);
                this.commit();
              },
            },
            {
              zh: '鼠标灵敏度',
              en: 'Mouse sensitivity',
              value: () => `${s.mouse.toFixed(1)}×`,
              slide: () => (s.mouse - 0.1) / 2.9,
              set: (f) => {
                s.mouse = Math.round((0.1 + f * 2.9) * 10) / 10;
                this.commit();
              },
              nudge: (d) => {
                s.mouse = Math.min(3, Math.max(0.1, Math.round((s.mouse + d * 0.1) * 10) / 10));
                this.commit();
              },
            },
            {
              zh: '画质',
              en: 'Quality',
              value: () => QUALITY_LABEL[s.quality],
              nudge: () => {
                s.quality = nextQuality(s.quality);
                this.commit();
              },
              act: () => {
                s.quality = nextQuality(s.quality);
                this.commit();
              },
            },
            {
              zh: '帧率显示',
              en: 'Frame rate',
              value: () => (s.fps ? '显示 Shown' : '隐藏 Hidden'),
              nudge: () => {
                s.fps = !s.fps;
                this.commit();
              },
              act: () => {
                s.fps = !s.fps;
                this.commit();
              },
            },
            {
              zh: '视角',
              en: 'View',
              value: () => CAMERA_LABEL[s.camera],
              nudge: () => {
                s.camera = nextCamera(s.camera);
                this.commit();
              },
              act: () => {
                s.camera = nextCamera(s.camera);
                this.commit();
              },
            },
            {
              zh: '静音',
              en: 'Sound',
              value: () => (s.muted ? '关 Off' : '开 On'),
              nudge: () => {
                s.muted = !s.muted;
                this.commit();
              },
              act: () => {
                s.muted = !s.muted;
                this.commit();
              },
            },
            {
              zh: '恢复默认',
              en: 'Reset to defaults',
              act: () => {
                this.settings = { ...DEFAULT_SETTINGS };
                this.commit();
              },
            },
            back,
          ],
        };
      }
      case 'credits':
        return {
          tag: '制作名单 · Credits',
          html:
            `<div class="prose">` +
            `<p><b>Small Magic · 小魔法</b> 由 blendi 制作，与 Patch 合作。<i>Small Magic is made by blendi, with Patch.</i></p>` +
            `<p>音乐：Kevin MacLeod 的 "Achaidh Cheide"、"Enchanted Valley" 与 "Evening Fall (Harp)"（incompetech.com），CC BY 4.0。<i>Music by Kevin MacLeod, licensed Creative Commons: By Attribution 4.0.</i></p>` +
            `<p>聚岳吞日的合唱 "Agnus Dei X" 与蚀日天顶的 "Fate and Fortune"（Scott Buckley）同以 CC BY 4.0 释出。<i>Gather's choir and Zenith's music, under the same licence.</i></p>` +
            `<p>草原、法杖、法术与法阵皆由代码生成；Hyperion 的身躯出自 3D 模型。<i>The meadow, the staff, the spells and their circles are made in code.</i></p>` +
            `<p>基于 three.js 构建。<i>Built on three.js.</i></p>` +
            `</div>`,
          choices: [back],
        };
      default:
        return {
          tag: '主菜单 · Main menu',
          html: '',
          choices: [
            {
              zh: '首领战',
              en: 'Boss fights',
              sub: '与行走的太阳 Hyperion 决一死战',
              badge: '新',
              act: () => this.cb.onOpenBosses(),
            },
            {
              zh: '决斗',
              en: 'The duel',
              sub: '与另一位巫师一对一',
              act: () => this.cb.onStartDuel(),
            },
            {
              zh: '沙盒',
              en: 'The sandbox',
              sub: '十五式法术，随手施放',
              act: () => this.cb.onStartSandbox(),
            },
            { zh: '操作', en: 'Controls', act: () => this.show('controls') },
            { zh: '设置', en: 'Settings', act: () => this.show('settings') },
            { zh: '制作名单', en: 'Credits', act: () => this.show('credits') },
          ],
        };
    }
  }

  private choiceHtml(c: Choice, i: number): string {
    const sub = c.sub ? `<span class="sub">${esc(c.sub)}</span>` : '';
    const badge = c.badge ? `<em class="badge">${esc(c.badge)}</em>` : '';
    const bar = c.slide
      ? `<span class="bar"><i style="width:${(clamp01(c.slide()) * 100).toFixed(1)}%"></i></span>`
      : '';
    const value = c.value ? `<span class="val">${esc(c.value())}</span>` : '';
    const key = c.key ? `<span class="pill">${esc(c.key)}</span>` : '';
    return (
      `<button data-i="${i}" class="${c.slide ? 'slider' : ''}${i === this.focus ? ' at' : ''}">` +
      `<span class="dot"></span>` +
      `<span class="lbl"><b>${esc(c.zh)}</b><i>${esc(c.en)}</i>${sub}</span>` +
      `${badge}${bar}${value}${key}</button>`
    );
  }

  private render(): void {
    const wide = this.page === 'bosses' || this.page === 'result';
    this.root.classList.toggle('own', wide);
    this.wide.hidden = !wide;
    if (wide) {
      this.sig = '';
      return;
    }
    const { tag, html, choices } = this.pageContent();
    this.choices = choices;
    if (this.focus >= choices.length) this.focus = 0;
    const sig =
      `${this.page}|${this.device}|${html}|` +
      choices
        .map((c) => `${c.zh}${c.en}${c.sub ?? ''}${c.badge ?? ''}${c.key ?? ''}${c.value?.() ?? ''}${c.slide?.() ?? ''}`)
        .join('|');
    this.tag.textContent = tag;
    this.foot.innerHTML =
      this.device === 'keys'
        ? `<span class="pill">↑</span><span class="pill">↓</span>选择 <span class="pill">Enter</span>确认 <span class="pill">Esc</span>返回`
        : `<span class="pill">十字键</span>选择 <span class="pill">A</span>确认 <span class="pill">B</span>返回`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.body.innerHTML = `${html}<div class="list">${choices.map((c, i) => this.choiceHtml(c, i)).join('')}</div>`;
  }
}
