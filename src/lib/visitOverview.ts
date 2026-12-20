import type {
  BloodTestReport,
  ClinicVisit,
  ImagingModality,
  ImagingPhotoItem,
  ImagingReportRecord,
  PreventionRecord,
} from "../types/pet.ts";

export interface DateVisitOverview {
  date: string;
  visits: ClinicVisit[];
  bloodTests: BloodTestReport[];
  imagingByModality: {
    modality: ImagingModality;
    photos: (ImagingPhotoItem & { reportId: string; clinicName?: string; vetName?: string })[];
  }[];
  totalImagingCount: number;
  preventions: PreventionRecord[];
}

/**
 * Group all clinical artifacts for a pet by YYYY-MM-DD date (newest first),
 * so both vets and owners can inspect a single day's complete bundle at a glance.
 */
export function buildPetDateOverviews(input: {
  petId: string;
  visits: ClinicVisit[];
  bloodTests: BloodTestReport[];
  imagingReports: ImagingReportRecord[];
  prevention: PreventionRecord[];
}): DateVisitOverview[] {
  const byDate = new Map<
    string,
    {
      visits: ClinicVisit[];
      bloodTests: BloodTestReport[];
      imagingMap: Map<ImagingModality, (ImagingPhotoItem & { reportId: string; clinicName?: string; vetName?: string })[]>;
      preventions: PreventionRecord[];
    }
  >();

  const getBucket = (rawDate: string) => {
    const date = (rawDate || "").slice(0, 10);
    if (!date) return null;
    let bucket = byDate.get(date);
    if (!bucket) {
      bucket = {
        visits: [],
        bloodTests: [],
        imagingMap: new Map(),
        preventions: [],
      };
      byDate.set(date, bucket);
    }
    return bucket;
  };

  for (const v of input.visits) {
    if (v.petId !== input.petId) continue;
    getBucket(v.date)?.visits.push(v);
  }
  for (const b of input.bloodTests) {
    if (b.petId !== input.petId) continue;
    getBucket(b.date)?.bloodTests.push(b);
  }
  for (const img of input.imagingReports) {
    if (img.petId !== input.petId || img.photos.length === 0) continue;
    const bucket = getBucket(img.date);
    if (!bucket) continue;
    const list = bucket.imagingMap.get(img.modality) || [];
    for (const ph of img.photos) {
      list.push({
        ...ph,
        reportId: img.id,
        clinicName: img.clinicName,
        vetName: img.vetName,
      });
    }
    bucket.imagingMap.set(img.modality, list);
  }
  for (const p of input.prevention) {
    if (p.petId !== input.petId) continue;
    getBucket(p.dateGiven)?.preventions.push(p);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, bucket]) => {
      const imagingByModality = Array.from(bucket.imagingMap.entries()).map(([modality, photos]) => ({
        modality,
        photos,
      }));
      const totalImagingCount = imagingByModality.reduce((sum, g) => sum + g.photos.length, 0);
      return {
        date,
        visits: bucket.visits,
        bloodTests: bucket.bloodTests,
        imagingByModality,
        totalImagingCount,
        preventions: bucket.preventions,
      };
    });
}
