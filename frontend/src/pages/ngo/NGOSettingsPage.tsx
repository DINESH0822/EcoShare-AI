import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";

export function NGOSettingsPage() {
  return (
    <DashboardLayout
      title="NGO Account Settings"
      subtitle="Manage security, primary account contact credentials, and notifications."
    >
      <AccountSettingsPanel />
    </DashboardLayout>
  );
}
