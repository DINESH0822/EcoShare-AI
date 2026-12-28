import { useEffect, useState } from "react";
import { Bell, Check } from "lucide-react";

import { extractApiErrorMessage } from "../../services/apiClient";
import { NotificationSocketClient } from "../../services/notificationSocket";
import { userService } from "../../services/stakeholderService";
import type { NotificationListData } from "../../types/phase2";
import { AlertBanner } from "../common/AlertBanner";
import { EmptyState } from "../common/EmptyState";
import { LoadingSpinner } from "../common/LoadingSpinner";

export function NotificationsPanel() {
  const [data, setData] = useState<NotificationListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    userService
      .getNotifications()
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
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
  }, [refreshTick]);

  useEffect(() => {
    const client = new NotificationSocketClient((evt) => {
      if (evt.type === "snapshot") {
        setData({ unread_count: evt.unread_count, items: evt.items });
        setLoading(false);
        setError(null);
      } else if (evt.type === "notification") {
        setData((prev) => {
          const curItems = prev?.items ?? [];
          if (curItems.some((item) => item.id === evt.notification.id)) {
            return prev;
          }
          return {
            unread_count: (prev?.unread_count ?? 0) + 1,
            items: [evt.notification, ...curItems].slice(0, 20),
          };
        });
      }
    });
    client.connect();
    return () => client.disconnect();
  }, []);

  const handleMarkRead = async (id: string) => {
    try {
      await userService.markNotificationRead(id);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  return (
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#112a1f]">Notifications</h2>
        </div>
        {data && data.unread_count > 0 && (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            {data.unread_count} unread
          </span>
        )}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading notifications..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Verification updates and platform alerts will appear here when triggered."
        />
      ) : (
        <ul className="space-y-2.5">
          {data.items.map((item) => (
            <li
              key={item.id}
              className={`rounded-xl border p-3.5 text-sm ${
                item.is_read
                  ? "border-slate-200 bg-slate-50/70 text-slate-600"
                  : "border-emerald-200 bg-emerald-50/60 text-[#112a1f]"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-xs leading-relaxed opacity-90">{item.message}</p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </div>
                {!item.is_read && (
                  <button
                    type="button"
                    onClick={() => void handleMarkRead(item.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Check className="h-3 w-3 text-emerald-700" />
                    Mark read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
