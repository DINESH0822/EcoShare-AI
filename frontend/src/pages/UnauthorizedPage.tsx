import { ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";

export function UnauthorizedPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-600">
        <ShieldAlert className="h-7 w-7" aria-hidden="true" />
      </div>
      <p className="mt-5 text-xs font-bold uppercase tracking-widest text-amber-700">
        403 · Unauthorized
      </p>
      <h1 className="font-display mt-2 text-2xl font-bold text-[#112a1f] sm:text-3xl">
        Access Restricted
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        Your current account role does not have permission to view this route.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          to="/workspace"
          className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Go to My Dashboard
        </Link>
        <Link
          to="/"
          className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
