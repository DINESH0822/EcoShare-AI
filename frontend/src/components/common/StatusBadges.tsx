import type { AccountStatus, UserRole } from "../../types/auth";
import type { NGOVerificationStatus, VolunteerAvailability } from "../../types/phase2";

const ROLE_STYLES: Record<UserRole, string> = {
  DONOR: "border-emerald-200 bg-emerald-50 text-emerald-800",
  NGO: "border-teal-200 bg-teal-50 text-teal-800",
  VOLUNTEER: "border-lime-200 bg-lime-50 text-lime-800",
  ADMIN: "border-amber-200 bg-amber-50 text-amber-800",
};

const STATUS_STYLES: Record<AccountStatus, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PENDING_VERIFICATION: "border-amber-200 bg-amber-50 text-amber-800",
  SUSPENDED: "border-red-200 bg-red-50 text-red-700",
};

const VERIFICATION_STYLES: Record<NGOVerificationStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-800",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  REJECTED: "border-red-200 bg-red-50 text-red-700",
  SUSPENDED: "border-red-300 bg-red-100 text-red-800",
};

const AVAILABILITY_STYLES: Record<VolunteerAvailability, string> = {
  AVAILABLE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  BUSY: "border-amber-200 bg-amber-50 text-amber-800",
  UNAVAILABLE: "border-slate-200 bg-slate-100 text-slate-700",
};

export function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${ROLE_STYLES[role]}`}
    >
      {role}
    </span>
  );
}

export function StatusBadge({ status }: { status: AccountStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function VerificationBadge({ status }: { status: NGOVerificationStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${VERIFICATION_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function AvailabilityBadge({ status }: { status: VolunteerAvailability }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${AVAILABILITY_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
