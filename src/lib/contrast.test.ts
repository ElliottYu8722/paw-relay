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
  assert.match(worker, /paw-relay-offline-v5/);
  assert.match(worker, /skipWaiting\(\)/);
  assert.match(worker, /clients\.claim\(\)/);
  assert.equal(saveToastBody("triage", 0), "");
  assert.equal(saveToastBody("watch", 2), "");
  assert.equal(saveToastBody("triage", 1), "建議打開急診清單");
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  assert.match(shell, /aria-live="polite"/);
  assert.match(shell, /toast-fixed/);
  assert.match(shell, /app-shell/);
  assert.match(shell, /plan-badge-basic/);
});

test("dark surfaces keep body text and red-light titles at WCAG AA", () => {
  assert.ok(contrastRatio("#ffe4e6", "#131C2E") >= 4.5);
  assert.ok(contrastRatio("#fef3c7", "#131C2E") >= 4.5);
  assert.ok(contrastRatio("#d1fae5", "#131C2E") >= 4.5);
  assert.ok(contrastRatio("#f8fafc", "#0f172a") >= 4.5);
  assert.ok(contrastRatio("#e2e8f0", "#0f172a") >= 4.5);
  assert.ok(contrastRatio("#94a3b8", "#0f172a") >= 4.5);
  assert.ok(contrastRatio("#0f172a", "#e2e8f0") >= 4.5);
  assert.ok(contrastRatio("#f8fafc", "#334155") >= 4.5);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /overflow-y:\s*auto/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /html\.dark \.action-title-red[\s\S]*#ffe4e6/);
  assert.match(css, /\.bg-slate-50\\\/90/);
  assert.match(css, /\.bg-slate-50\\\/40/);
  assert.match(css, /\.plan-badge-basic/);
  assert.match(css, /\.app-shell/);
});
