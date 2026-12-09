import * as THREE from 'three';
import type { ArtId, CombatHudState } from '../types';
import { ARTS_MAP, artSigilSvg } from '../arts/spellBank';
import { feelBus } from '../feel/bus';

/**
 * Combat HUD following Small Magic: Eclipse's Screen Contract (original MIT code):
 * - Top center: Boss HP Band (with delayed ghost damage frozen in Time Stop) + Posture Bar + Spoken Line
 * - Bottom left: Hairline Life/Qi, Sword Flight Altitude (Sandbox only), Opening window badge, Duel scoreboard
 * - Bottom right: 9-Slot Spell Hand with procedural SVG medallions, cooldown & opening locks
 * - Overlays: Crimson Peril Diamond, Entrance Title Card, Letterbox, Great Spell Cry & HUD Hush
 */
export class CombatHud {
  readonly root: HTMLElement;
  private bossBandEl: HTMLElement;
  private bossNameEl: HTMLElement;
  private bossEpEl: HTMLElement;
  private bossHpFill: HTMLElement;
  private bossGhostFill: HTMLElement;
  private bossPostFill: HTMLElement;
  private bossSayEl: HTMLElement;

  private lifeFill: HTMLElement;
  private qiFill: HTMLElement;
  private flightBadge: HTMLElement;
  private openingBadge: HTMLElement;
  private duelBoard: HTMLElement;
  private duelScoreEl: HTMLElement;
  private duelRivalFill: HTMLElement;
  private timeBadge: HTMLElement;

  private handEl: HTMLElement;
  private captionEl: HTMLElement;
  private perilEl: HTMLElement;
  private cardEl: HTMLElement;
  private cryEl: HTMLElement;
  private letterTop: HTMLElement;
  private letterBot: HTMLElement;

  private ghostFrac = 1;
  private ghostHold = 0;
  private lastHpFrac = 1;
  private cardTimer = 0;
  private sayTimer = 0;
  private cryTimer = 0;
  private perilTarget: { pos: THREE.Vector3; eta: number } | null = null;
  private lastBarSig = '';
  private unsubs: (() => void)[] = [];

