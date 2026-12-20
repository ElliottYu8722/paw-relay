import assert from "node:assert/strict";
import test from "node:test";
import {
  SESSION_ROLE_KEY,
  applySessionAction,
  readSessionRole,
  type SessionStorageLike,
} from "./sessionRole.ts";

function memoryStorage(initial?: Record<string, string>): SessionStorageLike {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test("login persists the chosen role and reload does not fall back to owner", () => {
  const storage = memoryStorage();
  assert.equal(applySessionAction(storage, { type: "restore" }), null);

  assert.equal(applySessionAction(storage, { type: "login", role: "vet" }), "vet");
  assert.equal(storage.getItem(SESSION_ROLE_KEY), "vet");

  const reloaded = memoryStorage({ [SESSION_ROLE_KEY]: storage.getItem(SESSION_ROLE_KEY)! });
  assert.equal(applySessionAction(reloaded, { type: "restore" }), "vet");
  assert.notEqual(readSessionRole(reloaded), "owner");

  assert.equal(applySessionAction(reloaded, { type: "login", role: "owner" }), "owner");
  assert.equal(applySessionAction(memoryStorage({ [SESSION_ROLE_KEY]: "owner" }), { type: "restore" }), "owner");
});

test("logout clears the persisted role so the next load returns to the login gate", () => {
  const storage = memoryStorage();
  applySessionAction(storage, { type: "login", role: "owner" });
  assert.equal(applySessionAction(storage, { type: "logout" }), null);
  assert.equal(storage.getItem(SESSION_ROLE_KEY), null);
  assert.equal(applySessionAction(storage, { type: "restore" }), null);
});

test("an unknown stored role is treated as logged out", () => {
  const storage = memoryStorage({ [SESSION_ROLE_KEY]: "admin" });
  assert.equal(readSessionRole(storage), null);
  assert.equal(applySessionAction(storage, { type: "restore" }), null);
});
