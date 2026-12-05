import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

const STAGES = [
  {
    phase: "01 · Stakeholder Onboarding",
    detail:
      "Donors, NGOs, and Volunteers create role-specific accounts. NGOs submit registration details and supporting documents for administrator verification.",
  },
  {
    phase: "02 · Admin Verification & Governance",
    detail:
      "Administrators review pending NGO profiles, verify documents, approve or reject applications with transparent reasons, and oversee platform accounts.",
  },
  {
    phase: "03 · Surplus Listing & Matching (Upcoming Phase 3)",
    detail:
      "Donors publish surplus batches with pickup windows and storage requirements while verified NGOs request compatible food allocations.",
  },
  {
    phase: "04 · Volunteer Dispatch & AI Forecasting (Upcoming Phases 3–4)",
    detail:
      "Volunteers coordinate pickups and deliveries while historical demand data powers explainable matching and regional demand predictions.",
  },
];

export function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
          Platform Workflow
        </p>
        <h1 className="font-display text-3xl font-extrabold text-[#112a1f] sm:text-4xl">
          How EcoShare AI Coordinates Food Rescue
        </h1>
        <p className="text-base leading-relaxed text-slate-600">
          Each phase builds a secure, accountable workflow from verified onboarding to intelligent
          redistribution.
        </p>
      </div>

      <div className="space-y-4">
        {STAGES.map((stage) => (
          <div
            key={stage.phase}
            className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs"
          >
            <h2 className="font-display text-base font-bold text-emerald-700">{stage.phase}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{stage.detail}</p>
          </div>
        ))}
      </div>

      <Link
        to="/register"
        className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
      >
        Get Started
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
