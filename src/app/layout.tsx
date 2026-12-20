import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CloudSessionProvider } from "@/lib/cloud/session";
import { AppProvider } from "@/lib/store";

export const metadata: Metadata = {
  title: "PawRelay 毛護接力｜AI 寵物全週期照護與獸醫實證協作",
  description:
    "同一份寵物健康檔，貫穿就醫前急診分級、就醫中 30 秒交接與 JAVMA/JVIM 最新期刊檢索、診後家庭防重複給藥與慢性病居家照護。",
  manifest: "./manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PawRelay",
  },
  icons: {
    icon: "./icon.svg",
    apple: "./icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090B",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body className="font-sans antialiased bg-slate-50 text-slate-950 selection:bg-brand-100">
        <AppProvider>
          <CloudSessionProvider>{children}</CloudSessionProvider>
        </AppProvider>
      </body>
    </html>
  );
}
