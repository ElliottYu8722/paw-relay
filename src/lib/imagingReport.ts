import type {
  ImagingModality,
  ImagingPhotoItem,
  ImagingReportRecord,
} from "../types/pet.ts";

export const IMAGING_MODALITIES: readonly ImagingModality[] = [
  "CT",
  "MRI",
  "X光",
  "超音波",
  "外觀",
] as const;

export interface ModalityPresetMeta {
  modality: ImagingModality;
  shortDesc: string;
  darkViewerFrame: boolean;
  badgeClass: string;
  titlePresets: string[];
  annotationPresets: string[];
  titlePlaceholder: string;
  annotationPlaceholder: string;
}

export const IMAGING_MODALITY_META: Record<ImagingModality, ModalityPresetMeta> = {
  CT: {
    modality: "CT",
    shortDesc: "電腦斷層掃描（橫斷／冠狀／3D 重建）",
    darkViewerFrame: true,
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    titlePresets: [
      "胸腔橫斷面（肺窗）",
      "胸腔軟組織窗",
      "腹腔動脈期切面",
      "頭顱／鼻腔橫斷面",
      "脊椎 3D 重建",
    ],
    annotationPresets: [
      "ground-glass attenuation ++, no pulmonary nodule",
      "homogeneous parenchymal enhancement, no mass lesion",
      "mild regional lymphadenopathy +",
    ],
    titlePlaceholder: "例：胸腔橫斷面（肺窗）",
    annotationPlaceholder: "例：ground-glass attenuation ++, no pleural effusion",
  },
  MRI: {
    modality: "MRI",
    shortDesc: "磁振造影（腦部／脊椎神經 T1W・T2W・FLAIR）",
    darkViewerFrame: true,
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
    titlePresets: [
      "腦部 T2W 矢狀切面",
      "腦部 T1W+C 橫斷面",
      "頸椎 T2W 矢狀切面",
      "胸腰椎 T2W 矢狀切面",
      "腰薦椎橫斷面",
    ],
    annotationPresets: [
      "T2 hyperintensity at T13-L1 intervertebral disc, mild spinal cord compression +",
      "symmetric lateral ventricles, no space-occupying lesion",
      "focal meningeal contrast enhancement +",
    ],
    titlePlaceholder: "例：腦部 T2W 矢狀切面",
    annotationPlaceholder: "例：symmetric lateral ventricles, no parenchymal hyperintensity",
  },
  "X光": {
    modality: "X光",
    shortDesc: "數位放射線攝影（胸腔／腹腔／骨骼正側躺）",
    darkViewerFrame: true,
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    titlePresets: [
      "胸腔左側躺",
      "胸腔右側躺",
      "胸腔正躺 (VD)",
      "胸腔趴躺 (DV)",
      "腹腔右側躺",
      "腹腔正躺 (VD)",
      "骨盆／後肢正側位",
    ],
    annotationPresets: [
      "bronchiointerstitial pattern +++",
      "alveolar pattern ++, air bronchogram present",
      "VHS within normal limits, no pleural effusion",
      "no radiopaque uroliths identified",
    ],
    titlePlaceholder: "例：胸腔左側躺",
    annotationPlaceholder: "例：bronchiointerstitial pattern +++",
  },
  "超音波": {
    modality: "超音波",
    shortDesc: "胸腹腔／心臟超音波切面與都卜勒量測",
    darkViewerFrame: true,
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    titlePresets: [
      "左腎縱切面",
      "右腎縱切面",
      "膀胱縱切面",
      "肝膽切面",
      "胰臟／十二指腸區",
      "心臟右胸骨旁長軸",
    ],
    annotationPresets: [
      "mildly increased renal cortical echogenicity +, CMD preserved",
      "suspended echogenic sediment ++, bladder wall 2.1 mm",
      "LA:Ao 1.35, normal left ventricular contractility",
    ],
    titlePlaceholder: "例：左腎縱切面／膀胱縱切面",
    annotationPlaceholder: "例：mildly increased cortical echogenicity +, CMD preserved",
  },
  "外觀": {
    modality: "外觀",
    shortDesc: "體表病灶／眼科／齒科／術後傷口臨床照",
    darkViewerFrame: false,
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
    titlePresets: [
      "右眼角膜正面近拍",
      "左眼正面近拍",
      "術後傷口外觀",
      "皮膚病灶近拍",
      "口腔／牙齦黏膜外觀",
      "步態／站姿外觀",
    ],
    annotationPresets: [
      "epithelial healing 80%, mild perilimbal hyperemia +",
      "incision dry and intact, no purulent discharge",
      "erythematous alopecia patch 1.5 × 1.2 cm",
    ],
    titlePlaceholder: "例：右眼角膜正面近拍／術後傷口外觀",
    annotationPlaceholder: "例：incision clean and dry, mild erythema +",
  },
};

