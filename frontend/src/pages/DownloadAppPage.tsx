import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  HelpCircle,
  MapPin,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useToast } from "../context/ToastContext";
import ecoshareLogo from "../mobile/assets/ecoshare-logo.png";
import {
  ANDROID_APK_FILENAME,
  ANDROID_APK_METADATA,
  ANDROID_APK_MIN_OS,
  ANDROID_APK_RELEASE_DATE,
  ANDROID_APK_SHA256,
  ANDROID_APK_SIGNING_LABEL,
  ANDROID_APK_SIZE_BYTES,
  ANDROID_APK_SIZE_LABEL,
  ANDROID_APK_URL,
  ANDROID_APK_VERSION,
  ANDROID_APP_PACKAGE,
  CANONICAL_ANDROID_DOWNLOAD_URL,
  CANONICAL_WEB_APP_URL,
  PROJECT_SUPPORT_URL,
} from "../shared/constants/appLinks";
import {
  ECO_TRANSITIONS,
  ecoFadeRiseVariants,
  ecoStaggerContainerVariants,
  ecoStaggerItemVariants,
} from "../shared/motion/tokens";

const INSTALL_STEPS = [
  {
    step: "01",
    title: "Download & Verify Checksum",
    description: `Download ${ANDROID_APK_FILENAME} (${ANDROID_APK_SIZE_LABEL}) directly from ${CANONICAL_ANDROID_DOWNLOAD_URL} and compare its SHA-256 digest with the verified hash shown on this page.`,
  },
  {
    step: "02",
    title: "Confirm Device Eligibility",
    description: `Requires ${ANDROID_APK_MIN_OS} on a device permitting external APK installs. If Play Protect or your device blocks the package with a security warning, stop installation rather than bypassing warnings.`,
  },
  {
    step: "03",
    title: "Sign In — Or Use the Web App",
    description:
      "Open EcoShare AI with your Donor, NGO, Volunteer, or Admin account. On restricted devices, open the responsive EcoShare AI Web Application directly in your mobile browser with zero installation.",
  },
];

const APP_FEATURES = [
  {
    icon: Smartphone,
    title: "Native Android Experience",
    detail:
      "Dedicated mobile shell with bottom navigation, hardware back-button support, and smooth portal flows.",
  },
  {
    icon: Truck,
    title: "Live Volunteer GPS & Geofencing",
    detail:
      "Stream active GPS telemetry along OSRM road routes with arrival detection while the tracking screen stays open.",
  },
  {
    icon: Sparkles,
    title: "EcoBot & Confirmation Cards",
    detail:
      "Inspect live donations, requests, and allocations through EcoBot with explicit user confirmation before any state change.",
  },
  {
    icon: MapPin,
    title: "Shared Backend & Real-Time Alerts",
    detail:
      "Connects directly to the same FastAPI + MongoDB Atlas platform and real-time WebSocket updates as the website.",
  },
];

