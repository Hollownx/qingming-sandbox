import './styles/eclipse.css';
import { QingmingGame } from './game';
import { hasWebGL2, showFatal } from './ui/fatal';

const container = document.getElementById('game-view')!;
const hud = document.getElementById('hud-root')!;

if (!hasWebGL2()) {
  showFatal(
    hud,
    '这个浏览器没有可用的 WebGL2。请打开硬件加速，或换一个支持 WebGL2 的浏览器再试。' +
      ' This browser has no usable WebGL2: turn hardware acceleration on, or try another browser.',
  );
} else {
  try {
    new QingmingGame(container);
  } catch (err) {
    showFatal(
      hud,
      '启动时出错了。 · Something went wrong while starting.',
      err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    );
  }
}
