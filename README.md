# 青冥问剑 · Small Magic × 赛博机甲少女修仙 3D 手势沙盒

> 完全参考 `https://patch.gg/play/blendi/small-magic` 的实景启动与吉卜力金黄时分草原美学：进入即全屏实景花海、风吹树影、远景雪雾青峰、第三人称赛博机甲少女主角与先驱零式机甲，支持 **摄像头 6 式手势御剑**，MIT 开源部署于 `moonai.loan`。

---

## ✋ 摄像头手势御剑指南（6 式动作示例图）

点击游戏右上角 **「✋ G 开启手势」** 或直接从门户点击 **「开启手势直接御剑」**，单手置入镜头保持 `0.25s` 即可结印，右下角将实时显示镜像骨骼连线与结印进度条：

| 示例图 | 手势编号 & 名称 | 具体手势动作 | 触发神通效果 |
|---|---|---|---|
| ![剑指游龙](./public/gestures/sword-dragon.svg) | **1. ✌️ 剑指 · 游龙御剑** | 食指与中指伸直并拢，无名指、小指收拢 | 300 口飞剑聚成游龙随指尖方位穿刺砖瓦、斩击机甲 |
| ![握拳剑盾](./public/gestures/shield-fist.svg) | **2. ✊ 握拳 · 玄甲护盾** | 五指紧握成拳，大拇指扣于指节前方 | 飞剑回防结成 360° 光盾，减免 75%+ 先驱机甲炮火与激光伤害 |
| ![张掌青莲](./public/gestures/lotus-palm.svg) | **3. 🖐️ 张掌 · 青莲剑阵** | 五指自然伸展张开，掌心面向镜头 | 剑阵环绕少女旋转绽放，处于自由待命状态 |
| ![道印大庚](./public/gestures/dageng-rock.svg) | **4. 🤘 道印 · 大庚金雷阵** | 仅食指与小指竖直伸出，中指无名指内扣 | 主剑暴涨 5.5 倍悬空镇压，落下十层金色辟邪神雷狂劈目标 |
| ![捏合断山](./public/gestures/cleave-pinch.svg) | **5. 🤏 捏合 · 虚空断山** | 大拇指与食指指尖轻触捏合 | 瞬间斩出空间光刃平面切开高塔，并可劈碎 Boss 星核火球 |
| ![竖拇指光束](./public/gestures/beam-thumb.svg) | **6. 👍 竖拇指 · 翠绿轨道光束** | 四指紧握蜷曲，仅大拇指向上高高竖起 | 从机械腕甲持续发射高能翠绿轨道激光轰击地面与先驱机甲 |

---

## 🎮 视角、美学与四大修仙流派

- **默认第三人称视角 (`V` 键切换)**：平滑弹簧第三人称（支持地表防穿模 + 冲刺拉远），按 `V` 可循环切换 **第三人称 → 越肩视角 → 第一人称**。
- **赛博机甲少女主角 (`src/player/mechaMaiden.ts`)**：晶簇棘冠、多股飘逸银发、白银破损风裙摆、暗钛右臂重型机械腕甲 + 能量光剑、悬浮双翼喷口与能量光环。
- **晴空辉光与先驱零式机甲 (`src/world/sky.ts` / `src/boss/guardian.ts`)**：ACES Filmic 色调映射 + `RoomEnvironment` PBR 环境反射 + `UnrealBloomPass` 辉光 + 飘落白羽；先驱零式巨型机甲配备红眼复眼、可斩落等离火球与「斜向翠绿轨道光束扫射」。
- **13 门实景神通**：涵盖青冥剑修、神霄雷修、青城符阵（160×160 火漫/冰冻）、太初因果（60Hz 刚体断裂 + 30Hz 光阴倒流复原）。

---

## 🛠️ 本地运行与部署

```bash
npm install
npm run dev     # 本地调试
npm run build   # TypeScript 严格检查 + Vite 打包至 dist/
```

仓库已配置 `.github/workflows/deploy.yml` 与 `public/CNAME`（`moonai.loan`），推送至 GitHub `main` 分支后自动发布 GitHub Pages。

---

## 📄 开源协议与致谢

- 本项目全部源码以 **MIT License** 开源（[Hollownx/qingming-sandbox](https://github.com/Hollownx/qingming-sandbox)）。
- 剑阵数学与手势识别思路致谢 MIT 开源项目 [NicoleZ-code/TheSwordArray](https://github.com/NicoleZ-code/TheSwordArray) 与 [Brando-2077/sword-array-3d](https://github.com/Brando-2077/sword-array-3d)。
