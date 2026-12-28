import { motion } from "framer-motion";
import {
  CheckCircle2,
  Copy,
  Download,
  MapPin,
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
  ANDROID_APK_SIZE_LABEL,
  ANDROID_APK_URL,
  ANDROID_APP_PACKAGE,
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
    title: "Download the APK",
    description: `Tap "Download Android APK" above to save ${ANDROID_APK_FILENAME} (${ANDROID_APK_SIZE_LABEL}) directly to your phone.`,
  },
  {
    step: "02",
    title: "Allow Browser Install",
    description:
      'Open the downloaded file. When Android asks, tap Settings -> enable "Allow from this source" once for your browser or Files app.',
  },
  {
    step: "03",
    title: "Install & Sign In",
    description:
      "Tap Install, open EcoShare AI, and sign in with your existing Donor, NGO, Volunteer, or Admin account.",
  },
];

const APP_FEATURES = [
  {
    icon: Smartphone,
    title: "Native Android Experience",
    detail: "Bottom tab navigation, hardware back-button support, and smooth Framer Motion launch & portal flows.",
  },
  {
    icon: Truck,
    title: "Live Volunteer GPS & Geofencing",
    detail: "Broadcast device location along OSRM road routes with arrival detection and throughput telemetry.",
  },
  {
    icon: Sparkles,
    title: "EcoBot & Confirmation Cards",
    detail: "Ask EcoBot about live donations or requests and confirm supported workflow actions safely on mobile.",
  },
  {
    icon: MapPin,
    title: "Shared Backend & Real-Time Alerts",
    detail: "Connects to the exact same FastAPI + MongoDB Atlas platform and live WebSocket alerts as the website.",
  },
];

export function DownloadAppPage() {
  const { showToast } = useToast();

  const handleCopyDownloadLink = async () => {
    const shareUrl = `${window.location.origin}/download`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Download page link copied to clipboard.", "success");
    } catch {
      showToast("Copy link from your browser address bar.", "info");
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
            className="grid gap-10 lg:grid-cols-12 lg:items-center"
          >
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs">
                <Smartphone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Android Application · Package {ANDROID_APP_PACKAGE}
              </div>

              <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#112a1f] sm:text-5xl lg:leading-[1.1]">
                Download EcoShare AI{" "}
                <span className="block text-emerald-700">for Android.</span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                Get the mobile food-rescue companion built for field donors, verified NGOs,
                delivery volunteers, and platform admins — synced directly with the live EcoShare
                backend.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={ANDROID_APK_URL}
                  download={ANDROID_APK_FILENAME}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Android APK ({ANDROID_APK_SIZE_LABEL})
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyDownloadLink()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-[#112a1f] shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <Copy className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Copy Share Link
                </button>
              </div>

              <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Android 7.0+ compatible
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  Verified Capacitor Debug Build
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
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

                <dl className="mt-6 space-y-3 border-t border-white/15 pt-5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-[#A9DBC2]">Installer File</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_FILENAME}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#A9DBC2]">File Size</dt>
                    <dd className="font-semibold text-white">{ANDROID_APK_SIZE_LABEL}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#A9DBC2]">Application ID</dt>
                    <dd className="font-mono text-white">{ANDROID_APP_PACKAGE}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[#A9DBC2]">Role Support</dt>
                    <dd className="font-semibold text-white">Donor · NGO · Volunteer · Admin</dd>
                  </div>
                </dl>

                <div className="mt-5 rounded-2xl bg-white/10 p-3.5 text-[11px] leading-relaxed text-[#CDE8DA]">
                  Already using the web dashboard? All credentials, active donations, live GPS
                  deliveries, and notifications sync automatically between mobile and web.
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Quick Installation Guide
          </p>
          <h2 className="font-display text-2xl font-bold text-[#112a1f]">
            Install on Android in 3 Steps
          </h2>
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
              Prefer using EcoShare AI on desktop?
            </h2>
            <p className="text-sm text-slate-600">
              Sign in directly in your browser using any stakeholder portal.
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
          >
            Open Web Portal
          </Link>
        </div>
      </section>
    </div>
  );
}
