import { Leaf } from "lucide-react";
import { Link } from "react-router-dom";

export function Footer() {
  return (
    <footer className="border-t border-emerald-900/10 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#112a1f]">
            <Leaf className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span className="font-display text-sm font-bold">EcoShare AI</span>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-slate-500">
            AI-powered surplus food rescue and redistribution platform connecting Food Donors,
            NGOs, Volunteers, and Administrators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
          <Link to="/about" className="transition-colors hover:text-emerald-700">
            About
          </Link>
          <Link to="/how-it-works" className="transition-colors hover:text-emerald-700">
            How It Works
          </Link>
          <Link to="/download" className="transition-colors hover:text-emerald-700">
            Android APK
          </Link>
          <Link to="/register" className="transition-colors hover:text-emerald-700">
            Register
          </Link>
          <Link to="/login" className="transition-colors hover:text-emerald-700">
            Sign In
          </Link>
          <span className="text-slate-300">|</span>
          <span className="text-slate-500">Surplus Food Rescue &amp; Redistribution</span>
        </div>
      </div>
    </footer>
  );
}
