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
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
      <div className="mb-4 flex items-center gap-2">
        <History className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#112a1f]">{title}</h2>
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
            <li key={item.id} className="flex items-start justify-between gap-4 py-3 text-sm">
              <div>
                <p className="font-medium text-[#112a1f]">{item.description}</p>
                <p className="text-xs text-slate-500">{item.action}</p>
              </div>
              <time className="shrink-0 text-xs text-slate-400">
                {new Date(item.created_at).toLocaleString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
