import { Navigate, useLocation } from "react-router-dom";
import { getAuth } from "../api";

/**
 * Route guard. Not a security boundary (the backend enforces access) -- it keeps
 * users from landing on pages that would only fail or crash for their role.
 */
const RequireRole = ({ roles, children }) => {
  const location = useLocation();
  const auth = getAuth();

  if (!auth) {
    return <Navigate to="/user/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(auth.user.roles)) {
    return <Navigate to="/home" replace />;
  }
  return children;
};

export default RequireRole;
