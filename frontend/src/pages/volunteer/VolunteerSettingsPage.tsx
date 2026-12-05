import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";

export function VolunteerSettingsPage() {
  return (
    <DashboardLayout
      title="Volunteer Account Settings"
      subtitle="Manage security, contact credentials, and notifications."
    >
      <AccountSettingsPanel />
    </DashboardLayout>
  );
}