export function isValidImagingModality(val: unknown): val is ImagingModality {
  return typeof val === "string" && (IMAGING_MODALITIES as readonly string[]).includes(val);
}

export interface InferredModalityResult {
  modality: ImagingModality;
  autoDetected: boolean;
  reason?: string;
}

/**
 * Infer imaging modality from filename and MIME type so ultrasound images/videos
 * (e.g. `feline_thoracic_ultrasound.png`) never silently save under the default `X光` folder.
 */
export function inferImagingModalityFromFile(
  fileName: string,
  mimeType = "",
  fallback: ImagingModality = "X光"
): InferredModalityResult {
  const cleanName = (fileName || "").trim();
  const stem = cleanName.replace(/\.[^.]+$/, "");
  const lower = stem.toLowerCase();
  const isVideo =
    mimeType.toLowerCase().startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(cleanName);

  // 1. Ultrasound keywords (highest priority for common thoracic/abdominal/cardiac US files)
  if (
    /超音波|心超|腹超|胸超|腎超|膀胱超|都卜勒/.test(stem) ||
    /ultrasound|sonogram|sonography|echocardiogram|doppler|tfast|afast|vetblue/.test(lower) ||
    /(?:^|[\s._\-()0-9])(us|usg|echo|bmode|b[-_]?mode)(?:[\s._\-()0-9]|$)/.test(lower)
  ) {
    return { modality: "超音波", autoDetected: true, reason: "依檔名自動辨識為超音波" };
  }

  // 2. MRI keywords
  if (
    /磁振|核磁/.test(stem) ||
    /mri/.test(lower) ||
    /(?:^|[\s._\-()0-9])(mr|flair|t1w|t2w|dwi|stir)(?:[\s._\-()0-9]|$)/.test(lower)
  ) {
    return { modality: "MRI", autoDetected: true, reason: "依檔名自動辨識為 MRI" };
  }

  // 3. CT keywords (token-bounded so `cat` never falsely matches `ct`)
  if (
    /電腦斷層|斷層掃描/.test(stem) ||
    /(?:^|[\s._\-()0-9])(ct|cta|hrct|cbct|helical)(?:[\s._\-()0-9]|$)/.test(lower)
  ) {
    return { modality: "CT", autoDetected: true, reason: "依檔名自動辨識為 CT" };
  }

  // 4. X-ray / Radiograph keywords
  if (
    /[xｘ]光|放射線|胸片|腹片/i.test(stem) ||
    /x[-_ ]?ray|radiograph/.test(lower) ||
    /(?:^|[\s._\-()0-9])(xray|xr|cxr|vxr|dr|cr)(?:[\s._\-()0-9]|$)/.test(lower)
  ) {
    return { modality: "X光", autoDetected: true, reason: "依檔名自動辨識為 X 光" };
  }

  // 5. Clinical gross / appearance keywords
  if (
    /外觀|傷口|皮膚|紅腫|眼睛|角膜|牙齦|口腔|嘔吐|便便|糞便|步態/.test(stem) ||
    /(?:^|[\s._\-()0-9])(wound|skin|gross|cornea|lesion|eye|oral|gum|stool|fecal|vomit|gait|rash|incision|appearance)(?:[\s._\-()0-9]|$)/.test(
      lower
    )
  ) {
    return { modality: "外觀", autoDetected: true, reason: "依檔名自動辨識為外觀照" };
  }

  // 6. Clinical video defaults to ultrasound when filename has no other modality hint
  if (isVideo) {
    return { modality: "超音波", autoDetected: true, reason: "動態影片預設歸類為超音波" };
  }

  return { modality: fallback, autoDetected: false };
}

export interface FlattenedImagingPhoto {
  reportId: string;
  photo: ImagingPhotoItem;
  date: string;
  modality: ImagingModality;
  createdByRole: "vet" | "owner";
  clinicName?: string;
  vetName?: string;
  sentByVet?: boolean;
  unreadByOwner?: boolean;
}

