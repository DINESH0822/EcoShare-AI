import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

import { RescueStoryStage } from "./rescue-story/RescueStoryStage";

interface HeroAction {
  label: string;
  to: string;
  icon?: LucideIcon;
}

interface RescueHeroBannerProps {
  badgeText: string;
  headline: string;
  description: string;
  primaryAction: HeroAction;
  secondaryAction?: HeroAction;
  impactLabel: string;
  impactValue: string | number;
  impactSubtext: string;
}

export function RescueHeroBanner({
  badgeText,
  headline,
  description,
  primaryAction,
  secondaryAction,
  impactLabel,
  impactValue,
  impactSubtext,
}: RescueHeroBannerProps) {
  const PrimaryIcon = primaryAction.icon;
  const SecondaryIcon = secondaryAction?.icon;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-emerald-900/10 bg-gradient-to-br from-[#eefaf2] via-[#f6fbf8] to-white p-5 shadow-2xs sm:p-6">
      {/* Subtle decorative ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 rounded-full bg-emerald-200/25 blur-3xl"
      />

      <div className="relative space-y-5">
        {/* Compact Wide Header Strip: Role Title, CTAs & Live Metric */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/15 bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              {badgeText}
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-[#112a1f] sm:text-2xl">
                EcoShare{" "}
                <span className="bg-gradient-to-r from-emerald-700 to-teal-500 bg-clip-text text-transparent">
                  AI
                </span>
                <span className="mx-2 text-emerald-700/40 font-normal">|</span>
                <span className="font-bold text-emerald-900/85">{headline}</span>
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm">
                {description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-emerald-900/10 bg-white/95 px-4 py-2.5 shadow-2xs">
              <p className="text-[11px] font-medium text-slate-500">{impactLabel}</p>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-lg font-extrabold text-[#112a1f]">
                  {impactValue}
                </p>
                <span className="text-[11px] font-medium text-emerald-700">{impactSubtext}</span>
              </div>
            </div>

            <Link
              to={primaryAction.to}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800"
            >
              {PrimaryIcon && <PrimaryIcon className="h-4 w-4" />}
              {primaryAction.label}
            </Link>

            {secondaryAction && (
              <Link
                to={secondaryAction.to}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-900/15 bg-white px-4 py-2.5 text-sm font-semibold text-[#112a1f] shadow-2xs transition hover:border-emerald-700/30 hover:bg-emerald-50/50"
              >
                {SecondaryIcon && <SecondaryIcon className="h-4 w-4 text-emerald-700" />}
                {secondaryAction.label}
              </Link>
            )}
          </div>
        </div>

        {/* Full-Width 2.5D Food Rescue Story Animation */}
        <RescueStoryStage />
      </div>
    </section>
  );
}
