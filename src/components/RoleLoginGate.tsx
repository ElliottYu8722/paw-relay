"use client";

import React from "react";
import { Activity, Stethoscope } from "lucide-react";
import type { AppMode } from "@/lib/store";

export function RoleLoginGate({
  onLogin,
  onDemo,
  onLineLogin,
}: {
  onLogin: (role: AppMode) => void;
  onDemo: (role: AppMode) => void;
  onLineLogin: () => void;
}) {
  return (
    <div className="app-shell min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 py-3 flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-slate-950 flex items-center justify-center text-white">
            <Activity className="h-4 w-4" strokeWidth={2} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-slate-950">PawRelay</h1>
              <span className="text-[11px] font-medium text-slate-400">毛護接力</span>
            </div>
            <p className="text-[10px] text-slate-400">選擇身分後進入對應的工作畫面</p>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">登入 PawRelay</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              飼主與獸醫師使用分開的畫面。選擇後會保留在這台裝置，重新開啟時會回到同一個身分。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onLogin("owner")}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-hairline hover:border-slate-400 transition"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-800">
                <Activity className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="mt-3 block text-sm font-semibold text-slate-950">飼主登入</span>
              <span className="mt-1 block text-xs text-slate-500 leading-relaxed">
                急診分級、健康日記、用藥與回報
              </span>
            </button>
            <button
              type="button"
              onClick={() => onLogin("vet")}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-hairline hover:border-slate-400 transition"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
                <Stethoscope className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="mt-3 block text-sm font-semibold text-slate-950">獸醫師登入</span>
              <span className="mt-1 block text-xs text-slate-500 leading-relaxed">
                病患清單、交接掃碼與診間工作台
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onDemo("owner")}
              className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:text-slate-950 transition"
            >
              以飼主 Demo 體驗
            </button>
            <button
              type="button"
              onClick={() => onDemo("vet")}
              className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:text-slate-950 transition"
            >
              以獸醫師 Demo 體驗
            </button>
          </div>

          <button
            type="button"
            onClick={onLineLogin}
            className="w-full rounded-xl border border-[#06C755] bg-white px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-50 transition"
          >
            使用 LINE 登入
          </button>
        </div>
      </main>
    </div>
  );
}
