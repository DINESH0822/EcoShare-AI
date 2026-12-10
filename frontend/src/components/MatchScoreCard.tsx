import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Utensils,
} from "lucide-react";

import type { RecommendedNGORecord } from "../types/redistribution";

interface MatchScoreCardProps {
  recommendation: RecommendedNGORecord;
  rank?: number;
  onJumpToRequests?: () => void;
}

export function MatchScoreCard({
  recommendation,
  rank,
  onJumpToRequests,
}: MatchScoreCardProps) {
  const [expanded, setExpanded] = useState(false);

  const hasDistance =
    typeof recommendation.distance_km === "number" && !Number.isNaN(recommendation.distance_km);

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-emerald-900/12 bg-white p-5 shadow-2xs transition hover:border-emerald-700/25">
      <div className="space-y-4">
        {/* Header: NGO Name, Verification & Rule-Based Score */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-700/15 bg-emerald-50 text-emerald-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {typeof rank === "number" && (
                  <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                    #{rank}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Verified NGO
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Rule-Based ({recommendation.engine || "rule_based_v1"})
                </span>
              </div>
              <h3 className="font-display mt-1 truncate text-sm font-bold text-[#112a1f] sm:text-base">
                {recommendation.organization_name || "Registered NGO"}
              </h3>
              <p className="text-xs text-slate-500">
                {recommendation.city || "City not specified"}
              </p>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="font-display text-2xl font-extrabold leading-none text-emerald-700">
              {recommendation.score}
              <span className="text-xs font-semibold text-slate-400">/100</span>
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Match Score
            </p>
          </div>
        </div>

        {/* Real Metadata Strip (Distance only when real coordinates exist) */}
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-emerald-900/10 bg-[#f6fbf8] p-3 text-xs sm:grid-cols-2">
          <div className="flex items-center gap-2 text-slate-700">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>
              {hasDistance ? (
                <>
                  Distance: <strong className="text-[#112a1f]">{recommendation.distance_km} km</strong>
                </>
              ) : (
                <span className="text-slate-500">Distance unavailable (no GPS pin)</span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2 text-slate-700">
            <Utensils className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>
              Capacity:{" "}
              <strong className="text-[#112a1f]">
                {recommendation.daily_capacity_meals > 0
                  ? `${recommendation.daily_capacity_meals} meals/day`
                  : "Not reported"}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 text-slate-700">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              Priority:{" "}
              <strong className="text-[#112a1f]">
                {recommendation.priority_tier} ({recommendation.hours_until_expiry}h left)
              </strong>
            </span>
          </div>

          {recommendation.storage_facilities.length > 0 && (
            <div className="flex items-center gap-2 text-slate-700">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span className="truncate">
                Storage: <strong className="text-[#112a1f]">{recommendation.storage_facilities.join(", ")}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Food Categories Required */}
        {recommendation.food_categories_required.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {recommendation.food_categories_required.slice(0, 4).map((cat) => (
              <span
                key={cat}
                className="rounded-lg border border-emerald-900/10 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-900"
              >
                {cat.replace(/_/g, " ")}
              </span>
            ))}
          </div>
        )}

        {/* Explainable Rule-Based Matching Reasons */}
        <div className="space-y-1.5">
          {(expanded ? recommendation.reasons : recommendation.reasons.slice(0, 2)).map((reason) => (
            <div
              key={reason}
              className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-1.5 text-xs text-slate-700"
            >
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>{reason}</span>
            </div>
          ))}

          {recommendation.reasons.length > 2 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
            >
              {expanded ? (
                <>
                  Show fewer reasons <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Show all {recommendation.reasons.length} matching factors{" "}
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {onJumpToRequests && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onJumpToRequests}
            className="w-full rounded-xl border border-emerald-700/20 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            Manage Incoming Requests →
          </button>
        </div>
      )}
    </article>
  );
}
