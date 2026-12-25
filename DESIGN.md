---
schema: design-md/v1
product: 知几 (Zhiji)
surface_mode: operate
aesthetic: 宣纸墨韵 · 现代东方精密仪器 (Xuan Paper & Vermilion Seal Instrument)
colors:
  ground: "#f5f2ea"
  surface: "#fdfcf8"
  surface_muted: "#efece3"
  ink: "#1d1b18"
  ink_secondary: "#5e5a50"
  border: "rgba(29, 27, 24, 0.12)"
  border_strong: "rgba(29, 27, 24, 0.24)"
  primary_action: "#1d2d44"
  primary_action_hover: "#2a3e5c"
  seal_red: "#b43b2b"
  mineral_jade: "#1f6e56"
  antique_gold: "#c89428"
  antique_gold_soft: "#fbf3dc"
typography:
  display_serif: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif'
  body_sans: '"PingFang SC", "Hiragino Sans GB", "HarmonyOS Sans SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif'
  mono: '"JetBrains Mono", "SF Mono", Menlo, Consolas, ui-monospace, monospace'
radii:
  panel: "8px"
  control: "6px"
  chip: "4px"
elevation:
  sm: "0 1px 2px rgba(29, 27, 24, 0.05)"
  md: "0 3px 10px -3px rgba(29, 27, 24, 0.08), 0 1px 2px rgba(29, 27, 24, 0.04)"
  lg: "0 12px 30px -12px rgba(29, 27, 24, 0.14), 0 2px 6px -2px rgba(29, 27, 24, 0.05)"
---

# 知几 · 产品视觉与设计系统（DESIGN.md）

本设计系统基于 **Impeccable**（`critique-rubric` / `craft-floor` / `mode-operate` / `quieter`）、**gstack Design Review**（7-Pass 硬门禁）与 **Frontend Design** 深度评审制定，作为 `https://qmdj.singseq.com`（`F:\qmdj`）的唯一视觉真相源。

## 1. 评审基准与 5 轮闭环演进（0–10）

| 维度 | 初始基线 | 5 轮终审 | 核心收敛与实机验收 |
| :--- | :---: | :---: | :--- |
| 顶栏与信息架构（Miller's Law ≤4） | 4.5/10 | 9.2/10 | 取消首屏自动弹窗与四步横幅（改由「使用说明」按需唤起）；顶栏收敛为「品牌 \| 时间胶囊 \| 实用工具 \| 账户」清晰分组；消除桌面重复时间戳、3 处重复未登录提示与移动端双行小字。 |
| 核心盘面自解释布局（奇门/八字/紫微/K线） | 6.5/10 | 9.3/10 | 奇门格局卡实时直出「成立 N · 未成立 M」计数；紫微用真实中文时辰（`寅 03–05`）取代开发术语 `时辰索引`；八字时间轴以选中运势读数取代箭头提示；人生 K 线删除眉标与顶栏方法论占高并柔化详卡；手机奇门 6 宫宫头严守单行 `14px` 且 3 枚徽章自动避让。 |
| AI 对话台与交互流（Layout > Prose） | 5.0/10 | 9.3/10 | 4 枚宣纸凹槽模式胶囊取代整行 `对话方式` 下拉；删除欢迎说明段落、重复登录大卡与 60 字技术术语默认预填；保留单行静谧登录条、清晰占位提示与微行底注。 |
| 次级体系、三盘联合与抽屉 | 4.5/10 | 9.2/10 | 三盘推演地图清除 80 字用法说明书与 `01/02/03` 伪编号；本命星盘默认选中 `☉ 太阳` 直接展示实时落座与聚焦相位线并移除 120px 头部装饰；全仓 18+ 体系清零违禁全大写眉标；全模式打通资料库弹窗并统一全局 `Escape` 键盘退出。 |
| 响应式一屏纪律与无障碍 | 7.0/10 | 9.5/10 | 定制 `::selection`、细滚动条、焦点环与 `@media (prefers-reduced-motion: reduce)`；全 10 种屏幕尺寸（`360×580` 至 `1920×1080`）一屏 `0px` 截断、零横向溢出、零控制台报错。 |

## 2. 核心设计铁律：让 Layout 说明一切（Layout Speaks First）

- **数据与结构直出，绝不贴说明书**：能通过排版分组、分段胶囊、默认选中首项数据（如星盘默认选中太阳、奇门格局直出成立计数）表达清楚的界面，禁止堆砌说明段落、引导横幅与按钮旁辅助句子。
- **字体（Type）**：古典符号（宫名、干支、主标题）用宋体衬线，界面控件用现代无衬线，时间/数值严格 `tabular-nums`。
- **配色（Palette）**：宣纸中性底占 90%，朱砂/石绿/泥金仅用于星门神与五行语义，青黛墨蓝（`#1D2D44`）专职主操作按钮。
- **标志性笔触（Signature Move）**：九宫/十二宫主盘采用玉版宣底 + 淡墨发丝格 + 选中态柔和泥金描边（`#FBF3DC` / `#C89428`），所有弹窗/抽屉统一 `Escape` 即退。

## 3. 禁止项（Refuse）

- 禁止在工具型操作界面（Operate）大面积使用 `2px–3px solid #121214` 粗黑框或 `box-shadow: 3px 3px 0` 硬阴影。
- 禁止在标题上方放置全大写装饰性 eyebrow kicker（如 `知几 / DIALOGUE`）。
- 禁止所有按钮共享同一高饱和底色；同一视觉区最多 1 个主 CTA。
- 禁止为了装饰牺牲任何屏幕尺寸下的一屏显示与 WCAG AA（`≥4.5:1`）对比度。
