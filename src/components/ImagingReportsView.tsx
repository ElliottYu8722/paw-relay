"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileImage,
  Folder,
  FolderOpen,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  User,
  X,
  ZoomIn,
} from "lucide-react";
import { DicomViewer } from "@/components/DicomViewer";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { Modal } from "@/components/Modal";
import {
  PacsDarkroomModal,
  PacsImageModal,
  type PacsLightboxTarget,
} from "@/components/PacsImageModal";
import { NoPetOnboarding } from "@/components/NoPetOnboarding";
import { StoredImage } from "@/components/StoredImage";
import { assetPath } from "@/lib/assets";
import { uploadCloudMedia } from "@/lib/cloud/client";
import { isDicomFile, parseDicomBuffer } from "@/lib/dicom";
import { saveBlobToDb, saveImageToDb, useStoredBlobUrl } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import {
  buildImagingDateFolders,
  hasImagingOnDate,
  IMAGING_MODALITIES,
  IMAGING_MODALITY_META,
  inferImagingModalityFromFile,
  sanitizeImagingReportsForSyncPacket,
} from "@/lib/imagingReport";
import { generatePetFriendCode } from "@/lib/petUtils";
import { getLocalTime, getLocalToday, useAppStore } from "@/lib/store";
import { encodeVetSyncPacket } from "@/lib/syncPacket";
import type { ImagingDicomMeta, ImagingModality, ImagingPhotoItem } from "@/types/pet";

function StoredVideo({
  photoRef,
  className = "max-h-[256px] w-full rounded-lg bg-black",
}: {
  photoRef?: string;
  className?: string;
}) {
  const url = useStoredBlobUrl(photoRef);
  if (!url) {
    return (
      <div className="flex h-44 w-full items-center justify-center rounded-lg bg-slate-950 text-xs text-slate-300">
        載入超音波影片中...
      </div>
    );
  }
  return <video src={url} controls playsInline preload="metadata" className={className} />;
}

interface DraftPhotoCard {
  id: string;
  modality: ImagingModality;
  autoDetectedModality?: boolean;
  detectedReason?: string;
  photoRef: string;
  mediaKind?: "image" | "video" | "dicom";
  fileName?: string;
  mimeType?: string;
  dicomMeta?: ImagingDicomMeta;
  title: string;
  annotation: string;
}

export interface VetImagingSyncBatch {
  id: string;
  petId: string;
  date: string;
  modality: ImagingModality;
  clinicName?: string;
  vetName?: string;
  photos: ImagingPhotoItem[];
}

export interface VetImagingSyncPayload {
  title: string;
  syncCode: string;
  portablePackageJson: string;
  downloadFileName: string;
  batches: VetImagingSyncBatch[];
}

interface ImagingReportsViewProps {
  role?: "owner" | "vet";
  vetClinicName?: string;
  vetDoctorName?: string;
  vetClinicCode?: string;
  onVetSyncReady?: (payload: VetImagingSyncPayload) => void;
}

