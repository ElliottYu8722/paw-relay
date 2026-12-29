"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  FileText,
  Film,
  FolderOpen,
  Mic,
  RefreshCw,
  Send,
  Square,
  Trash2,
} from "lucide-react";
import { PhotoLightbox } from "@/components/Modal";
import { StoredImage } from "@/components/StoredImage";
import { createDelivery, listDeliveries, uploadCloudMedia } from "@/lib/cloud/client";
import {
  DELIVERY_KIND_LABEL,
  formatRelativeTime,
  ownerInboxLine,
  payloadSummary,
  URGENCY_LABEL,
} from "@/lib/cloud/format";
import type { Delivery } from "@/lib/cloud/types";
import { useCloudPoll } from "@/lib/cloud/useCloudPoll";
import { saveBlobToDb, saveImageToDb, useStoredBlobUrl } from "@/lib/imageDb";
import { compressImageFile } from "@/lib/imageUtils";
import { useAppStore } from "@/lib/store";

interface ChatAttachment {
  kind: "image" | "video" | "audio";
  url: string;
  fileName?: string;
  durationSec?: number;
}

interface ChatPayload {
  summary?: string;
  attachment?: ChatAttachment;
  imagingBatches?: unknown[];
  vetId?: string;
  vetName?: string;
  clinicName?: string;
}

function ChatVideoBubble({ url }: { url: string }) {
  const src = useStoredBlobUrl(url);
  if (!src) {
    return (
      <div className="h-36 w-56 rounded-xl bg-slate-900 text-slate-300 flex items-center justify-center text-[11px]">
        載入影片中...
      </div>
    );
  }
  return <video src={src} controls playsInline preload="metadata" className="max-h-56 w-full rounded-xl bg-black" />;
}

function ChatAudioBubble({ url, durationSec, isSelf }: { url: string; durationSec?: number; isSelf: boolean }) {
  const src = useStoredBlobUrl(url);
  if (!src) {
    return <span className="text-[11px] opacity-80">載入語音中...</span>;
  }
  return (
    <div className="space-y-1 min-w-[210px]">
      <div className="flex items-center justify-between text-[10px] opacity-80">
        <span>語音訊息</span>
        {typeof durationSec === "number" && durationSec > 0 && (
          <span className="font-mono">{durationSec} 秒</span>
        )}
      </div>
      <audio
        src={src}
        controls
        preload="metadata"
        className={`h-8 w-full ${isSelf ? "accent-white" : "accent-brand-700"}`}
      />
    </div>
  );
}

export interface MedicalChatViewProps {
  role: "owner" | "vet";
  petId: string;
  petName: string;
  ownerName: string;
  vetId?: string;
  vetName?: string;
  clinicName?: string;
  onOpenImaging?: () => void;
  onOpenRecords?: () => void;
}

