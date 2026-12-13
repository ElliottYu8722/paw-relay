"use client";

import React, { useRef, useState } from "react";
import { Mic } from "lucide-react";
import {
  configureRecognition,
  recognitionConstructor,
  speechErrorMessage,
  startRecognition,
  transcriptsFrom,
  type SpeechConstructor,
  type SpeechEngine,
} from "@/lib/voiceInput";

export function VoiceButton({
  onText,
  inputRef,
  compact = false,
}: {
  onText: (text: string) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  compact?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [notice, setNotice] = useState("");
  const engineRef = useRef<SpeechEngine | null>(null);
  const stoppingRef = useRef(false);

  function focusField() {
    inputRef?.current?.focus();
  }

  function fail(code: string) {
    const message = speechErrorMessage(code);
    setListening(false);
    setInterim("");
    if (!message) return;
    setNotice(message);
    focusField();
  }

  function toggle() {
    if (listening && engineRef.current) {
      stoppingRef.current = true;
      try {
        engineRef.current.stop();
      } catch {
        setListening(false);
      }
      return;
    }
    const scope =
      typeof window === "undefined"
        ? null
        : (window as unknown as {
            SpeechRecognition?: SpeechConstructor;
            webkitSpeechRecognition?: SpeechConstructor;
          });
    const Ctor = recognitionConstructor(scope);
    if (!Ctor) {
      fail("unsupported");
      return;
    }
    const engine = new Ctor();
    configureRecognition(engine);
    engine.onresult = (event) => {
      const heard = transcriptsFrom(event);
      setInterim(heard.interim);
      if (heard.finalText) {
        onText(heard.finalText);
        setInterim("");
      }
    };
    engine.onerror = (event) => {
      if (stoppingRef.current && event.error === "aborted") {
        stoppingRef.current = false;
        setListening(false);
        return;
      }
      fail(event.error || "start-failed");
    };
    engine.onend = () => {
      stoppingRef.current = false;
      setListening(false);
      setInterim("");
    };
    const started = startRecognition(engine);
    if (!started.ok) {
      setNotice(started.message);
      focusField();
      return;
    }
    engineRef.current = engine;
    setNotice("");
    setListening(true);
  }

  return (
    <div className="inline-flex flex-col gap-1">
      <button
        type="button"
        aria-pressed={listening}
        onClick={toggle}
        className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition ${
          compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs"
        } ${
          listening
            ? "border-brand-700 bg-brand-700 text-white"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        <Mic className={`h-3.5 w-3.5 ${listening ? "animate-pulse" : "text-brand-700"}`} />
        {listening ? "停止語音（聆聽中…）" : "語音輸入"}
      </button>
      {interim && <p className="text-[11px] text-brand-700">辨識中：{interim}</p>}
      {notice && (
        <p role="alert" className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900">
          {notice}
        </p>
      )}
    </div>
  );
}
