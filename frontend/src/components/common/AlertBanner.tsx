import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

type AlertVariant = "error" | "success" | "warning" | "info";

interface AlertBannerProps {
  variant?: AlertVariant;
  title?: string;
  message: string;
  className?: string;
}

const VARIANT_STYLES: Record<
  AlertVariant,
  { container: string; iconColor: string; Icon: typeof AlertTriangle }
> = {
  error: {
    container: "border-red-200 bg-red-50 text-red-900",
    iconColor: "text-red-600",
    Icon: XCircle,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-900",
    iconColor: "text-emerald-700",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  info: {
    container: "border-emerald-900/10 bg-emerald-50/60 text-[#112a1f]",
    iconColor: "text-emerald-700",
    Icon: Info,
  },
};

export function AlertBanner({
  variant = "error",
  title,
  message,
  className = "",
}: AlertBannerProps) {
  const { container, iconColor, Icon } = VARIANT_STYLES[variant];

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${container} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <p className="leading-relaxed opacity-95">{message}</p>
      </div>
    </div>
  );
}
