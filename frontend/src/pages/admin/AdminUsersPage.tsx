import { useEffect, useState } from "react";
import { Eye, Search, Users } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { RoleBadge, StatusBadge } from "../../components/common/StatusBadges";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminService } from "../../services/stakeholderService";
import type { AccountStatus, User, UserRole } from "../../types/auth";

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUserDetail, setSelectedUserDetail] = useState<{
    user: User;
    profile: Record<string, unknown> | null;
    history: Array<Record<string, unknown>>;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [pendingStatusAction, setPendingStatusAction] = useState<{
    target: User;
    nextStatus: "ACTIVE" | "SUSPENDED";
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    adminService
      .listUsers({
        page,
        limit: 12,
        search: search.trim() || undefined,
        role: roleFilter,
        account_status: statusFilter,
      })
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
  }, [page, search, roleFilter, statusFilter, refreshTick]);

  const handleViewDetail = async (userId: string) => {
    setDetailLoading(true);
    try {
      const detail = await adminService.getUserDetail(userId);
      setSelectedUserDetail(detail);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const confirmStatusChange = async () => {
    if (!pendingStatusAction) return;
    setUpdatingStatus(true);
    try {
      await adminService.updateUserStatus(pendingStatusAction.target.id, {
        account_status: pendingStatusAction.nextStatus,
      });
      showToast(
        `User ${pendingStatusAction.target.full_name} marked ${pendingStatusAction.nextStatus}.`,
        "success"
      );
      setPendingStatusAction(null);
      setRefreshTick((t) => t + 1);
      if (selectedUserDetail?.user.id === pendingStatusAction.target.id) {
        await handleViewDetail(pendingStatusAction.target.id);
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <DashboardLayout
      title="User Management"
      subtitle="Search, inspect, activate, and suspend platform accounts across all roles."
    >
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
              placeholder="Search name, email, or phone..."
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value as UserRole | "");
            }}
            aria-label="Filter by role"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] focus:border-emerald-600 focus:outline-none"
          >
            <option value="">All Roles</option>
            <option value="DONOR">DONOR</option>
            <option value="NGO">NGO</option>
            <option value="VOLUNTEER">VOLUNTEER</option>
            <option value="ADMIN">ADMIN</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as AccountStatus | "");
            }}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] focus:border-emerald-600 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading users..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No matching users"
            description="Try adjusting your search keywords or role/status filters."
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {items.map((u) => {
                const isSelf = u.id === currentAdmin?.id;
                const isSuspended = u.account_status === "SUSPENDED";
                return (
                  <article
                    key={u.id}
                    className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#17251D]">
                          {u.full_name}
                        </p>
                        <p className="truncate text-xs text-[#66756B]">{u.email}</p>
                        <p className="text-xs text-[#94A198]">{u.phone}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <RoleBadge role={u.role} />
                        <StatusBadge status={u.account_status} />
                      </div>
                    </div>

                    <div className="mt-3 flex gap-2 border-t border-[#123D2C]/10 pt-3">
                      <button
                        type="button"
                        onClick={() => void handleViewDetail(u.id)}
                        className="touch-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3 py-2 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#16865B]" />
                        View
                      </button>
                      {isSuspended ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingStatusAction({ target: u, nextStatus: "ACTIVE" })
                          }
                          className="touch-target flex-1 rounded-xl bg-[#16865B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#123D2C]"
                        >
                          Activate
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isSelf}
                          title={isSelf ? "You cannot suspend your own account" : undefined}
                          onClick={() =>
                            setPendingStatusAction({ target: u, nextStatus: "SUSPENDED" })
                          }
                          className="touch-target flex-1 rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-3 py-2 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white shadow-2xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#123D2C]/10 bg-[#F7FAF8] text-xs font-semibold uppercase text-[#66756B]">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Registered</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((u) => {
                      const isSelf = u.id === currentAdmin?.id;
                      const isSuspended = u.account_status === "SUSPENDED";
                      return (
                        <tr key={u.id} className="hover:bg-[#E8F5EE]/40">
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-[#17251D]">{u.full_name}</p>
                            <p className="text-xs text-[#66756B]">
                              {u.email} · {u.phone}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <RoleBadge role={u.role} />
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusBadge status={u.account_status} />
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#66756B]">
                            {new Date(u.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleViewDetail(u.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#123D2C]/15 bg-white px-2.5 py-1 text-xs font-medium text-[#17251D] hover:bg-[#F0F5F1]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </button>
                              {isSuspended ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingStatusAction({ target: u, nextStatus: "ACTIVE" })
                                  }
                                  className="rounded-lg bg-[#16865B] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#123D2C]"
                                >
                                  Activate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  title={isSelf ? "You cannot suspend your own account" : undefined}
                                  onClick={() =>
                                    setPendingStatusAction({ target: u, nextStatus: "SUSPENDED" })
                                  }
                                  className="rounded-lg border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-2.5 py-1 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Suspend
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-3 text-xs text-[#66756B] shadow-2xs">
              <span>
                Page {page} of {totalPages} ({total} total users)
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

        {/* User Details Panel */}
        {(detailLoading || selectedUserDetail) && (
          <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-xs">
            {detailLoading ? (
              <LoadingSpinner label="Loading user details..." />
            ) : selectedUserDetail ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#112a1f]">
                      {selectedUserDetail.user.full_name}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selectedUserDetail.user.email} · {selectedUserDetail.user.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedUserDetail(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>

                {selectedUserDetail.profile && (
                  <div className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-xs">
                    <p className="mb-2 font-semibold text-emerald-700">Linked Role Profile</p>
                    <pre className="overflow-x-auto text-slate-700">
                      {JSON.stringify(selectedUserDetail.profile, null, 2)}
                    </pre>
                  </div>
                )}

                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-700">Account History</p>
                  {selectedUserDetail.history.length === 0 ? (
                    <p className="text-xs text-slate-500">No recorded history yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-500">
                      {selectedUserDetail.history.map((h) => (
                        <li key={String(h.id)} className="flex justify-between gap-4">
                          <span className="font-medium text-[#112a1f]">{String(h.action)}</span>
                          <span>{new Date(String(h.created_at)).toLocaleString()}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingStatusAction)}
        title={
          pendingStatusAction?.nextStatus === "SUSPENDED"
            ? "Suspend User Account"
            : "Activate User Account"
        }
        description={
          pendingStatusAction?.nextStatus === "SUSPENDED"
            ? `Suspending ${pendingStatusAction.target.full_name} (${pendingStatusAction.target.email}) will block them from signing in or performing platform operations.`
            : `Reactivate ${pendingStatusAction?.target.full_name ?? ""} (${pendingStatusAction?.target.email ?? ""})?`
        }
        confirmLabel={pendingStatusAction?.nextStatus === "SUSPENDED" ? "Suspend" : "Activate"}
        tone={pendingStatusAction?.nextStatus === "SUSPENDED" ? "danger" : "primary"}
        isProcessing={updatingStatus}
        onConfirm={() => void confirmStatusChange()}
        onCancel={() => setPendingStatusAction(null)}
      />
    </DashboardLayout>
  );
}
