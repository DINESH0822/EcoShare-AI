import { useEffect, useState } from "react";
import { Building2, ExternalLink, Eye, FileText, Search } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatusBadge, VerificationBadge } from "../../components/common/StatusBadges";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminService, openProtectedDocument } from "../../services/stakeholderService";
import type { AdminNGORecord, NGOVerificationStatus } from "../../types/phase2";

export function AdminNGOsPage({ pendingOnly = false }: { pendingOnly?: boolean }) {
  const { showToast } = useToast();

  const [items, setItems] = useState<AdminNGORecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<NGOVerificationStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<AdminNGORecord | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const [pendingAction, setPendingAction] = useState<{
    record: AdminNGORecord;
    action: "APPROVE" | "REJECT" | "SUSPEND";
  } | null>(null);
  const [processingAction, setProcessingAction] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    const req = pendingOnly
      ? adminService.listPendingNGOs({
          page,
          limit: 12,
          search: search.trim() || undefined,
        })
      : adminService.listNGOs({
          page,
          limit: 12,
          search: search.trim() || undefined,
          verification_status: statusFilter,
        });

    req
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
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
  }, [pendingOnly, page, search, statusFilter, refreshTick]);

  const openNGODetail = async (ngoId: string) => {
    try {
      const detail = await adminService.getNGODetail(ngoId);
      setSelected(detail);
      setReasonInput("");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    }
  };

  const triggerAction = (record: AdminNGORecord, action: "APPROVE" | "REJECT" | "SUSPEND") => {
    if (action === "REJECT" && !reasonInput.trim()) {
      showToast("Please enter a mandatory rejection reason before rejecting.", "error");
      return;
    }
    setPendingAction({ record, action });
  };

  const confirmVerificationAction = async () => {
    if (!pendingAction) return;
    setProcessingAction(true);
    try {
      const updated = await adminService.verifyNGO(pendingAction.record.ngo.id, {
        action: pendingAction.action,
        reason: reasonInput.trim() || undefined,
      });
      showToast(
        `${updated.ngo.organization_name} status updated to ${updated.ngo.verification_status}.`,
        "success"
      );
      setPendingAction(null);
      setReasonInput("");
      setSelected(updated);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setProcessingAction(false);
    }
  };

  return (
    <DashboardLayout
      title={pendingOnly ? "Pending NGO Verifications" : "NGO Directory & Verification"}
      subtitle={
        pendingOnly
          ? "Review registration details and supporting documents before approving NGOs."
          : "Inspect all registered NGOs, verification statuses, and audit histories."
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-2xs md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              placeholder="Search NGO name, reg. number, email, or city..."
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {!pendingOnly && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value as NGOVerificationStatus | "");
              }}
              aria-label="Filter by verification status"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] focus:border-emerald-600 focus:outline-none"
            >
              <option value="">All Verification Statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          )}
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading NGO applications..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={pendingOnly ? "No pending NGO applications" : "No matching NGOs"}
            description={
              pendingOnly
                ? "All submitted NGO applications have been reviewed."
                : "Try adjusting your search query or verification filter."
            }
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {items.map((record) => (
                <article
                  key={record.ngo.id}
                  className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-[#17251D]">
                        {record.ngo.organization_name}
                      </p>
                      <p className="truncate text-xs text-[#66756B]">
                        {record.ngo.official_email || record.account?.email || "No email"}
                      </p>
                    </div>
                    <VerificationBadge status={record.ngo.verification_status} />
                  </div>
                  <p className="mt-2 text-xs text-[#66756B]">
                    {record.ngo.city || "—"} · Capacity: {record.ngo.daily_capacity_meals} meals/day · Reg:{" "}
                    {record.ngo.registration_number || "N/A"}
                  </p>
                  <div className="mt-3 border-t border-[#123D2C]/10 pt-3">
                    <button
                      type="button"
                      onClick={() => void openNGODetail(record.ngo.id)}
                      className="touch-target inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#123D2C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#16865B]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Inspect &amp; Verify
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white shadow-2xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#123D2C]/10 bg-[#F7FAF8] text-xs font-semibold uppercase text-[#66756B]">
                    <tr>
                      <th className="px-4 py-3">Organization</th>
                      <th className="px-4 py-3">City</th>
                      <th className="px-4 py-3">Capacity</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((record) => (
                      <tr key={record.ngo.id} className="hover:bg-[#E8F5EE]/40">
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#17251D]">
                            {record.ngo.organization_name}
                          </p>
                          <p className="text-xs text-[#66756B]">
                            {record.ngo.official_email || record.account?.email || "No email"} · Reg:{" "}
                            {record.ngo.registration_number || "N/A"}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#66756B]">
                          {record.ngo.city || "—"}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#66756B]">
                          {record.ngo.daily_capacity_meals} meals/day
                        </td>
                        <td className="px-4 py-3.5">
                          <VerificationBadge status={record.ngo.verification_status} />
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => void openNGODetail(record.ngo.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#123D2C]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#17251D] hover:bg-[#F0F5F1]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect &amp; Verify
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-3 text-xs text-[#66756B] shadow-2xs">
              <span>
                Page {page} of {totalPages} ({total} NGOs)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="touch-target rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-1.5 font-medium text-[#17251D] hover:bg-[#F0F5F1] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="touch-target rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-1.5 font-medium text-[#17251D] hover:bg-[#F0F5F1] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}

        {/* Complete NGO Profile Inspection & Verification Panel */}
        {selected && (
          <section className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-lg font-bold text-[#112a1f]">
                    {selected.ngo.organization_name}
                  </h2>
                  <VerificationBadge status={selected.ngo.verification_status} />
                  {selected.account && <StatusBadge status={selected.account.account_status} />}
                </div>
                <p className="text-xs text-slate-500">
                  Contact: {selected.ngo.contact_person || selected.account?.full_name} ·{" "}
                  {selected.ngo.phone_number || selected.account?.phone} ·{" "}
                  {selected.ngo.official_email || selected.account?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close Panel
              </button>
            </div>

            <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-3.5">
                <p className="text-slate-500">Registration</p>
                <p className="mt-1 font-medium text-[#112a1f]">
                  {selected.ngo.registration_type || "Type unspecified"} ·{" "}
                  {selected.ngo.registration_number || "No Reg. No"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-3.5">
                <p className="text-slate-500">Location</p>
                <p className="mt-1 font-medium text-[#112a1f]">
                  {[selected.ngo.address, selected.ngo.city, selected.ngo.state, selected.ngo.pin_code]
                    .filter(Boolean)
                    .join(", ") || "Not provided"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-3.5">
                <p className="text-slate-500">Capacity &amp; Beneficiaries</p>
                <p className="mt-1 font-medium text-[#112a1f]">
                  {selected.ngo.daily_capacity_meals} meals/day · {selected.ngo.beneficiaries_served}{" "}
                  beneficiaries
                </p>
              </div>
            </div>

            {selected.ngo.description && (
              <p className="text-sm leading-relaxed text-slate-600">{selected.ngo.description}</p>
            )}

            {/* Supporting Documents */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Supporting Documents ({selected.ngo.supporting_documents.length})
              </h3>
              {selected.ngo.supporting_documents.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No supporting documents uploaded by this NGO yet.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {selected.ngo.supporting_documents.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() =>
                        void openProtectedDocument(doc.url, doc.original_name).catch((err) =>
                          showToast(extractApiErrorMessage(err), "error")
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#f6fbf8] px-3 py-2 text-xs font-medium text-[#112a1f] hover:bg-emerald-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-emerald-700" />
                      <span>{doc.original_name}</span>
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Verification Action Controls */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Verification Notes / Rejection Reason (mandatory when rejecting)
              </label>
              <textarea
                rows={2}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Enter review notes or specific reason for rejection/suspension..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => triggerAction(selected, "APPROVE")}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Approve NGO
                </button>
                <button
                  type="button"
                  onClick={() => triggerAction(selected, "REJECT")}
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Reject NGO
                </button>
                <button
                  type="button"
                  onClick={() => triggerAction(selected, "SUSPEND")}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Suspend NGO
                </button>
              </div>
            </div>

            {/* Verification History */}
            {selected.ngo.verification_history.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Verification History
                </h3>
                <ul className="space-y-2 text-xs">
                  {[...selected.ngo.verification_history].reverse().map((h, idx) => (
                    <li
                      key={`${h.changed_at}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#f6fbf8] px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <VerificationBadge status={h.status} />
                        <span className="text-slate-700">{h.reason}</span>
                        <span className="text-slate-500">({h.changed_by_name})</span>
                      </div>
                      <span className="text-slate-400">
                        {new Date(h.changed_at).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={`${
          pendingAction?.action === "APPROVE"
            ? "Approve"
            : pendingAction?.action === "REJECT"
              ? "Reject"
              : "Suspend"
        } NGO Application`}
        description={`Confirm ${pendingAction?.action.toLowerCase()} action for "${
          pendingAction?.record.ngo.organization_name ?? ""
        }"?`}
        confirmLabel={
          pendingAction?.action === "APPROVE"
            ? "Confirm Approval"
            : pendingAction?.action === "REJECT"
              ? "Confirm Rejection"
              : "Confirm Suspension"
        }
        tone={pendingAction?.action === "APPROVE" ? "primary" : "danger"}
        isProcessing={processingAction}
        onConfirm={() => void confirmVerificationAction()}
        onCancel={() => setPendingAction(null)}
      />
    </DashboardLayout>
  );
}
