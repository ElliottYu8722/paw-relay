"use client";

import React, { useState } from "react";
import { Building2, Stethoscope, UserRound } from "lucide-react";
import { lookupVet } from "@/lib/cloud/client";
import { DEMO_CLINIC_LOGINS, DEMO_VET_LOGINS } from "@/lib/cloud/seed";
import { useCloudSession } from "@/lib/cloud/session";
import { useAppStore } from "@/lib/store";

export function LoginGate() {
  const session = useCloudSession();
  const { showToast } = useAppStore();
  const [code, setCode] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  const submitCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    setLooking(true);
    setLookupError(null);
    try {
      const vet = await lookupVet(clean);
      session.loginVet(vet, true);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "找不到這組獸醫師代碼。");
    } finally {
      setLooking(false);
    }
  };

  const handleLineLogin = () => {
    const liff = (
      window as Window & {
        liff?: { login?: () => void; isLoggedIn?: () => boolean };
      }
    ).liff;
    if (liff?.isLoggedIn?.()) {
      showToast("LINE 已登入", "請選擇飼主、個人獸醫師或診所急診端。");
      return;
    }
    if (liff?.login) {
      liff.login();
      return;
    }
    showToast("請從 LINE 開啟", "在 LINE 內開啟 PawRelay 即可使用 LINE 登入。");
  };

  return (
    <section className="space-y-5 animate-fade">
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-hairline space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">Login Gate</p>
        <h2 className="text-xl font-semibold tracking-tight text-slate-950">選擇登入身分</h2>
        <p className="text-sm text-slate-500 leading-relaxed max-w-2xl">
          飼主、個人獸醫師與診所急診櫃台分開登入。同一間醫院的醫師只會看到自己的病患與個人收件匣。
        </p>
        {session.role && (
          <button
            type="button"
            onClick={session.closeGate}
            className="text-xs font-semibold text-brand-800 underline-offset-2 hover:underline"
          >
            回到剛才的畫面
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-hairline flex flex-col gap-4">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white">
              <UserRound className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">飼主</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              用獸醫師代碼綁定主治醫師，接收雲端紀錄，並把急診交接傳給院方或自己的醫師。
            </p>
          </div>
          <div className="mt-auto space-y-2">
            <button
              type="button"
              onClick={() => session.loginOwner(true)}
              className="w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
            >
              一鍵 Demo 登入
            </button>
            <button
              type="button"
              onClick={() => session.loginOwner(false)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              進入我的寵物檔案
            </button>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-hairline flex flex-col gap-4">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white">
              <Stethoscope className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">個人獸醫師</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              以個人代碼登入。只看自己的病患與個人收件匣，不會看到同院其他醫師的名單。
            </p>
          </div>
          <div className="space-y-2">
            {DEMO_VET_LOGINS.map((vet) => (
              <button
                key={vet.doctorCode}
                type="button"
                onClick={() => session.loginVet(vet, true)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left hover:border-brand-700 hover:bg-brand-50"
              >
                <span className="block font-mono text-[11px] font-semibold text-brand-800">{vet.doctorCode}</span>
                <span className="block text-sm font-semibold text-slate-950">{vet.vetName}</span>
                <span className="block text-[11px] text-slate-500">{vet.clinicName}</span>
              </button>
            ))}
          </div>
          <form onSubmit={submitCode} className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-500" htmlFor="doctor-code-login">
              或輸入獸醫師代碼
            </label>
            <input
              id="doctor-code-login"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="DR-7K3P"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase"
            />
            {lookupError && <p className="text-[11px] text-rose-700">{lookupError}</p>}
            <button
              type="submit"
              disabled={looking || !code.trim()}
              className="w-full rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-40"
            >
              {looking ? "查詢中" : "一鍵 Demo 登入這位醫師"}
            </button>
          </form>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-hairline flex flex-col gap-4">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">診所急診端</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              給急診櫃台與檢傷人員。一鍵更新量能、氧氣籠與手術資源，並回覆飼主是否直接過來。
            </p>
          </div>
          <div className="mt-auto space-y-2">
            {DEMO_CLINIC_LOGINS.map((clinic) => (
              <button
                key={clinic.id}
                type="button"
                onClick={() => session.loginClinic(clinic.id, true)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left hover:border-rose-500 hover:bg-rose-50"
              >
                <span className="block text-sm font-semibold text-slate-950">{clinic.name}</span>
                <span className="block text-[11px] text-slate-500">{clinic.district}・一鍵 Demo 登入</span>
              </button>
            ))}
          </div>
        </article>
      </div>
      <button
        type="button"
        onClick={handleLineLogin}
        className="w-full rounded-xl border border-[#06C755] bg-white px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-50 transition"
      >
        使用 LINE 登入
      </button>
    </section>
  );
}
