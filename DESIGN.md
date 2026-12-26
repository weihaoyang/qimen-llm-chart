---
product: 奇点序列 · 知几 (qmdj.singseq.com)
archetype: Horological Lacquer & Warm Ivory Sanctuary (东方精密天文历算 × 静谧 CBT 心理疗愈工作台)
brand: 奇点序列 · 鄂ICP备2026026686号-1 · contact@singseq.com
spec_version: V10 (MASTER_SPEC_TRINITY_V10)
updated: 2026-12-27
---

# DESIGN.md — 知几 (qmdj.singseq.com) 旗舰设计系统规范

> **设计北极星**：将**东方精密漆器天文历算仪**与**静谧青黛 CBT 心理疗愈空间**融为一体。彻底拒绝"堆满按钮、横幅与粗黑框线的工程 Demo"，通过唯一 8px 空间栅格、温润宣纸四层图底、大减法顶栏与零溢出多分辨率缩放契约，交付超越市面所有泛心理与术数工具的旗舰级自我觉察工作台。

---

## 1. 严格 8px 空间栅格与器物圆角 (`Spacing & Radii`)

全局所有 `padding`、`margin`、`gap` **必须**落入唯一 8px 阶梯；**严禁**出现 `5px / 7px / 11px / 13px / 17px / 22px` 等随意碎数：

| Token | Value | Mandated Usage |
| :--- | :---: | :--- |
| `--space-1` | `4px` | 宫内徽章微距、图标与文字内距、表格紧凑微缝 |
| `--space-2` | `8px` | 顶栏锚点间距、按钮组间距、输入组与栅格基准缝 |
| `--space-3` | `12px` | 紧凑控件横向内边距、侧栏分节间距、弹出菜单条目内边距 |
| `--space-4` | `16px` | 顶栏左右留白（`16–24px`）、面板头部内边距、模块区隔 |
| `--space-6` | `24px` | 常规内容卡片内边距（呼吸下限 `20–24px`）、主要栏距与抽屉留白 |
| `--space-8` | `32px` | 大 Hero 卡、疗愈引导面板、模态弹窗主容器内边距 |
| `--space-12` | `48px` | 移动端大区块垂直呼吸、空状态上下留白 |
| `--space-16` | `64px` | 移动端底部操作坞净空基准（叠加 `env(safe-area-inset-bottom)`） |

**圆角与描边定律**：
- **温润器物圆角**：微标签/输入控件 `6px`（`--paipan-radius`）、常规卡片与抽屉 `10px`（`--paipan-radius-md`）、主画布容器/Hero/模态窗 `14px`（`--paipan-radius-lg`）、情绪胶囊与呼吸引导环 `999px`。
- **禁止三层套框**：严禁卡片外框套内框再套子框；信息层级仅由 **Surface 明度差 + 留白 + 字重字号阶梯** 表达，细线严格收敛为 `1px solid`（九宫主盘外框最高 `1.5px`）。

---

## 2. 色彩令牌 (`Horological Lacquer & Warm Ivory Sanctuary`)

全站样式（`src/app/paipan/paipan.css`、`editorial-craft.css` 及各组件 `.module.css`）统一收敛至以下语义 Token，淘汰旧版刺眼纯黄、高饱和霓虹红与 `2–3px` 粗黑新粗野主义阴影：

| Semantic Role | CSS Token | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| **Lacquer Primary (漆墨主色)** | `--paipan-lacquer` | `#18212f` | 顶栏漆墨主按钮、AI 面板顶部漆线、主数据标题、权威操作 |
| **Deep Lacquer (深漆兜底)** | `--paipan-lacquer-deep` | `#151c27` | 所有暗色渐变容器纯色兜底、`studio-bar`、检查器暗面 |
| **Warm Parchment (温润宣纸)** | `--paipan-ground` | `#f5f1e7` | 工作台宣纸基底（超宽屏外桌案衬底 `#ece6d9`） |
| **Elevated Ivory (象牙亮纸)** | `--paipan-paper` | `#fffef9` | 九宫格主盘、八字六柱、紫微星盘、AI 对话主卡、弹窗表层 |
| **Muted Stone (暖石浅托)** | `--paipan-surface-muted` | `#efebe0` | 体系切换滑槽、次级信息托盘、非活跃标签底 |
| **Jade Sage (青黛疗愈)** | `--paipan-jade` | `#1d5c58` | 心理倾诉主强调色、4-7-8 呼吸吸气光晕、八门吉象、CBT 主按钮 |
| **Sanctuary Mist (静谧浅青)** | `--paipan-jade-soft` | `#edf5f3` | 静谧疗愈头部背景、心理辅助条底色、青黛选中态浅底 |
| **Vermilion Seal (朱砂印泥)** | `--paipan-red` | `#b43b2b` | 品牌「几」方印、天星强信号、危机援助强调、页脚合规链接 |
| **Antique Gold (古金高光)** | `--paipan-gold` | `#d4a23c` | 暗底主按钮高光、呼吸屏息微光、`:focus-visible` 焦点环 |
| **Gold Leaf Wash (金箔选区)** | `--paipan-accent-soft` | `#fbf3dc` | 选中宫位、用户提问气泡、选中大运流年、登录柔金胶囊 |
| **Primary Ink (正墨字)** | `--paipan-ink` | `#18212f` | 全站正文、标题、干支、主要数据读数 |
| **Secondary Ink (暖灰墨)** | `--paipan-slate` | `#544e43` | 辅助标签、宫序、时间戳注释、次要元数据 |
| **Hairline Border (细墨线)** | `--paipan-border` | `rgba(24, 33, 47, 0.12)` | 默认卡片与分割线（强分隔 `--paipan-border-strong: rgba(24, 33, 47, 0.22)`） |

