import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { isNativeMobileApp } from "../../shared/utils/platform";

export function AdminSettingsPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const nativeMobile = isNativeMobileApp();

  return (
    <DashboardLayout
      title="Admin Settings"
      subtitle="Manage administrator profile, password security, and system notifications."
    >
      <div className="space-y-4">
        <AccountSettingsPanel />
        {nativeMobile && (
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate("/", { replace: true });
            }}
            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border border-[#D94F4F]/25 bg-white py-3.5 text-xs font-bold text-[#D94F4F]"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        )}
      </div>
    </DashboardLayout>
  );
}
