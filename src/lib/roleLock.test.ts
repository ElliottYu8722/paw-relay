import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loggedInRoleChrome } from "./roleLock.ts";

test("a signed-in header is a role badge and logout, never a role switcher", () => {
  for (const role of ["owner", "vet", "clinic"] as const) {
    const chrome = loggedInRoleChrome({
      role,
      vetName: "李妍慧醫師",
      doctorCode: "DR-7K3P",
      clinicName: "桃園 24H 急診動物醫院",
    });
    assert.equal(chrome.showRoleSwitcher, false);
    assert.equal(chrome.logoutLabel, "登出");
    assert.equal(chrome.badge.includes("切換身分"), false);
  }

  assert.equal(loggedInRoleChrome({ role: "owner" }).badge, "飼主");
  assert.equal(
    loggedInRoleChrome({ role: "vet", vetName: "李妍慧醫師", doctorCode: "DR-7K3P" }).badge,
    "個人獸醫師・李妍慧醫師 DR-7K3P"
  );
  assert.equal(
    loggedInRoleChrome({ role: "vet", vetName: "余仁雋醫師", doctorCode: "DR-9M2Q" }).badge,
    "個人獸醫師・余仁雋醫師 DR-9M2Q"
  );
  assert.equal(
    loggedInRoleChrome({ role: "clinic", clinicName: "中壢慈愛動物醫院" }).badge,
    "診所急診・中壢慈愛動物醫院"
  );
});

test("the signed-in shell does not render role tabs or 切換身分", () => {
  const shell = readFileSync(new URL("../components/AppShell.tsx", import.meta.url), "utf8");
  assert.equal(shell.includes("切換身分"), false);
  assert.equal(shell.includes("session.loginOwner"), false);
  assert.equal(shell.includes("session.loginVet"), false);
  assert.equal(shell.includes("session.loginClinic"), false);
  assert.match(shell, /loggedInRoleChrome/);
  assert.match(shell, /roleChrome\.logoutLabel/);

  const workspace = readFileSync(new URL("../components/VetWorkspaceView.tsx", import.meta.url), "utf8");
  assert.match(workspace, /scopePatientsToVet/);
  assert.equal(workspace.includes("listPatientDirectory(pets"), false);
});