---

## 3. 排版比例尺与等宽精密规范 (`Typography Scale`)

- **衬线标题体 (`--paipan-font-serif`)**：`"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif` — 用于品牌「知几」、章节标题、九宫卦名、四柱干支、局数铭牌，字距 `-0.02em ~ 0.02em`。
- **无衬线正文 (`--paipan-font`)**：`"PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif` — 用于操作按钮、页签、AI 深度解读与 CBT 对话，正文行高严格锁定 `1.6–1.7`。
- **等宽精密体 (`--paipan-font-mono`)**：`"JetBrains Mono", "SF Mono", Consolas, ui-monospace, monospace` — 用于历算时刻、呼吸倒计时、经纬度、分值与坐标。
- **强制等宽数字**：所有时间、倒计时、干支年份、度数、雷达图数值与分数**必须**声明 `font-variant-numeric: tabular-nums`。

| Level | Font Family | Size / Line-Height | Weight | Tracking | Usage |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Brand / Hero H1** | Serif | `24–28px` / `1.2` | `700` | `0.02em` | 品牌印章「知几」、分面板主标题 |
| **Section H2** | Serif | `18–20px` / `1.3` | `700` | `0.01em` | AI 欢迎标题、盘面主模块标题 |
| **Card Title H3** | Serif / Sans | `15–16px` / `1.35` | `650–700` | `0` | 九宫宫名、合盘子标题、对话头标题 |
| **Body / AI Prose** | Sans | `14px` / `1.65` | `400–500` | `0` | AI 解读正文、CBT 对话气泡、引导文案 |
| **Control / Tab** | Sans | `12–13px` / `1.3` | `550–600` | `0` | 顶栏锚点、ModeTabs、按钮、输入控件 |
| **Caption / Telemetry** | Sans / Mono | `11–12px` / `1.4` | `500–600` | `0.02em` | 宫序、时间戳标签、危机提示、页脚备案 |

---

## 4. 四层表面层级与阴影秩序 (`Surface Hierarchy`)

| Layer | Surface | Background / Border | Elevation Shadow | Role |
| :--- | :--- | :--- | :--- | :--- |
| **Surface 0** | 桌案衬底 | `#ece6d9` / 无描边 | `none` | 超宽屏（`> 1680px` 逻辑宽）外围承托，避免画面横向失控拉伸 |
| **Surface 1** | 温润宣纸 | `#f5f1e7` / `#efebe0` | `0 1px 2px rgba(24,33,47,0.05)` | 工作台页面底板、页签滑槽、次级折叠托盘 |
| **Surface 2** | 象牙亮纸 | `#fffef9` + `1px solid var(--paipan-border)` | `0 6px 20px -12px rgba(24,33,47,0.16)` | 九宫主盘、六柱盘、AI 对话主舱、模态弹窗 |
| **Surface 3** | 漆墨 & 青黛 | `#18212f`（漆墨） / `#edf5f3`（浅青） | `0 12px 30px -12px rgba(24,33,47,0.22)` | 漆墨用于主 CTA 与暗色星盘检查器；浅青专属心理倾诉与 CBT 疗愈区 |

---

## 5. 「大减法」信息架构红线 (`Ruthless Subtraction`)

