import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://qmdj.singseq.com"),
  title: "奇点序列 · 知几 · 23 套中西术数排盘与 AI 解读工作台",
  description: "奇点序列 · 知几：涵盖奇门遁甲、八字、紫微斗数、三盘联合、人生 K 线、星盘、人类图、大六壬与太乙神数等 23 套中西术数排盘与 AI 盘面解读工作台，支持 Web 与 Android 客户端。",
  alternates: {
    canonical: "/paipan",
  },
  appleWebApp: {
    capable: true,
    title: "知几",
    statusBarStyle: "black-translucent",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  openGraph: {
    title: "奇点序列 · 知几 · 中西术数排盘与 AI 解读",
    description: "奇门遁甲、八字、紫微斗数、星盘、人类图等 23 套中西术数精密排盘与 AI 盘面解读工作台。",
    url: "/paipan",
    siteName: "奇点序列 · 知几",
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "奇点序列 · 知几 · 术数排盘与 AI 解读工作台",
    description: "涵盖奇门遁甲、八字、紫微斗数、星盘、人类图、大六壬与太乙神数等 23 套术数排盘工具。",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

// Without this declaration mobile browsers use a desktop layout viewport and
// shrink the whole workbench. Responsive breakpoints must operate on the real
// device width so the chart switches to its compact canvas before hydration.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#151c27",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
