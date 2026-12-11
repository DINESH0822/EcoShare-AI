import { Capacitor } from "@capacitor/core";

const PREVIEW_STORAGE_KEY = "ecoshare_platform_preview";

/**
 * Reliably determine whether EcoShare AI is running inside the native Capacitor
 * runtime (Android / iOS) rather than relying on viewport width.
 *
 * On standard web browsers, an optional `?app=mobile` or `?app=website` query
 * parameter allows QA previewing while defaulting strictly to the Website.
 */
export function isNativeMobileApp(): boolean {
  if (Capacitor.isNativePlatform()) {
    return true;
  }

  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const override = params.get("app");
    if (override === "mobile" || override === "website") {
      try {
        sessionStorage.setItem(PREVIEW_STORAGE_KEY, override);
      } catch {
        // Ignore storage restrictions
      }
      return override === "mobile";
    }
    try {
      return sessionStorage.getItem(PREVIEW_STORAGE_KEY) === "mobile";
    } catch {
      return false;
    }
  }

  return false;
}

export function getRuntimePlatform(): "android" | "ios" | "web" {
  const platform = Capacitor.getPlatform();
  if (platform === "android" || platform === "ios") {
    return platform;
  }
  return "web";
}
