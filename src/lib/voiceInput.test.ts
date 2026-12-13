import assert from "node:assert/strict";
import test from "node:test";
import {
  configureRecognition,
  KEYBOARD_DICTATION_HINT,
  recognitionConstructor,
  speechErrorMessage,
  startRecognition,
  transcriptsFrom,
  type SpeechEngine,
} from "./voiceInput.ts";

test("voice input starts synchronously, and unsupported or denied cases stay visible", () => {
  assert.equal(recognitionConstructor(null), null);
  assert.equal(recognitionConstructor({}), null);
  assert.match(speechErrorMessage("unsupported"), /手機鍵盤的麥克風/);
  assert.equal(speechErrorMessage("unsupported"), KEYBOARD_DICTATION_HINT);
  assert.match(speechErrorMessage("not-allowed"), /沒有麥克風權限/);
  assert.match(speechErrorMessage("service-not-allowed"), /不允許網頁語音辨識/);
  assert.equal(speechErrorMessage("aborted"), "");

  let startedDuringTurn = false;
  const engine = {
    lang: "",
    continuous: true,
    interimResults: false,
    start() {
      startedDuringTurn = true;
    },
    stop() {},
    onresult: null,
    onerror: null,
    onend: null,
  } satisfies SpeechEngine;
  configureRecognition(engine);
  assert.equal(engine.lang, "zh-TW");
  assert.equal(engine.continuous, false);
  assert.equal(engine.interimResults, true);
  const started = startRecognition(engine);
  assert.equal(started.ok, true);
  assert.equal(startedDuringTurn, true);

  const denied = startRecognition({
    start() {
      throw new Error("not-allowed");
    },
  });
  assert.equal(denied.ok, false);
  assert.match(denied.message, /語音辨識沒有開始/);

  const heard = transcriptsFrom({
    results: {
      length: 2,
      0: { isFinal: true, 0: { transcript: "便便軟" } },
      1: { isFinal: false, 0: { transcript: "一點" } },
    },
  });
  assert.equal(heard.finalText, "便便軟");
  assert.equal(heard.interim, "一點");
});
