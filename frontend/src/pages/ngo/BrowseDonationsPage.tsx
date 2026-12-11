import { useEffect, useState, type FormEvent } from "react";
import { Clock, MapPin, Search, ShieldAlert, Utensils, X } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import type { DonationRecord, RequestUrgency } from "../../types/redistribution";

export function BrowseDonationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const isApprovedNGO =
    user?.account_status === "ACTIVE" && user?.profile?.verification_status === "APPROVED";

  const [items, setItems] = useState<DonationRecord[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(isApprovedNGO);
  const [error, setError] = useState<string | null>(null);

  const [requestTarget, setRequestTarget] = useState<DonationRecord | null>(null);
  const [reqQty, setReqQty] = useState("");
  const [beneficiariesCount, setBeneficiariesCount] = useState("20");
  const [urgency, setUrgency] = useState<RequestUrgency>("MEDIUM");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isApprovedNGO) {
      return;
    }
    let active = true;
    donationService
      .browseAvailable({
        page,
        limit: 9,
        search: search.trim() || undefined,
        food_category: category || undefined,
        city: city.trim() || undefined,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotalPages(res.total_pages);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isApprovedNGO, page, search, category, city]);

  const openRequestModal = (donation: DonationRecord) => {
    setRequestTarget(donation);
    setReqQty(String(donation.remaining_quantity));
    setNotes("");
  };

  const handleSubmitRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (!requestTarget) return;
    setSubmitting(true);
    try {
      await donationService.submitRequest(requestTarget.id, {
        requested_quantity: Number(reqQty),
        beneficiaries_count: Number(beneficiariesCount),
        urgency,
        notes: notes.trim(),
      });
      showToast("Food request submitted to donor.", "success");
      setRequestTarget(null);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Browse Available Food"
      subtitle="Discover surplus donations prioritized by expiry urgency and NGO compatibility."
    >
      {!isApprovedNGO ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-700" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-amber-900">
                NGO Approval Required
              </h2>
              <p className="text-sm text-amber-800">
                Only administrator-approved NGOs can browse and request food donations. Your current
                verification status is{" "}
                <strong>{user?.profile?.verification_status ?? "PENDING"}</strong>.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Search & Filters */}
          <div className="space-y-3 rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="relative md:col-span-2">
                <Search
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#94A198]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Search food name or description..."
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] py-2.5 pr-3.5 pl-10 text-sm text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none"
                />
              </div>

              <input
                type="text"
                placeholder="Filter by city..."
                value={city}
                onChange={(e) => {
                  setPage(1);
                  setCity(e.target.value);
                }}
                className="min-h-[44px] rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3.5 py-2.5 text-sm text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[
                { value: "", label: "All Categories" },
                { value: "COOKED_MEALS", label: "Cooked Meals" },
                { value: "BAKERY", label: "Bakery" },
                { value: "PRODUCE", label: "Produce" },
                { value: "DAIRY", label: "Dairy" },
                { value: "DRY_GRAINS", label: "Dry Grains" },
                { value: "BEVERAGES", label: "Beverages" },
                { value: "OTHER", label: "Other" },
              ].map((cat) => (
                <button
                  key={cat.value || "all"}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setCategory(cat.value);
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    category === cat.value
                      ? "bg-[#123D2C] text-white"
                      : "bg-[#F0F5F1] text-[#66756B] hover:bg-[#E8F5EE] hover:text-[#123D2C]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {error && <AlertBanner variant="error" message={error} />}

          {loading ? (
            <LoadingSpinner label="Searching available donations..." />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Utensils}
              title="No matching donations right now"
              description="Check back soon or broaden your category and city filters."
            />
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {items.map((d) => (
                  <article
                    key={d.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-5"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#17251D]">
                          {d.food_name}
                        </h2>
                        {d.match_preview && (
                          <span className="shrink-0 rounded-full bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-bold text-[#123D2C]">
                            {d.match_preview.score}/100
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-[#66756B]">
                        <span className="rounded-md bg-[#F0F5F1] px-2 py-0.5">
                          {d.food_category.replace(/_/g, " ")}
                        </span>
                        <span className="rounded-md bg-[#F0F5F1] px-2 py-0.5">{d.dietary_type}</span>
                        <span className="rounded-md bg-[#F0F5F1] px-2 py-0.5">{d.storage_requirement}</span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#66756B]">
                        {d.description || "Ready for coordinated pickup."}
                      </p>
                      <div className="space-y-1 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3 text-xs text-[#17251D]">
                        <p>
                          Available:{" "}
                          <strong className="text-[#16865B]">
                            {d.remaining_quantity} {d.unit}
                          </strong>
                        </p>
                        <p className="flex items-center gap-1 text-[#66756B]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#16865B]" />
                          <span className="truncate">
                            {d.pickup_address}, {d.pickup_city}
                          </span>
                        </p>
                        <p className="flex items-center gap-1 text-[#66756B]">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#D99A24]" />
                          <span>Expires {new Date(d.expires_at).toLocaleString()}</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openRequestModal(d)}
                      className="touch-target mt-4 w-full rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#123D2C]"
                    >
                      Request Food
                    </button>
                  </article>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-white px-4 py-3 text-xs text-slate-500">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Mobile Bottom-Sheet / Desktop Modal for Food Request */}
          {requestTarget && (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-[#17251D]/50 backdrop-blur-xs sm:items-center sm:px-4"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSubmitRequest}
                className="pb-safe w-full max-w-md space-y-4 rounded-t-3xl border border-[#123D2C]/15 bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#17251D]">
                      Request: {requestTarget.food_name}
                    </h2>
                    <p className="text-xs text-[#66756B]">
                      Available: {requestTarget.remaining_quantity} {requestTarget.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRequestTarget(null)}
                    aria-label="Close request modal"
                    className="touch-target flex items-center justify-center rounded-xl p-1.5 text-[#66756B] hover:bg-[#F0F5F1]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-[#66756B]">
                    Requested Quantity ({requestTarget.unit})
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max={requestTarget.remaining_quantity}
                    step="any"
                    value={reqQty}
                    onChange={(e) => setReqQty(e.target.value)}
                    required
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 px-3 py-2 text-sm text-[#17251D]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#66756B]">
                      Beneficiaries
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={beneficiariesCount}
                      onChange={(e) => setBeneficiariesCount(e.target.value)}
                      required
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 px-3 py-2 text-sm text-[#17251D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#66756B]">
                      Urgency
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 bg-white px-3 py-2 text-sm text-[#17251D]"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-[#66756B]">
                    Notes for Donor
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Storage readiness or pickup timing notes..."
                    className="mt-1 w-full rounded-xl border border-[#123D2C]/15 px-3 py-2 text-sm text-[#17251D]"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setRequestTarget(null)}
                    className="touch-target flex-1 rounded-xl border border-[#123D2C]/15 px-4 py-2.5 text-xs font-semibold text-[#17251D]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="touch-target flex-1 rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60"
                  >
                    {submitting ? "Submitting..." : "Submit Request"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
