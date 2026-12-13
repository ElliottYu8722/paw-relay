"use client";

import { useEffect, useState } from "react";

const DB_NAME = "paw_relay_media_db";
const STORE_NAME = "images";
const DB_VERSION = 1;

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Save a base64 data URL into IndexedDB and return a lightweight reference string `idb://<key>`.
 * Keeps localStorage small (<100 KB) so uploading dozens of photos never triggers QuotaExceededError.
 */
export async function saveImageToDb(dataUrl: string): Promise<string> {
  try {
    const db = await openMediaDb();
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(dataUrl, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return `idb://${id}`;
  } catch {
    // Graceful fallback if IndexedDB is blocked (e.g. private browsing)
    return dataUrl;
  }
}

export async function getImageFromDb(ref: string): Promise<string | null> {
  if (!ref) return null;
  if (ref.startsWith("api-photo://")) {
    const remoteId = ref.slice("api-photo://".length);
    if (!remoteId) return null;
    try {
      const db = await openMediaDb();
      const cached = await new Promise<string | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(`remote-${remoteId}`);
        req.onsuccess = () => resolve((req.result as string) || null);
        req.onerror = () => resolve(null);
      });
      if (cached) return cached;
    } catch {
      // ignore local cache read failure
    }
    try {
      const res = await fetch(`/api/photos/${encodeURIComponent(remoteId)}`);
      if (!res.ok) return null;
      const body = (await res.json()) as { image?: string };
      if (!body?.image) return null;
      try {
        const db = await openMediaDb();
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(body.image, `remote-${remoteId}`);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      } catch {
        // ignore cache write failure
      }
      return body.image;
    } catch {
      return null;
    }
  }
  if (!ref.startsWith("idb://")) return ref;
  const id = ref.slice("idb://".length);
  try {
    const db = await openMediaDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearAllImagesFromDb(): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function useStoredImage(ref?: string): string | null {
  const [src, setSrc] = useState<string | null>(() =>
    ref && !ref.startsWith("idb://") && !ref.startsWith("api-photo://") ? ref : null
  );

  useEffect(() => {
    let active = true;
    if (!ref) {
      setSrc(null);
      return;
    }
    if (!ref.startsWith("idb://") && !ref.startsWith("api-photo://")) {
      setSrc(ref);
      return;
    }
    getImageFromDb(ref).then((resolved) => {
      if (active) setSrc(resolved);
    });
    return () => {
      active = false;
    };
  }, [ref]);

  return src;
}
