import { feelBus } from './bus';

/**
 * Feel Director (original MIT implementation):
 * Coordinates hitstop frames, slow-motion "Hung Blows", camera FOV/shake impulses,
 * HUD hush fades during cinematics, and per-visit Great Spell callouts.
 */
export class FeelDirector {
  private hitstopTimer = 0;
  private slowTimer = 0;
  private slowScale = 0.24;
  private hudHushTimer = 0;
  private crySeen = new Set<string>();
  private unsubs: (() => void)[] = [];

  cameraFovKick = 0;
  cameraShakeKick = 0;

  onCry?: (text: string, color: string) => void;

  constructor() {
    this.unsubs.push(
      feelBus.on('hit', (e) => {
        if (e.heavy) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.26);
          this.cameraFovKick = Math.max(this.cameraFovKick, 2.2);
        }
      }),
      feelBus.on('thermal', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.095);
        this.slowTimer = Math.max(this.slowTimer, 0.28);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.42);
        this.cameraFovKick = Math.max(this.cameraFovKick, 4.5);
      }),
      feelBus.on('deflect', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.09);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.34);
      }),
      feelBus.on('counter', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.105);
        this.slowTimer = Math.max(this.slowTimer, 0.32);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.45);
      }),
      feelBus.on('sunCut', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.1);
        this.cameraFovKick = Math.max(this.cameraFovKick, 3.8);
      }),
      feelBus.on('wheelJam', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.14);
        this.slowTimer = Math.max(this.slowTimer, 0.48);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.52);
      }),
      feelBus.on('posture:break', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.17);
        this.slowTimer = Math.max(this.slowTimer, 0.65);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.72);
        this.cameraFovKick = Math.max(this.cameraFovKick, 6.2);
        this.hudHushTimer = Math.max(this.hudHushTimer, 1.2);
      }),
      feelBus.on('verdictBroken', () => {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.18);
        this.slowTimer = Math.max(this.slowTimer, 0.72);
        this.cameraShakeKick = Math.max(this.cameraShakeKick, 0.8);
        this.cameraFovKick = Math.max(this.cameraFovKick, 7.0);
        this.hudHushTimer = Math.max(this.hudHushTimer, 1.4);
      }),
      feelBus.on('hud:hush', (e) => {
        this.hudHushTimer = Math.max(this.hudHushTimer, Math.min(6, Math.max(0.2, e.s)));
      }),
      feelBus.on('cry', (e) => {
        if (this.crySeen.has(e.id)) return;
        this.crySeen.add(e.id);
        this.onCry?.(e.text, e.color);
      })
    );
  }

  resetSession(): void {
    this.hitstopTimer = 0;
    this.slowTimer = 0;
    this.hudHushTimer = 0;
    this.cameraFovKick = 0;
    this.cameraShakeKick = 0;
    this.crySeen.clear();
  }

  step(realDt: number): void {
    if (this.hitstopTimer > 0) this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
    else if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - realDt);

    if (this.hudHushTimer > 0) this.hudHushTimer = Math.max(0, this.hudHushTimer - realDt);
    this.cameraFovKick = Math.max(0, this.cameraFovKick - realDt * 18);
    this.cameraShakeKick = Math.max(0, this.cameraShakeKick - realDt * 2.8);
  }

  worldTimeScale(basePace: number): number {
    if (basePace <= 0) return 0;
    if (this.hitstopTimer > 0) return 0;
    if (this.slowTimer > 0) return Math.min(basePace, this.slowScale);
    return basePace;
  }

  isHushed(): boolean {
    return this.hudHushTimer > 0;
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }
}
