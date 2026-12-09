import { ARTS, SECTS, type ArtId, type PlayerHudState } from './types';

export type StartMode = 'sandbox' | 'boss' | 'hands';

const ART_ICONS: Record<ArtId, string> = {
  sword_dragon: '⚔️',
  sword_dageng: '⚡',
  cleave_sky: '🌙',
  thunder_spear: '🔱',
  thunder_chain: '🌩️',
  fire_talism: '🔥',
  frost_breath: '❄️',
  gather_seal: '🪨',
  gaze_weight: '👁️',
  nadir_drop: '☄️',
  time_karma: '⏳',
  sword_shield: '🛡️',
  orbital_beam: '💚',
};

const GESTURE_GUIDE = [
  { img: './gestures/sword-dragon.svg', title: '✌️ 剑指 · 游龙御剑', action: '食指+中指伸直并拢，无名指/小指收拢', effect: '百口飞剑聚成游龙流光随指尖穿梭破敌' },
  { img: './gestures/shield-fist.svg', title: '✊ 握拳 · 玄甲护盾', action: '五指紧握成拳，大拇指扣于指节前方', effect: '飞剑回防结成 360° 光盾，减免并弹反机甲炮火' },
  { img: './gestures/lotus-palm.svg', title: '🖐️ 张掌 · 青莲剑阵', action: '五指自然张开面向镜头', effect: '飞剑收束为少女背后洁白羽扇光环，回归静谧态' },
  { img: './gestures/dageng-rock.svg', title: '🤘 道印 · 大庚金雷阵', action: '食指与小指竖直伸出，中指无名指内扣', effect: '主剑暴涨 5 倍并唤出金色辟邪神雷狂劈阵内楼阁' },
  { img: './gestures/cleave-pinch.svg', title: '🤏 捏合 · 虚空一剑断山', action: '大拇指与食指指尖轻触捏合', effect: '瞬间斩出空间光刃，拦腰劈开高塔或削碎星核火球' },
  { img: './gestures/beam-thumb.svg', title: '👍 竖拇指 · 翠绿轨道光束', action: '四指蜷曲握紧，仅大拇指向上高高竖起', effect: '从机械腕甲发射高能翠绿激光，轰塌建筑并重创机甲' },
];

export class SandboxHud {
  private root: HTMLElement;
  private titleEl: HTMLElement;
  private topHudEl: HTMLElement;
  private barEl: HTMLElement;
  private statusEl: HTMLElement;
  private bossBarEl: HTMLElement;
  private bookEl: HTMLElement;
  private guideEl: HTMLElement;
  private crosshairEl: HTMLElement;
  private captionEl: HTMLElement;
  private tipEl: HTMLElement;
  private bookOpen = false;
  private guideOpen = false;

