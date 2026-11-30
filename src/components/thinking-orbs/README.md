# Thinking Orbs 点阵动画

独立的 Canvas2D 装饰动画，提供 `planning` 与 `shaping` 两种变体；共用一份绘制、尺寸及生命周期管理。作者源只有本目录的 `thinking-orbs.js`，业务页面、组件目录和发布包不另存一套几何实现。本组件不依赖 React、WebGL、CSS 注入或运行时网络请求，也不创建 DOM。

## 变体与官网对应

| API 变体 | 官网实际 state / engine | 采用的原始调优 | 图形 |
| --- | --- | --- | --- |
| `planning` | `weaving` / `braid` | compact 20：17 个球面背景点、3 条各 6 点的编织线，共 35 点 | 具有深度与旋转的稀疏球形点阵 |
| `shaping` | `shaping` / `morph` | 64：24 点，保留原先保单本地试用已确认的调优 | 圆、三角形、方形循环变化的等距点阵轮廓 |

官网截图中的 **Agent planning 是 weaving 的展示文案**。依据同一提交的 [demo 源码](https://github.com/Jakubantalik/Libraries.dev/blob/387b049ca8fe97b5d72999b5bf61a19ab1ccff81/sites/home/src/orbs.tsx#L37)：`LABEL_OVERRIDES` 将 `weaving` 标为 `planning`；该项不在 `LARGE_CHIPS` 中，所以通过 compact 分支以 `size={20}` 渲染。它不是 `working` / `orbits`。

`planning` 先按原 20 单位尺寸完成几何生成、半径下限和远近排序，再将完整点阵坐标与半径乘以 3.2，归一化到统一的 64 单位绘制空间，最后适配宿主 CSS 尺寸。这样保留了原尺寸的非线性半径与 `0.3` 下限；不能直接用 64 生成 planning，否则会变成 153 点的另一套调优。`shaping` 使用原 64 调优；官网同名 compact 芯片的 20 调优为 18 个更粗的点，本次没有改用这一版本。

采用的原始参数：

- `planning`：base `strandN=52, ghostN=150, turns=3, rBase=1.2, rDepth=1.8, rsPow=0.6, rMin=0.3`；preset `speed=2.75, count=0.1125, size=1.36`。按原 count/radius 规则解析为 `strandN=6, ghostN=17, rBase=1.632, rDepth=2.448`。
- `shaping`：base `rDot=0.021, iconD=1, rMin=0.25`；preset `speed=2.405, count=0.702, size=0.395, extra.spread=1.45`。

原 `frameBraid`、投影/Fibonacci 球面辅助函数、`frameMorph`、路径采样、`finalizeFrame` 与 ink painter 保留在有边界标记的代码区段，仅移除 TypeScript 类型与 imports。两种变体共用一个 painter；不是根据截图另画相似轮廓。

## 使用

先由宿主 HTML 提供 canvas、由宿主 CSS 确定尺寸和位置，再加载此脚本。装饰性画布应由宿主标记 `aria-hidden="true"`；处理进度仍用独立的可读文字说明。

```js
const api = window.__GAIP_THINKING_ORBS__;
const controller = api.mount(canvas, {
  variant: 'planning',
  color: '#111111',
  speed: 1,
  onUnavailable(reason) {
    // 仅处理本次装饰画布的降级，不改变业务进度或表单。
  }
});

// 完成、关闭、步骤重绘和页面卸载时都释放旧实例。
if (controller) controller.destroy();
```

`mount(canvas, options)` 成功返回只读控制器 `{ destroy(), getState() }`，失败返回 `null`。`variant` 默认 `shaping`，只接受上表两个公开名称；上游名称 `weaving` 不是本 API 的第三个变体。`color` 默认 `#111111`，接受 3 或 6 位十六进制色值。`speed` 默认 1，是所选原 preset 速度的非负倍率，0 为静态画面。可选 `paused:true` 同样只绘制静态画面；如需切换变体/设置，先销毁，再对同一画布重新挂载。

画布透明；使用原 light/paper ink 映射生成黑色及其深度灰阶，独立于系统深色模式。`color` 是原始 tint ramp 的基色，保留原点阵明暗与透明度：例如 `#111111` 在 shaping 的 `white=0.1` 下得到 `rgba(41,41,41,1)`，并不是所有点都强制涂成纯黑。

重复挂载已有实例的 canvas 返回 `null`，不替换旧所有者；重复加载脚本也不会创建第二个管理器。初始化失败仅以 `null` 返回并释放部分资源；成功挂载后发生绘制、context 或 RAF 失效时，先清理自身资源，再调用 `onUnavailable(reason)` 一次。宿主回调抛错不会影响表单。

## 状态与生命周期

`controller.getState()` 返回不可变快照；`api.getState(canvas)` 返回当前所有者的相同状态，未挂载或销毁后返回 `null`。字段包括：

- `variant`、`upstreamState`、`state`（`upstreamState` 别名）、`mode`、`presetSize`、`logicalSize=64`。
- `color`、`speed`、`baseSpeed`、`time`（原几何时钟）、`elapsedSeconds`、`renderedFrames`。
- CSS 尺寸 `width/height`、`pixelRatio`，及 `destroyed/animating/visible/reducedMotion/paused`。

模块只设置 canvas 的 backing-store `width/height`，不设置或读取行内 CSS。DPR 上限为 2，按画布自己的 CSS 尺寸响应 ResizeObserver/window resize；非正方形画布保持比例并居中。调用 destroy 会将 backing store 归零释放内存，CSS 尺寸仍由宿主保留。

隐藏标签页、离屏、零尺寸时暂停 RAF；恢复后不把隐藏时间计入动画时钟。实时监听 `prefers-reduced-motion`，包括旧版 media-query 接口；减弱动画时绘制原几何 `t=0.6` 的单帧。销毁停止 RAF、观察器与事件监听；过期帧和观察器回调不能复活实例、夺走新实例的帧或清空新画布。

本组件不拥有识别计时、文件上传、识别结果、已编辑字段或后端请求。保单宿主的 6 秒加载、回到上一步再重播，以及信息保留均由业务实现负责。

## 来源与许可

- 官网：[Libraries.dev / Orbs](https://libraries.dev/orbs)
- 仓库：[Jakubantalik/Libraries.dev](https://github.com/Jakubantalik/Libraries.dev)
- 锁定提交：`387b049ca8fe97b5d72999b5bf61a19ab1ccff81`
- 对应包：`thinking-orbs@0.3.2`；Copyright (c) 2026 Jakub Antalik；MIT。
- 完整原文：[vendor/LICENSE.md](vendor/LICENSE.md)，SHA-256 `915a283980628a0ca9e7b423ebafc6f3a0fa1e630ff17d34e59034808d92011c`。
- 精确路径、固定提交 raw URL 和 8 份原始来源 SHA-256：[vendor/provenance.json](vendor/provenance.json)。包括 morph、braid、core、profiles、presets、ThinkingOrb 及官网 label 分支。

官网展示代码、调优与包源码均来自上述公开固定提交。本组件没有使用付费 Studio 导出物或模型资产。分发脚本必须同时保留运行脚本、README、完整 MIT 许可及 provenance；不能只复制 JS 而遗失许可。

适配后的原始代码区段由专项锁定：

| 区段 | SHA-256 |
| --- | --- |
| shaping + 共用原 painter/finalize | `c6ac49caf6d3010815374ae203dd8910b55086bec3d61d672a330ff94206dbfd` |
| planning + 原投影/球面辅助函数 | `1263f406ac8f1eaaf9c029e22529a2b65a036ef2413ca9c792b9e1d32f7e7eb3` |

## 本地验证与回退

运行 `node tests/thinking-orbs.cjs`。目前 13 组专项覆盖原始几何/调优、planning 20→64 半径下限、混合并发、同一 canvas 的变体切换与迟到回调、DPR/尺寸、无 ResizeObserver 时初始 0×0 画布显示后恢复到 40px、实时减弱动画、隐藏/离屏暂停、初始化部分失败与运行时一次降级、透明清屏、重复脚本和 MIT 来源指纹。它们是模拟资源与几何验证；组件目录、实际浏览器像素及保单完整流程由总任务另行核对，不能由这些测试自动推定通过。

保单宿主可将中心 `variant` 在 `planning` 与 `shaping` 间切换。独立的 `center.enabled=false` 只移除点阵球心、保留青绿能量环；`mode='classic'` 只保留原符号，不挂载两种装饰动画。回退时改业务配置并刷新版本链，不覆盖整份旧业务文件，也不恢复已移除的私有几何实现。
