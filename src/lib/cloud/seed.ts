import type { Clinic, CloudSnapshot, VetLookup } from "./types.ts";

function iso(now: number, ageMs: number): string {
  return new Date(now - ageMs).toISOString();
}

const MIN = 60 * 1000;

/** Taiwan demo clinics. Two vets share 桃園 24H so patient lists can be isolated per doctor. */
export function seedSnapshot(now: number): CloudSnapshot {
  const clinics: Clinic[] = [
    {
      id: "clinic-ty-24h",
      name: "桃園 24H 急診動物醫院",
      phone: "03-000-0124",
      district: "桃園區",
      erStatus: "available",
      oxygenCage: true,
      erSurgery: true,
      icuWard: true,
      erStatusUpdatedAt: iso(now, 8 * MIN),
      erStatusUpdatedBy: "急診櫃台",
    },
    {
      id: "clinic-zl-care",
      name: "中壢慈愛動物醫院",
      phone: "03-000-0288",
      district: "中壢區",
      erStatus: "busy",
      oxygenCage: true,
      erSurgery: false,
      icuWard: true,
      erStatusUpdatedAt: iso(now, 20 * MIN),
      erStatusUpdatedBy: "陳柏宇醫師",
    },
    {
      id: "clinic-art-warm",
      name: "藝文特區暖心動物醫院",
      phone: "03-000-0399",
      district: "桃園區",
      erStatus: "closed",
      oxygenCage: false,
      erSurgery: false,
      icuWard: false,
      erStatusUpdatedAt: iso(now, 15 * MIN),
      erStatusUpdatedBy: "櫃檯",
    },
    {
      id: "clinic-nk-night",
      name: "南崁夜間動物醫院",
      phone: "03-000-0518",
      district: "蘆竹區",
      erStatus: "available",
      oxygenCage: true,
      erSurgery: false,
      icuWard: false,
      erStatusUpdatedAt: iso(now, 120 * MIN),
      erStatusUpdatedBy: "夜班櫃台",
    },
  ];

  return {
    clinics,
    vets: [
      {
        id: "vet-lee",
        clinicId: "clinic-ty-24h",
        name: "李妍慧醫師",
        doctorCode: "DR-7K3P",
        specialty: "急診重症",
      },
      {
        id: "vet-yu",
        clinicId: "clinic-ty-24h",
        name: "余仁雋醫師",
        doctorCode: "DR-9M2Q",
        specialty: "內科",
      },
      {
        id: "vet-chen",
        clinicId: "clinic-zl-care",
        name: "陳柏宇醫師",
        doctorCode: "DR-4B8N",
        specialty: "一般內科",
      },
    ],
    links: [
      {
        id: "link-pudding-lee",
        vetId: "vet-lee",
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        caseNo: "TY-7K3P-01",
        species: "cat",
        breed: "米克斯橘貓",
        friendCode: "PAW-PUD301",
        createdAt: iso(now, 5 * 24 * 60 * MIN),
      },
      {
        id: "link-mochi-yu",
        vetId: "vet-yu",
        petId: "pet-mochi",
        petName: "麻糬",
        ownerName: "陳先生",
        caseNo: "TY-9M2Q-01",
        species: "cat",
        breed: "美國短毛貓",
        friendCode: "PAW-MCH112",
        createdAt: iso(now, 4 * 24 * 60 * MIN),
      },
      {
        id: "link-odi-chen",
        vetId: "vet-chen",
        petId: "pet-odi",
        petName: "歐弟",
        ownerName: "林小姐",
        caseNo: "ZL-4B8N-01",
        species: "dog",
        breed: "柴犬",
        friendCode: "PAW-ODI608",
        createdAt: iso(now, 3 * 24 * 60 * MIN),
      },
    ],
    logs: [
      {
        id: "log-ty-prev",
        clinicId: "clinic-ty-24h",
        status: "busy",
        updatedBy: "急診櫃台",
        createdAt: iso(now, 70 * MIN),
      },
      {
        id: "log-ty-now",
        clinicId: "clinic-ty-24h",
        status: "available",
        updatedBy: "急診櫃台",
        createdAt: iso(now, 8 * MIN),
      },
      {
        id: "log-zl-now",
        clinicId: "clinic-zl-care",
        status: "busy",
        updatedBy: "陳柏宇醫師",
        createdAt: iso(now, 20 * MIN),
      },
      {
        id: "log-warm-now",
        clinicId: "clinic-art-warm",
        status: "closed",
        updatedBy: "櫃檯",
        createdAt: iso(now, 15 * MIN),
      },
      {
        id: "log-nk-now",
        clinicId: "clinic-nk-night",
        status: "available",
        updatedBy: "夜班櫃台",
        createdAt: iso(now, 120 * MIN),
      },
    ],
    deliveries: [
      {
        id: "del-demo-pudding-visit",
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "visit",
        targetType: "owner",
        targetId: "pet-pudding",
        senderRole: "vet",
        senderName: "李妍慧醫師",
        urgencyLevel: null,
        etaMinutes: null,
        clinicReply: null,
        clinicReplyAt: null,
        payloadJson: JSON.stringify({ summary: "今日門診已完成，血檢與超音波報告已同步到「病歷 → 依日期總覽」，請多留意布丁排尿與喝水量。" }),
        createdAt: iso(now, 45 * MIN),
        readAt: null,
      },
      {
        id: "del-demo-pudding-owner-msg",
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "message",
        targetType: "vet",
        targetId: "vet-lee",
        senderRole: "owner",
        senderName: "林小姐",
        urgencyLevel: null,
        etaMinutes: null,
        clinicReply: null,
        clinicReplyAt: null,
        payloadJson: JSON.stringify({ summary: "謝謝醫師！布丁回家已經有喝水了，剛才也順利尿出一塊正常大小的尿塊。" }),
        createdAt: iso(now, 25 * MIN),
        readAt: null,
      },
      {
        id: "del-demo-pudding-vet-msg",
        petId: "pet-pudding",
        petName: "布丁",
        ownerName: "林小姐",
        kind: "message",
        targetType: "owner",
        targetId: "pet-pudding",
        senderRole: "vet",
        senderName: "李妍慧醫師",
        urgencyLevel: null,
        etaMinutes: null,
        clinicReply: null,
        clinicReplyAt: null,
        payloadJson: JSON.stringify({ summary: "太好了！這兩天再持續記錄排尿次數，有任何異常可以直接在這邊拍影片或錄語音跟我說。" }),
        createdAt: iso(now, 15 * MIN),
        readAt: null,
      },
    ],
  };
}

export function demoVetLogins(now = Date.now()): VetLookup[] {
  const snap = seedSnapshot(now);
  return snap.vets.map((vet) => {
    const clinic = snap.clinics.find((row) => row.id === vet.clinicId);
    return {
      vetId: vet.id,
      vetName: vet.name,
      doctorCode: vet.doctorCode,
      clinicId: vet.clinicId,
      clinicName: clinic?.name || "",
      clinicPhone: clinic?.phone || "",
    };
  });
}

export const DEMO_VET_LOGINS: VetLookup[] = demoVetLogins(0);

export const DEMO_CLINIC_LOGINS: { id: string; name: string; district: string }[] = seedSnapshot(0)
  .clinics.filter((clinic) => clinic.id !== "clinic-nk-night")
  .map((clinic) => ({ id: clinic.id, name: clinic.name, district: clinic.district }));
