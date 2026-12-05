import { Navigate } from "react-router-dom";

import { LoadingSpinner } from "../components/common/LoadingSpinner";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../utils/roleRoutes";

export function WorkspacePage() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner label="Loading workspace..." fullScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getDashboardPathForRole(user.role)} replace />;
}
