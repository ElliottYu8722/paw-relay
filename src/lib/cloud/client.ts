import type {
  ClinicReply,
  ClinicView,
  CreateDeliveryInput,
  CreateLinkInput,
  Delivery,
  ForwardDeliveryResult,
  PatchDeliveryInput,
  PetLookup,
  RegisterVetInput,
  UpdateClinicStatusInput,
  Vet,
  VetLookup,
  VetPatientLink,
} from "./types.ts";

async function failMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // ignore
  }
  return "雲端暫時連不上";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });
  if (!response.ok) throw new Error(await failMessage(response));
  return (await response.json()) as T;
}

export function fetchClinics(): Promise<{ clinics: ClinicView[]; disclaimer: string }> {
  return requestJson("/api/cloud/clinics");
}

export async function listClinicVets(clinicId: string): Promise<Vet[]> {
  const body = await requestJson<{ vets: Vet[] }>(`/api/cloud/clinics/${encodeURIComponent(clinicId)}/vets`);
  return body.vets;
}

export async function updateClinicStatus(id: string, input: UpdateClinicStatusInput): Promise<ClinicView> {
  const body = await requestJson<{ clinic: ClinicView }>(`/api/cloud/clinics/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return body.clinic;
}

export function lookupVet(code: string): Promise<VetLookup> {
  return requestJson(`/api/cloud/vets/lookup?code=${encodeURIComponent(code.trim())}`);
}

export function registerVet(input: RegisterVetInput): Promise<VetLookup> {
  return requestJson("/api/cloud/vets", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function lookupPetByFriendCodeCloud(friendCode: string): Promise<PetLookup> {
  return requestJson(`/api/cloud/pets/lookup?friendCode=${encodeURIComponent(friendCode.trim())}`);
}

export async function uploadCloudMedia(
  file: Blob,
  meta: { fileName: string; contentType: string }
): Promise<{ key: string; url: string; contentType: string; size: number } | null> {
  try {
    const response = await fetch("/api/cloud/media", {
      method: "POST",
      headers: {
        "Content-Type": meta.contentType || "application/octet-stream",
        "X-File-Name": encodeURIComponent(meta.fileName),
      },
      body: file,
    });
    if (!response.ok) return null;
    return (await response.json()) as { key: string; url: string; contentType: string; size: number };
  } catch {
    return null;
  }
}

export async function listPatients(vetId: string): Promise<VetPatientLink[]> {
  const body = await requestJson<{ patients: VetPatientLink[] }>(`/api/cloud/vets/${encodeURIComponent(vetId)}/patients`);
  return body.patients;
}

export async function createLink(input: CreateLinkInput): Promise<VetPatientLink> {
  const body = await requestJson<{ link: VetPatientLink }>("/api/cloud/links", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return body.link;
}

export async function listDeliveries(targetType: string, targetId: string): Promise<Delivery[]> {
  const query = new URLSearchParams({ targetType, targetId });
  const body = await requestJson<{ deliveries: Delivery[] }>(`/api/cloud/deliveries?${query.toString()}`);
  return body.deliveries;
}

export async function createDelivery(input: CreateDeliveryInput): Promise<Delivery> {
  const body = await requestJson<{ delivery: Delivery }>("/api/cloud/deliveries", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return body.delivery;
}

export async function patchDelivery(id: string, patch: PatchDeliveryInput): Promise<Delivery> {
  const body = await requestJson<{ delivery: Delivery }>(`/api/cloud/deliveries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return body.delivery;
}

export async function forwardDeliveryToVet(
  deliveryId: string,
  vetId: string,
  forwardedBy = "急診櫃台"
): Promise<ForwardDeliveryResult> {
  return requestJson<ForwardDeliveryResult>(
    `/api/cloud/deliveries/${encodeURIComponent(deliveryId)}/forward`,
    {
      method: "POST",
      body: JSON.stringify({ vetId, forwardedBy }),
    }
  );
}

export type { ClinicReply };
