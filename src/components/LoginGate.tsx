"use client";

import React, { useState } from "react";
import { Building2, ChevronDown, ChevronUp, Plus, Stethoscope, UserRound } from "lucide-react";
import { lookupVet, registerVet } from "@/lib/cloud/client";
import { DEMO_CLINIC_LOGINS, DEMO_VET_LOGINS } from "@/lib/cloud/seed";
import { useCloudSession } from "@/lib/cloud/session";
import { useAppStore } from "@/lib/store";

export function LoginGate() {
  const session = useCloudSession();
  const { showToast } = useAppStore();
  const [code, setCode] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  // Clean new vet registration (starts with 0 patients)
  const [showNewVet, setShowNewVet] = useState(false);
  const [newVetName, setNewVetName] = useState("");
  const [newClinicName, setNewClinicName] = useState("");
  const [registering, setRegistering] = useState(false);
  const [showDemoVets, setShowDemoVets] = useState(false);

  const submitCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    setLooking(true);
    setLookupError(null);
    try {
      const vet = await lookupVet(clean);
      session.loginVet(vet, false);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "找不到這組獸醫師代碼。");
    } finally {
      setLooking(false);
    }
  };

  const handleRegisterVet = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newVetName.trim() || !newClinicName.trim()) return;
    setRegistering(true);
    setLookupError(null);
    try {
      const vet = await registerVet({
        vetName: newVetName.trim(),
        clinicName: newClinicName.trim(),
      });
      showToast("已建立醫師代碼", `您的專屬代碼為 ${vet.doctorCode}，請妥善保存。`);
      session.loginVet(vet, false);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "建立醫師代碼失敗。");
    } finally {
      setRegistering(false);
    }
  };

  return (
    <section className="space-y-6 animate-fade pb-12">
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">PawRelay</p>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-950">選擇身分進入系統</h2>
        <p className="text-sm text-slate-500 max-w-xl">
          飼主、個人獸醫師與診所急診端完全獨立運作，資料透過程式內建雲端即時同步。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. Owner */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-hairline flex flex-col gap-5">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white">
              <UserRound className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">飼主端</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              急診分級與交接 QR、日常健康病歷、用藥追蹤，並輸入醫師代碼即時連線。
            </p>
          </div>
          <div className="mt-auto space-y-2.5">
            <button
              type="button"
              onClick={() => session.loginOwner(false)}
              className="w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              進入我的寵物檔案
            </button>
            <button
              type="button"
              onClick={() => session.loginOwner(true)}
              className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:border-slate-400 hover:text-slate-900 transition"
            >
              Demo 範例體驗（含 3 隻模擬毛孩）
            </button>
          </div>
        </article>

        {/* 2. Personal Vet */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-hairline flex flex-col gap-4">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-white">
              <Stethoscope className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">個人獸醫師</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              使用專屬醫師代碼登入，獨立管理自己的病患、急診掃碼、血檢與 DICOM 影像。
            </p>
          </div>

          <form onSubmit={submitCode} className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-600" htmlFor="doctor-code-login">
              輸入個人醫師代碼
            </label>
            <div className="flex gap-2">
              <input
                id="doctor-code-login"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  setLookupError(null);
                }}
                placeholder="例如 DR-7K3P"
                className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm uppercase focus:bg-white focus:border-brand-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={looking || !code.trim()}
                className="shrink-0 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-40 transition"
              >
                {looking ? "查詢中" : "登入"}
              </button>
            </div>
            {lookupError && <p className="text-[11px] font-medium text-rose-700">{lookupError}</p>}
          </form>

          <div className="pt-1 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={() => setShowNewVet((open) => !open)}
              className="w-full inline-flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5 text-brand-700" />
                建立全新醫師代碼（空白病患清單）
              </span>
              {showNewVet ? <ChevronUp className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
            </button>

            {showNewVet && (
              <form onSubmit={handleRegisterVet} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                <input
                  value={newVetName}
                  onChange={(e) => setNewVetName(e.target.value)}
                  placeholder="醫師姓名（例：王小明醫師）"
                  required
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  value={newClinicName}
                  onChange={(e) => setNewClinicName(e.target.value)}
                  placeholder="任職動物醫院名稱"
                  required
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={registering || !newVetName.trim() || !newClinicName.trim()}
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  {registering ? "建立中..." : "建立並立即進入診間"}
                </button>
              </form>
            )}
          </div>

          <div className="mt-auto pt-1 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={() => setShowDemoVets((open) => !open)}
              className="w-full inline-flex items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
            >
              <span>Demo 範例醫師快速登入</span>
              {showDemoVets ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showDemoVets && (
              <div className="space-y-1.5">
                {DEMO_VET_LOGINS.map((vet) => (
                  <button
                    key={vet.doctorCode}
                    type="button"
                    onClick={() => session.loginVet(vet, true)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-brand-700 hover:bg-brand-50/50 transition flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-950 truncate">{vet.vetName}</span>
                      <span className="block text-[11px] text-slate-500 truncate">{vet.clinicName}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-brand-800 bg-brand-50 px-2 py-0.5 rounded">
                      {vet.doctorCode}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </article>

        {/* 3. Clinic ER Desk */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-hairline flex flex-col gap-5">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <Building2 className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-slate-950">診所急診端</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              急診櫃台與檢傷專用。即時更新量能、掃描現場急診交接 QR，並回覆飼主是否前來。
            </p>
          </div>
          <div className="mt-auto space-y-2">
            {DEMO_CLINIC_LOGINS.map((clinic) => (
              <button
                key={clinic.id}
                type="button"
                onClick={() => session.loginClinic(clinic.id, true)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left hover:border-rose-500 hover:bg-rose-50/60 transition"
              >
                <span className="block text-sm font-semibold text-slate-950">{clinic.name}</span>
                <span className="block text-[11px] text-slate-500">{clinic.district}・進入急診控制台</span>
              </button>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
