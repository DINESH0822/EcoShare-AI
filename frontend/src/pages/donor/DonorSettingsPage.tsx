import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";

export function DonorSettingsPage() {
  return (
    <DashboardLayout
      title="Donor Account Settings"
      subtitle="Manage security, contact credentials, and notifications."
    >
      <AccountSettingsPanel />
    </DashboardLayout>
  );
}
