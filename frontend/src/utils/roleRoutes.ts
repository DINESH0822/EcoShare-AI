import type { UserRole } from "../types/auth";

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case "DONOR":
      return "/donor/dashboard";
    case "NGO":
      return "/ngo/dashboard";
    case "VOLUNTEER":
      return "/volunteer/dashboard";
    case "ADMIN":
      return "/admin/dashboard";
  }
}