export interface ImagingModalityFolder {
  /** Unique composite key `${date}::${modality}` */
  key: string;
  date: string;
  modality: ImagingModality;
  photos: FlattenedImagingPhoto[];
  hasUnreadFromVet: boolean;
}

export interface ImagingDateFolder {
  date: string;
  totalPhotos: number;
  /**
   * Contains ONLY modalities among CT / MRI / X光 / 超音波 / 外觀 that have >= 1 photo on this date.
   * Empty modalities are strictly omitted ("有的話才顯示 沒有就不顯示").
   */
  modalityFolders: ImagingModalityFolder[];
  hasUnreadFromVet: boolean;
  clinics: string[];
  hasVetSent: boolean;
  hasOwnerAdded: boolean;
}

/**
 * Pure folder grouping engine:
 * 1. Only dates with >= 1 photo produce an `ImagingDateFolder` ("當天沒有就沒有 / 如果有的話就按照日期開資料夾").
 * 2. Inside each date folder, modalities are ordered `CT -> MRI -> X光 -> 超音波 -> 外觀`,
 *    and ONLY non-empty modalities are returned ("有的話才顯示 沒有就不顯示").
 */
export function buildImagingDateFolders(
  records: ImagingReportRecord[],
  petId: string,
  filterDate?: string
): ImagingDateFolder[] {
  const cleanFilterDate = filterDate?.trim();
  const petRecords = records.filter(
    (r) =>
      r.petId === petId &&
      Boolean(r.date) &&
      isValidImagingModality(r.modality) &&
      Array.isArray(r.photos) &&
      r.photos.length > 0 &&
      (!cleanFilterDate || r.date === cleanFilterDate)
  );

  if (petRecords.length === 0) return [];

  const byDate = new Map<string, ImagingReportRecord[]>();
  for (const rec of petRecords) {
    const bucket = byDate.get(rec.date);
    if (bucket) bucket.push(rec);
    else byDate.set(rec.date, [rec]);
  }

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));
  const result: ImagingDateFolder[] = [];

  for (const date of sortedDates) {
    const dayRecords = byDate.get(date) || [];
    const modalityFolders: ImagingModalityFolder[] = [];
    const clinicSet = new Set<string>();
    let hasVetSent = false;
    let hasOwnerAdded = false;

    for (const mod of IMAGING_MODALITIES) {
      const photos: FlattenedImagingPhoto[] = [];
      let modUnread = false;

      for (const rec of dayRecords) {
        if (rec.modality !== mod) continue;
        if (rec.clinicName?.trim()) clinicSet.add(rec.clinicName.trim());
        if (rec.sentByVet || rec.createdByRole === "vet") hasVetSent = true;
        if (rec.createdByRole === "owner" && !rec.sentByVet) hasOwnerAdded = true;
        if (rec.unreadByOwner) modUnread = true;

        for (const p of rec.photos) {
          photos.push({
            reportId: rec.id,
            photo: p,
            date: rec.date,
            modality: rec.modality,
            createdByRole: rec.createdByRole,
            clinicName: rec.clinicName,
            vetName: rec.vetName,
            sentByVet: rec.sentByVet,
            unreadByOwner: rec.unreadByOwner,
          });
        }
      }

      if (photos.length > 0) {
        modalityFolders.push({
          key: `${date}::${mod}`,
          date,
          modality: mod,
          photos,
          hasUnreadFromVet: modUnread,
        });
      }
    }

    if (modalityFolders.length > 0) {
      const totalPhotos = modalityFolders.reduce((acc, m) => acc + m.photos.length, 0);
      result.push({
        date,
        totalPhotos,
        modalityFolders,
        hasUnreadFromVet: modalityFolders.some((m) => m.hasUnreadFromVet),
        clinics: Array.from(clinicSet),
        hasVetSent,
        hasOwnerAdded,
      });
    }
  }

  return result;
}

export function hasImagingOnDate(
  records: ImagingReportRecord[],
  petId: string,
  date: string
): boolean {
  return records.some(
    (r) =>
      r.petId === petId &&
      r.date === date &&
      Array.isArray(r.photos) &&
      r.photos.length > 0
  );
}

