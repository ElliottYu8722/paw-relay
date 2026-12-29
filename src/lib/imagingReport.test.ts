import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_IMAGING_REPORTS } from "../data/demoData.ts";
import type { ImagingReportRecord } from "../types/pet.ts";
import {
  buildClinicalDemoImagingSvg,
  buildImagingDateFolders,
  decodePortableImagingPackage,
  encodePortableImagingPackage,
  hasImagingOnDate,
  IMAGING_MODALITIES,
  inferImagingModalityFromFile,
  sanitizeImagingReportsForSyncPacket,
} from "./imagingReport.ts";
import { decodeVetSyncPacket, encodeVetSyncPacket } from "./syncPacket.ts";

test("Imaging report folders hide empty days and hide empty modalities (CT / MRI / X光 / 超音波 / 外觀)", () => {
  assert.deepEqual(IMAGING_MODALITIES, ["CT", "MRI", "X光", "超音波", "外觀"]);

  // 1. When a pet has no imaging records at all -> no folders
  assert.deepEqual(buildImagingDateFolders([], "pet-pudding"), []);
  assert.equal(hasImagingOnDate(INITIAL_IMAGING_REPORTS, "pet-pudding", "2026-12-13"), false);

  // 2. Filtering on a date that has no reports ("當天沒有就沒有") -> empty list
  assert.deepEqual(
    buildImagingDateFolders(INITIAL_IMAGING_REPORTS, "pet-pudding", "2026-12-13"),
    []
  );

  // 3. Grouping existing records by date descending, showing ONLY non-empty modalities
  const folders = buildImagingDateFolders(INITIAL_IMAGING_REPORTS, "pet-pudding");
  assert.equal(folders.length, 2);
  assert.equal(folders[0].date, "2026-12-05");
  assert.equal(folders[1].date, "2026-12-01");

  // On 2026-12-05 Pudding only has X光 (2 photos) and 超音波 (1 photo); CT / MRI / 外觀 must NOT show!
  assert.deepEqual(
    folders[0].modalityFolders.map((m) => m.modality),
    ["X光", "超音波"]
  );
  assert.equal(folders[0].totalPhotos, 3);
  assert.equal(folders[0].modalityFolders[0].date, "2026-12-05");
  assert.equal(folders[0].modalityFolders[0].photos[0].photo.title, "胸腔左側躺");
  assert.ok(
    folders[0].modalityFolders[0].photos[0].photo.annotation?.includes(
      "bronchiointerstitial pattern +++"
    )
  );

  // On 2026-12-01 Pudding only has 外觀 (1 photo); CT / MRI / X光 / 超音波 must NOT show!
  assert.deepEqual(
    folders[1].modalityFolders.map((m) => m.modality),
    ["外觀"]
  );
});

test("Vet-created and Owner-created imaging reports on the same date merge cleanly & ignore empty photo records", () => {
  const mixedRecords: ImagingReportRecord[] = [
    {
      id: "rep-vet-1",
      petId: "pet-1",
      date: "2026-12-13",
      modality: "X光",
      createdByRole: "vet",
      clinicName: "桃園毛護動物專科醫院",
      vetName: "王獸醫師",
      sentByVet: true,
      unreadByOwner: true,
      createdAt: "2026-12-13 14:00",
      photos: [
        {
          id: "p1",
          title: "胸腔左側躺",
          annotation: "bronchiointerstitial pattern +++",
          photoRef: "idb://img-local-1",
        },
      ],
    },
    {
      id: "rep-owner-1",
      petId: "pet-1",
      date: "2026-12-13",
      modality: "外觀",
      createdByRole: "owner",
      createdAt: "2026-12-13 16:30",
      photos: [
        {
          id: "p2",
          title: "居家呼吸姿態外觀",
          annotation: "休息時呼吸平穩，無張口呼吸",
          photoRef: "idb://img-local-2",
        },
      ],
    },
    {
      // Record whose photos were all deleted -> must NOT create a ghost CT folder!
      id: "rep-empty-ct",
      petId: "pet-1",
      date: "2026-12-13",
      modality: "CT",
      createdByRole: "vet",
      createdAt: "2026-12-13 15:00",
      photos: [],
    },
  ];

  const folders = buildImagingDateFolders(mixedRecords, "pet-1");
  assert.equal(folders.length, 1);
  assert.equal(folders[0].date, "2026-12-13");
  assert.equal(folders[0].hasVetSent, true);
  assert.equal(folders[0].hasOwnerAdded, true);
  assert.equal(folders[0].hasUnreadFromVet, true);
  assert.deepEqual(
    folders[0].modalityFolders.map((m) => m.modality),
    ["X光", "外觀"]
  );
});

