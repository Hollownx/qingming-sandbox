import type { SwordForm } from '../types';

interface Landmark {
  x: number;
  y: number;
  z: number;
}

const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

/**
 * 基于骨骼伸直率比值（不受手掌朝向与透视角度影响）识别 4 种核心剑诀手势：
 * - 握拳 → 剑盾护体 (SHIELD)
 * - 食指+小指伸直（摇滚/道诀）→ 大庚剑阵 (DAGENG)
 * - 双指剑诀 / 手枪手势 → 游龙随行 (DRAGON)
 * - 自然张掌 → 莲花现世 (LOTUS)
 */
export function classifySwordGesture(lm: Landmark[]): {
  form: SwordForm;
  aimU: number;
  aimV: number;
  pinch: boolean;
} {
  const ratios = FINGERS.map(([a, b, c, d]) => {
    const chain = dist3(lm[a], lm[b]) + dist3(lm[b], lm[c]) + dist3(lm[c], lm[d]);
    return dist3(lm[a], lm[d]) / (chain || 1e-4);
  });

  const out = ratios.map((r) => r > 0.86);
  const folded = ratios.map((r) => r < 0.72);
  const palmSize = dist3(lm[0], lm[9]) || 1e-4;
  const pinch = dist3(lm[4], lm[8]) / palmSize < 0.34;

  const isRock = out[0] && folded[1] && folded[2] && out[3];
  const isSword = out[0] && out[1] && folded[2] && folded[3];
  const isPalm = out[0] && out[1] && out[2] && out[3];
  const isFist = folded.every(Boolean);

  let form: SwordForm = 'LOTUS';
  if (isFist) form = 'SHIELD';
  else if (isRock) form = 'DAGENG';
  else if (isSword) form = 'DRAGON';
  else if (isPalm) form = 'LOTUS';

  const tip = form === 'DRAGON' ? lm[8] : lm[9];
  return {
    form,
    aimU: 1 - tip.x,
    aimV: tip.y,
    pinch,
  };
}

export class HandGestureService {
  enabled = false;
  status = '未开启 (按 G 启用摄像头剑诀)';
  detectedForm: SwordForm = 'LOTUS';
  aimU = 0.5;
  aimV = 0.5;
  pinching = false;

  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private landmarker: any = null;
  private lastVideoTime = -1;
  private pendingForm: SwordForm = 'LOTUS';
  private pendingSince = 0;

  async toggle(): Promise<void> {
    if (this.enabled) {
      this.stop();
      return;
    }
    this.status = '正在请求摄像头与手势模型...';
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头访问');
      }
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      const v = document.createElement('video');
      v.srcObject = this.stream;
      v.muted = true;
      v.playsInline = true;
      await v.play();
      this.video = v;

      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const wasmBase = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
      const files = await FilesetResolver.forVisionTasks(wasmBase);
      this.landmarker = await HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });

      this.enabled = true;
      this.status = '手势御剑已就绪 (双指游龙 / 握拳剑盾 / 张掌青莲 / 🤘大庚)';
    } catch (err) {
      this.stop();
      this.status = `手势启动失败: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  poll(nowSec: number): void {
    if (!this.enabled || !this.landmarker || !this.video || this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const res = this.landmarker.detectForVideo(this.video, performance.now());
    const lm = res?.landmarks?.[0] as Landmark[] | undefined;
    if (!lm) return;

    const g = classifySwordGesture(lm);
    this.aimU = g.aimU;
    this.aimV = g.aimV;
    this.pinching = g.pinch;

    // 250ms 防抖状态机
    if (g.form !== this.pendingForm) {
      this.pendingForm = g.form;
      this.pendingSince = nowSec;
    } else if (nowSec - this.pendingSince > 0.25) {
      this.detectedForm = g.form;
    }
  }

  stop(): void {
    this.enabled = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video = null;
    this.landmarker?.close?.();
    this.landmarker = null;
    this.status = '未开启 (按 G 启用摄像头剑诀)';
  }
}
