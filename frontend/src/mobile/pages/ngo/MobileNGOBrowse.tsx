import { useEffect, useState, type FormEvent } from "react";
import { Clock, MapPin, Search, ShieldAlert, Utensils, X } from "lucide-react";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { donationService } from "../../../services/redistributionService";
import type { DonationRecord, RequestUrgency } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

const CAT_CHIPS = [
  { value: "", label: "All" },
  { value: "COOKED_MEALS", label: "Cooked" },
  { value: "BAKERY", label: "Bakery" },
  { value: "PRODUCE", label: "Produce" },
  { value: "DAIRY", label: "Dairy" },
  { value: "DRY_GRAINS", label: "Grains" },
  { value: "BEVERAGES", label: "Drinks" },
];

export function MobileNGOBrowse() {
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
    if (!isApprovedNGO) return;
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

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setSubmitting(true);
    try {
      await donationService.submitRequest(requestTarget.id, {
        requested_quantity: Number(reqQty),
        beneficiaries_count: Number(beneficiariesCount),
        urgency,
        notes: notes.trim(),
      });
      showToast("Food request sent to donor.", "success");
      setRequestTarget(null);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MobileAppShell title="Discover Food" subtitle="Verified surplus listings">
      {!isApprovedNGO ? (
        <div className="rounded-3xl border border-[#D99A24]/30 bg-[#D99A24]/10 p-5 text-sm text-[#17251D]">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#D99A24]" />
            <div>
              <p className="font-display font-bold">NGO Approval Required</p>
              <p className="mt-1 text-xs text-[#66756B]">
                Only approved NGOs can request food. Status:{" "}
                <strong>{user?.profile?.verification_status ?? "PENDING"}</strong>.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2.5 rounded-3xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[#94A198]" />
              <input
                type="search"
                placeholder="Search meals or food items..."
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                className="min-h-[44px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] pr-3.5 pl-10 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="City filter (optional)..."
              value={city}
              onChange={(e) => {
                setPage(1);
                setCity(e.target.value);
              }}
              className="min-h-[42px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3.5 text-xs"
            />
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {CAT_CHIPS.map((c) => (
                <button
                  key={c.value || "all"}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setCategory(c.value);
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    category === c.value ? "bg-[#0F3828] text-white" : "bg-[#F0F5F1] text-[#66756B]"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {error && <AlertBanner variant="error" message={error} />}

          {loading ? (
            <LoadingSpinner label="Searching surplus food..." />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Utensils}
              title="No matching donations"
              description="Broaden your category or city filter."
            />
          ) : (
            <div className="space-y-3">
              {items.map((d) => (
                <article
                  key={d.id}
                  className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#17251D]">{d.food_name}</h2>
                    {d.match_preview && (
                      <span className="shrink-0 rounded-full bg-[#E2F3EA] px-2.5 py-0.5 text-xs font-bold text-[#0F3828]">
                        {d.match_preview.score}/100
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#66756B]">
                    {d.food_category.replace(/_/g, " ")} · {d.dietary_type} · {d.storage_requirement}
                  </p>
                  <div className="mt-3 space-y-1 rounded-2xl bg-[#F7FAF8] p-3 text-xs">
                    <p>
                      Available:{" "}
                      <strong className="text-[#16865B]">
                        {d.remaining_quantity} {d.unit}
                      </strong>
                    </p>
                    <p className="flex items-center gap-1 text-[#66756B]">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#16865B]" />
                      {d.pickup_address}, {d.pickup_city}
                    </p>
                    <p className="flex items-center gap-1 text-[#66756B]">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#D99A24]" />
                      Expires {new Date(d.expires_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestTarget(d);
                      setReqQty(String(d.remaining_quantity));
                      setNotes("");
                    }}
                    className="touch-target mt-3 w-full rounded-2xl bg-[#16865B] py-3 text-xs font-bold text-white active:bg-[#0F3828]"
                  >
                    Request Food
                  </button>
                </article>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-xs text-[#66756B]">
                  <span>
                    Page {page} / {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded-xl border border-[#123D2C]/15 px-3 py-1.5 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded-xl border border-[#123D2C]/15 px-3 py-1.5 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {requestTarget && (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F3828]/50 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSubmitRequest}
                className="pb-safe w-full max-w-lg space-y-4 rounded-t-3xl bg-white p-5 shadow-2xl"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#17251D]">
                      Request: {requestTarget.food_name}
                    </h2>
                    <p className="text-xs text-[#66756B]">
                      Available: {requestTarget.remaining_quantity} {requestTarget.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRequestTarget(null)}
                    aria-label="Close"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F0F5F1]"
                  >
                    <X className="h-4.5 w-4.5" />
                  </button>
                </div>

                <input
                  type="number"
                  min="0.5"
                  max={requestTarget.remaining_quantity}
                  step="any"
                  value={reqQty}
                  onChange={(e) => setReqQty(e.target.value)}
                  required
                  aria-label="Requested quantity"
                  className="min-h-[44px] w-full rounded-2xl border border-[#123D2C]/15 px-3.5 text-sm"
                />

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    min="1"
                    value={beneficiariesCount}
                    onChange={(e) => setBeneficiariesCount(e.target.value)}
                    required
                    aria-label="Beneficiaries"
                    className="min-h-[44px] rounded-2xl border border-[#123D2C]/15 px-3.5 text-sm"
                  />
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as RequestUrgency)}
                    aria-label="Urgency"
                    className="min-h-[44px] rounded-2xl border border-[#123D2C]/15 bg-white px-3 text-sm"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Pickup timing or storage notes..."
                  className="w-full rounded-2xl border border-[#123D2C]/15 px-3.5 py-2 text-sm"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target w-full rounded-2xl bg-[#16865B] py-3.5 text-sm font-bold text-white"
                >
                  {submitting ? "Submitting..." : "Submit Request"}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </MobileAppShell>
  );
}