test("Vet -> Owner PAWSYNC1.* packet and PortableImagingPackage round-trip titles & annotations accurately", () => {
  const rawVetRecords: Omit<ImagingReportRecord, "id" | "petId">[] = [
    {
      date: "2026-12-13",
      modality: "X光",
      createdByRole: "vet",
      clinicName: "桃園毛護動物專科醫院",
      vetName: "王獸醫師",
      sentByVet: true,
      unreadByOwner: true,
      createdAt: "2026-12-13 17:30",
      photos: [
        {
          id: "p-sync-1",
          title: "胸腔左側躺",
          annotation: "bronchiointerstitial pattern +++",
          photoRef: "idb://local-only-should-strip",
          remotePhotoId: "relay_abc123",
        },
      ],
    },
  ];

  const sanitized = sanitizeImagingReportsForSyncPacket(rawVetRecords);
  assert.equal(sanitized[0].photos[0].photoRef, "api-photo://relay_abc123");

  const syncCode = encodeVetSyncPacket({
    v: 1,
    kind: "vet_push",
    sentAt: "2026-12-13 17:30",
    clinicName: "桃園毛護動物專科醫院",
    vetName: "王獸醫師",
    clinicCode: "VET-TY24H",
    targetPetName: "布丁",
    targetPetFriendCode: "PAW-PUD301",
    imagingReports: sanitized,
  });

  const decoded = decodeVetSyncPacket(syncCode);
  assert.ok(decoded?.imagingReports);
  assert.equal(decoded.imagingReports.length, 1);
  assert.equal(decoded.imagingReports[0].modality, "X光");
  assert.equal(decoded.imagingReports[0].photos[0].title, "胸腔左側躺");
  assert.equal(decoded.imagingReports[0].photos[0].annotation, "bronchiointerstitial pattern +++");
  assert.equal(decoded.imagingReports[0].photos[0].photoRef, "api-photo://relay_abc123");

  // Full high-res portable package (.pawimg.json) round-trip
  const demoSvg = buildClinicalDemoImagingSvg("thorax_xray");
  const jsonPkg = encodePortableImagingPackage({
    schema: "pawrelay_imaging_package_v1",
    exportedAt: "2026-12-13T17:35:00Z",
    clinicName: "桃園毛護動物專科醫院",
    vetName: "王獸醫師",
    targetPetName: "布丁",
    targetPetFriendCode: "PAW-PUD301",
    reports: [
      {
        date: "2026-12-13",
        modality: "X光",
        createdByRole: "vet",
        clinicName: "桃園毛護動物專科醫院",
        vetName: "王獸醫師",
        sentByVet: true,
        createdAt: "2026-12-13 17:35",
        photos: [
          {
            id: "p-pkg-1",
            title: "胸腔左側躺",
            annotation: "bronchiointerstitial pattern +++",
            imageDataUrl: demoSvg,
          },
        ],
      },
    ],
  });

  const parsedPkg = decodePortableImagingPackage(jsonPkg);
  assert.ok(parsedPkg);
  assert.equal(parsedPkg.reports[0].modality, "X光");
  assert.equal(parsedPkg.reports[0].photos[0].title, "胸腔左側躺");
  assert.equal(parsedPkg.reports[0].photos[0].annotation, "bronchiointerstitial pattern +++");
  assert.equal(parsedPkg.reports[0].photos[0].imageDataUrl, demoSvg);
});

test("inferImagingModalityFromFile auto-detects ultrasound, CT, MRI, X-ray, and appearance files", () => {
  // Exact demo ultrasound filename must resolve to 超音波 instead of default X光
  assert.deepEqual(
    inferImagingModalityFromFile("feline_thoracic_ultrasound.png", "image/png", "X光"),
    { modality: "超音波", autoDetected: true, reason: "依檔名自動辨識為超音波" }
  );
  assert.equal(
    inferImagingModalityFromFile("胸腔超音波檢查_01.jpg", "image/jpeg", "X光").modality,
    "超音波"
  );
  assert.equal(
    inferImagingModalityFromFile("TFAST_cardiac_echo.png", "image/png", "X光").modality,
    "超音波"
  );
  assert.equal(
    inferImagingModalityFromFile("clip_001.mp4", "video/mp4", "X光").modality,
    "超音波"
  );
  assert.equal(
    inferImagingModalityFromFile("brain_MRI_T2W.png", "image/png", "X光").modality,
    "MRI"
  );
  assert.equal(
    inferImagingModalityFromFile("thorax_CT_axial.jpg", "image/jpeg", "X光").modality,
    "CT"
  );
  // Word "cat" must NOT falsely match "ct"
  assert.deepEqual(
    inferImagingModalityFromFile("cat_IMG_2026.jpg", "image/jpeg", "X光"),
    { modality: "X光", autoDetected: false }
  );
  assert.equal(
    inferImagingModalityFromFile("cornea_wound_OD.jpg", "image/jpeg", "X光").modality,
    "外觀"
  );
  assert.equal(
    inferImagingModalityFromFile("lateral_chest_xray.jpg", "image/jpeg", "超音波").modality,
    "X光"
  );
});
