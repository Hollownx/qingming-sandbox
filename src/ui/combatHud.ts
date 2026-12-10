import type { CameraMode, HudState, SpellKey } from '../types';
import { BAR_SLOTS, SPELL_MAP, spellSigilSvg } from '../spells/registry';

/**
 * Everything on the screen that is not the world: the nine-slot hand with its
 * cooldowns, the charge ring under the crosshair, the time badge, the dash
 * pips, the boss band and the duel scoreboard. It renders the `HudState` it is
 * handed and reads nothing else.
 */

const ABILITIES: { key: string; zh: string; en: string }[] = [
  { key: 'bolt', zh: '雷', en: 'Bolt' },
  { key: 'blast', zh: '爆', en: 'Blast' },
  { key: 'dash', zh: '冲', en: 'Dash' },
  { key: 'ward', zh: '盾', en: 'Ward' },
  { key: 'frost', zh: '霜', en: 'Frost' },
  { key: 'wall', zh: '墙', en: 'Wall' },
];

const VIEW_LABEL: Record<CameraMode, string> = {
  third: '第三人称 <i>Third person</i>',
  shoulder: '越肩 <i>Over the shoulder</i>',
  first: '第一人称 <i>First person</i>',
};

const TIME_LABEL = {
  run: '',
  stop: '时间静止 <i>Time stopped</i>',
  rewind: '倒卷光阴 <i>Winding back</i>',
} as const;

function query(root: HTMLElement, selector: string): HTMLElement {
  return root.querySelector(selector) as HTMLElement;
}

export class CombatHud {
  private readonly el: HTMLElement;
  private readonly aim: HTMLElement;
  private readonly ring: SVGCircleElement;
  private readonly timeBadge: HTMLElement;
  private readonly viewNote: HTMLElement;
  private readonly dashEl: HTMLElement;
  private readonly lifeFill: HTMLElement;
  private readonly lifeGhost: HTMLElement;
  private readonly lifeNum: HTMLElement;
  private readonly bossEl: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossKick: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossGhost: HTMLElement;
  private readonly said: HTMLElement;
  private readonly duelEl: HTMLElement;
  private readonly duelRound: HTMLElement;
  private readonly duelYou: HTMLElement;
  private readonly duelFoe: HTMLElement;
  private readonly duelFoeFill: HTMLElement;
  private readonly abilityEls: HTMLElement[] = [];
  private readonly handEl: HTMLElement;
  private readonly caption: HTMLElement;
  private readonly fpsEl: HTMLElement;
  private readonly cardEl: HTMLElement;
  private readonly cardKick: HTMLElement;
  private readonly cardName: HTMLElement;
  private readonly cardLine: HTMLElement;

  private barSig = '';
  private slots: HTMLElement[] = [];
  private slotCds: HTMLElement[] = [];
  private cdMax: number[] = [];
  private dashPips: HTMLElement[] = [];
  private lastCamera: CameraMode | null = null;
  private lastMode = '';
  private lifeGhostV = 1;
  private lifeHold = 0;
  private bossGhostV = 1;
  private bossHold = 0;
  private readonly memo = new Map<string, string>();
  private cardTimer = 0;
  private sayTimer = 0;
  private sayText = '';
  private viewTimer = 0;