/**
 * Prepare imaging report records for compact `PAWSYNC1.*` QR / URL packets:
 * Strips browser-local `idb://` keys (replacing with `api-photo://<remotePhotoId>` if uploaded to server relay)
 * while keeping compact SVG demo illustrations or remote references intact.
 */
export function sanitizeImagingReportsForSyncPacket(
  records: Omit<ImagingReportRecord, "id" | "petId">[]
): Omit<ImagingReportRecord, "id" | "petId">[] {
  return records
    .filter((r) => r.photos.length > 0)
    .map((r) => ({
      ...r,
      photos: r.photos.map((p) => {
        let portableRef: string | undefined;
        if (p.remotePhotoId) {
          portableRef = `api-photo://${p.remotePhotoId}`;
        } else if (
          p.photoRef &&
          !p.photoRef.startsWith("idb://") &&
          p.photoRef.length <= 2400
        ) {
          portableRef = p.photoRef;
        }
        return {
          id: p.id,
          title: p.title,
          annotation: p.annotation,
          remotePhotoId: p.remotePhotoId,
          photoRef: portableRef,
          createdAt: p.createdAt,
        };
      }),
    }));
}

export interface PortableImagingBundleItem {
  date: string;
  modality: ImagingModality;
  createdByRole: "vet" | "owner";
  clinicName?: string;
  vetName?: string;
  sentByVet?: boolean;
  createdAt: string;
  photos: {
    id: string;
    title: string;
    annotation?: string;
    /** Full resolved data:image/... URL so separate offline phones receive 100% original clarity */
    imageDataUrl?: string;
    remotePhotoId?: string;
    createdAt?: string;
  }[];
}

export interface PortableImagingPackage {
  schema: "pawrelay_imaging_package_v1";
  exportedAt: string;
  clinicName?: string;
  vetName?: string;
  targetPetName?: string;
  targetPetFriendCode?: string;
  reports: PortableImagingBundleItem[];
}

export function encodePortableImagingPackage(pkg: PortableImagingPackage): string {
  return JSON.stringify(pkg, null, 2);
}

export function decodePortableImagingPackage(raw: string): PortableImagingPackage | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PortableImagingPackage>;
    if (
      !parsed ||
      parsed.schema !== "pawrelay_imaging_package_v1" ||
      !Array.isArray(parsed.reports)
    ) {
      return null;
    }
    const validReports = parsed.reports.filter(
      (r) =>
        Boolean(r?.date) &&
        isValidImagingModality(r?.modality) &&
        Array.isArray(r?.photos) &&
        r.photos.length > 0
    );
    if (validReports.length === 0) return null;
    return {
      schema: "pawrelay_imaging_package_v1",
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      clinicName: parsed.clinicName,
      vetName: parsed.vetName,
      targetPetName: parsed.targetPetName,
      targetPetFriendCode: parsed.targetPetFriendCode,
      reports: validReports,
    };
  } catch {
    return null;
  }
}

export type DemoImagingPresetKind =
  | "thorax_xray"
  | "abdomen_xray"
  | "bladder_ultrasound"
  | "renal_ultrasound"
  | "abdomen_ct"
  | "brain_mri"
  | "cornea_gross";

/**
 * Generates crisp, self-contained clinical schematic SVGs (`data:image/svg+xml;utf8,...`)
 * for Demo Sandbox & 1-click Vet workflow testing.
 */
