export const SESSION_ROLE_KEY = "paw_relay_session_role";

export type SessionRole = "owner" | "vet";

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readSessionRole(storage: SessionStorageLike): SessionRole | null {
  const raw = storage.getItem(SESSION_ROLE_KEY);
  if (raw === "owner" || raw === "vet") return raw;
  return null;
}

export function writeSessionRole(storage: SessionStorageLike, role: SessionRole) {
  storage.setItem(SESSION_ROLE_KEY, role);
}

export function clearSessionRole(storage: SessionStorageLike) {
  storage.removeItem(SESSION_ROLE_KEY);
}

export type SessionAction =
  | { type: "restore" }
  | { type: "login"; role: SessionRole }
  | { type: "logout" };

/** Login writes the role, logout clears it, restore reads it back unchanged. */
export function applySessionAction(
  storage: SessionStorageLike,
  action: SessionAction
): SessionRole | null {
  if (action.type === "logout") {
    clearSessionRole(storage);
    return null;
  }
  if (action.type === "login") {
    writeSessionRole(storage, action.role);
    return action.role;
  }
  return readSessionRole(storage);
}