  constructor(host: HTMLElement, private onSelectSlot: (slotIdx: number) => void) {
    this.root = document.createElement('div');
    this.root.id = 'combat-hud';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="lb-bar lb-top" id="lb-top" hidden></div>
      <div class="lb-bar lb-bot" id="lb-bot" hidden></div>

      <div id="boss-band" hidden>
        <div class="bb-head">
          <span class="bb-name" id="bb-name">先驱零式</span>
          <span class="bb-ep" id="bb-ep">巡航</span>
        </div>
        <div class="bb-hp-track">
          <div class="bb-ghost" id="bb-ghost"></div>
          <div class="bb-hp" id="bb-hp"></div>
        </div>
        <div class="bb-post-track"><div class="bb-post" id="bb-post"></div></div>
        <div class="bb-say" id="bb-say" hidden></div>
      </div>

      <div id="player-cluster">
        <div class="pc-row" id="pc-flight" hidden>御剑海拔 <b>0m</b></div>
        <div class="pc-row pc-open" id="pc-open" hidden>破防窗口 <b>8.0s</b></div>
        <div class="pc-row pc-time" id="pc-time" hidden>光阴静止</div>
        <div class="pc-duel" id="pc-duel" hidden>
          <span id="duel-score">我方 0 : 0 剑傀</span>
          <div class="pc-bar"><div class="pc-fill rival" id="duel-rival-hp"></div></div>
        </div>
        <div class="pc-bar"><div class="pc-fill hp" id="pc-hp"></div></div>
        <div class="pc-bar thin"><div class="pc-fill qi" id="pc-qi"></div></div>
      </div>

      <div id="crosshair"><div class="ch-dot"></div></div>

      <div id="spell-hand-wrap">
        <div id="art-caption">游龙御剑 · 左键齐射</div>
        <div id="spell-hand"></div>
      </div>

      <div id="peril-mark" hidden><span>危</span></div>

      <div id="boss-card" hidden>
        <div class="bc-sub" id="bc-sub"></div>
        <h2 id="bc-name"></h2>
        <p id="bc-line"></p>
      </div>

      <div id="great-cry" hidden></div>
    `;
    host.appendChild(this.root);

    this.bossBandEl = this.root.querySelector('#boss-band')!;
    this.bossNameEl = this.root.querySelector('#bb-name')!;
    this.bossEpEl = this.root.querySelector('#bb-ep')!;
    this.bossHpFill = this.root.querySelector('#bb-hp')!;
    this.bossGhostFill = this.root.querySelector('#bb-ghost')!;
    this.bossPostFill = this.root.querySelector('#bb-post')!;
    this.bossSayEl = this.root.querySelector('#bb-say')!;
    this.lifeFill = this.root.querySelector('#pc-hp')!;
    this.qiFill = this.root.querySelector('#pc-qi')!;
    this.flightBadge = this.root.querySelector('#pc-flight')!;
    this.openingBadge = this.root.querySelector('#pc-open')!;
    this.timeBadge = this.root.querySelector('#pc-time')!;
    this.duelBoard = this.root.querySelector('#pc-duel')!;
    this.duelScoreEl = this.root.querySelector('#duel-score')!;
    this.duelRivalFill = this.root.querySelector('#duel-rival-hp')!;
    this.handEl = this.root.querySelector('#spell-hand')!;
    this.captionEl = this.root.querySelector('#art-caption')!;
    this.perilEl = this.root.querySelector('#peril-mark')!;
    this.cardEl = this.root.querySelector('#boss-card')!;
    this.cryEl = this.root.querySelector('#great-cry')!;
    this.letterTop = this.root.querySelector('#lb-top')!;
    this.letterBot = this.root.querySelector('#lb-bot')!;

    this.unsubs.push(
      feelBus.on('boss:card', (c) => {
        this.root.querySelector('#bc-sub')!.textContent = c.epithet;
        this.root.querySelector('#bc-name')!.textContent = c.name;
        this.root.querySelector('#bc-line')!.textContent = c.line;
        this.cardEl.hidden = false;
        this.letterTop.hidden = false;
        this.letterBot.hidden = false;
        this.cardTimer = 3.2;
      }),
      feelBus.on('boss:say', (s) => {
        this.bossSayEl.textContent = s.text;
        this.bossSayEl.style.color = s.color ?? '#f8e6b8';
        this.bossSayEl.hidden = false;
        this.sayTimer = 3.8;
      }),
      feelBus.on('peril', (p) => {
        this.perilTarget = p;
        this.perilEl.hidden = !p;
      })
    );
  }

  showCry(text: string, color: string): void {
    this.cryEl.textContent = text;
    this.cryEl.style.color = color;
    this.cryEl.hidden = false;
    this.cryTimer = 2.2;
  }

  private rebuildHand(bar: ArtId[]): void {
    const sig = bar.join(',');
    if (sig === this.lastBarSig) return;
    this.lastBarSig = sig;
    this.handEl.innerHTML = '';
    bar.forEach((id, idx) => {
      const art = ARTS_MAP[id];
      const btn = document.createElement('button');
      btn.className = 'sh-slot';
      btn.dataset.slot = String(idx);
      btn.innerHTML = `
        <span class="sh-k">${idx + 1}</span>
        ${artSigilSvg(art, 28)}
        <span class="sh-cd" hidden></span>
        <span class="sh-chg" hidden></span>
      `;
      btn.onclick = () => this.onSelectSlot(idx);
      this.handEl.appendChild(btn);
    });
  }

  update(dt: number, s: CombatHudState, hushed: boolean, camera: THREE.PerspectiveCamera): void {
    const visible = s.mode !== 'title';
    this.root.hidden = !visible;
    if (!visible) return;

    this.root.classList.toggle('is-hushed', hushed && this.cardTimer <= 0);

    if (this.cardTimer > 0) {
      this.cardTimer -= dt;
      if (this.cardTimer <= 0) {
        this.cardEl.hidden = true;
        this.letterTop.hidden = true;
        this.letterBot.hidden = true;
      }
    }
    if (this.sayTimer > 0) {
      this.sayTimer -= dt;
      if (this.sayTimer <= 0) this.bossSayEl.hidden = true;
    }
    if (this.cryTimer > 0) {
      this.cryTimer -= dt;
      if (this.cryTimer <= 0) this.cryEl.hidden = true;
    }

    // Player stats
    this.lifeFill.style.width = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100)).toFixed(1)}%`;
    this.qiFill.style.width = `${Math.max(0, Math.min(100, (s.qi / s.maxQi) * 100)).toFixed(1)}%`;
    this.flightBadge.hidden = !s.isFlying || s.mode !== 'sandbox';
    if (!this.flightBadge.hidden) {
      this.flightBadge.querySelector('b')!.textContent = `${s.altitude.toFixed(1)}m`;
    }
    this.openingBadge.hidden = s.openingTimer <= 0;
    if (!this.openingBadge.hidden) {
      this.openingBadge.querySelector('b')!.textContent = `${s.openingTimer.toFixed(1)}s`;
    }
    this.timeBadge.hidden = s.timeMode === 'run';
    this.timeBadge.textContent = s.timeMode === 'stop' ? '⏳ 光阴静止 · 冷却冻结' : '⏪ 光阴倒流';

    // Duel cluster
    this.duelBoard.hidden = s.mode !== 'duel';
    if (s.mode === 'duel') {
      this.duelScoreEl.textContent = `R${s.duelRound} · 我方 ${s.duelPlayerRounds} : ${s.duelRivalRounds} 剑傀`;
      this.duelRivalFill.style.width = `${Math.max(0, (s.duelRivalHp / s.duelRivalMaxHp) * 100).toFixed(1)}%`;
    }

    // Boss band + ghost bar (frozen during time stop)
    this.bossBandEl.hidden = !s.bossActive;
    if (s.bossActive) {
      this.bossNameEl.textContent = s.bossName;
      this.bossEpEl.textContent = s.bossEpithet;
      const hpFrac = Math.max(0, Math.min(1, s.bossHp / Math.max(1, s.bossMaxHp)));
      if (hpFrac < this.lastHpFrac - 0.004) this.ghostHold = 0.45;
      else if (hpFrac > this.lastHpFrac) this.ghostFrac = hpFrac;
      this.lastHpFrac = hpFrac;

      if (s.timeMode === 'run') {
        if (this.ghostHold > 0) this.ghostHold -= dt;
        else this.ghostFrac += (hpFrac - this.ghostFrac) * Math.min(1, dt * 4.5);
      }

      this.bossHpFill.style.width = `${(hpFrac * 100).toFixed(2)}%`;
      this.bossGhostFill.style.width = `${(Math.max(hpFrac, this.ghostFrac) * 100).toFixed(2)}%`;
      const postPct = ((s.bossMaxPosture - s.bossPosture) / Math.max(1, s.bossMaxPosture)) * 100;
      this.bossPostFill.style.width = `${Math.max(0, Math.min(100, postPct)).toFixed(1)}%`;
      this.bossBandEl.dataset.posture = s.bossPostureState;
    }

    // 9-slot spell hand
    this.rebuildHand(s.bar);
    const activeSpec = ARTS_MAP[s.activeArt];
    this.captionEl.textContent = `${activeSpec.name} · ${activeSpec.castHint}`;
    const slotBtns = this.handEl.querySelectorAll<HTMLButtonElement>('.sh-slot');
    slotBtns.forEach((btn, idx) => {
      const lim = s.slotLimits[idx];
      btn.classList.toggle('is-active', idx === s.activeSlot);
      btn.classList.toggle('is-blocked', !!lim?.blocked);
      const cdEl = btn.querySelector<HTMLElement>('.sh-cd')!;
      const chgEl = btn.querySelector<HTMLElement>('.sh-chg')!;
      if (lim && lim.cool > 0.05) {
        cdEl.hidden = false;
        cdEl.textContent = `${Math.ceil(lim.cool)}`;
      } else if (lim?.needsOpening) {
        cdEl.hidden = false;
        cdEl.textContent = '锁';
      } else {
        cdEl.hidden = true;
      }
      if (lim && lim.charges !== null) {
        chgEl.hidden = false;
        chgEl.textContent = `${lim.charges}`;
      } else {
        chgEl.hidden = true;
      }
    });

    // World-projected Peril Mark
    if (this.perilTarget && !this.perilEl.hidden) {
      const p = this.perilTarget.pos.clone().project(camera);
      if (p.z < 1) {
        const x = (p.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
        this.perilEl.style.transform = `translate(${x}px, ${y}px)`;
      } else {
        this.perilEl.hidden = true;
      }
    }
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }
}
