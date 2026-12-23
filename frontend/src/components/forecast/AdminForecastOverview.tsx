import { Activity, BarChart3, Cpu, Sparkles, TrendingUp } from "lucide-react";

import type { ForecastSummaryData, ModelMetricsData } from "../../types/forecast";

interface AdminForecastOverviewProps {
  summary: ForecastSummaryData | null;
  metrics: ModelMetricsData | null;
  loading: boolean;
  error: string | null;
}

export function AdminForecastOverview({
  summary,
  metrics,
  loading,
  error,
}: AdminForecastOverviewProps) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F5EE] text-[#16865B]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="font-display text-base font-bold text-[#17251D] sm:text-lg">
              AI Platform Demand Forecast &amp; NGO Priority
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#66756B]">
            Next 7-day predicted demand across registered NGOs using the active Gradient Boosting model.
          </p>
        </div>

        {summary && (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#16865B]/25 bg-[#E8F5EE] px-2.5 py-1 text-[11px] font-semibold text-[#123D2C]">
            <Cpu className="h-3 w-3" />
            {summary.model_info.selected_model} · RMSE {summary.model_info.rmse_kg_per_7d.toFixed(2)} kg
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl bg-[#F7FAF8] p-4 text-xs text-[#66756B]">
          <Activity className="h-4 w-4 animate-pulse text-[#16865B]" />
          Computing platform NGO demand forecasts...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#D94F4F]/25 bg-[#D94F4F]/5 p-3.5 text-xs text-[#D94F4F]">
          {error}
        </div>
      ) : summary ? (
        <div className="space-y-5">
          {/* Summary KPI grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#16865B]/20 bg-[#E8F5EE]/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#123D2C]">
                Platform 7d Demand
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#123D2C] sm:text-2xl">
                {summary.platform_predicted_7d_total_kg.toFixed(1)} kg
              </p>
              <p className="mt-0.5 text-[11px] text-[#16865B]">
                ~{summary.platform_predicted_7d_total_meals} meals
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                NGOs Evaluated
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#17251D] sm:text-2xl">
                {summary.total_ngos_evaluated}
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                {summary.high_priority_ngos_count} high priority
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                Cold-Start NGOs
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#17251D] sm:text-2xl">
                {summary.insufficient_history_ngos_count}
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                Using capacity prior
              </p>
            </div>

            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#66756B]">
                Baseline Gain
              </p>
              <p className="font-display mt-1 text-xl font-extrabold text-[#16865B] sm:text-2xl">
                {metrics
                  ? `+${metrics.selected_model_test_metrics.rmse_improvement_vs_baseline_pct}%`
                  : "Active"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#66756B]">
                MAE {summary.model_info.mae_kg_per_7d.toFixed(2)} kg
              </p>
            </div>
          </div>

          <div className="grid min-w-0 gap-5 lg:grid-cols-2">
            {/* NGO Priority Queue */}
            <div className="min-w-0 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-4">
              <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#17251D]">
                <TrendingUp className="h-3.5 w-3.5 text-[#16865B]" />
                NGO Allocation Priority Ranking
              </h3>
              {summary.ngo_forecasts.length === 0 ? (
                <p className="text-xs text-[#66756B]">No registered NGO profiles found.</p>
              ) : (
                <ul className="space-y-2.5">
                  {summary.ngo_forecasts.slice(0, 6).map((item) => (
                    <li
                      key={item.ngo_id}
                      className="flex flex-col gap-1.5 rounded-xl border border-[#123D2C]/10 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#17251D]">
                          {item.organization_name}
                        </p>
                        <p className="truncate text-[11px] text-[#66756B]">
                          {item.city || "City unset"} · Top: {item.top_category.replace(/_/g, " ")}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <span className="rounded-lg bg-[#E8F5EE] px-2 py-0.5 text-xs font-bold text-[#123D2C]">
                          {item.predicted_7d_total_kg.toFixed(1)} kg
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            item.priority_tier === "HIGH"
                              ? "bg-[#D99A24]/15 text-[#7C5308]"
                              : "bg-slate-100 text-[#475569]"
                          }`}
                        >
                          {item.priority_tier} ({item.priority_score})
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Category Demand + Model Comparison */}
            <div className="min-w-0 space-y-4 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-4">
              <div>
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#17251D]">
                  <BarChart3 className="h-3.5 w-3.5 text-[#16865B]" />
                  Most Needed Food Categories (7d)
                </h3>
                <div className="space-y-2">
                  {summary.top_needed_categories.slice(0, 5).map((cat) => (
                    <div key={cat.food_category} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-[#17251D]">{cat.label}</span>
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

              {metrics && (
                <div className="border-t border-[#123D2C]/10 pt-3 text-[11px] text-[#475569]">
                  <p className="font-semibold text-[#17251D]">
                    Model Evaluation ({metrics.dataset.source})
                  </p>
                  <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {Object.entries(metrics.benchmarks).map(([name, res]) => (
                      <div
                        key={name}
                        className={`rounded-lg border p-2 ${
                          name === metrics.selected_model
                            ? "border-[#16865B]/40 bg-[#E8F5EE]/70"
                            : "border-[#123D2C]/10 bg-white"
                        }`}
                      >
                        <p className="truncate font-semibold text-[#17251D]">
                          {name.replace("Regressor", "")}
                        </p>
                        <p className="text-[10px] text-[#66756B]">
                          MAE: {res.test.mae.toFixed(2)} | RMSE: {res.test.rmse.toFixed(2)}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[10px] text-[#66756B]">
                    Updated {new Date(summary.generated_at).toLocaleString()} ·{" "}
                    {metrics.dataset.disclosure}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
