/** The six hand signs. They drive input now, not a sword array. */
export type GestureForm = 'DRAGON' | 'SHIELD' | 'LOTUS' | 'DAGENG' | 'CLEAVE' | 'BEAM';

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

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

const FORM_LABEL: Record<GestureForm, string> = {
  DRAGON: '✌️ 剑指 · 施法',
  SHIELD: '✊ 握拳 · 副键',
  LOTUS: '🖐️ 张掌 · 待命',
  DAGENG: '🤘 道印 · 下一法术',
  CLEAVE: '🤏 捏合 · 上一法术',
  BEAM: '👍 竖拇指 · 冲刺',
};

function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

/**
 * Six hand signs from finger straightness and fingertip ratios, whichever way the
 * palm faces:
 * - 👍 thumb up (four fingers folded, thumb out) → BEAM
 * - 🤏 thumb and index pinched → CLEAVE
 * - ✊ fist (four fingers folded, thumb in) → SHIELD
 * - 🤘 index and little finger out → DAGENG
 * - ✌️ two-finger sword sign → DRAGON
 * - 🖐️ open palm → LOTUS
 */
export function classifySwordGesture(lm: Landmark[]): {
  form: GestureForm;
  aimU: number;
  aimV: number;
  pinch: boolean;
} {
  const ratios = FINGERS.map(([a, b, c, d]) => {
    const chain = dist3(lm[a], lm[b]) + dist3(lm[b], lm[c]) + dist3(lm[c], lm[d]);
    return dist3(lm[a], lm[d]) / (chain || 1e-4);
  });

  const thumbChain = dist3(lm[1], lm[2]) + dist3(lm[2], lm[3]) + dist3(lm[3], lm[4]);
  const thumbRatio = dist3(lm[1], lm[4]) / (thumbChain || 1e-4);

  const out = ratios.map((r) => r > 0.85);
  const folded = ratios.map((r) => r < 0.72);
  const palmSize = dist3(lm[0], lm[9]) || 1e-4;
  const pinch = dist3(lm[4], lm[8]) / palmSize < 0.34;
  const thumbOut = thumbRatio > 0.78 && dist3(lm[4], lm[5]) / palmSize > 0.56;

  const isRock = out[0] && folded[1] && folded[2] && out[3];
  const isSword = out[0] && out[1] && folded[2] && folded[3];
  const isPalm = out[0] && out[1] && out[2] && out[3];
  const all4Folded = folded.every(Boolean);

  let form: GestureForm = 'LOTUS';
  if (all4Folded && thumbOut) form = 'BEAM';
  else if (all4Folded) form = 'SHIELD';
  else if (pinch && !isRock) form = 'CLEAVE';
  else if (isRock) form = 'DAGENG';
  else if (isSword) form = 'DRAGON';
  else if (isPalm) form = 'LOTUS';

  const tip = form === 'DRAGON' || form === 'CLEAVE' ? lm[8] : lm[9];
  return {
    form,
    aimU: 1 - tip.x,
    aimV: tip.y,
    pinch,
  };
}

export class HandGestureService {
  enabled = false;
  status = '未开启 (按 H 启用摄像头手势)';
  detectedForm: GestureForm = 'LOTUS';
  aimU = 0.5;
  aimV = 0.5;
  pinching = false;

  private video: HTMLVideoElement | null = null;
  private pipCanvas: HTMLCanvasElement | null = null;
  private pipCtx: CanvasRenderingContext2D | null = null;
  private stream: MediaStream | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private landmarker: any = null;
  private lastVideoTime = -1;
  private pendingForm: GestureForm = 'LOTUS';
  private pendingSince = 0;

  async toggle(): Promise<void> {
    if (this.enabled) {
      this.stop();
      return;
    }
    this.status = '正在请求摄像头与 MediaPipe 手势识别模型...';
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
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });

      this.mountPipCanvas();
      this.enabled = true;
      this.status = '手势已就绪 · 识别 6 式手印中';
    } catch (err) {
      this.stop();
      this.status = `手势启动失败: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  private mountPipCanvas(): void {
    this.pipCanvas?.remove();
    const c = document.createElement('canvas');
    c.width = 232;
    c.height = 174;
    c.id = 'hand-pip-canvas';
    Object.assign(c.style, {
      position: 'fixed',
      right: '16px',
      bottom: '132px',
      width: '232px',
      height: '174px',
      borderRadius: '14px',
      border: '1px solid rgba(52, 245, 165, 0.5)',
      boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
      background: '#050b14',
      zIndex: '25',
      pointerEvents: 'none',
    });
    document.body.appendChild(c);
    this.pipCanvas = c;
    this.pipCtx = c.getContext('2d');
  }

  private drawPip(lm: Landmark[] | undefined, progress: number, candidate: GestureForm): void {
    const ctx = this.pipCtx;
    const c = this.pipCanvas;
    const v = this.video;
    if (!ctx || !c || !v) return;

    const w = c.width;
    const h = c.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(v, 0, 0, w, h);
    ctx.restore();

    if (lm) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = lm[a];
        const pb = lm[b];
        ctx.beginPath();
        ctx.moveTo((1 - pa.x) * w, pa.y * h);
        ctx.lineTo((1 - pb.x) * w, pb.y * h);
        ctx.stroke();
      }
      for (let i = 0; i < lm.length; i++) {
        const p = lm[i];
        ctx.fillStyle = i === 4 || i === 8 ? '#fde047' : '#34f5a5';
        ctx.beginPath();
        ctx.arc((1 - p.x) * w, p.y * h, i % 4 === 0 ? 3.5 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bottom status bar inside PiP
    ctx.fillStyle = 'rgba(4, 12, 22, 0.78)';
    ctx.fillRect(0, h - 28, w, 28);
    ctx.fillStyle = '#34f5a5';
    ctx.fillRect(0, h - 3, w * progress, 3);
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(lm ? `${FORM_LABEL[candidate]}` : '请将单手放入镜头内...', 10, h - 10);
  }

  poll(nowSec: number): void {
    if (!this.enabled || !this.landmarker || !this.video || this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const res = this.landmarker.detectForVideo(this.video, performance.now());
    const lm = res?.landmarks?.[0] as Landmark[] | undefined;
    if (!lm) {
      this.pinching = false;
      this.drawPip(undefined, 0, this.detectedForm);
      return;
    }

    const g = classifySwordGesture(lm);
    this.aimU = g.aimU;
    this.aimV = g.aimV;
    this.pinching = g.pinch;

    let progress = 1;
    if (g.form !== this.pendingForm) {
      this.pendingForm = g.form;
      this.pendingSince = nowSec;
      progress = 0;
    } else {
      const held = nowSec - this.pendingSince;
      progress = Math.min(1, held / 0.25);
      if (held > 0.25) {
        this.detectedForm = g.form;
      }
    }
    this.drawPip(lm, progress, g.form);
  }

  stop(): void {
    this.enabled = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video = null;
    this.landmarker?.close?.();
    this.landmarker = null;
    this.pipCanvas?.remove();
    this.pipCanvas = null;
    this.pipCtx = null;
    this.status = '未开启 (按 H 启用摄像头手势)';
  }
}
