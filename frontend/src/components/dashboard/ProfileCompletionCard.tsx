import { CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

import type { ProfileCompletionSummary } from "../../types/phase2";

interface ProfileCompletionCardProps {
  completion: ProfileCompletionSummary;
  profilePath: string;
}

export function ProfileCompletionCard({ completion, profilePath }: ProfileCompletionCardProps) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#112a1f]">
            Profile Completion
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {completion.completed_fields} of {completion.total_fields} profile fields completed
          </p>
        </div>
        <span className="font-display text-xl font-bold text-emerald-700">
          {completion.percentage}%
        </span>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-emerald-100">
        <div
          className="h-full rounded-full bg-emerald-700 transition-all duration-300"
          style={{ width: `${completion.percentage}%` }}
        />
      </div>

      {completion.missing_fields.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-medium text-slate-500">Recommended next fields:</p>
          <div className="flex flex-wrap gap-1.5">
            {completion.missing_fields.slice(0, 6).map((field) => (
              <span
                key={field}
                className="rounded-lg border border-slate-200 bg-[#f6fbf8] px-2.5 py-1 text-xs text-slate-700"
              >
                {field}
              </span>
            ))}
          </div>
          <Link
            to={profilePath}
            className="mt-2 inline-flex text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Complete profile →
          </Link>
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Your profile is complete and ready for upcoming phases.</span>
        </div>
      )}
    </section>
  );
}
