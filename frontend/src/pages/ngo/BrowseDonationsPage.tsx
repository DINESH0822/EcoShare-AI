import { useEffect, useState, type FormEvent } from "react";
import { Search, ShieldAlert, Utensils } from "lucide-react";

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
          <div className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-2xs md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search
                className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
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
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <select
              value={category}
              onChange={(e) => {
                setPage(1);
                setCategory(e.target.value);
              }}
              aria-label="Filter by food category"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f]"
            >
              <option value="">All Categories</option>
              <option value="COOKED_MEALS">Cooked Meals</option>
              <option value="BAKERY">Bakery</option>
              <option value="PRODUCE">Produce</option>
              <option value="DAIRY">Dairy</option>
              <option value="DRY_GRAINS">Dry Grains</option>
              <option value="BEVERAGES">Beverages</option>
              <option value="OTHER">Other</option>
            </select>

            <input
              type="text"
              placeholder="Filter by city..."
              value={city}
              onChange={(e) => {
                setPage(1);
                setCity(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400"
            />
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
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {items.map((d) => (
                  <article
                    key={d.id}
                    className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#112a1f]">
                          {d.food_name}
                        </h2>
                        {d.match_preview && (
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                            {d.match_preview.score}/100
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {d.food_category.replace(/_/g, " ")} · {d.dietary_type} ·{" "}
                        {d.storage_requirement}
                      </p>
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {d.description || "Ready for coordinated pickup."}
                      </p>
                      <div className="rounded-xl border border-slate-100 bg-[#f6fbf8] p-3 text-xs text-slate-700">
                        <p>
                          Available:{" "}
                          <strong>
                            {d.remaining_quantity} {d.unit}
                          </strong>
                        </p>
                        <p>
                          Pickup: {d.pickup_address}, {d.pickup_city}
                        </p>
                        <p>Expires: {new Date(d.expires_at).toLocaleString()}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openRequestModal(d)}
                      className="mt-4 w-full rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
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

          {/* Request Modal */}
          {requestTarget && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSubmitRequest}
                className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
              >
                <h2 className="font-display text-lg font-bold text-[#112a1f]">
                  Request: {requestTarget.food_name}
                </h2>
                <p className="text-xs text-slate-500">
                  Available: {requestTarget.remaining_quantity} {requestTarget.unit}
                </p>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">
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
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#112a1f]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Beneficiaries
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={beneficiariesCount}
                      onChange={(e) => setBeneficiariesCount(e.target.value)}
                      required
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#112a1f]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600">
                      Urgency
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#112a1f]"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600">
                    Notes for Donor
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Storage readiness or pickup timing notes..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#112a1f]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRequestTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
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
