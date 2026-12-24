import { MotionConfig } from "framer-motion";
import { BrowserRouter, Outlet, Route, Routes } from "react-router-dom";

import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/routing/ProtectedRoute";
import { RoleRoute } from "./components/routing/RoleRoute";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { MobileLaunchTransition } from "./mobile/components/MobileLaunchTransition";
import { MobileLoginPage } from "./mobile/pages/auth/MobileLoginPage";
import { MobileRegisterPage } from "./mobile/pages/auth/MobileRegisterPage";
import { MobileWelcomePage } from "./mobile/pages/auth/MobileWelcomePage";
import { AboutPage } from "./pages/AboutPage";
import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import { AdminNGOsPage } from "./pages/admin/AdminNGOsPage";
import { AdminOperationsPage } from "./pages/admin/AdminOperationsPage";
import { AdminSettingsPage } from "./pages/admin/AdminSettingsPage";
import { AdminUsersPage } from "./pages/admin/AdminUsersPage";
import { CreateDonationPage } from "./pages/donor/CreateDonationPage";
import { DonorDashboardPage } from "./pages/donor/DonorDashboardPage";
import { DonorDonationDetailPage } from "./pages/donor/DonorDonationDetailPage";
import { DonorDonationsPage } from "./pages/donor/DonorDonationsPage";
import { DonorProfilePage } from "./pages/donor/DonorProfilePage";
import { DonorSettingsPage } from "./pages/donor/DonorSettingsPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { BrowseDonationsPage } from "./pages/ngo/BrowseDonationsPage";
import { NGODashboardPage } from "./pages/ngo/NGODashboardPage";
import { NGODeliveriesPage } from "./pages/ngo/NGODeliveriesPage";
import { NGOProfilePage } from "./pages/ngo/NGOProfilePage";
import { NGORequestsPage } from "./pages/ngo/NGORequestsPage";
import { NGOSettingsPage } from "./pages/ngo/NGOSettingsPage";
import { NGOVerificationPage } from "./pages/ngo/NGOVerificationPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";
import { UnauthorizedPage } from "./pages/UnauthorizedPage";
import { VolunteerDashboardPage } from "./pages/volunteer/VolunteerDashboardPage";
import { VolunteerProfilePage } from "./pages/volunteer/VolunteerProfilePage";
import { VolunteerSettingsPage } from "./pages/volunteer/VolunteerSettingsPage";
import { VolunteerTasksPage } from "./pages/volunteer/VolunteerTasksPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { isNativeMobileApp } from "./shared/utils/platform";

function PublicShell() {
  if (isNativeMobileApp()) {
    return <Outlet />;
  }
  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}

export function App() {
  const nativeMobile = isNativeMobileApp();

  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            {nativeMobile && <MobileLaunchTransition />}
            <Routes>
            {/* Public Routes */}
            <Route element={<PublicShell />}>
              <Route path="/" element={nativeMobile ? <MobileWelcomePage /> : <LandingPage />} />
              <Route path="/about" element={nativeMobile ? <MobileWelcomePage /> : <AboutPage />} />
              <Route path="/how-it-works" element={nativeMobile ? <MobileWelcomePage /> : <HowItWorksPage />} />
              <Route path="/login" element={nativeMobile ? <MobileLoginPage /> : <LoginPage />} />
              <Route
                path="/donor/login"
                element={nativeMobile ? <MobileLoginPage initialRole="DONOR" /> : <LoginPage initialRole="DONOR" />}
              />
              <Route
                path="/ngo/login"
                element={nativeMobile ? <MobileLoginPage initialRole="NGO" /> : <LoginPage initialRole="NGO" />}
              />
              <Route
                path="/volunteer/login"
                element={
                  nativeMobile ? (
                    <MobileLoginPage initialRole="VOLUNTEER" />
                  ) : (
                    <LoginPage initialRole="VOLUNTEER" />
                  )
                }
              />
              <Route
                path="/admin/login"
                element={nativeMobile ? <MobileLoginPage initialRole="ADMIN" /> : <LoginPage initialRole="ADMIN" />}
              />
              <Route path="/register" element={nativeMobile ? <MobileRegisterPage /> : <RegisterPage />} />
              <Route
                path="/donor/register"
                element={
                  nativeMobile ? <MobileRegisterPage initialRole="DONOR" /> : <RegisterPage initialRole="DONOR" />
                }
              />
              <Route
                path="/ngo/register"
                element={
                  nativeMobile ? <MobileRegisterPage initialRole="NGO" /> : <RegisterPage initialRole="NGO" />
                }
              />
              <Route
                path="/volunteer/register"
                element={
                  nativeMobile ? (
                    <MobileRegisterPage initialRole="VOLUNTEER" />
                  ) : (
                    <RegisterPage initialRole="VOLUNTEER" />
                  )
                }
              />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />
            </Route>

            {/* Role Redirect Hub */}
            <Route
              path="/workspace"
              element={
                <ProtectedRoute>
                  <WorkspacePage />
                </ProtectedRoute>
              }
            />

            {/* Donor Routes */}
            <Route
              path="/donor/dashboard"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <DonorDashboardPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/donations/new"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <CreateDonationPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/donations"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <DonorDonationsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/donations/:donationId"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <DonorDonationDetailPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/profile"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <DonorProfilePage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/donor/settings"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["DONOR"]}>
                    <DonorSettingsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            {/* NGO Routes */}
            <Route
              path="/ngo/dashboard"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGODashboardPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/browse"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <BrowseDonationsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/requests"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGORequestsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/deliveries"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGODeliveriesPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/profile"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGOProfilePage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/verification"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGOVerificationPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/ngo/settings"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["NGO"]}>
                    <NGOSettingsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            {/* Volunteer Routes */}
            <Route
              path="/volunteer/dashboard"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["VOLUNTEER"]}>
                    <VolunteerDashboardPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/volunteer/tasks"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["VOLUNTEER"]}>
                    <VolunteerTasksPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/volunteer/profile"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["VOLUNTEER"]}>
                    <VolunteerProfilePage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/volunteer/settings"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["VOLUNTEER"]}>
                    <VolunteerSettingsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            {/* Admin Routes */}
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminDashboardPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/operations"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminOperationsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminUsersPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/ngos"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminNGOsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/ngos/pending"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminNGOsPage pendingOnly />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute>
                  <RoleRoute allowedRoles={["ADMIN"]}>
                    <AdminSettingsPage />
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="*"
              element={
                nativeMobile ? (
                  <MobileWelcomePage />
                ) : (
                  <AppLayout>
                    <NotFoundPage />
                  </AppLayout>
                )
              }
            />
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
