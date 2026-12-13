import { EXOTIC_RULES, RED_RULES, TOXINS, YELLOW_RULES } from "../../data/triageRules.ts";

export interface CatalogItem {
  id: string;
  ownerText: string;
  kind: "rule" | "toxin";
}

const RULES = [...RED_RULES, ...YELLOW_RULES, ...EXOTIC_RULES];

export function catalogItems(): CatalogItem[] {
  return [
    ...RULES.map((rule) => ({ id: rule.id, ownerText: rule.ownerText, kind: "rule" as const })),
    ...TOXINS.map((item) => ({ id: item.id, ownerText: item.ownerText, kind: "toxin" as const })),
  ];
}

export function allowedRuleIds(): Set<string> {
  return new Set(RULES.map((rule) => rule.id));
}

export function allowedToxinIds(): Set<string> {
  return new Set(TOXINS.map((item) => item.id));
}

export function labelFor(id: string): string {
  return catalogItems().find((item) => item.id === id)?.ownerText || id;
}

export function catalogForPrompt(): string {
  return catalogItems()
    .map((item) => `${item.id} ${item.ownerText.slice(0, 48)}`)
    .join("\n");
}

export function keepKnownIds(values: unknown, allowed: Set<string>): string[] {
  if (!Array.isArray(values)) return [];
  const ids = values.filter((id): id is string => typeof id === "string" && allowed.has(id));
  return [...new Set(ids)];
}