export function MedicalChatView({
  role,
  petId,
  petName,
  ownerName,
  vetId,
  vetName = "主治獸醫師",
  clinicName,
  onOpenImaging,
  onOpenRecords,
}: MedicalChatViewProps) {
  const { showToast } = useAppStore();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordCancelRef = useRef(false);
  const recordSecRef = useRef(0);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Poll both sides of this pet-vet conversation
  const ownerStream = useCloudPoll(Boolean(petId), `chat-owner:${petId}`, () =>
    listDeliveries("owner", petId)
  );
  const vetStream = useCloudPoll(Boolean(vetId), `chat-vet:${vetId || "none"}`, () =>
    vetId ? listDeliveries("vet", vetId) : Promise.resolve([])
  );

  const messages = useMemo(() => {
    const map = new Map<string, Delivery>();
    for (const d of ownerStream.data || []) {
      if (vetId) {
        const p = (d.payload || {}) as ChatPayload;
        const matchesVet =
          (p.vetId && p.vetId === vetId) ||
          (!p.vetId && (!vetName || d.senderName === vetName || d.senderName.includes(vetName)));
        if (d.senderRole === "vet" && !matchesVet) continue;
      }
      map.set(d.id, d);
    }
    for (const d of vetStream.data || []) {
      if (d.petId === petId) map.set(d.id, d);
    }
    return Array.from(map.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [ownerStream.data, vetStream.data, petId, vetId, vetName]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recordCancelRef.current = true;
        recorderRef.current.stop();
      }
    };
  }, []);

  const refreshAll = async () => {
    await Promise.all([ownerStream.refresh(), vetStream.refresh()]);
  };

  const canSendToOther = role === "vet" || Boolean(vetId);

  const sendCloudMessage = async (payload: ChatPayload): Promise<boolean> => {
    if (!canSendToOther) {
      showToast("尚未綁定主治醫師", "請先輸入獸醫師代碼綁定後即可直接對話。", "amber");
      return false;
    }
    setSending(true);
    try {
      await createDelivery({
        petId,
        petName,
        ownerName: ownerName || "飼主",
        kind: "message",
        targetType: role === "owner" ? "vet" : "owner",
        targetId: role === "owner" ? vetId || "" : petId,
        senderRole: role,
        senderName: role === "owner" ? ownerName || "飼主" : vetName,
        payload:
          role === "vet"
            ? { ...payload, vetId, vetName, clinicName }
            : payload,
      });
      await refreshAll();
      return true;
    } catch (err) {
      showToast("訊息未送出", err instanceof Error ? err.message : "雲端暫時連不上。", "amber");
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setDraft("");
    const ok = await sendCloudMessage({ summary: text });
    if (!ok) {
      setDraft((prev) => (prev ? prev : text));
    }
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSending(true);
    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      const blob = await (await fetch(compressed)).blob();
      const uploaded = await uploadCloudMedia(blob, {
        fileName: file.name || "photo.jpg",
        contentType: blob.type || "image/jpeg",
      });
      const url = uploaded ? uploaded.url : await saveImageToDb(compressed);
      await sendCloudMessage({
        summary: "傳送了一張相片",
        attachment: { kind: "image", url, fileName: file.name },
      });
    } catch {
      showToast("相片傳送失敗", "請改用 JPG 或 PNG 相片。", "amber");
    } finally {
      setSending(false);
    }
  };

  const handlePickVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSending(true);
    try {
      const uploaded = await uploadCloudMedia(file, {
        fileName: file.name || "video.mp4",
        contentType: file.type || "video/mp4",
      });
      const url = uploaded ? uploaded.url : await saveBlobToDb(file);
      await sendCloudMessage({
        summary: "傳送了一段影片",
        attachment: { kind: "video", url, fileName: file.name },
      });
    } catch {
      showToast("影片傳送失敗", "請確認影片小於 50MB 且為 MP4/MOV/WebM。", "amber");
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!canSendToOther) {
      showToast("尚未綁定主治醫師", "請先綁定醫師後即可傳送語音。", "amber");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("此瀏覽器不支援錄音", "請改用打字、相片或影片傳送。", "amber");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordCancelRef.current = false;
      recordSecRef.current = 0;
      setRecordSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setRecording(false);
        if (recordCancelRef.current || recordChunksRef.current.length === 0) return;
        setSending(true);
        try {
          const audioBlob = new Blob(recordChunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          const ext = audioBlob.type.includes("mp4") ? "m4a" : "webm";
          const uploaded = await uploadCloudMedia(audioBlob, {
            fileName: `voice-${Date.now()}.${ext}`,
            contentType: audioBlob.type,
          });
          const url = uploaded ? uploaded.url : await saveBlobToDb(audioBlob);
          await sendCloudMessage({
            summary: `語音訊息（${Math.max(1, recordSecRef.current)} 秒）`,
            attachment: {
              kind: "audio",
              url,
              durationSec: Math.max(1, recordSecRef.current),
            },
          });
        } catch {
          showToast("語音傳送失敗", "請重新錄製或改用文字傳送。", "amber");
        } finally {
          setSending(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        recordSecRef.current += 1;
        setRecordSec(recordSecRef.current);
      }, 1000);
    } catch {
      showToast("無法存取麥克風", "請在瀏覽器允許麥克風權限後再試。", "amber");
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    recordCancelRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white shadow-hairline overflow-hidden flex flex-col">
      {/* Chat Header */}
      <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-950 truncate">
            {role === "owner"
              ? vetId
                ? `${vetName}${clinicName ? ` ・ ${clinicName}` : ""}`
                : "醫病對話窗"
              : `${petName}（飼主 ${ownerName || "未登記"}）`}
          </h3>
          <p className="text-[11px] text-slate-500">
            支援文字、相片、影片、語音與診間報告卡片（雲端即時同步）
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshAll()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3 w-3" />
          同步
        </button>
      </div>

      {/* Chat Stream */}
      <div
        ref={scrollContainerRef}
        className="p-4 space-y-3 bg-slate-50/50 min-h-[260px] max-h-[460px] overflow-y-auto"
      >
        {messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-1">
            <p>尚無對話紀錄。</p>
            <p>可直接在下方傳送文字、毛孩現況相片、影片或語音訊息。</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.senderRole === role;
            const payload = (msg.payload || {}) as ChatPayload;
            const rawText = payloadSummary(msg.payload);
            const displayText =
              role === "owner" && msg.senderRole !== "owner"
                ? ownerInboxLine(rawText)
                : rawText;
            const isReportCard = msg.kind !== "message";

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? "items-end" : "items-start"}`}
              >
                <span className="text-[10px] text-slate-400 mb-1 px-1">
                  {msg.senderName} ・ {formatRelativeTime(msg.createdAt)}
                </span>

                {isReportCard ? (
                  <div className="max-w-[85%] rounded-2xl border border-brand-200 bg-white p-3.5 shadow-hairline space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-800">
                        {DELIVERY_KIND_LABEL[msg.kind]}
                      </span>
                      {msg.urgencyLevel && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold text-white ${
                            msg.urgencyLevel === "red"
                              ? "bg-rose-600"
                              : msg.urgencyLevel === "amber"
                              ? "bg-amber-500"
                              : "bg-emerald-600"
                          }`}
                        >
                          {URGENCY_LABEL[msg.urgencyLevel]}
                        </span>
                      )}
                      <span className="font-semibold text-slate-900">{msg.petName}</span>
                    </div>
                    {displayText && (
                      <p className="text-slate-700 leading-relaxed whitespace-pre-line">{displayText}</p>
                    )}
                    {msg.kind === "imaging" && onOpenImaging && (
                      <button
                        type="button"
                        onClick={onOpenImaging}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        打開影像＆DICOM 檢視
                      </button>
                    )}
                    {(msg.kind === "visit" || msg.kind === "lab") && onOpenRecords && (
                      <button
                        type="button"
                        onClick={onOpenRecords}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 transition"
                      >
                        <FileText className="h-3.5 w-3.5 text-brand-700" />
                        前往病歷總覽
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs space-y-2 shadow-hairline ${
                      isSelf
                        ? "bg-slate-950 text-white rounded-br-sm"
                        : "bg-white border border-slate-200/80 text-slate-900 rounded-bl-sm"
                    }`}
                  >
                    {payload.attachment?.kind === "image" && (
                      <StoredImage
                        photoRef={payload.attachment.url}
                        alt={payload.attachment.fileName || "對話相片"}
                        onClick={(u) => setZoomUrl(u)}
                        className="max-h-56 w-auto rounded-xl object-contain cursor-zoom-in bg-black/10"
                      />
                    )}
                    {payload.attachment?.kind === "video" && (
                      <ChatVideoBubble url={payload.attachment.url} />
                    )}
                    {payload.attachment?.kind === "audio" && (
                      <ChatAudioBubble
                        url={payload.attachment.url}
                        durationSec={payload.attachment.durationSec}
                        isSelf={isSelf}
                      />
                    )}
                    {displayText && !payload.attachment && (
                      <p className="leading-relaxed whitespace-pre-wrap break-words">{displayText}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Composer Bar (LINE-style: Photo / Video / Mic / Text / Send) */}
      <div className="p-3 border-t border-slate-200/80 bg-white">
        {!canSendToOther ? (
          <p className="text-center text-xs text-slate-500 py-1">
            請先在上方輸入獸醫師代碼完成綁定，即可開啟雙向對話。
          </p>
        ) : recording ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-rose-800">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-600 animate-pulse" />
              錄音中 {Math.floor(recordSec / 60)}:{String(recordSec % 60).padStart(2, "0")}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stopVoiceRecording(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                取消
              </button>
              <button
                type="button"
                onClick={() => stopVoiceRecording(false)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
              >
                <Square className="h-3 w-3 fill-current" />
                停止並送出
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendText} className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={sending}
              onClick={() => photoInputRef.current?.click()}
              title="傳送相片"
              aria-label="傳送相片"
              className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 transition"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePickPhoto}
              className="hidden"
            />

            <button
              type="button"
              disabled={sending}
              onClick={() => videoInputRef.current?.click()}
              title="傳送影片"
              aria-label="傳送影片"
              className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 transition"
            >
              <Film className="h-4 w-4" />
            </button>
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              onChange={handlePickVideo}
              className="hidden"
            />

            <button
              type="button"
              disabled={sending}
              onClick={() => void startVoiceRecording()}
              title="錄製語音訊息"
              aria-label="錄製語音訊息"
              className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-600 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40 transition"
            >
              <Mic className="h-4 w-4" />
            </button>

            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={role === "owner" ? "輸入訊息給醫師..." : "輸入訊息回覆飼主..."}
              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-brand-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition"
            >
              <Send className="h-3.5 w-3.5" />
              送出
            </button>
          </form>
        )}
      </div>

      <PhotoLightbox url={zoomUrl} onClose={() => setZoomUrl(null)} />
    </section>
  );
}
