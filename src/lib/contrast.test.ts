import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { saveToastBody } from "./daily/assess.ts";
import { contrastRatio } from "./contrast.ts";

test("selected teal and emergency red stay above 4.5:1 on white text", () => {
  assert.ok(contrastRatio("#ffffff", "#0f766e") >= 4.5);
  assert.ok(contrastRatio("#ffffff", "#be123c") >= 4.5);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.choice-on[\s\S]*#0f766e/);
  assert.match(css, /button:active:not\(:disabled\)/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /\.btn-primary:active:not\(:disabled\)/);
  assert.match(css, /\.save-bar/);
  const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  assert.match(worker, /paw-relay-offline-v4/);
  assert.match(worker, /skipWaiting\(\)/);
  assert.match(worker, /clients\.claim\(\)/);
  assert.equal(saveToastBody("triage", 0), "");
  assert.equal(saveToastBody("watch", 2), "");
  assert.equal(saveToastBody("triage", 1), "建議打開急診清單");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  assert.match(shell, /aria-live="polite"/);
  assert.match(shell, /toast-fixed/);
});
