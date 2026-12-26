---
product: 奇点序列 · 知几 (qmdj.singseq.com)
archetype: operational-workbench
theme: Lacquer-Ink & Ivory Parchment (黑漆朱印 · 宣纸象牙)
verified_on: 2026-12-26
---

# DESIGN.md — 知几排盘工作台设计规范

## 1. Visual Identity & Archetype
知几是**高密度操作型术数排盘与 AI 解读工作台**（非营销落地页）。设计语言源自传统漆器铭牌、朱砂印章与宣纸古籍精排，强调**一屏零滚动、强图底分离、点击切换而非长滚动**。

## 2. Verified Surface & Color Tokens
| Role | Token / Hex | Contrast Target | Usage |
| :--- | :--- | :--- | :--- |
| **Ground (宣石底)** | `#eae3d5` | — | 页面底色，与卡片形成明确图底层级 |
| **Elevated Surface (象牙纸)** | `#fffef9` | ≥ 12:1 w/ Ink | 主画布卡、九宫格、六柱盘、AI 分析栏 |
| **Muted Surface (暖石浅底)** | `#f5f0e4` / `#f6f2e8` | ≥ 10:1 w/ Ink | 宫内三才徽章、控制条托盘、分页底栏 |
| **Primary Dark (黑漆墨)** | `#151c27` (`linear-gradient(180deg,#1c2534,#151c27)`) | ≥ 13:1 w/ Ivory | 顶部标题栏、`.studio-bar`、奇门局数铭牌 |
| **Primary Ink (深墨字)** | `#171e29` / `#2b2722` | ≥ 12:1 on Ivory | 正文、标题、干支与数据读数 |
| **Secondary Ink (暖灰墨)** | `#544e43` / `#5b5549` | ≥ 6.3:1 on Ivory (WCAG AA) | 辅助标签、宫序、注释与次要元数据 |
| **Vermilion Seal (朱砂印)** | `#bd3c2a` / `#b43b2b` | ≥ 5.2:1 on Ivory | 品牌「几」方印、命中格局、吉凶强信号 |
| **Antique Gold (古金强调)** | `#d4a23c` / `#f3cb6c` (on dark) | ≥ 8:1 on Dark | 「改时间」主按钮、选中态高光、焦点环 |
| **Selected Wash (金箔选区)** | `#fbf1d4` / `#fbf5e4` | ≥ 6.3:1 w/ `#544e43` | 当前选中宫位、选中宫速览卡 |

## 3. Typography & Tabular Precision
- **Display / Serif**: `var(--paipan-font-serif)`（用于品牌标题、局数、宫卦、干支、板块标题）
- **UI / Sans**: `var(--paipan-font)`（用于操作按钮、页签、数据表、AI 对话）
- **Tabular Numerals**: 所有时间、干支年份、度数、占比与分页计次均启用 `font-variant-numeric: tabular-nums`。

## 4. Operational Layout Contract
- **Desktop (`≥ 721px`)**: 严格 `100dvh` 锁屏，顶部 `.observatory-hero` 与底部 `.qmdj-footer` 始终同屏可见；23 个模式全部通过 `<StudioShell>` + `<PagedGrid>` 实现 `pageScrollPx === 0` 且 `innerScrollPx === 0`。
- **Laptop (`1024×768`)**: 隐藏八字顶栏次要元信息，保证 7 页签单行不裁切；奇门铭牌锁定 `white-space: nowrap`。
- **Mobile (`≤ 720px`)**: 顶部深漆精简栏 + 底部 4 入口操作坞（出生档案 / 复制盘面资料 / AI 盘面分析 / 改时间），纵向自然流动，严禁横向溢出（`overflowX === false`）。

## 5. Accessibility & Interaction Standards
- **WCAG 2.1 AA**: 全站常规正文对比度 ≥ 4.5:1，大字号 ≥ 3.0:1，暗色渐变容器均提供纯色 `#151c27` 兜底。
- **Keyboard Focus**: 统一 `2px solid #c58d24` + `4px` 柔光 `:focus-visible` 焦点环。
- **Zero Ghosting**: 所有 `.studio-pane` 内切换禁用旧版 `opacity: 0` 延迟入场动画，切换零延迟即刻清晰。
- **Reduced Motion**: 遵循 `@media (prefers-reduced-motion: reduce)`。

## 5. Multi-Resolution Ergonomic Scale & Ultrawide Framing Contract
| Viewport Tier | Resolution Example | `--ui-zoom` | Effective Stage | AI Rail Width | Frame Rule |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Mobile | `375×812` / `390×844` | `1.0` | Full width | Bottom sheet | Fixed dock + `76px` clearance |
| Tablet Portrait | `768×1024` | `1.0` | `768×1024` | `255px` | Qimen full-width above 2-col summary; Bazi 2-row 7-tab header |
| Compact / Laptop | `1024×768` – `1600×900` | `1.0` | Native | `clamp(350px, 26%, 420px)` | Locked 100% single-screen workstation |
| FHD 1080p | `1920×1080` | `1.2` | `1600×900` | `clamp(350px, 26%, 420px)` | Native vector crispness, zero tiny text |
| QHD 2K / 4K@150% | `2560×1440` | `1.6` | `1600×900` | `clamp(350px, 26%, 420px)` | Zero vertical deserts, balanced SVG aspect |
| UHD 4K@100% | `3840×2160` | `2.4` | `1600×900` | `clamp(350px, 26%, 420px)` | 2.4× vector sharpness, zero microscopic glyphs |
| Ultrawide 21:9+ | `3440×1440` / `5120×2160` | `1.6` / `2.4` | `max-width: 1680px` | `clamp(350px, 26%, 420px)` | Centered on `#ece6d9` parchment desk backdrop |
