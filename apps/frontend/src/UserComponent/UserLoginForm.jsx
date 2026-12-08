import { useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { apiPost, setAuth } from "../api";
import { notifyError, notifySuccess } from "../utils/notify";

const UserLoginForm = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get("expired") === "1";

  const [loginRequest, setLoginRequest] = useState({ role: "", emailId: "", password: "" });
  const [submitting, setSubmitting] = useState(false);

  const handleUserInput = (e) => {
    setLoginRequest({ ...loginRequest, [e.target.name]: e.target.value });
  };

  const loginAction = async (e) => {
    e.preventDefault();
    if (!loginRequest.role) {
      notifyError("Please select your role.");
      return;
    }
    if (!loginRequest.emailId || !loginRequest.password) {
      notifyError("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiPost("/api/user/login", loginRequest);
      if (!res.jwtToken || !res.user) {
        notifyError(res.responseMessage || "Login failed.");
        return;
      }
      setAuth(res.user, res.jwtToken);
      notifySuccess(res.responseMessage || "Logged in");
      // only redirect back to in-app paths
      const from = location.state && location.state.from;
      const target = typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/home";
      // full reload so the navbar picks up the new session
      setTimeout(() => window.location.assign(target), 800);
    } catch (error) {
      notifyError(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mt-2 d-flex aligns-items-center justify-content-center">
        <div className="card form-card border-color custom-bg" style={{ width: "25rem" }}>
          <div className="card-header bg-color text-center custom-bg-text">
            <h4 className="card-title">User Login</h4>
          </div>
          <div className="card-body">
            {sessionExpired && (
              <div className="alert alert-warning py-2" role="alert">
                Your session has expired. Please log in again.
              </div>
            )}
            <form onSubmit={loginAction} noValidate>
              <div className="mb-3 text-color">
                <label htmlFor="role" className="form-label">
                  <b>User Role</b>
                </label>
                <select
                  id="role"
                  onChange={handleUserInput}
                  className="form-control"
                  name="role"
                  value={loginRequest.role}
                  required
                >
                  <option value="">Select Role</option>
                  <option value="ADMIN">Admin</option>
                  <option value="CUSTOMER">Customer</option>
                  <option value="BANK">Bank</option>
                </select>
              </div>

              <div className="mb-3 text-color">
                <label htmlFor="emailId" className="form-label">
                  <b>Email Id</b>
                </label>
                <input
                  type="email"
                  className="form-control"
                  id="emailId"
                  name="emailId"
                  onChange={handleUserInput}
                  value={loginRequest.emailId}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="mb-3 text-color">
                <label htmlFor="password" className="form-label">
                  <b>Password</b>
                </label>
                <input
                  type="password"
                  className="form-control"
                  id="password"
                  name="password"
                  onChange={handleUserInput}
                  value={loginRequest.password}
                  autoComplete="current-password"
                  required
                />
              </div>
              <button type="submit" className="btn bg-color custom-bg-text" disabled={submitting}>
                {submitting ? "Logging in..." : "Login"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserLoginForm;
