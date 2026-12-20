-- Phase 2 cloud data layer for Cloudflare D1.
-- Demo clinics, vets, and sample links are inserted by the app when these tables are empty,
-- so status timestamps stay fresh instead of going stale inside a static SQL seed.

CREATE TABLE IF NOT EXISTS clinics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  district TEXT NOT NULL,
  er_status TEXT NOT NULL,
  oxygen_cage INTEGER NOT NULL DEFAULT 0,
  er_surgery INTEGER NOT NULL DEFAULT 0,
  icu_ward INTEGER NOT NULL DEFAULT 0,
  er_status_updated_at TEXT NOT NULL,
  er_status_updated_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vets (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  doctor_code TEXT NOT NULL UNIQUE,
  specialty TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vet_patient_links (
  id TEXT PRIMARY KEY,
  vet_id TEXT NOT NULL,
  pet_id TEXT NOT NULL,
  pet_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  case_no TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT NOT NULL,
  friend_code TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL,
  pet_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  urgency_level TEXT,
  eta_minutes INTEGER,
  clinic_reply TEXT,
  clinic_reply_at TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS clinic_status_logs (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vets_clinic ON vets (clinic_id);
CREATE INDEX IF NOT EXISTS idx_links_vet ON vet_patient_links (vet_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_target ON deliveries (target_type, target_id, created_at);
CREATE INDEX IF NOT EXISTS idx_status_logs_clinic ON clinic_status_logs (clinic_id, created_at);
