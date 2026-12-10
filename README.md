# 小魔法 · Small Magic（青冥问剑重构版）

> 按 [patch.gg/games/blendi/small-magic](https://patch.gg/games/blendi/small-magic) 的真实结构重构：三种玩法、21 条规范法术注册表、Hyperion 首领战、七技能决斗、法术书九槽、auto 画质与单一设置对象。
> 结构与数值来自对线上包（v2.10.4）的 REA 静态分析，不是猜测。

---

## 三种玩法

| 模式 | 内容 |
|---|---|
| **首领战 Boss fights** | 与「行走的太阳」Hyperion 决一死战：1000 血，十种带预警的招式，越残越快。九个法术在 1–9 键，六段冲刺会回充，Easy / Normal / Hard 三档（他的伤害 ×0.3 / ×0.6 / ×1，你的伤害 ×2.5 / ×1.5 / ×1），每档各存一个最佳时间。另有三张封印卡。 |
| **决斗 The duel** | 一对一，三局两胜。固定七技能：雷（点按）、火（按住蓄、松手掷）、盾、墙、爆、霜、冲。对手由游戏生成；六套规则可切换（As now / Ring + lightning / Small ring / Fading fire / Lightning / Big blast）。 |
| **沙盒 The sandbox** | 独自在草原上，十五式法术随意施放：一座主堡、一间小屋、一座风磨、一座旧修道院、一座塔、一片湖、一座可以站上去的山丘，和很多草。 |

## 法术

注册表字段与线上包一一对应（`key / name / colour / pour / sides / says / cast`），中文名为本项目显示层：

| 键 | 法术 | 键 | 法术 |
|---|---|---|---|
| 1 | 千钧天眼 · Gaze | 6 | 光阴因果 · Time |
| 2 | 九霄雷枪 · Zeus's Spear | 7 | 虚空断山 · Cleave |
| 3 | 伏魔剑狱 · Shrine | 8 | 聚岳吞日 · Gather |
| 4 | 终焉天劫 · Doom | 9 | 蚀日天顶 · Zenith |
| 5 | 扶摇龙卷 · Tornado | | |

沙盒法术书共十五式（另有离火符、玄冥霜息、扶摇风、乙木春生、聚岳爆阵、太初奇点）；首领战另有星宿剑阵 Constellation 与朱砂追魂 Vermilion；决斗另有玄甲护盾 Ward 与地脉石柱 Earth。

Tab 打开法术书：点击拿起，右键按住拖到键位上系键，布局会被记住。

## 操作

| | 沙盒 | 首领战 | 决斗 |
|---|---|---|---|
| 移动 / 视角 | WASD + 鼠标 | 同左 | 同左 |
| 跳跃 | 空格 | 空格，空中再按一次向上冲刺 | 空格 |
| 冲刺 / 疾跑 | Shift / 按住 Shift | Shift（六段）/ 按住 Shift | Shift，按住跳跃则向上 |
| 施法 | 左键，按住蓄力 | 同左 | 左键：点按雷、按住火 |
| 副键 | 右键 | 右键 | 右键：盾 |
| 换法术 | 1–9 / 滚轮 | 同左 | — |
| 其它 | F 墙、Q 爆、E 霜（决斗）；R 复原；Tab 法术书；V 视角；M 静音；P/Esc 菜单 | | |

支持手柄：双摇杆、底键跳、右扳机施法、左扳机副键、右肩冲刺、左肩霜、四面键墙/爆/下落、十字键左右选 Shrine 慢/快、Start 菜单、View 法术书。

## 设置与画质

设置保存在一个对象里（`qingming.settings`）：音量、鼠标灵敏度、画质、显示帧率、视角、静音。

画质档位与线上包字段一致：`high`（ratio 1.5、shadow 4096、grass 1…）、`medium`、`low`、`lowest`（不画建筑）。`auto` 会在载入时实测帧时间选档，并把结果记在 `qingming.quality.grade`，下次从那一档起步。

## 本地运行

```bash
npm install
npm run dev     # 本地调试
npm run build   # TypeScript 严格检查 + Vite 打包至 dist/
```

## 结构

```
src/spells/      registry.ts（21 条规范注册表）、spell.ts（Spell 契约）、各法术实现
src/modes/       bossMode.ts（Hyperion 会话）、duelMode.ts（决斗规则与对手）
src/boss/        hyperion.ts（模型 + 十种招式）
src/world/       terrain.ts（弹坑 / 沟壑 / 水 / 火 / 霜 / 生长）、structures.ts（五座建筑）
src/physics/     rigid.ts（刚体 + 可断焊点）
src/ui/          menu / bossUi / spellBook / combatHud / callout
src/quality.ts   档位表 + auto 判定      src/settings.ts  单一设置对象
```

## 致谢与协议

- 原版 Small Magic 由 [@blendi](https://patch.gg/@blendi) 与 rehan、pmar、nick 制作；本仓库是按其公开页面与线上包结构做的独立实现，未使用其美术、音频或代码。
- 本项目源码以 **MIT License** 开源。
