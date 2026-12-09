import type { BossFightResult, BossId, Difficulty } from '../types';
import { ARTS_MAP, artSigilSvg } from '../arts/spellBank';
import { BOSS_ROSTER, DIFFICULTY_SCALE } from '../boss/bossVariants';
import { BOSS_LOADOUTS, loadBests } from '../modes/bossMode';

const BOSS_ORDER: BossId[] = ['pioneer', 'mahoraga', 'ashking'];

export class BossUi {
  private selectedDiff: Difficulty = 'normal';

  constructor(
    private mount: HTMLElement,
    private onLaunchBoss: (bossId: BossId, diff: Difficulty) => void,
    private onBack: () => void,
    private onRetryLast: (bossId: BossId, diff: Difficulty) => void
  ) {}

  renderSelect(): void {
    const bests = loadBests();
    const cards = BOSS_ORDER.map((id) => {
      const p = BOSS_ROSTER[id];
      const loadout = BOSS_LOADOUTS[id];
      const sigils = loadout
        .map((artId, idx) => {
          const art = ARTS_MAP[artId];
          return `<div class="bs-sigil" title="${idx + 1}. ${art.name}">${artSigilSvg(art, 20)}<span>${idx + 1}</span></div>`;
        })
        .join('');

      const diffKey = id === 'pioneer' ? this.selectedDiff : 'normal';
      const best = bests[`${id}:${diffKey}`];
      const bestHtml = best
        ? `<div class="bs-best">最佳 <b>${best.grade}</b> · ${best.score} 分 (${best.elapsed}s)</div>`
        : `<div class="bs-best muted">尚无胜绩记录</div>`;

      const diffToggle =
        id === 'pioneer'
          ? `<div class="bs-diffs">${(['easy', 'normal', 'hard'] as Difficulty[])
              .map(
                (d) =>
                  `<button class="bs-diff-btn ${this.selectedDiff === d ? 'on' : ''}" data-diff="${d}">${DIFFICULTY_SCALE[d].label}</button>`
              )
              .join('')}</div>`
          : `<div class="bs-diffs"><span class="bs-diff-fixed">定式天劫</span></div>`;

      return `
        <div class="bs-card" style="--boss-c:${p.coreHex}">
          <div class="bs-head">
            <div class="bs-sub">${p.subtitle}</div>
            <h3>${p.name}</h3>
            ${bestHtml}
          </div>
          ${diffToggle}
          <div class="bs-loadout-lbl">固定九式手牌（不覆盖沙盒法典配置）</div>
          <div class="bs-sigils">${sigils}</div>
          <button class="bs-go" data-boss="${id}">⚔️ 迎战 ${p.name.split('·')[0].trim()}</button>
        </div>
      `;
    }).join('');

    this.mount.innerHTML = `
      <div class="wide-panel">
        <div class="wide-top">
          <div>
            <div class="wide-kicker">ECLIPSE TRIALS · 三大魔神试炼</div>
            <h2>选择 Boss 战</h2>
          </div>
          <button class="wide-back" id="bs-back">← 返回 (Esc)</button>
        </div>
        <div class="bs-notice">🔒 试炼规则：仙箓法典已封印（采用固定 9 式与冷却/破防锁），禁止御剑飞行，胜负将计入评级榜单。</div>
        <div class="bs-grid">${cards}</div>
      </div>
    `;

    this.mount.querySelector('#bs-back')?.addEventListener('click', () => this.onBack());
    this.mount.querySelectorAll<HTMLButtonElement>('.bs-diff-btn').forEach((btn) => {
      btn.onclick = () => {
        this.selectedDiff = btn.dataset.diff as Difficulty;
        this.renderSelect();
      };
    });
    this.mount.querySelectorAll<HTMLButtonElement>('.bs-go').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.boss as BossId;
        this.onLaunchBoss(id, id === 'pioneer' ? this.selectedDiff : 'normal');
      };
    });
  }

  renderResult(res: BossFightResult): void {
    const mins = Math.floor(res.elapsed / 60);
    const secs = Math.floor(res.elapsed % 60).toString().padStart(2, '0');
    const prof = BOSS_ROSTER[res.bossId];
    this.mount.innerHTML = `
      <div class="wide-panel result-panel" style="--boss-c:${prof.coreHex}">
        <div class="wide-top">
          <div>
            <div class="wide-kicker">${res.victory ? '试炼捷报 · VICTORY' : '试炼折戟 · DEFEAT'}</div>
            <h2>${res.bossName}</h2>
          </div>
          <div class="res-grade">${res.grade}</div>
        </div>
        <div class="res-score-row">
          <div class="res-score-num">${res.score} <small>/ 1000 分</small> ${res.isNewBest ? '<span class="res-new">新纪录!</span>' : ''}</div>
          <div class="res-bar"><div style="width:${Math.min(100, res.score / 10)}%"></div></div>
        </div>
        <div class="res-stats">
          <div><span>耗时</span><b>${mins}:${secs}</b></div>
          <div><span>承受伤害</span><b>${res.damageTaken}</b></div>
          <div><span>架势崩解</span><b>${res.breaks} 次</b></div>
          <div><span>热震反应</span><b>${res.thermal} 次</b></div>
          <div><span>斩断星核</span><b>${res.sunCuts} 次</b></div>
          <div><span>咏唱打断 / 卡轮</span><b>${res.verdictBroken + res.jams} 次</b></div>
        </div>
        <div class="res-actions">
          <button class="t-btn primary" id="res-retry">↻ 再次挑战 (R)</button>
          <button class="t-btn" id="res-bosses">切换 Boss</button>
          <button class="t-btn" id="res-title">返回主菜单</button>
        </div>
      </div>
    `;

    this.mount.querySelector('#res-retry')?.addEventListener('click', () => this.onRetryLast(res.bossId, res.difficulty));
    this.mount.querySelector('#res-bosses')?.addEventListener('click', () => this.renderSelect());
    this.mount.querySelector('#res-title')?.addEventListener('click', () => this.onBack());
  }
}
