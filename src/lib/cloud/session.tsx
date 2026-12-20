"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { useAppStore } from "@/lib/store";
import type { VetLookup } from "./types.ts";

const STORAGE_KEY = "paw_relay_cloud_session_v1";

export type CloudRole = "owner" | "vet" | "clinic";

interface CloudSessionValue {
  ready: boolean;
  role: CloudRole | null;
  vet: VetLookup | null;
  clinicId: string | null;
  gateOpen: boolean;
  openGate: () => void;
  closeGate: () => void;
  loginOwner: (demo: boolean) => void;
  loginVet: (vet: VetLookup, demo: boolean) => void;
  loginClinic: (clinicId: string, demo: boolean) => void;
  logout: () => void;
}

const CloudSessionContext = createContext<CloudSessionValue | null>(null);

function petForDoctor(code: string): string {
  if (code === "DR-9M2Q") return "pet-mochi";
  if (code === "DR-4B8N") return "pet-odi";
  return "pet-pudding";
}

export function CloudSessionProvider({ children }: { children: React.ReactNode }) {
  const { enterDemoMode, setActivePetId } = useAppStore();
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<CloudRole | null>(null);
  const [vet, setVet] = useState<VetLookup | null>(null);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [gateOpen, setGateOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          role?: CloudRole;
          vet?: VetLookup | null;
          clinicId?: string | null;
        };
        if (saved.role === "owner" || saved.role === "vet" || saved.role === "clinic") {
          setRole(saved.role);
          setVet(saved.vet ?? null);
          setClinicId(saved.clinicId ?? null);
          setGateOpen(false);
        } else {
          setGateOpen(true);
        }
      } else {
        setGateOpen(true);
      }
    } catch {
      setGateOpen(true);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!role) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ role, vet, clinicId }));
  }, [ready, role, vet, clinicId]);

  const loginOwner = (demo: boolean) => {
    if (demo) enterDemoMode();
    setRole("owner");
    setGateOpen(false);
  };

  const loginVet = (next: VetLookup, demo: boolean) => {
    if (demo) {
      enterDemoMode();
      setActivePetId(petForDoctor(next.doctorCode));
    }
    setVet(next);
    setRole("vet");
    setGateOpen(false);
  };

  const loginClinic = (id: string, demo: boolean) => {
    if (demo) enterDemoMode();
    setClinicId(id);
    setRole("clinic");
    setGateOpen(false);
  };

  const logout = () => {
    setRole(null);
    setGateOpen(true);
  };

  return (
    <CloudSessionContext.Provider
      value={{
        ready,
        role,
        vet,
        clinicId,
        gateOpen,
        openGate: () => setGateOpen(true),
        closeGate: () => setGateOpen(false),
        loginOwner,
        loginVet,
        loginClinic,
        logout,
      }}
    >
      {children}
    </CloudSessionContext.Provider>
  );
}

export function useCloudSession(): CloudSessionValue {
  const value = useContext(CloudSessionContext);
  if (!value) throw new Error("Cloud session is missing");
  return value;
}
