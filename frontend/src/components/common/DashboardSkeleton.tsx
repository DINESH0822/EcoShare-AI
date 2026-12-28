interface DashboardSkeletonProps {
  compact?: boolean;
  cards?: number;
}

/**
 * Calibrated layout placeholder matching role dashboard geometry to eliminate
 * layout jumps during asynchronous API fetches.
 */
export function DashboardSkeleton({ compact = false, cards = 4 }: DashboardSkeletonProps) {
  return (
    <div className="space-y-5 sm:space-y-6" aria-busy="true" aria-label="Loading dashboard">
      {/* Hero Banner Placeholder */}
      <div className="eco-shimmer h-40 w-full rounded-3xl border border-[#123D2C]/8 sm:h-44" />

      {/* KPI Cards Placeholder */}
      <div
        className={`grid gap-3 sm:gap-4 ${
          compact ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"
        }`}
      >
        {Array.from({ length: compact ? 3 : cards }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#123D2C]/8 bg-white p-4 shadow-2xs sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="eco-shimmer h-3 w-16 rounded-md" />
              <div className="eco-shimmer h-8 w-8 rounded-xl" />
            </div>
            <div className="eco-shimmer mt-3 h-7 w-14 rounded-lg" />
          </div>
        ))}
      </div>

      {/* Primary Two-Column Panels Placeholder */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#123D2C]/8 bg-white p-5 shadow-2xs">
          <div className="eco-shimmer h-4 w-36 rounded-md" />
          <div className="eco-shimmer mt-4 h-2.5 w-full rounded-full" />
          <div className="mt-4 flex gap-2">
            <div className="eco-shimmer h-6 w-20 rounded-full" />
            <div className="eco-shimmer h-6 w-24 rounded-full" />
          </div>
        </div>
        <div className="rounded-2xl border border-[#123D2C]/8 bg-white p-5 shadow-2xs">
          <div className="eco-shimmer h-4 w-40 rounded-md" />
          <div className="mt-4 space-y-2.5">
            <div className="eco-shimmer h-14 w-full rounded-xl" />
            <div className="eco-shimmer h-14 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
