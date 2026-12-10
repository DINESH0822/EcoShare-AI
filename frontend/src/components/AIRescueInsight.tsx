import { ArrowDown, Building2, Clock, MapPin, Sparkles } from "lucide-react";

import type { RecommendedNGORecord } from "../types/redistribution";

interface AIRescueInsightProps {
  foodName: string;
  remainingQuantity: number;
  unit: string;
  recommendations: RecommendedNGORecord[];
  pendingRequestsCount: number;
  onJumpToRequests?: () => void;
}

export function AIRescueInsight({
  foodName,
  remainingQuantity,
  unit,
  recommendations,
  pendingRequestsCount,
  onJumpToRequests,
}: AIRescueInsightProps) {
  const topMatch = recommendations[0];

  return (
    <div className="rounded-2xl border border-emerald-700/15 bg-gradient-to-br from-[#eefaf2] via-[#f6fbf8] to-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/15 bg-white px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
            Rule-Based Matching Insight (Not Trained ML)
          </div>
          <h3 className="font-display text-base font-bold text-[#112a1f]">
            {topMatch
              ? `Top Compatible Partner: ${topMatch.organization_name}`
              : `Matching Overview for ${foodName}`}
          </h3>
          <p className="text-xs text-slate-600">
            Evaluated {recommendations.length} verified NGO{recommendations.length === 1 ? "" : "s"} for{" "}
            <strong>
              {remainingQuantity} {unit}
            </strong>{" "}
            remaining · <strong>{pendingRequestsCount}</strong> pending request
            {pendingRequestsCount === 1 ? "" : "s"} received.
          </p>
        </div>

        {onJumpToRequests && (
          <button
            type="button"
            onClick={onJumpToRequests}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
          >
            Review Requests ({pendingRequestsCount})
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {topMatch && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-emerald-900/10 bg-white px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 text-slate-500">
              <Building2 className="h-3.5 w-3.5 text-emerald-700" />
              Rule-Based Score
            </span>
            <p className="font-display mt-1 text-base font-extrabold text-emerald-700">
              {topMatch.score}/100
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/10 bg-white px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-emerald-700" />
              Distance
            </span>
            <p className="font-display mt-1 text-base font-bold text-[#112a1f]">
              {typeof topMatch.distance_km === "number"
                ? `${topMatch.distance_km} km`
                : topMatch.city || "City match"}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/10 bg-white px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 text-slate-500">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              Expiry Urgency
            </span>
            <p className="font-display mt-1 text-base font-bold text-[#112a1f]">
              {topMatch.priority_tier} ({topMatch.hours_until_expiry}h)
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
