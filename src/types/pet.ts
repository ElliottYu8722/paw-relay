export type Species = "cat" | "dog" | "rabbit" | "bird" | "guinea_pig" | "other_exotic";

export type TriageLevel = "red" | "amber" | "green";

export type FamilyRole = "admin" | "caregiver" | "viewer";

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  role: FamilyRole;
  avatarColor: string;
}

export interface WeightPoint {
  date: string;
  weightKg: number;
}

export interface PetProfile {
  id: string;
  name: string;
  species: Species;
  breed?: string;
  ageYears: number;
  weightKg: number;
  weightHistory?: WeightPoint[];
  neutered: boolean | null;
  sex: "male" | "female";
  avatarEmoji: string;
  chronicConditions: string[];
  allergies: string[];
  highRiskFactors: string[];
  primaryClinic: string;
  /** 飼主姓名，供獸醫師病患清單搜尋 */
  ownerName?: string;
  /** 病例號，例如 PR-2026-001 */
  caseNo?: string;
  friendCode?: string;
  microchipId?: string;
  bcsScore?: number;
  /** Clinic-set resting respiratory alert (breaths/min). Unset means no owner alert. */
  restingRrAlertBpm?: number;
}

export interface TriageQuestion {
  id: string;
  question: string;
  multiSelect?: boolean;
  allowOther?: boolean;
  options: { label: string; value: string; riskWeight: number }[];
}

export interface ClinicRoutingOption {
  id: string;
  name: string;
  district: string;
  distanceKm: number;
  is24h: boolean;
  singleVetNightShift: boolean;
  intakeStatus?: "open" | "busy" | "closed";
  capabilities: string[];
  phone: string;
  note: string;
}

export interface SoapHandover {
  id: string;
  petId: string;
  createdAt: string;
  period?: "morning" | "noon" | "afternoon" | "evening" | "night";
  exactTime?: string;
  backfilled?: boolean;
  level: TriageLevel;
  actionTitle: string;
  actionSummary: string;
  chiefComplaintTimeline: string;
  otherComplaintNote?: string;
  keyObservations: string[];
  multimodalNote?: string;
  authorizedHistory: {
    chronicConditions: string[];
    activeMedsSummary: string[];
    allergies: string[];
    recentChronicSnapshot?: string;
  };
  escalationConditions: string[];
  firstAidWarnings?: string[];
  reevalWindow: string;
  recommendedClinics: ClinicRoutingOption[];
  syncedToDiary: boolean;
  suggestedJournalQuery: string;
  /** Optional Gemini AI structured 30s handover summary (never alters rule-engine `level`) */
  aiStructuredSummary?: string;
  aiPreVisitReminders?: string[];
  aiSummarySource?: "gemini" | "rule_fallback";
  aiOnsetTimeline?: string;
  aiFollowUpQa?: { question: string; answer: string }[];
}

export interface DiaryMessage {
  id: string;
  senderName: string;
  senderRole: "owner" | "vet" | "assistant";
  content: string;
  timestamp: string;
}

export type UrinationStatus =
  | "正常"
  | "頻尿"
  | "尿量減少"
  | "無尿・排尿困難"
  | "血尿"
  | "其他";

export type DefecationStatus =
  | "正常成型"
  | "偏軟"
  | "腹瀉水瀉"
  | "便秘・未排便"
  | "血便・黑便"
  | "其他";

export interface DiaryEntry {
  id: string;
  petId: string;
  date: string; // YYYY-MM-DD (local)
  time?: string; // HH:mm
  recordDate?: string;
  period?: "morning" | "noon" | "afternoon" | "evening" | "night";
  exactTime?: string;
  savedAt?: string;
  backfilled?: boolean;
  mood: "良好" | "偏低" | "焦躁" | "虛弱";
  appetite: "正常" | "減少" | "拒食";
  waterIntake: "正常" | "增加" | "減少";
  urinationStatus?: UrinationStatus;
  /** Optional measured urine volume in mL / cc */
  urinationVolumeMl?: number;
  urinationNote?: string;
  defecationStatus?: DefecationStatus;
  /** Purina 1–7 Fecal Score */
  fecalScore?: number;
  defecationNote?: string;
  /** Optional WSAVA 1–9 Body Condition Score & daily weight */
  bcsScore?: number;
  weightKg?: number;
  /** @deprecated Legacy combined field kept optional for backward compatibility */
  elimination?: string;
  summary: string;
  tags: string[];
  photoRef?: string; // idb://... or data:image/...
  photoCaption?: string;
  linkedHandoverId?: string;
  messages: DiaryMessage[];
}

