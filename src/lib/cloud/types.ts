export const ER_STATUSES = ["available", "busy", "full", "closed"] as const;
export type ErStatus = (typeof ER_STATUSES)[number];
export type EffectiveErStatus = ErStatus | "stale";

export const TARGET_TYPES = ["clinic_er", "vet", "owner"] as const;
export type DeliveryTargetType = (typeof TARGET_TYPES)[number];

export const CLINIC_REPLIES = ["accepted", "redirect_suggested"] as const;
export type ClinicReply = (typeof CLINIC_REPLIES)[number];

export const DELIVERY_KINDS = ["visit", "care", "lab", "imaging", "er_handover", "message"] as const;
export type DeliveryKind = (typeof DELIVERY_KINDS)[number];

export const URGENCY_LEVELS = ["red", "amber", "green"] as const;
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];

export interface Clinic {
  id: string;
  name: string;
  phone: string;
  district: string;
  erStatus: ErStatus;
  oxygenCage: boolean;
  erSurgery: boolean;
  icuWard: boolean;
  erStatusUpdatedAt: string;
  erStatusUpdatedBy: string;
}

export interface ClinicStatusLog {
  id: string;
  clinicId: string;
  status: ErStatus;
  updatedBy: string;
  createdAt: string;
}

export interface Vet {
  id: string;
  clinicId: string;
  name: string;
  doctorCode: string;
  specialty: string;
}

export interface VetLookup {
  vetId: string;
  vetName: string;
  doctorCode: string;
  clinicId: string;
  clinicName: string;
  clinicPhone: string;
}

export interface PetLookup {
  petId: string;
  petName: string;
  ownerName: string;
  caseNo: string;
  species: string;
  breed: string;
  friendCode: string;
}

export interface RegisterVetInput {
  vetName: string;
  clinicName: string;
  clinicId?: string;
  specialty?: string;
}

export interface VetPatientLink {
  id: string;
  vetId: string;
  petId: string;
  petName: string;
  ownerName: string;
  caseNo: string;
  species: string;
  breed: string;
  friendCode: string;
  createdAt: string;
}

export interface Delivery {
  id: string;
  petId: string;
  petName: string;
  ownerName: string;
  kind: DeliveryKind;
  targetType: DeliveryTargetType;
  targetId: string;
  senderRole: string;
  senderName: string;
  urgencyLevel: UrgencyLevel | null;
  etaMinutes: number | null;
  clinicReply: ClinicReply | null;
  clinicReplyAt: string | null;
  payloadJson: string;
  createdAt: string;
  readAt: string | null;
  /** Parsed payload for API clients. The stored column remains payload_json. */
  payload?: unknown;
}

export interface ClinicView extends Clinic {
  effectiveStatus: EffectiveErStatus;
  recentLog: ClinicStatusLog[];
  surgePrompt: boolean;
  disclaimer: string;
}

export interface UpdateClinicStatusInput {
  status: ErStatus;
  oxygenCage?: boolean;
  erSurgery?: boolean;
  icuWard?: boolean;
  updatedBy: string;
}

export interface CreateLinkInput {
  vetId: string;
  petId: string;
  petName: string;
  ownerName: string;
  caseNo?: string;
  species: string;
  breed?: string;
  friendCode: string;
}

export interface CreateDeliveryInput {
  petId: string;
  petName: string;
  ownerName: string;
  kind: DeliveryKind;
  targetType: DeliveryTargetType;
  targetId: string;
  senderRole: string;
  senderName: string;
  urgencyLevel?: UrgencyLevel | null;
  etaMinutes?: number | null;
  payload?: unknown;
}

export interface PatchDeliveryInput {
  read?: boolean;
  etaMinutes?: number | null;
  clinicReply?: ClinicReply;
}

export interface ForwardDeliveryResult {
  sourceDelivery: Delivery;
  vetDelivery: Delivery;
  vet: Vet;
}

export interface CloudSnapshot {
  clinics: Clinic[];
  vets: Vet[];
  links: VetPatientLink[];
  deliveries: Delivery[];
  logs: ClinicStatusLog[];
}
