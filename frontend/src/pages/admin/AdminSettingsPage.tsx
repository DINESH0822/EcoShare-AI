import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";

export function AdminSettingsPage() {
  return (
    <DashboardLayout
      title="Admin Settings"
      subtitle="Manage administrator profile, password security, and system notifications."
    >
      <AccountSettingsPanel />
    </DashboardLayout>
  );
}
