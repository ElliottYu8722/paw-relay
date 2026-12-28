"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FolderOpen,
  Shield,
  Stethoscope,
  ZoomIn,
} from "lucide-react";
import { IdexxBloodReportTable } from "@/components/BloodRangeChartAndTable";
import { DicomViewer } from "@/components/DicomViewer";
import {
  PacsDarkroomModal,
  PacsImageModal,
  type PacsLightboxTarget,
} from "@/components/PacsImageModal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { StoredImage } from "@/components/StoredImage";
import { ownerInboxLine } from "@/lib/cloud/format";
import { useStoredBlobUrl } from "@/lib/imageDb";
import { useAppStore } from "@/lib/store";
import { buildPetDateOverviews } from "@/lib/visitOverview";
import type { ImagingPhotoItem } from "@/types/pet";

function OverviewVideo({ photoRef }: { photoRef?: string }) {
  const url = useStoredBlobUrl(photoRef);
  if (!url) {
    return (
      <div className="h-36 w-full rounded-lg bg-slate-950 text-slate-300 flex items-center justify-center text-[11px]">
        載入影片中...
      </div>
    );
  }
  return <video src={url} controls playsInline preload="metadata" className="max-h-40 w-full rounded-lg bg-black" />;
}

export function VisitDateOverview({
  role,
  petId,
  onJumpToLabs,
  onJumpToImaging,
}: {
  role: "owner" | "vet";
  petId?: string;
  onJumpToLabs?: () => void;
  onJumpToImaging?: () => void;
}) {
  const { activePet, visits, bloodTests, imagingReports, prevention } = useAppStore();
  const targetPetId = petId || activePet?.id;

  const overviews = useMemo(() => {
    if (!targetPetId) return [];
    return buildPetDateOverviews({
      petId: targetPetId,
      visits,
      bloodTests,
      imagingReports,
      prevention,
    });
  }, [targetPetId, visits, bloodTests, imagingReports, prevention]);

  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [pacsTarget, setPacsTarget] = useState<PacsLightboxTarget | null>(null);
  const [activeMediaModal, setActiveMediaModal] = useState<{
    photo: ImagingPhotoItem;
    modality?: string;
  } | null>(null);

  if (!targetPetId) {
    return <NoPetOnboarding contextTitle="當日完整診斷報告總覽" />;
  }

  return (
    <div className="space-y-4 animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-950">
            依日期整合報告總覽（同日看診・血檢・超音波／X光／DICOM 一次看）
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {role === "vet"
              ? "整合當日 DDx、A&P、Rx、血檢表格與所有影像／DICOM；也可切到各分頁跨日追蹤單一類別。"
              : "同一天的看診重點、血檢與超音波／X光／DICOM 自動收在一起；若想跨日比較血檢或影像，可切換上方分頁分開看。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {onJumpToLabs && (
            <button
              type="button"
              onClick={onJumpToLabs}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-brand-700" />
              統一看血檢
            </button>
          )}
          {onJumpToImaging && (
            <button
              type="button"
              onClick={onJumpToImaging}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-brand-700" />
              統一看影像＆DICOM
            </button>
          )}
        </div>
      </div>

      {overviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          目前尚無任何就診、血檢或影像紀錄。醫師傳送報告或您新增紀錄後，系統會自動依日期彙整成每日總覽。
        </div>
      ) : (
        <div className="space-y-4">
          {overviews.map((day, index) => {
            const isOpen = expandedDate === null ? index === 0 : expandedDate === day.date;
            return (
              <section
                key={day.date}
                className="rounded-2xl border border-slate-200/90 bg-white shadow-hairline overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedDate(isOpen ? "__none__" : day.date)}
                  className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-2.5 py-1 font-mono text-xs font-semibold text-white">
                      <Calendar className="h-3.5 w-3.5" />
                      {day.date}
                    </span>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      {day.visits.length > 0 && (
                        <span className="rounded-md bg-brand-50 text-brand-800 px-2 py-0.5">
                          看診摘要 ×{day.visits.length}
                        </span>
                      )}
                      {day.bloodTests.length > 0 && (
                        <span className="rounded-md bg-sky-50 text-sky-800 px-2 py-0.5">
                          血檢 ×{day.bloodTests.length}
                        </span>
                      )}
                      {day.totalImagingCount > 0 && (
                        <span className="rounded-md bg-violet-50 text-violet-800 px-2 py-0.5">
                          影像／DICOM ×{day.totalImagingCount}
                        </span>
                      )}
                      {day.preventions.length > 0 && (
                        <span className="rounded-md bg-emerald-50 text-emerald-800 px-2 py-0.5">
                          預防保健 ×{day.preventions.length}
                        </span>
                      )}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-5 text-xs">
                    {/* 1. Visits / Clinical Summary */}
                    {day.visits.length > 0 && (
                      <div className="space-y-2.5">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Stethoscope className="h-3.5 w-3.5 text-brand-700" />
                          {role === "vet" ? "當日臨床紀錄（DDx / A&P / Rx）" : "當日就診與照護重點"}
                        </h4>
                        {day.visits.map((v) => (
                          <div
                            key={v.id}
                            className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-950">
                                {v.clinicName} ・ {v.vetName}
                              </span>
                              {v.nextFollowUpDate && (
                                <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                  建議回診：{v.nextFollowUpDate}
                                </span>
                              )}
                            </div>

                            {role === "vet" ? (
                              <div className="space-y-2">
                                {v.chiefComplaint && (
                                  <p>
                                    <span className="font-semibold text-slate-700">主訴：</span>
                                    <span className="text-slate-800">{v.chiefComplaint}</span>
                                  </p>
                                )}
                                {v.ddx && (
                                  <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
                                    <span className="font-mono text-[10px] font-bold uppercase text-brand-700 block">
                                      DDx（鑑別診斷）
                                    </span>
                                    <p className="text-slate-800 whitespace-pre-line mt-0.5">{v.ddx}</p>
                                  </div>
                                )}
                                {v.assessmentPlan && (
                                  <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
                                    <span className="font-mono text-[10px] font-bold uppercase text-brand-700 block">
                                      A&amp;P（評估與處置計畫）
                                    </span>
                                    <p className="text-slate-800 whitespace-pre-line mt-0.5">{v.assessmentPlan}</p>
                                  </div>
                                )}
                                {v.rxPlan && (
                                  <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
                                    <span className="font-mono text-[10px] font-bold uppercase text-brand-700 block">
                                      Rx（處方與用藥計畫）
                                    </span>
                                    <p className="text-slate-800 whitespace-pre-line mt-0.5">{v.rxPlan}</p>
                                  </div>
                                )}
                                {v.clinicalNotes && !v.ddx && !v.assessmentPlan && (
                                  <p className="text-slate-700 whitespace-pre-line">{v.clinicalNotes}</p>
                                )}
                                {v.postVisitSummary && (
                                  <p className="text-slate-600 border-t border-slate-200/70 pt-2">
                                    <span className="font-semibold">飼主白話摘要：</span>
                                    {v.postVisitSummary}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                                  {ownerInboxLine(v.postVisitSummary || v.careInstructions || v.chiefComplaint)}
                                </p>
                                {v.costTier && (
                                  <span className="inline-block rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                                    照護方案：{v.costTier}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 2. Blood Labs */}
                    {day.bloodTests.length > 0 && (
                      <div className="space-y-2.5">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FileSpreadsheet className="h-3.5 w-3.5 text-sky-600" />
                          當日血檢報告
                        </h4>
                        {day.bloodTests.map((report) => (
                          <div key={report.id} className="rounded-xl border border-slate-200/80 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="font-semibold text-slate-900">{report.labName}</span>
                              <span>{report.clinicName || report.verifiedBy}</span>
                            </div>
                            <IdexxBloodReportTable metrics={report.metrics} compact />
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 3. Imaging & DICOM (Ultrasound / X-ray / CT / MRI / Gross) */}
                    {day.imagingByModality.length > 0 && (
                      <div className="space-y-3">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FolderOpen className="h-3.5 w-3.5 text-violet-600" />
                          當日影像・超音波・DICOM
                        </h4>
                        {day.imagingByModality.map((group) => (
                          <div key={group.modality} className="space-y-2">
                            <p className="text-[11px] font-semibold text-slate-600">
                              {group.modality}（{group.photos.length} 筆）
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {group.photos.map((ph) => (
                                <div
                                  key={ph.id}
                                  className="rounded-xl border border-slate-200/90 bg-white p-3 space-y-2"
                                >
                                  <p className="font-semibold text-slate-900 truncate">
                                    {ph.title || `${group.modality} 影像`}
                                  </p>
                                  {ph.mediaKind === "dicom" ? (
                                    <div className="space-y-1.5">
                                      <DicomViewer
                                        photoRef={ph.photoRef}
                                        fileName={ph.fileName}
                                        role={role}
                                        compact
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveMediaModal({ photo: ph, modality: group.modality })
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                                      >
                                        <ZoomIn className="h-3.5 w-3.5 text-brand-700" />
                                        開啟 PACS DICOM 閱片
                                      </button>
                                    </div>
                                  ) : ph.mediaKind === "video" ? (
                                    <OverviewVideo photoRef={ph.photoRef} />
                                  ) : ph.photoRef ? (
                                    <StoredImage
                                      photoRef={ph.photoRef}
                                      alt={ph.title || group.modality}
                                      onClick={(u) =>
                                        setPacsTarget({
                                          src: u,
                                          title: ph.title || `${group.modality} 影像`,
                                          modality: group.modality,
                                          annotation:
                                            ph.annotation && role === "owner"
                                              ? ownerInboxLine(ph.annotation)
                                              : ph.annotation,
                                          subtitle: day.date,
                                        })
                                      }
                                      className="max-h-40 w-full rounded-lg object-contain bg-slate-950 cursor-zoom-in"
                                    />
                                  ) : null}
                                  {ph.annotation && (
                                    <p className="text-[11px] text-slate-600 leading-relaxed">
                                      {role === "owner" ? ownerInboxLine(ph.annotation) : ph.annotation}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 4. Prevention */}
                    {day.preventions.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-emerald-600" />
                          當日預防針・驅蟲
                        </h4>
                        <div className="flex flex-wrap gap-2">
                          {day.preventions.map((p) => (
                            <span
                              key={p.id}
                              className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-semibold text-emerald-950"
                            >
                              {p.label}（下次：{p.nextDue}）
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <PacsImageModal target={pacsTarget} onClose={() => setPacsTarget(null)} />

      <PacsDarkroomModal
        open={Boolean(activeMediaModal)}
        onClose={() => setActiveMediaModal(null)}
        title={activeMediaModal?.photo.title || "DICOM 影像閱片器"}
        modality={activeMediaModal?.modality || "DICOM"}
        subtitle="單指上下調亮度 (WL)・左右調對比 (WW)・雙指縮放"
      >
        {activeMediaModal && (
          <DicomViewer
            photoRef={activeMediaModal.photo.photoRef}
            fileName={activeMediaModal.photo.fileName}
            role={role}
            fillHeight
            annotation={activeMediaModal.photo.annotation}
          />
        )}
      </PacsDarkroomModal>
    </div>
  );
}