  constructor(
    inTitleMode: boolean,
    onSelectArt: (id: ArtId) => void,
    onQuality: () => void,
    onSpawnBoss: () => void,
    onReset: () => void,
    onHands: () => void,
    onView: () => void,
    onStartGame: (mode: StartMode) => void
  ) {
    this.root = document.getElementById('hud-root')!;
    this.root.innerHTML = `
      <div id="title-overlay" ${inTitleMode ? '' : 'hidden'}>
        <h1 class="hero-heading">青冥问剑</h1>
        <div class="hero-sub">QINGMING MAGIC · 赛博机甲少女修仙 · 第三人称 3D 手势沙盒</div>
        <div class="title-emblems">
          <span class="emblem-dot" style="--c:#34f5a5" title="青冥剑阵">⚔️</span>
          <span class="emblem-dot" style="--c:#fde047" title="大庚金雷">⚡</span>
          <span class="emblem-dot" style="--c:#38bdf8" title="3D克拉尼阵">🌀</span>
          <span class="emblem-dot" style="--c:#ff7a1c" title="离火焚林">🔥</span>
          <span class="emblem-dot" style="--c:#93c5fd" title="玄冥冰魄">❄️</span>
          <span class="emblem-dot" style="--c:#f59e0b" title="光阴逆转">⏳</span>
          <span class="emblem-dot" style="--c:#10b981" title="翠绿轨道光束">💚</span>
        </div>
        <div class="title-actions">
          <button class="t-btn primary" id="start-sandbox">▶ 进入自由沙盒</button>
          <button class="t-btn" id="start-boss">⚔️ 迎战先驱机甲</button>
          <button class="t-btn" id="start-hands">✋ 摄像头手势御剑</button>
          <button class="t-btn" id="start-guide">📖 6 式手势示例图</button>
        </div>
        <div class="t-hint">THIRD-PERSON · 6 MEDIAPIPE HAND GESTURES · GHIBLI MEADOW × MECHA · MIT</div>
      </div>

      <div id="top-hud" ${inTitleMode ? 'hidden' : ''}>
        <div id="player-stats">
          <div class="stat-pill">气血 <span id="hp-val">100</span>/100</div>
          <div class="stat-pill">灵力 <span id="qi-val">100</span>/100</div>
          <div class="stat-pill" id="time-pill">时序: 正向</div>
          <div class="stat-pill" id="fps-pill">60 FPS</div>
        </div>
        <div id="boss-hud" hidden>
          <div class="boss-title"><span id="boss-name">先驱零式 · PIONEER-01</span> · <em id="boss-phase">巡航</em></div>
          <div class="boss-track"><div id="boss-fill"></div></div>
        </div>
        <div id="top-actions">
          <button class="hud-btn" id="btn-boss">B 召机甲Boss</button>
          <button class="hud-btn" id="btn-quality">画质: <span id="q-val">high</span></button>
          <button class="hud-btn" id="btn-reset">R 重建</button>
          <button class="hud-btn" id="btn-book">Tab 法典</button>
        </div>
      </div>

      <div id="crosshair" ${inTitleMode ? 'hidden' : ''}></div>
      <div id="hands-banner"></div>
      <div id="art-caption" ${inTitleMode ? 'hidden' : ''}></div>
      <div id="art-bar" ${inTitleMode ? 'hidden' : ''}></div>
      <div id="controls-tip" ${inTitleMode ? 'hidden' : ''}>
        WASD 移动 · Space 二段跳 · Shift 冲刺 · 左键施法 · Q/右键 护盾 · G 手势 · H 图鉴 · V 切视角 · B 召唤Boss
      </div>

      <div id="grimoire-modal" hidden>
        <div class="grimoire-sheet">
          <div class="g-head">
            <h2>仙途法典 · 四大流派 13 门神通</h2>
            <button class="hud-btn" id="btn-close-book">关闭 (Tab)</button>
          </div>
          <div id="grimoire-sects"></div>
          <div id="grimoire-arts"></div>
        </div>
      </div>

      <div id="gesture-modal" hidden>
        <div class="grimoire-sheet">
          <div class="g-head">
            <h2>御剑手势操作指南 · 6 式动作示例图</h2>
            <button class="hud-btn" id="btn-close-guide">关闭 (H)</button>
          </div>
          <p class="g-sub">按 <b>G</b> 或点击顶部「手势御剑」启用摄像头，单手保持 0.25 秒即可结印；屏幕右下角实时叠加镜像骨骼连线。</p>
          <div id="gesture-grid"></div>
        </div>
      </div>
    `;

    this.titleEl = document.getElementById('title-overlay')!;
    this.topHudEl = document.getElementById('top-hud')!;
    this.barEl = document.getElementById('art-bar')!;
    this.statusEl = document.getElementById('hands-banner')!;
    this.bossBarEl = document.getElementById('boss-hud')!;
    this.bookEl = document.getElementById('grimoire-modal')!;
    this.guideEl = document.getElementById('gesture-modal')!;
    this.crosshairEl = document.getElementById('crosshair')!;
    this.captionEl = document.getElementById('art-caption')!;
    this.tipEl = document.getElementById('controls-tip')!;

    for (const art of ARTS) {
      const btn = document.createElement('button');
      btn.className = 'art-slot';
      btn.dataset.art = art.id;
      btn.title = `${art.name} [${art.key}] - ${art.castHint}`;
      btn.style.setProperty('--c', art.color);
      btn.innerHTML = `
        <span class="art-ring"></span>
        <span class="art-icon">${ART_ICONS[art.id]}</span>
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
    document.getElementById('btn-close-guide')!.addEventListener('click', () => this.toggleGuide(false));

    document.getElementById('top-hands')?.addEventListener('click', onHands);
    document.getElementById('top-guide')?.addEventListener('click', () => this.toggleGuide());
    document.getElementById('top-view')?.addEventListener('click', onView);
    document.getElementById('top-full')?.addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });

    document.getElementById('start-sandbox')?.addEventListener('click', () => onStartGame('sandbox'));
    document.getElementById('start-boss')?.addEventListener('click', () => onStartGame('boss'));
    document.getElementById('start-hands')?.addEventListener('click', () => onStartGame('hands'));
    document.getElementById('start-guide')?.addEventListener('click', () => this.toggleGuide(true));

    this.populateBook(onSelectArt);
    this.populateGestureGuide();
  }

  setTitleVisible(visible: boolean): void {
    this.titleEl.hidden = !visible;
    this.topHudEl.hidden = visible;
    this.crosshairEl.hidden = visible;
    this.barEl.hidden = visible;
    this.captionEl.hidden = visible;
    this.tipEl.hidden = visible;
  }

  private populateGestureGuide(): void {
    document.getElementById('gesture-grid')!.innerHTML = GESTURE_GUIDE.map(
      (g) => `
      <div class="gesture-card">
        <img src="${g.img}" alt="${g.title}" />
        <div class="gc-body">
          <strong>${g.title}</strong>
          <div class="gc-act"><b>动作：</b>${g.action}</div>
          <div class="gc-eff"><b>招式：</b>${g.effect}</div>
        </div>
      </div>`
    ).join('');
  }

  private populateBook(onSelectArt: (id: ArtId) => void): void {
    document.getElementById('grimoire-sects')!.innerHTML = Object.entries(SECTS)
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
          <strong style="color:${art.color}">${ART_ICONS[art.id]} ${art.name}</strong>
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
    if (this.bookOpen) this.toggleGuide(false);
    this.bookEl.hidden = !this.bookOpen;
    if (this.bookOpen && document.pointerLockElement) document.exitPointerLock?.();
    return this.bookOpen;
  }

  toggleGuide(force?: boolean): boolean {
    this.guideOpen = force !== undefined ? force : !this.guideOpen;
    if (this.guideOpen) this.toggleBook(false);
    this.guideEl.hidden = !this.guideOpen;
    if (this.guideOpen && document.pointerLockElement) document.exitPointerLock?.();
    return this.guideOpen;
  }

  isAnyModalOpen(): boolean {
    return this.bookOpen || this.guideOpen;
  }

  update(s: PlayerHudState): void {
    document.getElementById('hp-val')!.textContent = String(Math.round(s.hp));
    document.getElementById('qi-val')!.textContent = String(Math.round(s.qi));
    document.getElementById('fps-pill')!.textContent = `${s.fps} FPS`;
    document.getElementById('q-val')!.textContent = s.quality;

    const topView = document.getElementById('top-view');
    if (topView) {
      topView.textContent =
        s.cameraMode === 'third' ? '📷 第三人称 (V)' : s.cameraMode === 'shoulder' ? '📷 越肩视角 (V)' : '📷 第一人称 (V)';
    }
    const topHands = document.getElementById('top-hands');
    if (topHands) {
      topHands.textContent = s.handsEnabled ? '✋ 关闭手势 (G)' : '✋ 手势御剑 (G)';
      topHands.classList.toggle('on', s.handsEnabled);
    }

    document.getElementById('time-pill')!.textContent =
      s.timeMode === 'rewind' ? '时序: 逆转' : s.timeMode === 'stop' ? '时序: 时停' : '时序: 正向';

    this.statusEl.textContent = s.handsEnabled ? `${s.handsState} · 识别: ${s.swordForm}` : '';

    const art = ARTS.find((a) => a.id === s.activeArt) ?? ARTS[0];
    this.captionEl.innerHTML = `<span style="color:${art.color}">${ART_ICONS[art.id]} ${art.name}</span> · <small>${art.castHint}</small>`;

    this.barEl.querySelectorAll<HTMLElement>('.art-slot').forEach((el) => {
      const on = el.dataset.art === s.activeArt;
      el.classList.toggle('on', on);
      el.style.setProperty('--charge', on ? String(s.charge) : '0');
    });

    if (s.bossHp > 0 && s.bossPhase !== '未召唤' && this.titleEl.hidden) {
      this.bossBarEl.hidden = false;
      document.getElementById('boss-name')!.textContent = s.bossName;
      document.getElementById('boss-phase')!.textContent = `${s.bossPhase} (${Math.round(s.bossHp)}/${s.bossMaxHp})`;
      (document.getElementById('boss-fill') as HTMLElement).style.width = `${(s.bossHp / s.bossMaxHp) * 100}%`;
    } else {
      this.bossBarEl.hidden = true;
    }
  }
}
