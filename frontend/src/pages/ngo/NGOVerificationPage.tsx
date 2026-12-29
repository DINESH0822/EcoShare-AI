import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatusBadge, VerificationBadge } from "../../components/common/StatusBadges";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { extractApiErrorMessage } from "../../services/apiClient";
import { ngoService } from "../../services/stakeholderService";
import type { NGOVerificationStatusData } from "../../types/phase2";

export function NGOVerificationPage() {
  const [data, setData] = useState<NGOVerificationStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    ngoService
      .getVerificationStatus()
      .then((res) => {
        if (active) setData(res);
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
  }, []);

  return (
    <DashboardLayout
      title="NGO Verification Status"
      subtitle="Review administrator approval status, feedback, and verification audit history."
      showBack
      backTo="/ngo/dashboard"
    >
      {loading ? (
        <LoadingSpinner label="Checking NGO verification status..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold text-[#112a1f]">
                    {data.organization_name}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <VerificationBadge status={data.verification_status} />
                  <StatusBadge status={data.account_status} />
                </div>
              </div>

              <Link
                to="/ngo/profile"
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Manage Documents &amp; Profile
              </Link>
            </div>

            {data.verification_status === "PENDING" && (
              <AlertBanner
                variant="info"
                className="mt-5"
                title="Pending Administrator Review"
                message="Your NGO starts in PENDING status. Only administrators can approve organizations after reviewing registration details and supporting documents."
              />
            )}

            {data.verification_status === "REJECTED" && (
              <AlertBanner
                variant="error"
                className="mt-5"
                title="Application Rejected"
                message={
                  data.rejection_reason ||
                  "Your application was rejected. Update your NGO details/documents and contact support."
                }
              />
            )}

            {data.verification_status === "APPROVED" && (
              <AlertBanner
                variant="success"
                className="mt-5"
                title="Approved Organization"
                message={`Verified on ${
                  data.verified_at ? new Date(data.verified_at).toLocaleString() : "record"
                }. Your NGO is approved to browse available surplus food, submit requests, track deliveries, and view 7-day demand forecasts.`}
              />
            )}
          </section>

          <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
              Verification Audit Timeline
            </h2>
            {data.verification_history.length === 0 ? (
              <p className="text-sm text-slate-500">No verification transitions recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {[...data.verification_history].reverse().map((entry, idx) => (
                  <li
                    key={`${entry.changed_at}-${idx}`}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <VerificationBadge status={entry.status} />
                        <span className="text-xs text-slate-500">by {entry.changed_by_name}</span>
                      </div>
                      <p className="text-xs text-slate-700">{entry.reason}</p>
                    </div>
                    <time className="text-xs text-slate-400">
                      {new Date(entry.changed_at).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </DashboardLayout>
  );
}
