import { lazy, Suspense, type ComponentType } from "react";
import { MotionConfig } from "framer-motion";
import { BrowserRouter, Outlet, Route, Routes } from "react-router-dom";

import { LoadingSpinner } from "./components/common/LoadingSpinner";
import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/routing/ProtectedRoute";
import { RoleRoute } from "./components/routing/RoleRoute";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { MobileLaunchTransition } from "./mobile/components/MobileLaunchTransition";
import { MobileWelcomePage } from "./mobile/pages/auth/MobileWelcomePage";
import { isNativeMobileApp } from "./shared/utils/platform";

function lazyNamed<TProps extends Record<string, unknown>>(
  loader: () => Promise<Record<string, unknown>>,
  exportName: string
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as ComponentType<TProps> };
  });
}

const MobileLoginPage = lazyNamed<{ initialRole?: "DONOR" | "NGO" | "VOLUNTEER" | "ADMIN" }>(
  () => import("./mobile/pages/auth/MobileLoginPage"),
  "MobileLoginPage"
);
const MobileRegisterPage = lazyNamed<{ initialRole?: "DONOR" | "NGO" | "VOLUNTEER" | "ADMIN" }>(
  () => import("./mobile/pages/auth/MobileRegisterPage"),
  "MobileRegisterPage"
);
const LandingPage = lazyNamed(() => import("./pages/LandingPage"), "LandingPage");
const LoginPage = lazyNamed<{ initialRole?: "DONOR" | "NGO" | "VOLUNTEER" | "ADMIN" }>(
  () => import("./pages/LoginPage"),
  "LoginPage"
);
const AboutPage = lazyNamed(() => import("./pages/AboutPage"), "AboutPage");
const DownloadAppPage = lazyNamed(() => import("./pages/DownloadAppPage"), "DownloadAppPage");
const HowItWorksPage = lazyNamed(() => import("./pages/HowItWorksPage"), "HowItWorksPage");
const NotFoundPage = lazyNamed(() => import("./pages/NotFoundPage"), "NotFoundPage");
const RegisterPage = lazyNamed(() => import("./pages/RegisterPage"), "RegisterPage");
const UnauthorizedPage = lazyNamed(() => import("./pages/UnauthorizedPage"), "UnauthorizedPage");
const WorkspacePage = lazyNamed(() => import("./pages/WorkspacePage"), "WorkspacePage");

const AdminDashboardPage = lazyNamed(() => import("./pages/admin/AdminDashboardPage"), "AdminDashboardPage");
const AdminNGOsPage = lazyNamed<{ pendingOnly?: boolean }>(() => import("./pages/admin/AdminNGOsPage"), "AdminNGOsPage");
const AdminOperationsPage = lazyNamed(() => import("./pages/admin/AdminOperationsPage"), "AdminOperationsPage");
const AdminSettingsPage = lazyNamed(() => import("./pages/admin/AdminSettingsPage"), "AdminSettingsPage");
const AdminUsersPage = lazyNamed(() => import("./pages/admin/AdminUsersPage"), "AdminUsersPage");

const CreateDonationPage = lazyNamed(() => import("./pages/donor/CreateDonationPage"), "CreateDonationPage");
const DonorDashboardPage = lazyNamed(() => import("./pages/donor/DonorDashboardPage"), "DonorDashboardPage");
const DonorDonationDetailPage = lazyNamed(() => import("./pages/donor/DonorDonationDetailPage"), "DonorDonationDetailPage");
const DonorDonationsPage = lazyNamed(() => import("./pages/donor/DonorDonationsPage"), "DonorDonationsPage");
const DonorProfilePage = lazyNamed(() => import("./pages/donor/DonorProfilePage"), "DonorProfilePage");
const DonorSettingsPage = lazyNamed(() => import("./pages/donor/DonorSettingsPage"), "DonorSettingsPage");

const BrowseDonationsPage = lazyNamed(() => import("./pages/ngo/BrowseDonationsPage"), "BrowseDonationsPage");
const NGODashboardPage = lazyNamed(() => import("./pages/ngo/NGODashboardPage"), "NGODashboardPage");
const NGODeliveriesPage = lazyNamed(() => import("./pages/ngo/NGODeliveriesPage"), "NGODeliveriesPage");
const NGOProfilePage = lazyNamed(() => import("./pages/ngo/NGOProfilePage"), "NGOProfilePage");
const NGORequestsPage = lazyNamed(() => import("./pages/ngo/NGORequestsPage"), "NGORequestsPage");
const NGOSettingsPage = lazyNamed(() => import("./pages/ngo/NGOSettingsPage"), "NGOSettingsPage");
const NGOVerificationPage = lazyNamed(() => import("./pages/ngo/NGOVerificationPage"), "NGOVerificationPage");

const VolunteerDashboardPage = lazyNamed(() => import("./pages/volunteer/VolunteerDashboardPage"), "VolunteerDashboardPage");
const VolunteerProfilePage = lazyNamed(() => import("./pages/volunteer/VolunteerProfilePage"), "VolunteerProfilePage");
const VolunteerSettingsPage = lazyNamed(() => import("./pages/volunteer/VolunteerSettingsPage"), "VolunteerSettingsPage");
const VolunteerTasksPage = lazyNamed(() => import("./pages/volunteer/VolunteerTasksPage"), "VolunteerTasksPage");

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
            <Suspense fallback={<LoadingSpinner fullScreen label="Loading EcoShare..." />}>
              <Routes>
            {/* Public Routes */}
            <Route element={<PublicShell />}>
              <Route path="/" element={nativeMobile ? <MobileWelcomePage /> : <LandingPage />} />
              <Route path="/about" element={nativeMobile ? <MobileWelcomePage /> : <AboutPage />} />
              <Route path="/download" element={nativeMobile ? <MobileWelcomePage /> : <DownloadAppPage />} />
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
            </Suspense>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}

export default App;