export function DownloadAppPage() {
  const { showToast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const isVerifiedRelease =
    ANDROID_APK_METADATA.releaseStatus === "VERIFIED_RELEASE" &&
    !ANDROID_APK_METADATA.isDebugSigned;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(CANONICAL_ANDROID_DOWNLOAD_URL, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#112a1f",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copied to clipboard.`, "success");
    } catch {
      showToast(`Unable to copy automatically — copy ${label} manually.`, "info");
    }
  };

  return (
    <div className="divide-y divide-emerald-900/10">
      <section className="bg-gradient-to-br from-emerald-50/90 via-[#f6fbf8] to-white">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <motion.div
            variants={ecoFadeRiseVariants}
            initial="hidden"
            animate="visible"
            className="grid gap-10 lg:grid-cols-12 lg:items-start"
          >
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs">
                <Smartphone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Android Companion · Package {ANDROID_APP_PACKAGE}
              </div>

              <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#112a1f] sm:text-5xl lg:leading-[1.1]">
                Download EcoShare AI{" "}
                <span className="block text-emerald-700">for Android.</span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                Android mobile companion for Food Donors, verified NGOs, delivery Volunteers, and
                platform Admins — connected to the same FastAPI + MongoDB Atlas backend as{" "}
                <span className="font-medium text-[#112a1f]">{CANONICAL_WEB_APP_URL}</span>.
              </p>

              {ANDROID_APK_METADATA.isDebugSigned && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-xs leading-relaxed text-amber-950">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="font-bold">
                        QA / Internal Testing Build (Debug-Signed) — Not a Production Play Release
                      </p>
                      <p className="text-amber-900">
                        This APK is signed with an Android debug certificate for controlled QA
                        testing on permitted devices. A verified production release APK signed with
                        a permanent release certificate will only replace this file after signature,
                        checksum, and handset verification succeed.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={ANDROID_APK_URL}
                  download={ANDROID_APK_FILENAME}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {isVerifiedRelease
                    ? `Download Release APK (${ANDROID_APK_SIZE_LABEL})`
                    : `Download QA APK (${ANDROID_APK_SIZE_LABEL})`}
                </a>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(CANONICAL_ANDROID_DOWNLOAD_URL, "Official download link")
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-[#112a1f] shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <Copy className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Copy Share Link
                </button>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-700/20 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                >
                  <Globe className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Use Web App Instead
                </Link>
              </div>

              <div className="flex flex-wrap gap-2.5 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  {ANDROID_APK_MIN_OS}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  {ANDROID_APK_VERSION} · Released {ANDROID_APK_RELEASE_DATE}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                    isVerifiedRelease
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {isVerifiedRelease ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  )}
                  {ANDROID_APK_SIGNING_LABEL}
                </span>
              </div>

              <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    SHA-256 Checksum ({ANDROID_APK_FILENAME})
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(ANDROID_APK_SHA256, "SHA-256 checksum")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy Checksum
                  </button>
                </div>
                <p className="mt-2 break-all rounded-xl bg-[#f6fbf8] px-3 py-2 font-mono text-[11px] text-[#112a1f]">
                  {ANDROID_APK_SHA256}
                </p>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-3xl border border-emerald-900/15 bg-gradient-to-br from-[#091D15] via-[#0F3828] to-[#123D2C] p-6 text-white shadow-xl">
                <div className="flex items-center gap-3.5">
                  <img
                    src={ecoshareLogo}
                    alt="EcoShare AI Android App Icon"
                    className="h-14 w-14 rounded-2xl border border-white/20 object-cover shadow-md"
                  />
                  <div>
                    <p className="font-display text-lg font-bold">EcoShare AI</p>
                    <p className="text-xs text-[#A6E8C7]">Rescue · Redistribute · Nourish</p>
                  </div>
                </div>

                <dl className="mt-5 space-y-2.5 border-t border-white/15 pt-4 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Installer File</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_FILENAME}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Version &amp; Code</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_VERSION}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Release Date</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_RELEASE_DATE}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Release Signing</dt>
                    <dd
                      className={`text-right font-semibold ${
                        isVerifiedRelease ? "text-emerald-200" : "text-amber-200"
                      }`}
                    >
                      {isVerifiedRelease ? "Verified Release-Signed" : "QA Debug-Signed"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Minimum Android SDK</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_MIN_OS}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">File Size</dt>
                    <dd className="font-semibold text-white">
                      {ANDROID_APK_SIZE_LABEL} ({ANDROID_APK_SIZE_BYTES})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#A9DBC2]">Application ID</dt>
                    <dd className="font-mono text-white">{ANDROID_APP_PACKAGE}</dd>
                  </div>
                </dl>

                <div className="mt-5 rounded-2xl bg-white/10 p-3.5 text-[11px] leading-relaxed text-[#CDE8DA]">
                  Prefer not to sideload an APK? Every Donor, NGO, Volunteer, and Admin feature works
                  directly in Chrome/Firefox on mobile at{" "}
                  <span className="font-semibold text-white">{CANONICAL_WEB_APP_URL}</span>.
                </div>
              </div>

              <div className="rounded-3xl border border-emerald-900/10 bg-white p-5 shadow-2xs">
                <div className="flex items-center gap-4">
                  <div className="shrink-0 overflow-hidden rounded-2xl border border-emerald-900/10 bg-white p-2">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR code for ${CANONICAL_ANDROID_DOWNLOAD_URL}`}
                        className="h-28 w-28"
                      />
                    ) : (
                      <div className="flex h-28 w-28 items-center justify-center bg-slate-50 text-slate-400">
                        <QrCode className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      Scan From Another Phone
                    </p>
                    <p className="text-sm font-semibold text-[#112a1f]">
                      Official Production Download Page
                    </p>
                    <p className="break-all font-mono text-[11px] text-emerald-800">
                      {CANONICAL_ANDROID_DOWNLOAD_URL}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Point any phone camera at this QR code to open the canonical download page.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            {isVerifiedRelease ? "Verified Release Installation" : "QA vs Public Releases"}
          </p>
          <h2 className="font-display text-2xl font-bold text-[#112a1f]">
            Safe Installation Overview
          </h2>
          <p className="text-sm text-slate-600">
            Not all Android devices support third-party web APK installs. Devices enforced by enterprise
            policies or Android Advanced Protection must use Google Play or the EcoShare AI Web App.
          </p>
        </div>

        <motion.div
          variants={ecoStaggerContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mt-8 grid gap-5 md:grid-cols-3"
        >
          {INSTALL_STEPS.map((item) => (
            <motion.div
              key={item.step}
              variants={ecoStaggerItemVariants}
              className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs"
            >
              <span className="font-display text-xs font-bold tracking-widest text-emerald-700">
                STEP {item.step}
              </span>
              <h3 className="font-display mt-2 text-base font-bold text-[#112a1f]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Android Security &amp; Compatibility Boundaries
          </p>
          <h2 className="font-display text-2xl font-bold text-[#112a1f]">
            Play Protect Warnings, Advanced Protection &amp; Web Fallback
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            EcoShare AI respects built-in Android security controls. Do not disable Play Protect or
            bypass security warnings on your device — review how each safeguard applies:
          </p>
        </div>

        <div className="mt-7 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
            <div className="flex items-center gap-2 text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold">Google Play Protect Warnings</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              {isVerifiedRelease ? (
                <>
                  Play Protect scans packages installed outside Google Play and may warn when an APK
                  is distributed via the web rather than the Play Store. If Play Protect flags or
                  blocks installation,{" "}
                  <span className="font-semibold">stop rather than overriding the warning</span> and
                  use the web app until Google Play distribution is available.
                </>
              ) : (
                <>
                  Play Protect scans apps installed outside Google Play and shows warnings when a
                  package lacks Play Store verification or carries a debug QA signature. If Play
                  Protect flags or blocks installation,{" "}
                  <span className="font-semibold">stop rather than overriding the warning</span> and
                  use the web app until an official release-signed / Google Play build is published.
                </>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5">
            <div className="flex items-center gap-2 text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold">Android Advanced Protection</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              Unlike individual Play Protect warnings, Google&apos;s{" "}
              <span className="font-semibold">Advanced Protection</span> enforces system-wide rules
              blocking third-party web <code>.apk</code> installations outside Google Play, ADB, or
              OEM app stores. Some devices simply cannot sideload web APKs; use the mobile web app
              below on affected devices.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2 text-[#112a1f]">
              <HelpCircle className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold">Signature Conflicts &amp; OS Floor</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              Supported devices must run <span className="font-semibold">{ANDROID_APK_MIN_OS}</span>{" "}
              (older Android versions are incompatible).{" "}
              {isVerifiedRelease
                ? 'Devices running an earlier test build signed with a different certificate cannot upgrade in place ("App not installed") — uninstall the older build cleanly once before installing this release APK.'
                : 'Upgrading between a QA debug-signed APK and a future release-signed APK produces a signature conflict ("App not installed"), requiring uninstalling the older build cleanly first.'}
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-5 sm:grid-cols-2">
          {APP_FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <motion.div
                key={feat.title}
                whileHover={{ y: -2 }}
                transition={ECO_TRANSITIONS.fast}
                className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="font-display mt-3 text-base font-bold text-[#112a1f]">
                  {feat.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{feat.detail}</p>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6">
          <div>
            <h2 className="font-display text-lg font-bold text-[#112a1f]">
              Recommended Alternative: EcoShare AI Web Application
            </h2>
            <p className="text-sm text-slate-600">
              Works on every mobile browser without sideloading or APK permissions, or report device
              compatibility notes on GitHub Issues.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={PROJECT_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/20 bg-white px-4 py-2.5 text-sm font-semibold text-[#112a1f] transition-colors hover:bg-emerald-50"
            >
              Report Issue
              <ExternalLink className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              Open Web App
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