1. **顶栏清场定律（最多 5 个一级视觉锚点）**：
   - 彻底终结旧版 11 个分散元素堆砌；顶栏仅保留 5 个锚点：**① `知几` 品牌方印 | ② 体系切换条 (`ModeTabs`) | ③ 时间胶囊（当前时刻 · 改时间） | ④ `今日心境 ✦` | ⑤ `账户/登录` + `工具 ▾`**。
   - **低频工具统一收纳**：`资料库`、`使用说明`、`出生档案`、`手机 App`、`跨站生态（测评中心 / 胜天半子）` 全部收进 **`工具 ▾` 分组下拉面板**（桌面单键展开、图标清晰分组、零页面滚动）。
   - 顶栏左右留白 `16px–24px`，所有操作按钮统一 `32px` 高度、`8px` 间距，杜绝换行抖动。
2. **零重复横幅定律**：
   - 任意页面同一时刻最多只允许存在 **1 条顶部上下文提示条**（单行紧凑 `<= 44px` 高）；禁止在桌面中栏与右侧 AI 栏重复渲染相同的跨站跳转卡或来路提示条。
3. **零"按钮墙"与静谧 CBT 疗愈空间**：
   - 任何卡片底部或侧边栏操作区，永远只有 **1 个主 CTA（Primary）** + **最多 2 个次操作**，其余降级为克制文字微链接或折叠抽屉。
   - 右侧 AI 栏切入 `心理倾诉` 后，删除旧版 8 层垂直色块堆砌，收敛为 **1 行静谧疗愈头部**（今日心境胶囊选择器 + 单个 **`静心工具 ✦`** 切换按钮，默认收起以释放宽敞对话视口）；展开后以 4 切页抽屉承载 `4-7-8 呼吸` | `5-4-3-2-1 着陆` | `CBT 思维记录` | `减压声景`。
   - **底栏极简生态微链接条**：移除输入框下方两个笨重按钮块，改为单行紧凑微链接条（`测评中心对照 ↗ · 带入胜天半子 →`），瞬间释放 `44px` 对话视口，同时 100% 保留既有测试对 `带入胜天半子` 链接文本与 URL 参数的契约。
4. **旗舰级标志性 SVG 可视化组件**：
   - **动态莲华 4-7-8 呼吸引导 SVG (`breathing-ring.tsx`)**：双层径向光环随呼吸节拍丝滑演进——吸气 4s 扩张至 `scale(1.18)` 青黛光晕 (`#1d5c58`) → 屏息 7s 古金稳态微光 (`#d4a23c`) → 呼气 8s 柔和回落至 `scale(0.86)`，配大号 `tabular-nums` 倒计时数字与呼吸引导词。
   - **八字双人合盘五维关系雷达图 SVG (`bazi-compatibility-panel.tsx`)**：由纯函数 `deriveRelationshipDimensions` 确定性派生 5 维（`情绪共振 / 沟通节拍 / 价值互补 / 边界安全 / 长期协作`），以漆墨网格 + 青黛/古金多边形渲染数值顶点与一句核心磨合洞察。

---

## 6. WCAG 2.1 AA 对比度、无障碍与不可变合规门禁

| Foreground on Background | Verified Ratio | WCAG Level & Usage |
| :--- | :---: | :--- |
| `#18212f` (Lacquer Ink) on `#fffef9` (Ivory) / `#f5f1e7` (Parchment) | `15.8:1` / `14.1:1` | **AAA** — 正文、干支、盘面主读数 |
| `#544e43` (Secondary Ink) on `#fffef9` / `#f5f1e7` / `#fbf3dc` | `8.1:1` / `7.2:1` / `6.7:1` | **AA+** — 辅助标签、宫序、注释、元数据 |
| `#1d5c58` (Jade Sage) on `#fffef9` / `#edf5f3` | `7.7:1` / `6.9:1` | **AA+** — CBT 疗愈文案、八门吉象、青黛链接 |
| `#b43b2b` (Vermilion Seal) on `#fffef9` / `#f5f1e7` | `5.8:1` / `5.1:1` | **AA** — 品牌「几」印、危机强调、页脚备案链接 |
| `#fffef9` (Ivory) on `#18212f` / `#1d5c58` | `15.8:1` / `7.7:1` | **AAA** — 漆墨主按钮、青黛按钮、暗底标题 |
| `#f3cb6c` (Bright Gold) on `#151c27` (Deep Lacquer) | `11.4:1` | **AAA** — 暗色面板选中高光与读数 |