export function buildClinicalDemoImagingSvg(kind: DemoImagingPresetKind): string {
  const encodeSvg = (svg: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, " ").trim())}`;

  switch (kind) {
    case "thorax_xray":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <defs>
            <radialGradient id="lungField" cx="48%" cy="50%" r="48%">
              <stop offset="0%" stop-color="#1e293b"/>
              <stop offset="70%" stop-color="#0f172a"/>
              <stop offset="100%" stop-color="#020617"/>
            </radialGradient>
            <radialGradient id="heartSil" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#e2e8f0" stop-opacity="0.88"/>
              <stop offset="100%" stop-color="#94a3b8" stop-opacity="0.3"/>
            </radialGradient>
          </defs>
          <rect width="480" height="320" fill="#020617"/>
          <rect x="12" y="12" width="456" height="296" rx="10" fill="none" stroke="#334155" stroke-width="1.5"/>
          <text x="26" y="36" fill="#38bdf8" font-family="monospace" font-size="13" font-weight="bold">L · LEFT LATERAL THORAX</text>
          <text x="352" y="36" fill="#64748b" font-family="monospace" font-size="11">kVp 62 · mAs 3.2</text>
          <!-- Spine & sternebrae -->
          <path d="M 55 78 Q 220 64 415 86" fill="none" stroke="#cbd5e1" stroke-width="9" stroke-dasharray="18 5" opacity="0.78"/>
          <path d="M 110 238 Q 215 250 325 236" fill="none" stroke="#cbd5e1" stroke-width="6" stroke-dasharray="14 6" opacity="0.65"/>
          <!-- Lung field -->
          <ellipse cx="235" cy="158" rx="145" ry="76" fill="url(#lungField)" stroke="#475569" stroke-width="1"/>
          <!-- Trachea & carina -->
          <path d="M 62 126 Q 145 130 208 142" fill="none" stroke="#020617" stroke-width="11"/>
          <path d="M 62 126 Q 145 130 208 142" fill="none" stroke="#94a3b8" stroke-width="1.5" opacity="0.6"/>
          <!-- Bronchiointerstitial markings +++ -->
          <g stroke="#cbd5e1" stroke-opacity="0.48" fill="none">
            <path d="M 208 142 L 265 118 M 242 128 L 288 112 M 242 128 L 292 135" stroke-width="2.2"/>
            <path d="M 208 142 L 285 156 M 248 150 L 315 148 M 256 153 L 318 172" stroke-width="2.2"/>
            <path d="M 208 142 L 254 184 M 234 168 L 282 195" stroke-width="1.8"/>
            <circle cx="256" cy="136" r="4.5" stroke-width="1.8"/>
            <circle cx="278" cy="154" r="4" stroke-width="1.8"/>
            <circle cx="242" cy="164" r="3.5" stroke-width="1.6"/>
            <circle cx="296" cy="138" r="3.8" stroke-width="1.6"/>
            <circle cx="310" cy="162" r="3.5" stroke-width="1.5"/>
          </g>
          <!-- Cardiac silhouette -->
          <ellipse cx="196" cy="186" rx="42" ry="50" transform="rotate(-18 196 186)" fill="url(#heartSil)"/>
          <!-- Diaphragm -->
          <path d="M 318 82 Q 290 165 322 242" fill="none" stroke="#e2e8f0" stroke-width="3" opacity="0.72"/>
          <!-- Ribs -->
          <g stroke="#e2e8f0" stroke-width="2.2" stroke-opacity="0.42" fill="none">
            <path d="M 135 74 Q 128 158 142 238"/>
            <path d="M 165 72 Q 158 160 172 242"/>
            <path d="M 195 71 Q 190 162 204 244"/>
            <path d="M 225 71 Q 222 162 236 244"/>
            <path d="M 255 73 Q 254 162 268 242"/>
            <path d="M 285 76 Q 286 160 298 238"/>
            <path d="M 315 80 Q 316 158 324 232"/>
          </g>
          <text x="26" y="292" fill="#94a3b8" font-family="monospace" font-size="11">PAWRELAY PACS · DR THORACIC VIEW</text>
        </svg>
      `);

    case "abdomen_xray":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#020617"/>
          <rect x="12" y="12" width="456" height="296" rx="10" fill="none" stroke="#334155" stroke-width="1.5"/>
          <text x="26" y="36" fill="#38bdf8" font-family="monospace" font-size="13" font-weight="bold">R · RIGHT LATERAL ABDOMEN</text>
          <path d="M 45 76 Q 240 66 430 82" fill="none" stroke="#cbd5e1" stroke-width="10" stroke-dasharray="20 5" opacity="0.8"/>
          <!-- Diaphragm & Liver -->
          <path d="M 118 76 Q 145 162 114 244" fill="none" stroke="#e2e8f0" stroke-width="3" opacity="0.7"/>
          <path d="M 118 82 Q 178 145 152 235 L 116 238 Z" fill="#cbd5e1" opacity="0.32"/>
          <!-- Kidneys -->
          <ellipse cx="228" cy="116" rx="26" ry="16" fill="#cbd5e1" opacity="0.38"/>
          <ellipse cx="252" cy="124" rx="26" ry="16" fill="#cbd5e1" opacity="0.34"/>
          <!-- Intestinal loops -->
          <path d="M 176 166 Q 210 146 236 172 T 292 168" fill="none" stroke="#64748b" stroke-width="12" stroke-linecap="round" opacity="0.45"/>
          <!-- Distended urinary bladder -->
          <ellipse cx="348" cy="196" rx="48" ry="36" fill="#e2e8f0" opacity="0.58" stroke="#94a3b8" stroke-width="1.5"/>
          <text x="312" y="200" fill="#0f172a" font-family="monospace" font-size="10" font-weight="bold">BLADDER</text>
          <text x="26" y="292" fill="#94a3b8" font-family="monospace" font-size="11">PAWRELAY PACS · DR ABDOMINAL VIEW</text>
        </svg>
      `);

    case "bladder_ultrasound":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#020617"/>
          <text x="24" y="32" fill="#2dd4bf" font-family="monospace" font-size="12" font-weight="bold">US · URINARY BLADDER SAG · 10MHz</text>
          <text x="372" y="32" fill="#64748b" font-family="monospace" font-size="11">MI 0.7 · 5.0cm</text>
          <!-- Sector fan -->
          <path d="M 215 48 L 68 278 Q 240 306 412 278 L 265 48 Z" fill="#1e293b" stroke="#475569" stroke-width="1.2"/>
          <!-- Anechoic bladder lumen -->
          <ellipse cx="240" cy="182" rx="98" ry="62" fill="#020617" stroke="#cbd5e1" stroke-width="3.2"/>
          <!-- Suspended echogenic sediment -->
          <path d="M 156 206 Q 240 196 324 208 Q 296 238 240 240 Q 184 238 156 206 Z" fill="#94a3b8" opacity="0.52"/>
          <g fill="#e2e8f0" opacity="0.75">
            <circle cx="206" cy="192" r="1.8"/><circle cx="228" cy="186" r="2.1"/><circle cx="254" cy="194" r="1.7"/>
            <circle cx="272" cy="188" r="2.0"/><circle cx="238" cy="202" r="2.2"/><circle cx="218" cy="208" r="1.9"/>
          </g>
          <!-- Caliper measurement -->
          <line x1="240" y1="118" x2="240" y2="124" stroke="#facc15" stroke-width="2"/>
          <text x="248" y="124" fill="#facc15" font-family="monospace" font-size="10">+ Wall 2.1mm</text>
          <text x="24" y="298" fill="#94a3b8" font-family="monospace" font-size="11">B-MODE · GAIN 58% · DR 66dB</text>
        </svg>
      `);

    case "renal_ultrasound":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#020617"/>
          <text x="24" y="32" fill="#2dd4bf" font-family="monospace" font-size="12" font-weight="bold">US · LEFT KIDNEY SAGITTAL · 12MHz</text>
          <path d="M 215 48 L 68 278 Q 240 306 412 278 L 265 48 Z" fill="#1e293b" stroke="#475569" stroke-width="1.2"/>
          <!-- Bean-shaped renal cortex -->
          <path d="M 148 182 C 146 132, 206 118, 240 132 C 274 118, 334 132, 332 182 C 330 228, 276 238, 240 222 C 204 238, 150 228, 148 182 Z" fill="#94a3b8" opacity="0.58" stroke="#e2e8f0" stroke-width="2"/>
          <!-- Hypoechoic medulla & pelvis -->
          <ellipse cx="204" cy="178" rx="24" ry="18" fill="#0f172a" opacity="0.78"/>
          <ellipse cx="276" cy="178" rx="24" ry="18" fill="#0f172a" opacity="0.78"/>
          <path d="M 214 192 Q 240 176 266 192" fill="none" stroke="#f8fafc" stroke-width="3" opacity="0.8"/>
          <!-- Length caliper -->
          <line x1="148" y1="182" x2="332" y2="182" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="4 4"/>
          <text x="152" y="256" fill="#38bdf8" font-family="monospace" font-size="11">+ D1: 3.62 cm (Left Kidney)</text>
        </svg>
      `);

    case "abdomen_ct":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#020617"/>
          <text x="24" y="32" fill="#818cf8" font-family="monospace" font-size="12" font-weight="bold">CT · ABDOMEN CONTRAST AXIAL · WL 50 WW 350</text>
          <circle cx="240" cy="168" r="108" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
          <ellipse cx="240" cy="170" rx="88" ry="70" fill="#1e293b" stroke="#cbd5e1" stroke-width="2" stroke-opacity="0.5"/>
          <!-- Vertebral body dorsal -->
          <circle cx="240" cy="112" r="14" fill="#f8fafc" opacity="0.9"/>
          <circle cx="240" cy="112" r="5" fill="#1e293b"/>
          <!-- Aorta & CVC contrast -->
          <circle cx="232" cy="134" r="5" fill="#f8fafc"/>
          <circle cx="248" cy="136" r="6" fill="#e2e8f0" opacity="0.85"/>
          <!-- Liver & Pancreas & Spleen -->
          <path d="M 164 148 Q 200 132 224 166 Q 204 206 168 188 Z" fill="#94a3b8" opacity="0.68"/>
          <path d="M 248 156 Q 282 148 302 174 Q 282 194 250 180 Z" fill="#cbd5e1" opacity="0.62"/>
          <text x="24" y="298" fill="#94a3b8" font-family="monospace" font-size="11">SLICE 1.0mm · HELICAL POST-CONTRAST</text>
        </svg>
      `);

    case "brain_mri":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#020617"/>
          <text x="24" y="32" fill="#c084fc" font-family="monospace" font-size="12" font-weight="bold">MRI · BRAIN T2W SAGITTAL · 1.5T</text>
          <text x="348" y="32" fill="#64748b" font-family="monospace" font-size="11">TR 4200 · TE 102</text>
          <!-- Cranial vault & nasal profile -->
          <path d="M 78 192 Q 124 176 154 134 Q 206 88 286 102 Q 346 116 372 162 L 424 182 L 418 214 Q 348 206 306 206 Q 226 226 144 218 Z" fill="#1e293b" stroke="#94a3b8" stroke-width="2"/>
          <!-- Cerebral cortex & gyri -->
          <path d="M 168 156 C 174 114, 248 102, 286 124 C 304 136, 302 168, 272 176 C 232 184, 174 182, 168 156 Z" fill="#94a3b8" opacity="0.68"/>
          <!-- Hyperintense CSF in lateral ventricle (T2 bright) -->
          <path d="M 206 146 Q 238 134 264 148 Q 240 156 206 146 Z" fill="#f8fafc" opacity="0.92"/>
          <!-- Cerebellum arbor vitae -->
          <circle cx="312" cy="154" r="24" fill="#cbd5e1" opacity="0.62"/>
          <path d="M 298 154 L 326 154 M 312 140 L 312 168 M 302 144 L 322 164" stroke="#0f172a" stroke-width="1.6"/>
          <!-- Brainstem & cervical cord -->
          <path d="M 262 176 Q 326 184 412 194" fill="none" stroke="#94a3b8" stroke-width="12" stroke-linecap="round" opacity="0.7"/>
          <text x="24" y="298" fill="#94a3b8" font-family="monospace" font-size="11">T2-WEIGHTED FSE · MIDLINE SAGITTAL</text>
        </svg>
      `);

    case "cornea_gross":
      return encodeSvg(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">
          <rect width="480" height="320" fill="#1c1917"/>
          <ellipse cx="240" cy="160" rx="165" ry="112" fill="#44403c"/>
          <!-- Eyelids & sclera -->
          <path d="M 96 160 Q 240 64 384 160 Q 240 256 96 160 Z" fill="#fef2f2" stroke="#292524" stroke-width="6"/>
          <!-- Golden feline iris -->
          <circle cx="240" cy="160" r="76" fill="#d97706" stroke="#78350f" stroke-width="4"/>
          <circle cx="240" cy="160" r="68" fill="#f59e0b" opacity="0.75"/>
          <!-- Vertical slit pupil -->
          <ellipse cx="240" cy="160" rx="16" ry="54" fill="#09090b"/>
          <!-- Healing superficial corneal defect outline -->
          <ellipse cx="276" cy="146" rx="18" ry="12" fill="none" stroke="#4ade80" stroke-width="2" stroke-dasharray="4 3"/>
          <!-- Corneal specular reflex -->
          <circle cx="212" cy="130" r="10" fill="#ffffff" opacity="0.88"/>
          <circle cx="226" cy="142" r="4" fill="#ffffff" opacity="0.65"/>
          <text x="22" y="296" fill="#e7e5e4" font-family="monospace" font-size="11">MACRO PHOTO · OD CORNEA FOLLOW-UP</text>
        </svg>
      `);
  }
}