  constructor(root: HTMLElement, onSelectSlot: (slot: number) => void) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="aim">
        <span class="dot"></span>
        <svg class="ring" viewBox="-26 -26 52 52">
          <circle class="track" r="20"/>
          <circle class="arc" r="20" pathLength="1" transform="rotate(-90)"/>
        </svg>
      </div>
      <div class="badge time"></div>
      <div class="view-note"></div>
      <div class="dashes"></div>
      <div class="life">
        <div class="bar"><i class="ghost"></i><i class="fill"></i></div>
        <span class="num"></span>
      </div>
      <div class="boss">
        <div class="band">
          <div class="kick"></div>
          <div class="name"></div>
          <div class="hp"><i class="ghost"></i><i class="fill"></i></div>
        </div>
        <div class="said"></div>
      </div>
      <div class="duel">
        <div class="score">
          <span class="you"></span>
          <b class="round"></b>
          <span class="foe"></span>
        </div>
        <div class="foe-life"><i></i></div>
        <div class="abilities">${ABILITIES.map(
          (a) => `<div class="ab" data-k="${a.key}"><b>${a.zh}</b><i>${a.en}</i><span></span></div>`,
        ).join('')}</div>
      </div>
      <div class="hand-wrap">
        <div class="caption"></div>
        <div class="hand"></div>
      </div>
      <div class="fps"></div>
      <div class="card"><div class="kick"></div><h2></h2><p></p></div>
      <div class="letter top"></div>
      <div class="letter bot"></div>`;
    root.appendChild(this.el);

    this.aim = query(this.el, '.aim');
    this.ring = this.el.querySelector('.ring .arc') as SVGCircleElement;
    this.timeBadge = query(this.el, '.badge.time');
    this.viewNote = query(this.el, '.view-note');
    this.dashEl = query(this.el, '.dashes');
    this.lifeFill = query(this.el, '.life .fill');
    this.lifeGhost = query(this.el, '.life .ghost');
    this.lifeNum = query(this.el, '.life .num');
    this.bossEl = query(this.el, '.boss');
    this.bossName = query(this.el, '.boss .name');
    this.bossKick = query(this.el, '.boss .kick');
    this.bossFill = query(this.el, '.boss .hp .fill');
    this.bossGhost = query(this.el, '.boss .hp .ghost');
    this.said = query(this.el, '.said');
    this.duelEl = query(this.el, '.duel');
    this.duelRound = query(this.el, '.duel .round');
    this.duelYou = query(this.el, '.duel .you');
    this.duelFoe = query(this.el, '.duel .foe');
    this.duelFoeFill = query(this.el, '.duel .foe-life i');
    this.handEl = query(this.el, '.hand');
    this.caption = query(this.el, '.caption');
    this.fpsEl = query(this.el, '.fps');
    this.cardEl = query(this.el, '.card');
    this.cardKick = query(this.el, '.card .kick');
    this.cardName = query(this.el, '.card h2');
    this.cardLine = query(this.el, '.card p');
    this.abilityEls = Array.from(this.el.querySelectorAll<HTMLElement>('.ab'));

    this.handEl.addEventListener('click', (e) => {
      const slot = (e.target as HTMLElement).closest<HTMLElement>('.slot');
      if (slot) onSelectSlot(Number(slot.dataset.s));
    });
  }

  /** The card a fight opens with: his name, what he is, and a line if there is one. */
  showBossCard(name: string, kicker: string, line: string): void {
    this.cardName.textContent = name;
    this.cardKick.textContent = kicker;
    this.cardLine.textContent = line;
    this.cardLine.hidden = line.length === 0;
    this.cardEl.classList.add('on');
    this.el.classList.add('carded');
    this.cardTimer = 3.6;
  }

  /** What the boss says, over his band. */
  say(text: string, colour = '#f1d9a4'): void {
    this.sayText = text;
    this.sayTimer = 3.4;
    this.memo.set('said', text);
    this.said.textContent = text;
    this.said.style.setProperty('--c', colour);
  }

  /** The HUD is handed the same values frame after frame: write only what changed. */
  private html(key: string, el: HTMLElement, value: string): void {
    if (this.memo.get(key) === value) return;
    this.memo.set(key, value);
    el.innerHTML = value;
  }

  private txt(key: string, el: HTMLElement, value: string): void {
    if (this.memo.get(key) === value) return;
    this.memo.set(key, value);
    el.textContent = value;
  }

  update(dt: number, s: HudState): void {
    if (s.mode !== this.lastMode) {
      this.lastMode = s.mode;
      this.el.dataset.mode = s.mode;
    }
    this.el.hidden = s.mode === 'title';

    if (this.cardTimer > 0) {
      this.cardTimer -= dt;
      if (this.cardTimer <= 0) {
        this.cardEl.classList.remove('on');
        this.el.classList.remove('carded');
      }
    }
    if (this.viewTimer > 0) {
      this.viewTimer -= dt;
      if (this.viewTimer <= 0) this.viewNote.classList.remove('on');
    }
    if (this.sayTimer > 0) this.sayTimer -= dt;
    if (s.mode === 'title') return;

    this.renderHand(s);
    this.renderAim(s);
    this.renderDashes(s);
    this.renderLife(dt, s);
    this.renderBoss(dt, s);
    this.renderDuel(s);

    if (s.cameraMode !== this.lastCamera) {
      this.lastCamera = s.cameraMode;
      this.html('view', this.viewNote, VIEW_LABEL[s.cameraMode]);
      this.viewNote.classList.add('on');
      this.viewTimer = 1.8;
    }

    this.fpsEl.hidden = !s.showFps;
    if (s.showFps) this.txt('fps', this.fpsEl, `${Math.round(s.fps)} fps`);
  }

  private renderHand(s: HudState): void {
    const sig = s.bar.join(',');
    if (sig !== this.barSig) {
      this.barSig = sig;
      this.handEl.innerHTML = s.bar
        .slice(0, BAR_SLOTS)
        .map((key: SpellKey, i: number) => {
          const spell = SPELL_MAP[key];
          return (
            `<button class="slot" data-s="${i}" style="--c:${spell.colour}">` +
            `${spellSigilSvg(spell, 40)}<span class="n">${i + 1}</span><b class="cd"></b></button>`
          );
        })
        .join('');
      this.slots = Array.from(this.handEl.querySelectorAll<HTMLElement>('.slot'));
      this.slotCds = Array.from(this.handEl.querySelectorAll<HTMLElement>('.cd'));
      this.cdMax = this.slots.map(() => 0);
      this.memo.clear();
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      slot.classList.toggle('on', i === s.activeSlot);
      slot.classList.toggle('blocked', s.slotBlocked[i] === true);
      const cd = s.slotCooldowns[i] ?? null;
      if (cd === null || cd <= 0) {
        this.cdMax[i] = 0;
        slot.classList.remove('wait');
        slot.style.removeProperty('--p');
        this.txt(`cd${i}`, this.slotCds[i], '');
        continue;
      }
      if (cd > this.cdMax[i]) this.cdMax[i] = cd;
      slot.classList.add('wait');
      slot.style.setProperty('--p', (cd / this.cdMax[i]).toFixed(3));
      this.txt(`cd${i}`, this.slotCds[i], cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1));
    }
    // The duel fights with its own kit, so there is no spell to caption there.
    const spell = s.mode === 'duel' ? undefined : SPELL_MAP[s.activeSpell];
    this.caption.hidden = !spell;
    if (spell) {
      this.html('caption', this.caption, `<b>${spell.zh}</b><i>${spell.name}</i>`);
      this.caption.style.setProperty('--c', spell.colour);
    }
  }

  private renderAim(s: HudState): void {
    const charge = Math.min(1, Math.max(0, s.charge));
    const spell = s.mode === 'duel' ? undefined : SPELL_MAP[s.activeSpell];
    if (spell) this.aim.style.setProperty('--c', spell.colour);
    this.aim.classList.toggle('charging', charge > 0.01);
    this.ring.style.strokeDashoffset = (1 - charge).toFixed(3);
    this.timeBadge.dataset.t = s.timeMode;
    this.html('time', this.timeBadge, TIME_LABEL[s.timeMode]);
    this.timeBadge.hidden = s.timeMode === 'run';
  }

  private renderDashes(s: HudState): void {
    if (this.dashPips.length !== s.maxDashes) {
      this.dashEl.innerHTML = Array.from({ length: s.maxDashes }, () => `<i class="pip"></i>`).join('');
      this.dashPips = Array.from(this.dashEl.querySelectorAll<HTMLElement>('.pip'));
    }
    for (let i = 0; i < this.dashPips.length; i++) {
      const pip = this.dashPips[i];
      pip.classList.toggle('full', i < s.dashes);
      const filling = i === s.dashes ? Math.min(1, Math.max(0, s.dashFill)) : 0;
      pip.style.setProperty('--f', filling.toFixed(3));
    }
  }

  private renderLife(dt: number, s: HudState): void {
    const frac = s.maxHp > 0 ? Math.min(1, Math.max(0, s.hp / s.maxHp)) : 0;
    if (frac < this.lifeGhostV) {
      this.lifeHold += dt;
      if (this.lifeHold > 0.35) this.lifeGhostV = Math.max(frac, this.lifeGhostV - dt * 0.6);
    } else {
      this.lifeGhostV = frac;
      this.lifeHold = 0;
    }
    this.lifeFill.style.width = `${(frac * 100).toFixed(1)}%`;
    this.lifeGhost.style.width = `${(this.lifeGhostV * 100).toFixed(1)}%`;
    this.txt('life', this.lifeNum, String(Math.max(0, Math.ceil(s.hp))));
    this.el.classList.toggle('low', frac > 0 && frac < 0.3);
  }

  private renderBoss(dt: number, s: HudState): void {
    this.bossEl.hidden = !s.bossActive;
    if (!s.bossActive) return;
    this.txt('bossName', this.bossName, s.bossName);
    this.txt('bossKick', this.bossKick, s.bossKicker);
    const frac = s.bossMaxHp > 0 ? Math.min(1, Math.max(0, s.bossHp / s.bossMaxHp)) : 0;
    if (frac < this.bossGhostV) {
      this.bossHold += dt;
      if (this.bossHold > 0.45) this.bossGhostV = Math.max(frac, this.bossGhostV - dt * 0.45);
    } else {
      this.bossGhostV = frac;
      this.bossHold = 0;
    }
    this.bossFill.style.width = `${(frac * 100).toFixed(2)}%`;
    this.bossGhost.style.width = `${(this.bossGhostV * 100).toFixed(2)}%`;
    const line = this.sayTimer > 0 ? this.sayText : s.bossLine;
    this.said.classList.toggle('on', line.length > 0);
    if (this.sayTimer <= 0) this.txt('said', this.said, s.bossLine);
  }

  private renderDuel(s: HudState): void {
    const on = s.mode === 'duel';
    this.duelEl.hidden = !on;
    if (!on) return;
    this.html('duelRound', this.duelRound, `第 ${s.duelRound} 回合<i>Round ${s.duelRound}</i>`);
    this.html('duelYou', this.duelYou, `<b>${s.duelYou}</b><i>你 You</i>`);
    this.html('duelFoe', this.duelFoe, `<b>${s.duelFoe}</b><i>对手 Rival</i>`);
    const frac = s.duelFoeMaxHp > 0 ? Math.min(1, Math.max(0, s.duelFoeHp / s.duelFoeMaxHp)) : 0;
    this.duelFoeFill.style.width = `${(frac * 100).toFixed(1)}%`;
    for (const el of this.abilityEls) {
      const left = s.duelWaits[el.dataset.k ?? ''] ?? 0;
      el.classList.toggle('wait', left > 0);
      const span = el.querySelector('span');
      if (span) this.txt(`ab${el.dataset.k ?? ''}`, span, left > 0 ? (left >= 1 ? String(Math.ceil(left)) : left.toFixed(1)) : '');
    }
  }
}
