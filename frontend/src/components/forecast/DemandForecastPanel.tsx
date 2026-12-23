import { useState } from "react";
import {
  Activity,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cpu,
  Database,
  Info,
  Sparkles,
} from "lucide-react";

import type {
  ModelMetricsData,
  NGODemandForecastData,
} from "../../types/forecast";

interface DemandForecastPanelProps {
  forecast: NGODemandForecastData | null;
  metrics: ModelMetricsData | null;
  loading: boolean;
  error: string | null;
  compact?: boolean;
}

function AvailabilityBadge({ status, label }: { status: string; label: string }) {
  const toneClass =
    status === "SUFFICIENT_REAL_HISTORY"
      ? "bg-[#E8F5EE] text-[#123D2C] border-[#16865B]/25"
      : status === "LIMITED_REAL_HISTORY"
        ? "bg-[#D99A24]/15 text-[#7C5308] border-[#D99A24]/30"
        : "bg-slate-100 text-[#475569] border-slate-200";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${toneClass}`}
    >
      <Database className="h-3 w-3 shrink-0" />
      {label}
    </span>
  );
}

function ForecastTrendChart({ forecast }: { forecast: NGODemandForecastData }) {
  const histSlice = forecast.historical_14d.slice(-7);
  const predSlice = forecast.daily_forecast_7d;

  const combined = [
    ...histSlice.map((p) => ({
      label: p.date.slice(5),
      value: p.distributed_kg,
      kind: "hist" as const,
    })),
    ...predSlice.map((p) => ({
      label: p.date.slice(5),
      value: p.predicted_demand_kg,
      kind: "pred" as const,
    })),
  ];

  if (combined.length === 0) return null;

  const width = 560;
  const height = 170;
  const padX = 28;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const maxVal = Math.max(5, ...combined.map((d) => d.value)) * 1.15;

  const coords = combined.map((pt, idx) => {
    const x = padX + (combined.length === 1 ? plotW / 2 : (idx / (combined.length - 1)) * plotW);
    const y = padY + plotH - (pt.value / maxVal) * plotH;
    return { ...pt, x, y };
  });

  const histCoords = coords.filter((c) => c.kind === "hist");
  const predCoords = coords.filter((c) => c.kind === "pred");
  const bridgeStart = histCoords.length > 0 ? histCoords[histCoords.length - 1] : null;
  const predPathCoords = bridgeStart ? [bridgeStart, ...predCoords] : predCoords;

  const toPolyline = (pts: typeof coords) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const histAreaPath =
    histCoords.length > 1
      ? `M ${histCoords[0].x.toFixed(1)},${(padY + plotH).toFixed(1)} ` +
        histCoords.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") +
        ` L ${histCoords[histCoords.length - 1].x.toFixed(1)},${(padY + plotH).toFixed(1)} Z`
      : "";

  const predAreaPath =
    predPathCoords.length > 1
      ? `M ${predPathCoords[0].x.toFixed(1)},${(padY + plotH).toFixed(1)} ` +
        predPathCoords.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") +
        ` L ${predPathCoords[predPathCoords.length - 1].x.toFixed(1)},${(padY + plotH).toFixed(1)} Z`
      : "";

  const splitX =
    histCoords.length > 0 && predCoords.length > 0
      ? (histCoords[histCoords.length - 1].x + predCoords[0].x) / 2
      : null;

  return (
    <div className="w-full overflow-hidden rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#66756B]">
        <span className="font-semibold text-[#17251D]">Historical (7d) vs Predicted (Next 7d)</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#123D2C]" />
            Historical kg
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22A06B]" />
            Predicted kg
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Historical versus predicted 7-day NGO food demand chart"
      >
        {[0, 0.5, 1].map((frac) => {
          const y = padY + plotH * (1 - frac);
          const tickVal = Math.round(maxVal * frac);
          return (
            <g key={frac}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#123D2C"
                strokeOpacity={0.08}
                strokeDasharray="3 3"
              />
              <text x={4} y={y + 3} fontSize="9" fill="#66756B">
                {tickVal}
              </text>
            </g>
          );
        })}

        {splitX !== null && (
          <line
            x1={splitX}
            y1={padY - 4}
            x2={splitX}
            y2={padY + plotH}
            stroke="#16865B"
            strokeOpacity={0.35}
            strokeDasharray="4 4"
          />
        )}

        {histAreaPath && <path d={histAreaPath} fill="#123D2C" fillOpacity={0.1} />}
        {predAreaPath && <path d={predAreaPath} fill="#22A06B" fillOpacity={0.14} />}

        {histCoords.length > 1 && (
          <polyline
            fill="none"
            stroke="#123D2C"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPolyline(histCoords)}
          />
        )}
        {predPathCoords.length > 1 && (
          <polyline
            fill="none"
            stroke="#22A06B"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPolyline(predPathCoords)}
          />
        )}

        {coords.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="3.2"
              fill={pt.kind === "hist" ? "#123D2C" : "#22A06B"}
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            {(idx % 2 === 0 || idx === coords.length - 1) && (
              <text
                x={pt.x}
                y={height - 4}
                textAnchor="middle"
                fontSize="8.5"
                fill="#66756B"
              >
                {pt.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DemandForecastPanel({
  forecast,
  metrics,
  loading,
  error,
  compact = false,
}: DemandForecastPanelProps) {
  const [showModelDetails, setShowModelDetails] = useState(false);

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F5EE] text-[#16865B]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="font-display text-base font-bold text-[#17251D] sm:text-lg">
              AI Food Demand Forecast (Next 7 Days)
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#66756B]">
            Scikit-learn demand forecast combining MongoDB history, NGO capacity, and weekly category trends.
          </p>
        </div>

        {forecast && (
          <div className="flex flex-wrap items-center gap-2">
            <AvailabilityBadge
              status={forecast.data_availability.status}
              label={forecast.data_availability.label}
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-[#F7FAF8] p-4 text-xs text-[#66756B]">
          <Activity className="h-4 w-4 animate-pulse text-[#16865B]" />
          Running demand forecast model...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#D94F4F]/25 bg-[#D94F4F]/5 p-3.5 text-xs text-[#D94F4F]">
          {error}
        </div>
      ) : forecast ? (
        <div className="space-y-4">
          {/* KPI summary row */}
          <div className={`grid gap-3 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
            <div className="rounded-xl border border-[#16865B]/20 bg-[#E8F5EE]/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#123D2C]">
                7-Day Demand
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#123D2C] sm:text-2xl">
                {forecast.predicted_7d_total_kg.toFixed(1)} kg
              </p>
              <p className="mt-0.5 text-[11px] text-[#16865B]">
                ~{forecast.predicted_7d_total_meals} meals
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                Priority Tier
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#17251D] sm:text-2xl">
                {forecast.priority_tier}
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                Score {forecast.priority_score}/100
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                30d Distributed
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#17251D] sm:text-2xl">
                {forecast.data_availability.recent_30d_distributed_kg.toFixed(1)} kg
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                Req: {forecast.data_availability.recent_30d_requested_kg.toFixed(1)} kg
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                Capacity Load
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#17251D] sm:text-2xl">
                {forecast.capacity_utilization_pct.toFixed(0)}%
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                {forecast.daily_capacity_kg.toFixed(1)} kg/day base
              </p>
            </div>
          </div>

          {/* Data availability / cold-start notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] px-3.5 py-2.5 text-xs text-[#475569]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#16865B]" />
            <p className="leading-relaxed">{forecast.data_availability.message}</p>
          </div>

          {/* Chart & Category Demand */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-5">
            <div className="min-w-0 lg:col-span-3">
              <ForecastTrendChart forecast={forecast} />
            </div>

            <div className="min-w-0 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5 lg:col-span-2">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17251D]">
                  <BarChart3 className="h-3.5 w-3.5 text-[#16865B]" />
                  Category Demand Mix
                </span>
                <span className="text-[11px] text-[#66756B]">Next 7d</span>
              </div>
              <div className="space-y-2.5">
                {forecast.category_breakdown.slice(0, 5).map((cat) => (
                  <div key={cat.food_category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[#17251D]">
                        {cat.label}
                        {cat.is_preferred && (
                          <span className="ml-1.5 rounded bg-[#E8F5EE] px-1.5 py-0.5 text-[10px] font-semibold text-[#16865B]">
                            Needed
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-semibold text-[#123D2C]">
                        {cat.predicted_7d_kg.toFixed(1)} kg ({cat.share_pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#123D2C]/10">
                      <div
                        className="h-full rounded-full bg-[#22A06B]"
                        style={{ width: `${Math.min(100, Math.max(4, cat.share_pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Model Evaluation & Metadata Footer */}
          <div className="rounded-xl border border-[#123D2C]/10 bg-white">
            <button
              type="button"
              onClick={() => setShowModelDetails((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-[#17251D] hover:bg-[#F7FAF8]"
            >
              <span className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-[#16865B]" />
                Model: {forecast.model_info.selected_model} · MAE {forecast.model_info.mae_kg_per_7d.toFixed(2)} kg · RMSE {forecast.model_info.rmse_kg_per_7d.toFixed(2)} kg
              </span>
              <span className="flex items-center gap-1 text-[#16865B]">
                {showModelDetails ? (
                  <>
                    Hide <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Details <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </span>
            </button>

            {showModelDetails && (
              <div className="space-y-2 border-t border-[#123D2C]/10 bg-[#F7FAF8] px-3.5 py-3 text-[11px] text-[#475569]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-[#16865B]" />
                    Window: {forecast.forecast_window_start} → {forecast.forecast_window_end}
                  </span>
                  <span>Updated: {new Date(forecast.last_updated).toLocaleString()}</span>
                </div>
                {metrics && (
                  <>
                    <p>
                      <strong>Training source:</strong> {metrics.dataset.source} (
                      {metrics.dataset.supervised_rows.toLocaleString()} rows,{" "}
                      {metrics.dataset.features_count} leak-free features) —{" "}
                      {metrics.selected_model_test_metrics.mae_improvement_vs_baseline_pct}% lower
                      MAE &amp; {metrics.selected_model_test_metrics.rmse_improvement_vs_baseline_pct}%
                      lower RMSE vs. historical average baseline.
                    </p>
                    <p className="text-[#66756B]">{metrics.dataset.disclosure}</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
