# 青冥问剑 · Qingming Sandbox

> 中国修仙多流派 3D 开放沙盒 Demo（剑修 / 雷修 / 五行符阵 / 太初因果），以 **Patch.gg** 风格门户呈现，支持 `moonai.loan` 域名部署。

## 四大修仙流派与 12 门神通

| 流派 | 神通 | 核心机制 |
|---|---|---|
| **青冥剑修** | 游龙御剑 / 大庚剑阵 / 一剑断山 / 青莲剑盾 | 300 口程序化汉剑飞剑群、十层同心剑域与金雷、时停视平面几何劈楼、360° 弹反盾 |
| **神霄雷修** | 九霄雷枪 / 霹雳连雷 | 掷枪引爆通天雷柱与真实弹坑、零前摇连锁电弧 |
| **青城符阵** | 离火焚林 / 玄冥冰魄 / 聚灵镇岳 | 160×160 地表四通道元素传播（火随风漫、冰冻水面、拔起残垣砖块砸坑） |
| **太初因果** | 千钧天眼 / 星坠破空 / 光阴逆转 | 空中高倍重压碾楼、穿云百米极速俯冲、30Hz 增量差分时光倒流复原废墟 |

## 本地运行与构建

```bash
npm install
npm run dev     # 本地调试
npm run build   # TypeScript 类型检查 + Vite 打包至 dist/
```

## 部署至 moonai.loan

仓库已配置 `.github/workflows/deploy.yml` 与 `public/CNAME`（`moonai.loan`）：
1. 推送至 GitHub `main` 分支后，Actions 自动打包并发布到 GitHub Pages。
2. 在域名服务商将 `moonai.loan` 的 `CNAME` 或 `A` 记录指向 `hollownx.github.io` 即可通过 `https://moonai.loan/` 访问。

## 开源协议与致谢

- 源码以 **MIT License** 开源。
- 剑阵算法与手势识别思路致谢 MIT 开源仓库 [NicoleZ-code/TheSwordArray](https://github.com/NicoleZ-code/TheSwordArray) 与 [Brando-2077/sword-array-3d](https://github.com/Brando-2077/sword-array-3d)。
