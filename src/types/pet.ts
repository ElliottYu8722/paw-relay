export type Species = "cat" | "dog";

export type TriageLevel = "red" | "amber" | "green";

export type FamilyRole = "admin" | "caregiver" | "viewer";

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  role: FamilyRole;
  avatarColor: string;
}

export interface PetProfile {
  id: string;
  name: string;
  species: Species;
  breed: string;
  ageYears: number;
  weightKg: number;
  neutered: boolean;
  sex: "male" | "female";
  avatarEmoji: string;
  chronicConditions: string[];
  allergies: string[];
  highRiskFactors: string[];
  primaryClinic: string;
  vetGlucoseTarget?: { low: number; high: number };
  vetBpTargetMax?: number;
}

export interface TriageQuestion {
  id: string;
  question: string;
  options: { label: string; value: string; riskWeight: number }[];
}

export interface ClinicRoutingOption {
  id: string;
  name: string;
  district: string;
  distanceKm: number;
  is24h: boolean;
  singleVetNightShift: boolean;
  capabilities: string[];
  phone: string;
  note: string;
}

export interface SoapHandover {
  id: string;
  petId: string;
  createdAt: string;
  level: TriageLevel;
  actionTitle: string;
  actionSummary: string;
  chiefComplaintTimeline: string;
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
}

export interface DiaryMessage {
  id: string;
  senderName: string;
  senderRole: "owner" | "vet" | "assistant";
  content: string;
  timestamp: string;
}

export interface DiaryEntry {
  id: string;
  petId: string;
  date: string; // YYYY-MM-DD (local)
  mood: "良好" | "偏低" | "焦躁" | "虛弱";
  appetite: "正常" | "減少" | "拒食";
  waterIntake: "正常" | "增加" | "減少";
  elimination: string;
  summary: string;
  tags: string[];
  photoDataUrl?: string;
  photoCaption?: string;
  photoTone?: string;
  linkedHandoverId?: string;
  messages: DiaryMessage[];
}

export interface BloodMetricValue {
  code: string;
  name: string;
  value: number;
  unit: string;
  refLow: number;
  refHigh: number;
  method?: string;
}

export interface BloodTestReport {
  id: string;
  petId: string;
  date: string;
  labName: string;
  sourceType: "PDF" | "拍照OCR" | "院所匯入" | "手動建檔";
  verifiedBy: string;
  photoDataUrl?: string;
  metrics: BloodMetricValue[];
}

export interface ClinicVisit {
  id: string;
  petId: string;
  date: string;
  clinicName: string;
  vetName: string;
  chiefComplaint: string;
  clinicalNotes: string;
  careInstructions: string;
  nextFollowUpDate?: string;
  attachments: string[];
  authorizedForEmergency: boolean;
}

export interface DoseLog {
  id: string;
  slotLabel: string;
  date: string;
  takenAt: string;
  takenBy: string;
  status: "given" | "missed";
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

export interface GlucoseReading {
  id: string;
  petId: string;
  timestamp: string;
  timeLabel: string;
  valueMgDl: number;
  relativeToMeal: "餐前" | "注射後 2h" | "注射後 4h" | "注射後 6h" | "注射後 8h" | "睡前";
  source: "手持血糖機" | "連續血糖監測 (CGM)" | "院所血檢";
  loggedBy: string;
}

export interface InsulinRecord {
  id: string;
  petId: string;
  date: string;
  slotLabel: string;
  insulinName: string;
  concentration: string;
  syringeType: string;
  doseUnits: string;
  site: "左肩胛" | "右肩胛" | "左側腹" | "右側腹";
  fedBefore: boolean;
  givenBy: string;
  givenAt: string;
}

export interface BloodPressureRecord {
  id: string;
  petId: string;
  date: string;
  systolicMmHg: number;
  method: "都卜勒 (Doppler)" | "示波法 (Oscillometric)";
  cuffSize: string;
  limb: string;
  stressLevel: "放鬆" | "輕微緊張" | "高度緊張";
  location: "居家" | "院所";
  fundusNote?: string;
}

export interface SeizureRecord {
  id: string;
  petId: string;
  timestamp: string;
  date: string;
  durationSec: number;
  observation: string;
  cluster24h: boolean;
  postIctalRecoveryMin: number;
  possibleTrigger: string;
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

export interface PointHistoryItem {
  id: string;
  date: string;
  category: "準時回診" | "依排程給藥" | "提交居家監測" | "衛教學習測驗" | "延伸：預防保健";
  title: string;
  points: number;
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
