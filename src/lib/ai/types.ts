import type { ParsedDocument } from "../parseDocument.ts";
import type { FilteredText } from "./safety.ts";

export interface SymptomMatch {
  ruleIds: string[];
  toxinIds: string[];
  source: "gemini" | "mock";
}

export interface PhotoTickMatch extends SymptomMatch {
  caption: string;
}

export interface PhotoRead {
  document: ParsedDocument;
  source: "gemini" | "mock";
}

export interface SummaryInput {
  speciesLabel: string;
  levelLabel: string;
  story: string;
  triggers: { id: string; text: string }[];
  labs: { name: string; value: number; unit: string }[];
  records: string[];
}

export interface AiProvider {
  id: "gemini" | "mock";
  label: string;
  matchSymptoms(text: string): Promise<SymptomMatch>;
  matchPhoto(dataUrl: string): Promise<PhotoTickMatch>;
  readPhoto(dataUrl: string, hint?: "medbag" | "lab" | "vaccine"): Promise<PhotoRead>;
  previsitSummary(input: SummaryInput): Promise<FilteredText & { source: "gemini" | "mock" }>;
  plainOwnerSummary(vetText: string, petName?: string): Promise<FilteredText & { source: "gemini" | "mock" }>;
}
