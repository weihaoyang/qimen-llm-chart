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

## 1. 评审基准与改造目标（0–10）

| 维度 | 改造前 | 目标 | 核心问题与收敛方案 |
| :--- | :---: | :---: | :--- |
| 视觉克制与表面层级（`quieter` + App UI Hard Rules） | 4/10 | 9/10 | 146 处 `2px–3px solid #121214` 粗黑框与 `3px 3px 0` 硬偏移阴影导致全屏视觉噪点过高；改为 `1px` 淡墨发丝线 + 温润环境阴影，仅九宫主盘外框与当前选中宫位保留明确墨金结构线。 |
| 信息层级与认知负荷（Miller's Law ≤4） | 4.5/10 | 9/10 | 顶栏 8 个辅助按钮与 15 个模式标签同权抢焦，桌面端出现两个重复的「带入胜天半子」入口；辅助按钮降噪为幽灵态，顶栏仅保留「改时间」唯一深墨蓝主动作，模式条改为凹槽分段控件，隐藏桌面中栏重复跳转卡。 |
| 排版与东方质感（`frontend-design` + `craft-floor`） | 4/10 | 9/10 | 全屏滥用 `system-ui` + `font-weight: 950`；引入宋体典籍字阶（品牌「知几」、奇门八卦宫名、八字干支、紫微宫名），正文回落 `400/500/600/700`，全面启用 `tabular-nums`，删除违禁 eyebrow kicker（`知几 / DIALOGUE`）。 |
| 色彩收敛（10% 强调原则） | 5/10 | 9/10 | 弃用刺眼高饱和 `#ffbe1a` 荧光黄与 `#e63946` 荧光红，切换为素宣 `#F5F2EA`、玉版宣 `#FDFCF8`、松烟墨 `#1D1B18`、朱砂印泥 `#B43B2B`、石绿 `#1F6E56`、泥金 `#C89428` 与青黛墨蓝 `#1D2D44`（呼应胜天半子深海钴蓝体系）。 |
| 浏览器原生表面与一屏工程纪律 | 7/10 | 9.5/10 | 定制 `::selection`、细滚动条、焦点环；严格保持全尺寸（`360×580` 至 `1920×1080`）奇门/八字/紫微/人生 K 线一屏 `0px` 截断与零横向溢出。 |

## 2. 四项视觉贡献（Operate 模式边界）

1. **字体（Type）**：古典符号（宫名、干支）用宋体衬线，界面控件用现代无衬线，时间/数值严格 `tabular-nums`。
2. **配色（Palette）**：宣纸中性底占 90%，朱砂/石绿/泥金仅用于星门神与五行语义，青黛墨蓝专职主操作按钮。
3. **密度（Density）**：全核心盘面一屏完整呈现，信息密集但靠留白与淡墨发丝线呼吸，拒绝“黑框套黑框”。
4. **标志性笔触（Signature Move）**：九宫/十二宫主盘采用玉版宣底 + 淡墨发丝九宫格 + 选中宫位柔和泥金描边（`#FBF3DC` / `#C89428`），如当代精装古籍中的精密星图。

## 3. 禁止项（Refuse）

- 禁止在工具型操作界面（Operate）大面积使用 `2px–3px solid #121214` 粗黑框或 `box-shadow: 3px 3px 0` 硬阴影。
- 禁止在标题上方放置全大写装饰性 eyebrow kicker（如 `知几 / DIALOGUE`）。
- 禁止所有按钮共享同一高饱和底色；同一视觉区最多 1 个主 CTA。
- 禁止为了装饰牺牲任何屏幕尺寸下的一屏显示与 WCAG AA（`≥4.5:1`）对比度。
