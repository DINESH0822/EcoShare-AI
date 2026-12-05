import { Leaf, ShieldCheck, Users } from "lucide-react";
import { Link } from "react-router-dom";

export function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-14 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
          About EcoShare AI
        </p>
        <h1 className="font-display text-3xl font-extrabold text-[#112a1f] sm:text-4xl">
          Building Accountable Food Rescue Infrastructure
        </h1>
        <p className="text-base leading-relaxed text-slate-600">
          EcoShare AI is an end-to-end food waste management and redistribution platform designed
          to unite Food Donors, verified NGOs, Volunteers, and Administrators on a single
          structured network.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
          <Leaf className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="font-display mt-3 text-base font-bold text-[#112a1f]">
            Sustainability Mission
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Prevent edible surplus from entering landfills while improving reliable nutrition access
            for shelters and community kitchens.
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
          <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="font-display mt-3 text-base font-bold text-[#112a1f]">
            Verified NGO Governance
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Every NGO undergoes document submission and administrator review before gaining access
            to redistribution requests.
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
          <Users className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="font-display mt-3 text-base font-bold text-[#112a1f]">
            Multi-Stakeholder Design
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Independent dashboards and profiles for Donors, NGOs, Volunteers, and Admins ensure
            clear operational responsibilities.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          to="/register"
          className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Join EcoShare AI
        </Link>
        <Link
          to="/how-it-works"
          className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          See How It Works
        </Link>
      </div>
    </div>
  );
}