export type PreventionKind = "vaccine" | "deworm" | "flea" | "heartworm";

export interface PreventionRecord {
  id: string;
  petId: string;
  kind: PreventionKind;
  label: string;
  brandOrBatch?: string;
  clinicName?: string;
  vetName?: string;
  dateGiven: string;
  nextDue: string;
  note?: string;
  sentByVet?: boolean;
}

export interface AnonStat {
  at: string;
  level: string;
  ruleIds: string[];
}

export interface BloodMetricValue {
  code: string;
  name: string;
  value: number;
  unit: string;
  refLow: number;
  refHigh: number;
  category?: string;
  method?: string;
}

export interface BloodTestReport {
  id: string;
  petId: string;
  date: string;
  recordDate?: string;
  period?: "morning" | "noon" | "afternoon" | "evening" | "night";
  exactTime?: string;
  savedAt?: string;
  backfilled?: boolean;
  labName: string;
  sourceType: "PDF" | "PDF_OCR" | "拍照OCR" | "院所上傳" | "院所匯入" | "手動建檔";
  verifiedBy: string;
  referenceStandard?: "IDEXX" | "Custom";
  sentByVet?: boolean;
  unreadByOwner?: boolean;
  clinicName?: string;
  vetName?: string;
  vetComment?: string;
  pdfFileName?: string;
  photoRef?: string; // idb://... or data:image/...
  metrics: BloodMetricValue[];
}

export type ImagingModality = "CT" | "MRI" | "X光" | "超音波" | "外觀";

export interface ImagingDicomMeta {
  modalityCode?: string;
  studyDate?: string;
  rows?: number;
  columns?: number;
  numberOfFrames?: number;
  fps?: number;
  transferSyntax?: string;
  /** Physical spacing [rowMm, colMm] per pixel from DICOM (0028,0030) or (0018,1164) */
  pixelSpacing?: [number, number];
}

export interface ImagingPhotoItem {
  id: string;
  /** Stored media reference: idb://..., idb-blob://..., /api/cloud/media/..., api-photo://..., or data:... */
  photoRef?: string;
  /** Optional server relay photo ID (/api/photos/:id) for cross-device sync */
  remotePhotoId?: string;
  /** Media type: image (default), ultrasound/clinical video, or DICOM (.dcm) */
  mediaKind?: "image" | "video" | "dicom";
  fileName?: string;
  mimeType?: string;
  dicomMeta?: ImagingDicomMeta;
  /** 照片上方小標題，例如：胸腔左側躺 */
  title: string;
  /** 照片下方註解，例如：bronchiointerstitial pattern +++ */
  annotation?: string;
  createdAt?: string;
}

export interface ImagingReportRecord {
  id: string;
  petId: string;
  /** YYYY-MM-DD */
  date: string;
  modality: ImagingModality;
  photos: ImagingPhotoItem[];
  createdByRole: "vet" | "owner";
  clinicName?: string;
  vetName?: string;
  sentByVet?: boolean;
  unreadByOwner?: boolean;
  createdAt: string;
}

export type TreatmentCostTier =
  | "基礎門診與居家照護"
  | "進階檢驗與影像診斷"
  | "專科手術／住院重症照護";

export interface ClinicVisit {
  id: string;
  petId: string;
  date: string;
  time?: string;
  clinicName: string;
  vetName: string;
  chiefComplaint: string;
  clinicalNotes: string;
  /** Vet-only structured clinical fields (never displayed on Owner views) */
  ddx?: string;
  assessmentPlan?: string;
  rxPlan?: string;
  careInstructions: string;
  /** Plain-language post-visit summary sent from Vet to Owner */
  postVisitSummary?: string;
  costTier?: TreatmentCostTier;
  nextFollowUpDate?: string;
  attachments: string[];
  authorizedForEmergency: boolean;
  sentByVet?: boolean;
  unreadByOwner?: boolean;
}

export interface FriendConnection {
  id: string;
  petId: string;
  petName: string;
  petFriendCode: string;
  clinicName: string;
  vetName: string;
  clinicCode: string;
  /** Personal doctor code, for example DR-7K3P. Isolated from other vets at the same clinic. */
  doctorCode?: string;
  vetId?: string;
  clinicPhone?: string;
  specialty?: string;
  connectedAt: string;
  status: "connected" | "pending";
  initiatedBy: "owner" | "vet";
  permissions: {
    shareHandover: boolean;
    shareLabs: boolean;
    shareImaging?: boolean;
    shareMeds: boolean;
    shareDiary: boolean;
    sharePrevention: boolean;
  };
}