- **交互无障碍**：所有暗色渐变容器均配纯色 `#151c27` 兜底；全站键盘焦点统一 `2px solid #d4a23c` + `2px` 偏移；禁用 `.studio-pane` 切换时的 `opacity: 0` 延迟残影；所有呼吸/过渡动效严格响应 `@media (prefers-reduced-motion: reduce)`。
- **公开品牌红线**：页脚与品牌露出严格锁定 **`奇点序列`**、`鄂ICP备2026026686号-1`、`contact@singseq.com`（桌面端恒定 `24px` 高且与顶栏同屏可见）。
- **心理健康合规红线**：心理倾诉与 CBT 模块**必须**持续呈现单行高对比非医疗边界与 24h 危机援助热线（`AI 情绪陪伴非医疗诊断 · 24h 心理援助 12356 / 400-161-9995`），点击可快速展开完整求助指引，绝不可折叠隐藏热线号码。

---

## 7. 全分辨率响应几何与 `--ui-zoom` 缩放契约

六大目标分辨率必须逐一实测：**零水平溢出（`scrollWidth <= innerWidth + 1`）**、桌面端 0px 整页滚动、矢量锐利无缩微文字。

| Viewport Tier | Resolution | `--ui-zoom` | Effective Stage | AI Rail Width | Shell & Framing Rule |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **4K UHD** | `3840×2160` | `2.4` | `1600×900` | `clamp(350px, 26%, 420px)` | `@media (min-width: 3200px) and (min-height: 1750px)`；`max-width: 1680px` 居中于 `#ece6d9` 桌案 |
| **2K QHD** | `2560×1440` | `1.6` | `1600×900` | `clamp(350px, 26%, 420px)` | `@media (min-width: 2300px) and (min-height: 1220px)`；零垂直留白荒漠，SVG 比例饱满 |
| **FHD 1080p** | `1920×1080` | `1.2` | `1600×900` | `clamp(350px, 26%, 420px)` | `@media (min-width: 1680px) and (min-height: 940px)`；1.2× 矢量清晰度，单行 5 锚点顶栏 |
| **Laptop Standard** | `1440×900` / `1280×720` | `1.0` | Native | `clamp(350px, 26%, 420px)` | 100% 锁屏单屏工作台；`max-height: 780px` 紧凑节拍确保九宫格与 AI 栏零裁切 |
| **Tablet Portrait** | `768×1024` | `1.0` | `768×1024` | `255px` | 紧凑双栏，顶栏两行有序排布，23 模式页签不截断不溢出 |
| **Mobile (iPhone)** | `390×844` | `1.0` | `390px` 流式 | 底部抽屉 Sheet | 顶部精简漆墨栏 + 底部 4 入口固定操作坞（底部净空 `calc(64px + env(safe-area-inset-bottom))`），纵向自然滚动 |

**`--ui-zoom` 视口高度除算铁律（防 4K `5184px` 溢出与弹窗裁切）**：
- 桌面端启用 `html { zoom: var(--ui-zoom); }` 时，**所有**壳层、抽屉、侧栏与弹窗的视口高度**必须**除以 `var(--ui-zoom, 1)`：
  - 主壳层：`.page-shell.product-chart { height: calc(100dvh / var(--ui-zoom, 1)); max-height: calc(100dvh / var(--ui-zoom, 1)); }`
  - 弹窗 / 抽屉 / 弹层：`max-height: calc(100dvh / var(--ui-zoom, 1) - 32px);`
- **绝对禁止**在 `zoom` 生效范围内直接写裸 `100vh` / `100dvh`；超宽屏（`3440×1440` / `5120×2160`）保持 `max-width: 1680px; margin-inline: auto;` 居中框景。

---

## 8. 实施前验收检查清单 (`Implementation Gate`)

- [ ] **8px 栅格零碎数**：新增或重构样式仅使用 `4/8/12/16/24/32/48/64px`，无 `5/7/11/13/17/22px`。
- [ ] **顶栏 <= 5 锚点**：低频工具全部收纳至 `工具 ▾`，桌面 1280p–4K 单行无拥挤、无按钮墙。
- [ ] **心理疗愈减负与合规**：1 行静谧疗愈头部 + `静心工具 ✦` 4 切页抽屉 + 动态莲华 4-7-8 SVG + 可见 `12356 / 400-161-9995` 非医疗提示。
- [ ] **缩放高度除算与零溢出**：全部壳层/抽屉/弹窗除以 `var(--ui-zoom, 1)`，六大分辨率 `scrollWidth <= innerWidth + 1`。
- [ ] **测试契约 100% 保持**：`带入胜天半子` 等既有测试文本契约、`npm run typecheck`、`npm test` 全部绿灯。
