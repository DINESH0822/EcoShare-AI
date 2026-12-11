import { useEffect } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useLocation, useNavigate } from "react-router-dom";

const ROOT_MOBILE_PATHS = new Set([
  "/",
  "/login",
  "/donor/dashboard",
  "/ngo/dashboard",
  "/volunteer/dashboard",
  "/admin/dashboard",
]);

/**
 * Intercepts the Android hardware back button inside Capacitor so users navigate
 * cleanly within the mobile router stack and exit only from root tabs.
 */
export function useAndroidBackButton(onRootBackFallback?: () => boolean) {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    const listenerPromise = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (cancelled) return;
      if (onRootBackFallback?.()) {
        return;
      }
      if (!ROOT_MOBILE_PATHS.has(location.pathname) && (canGoBack || window.history.length > 1)) {
        navigate(-1);
        return;
      }
      void CapacitorApp.exitApp();
    });

    return () => {
      cancelled = true;
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate, onRootBackFallback]);
}
