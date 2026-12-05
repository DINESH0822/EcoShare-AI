import { Compass } from "lucide-react";
import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-24 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-200 bg-white text-emerald-700 shadow-2xs">
        <Compass className="h-7 w-7" aria-hidden="true" />
      </div>
      <p className="mt-5 text-xs font-bold uppercase tracking-widest text-emerald-700">
        404 · Not Found
      </p>
      <h1 className="font-display mt-2 text-2xl font-bold text-[#112a1f] sm:text-3xl">
        Page Not Found
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        The page you requested does not exist or has moved.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Back to Home
        </Link>
        <Link
          to="/login"
          className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          Sign In
        </Link>
      </div>
    </div>
  );
}