export type DoseStatus = "given" | "missed" | "vomited";

export interface DoseLog {
  id: string;
  slotLabel: string;
  date: string;
  takenAt: string;
  takenBy: string;
  status: DoseStatus;
  note?: string;
}

export interface Medication {
  id: string;
  petId: string;
  name: string;
  ingredient: string;
  dosage: string;
  route: "口服" | "點眼" | "皮下注射" | "外用";
  eyeSide?: "OD (右眼)" | "OS (左眼)" | "OU (雙眼)";
  frequencyText: string;
  slots: string[];
  prescribingClinic: string;
  prescribingVet: string;
  clinicReasonNote: string;
  status: "active" | "stopped" | "unsure";
  vetConfirmed: boolean;
  remainingDoses: number;
  logs: DoseLog[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

// === UNIVERSAL EXTENSIBLE CARE TRACKERS ===

export interface TrackerMetricDef {
  key: string;
  label: string;
  unit: string;
  targetLow?: number;
  targetHigh?: number;
}

export interface TrackerTreatmentDef {
  label: string;
  defaultSubstance: string;
  defaultDose: string;
  syringeSpec?: "U-40 專用針筒" | "U-100 專用針筒" | "不適用（口服／外用）" | "皮下輸液套";
  slots: string[];
  sites?: string[];
  askFedBefore?: boolean;
  preventDuplicate: boolean;
}

export interface CareTracker {
  id: string;
  petId: string;
  title: string;
  categoryTag: string;
  description?: string;
  createdAt: string;
  modules: {
    metrics: boolean;
    events: boolean;
    treatment: boolean;
    photos: boolean;
  };
  metricDefs: TrackerMetricDef[];
  treatmentDef?: TrackerTreatmentDef;
  redFlagChecklist: string[];
}

export interface CareTrackerEntry {
  id: string;
  trackerId: string;
  petId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  timestamp: string;
  entryType: "metric" | "event" | "treatment" | "photo";
  // Numeric measurements
  values?: Record<string, number>;
  /** 睡著 or 醒著休息. Only set on resting respiratory measurements. */
  breathState?: "asleep" | "awake_rest";
  contextNote?: string;
  // Event & seizure duration (manual time & duration input primary)
  durationSec?: number;
  recoveryMin?: number;
  cluster24h?: boolean;
  triggerNote?: string;
  // Treatment execution
  treatmentSlot?: string;
  substance?: string;
  dose?: string;
  syringeSpec?: string;
  site?: string;
  fedBefore?: boolean;
  // Photo & general note
  photoRef?: string;
  note?: string;
  recordedBy: string;
}

export interface EduQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  sourceParagraphIndex: number;
  explanation: string;
}

export interface EduArticle {
  id: string;
  title: string;
  category: "術後照顧" | "慢性病居家照護" | "緊急狀況辨識";
  reviewedBy: string;
  readTimeMin: number;
  points: number;
  paragraphs: string[];
  quiz: EduQuizQuestion[];
}

export interface RewardVoucherCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  pointsRequired: number;
  category: "兌換券" | "照護贈品" | "預防保健好禮";
  sponsorNote: string;
}

export interface RedeemedVoucher {
  id: string;
  catalogId: string;
  title: string;
  pointsSpent: number;
  redeemedAt: string;
  voucherCode: string;
  status: "可使用";
}

export interface PointHistoryItem {
  id: string;
  date: string;
  category:
    | "準時回診"
    | "依排程給藥"
    | "提交居家監測"
    | "衛教學習測驗"
    | "延伸：預防保健"
    | "點數兌換申請";
  title: string;
  points: number; // positive for earned, negative for redeemed
  verificationStatus: "院所已核實" | "系統已核實" | "待抽核";
}

export interface JournalArticle {
  pmid: string;
  title: string;
  journal: string;
  pubDate: string;
  authors: string[];
  abstract: string;
  doi?: string;
  pubmedUrl: string;
  pmcUrl?: string;
  isOpenAccess: boolean;
  isClinicalTrial: boolean;
  isConsensus: boolean;
  source: "PubMed" | "Europe PMC";
}
