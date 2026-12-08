import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost } from "../api";
import { notifyError, notifySuccess } from "../utils/notify";

// Used once, to create the first admin. After an admin exists the backend only
// accepts this request from a logged-in admin (anonymous callers get 403).
const AdminRegisterForm = () => {
  const navigate = useNavigate();
  const [registerRequest, setRegisterRequest] = useState({ email: "", password: "" });
  const [submitting, setSubmitting] = useState(false);

  const handleUserInput = (e) => {
    setRegisterRequest({ ...registerRequest, [e.target.name]: e.target.value });
  };

  const registerAdmin = async (e) => {
    e.preventDefault();
    if (!registerRequest.email || !registerRequest.password) {
      notifyError("Please enter an email and a password.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiPost("/api/user/admin/register", registerRequest);
      notifySuccess(res.responseMessage || "Admin registered");
      setTimeout(() => navigate("/user/login"), 1000);
    } catch (error) {
      notifyError(
        error.status === 403
          ? "An admin already exists. Ask an existing admin to create your account."
          : error
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mt-2 d-flex aligns-items-center justify-content-center">
        <div className="card form-card border-color custom-bg" style={{ width: "25rem" }}>
          <div className="card-header bg-color text-center custom-bg-text">
            <h4 className="card-title">Admin Register</h4>
          </div>
          <div className="card-body">
            <form onSubmit={registerAdmin} noValidate>
              <div className="mb-3 text-color">
                <label htmlFor="email" className="form-label">
                  <b>Email Id</b>
                </label>
                <input
                  type="email"
                  className="form-control"
                  id="email"
                  name="email"
                  onChange={handleUserInput}
                  value={registerRequest.email}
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
                  value={registerRequest.password}
                  autoComplete="new-password"
                  required
                />
              </div>
              <button type="submit" className="btn bg-color custom-bg-text" disabled={submitting}>
                {submitting ? "Registering..." : "Register Admin"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminRegisterForm;
