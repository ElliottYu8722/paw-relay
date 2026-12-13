import { geminiProvider, GEMINI_MODEL } from "./gemini.ts";
import { mockProvider } from "./mock.ts";
import type { AiProvider } from "./types.ts";

export function resolveAi(input: { useMock: boolean }): AiProvider {
  if (input.useMock) return mockProvider;
  return geminiProvider();
}

export { GEMINI_MODEL };
export { filterOwnerText } from "./safety.ts";
export { labelFor } from "./catalog.ts";
export { mockPhoto } from "./mock.ts";
export type { AiProvider, SymptomMatch } from "./types.ts";
