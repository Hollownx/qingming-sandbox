import { ARTS, SECTS, type ArtId, type PlayerHudState } from './types';

export class SandboxHud {
  private root: HTMLElement;
  private barEl: HTMLElement;
  private statusEl: HTMLElement;
  private bossBarEl: HTMLElement;
  private bookEl: HTMLElement;
  private bookOpen = false;

  constructor(onSelectArt: (id: ArtId) => void, onQuality: () => void, onSpawnBoss: () => void, onReset: () => void) {
    this.root = document.getElementById('hud-root')!;
    this.root.innerHTML = `
      <div id="top-hud">
        <div id="player-stats">
          <div class="stat-pill">气血 <span id="hp-val">100</span>/100</div>
          <div class="stat-pill">灵力 <span id="qi-val">100</span>/100</div>
          <div class="stat-pill" id="time-pill">时序: 正向</div>
          <div class="stat-pill" id="fps-pill">60 FPS</div>
        </div>
        <div id="boss-hud" hidden>
          <div class="boss-title"><span id="boss-name">镇狱炎魔</span> · <em id="boss-phase">巡航</em></div>
          <div class="boss-track"><div id="boss-fill"></div></div>
        </div>
        <div id="top-actions">
          <button class="hud-btn" id="btn-boss">B 召/重置Boss</button>
          <button class="hud-btn" id="btn-quality">画质: <span id="q-val">high</span></button>
          <button class="hud-btn" id="btn-reset">R 重建宗门</button>
          <button class="hud-btn" id="btn-book">Tab 仙途法典</button>
        </div>
      </div>

      <div id="crosshair"></div>
      <div id="hands-banner"></div>
      <div id="art-caption"></div>
      <div id="art-bar"></div>
      <div id="controls-tip">
        WASD 移动 · Space 踏剑二段跳 · Shift 凌空冲刺 · 左键施法(长按蓄力) · 右键/Q 青莲剑盾 · 1-0/滚轮 切神通 · T 时停/长按倒流 · G 摄像头手势 · M 静音
      </div>

      <div id="grimoire-modal" hidden>
        <div class="grimoire-sheet">
          <div class="g-head">
            <h2>仙途法典 · 四大修仙流派总览</h2>
            <button class="hud-btn" id="btn-close-book">关闭 (Tab)</button>
          </div>
          <div id="grimoire-sects"></div>
          <div id="grimoire-arts"></div>
        </div>
      </div>
    `;

    this.barEl = document.getElementById('art-bar')!;
    this.statusEl = document.getElementById('hands-banner')!;
    this.bossBarEl = document.getElementById('boss-hud')!;
    this.bookEl = document.getElementById('grimoire-modal')!;

    for (const art of ARTS) {
      const btn = document.createElement('button');
      btn.className = 'art-slot';
      btn.dataset.art = art.id;
      btn.style.setProperty('--c', art.color);
      btn.innerHTML = `
        <span class="art-ring"></span>
        <span class="art-name">${art.name}</span>
        <i class="art-key">${art.key}</i>
      `;
      btn.addEventListener('click', () => onSelectArt(art.id));
      this.barEl.appendChild(btn);
    }

    document.getElementById('btn-quality')!.addEventListener('click', onQuality);
    document.getElementById('btn-boss')!.addEventListener('click', onSpawnBoss);
    document.getElementById('btn-reset')!.addEventListener('click', onReset);
    document.getElementById('btn-book')!.addEventListener('click', () => this.toggleBook());
    document.getElementById('btn-close-book')!.addEventListener('click', () => this.toggleBook(false));

    this.populateBook(onSelectArt);
  }

  private populateBook(onSelectArt: (id: ArtId) => void): void {
    const sectsEl = document.getElementById('grimoire-sects')!;
    sectsEl.innerHTML = Object.entries(SECTS)
      .map(
        ([, s]) => `
        <div class="sect-card" style="border-color:${s.color}55">
          <div style="color:${s.color};font-weight:700;font-size:15px;">${s.name}</div>
          <div style="font-size:12px;color:#f5d47a;margin:2px 0 6px;">${s.title}</div>
          <div style="font-size:12.5px;color:#cbd8d1;">${s.summary}</div>
        </div>`
      )
      .join('');

    const artsEl = document.getElementById('grimoire-arts')!;
    artsEl.innerHTML = '';
    for (const art of ARTS) {
      const item = document.createElement('div');
      item.className = 'g-art-item';
      item.style.borderLeft = `3px solid ${art.color}`;
      item.innerHTML = `
        <div class="g-art-top">
          <strong style="color:${art.color}">${art.name}</strong>
          <span>[${art.key}] ${SECTS[art.sect].name}</span>
        </div>
        <div style="font-size:12px;color:#f5d47a;">${art.castHint}</div>
        <div style="font-size:12px;color:#b8ccc3;margin-top:3px;">${art.desc}</div>
      `;
      item.addEventListener('click', () => {
        onSelectArt(art.id);
        this.toggleBook(false);
      });
      artsEl.appendChild(item);
    }
  }

  toggleBook(force?: boolean): boolean {
    this.bookOpen = force !== undefined ? force : !this.bookOpen;
    this.bookEl.hidden = !this.bookOpen;
    if (this.bookOpen && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    return this.bookOpen;
  }

  isBookOpen(): boolean {
    return this.bookOpen;
  }

  update(s: PlayerHudState): void {
    document.getElementById('hp-val')!.textContent = String(Math.round(s.hp));
    document.getElementById('qi-val')!.textContent = String(Math.round(s.qi));
    document.getElementById('fps-pill')!.textContent = `${s.fps} FPS`;
    document.getElementById('q-val')!.textContent = s.quality;

    const timeEl = document.getElementById('time-pill')!;
    timeEl.textContent =
      s.timeMode === 'rewind'
        ? '时序: 光阴逆转中'
        : s.timeMode === 'stop'
          ? '时序: 凝滞时停'
          : '时序: 正向流动';

    this.statusEl.textContent = s.handsEnabled
      ? `${s.handsState} · 当前识别剑诀: ${s.swordForm}`
      : s.handsState;

    const art = ARTS.find((a) => a.id === s.activeArt) ?? ARTS[0];
    document.getElementById('art-caption')!.innerHTML =
      `<span style="color:${art.color}">${art.name}</span> · <small>${art.castHint}</small>`;

    this.barEl.querySelectorAll<HTMLElement>('.art-slot').forEach((el) => {
      const on = el.dataset.art === s.activeArt;
      el.classList.toggle('on', on);
      el.style.setProperty('--charge', on ? String(s.charge) : '0');
    });

    if (s.bossHp > 0 && s.bossPhase !== '未召唤') {
      this.bossBarEl.hidden = false;
      document.getElementById('boss-name')!.textContent = s.bossName;
      document.getElementById('boss-phase')!.textContent = `${s.bossPhase} (${Math.round(s.bossHp)}/${s.bossMaxHp})`;
      (document.getElementById('boss-fill') as HTMLElement).style.width = `${(s.bossHp / s.bossMaxHp) * 100}%`;
    } else {
      this.bossBarEl.hidden = true;
    }
  }
}
