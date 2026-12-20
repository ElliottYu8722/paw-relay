export type LockedAppRole = "owner" | "vet" | "clinic";

export interface LoggedInRoleChrome {
  /** After login the header never offers another role. */
  showRoleSwitcher: false;
  logoutLabel: "登出";
  badge: string;
}

/** Once a role is chosen, the header is a badge plus logout. Role tabs stay off. */
export function loggedInRoleChrome(input: {
  role: LockedAppRole;
  vetName?: string | null;
  doctorCode?: string | null;
  clinicName?: string | null;
}): LoggedInRoleChrome {
  let badge = "飼主";
  if (input.role === "vet") {
    const name = input.vetName?.trim() || "個人獸醫師";
    const code = input.doctorCode?.trim();
    badge = code ? `個人獸醫師・${name} ${code}` : `個人獸醫師・${name}`;
  } else if (input.role === "clinic") {
    const clinic = input.clinicName?.trim();
    badge = clinic ? `診所急診・${clinic}` : "診所急診";
  }
  return { showRoleSwitcher: false, logoutLabel: "登出", badge };
}
