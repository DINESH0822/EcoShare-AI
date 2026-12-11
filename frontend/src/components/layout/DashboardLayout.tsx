import type { ReactNode } from "react";

import { MobileAppShell } from "../../mobile/layouts/MobileAppShell";
import { isNativeMobileApp } from "../../shared/utils/platform";
import { WebsiteLayout } from "./WebsiteLayout";

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  backTo?: string;
  mobileFab?: ReactNode;
  children: ReactNode;
}

/**
 * Dual-experience workspace shell:
 * - Native Capacitor Android/iOS -> MobileAppLayout (MobileAppShell)
 * - Web Browser / Vercel -> WebsiteLayout (desktop sidebar & tables)
 */
export function DashboardLayout({
  title,
  subtitle,
  showBack,
  backTo,
  mobileFab,
  children,
}: DashboardLayoutProps) {
  if (isNativeMobileApp()) {
    return (
      <MobileAppShell
        title={title}
        subtitle={subtitle}
        showBack={showBack}
        backTo={backTo}
        fab={mobileFab}
      >
        {children}
      </MobileAppShell>
    );
  }

  return (
    <WebsiteLayout title={title} subtitle={subtitle}>
      {children}
    </WebsiteLayout>
  );
}