export function ImagingReportsView({
  role = "owner",
  vetClinicName = "桃園毛護動物專科醫院",
  vetDoctorName = "王獸醫師",
  vetClinicCode = "VET-TY24H",
  onVetSyncReady,
}: ImagingReportsViewProps) {
  const {
    activePet,
    imagingReports,
    unreadImagingCount,
    markOwnerImagingRead,
    addOwnerImagingReports,
    sendVetImagingReportsToOwner,
    updateImagingPhotoMeta,
    deleteImagingPhoto,
    exportDateImagingPackage,
    importPortableImagingJson,
    showToast,
  } = useAppStore();

  const today = getLocalToday();

  // Filter state: "" = show all dates that have folders; or specific YYYY-MM-DD (e.g. today)
  const [filterDate, setFilterDate] = useState<string>("");

  // Folder expand/collapse state
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [expandedModalities, setExpandedModalities] = useState<Record<string, boolean>>({});

  // Creation Builder State
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderDate, setBuilderDate] = useState<string>(today);
  const [defaultModality, setDefaultModality] = useState<ImagingModality>("X光");
  const [ownerSourceNote, setOwnerSourceNote] = useState<string>("");
  const [draftPhotos, setDraftPhotos] = useState<DraftPhotoCard[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [composingDraftId, setComposingDraftId] = useState<string | null>(null);
  const multiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const importPkgInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Edit State for existing photo cards (小標題 & 註解)
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>("");
  const [editAnnotation, setEditAnnotation] = useState<string>("");
  const [isComposingInline, setIsComposingInline] = useState(false);

  // Fullscreen PACS Dark-Room Viewer (Images) & Fullscreen Media Modal (DICOM / Video)
  const [pacsImageTarget, setPacsImageTarget] = useState<PacsLightboxTarget | null>(null);
  const [activeMediaModal, setActiveMediaModal] = useState<{
    photo: ImagingPhotoItem;
    modality?: ImagingModality;
  } | null>(null);

  // Clear unread badge when Owner views Imaging Reports
  useEffect(() => {
    if (role === "owner" && unreadImagingCount > 0) {
      const timer = setTimeout(() => markOwnerImagingRead(), 900);
      return () => clearTimeout(timer);
    }
  }, [role, unreadImagingCount, markOwnerImagingRead]);

  const allDateFolders = useMemo(
    () => (activePet ? buildImagingDateFolders(imagingReports, activePet.id) : []),
    [imagingReports, activePet]
  );

  const visibleDateFolders = useMemo(
    () =>
      activePet
        ? buildImagingDateFolders(imagingReports, activePet.id, filterDate || undefined)
        : [],
    [imagingReports, activePet, filterDate]
  );

  const todayHasReport = useMemo(
    () => (activePet ? hasImagingOnDate(imagingReports, activePet.id, today) : false),
    [imagingReports, activePet, today]
  );

  // Reset staged drafts & modal editors when switching active pet to prevent cross-pet misfiling
  const prevImagingPetIdRef = useRef<string | null>(activePet?.id ?? null);
  useEffect(() => {
    const nextId = activePet?.id ?? null;
    if (prevImagingPetIdRef.current && nextId && prevImagingPetIdRef.current !== nextId) {
      setShowBuilder(false);
      setDraftPhotos([]);
      setOwnerSourceNote("");
      setEditingKey(null);
      setFilterDate("");
      setExpandedDates({});
      setExpandedModalities({});
    }
    prevImagingPetIdRef.current = nextId;
  }, [activePet?.id]);

  // Auto-expand the newest date folder and its first non-empty modality folder on initial pet load
  useEffect(() => {
    if (visibleDateFolders.length === 0) return;
    const latest = visibleDateFolders[0];
    setExpandedDates((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      return { [latest.date]: true };
    });
    if (latest.modalityFolders[0]) {
      const firstModKey = latest.modalityFolders[0].key;
      setExpandedModalities((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        return { [firstModKey]: true };
      });
    }
  }, [visibleDateFolders, activePet?.id]);

  if (!activePet) {
    return <NoPetOnboarding contextTitle="臨床影像報告（CT／MRI／X光／超音波／外觀）" />;
  }

  const totalPetPhotos = allDateFolders.reduce((sum, f) => sum + f.totalPhotos, 0);
  const vetSentFolderCount = allDateFolders.filter((f) => f.hasVetSent).length;

  const toggleDateFolder = (date: string) => {
    setExpandedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  const toggleModalityFolder = (modKey: string) => {
    setExpandedModalities((prev) => ({ ...prev, [modKey]: !prev[modKey] }));
  };

  const expandAllVisible = () => {
    const nextDates: Record<string, boolean> = { ...expandedDates };
    const nextMods: Record<string, boolean> = { ...expandedModalities };
    for (const df of visibleDateFolders) {
      nextDates[df.date] = true;
      for (const mf of df.modalityFolders) {
        nextMods[mf.key] = true;
      }
    }
    setExpandedDates(nextDates);
    setExpandedModalities(nextMods);
  };

  const collapseAllVisible = () => {
    setExpandedDates({});
    setExpandedModalities({});
  };

  const openBuilderFor = (targetDate?: string, targetModality?: ImagingModality) => {
    setBuilderDate(targetDate || filterDate || today);
    setDefaultModality(targetModality || "X光");
    setShowBuilder(true);
  };

  const handleSelectPhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const added: DraftPhotoCard[] = [];
    for (const file of files) {
      try {
        const baseTitle = file.name.replace(/\.[^.]+$/, "").trim();
        const cleanTitle =
          baseTitle && !/^(IMG|DSC|image|photo)[-_]?\d+$/i.test(baseTitle) ? baseTitle : "";

        // 1. Check DICOM (.dcm / .dicom / DICM header)
        const headerSlice = new Uint8Array(await file.slice(0, 136).arrayBuffer());
        if (isDicomFile(file, headerSlice)) {
          const buf = await file.arrayBuffer();
          const nameInferred = inferImagingModalityFromFile(file.name, "application/dicom", defaultModality);
          let detectedModality: ImagingModality = nameInferred.modality;
          let autoDetected = nameInferred.autoDetected;
          let detectedReason = nameInferred.reason;
          let dicomMeta: ImagingDicomMeta | undefined;
          let seriesTitle = cleanTitle;
          try {
            const parsed = parseDicomBuffer(buf);
            detectedModality = parsed.mappedModality;
            autoDetected = true;
            detectedReason = `DICOM 標頭 (${parsed.meta.modalityCode || detectedModality}) 自動判別`;
            dicomMeta = parsed.meta;
            if (parsed.meta.studyDate) setBuilderDate(parsed.meta.studyDate);
            if (!seriesTitle && parsed.seriesDescription) seriesTitle = parsed.seriesDescription;
          } catch {
            // Keep file saved as DICOM even if metadata parse fails
          }
          const uploaded = await uploadCloudMedia(file, {
            fileName: file.name,
            contentType: "application/dicom",
          });
          const photoRef = uploaded ? uploaded.url : await saveBlobToDb(file);
          added.push({
            id: `img-dcm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            modality: detectedModality,
            autoDetectedModality: autoDetected,
            detectedReason,
            photoRef,
            mediaKind: "dicom",
            fileName: file.name,
            mimeType: "application/dicom",
            dicomMeta,
            title: seriesTitle || `${detectedModality} DICOM`,
            annotation: "",
          });
          continue;
        }

        // 2. Check Ultrasound / Clinical Video (.mp4 / .mov / .webm)
        if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
          const inferred = inferImagingModalityFromFile(
            file.name,
            file.type || "video/mp4",
            defaultModality === "外觀" ? "外觀" : "超音波"
          );
          const uploaded = await uploadCloudMedia(file, {
            fileName: file.name,
            contentType: file.type || "video/mp4",
          });
          const photoRef = uploaded ? uploaded.url : await saveBlobToDb(file);
          added.push({
            id: `img-vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            modality: inferred.modality,
            autoDetectedModality: inferred.autoDetected,
            detectedReason: inferred.reason,
            photoRef,
            mediaKind: "video",
            fileName: file.name,
            mimeType: file.type || "video/mp4",
            title: cleanTitle || (inferred.modality === "超音波" ? "超音波動態影片" : "臨床動態影片"),
            annotation: "",
          });
          continue;
        }

        // 3. Standard Image (auto-infer modality from filename so ultrasound PNG/JPG never misfiles as X光)
        const inferredImage = inferImagingModalityFromFile(
          file.name,
          file.type || "image/jpeg",
          defaultModality
        );
        const compressed = await compressImageFile(file, 1400, 0.82);
        let photoRef: string;
        try {
          const imgBlob = await (await fetch(compressed)).blob();
          const uploaded = await uploadCloudMedia(imgBlob, {
            fileName: file.name || "image.jpg",
            contentType: imgBlob.type || "image/jpeg",
          });
          photoRef = uploaded ? uploaded.url : await saveImageToDb(compressed);
        } catch {
          photoRef = await saveImageToDb(compressed);
        }
        added.push({
          id: `img-ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          modality: inferredImage.modality,
          autoDetectedModality: inferredImage.autoDetected,
          detectedReason: inferredImage.reason,
          photoRef,
          mediaKind: "image",
          fileName: file.name,
          mimeType: file.type || "image/jpeg",
          title: cleanTitle,
          annotation: "",
        });
      } catch {
        showToast("部分檔案讀取失敗", "請確認檔案格式（JPG/PNG/MP4/MOV/WebM/DCM）。", "amber");
      }
    }
    if (added.length > 0) {
      setDraftPhotos((prev) => [...prev, ...added]);
      const autoDetectedList = added.filter((d) => d.autoDetectedModality);
      if (autoDetectedList.length > 0) {
        const detectedMods = Array.from(new Set(autoDetectedList.map((d) => d.modality)));
        if (detectedMods.length === 1 && detectedMods[0] !== defaultModality) {
          setDefaultModality(detectedMods[0]);
        }
        showToast(
          `已自動歸類為「${detectedMods.join("／")}」`,
          "送出前可在下方影像卡片一鍵微調分類。"
        );
      }
    }
    e.target.value = "";
  };

  const handleLoadClinicalSampleDraft = () => {
    const sampleCard: DraftPhotoCard = {
      id: `img-ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modality: "X光",
      photoRef: assetPath("/samples/imaging/thorax_xray_left.jpg"),
      title: "胸腔左側躺",
      annotation: "胸腔 DR 數位放射線影像（支援窗寬窗位調光與量測）",
    };
    setBuilderDate(today);
    setDefaultModality("X光");
    setShowBuilder(true);
    setDraftPhotos((prev) => [...prev, sampleCard]);
    showToast(
      "已載入示範影像",
      "可修改標題與註解後再傳送。"
    );
  };

  const handleSaveOrPushDrafts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftPhotos.length === 0) {
      showToast("請先加入照片", "上傳後可填標題與註解。", "amber");
      return;
    }

    setSubmitting(true);
    try {
      // Group draft photos by modality so each modality becomes a clean folder entry under builderDate
      const grouped = new Map<ImagingModality, ImagingPhotoItem[]>();
      const nowTime = `${builderDate} ${getLocalTime()}`;

      for (const d of draftPhotos) {
        const item: ImagingPhotoItem = {
          id: d.id,
          photoRef: d.photoRef,
          mediaKind: d.mediaKind || "image",
          fileName: d.fileName,
          mimeType: d.mimeType,
          dicomMeta: d.dicomMeta,
          title: d.title.trim(),
          annotation: d.annotation.trim() || undefined,
          createdAt: nowTime,
        };
        const arr = grouped.get(d.modality);
        if (arr) arr.push(item);
        else grouped.set(d.modality, [item]);
      }

      if (role === "vet") {
        const batches = Array.from(grouped.entries()).map(([modality, photos]) => ({
          petId: activePet.id,
          date: builderDate,
          modality,
          clinicName: vetClinicName.trim() || "合作動物醫院",
          vetName: vetDoctorName.trim() || "主治獸醫師",
          clinicCode: vetClinicCode,
          photos,
        }));
        const res = await sendVetImagingReportsToOwner(batches);
        const modLabel = batches.map((b) => b.modality).join("／");
        const cloudBatches: VetImagingSyncBatch[] = batches.map((b, idx) => ({
          id: `cloud-img-${Date.now()}-${idx}`,
          petId: b.petId,
          date: b.date,
          modality: b.modality,
          clinicName: b.clinicName,
          vetName: b.vetName,
          photos: b.photos.filter((p) => Boolean(p.photoRef)),
        }));
        onVetSyncReady?.({
          title: `已傳送「${activePet.name}」${builderDate} 影像報告（${modLabel} 共 ${draftPhotos.length} 張）給飼主端`,
          syncCode: res.syncCode,
          portablePackageJson: res.portablePackageJson,
          downloadFileName: `PawRelay-影像報告-${activePet.name}-${builderDate}.pawimg.json`,
          batches: cloudBatches,
        });
      } else {
        const batches = Array.from(grouped.entries()).map(([modality, photos]) => ({
          petId: activePet.id,
          date: builderDate,
          modality,
          clinicName: ownerSourceNote.trim() || undefined,
          photos,
        }));
        addOwnerImagingReports(batches);
      }

      // Auto-expand the newly created date folder and modality folders!
      setFilterDate("");
      setExpandedDates((prev) => ({ ...prev, [builderDate]: true }));
      setExpandedModalities((prev) => {
        const next = { ...prev };
        for (const mod of grouped.keys()) {
          next[`${builderDate}::${mod}`] = true;
        }
        return next;
      });
      setDraftPhotos([]);
      setOwnerSourceNote("");
      setShowBuilder(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadDatePackage = async (date?: string) => {
    const json = await exportDateImagingPackage(activePet.id, date);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `PawRelay-影像報告-${activePet.name}-${date || "全部"}.pawimg.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(
      "已匯出影像報告",
      "已透過程式內建雲端收件匣同步。"
    );
  };

  const handleVetPushExistingDateFolder = async (date: string) => {
    const pkgJson = await exportDateImagingPackage(activePet.id, date);
    const dateRecords = imagingReports
      .filter((r) => r.petId === activePet.id && r.date === date && r.photos.length > 0)
      .map(({ id: _id, petId: _petId, ...rest }) => ({
        ...rest,
        clinicName: rest.clinicName || vetClinicName,
        vetName: rest.vetName || vetDoctorName,
        sentByVet: true,
        unreadByOwner: true,
      }));
    if (dateRecords.length === 0) return;

    const syncCode = encodeVetSyncPacket({
      v: 1,
      kind: "vet_push",
      sentAt: `${getLocalToday()} ${getLocalTime()}`,
      clinicName: vetClinicName,
      vetName: vetDoctorName,
      clinicCode: vetClinicCode,
      targetPetName: activePet.name,
      targetPetFriendCode:
        activePet.friendCode || generatePetFriendCode(activePet.id, activePet.name),
      imagingReports: sanitizeImagingReportsForSyncPacket(dateRecords),
    });

    const modLabel = Array.from(new Set(dateRecords.map((r) => r.modality))).join("／");
    onVetSyncReady?.({
      title: `已傳送「${activePet.name}」${date} 影像報告（${modLabel}）給飼主端`,
      syncCode,
      portablePackageJson: pkgJson,
      downloadFileName: `PawRelay-影像報告-${activePet.name}-${date}.pawimg.json`,
      batches: dateRecords.map((r, idx) => ({
        id: `cloud-img-${date}-${idx}`,
        petId: activePet.id,
        date: r.date,
        modality: r.modality,
        clinicName: r.clinicName,
        vetName: r.vetName,
        photos: r.photos,
      })),
    });
  };

  const handleImportPackageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      await importPortableImagingJson(raw);
    } catch {
      showToast("檔案讀取失敗", "請選擇影像報告檔。", "red");
    }
    e.target.value = "";
  };

  const handleAttachMissingPhoto = async (
    reportId: string,
    photoId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1400, 0.82);
      const photoRef = await saveImageToDb(compressed);
      updateImagingPhotoMeta(reportId, photoId, { photoRef });
    } catch {
      showToast("圖片讀取失敗", "請重新選擇圖片。", "amber");
    }
    e.target.value = "";
  };

  const startInlineEdit = (
    reportId: string,
    photo: ImagingPhotoItem
  ) => {
    setEditingKey(`${reportId}::${photo.id}`);
    setEditTitle(photo.title || "");
    setEditAnnotation(photo.annotation || "");
  };

  const saveInlineEdit = (reportId: string, photoId: string) => {
    updateImagingPhotoMeta(reportId, photoId, {
      title: editTitle.trim(),
      annotation: editAnnotation.trim() || undefined,
    });
    setEditingKey(null);
  };

  return (
    <div className="space-y-4 animate-fade">
      {/* Header & Primary Actions */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 shadow-hairline space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-slate-950">
                {activePet.name}・影像＆DICOM 資料夾
              </h3>
              {role === "owner" && vetSentFolderCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                  <BellRing className="h-3 w-3" />
                  院所同步 {vetSentFolderCount} 天
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              自動依日期與項目分類（CT／MRI／X光／超音波／外觀），無影像的分類不顯示。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {role === "vet" ? (
              <>
                <button
                  type="button"
                  onClick={() => openBuilderFor(today, "X光")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition shadow-hairline"
                >
                  <ImagePlus className="h-4 w-4" />
                  上傳影像＆傳送飼主
                </button>
                <button
                  type="button"
                  onClick={handleLoadClinicalSampleDraft}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
                >
                  <Sparkles className="h-3.5 w-3.5 text-brand-700" />
                  載入 X 光範例
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openBuilderFor(today, "超音波")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-hairline"
              >
                <Plus className="h-4 w-4" />
                新增影像／DICOM
              </button>
            )}
          </div>
        </div>

        {/* Today Status + Date Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterDate("")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold border transition ${
                filterDate === ""
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              全部 ({allDateFolders.length} 天 / {totalPetPhotos} 筆)
            </button>

            <button
              type="button"
              onClick={() => setFilterDate(filterDate === today ? "" : today)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold border transition ${
                filterDate === today
                  ? "bg-brand-700 text-white border-brand-700"
                  : todayHasReport
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  : "bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-300"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              今日：{todayHasReport ? "有影像" : "無"}
            </button>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
              <span className="text-[11px] text-slate-400">日期</span>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="篩選特定日期影像報告"
                className="bg-transparent text-xs font-medium text-slate-700 tabular-nums focus:outline-none"
              />
              {filterDate && (
                <button
                  type="button"
                  onClick={() => setFilterDate("")}
                  title="清除日期篩選"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {visibleDateFolders.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllVisible}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition"
              >
                全部展開
              </button>
              <button
                type="button"
                onClick={collapseAllVisible}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition"
              >
                全部收合
              </button>
            </div>
          )}
        </div>
      </section>

      {/* === CREATION / UPLOAD BUILDER (VET OR OWNER) === */}
      {showBuilder && (
        <form
          onSubmit={handleSaveOrPushDrafts}
          className="rounded-2xl bg-white border-2 border-brand-600/50 p-5 sm:p-6 shadow-elevated space-y-4 text-xs animate-fade"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                {role === "vet" ? (
                  <>
                    <Stethoscope className="h-3 w-3" /> 院方建立並傳輸給飼主
                  </>
                ) : (
                  <>
                    <User className="h-3 w-3" /> 飼主新增影像紀錄
                  </>
                )}
              </span>
              <h4 className="text-sm font-semibold text-slate-950 mt-1">
                {role === "vet"
                  ? `建立「${activePet.name}」影像報告並傳輸至飼主端資料夾`
                  : `新增「${activePet.name}」影像報告至日期資料夾`}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Date + Default Modality + Source Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                檢查／拍攝日期（資料夾日期）*
              </label>
              <input
                type="date"
                required
                value={builderDate}
                onChange={(e) => setBuilderDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 tabular-nums font-medium"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                預設影像分類資料夾 *
              </label>
              <select
                value={defaultModality}
                onChange={(e) => setDefaultModality(e.target.value as ImagingModality)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-semibold"
              >
                {IMAGING_MODALITIES.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod} — {IMAGING_MODALITY_META[mod].shortDesc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              {role === "vet" ? (
                <>
                  <label className="block font-semibold text-slate-700 mb-1">建立院所與獸醫師</label>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-700 font-medium truncate">
                    {vetClinicName} ・ {vetDoctorName}
                  </div>
                </>
              ) : (
                <>
                  <label className="block font-semibold text-slate-700 mb-1">
                    拍攝來源備註（選填）
                  </label>
                  <input
                    value={ownerSourceNote}
                    onChange={(e) => setOwnerSourceNote(e.target.value)}
                    placeholder="例：居家拍攝、外院影像光碟翻拍..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  />
                </>
              )}
            </div>
          </div>

          {/* Quick Modality Selector Pills + Upload Trigger */}
          <div className="rounded-xl border border-dashed border-brand-300 bg-brand-50/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold text-slate-900">
                上傳影像照片（可一次多選多張，每張照片皆可獨立設定上方小標題與下方註解）
              </p>
              <p className="text-[11px] text-slate-500">
                只會建立實際有照片的分類資料夾（CT／MRI／X光／超音波／外觀），空資料夾不會顯示。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => multiPhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2.5 font-semibold text-white hover:bg-brand-800 transition shadow-hairline"
              >
                <Camera className="h-4 w-4" />
                選擇照片、超音波影片或 DICOM (.dcm)
              </button>
              <input
                ref={multiPhotoInputRef}
                type="file"
                accept="image/*,video/mp4,video/quicktime,video/webm,.dcm,.dicom,application/dicom"
                multiple
                onChange={handleSelectPhotoFiles}
                className="hidden"
              />
            </div>
          </div>

          {/* Staged Draft Photo Cards: Title ABOVE photo, Annotation BELOW photo */}
          {draftPhotos.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {draftPhotos.map((draft, idx) => {
                const meta = IMAGING_MODALITY_META[draft.modality];
                return (
                  <div
                    key={draft.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                  >
                    {/* Modality selector chips + Auto-detect badge + Remove */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                            #{idx + 1}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            目前分類：{draft.modality}
                          </span>
                          {draft.autoDetectedModality && (
                            <span
                              title={draft.detectedReason}
                              className="rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                            >
                              自動辨識
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftPhotos((prev) => prev.filter((p) => p.id !== draft.id))
                          }
                          className="rounded-lg p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="移除此張照片"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1" role="group" aria-label="切換影像分類">
                        {IMAGING_MODALITIES.map((mod) => {
                          const picked = draft.modality === mod;
                          return (
                            <button
                              key={mod}
                              type="button"
                              onClick={() =>
                                setDraftPhotos((prev) =>
                                  prev.map((p) =>
                                    p.id === draft.id
                                      ? { ...p, modality: mod, autoDetectedModality: false }
                                      : p
                                  )
                                )
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                picked
                                  ? "border-slate-900 bg-slate-900 text-white"
                                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                              }`}
                            >
                              {mod}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 1. ABOVE PHOTO: 小標題 (Title) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-slate-800">
                        照片上方小標題（擺位／切面／部位）
                      </label>
                      <input
                        value={draft.title}
                        onCompositionStart={() => setComposingDraftId(draft.id)}
                        onCompositionEnd={() => setComposingDraftId(null)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftPhotos((prev) =>
                            prev.map((p) => (p.id === draft.id ? { ...p, title: val } : p))
                          );
                        }}
                        placeholder={meta.titlePlaceholder}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-brand-700 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1">
                        {meta.titlePresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setDraftPhotos((prev) =>
                                prev.map((p) => (p.id === draft.id ? { ...p, title: preset } : p))
                              )
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-brand-600 hover:text-brand-800 transition"
                          >
                            ＋ {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 2. MEDIA PREVIEW (Image / Video / DICOM) */}
                    {draft.mediaKind === "dicom" ? (
                      <DicomViewer photoRef={draft.photoRef} fileName={draft.fileName} role={role} compact />
                    ) : draft.mediaKind === "video" ? (
                      <StoredVideo photoRef={draft.photoRef} className="max-h-48 w-full rounded-xl bg-black" />
                    ) : (
                      <div
                        className={`relative rounded-xl overflow-hidden border ${
                          meta.darkViewerFrame
                            ? "bg-slate-950 border-slate-800"
                            : "bg-slate-100 border-slate-200"
                        } flex items-center justify-center h-48`}
                      >
                        <StoredImage
                          photoRef={draft.photoRef}
                          alt={draft.title || `${draft.modality} 影像`}
                          onClick={(url) =>
                            setPacsImageTarget({
                              src: url,
                              title: draft.title || `${draft.modality} 影像`,
                              modality: draft.modality,
                              annotation: draft.annotation || undefined,
                            })
                          }
                          className="max-h-48 w-full object-contain cursor-zoom-in"
                        />
                      </div>
                    )}

                    {/* 3. BELOW PHOTO: 註解 (Annotation) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-slate-800">
                        照片下方註解（影像判讀／特徵紀錄）
                      </label>
                      <textarea
                        rows={2}
                        value={draft.annotation}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftPhotos((prev) =>
                            prev.map((p) => (p.id === draft.id ? { ...p, annotation: val } : p))
                          );
                        }}
                        placeholder={meta.annotationPlaceholder}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 leading-relaxed focus:border-brand-700 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1">
                        {meta.annotationPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setDraftPhotos((prev) =>
                                prev.map((p) =>
                                  p.id === draft.id
                                    ? {
                                        ...p,
                                        annotation: p.annotation.trim()
                                          ? `${p.annotation.trim()}; ${preset}`
                                          : preset,
                                      }
                                    : p
                                )
                              )
                            }
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-mono text-slate-600 hover:border-brand-600 hover:text-brand-800 transition truncate max-w-full"
                          >
                            ＋ {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Submit Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              待儲存：共 <strong className="text-slate-900 tabular-nums">{draftPhotos.length}</strong>{" "}
              張照片（資料夾日期：<span className="tabular-nums font-semibold">{builderDate}</span>）
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowBuilder(false);
                  setDraftPhotos([]);
                }}
                className="rounded-xl px-4 py-2.5 font-medium text-slate-600 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || draftPhotos.length === 0 || Boolean(composingDraftId)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition shadow-hairline"
              >
                {role === "vet" ? (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    建立影像報告並傳輸給飼主端
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    儲存至 {builderDate} 影像資料夾
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* === FOLDER TREE: DATE FOLDERS -> NON-EMPTY MODALITY SUB-FOLDERS -> PHOTOS === */}
      {visibleDateFolders.length === 0 ? (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-10 text-center space-y-2.5 shadow-hairline">
          <div className="mx-auto h-11 w-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <FileImage className="h-5 w-5" />
          </div>
          {filterDate ? (
            <>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">
                {filterDate} 當天無任何影像報告
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                當天沒有拍攝或上傳影像報告即不建立空資料夾。您可切換回「全部有報告日期」檢視歷史資料夾，或直接為該日新增影像。
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {allDateFolders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterDate("")}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition"
                  >
                    查看全部有報告日期 ({allDateFolders.length} 天)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openBuilderFor(filterDate, role === "vet" ? "X光" : "外觀")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" />為 {filterDate} 新增影像報告
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-slate-900">目前尚無影像報告資料夾</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                當天沒有影像就不會顯示空資料夾；一旦由院方建立傳輸或由飼主新增影像後，系統將自動依日期建立資料夾並分出有影像的分類（CT／MRI／X光／超音波／外觀）。
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => openBuilderFor(today, role === "vet" ? "X光" : "外觀")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {role === "vet" ? "院方建立第一份影像報告" : "飼主新增第一份影像報告"}
                </button>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {visibleDateFolders.map((dateFolder) => {
            const isDateOpen = Boolean(expandedDates[dateFolder.date]);
            return (
              <section
                key={dateFolder.date}
                className={`rounded-2xl bg-white border shadow-hairline overflow-hidden transition ${
                  dateFolder.hasUnreadFromVet && role === "owner"
                    ? "border-brand-400 ring-1 ring-brand-300"
                    : "border-slate-200/85"
                }`}
              >
                {/* LEVEL 1: DATE FOLDER HEADER */}
                <div className="px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
                  <button
                    type="button"
                    onClick={() => toggleDateFolder(dateFolder.date)}
                    className="flex flex-wrap items-center gap-2.5 text-left flex-1 min-w-[220px]"
                  >
                    {isDateOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                    )}
                    {isDateOpen ? (
                      <FolderOpen className="h-5 w-5 text-brand-700 shrink-0" />
                    ) : (
                      <Folder className="h-5 w-5 text-brand-700 shrink-0" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-950 tabular-nums">
                          {dateFolder.date} 影像報告資料夾
                        </span>
                        {dateFolder.date === today && (
                          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                            今日
                          </span>
                        )}
                        {dateFolder.hasUnreadFromVet && role === "owner" && (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            新傳入
                          </span>
                        )}
                        {dateFolder.hasVetSent && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                            <Stethoscope className="h-2.5 w-2.5" />
                            院方建立
                          </span>
                        )}
                        {dateFolder.hasOwnerAdded && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                            飼主新增
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        包含分類：
                        <strong className="text-slate-800 mx-1">
                          {dateFolder.modalityFolders
                            .map((m) => `${m.modality} (${m.photos.length})`)
                            .join(" ・ ")}
                        </strong>
                        （共 {dateFolder.totalPhotos} 張照片
                        {dateFolder.clinics.length > 0 ? `｜${dateFolder.clinics.join("、")}` : ""}）
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {role === "vet" && (
                      <button
                        type="button"
                        onClick={() => handleVetPushExistingDateFolder(dateFolder.date)}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                      >
                        <Send className="h-3 w-3" />
                        傳輸此日給飼主
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadDatePackage(dateFolder.date)}
                      title="下載此日期含原圖之影像報告檔 (.json)"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      <Download className="h-3 w-3 text-brand-700" />
                      匯出影像包
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openBuilderFor(
                          dateFolder.date,
                          dateFolder.modalityFolders[0]?.modality || "X光"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 transition"
                    >
                      <Plus className="h-3 w-3" />
                      新增照片
                    </button>
                  </div>
                </div>

                {/* LEVEL 2: NON-EMPTY MODALITY SUB-FOLDERS (CT / MRI / X光 / 超音波 / 外觀 — 有的話才顯示) */}
                {isDateOpen && (
                  <div className="p-4 sm:p-5 space-y-3 border-t border-slate-100">
                    {dateFolder.modalityFolders.map((modFolder) => {
                      const isModOpen = Boolean(expandedModalities[modFolder.key]);
                      const meta = IMAGING_MODALITY_META[modFolder.modality];

                      return (
                        <div
                          key={modFolder.key}
                          className="rounded-xl border border-slate-200/90 bg-slate-50/35 overflow-hidden"
                        >
                          {/* Modality Sub-Folder Header (Explicitly shows Date + Modality Name + Count) */}
                          <div className="px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white">
                            <button
                              type="button"
                              onClick={() => toggleModalityFolder(modFolder.key)}
                              className="flex flex-wrap items-center gap-2 text-left flex-1 min-w-[200px]"
                            >
                              {isModOpen ? (
                                <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                              )}
                              {isModOpen ? (
                                <FolderOpen className="h-4 w-4 text-brand-700 shrink-0" />
                              ) : (
                                <Folder className="h-4 w-4 text-slate-500 shrink-0" />
                              )}
                              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                                {modFolder.date}
                              </span>
                              <span className="text-slate-300">/</span>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-xs font-bold ${meta.badgeClass}`}
                              >
                                {modFolder.modality}
                              </span>
                              <span className="text-xs font-semibold text-slate-800">
                                資料夾（{modFolder.photos.length} 張）
                              </span>
                              <span className="text-[11px] text-slate-400 hidden sm:inline">
                                — {isModOpen ? "點擊收合" : "點擊展開檢視照片"}
                              </span>
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleModalityFolder(modFolder.key)}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
                              >
                                {isModOpen ? "收合照片" : `展開照片 (${modFolder.photos.length})`}
                              </button>
                              <button
                                type="button"
                                onClick={() => openBuilderFor(modFolder.date, modFolder.modality)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 transition"
                              >
                                <Plus className="h-3 w-3" />
                                新增{modFolder.modality}
                              </button>
                            </div>
                          </div>

                          {/* LEVEL 3: EXPANDED PHOTOS GRID (Title ABOVE photo, Annotation BELOW photo) */}
                          {isModOpen && (
                            <div className="p-3.5 sm:p-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade">
                              {modFolder.photos.map((entry) => {
                                const compositeKey = `${entry.reportId}::${entry.photo.id}`;
                                const isEditing = editingKey === compositeKey;

                                return (
                                  <article
                                    key={compositeKey}
                                    className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-hairline flex flex-col justify-between space-y-3"
                                  >
                                    {/* 1. TOP OF PHOTO: 小標題 (Title) + Provenance & Edit/Delete */}
                                    <div className="space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-[11px]">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-mono text-slate-400 tabular-nums">
                                            {entry.date}
                                          </span>
                                          <span
                                            className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${meta.badgeClass}`}
                                          >
                                            {entry.modality}
                                          </span>
                                          {entry.sentByVet || entry.createdByRole === "vet" ? (
                                            <span className="inline-flex items-center gap-1 rounded bg-brand-50 border border-brand-200 px-1.5 py-0.2 text-[10px] font-semibold text-brand-800">
                                              <Stethoscope className="h-2.5 w-2.5" />
                                              {entry.clinicName || "院方建立"}
                                              {entry.vetName ? `・${entry.vetName}` : ""}
                                            </span>
                                          ) : (
                                            <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                                              飼主新增
                                              {entry.clinicName ? `（${entry.clinicName}）` : ""}
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              isEditing
                                                ? setEditingKey(null)
                                                : startInlineEdit(entry.reportId, entry.photo)
                                            }
                                            title="新增或修改小標題與註解"
                                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                                          >
                                            <Pencil className="h-3 w-3" />
                                            <span>編輯</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              deleteImagingPhoto(entry.reportId, entry.photo.id)
                                            }
                                            title="刪除此張影像"
                                            className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      {/* Small Title (小標題) right ABOVE the photo */}
                                      {isEditing ? (
                                        <div className="space-y-1">
                                          <label className="block text-[10px] font-semibold text-brand-800">
                                            照片上方小標題（例：胸腔左側躺）
                                          </label>
                                          <input
                                            value={editTitle}
                                            onChange={(e) => setEditTitle(e.target.value)}
                                            onCompositionStart={() => setIsComposingInline(true)}
                                            onCompositionEnd={() => setIsComposingInline(false)}
                                            onKeyDown={(e) => {
                                              if (
                                                e.key === "Enter" &&
                                                !isComposingInline &&
                                                !e.nativeEvent.isComposing &&
                                                e.keyCode !== 229
                                              ) {
                                                e.preventDefault();
                                                saveInlineEdit(entry.reportId, entry.photo.id);
                                              }
                                            }}
                                            placeholder={meta.titlePlaceholder}
                                            className="w-full rounded-lg border border-brand-400 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none"
                                          />
                                        </div>
                                      ) : entry.photo.title ? (
                                        <div className="flex items-center justify-between gap-2">
                                          <h5 className="text-sm font-bold text-slate-950 leading-snug">
                                            {entry.photo.title}
                                          </h5>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            startInlineEdit(entry.reportId, entry.photo)
                                          }
                                          className="w-full rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-1.5 text-left text-xs font-medium text-slate-500 hover:border-brand-600 hover:text-brand-800 transition"
                                        >
                                          ＋ 新增照片小標題（{meta.titlePlaceholder}）
                                        </button>
                                      )}
                                    </div>

                                    {/* 2. THE MEDIA (Image / Ultrasound Video / DICOM) */}
                                    {entry.photo.photoRef ? (
                                      entry.photo.mediaKind === "dicom" ? (
                                        <div className="space-y-1.5">
                                          <DicomViewer
                                            photoRef={entry.photo.photoRef}
                                            fileName={entry.photo.fileName}
                                            role={role}
                                            compact
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActiveMediaModal({
                                                photo: entry.photo,
                                                modality: entry.modality,
                                              })
                                            }
                                            className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 transition"
                                          >
                                            <ZoomIn className="h-3.5 w-3.5 text-brand-700" />
                                            開啟 PACS DICOM 閱片（滑動調亮度／對比・尺規）
                                          </button>
                                        </div>
                                      ) : entry.photo.mediaKind === "video" ? (
                                        <div className="space-y-1.5">
                                          <StoredVideo photoRef={entry.photo.photoRef} />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActiveMediaModal({
                                                photo: entry.photo,
                                                modality: entry.modality,
                                              })
                                            }
                                            className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 transition"
                                          >
                                            <ZoomIn className="h-3.5 w-3.5 text-brand-700" />
                                            全螢幕檢視超音波影片
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="space-y-1.5">
                                          <div
                                            className={`group relative rounded-xl overflow-hidden border ${
                                              meta.darkViewerFrame
                                                ? "bg-slate-950 border-slate-800"
                                                : "bg-slate-100 border-slate-200"
                                            } flex items-center justify-center min-h-[196px] max-h-[260px]`}
                                          >
                                            <StoredImage
                                              photoRef={entry.photo.photoRef}
                                              alt={entry.photo.title || `${entry.modality} 影像`}
                                              onClick={(url) =>
                                                setPacsImageTarget({
                                                  src: url,
                                                  title: entry.photo.title || `${entry.modality} 影像`,
                                                  modality: entry.modality,
                                                  annotation: entry.photo.annotation,
                                                  subtitle: `${entry.date}${entry.clinicName ? ` · ${entry.clinicName}` : ""}`,
                                                })
                                              }
                                              className="max-h-[256px] w-full object-contain cursor-zoom-in"
                                            />
                                            <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-emerald-200 opacity-90 group-hover:opacity-100 transition">
                                              <ZoomIn className="h-3 w-3" />
                                              {meta.darkViewerFrame
                                                ? "PACS 閱片（滑動調亮度／對比）"
                                                : "放大・PACS 調光"}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPacsImageTarget({
                                                photoRef: entry.photo.photoRef,
                                                title: entry.photo.title || `${entry.modality} 影像`,
                                                modality: entry.modality,
                                                annotation: entry.photo.annotation,
                                                subtitle: `${entry.date}${entry.clinicName ? ` · ${entry.clinicName}` : ""}`,
                                              })
                                            }
                                            className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 transition"
                                          >
                                            <ZoomIn className="h-3.5 w-3.5 text-brand-700" />
                                            開啟 PACS 閱片器（窗寬窗位・縮放・反白・尺規）
                                          </button>
                                        </div>
                                      )
                                    ) : (
                                      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2">
                                        <p className="text-xs font-medium text-slate-600">
                                          已接收文字標題與註解（跨裝置 QR 輕量同步不含大檔原圖）
                                        </p>
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-brand-700 hover:bg-slate-50">
                                          <Camera className="h-3.5 w-3.5" />
                                          <span>補掛本機照片或匯入院所 .json 影像包</span>
                                          <input
                                            type="file"
                                            accept="image/*"
                                            onChange={(e) =>
                                              handleAttachMissingPhoto(
                                                entry.reportId,
                                                entry.photo.id,
                                                e
                                              )
                                            }
                                            className="hidden"
                                          />
                                        </label>
                                      </div>
                                    )}

                                    {/* 3. BOTTOM OF PHOTO: 註解 (Annotation) */}
                                    {isEditing ? (
                                      <div className="space-y-2">
                                        <div>
                                          <label className="block text-[10px] font-semibold text-brand-800 mb-1">
                                            照片下方註解（例：bronchiointerstitial pattern +++）
                                          </label>
                                          <textarea
                                            rows={2}
                                            value={editAnnotation}
                                            onChange={(e) => setEditAnnotation(e.target.value)}
                                            placeholder={meta.annotationPlaceholder}
                                            className="w-full rounded-lg border border-brand-400 bg-white px-2.5 py-1.5 text-xs text-slate-800 leading-relaxed focus:outline-none"
                                          />
                                        </div>
                                        <div className="flex justify-end gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => setEditingKey(null)}
                                            className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                                          >
                                            取消
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isComposingInline}
                                            onClick={() =>
                                              saveInlineEdit(entry.reportId, entry.photo.id)
                                            }
                                            className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-800"
                                          >
                                            <Check className="h-3 w-3" />
                                            儲存標題與註解
                                          </button>
                                        </div>
                                      </div>
                                    ) : entry.photo.annotation ? (
                                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-0.5">
                                          影像註解 / Findings
                                        </span>
                                        <p className="text-slate-800 font-medium leading-relaxed whitespace-pre-line break-words">
                                          {entry.photo.annotation}
                                        </p>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          startInlineEdit(entry.reportId, entry.photo)
                                        }
                                        className="w-full rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3 py-2 text-left text-xs text-slate-500 hover:border-brand-600 hover:text-brand-800 transition"
                                      >
                                        ＋ 新增下方註解（{meta.annotationPlaceholder}）
                                      </button>
                                    )}
                                  </article>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <PacsImageModal target={pacsImageTarget} onClose={() => setPacsImageTarget(null)} />

      <DisclaimerBanner compact label="影像報告與臨床註解僅供整理，診斷判讀以主治獸醫師為準。" />

      {/* Fullscreen Dark-Room DICOM PACS Modal */}
      <PacsDarkroomModal
        open={Boolean(activeMediaModal && activeMediaModal.photo.mediaKind === "dicom")}
        onClose={() => setActiveMediaModal(null)}
        title={activeMediaModal?.photo.title || activeMediaModal?.photo.fileName || "DICOM 影像閱片"}
        modality={activeMediaModal?.modality || "DICOM"}
        subtitle="單指上下調亮度 (WL)・左右調對比 (WW)・雙指縮放"
      >
        {activeMediaModal?.photo.mediaKind === "dicom" && (
          <DicomViewer
            photoRef={activeMediaModal.photo.photoRef}
            fileName={activeMediaModal.photo.fileName}
            role={role}
            fillHeight
            annotation={activeMediaModal.photo.annotation}
          />
        )}
      </PacsDarkroomModal>

      {/* Ultrasound Video Modal */}
      <Modal
        open={Boolean(activeMediaModal && activeMediaModal.photo.mediaKind !== "dicom")}
        onClose={() => setActiveMediaModal(null)}
        maxWidthClass="max-w-3xl"
        title={activeMediaModal?.photo.title || "超音波動態影片"}
        eyebrow="Ultrasound Video Player"
      >
        {activeMediaModal && activeMediaModal.photo.mediaKind !== "dicom" && (
          <div className="space-y-3">
            <StoredVideo
              photoRef={activeMediaModal.photo.photoRef}
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
            {activeMediaModal.photo.annotation && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-line">
                {activeMediaModal.photo.annotation}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
