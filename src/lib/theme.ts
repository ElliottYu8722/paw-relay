export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "paw-theme";

export function resolveDark(choice: ThemeChoice, prefersDark: boolean): boolean {
  if (choice === "dark") return true;
  if (choice === "light") return false;
  return prefersDark;
}

export function applyTheme(choice: ThemeChoice, prefersDark: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", resolveDark(choice, prefersDark));
}
