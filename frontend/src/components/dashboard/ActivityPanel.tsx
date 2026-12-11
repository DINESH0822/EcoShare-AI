import { Clock, History } from "lucide-react";

import type { ActivityItem } from "../../types/phase2";
import { EmptyState } from "../common/EmptyState";

export function ActivityPanel({
  items,
  title = "Recent Activity",
}: {
  items: ActivityItem[];
  title?: string;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <History className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#17251D]">{title}</h2>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No activity recorded yet"
          description="Profile updates, authentication events, and verification changes will appear here."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <p className="break-words font-medium text-[#17251D]">{item.description}</p>
                <p className="break-words text-xs text-[#66756B]">{item.action}</p>
              </div>
              <time className="text-[11px] text-[#66756B] sm:shrink-0 sm:text-xs">
                {new Date(item.created_at).toLocaleString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
