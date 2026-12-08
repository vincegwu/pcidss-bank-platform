import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, currentUser, ROLES } from "../api";
import { notifyError, notifySuccess } from "../utils/notify";

const emptyUser = {
  name: "",
  email: "",
  password: "",
  contact: "",
  street: "",
  city: "",
  pincode: "",
  gender: "",
};

/**
 * role="CUSTOMER": bank staff registering a customer of their own bank.
 * role="BANK":     admin registering a bank manager (linked to a bank later via "Add Bank").
 */
const UserRegister = ({ role }) => {
  const navigate = useNavigate();
  const [user, setUser] = useState(emptyUser);
  const [submitting, setSubmitting] = useState(false);

  const handleUserInput = (e) => {
    setUser({ ...user, [e.target.name]: e.target.value });
  };

  const saveUser = async (e) => {
    e.preventDefault();

    if (!user.name || !user.email || !user.password) {
      notifyError("Name, email and password are required.");
      return;
    }

    const request = { ...user, roles: role };
    if (role === ROLES.CUSTOMER) {
      const staff = currentUser();
      if (!staff || !staff.bank) {
        notifyError("Your user is not linked to a bank yet. Ask an admin to assign one.");
        return;
      }
      request.bankId = staff.bank.id;
    }

    setSubmitting(true);
    try {
      const res = await apiPost("/api/user/register", request);
      notifySuccess(res.responseMessage || "User registered");
      setTimeout(
        () => navigate(role === ROLES.CUSTOMER ? "/bank/customer/all" : "/admin/bank/register"),
        1000
      );
    } catch (error) {
      // keep the form filled in so the user can correct it
      notifyError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const title = role === ROLES.BANK ? "Bank Manager" : "Customer";

  return (
    <div>
      <div className="mt-2 d-flex aligns-items-center justify-content-center ms-2 me-2 mb-2">
        <div className="card form-card border-color text-color custom-bg" style={{ width: "50rem" }}>
          <div className="card-header bg-color custom-bg-text text-center">
            <h5 className="card-title">Register {title}</h5>
          </div>
          <div className="card-body">
            <form className="row g-3" onSubmit={saveUser} noValidate>
              <div className="col-md-6 mb-3 text-color">
                <label htmlFor="name" className="form-label">
                  <b>Name</b>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="name"
                  name="name"
                  onChange={handleUserInput}
                  value={user.name}
                  required
                />
              </div>

              <div className="col-md-6 mb-3 text-color">
                <label htmlFor="email" className="form-label">
                  <b>Email Id</b>
                </label>
                <input
                  type="email"
                  className="form-control"
                  id="email"
                  name="email"
                  onChange={handleUserInput}
                  value={user.email}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="col-md-6 mb-3">
                <label htmlFor="password" className="form-label">
                  <b>Password</b>
                </label>
                <input
                  type="password"
                  className="form-control"
                  id="password"
                  name="password"
                  onChange={handleUserInput}
                  value={user.password}
                  autoComplete="new-password"
                  required
                />
              </div>
              <div className="col-md-6 mb-3 text-color">
                <label htmlFor="gender" className="form-label">
                  <b>User Gender</b>
                </label>
                <select
                  id="gender"
                  onChange={handleUserInput}
                  className="form-control"
                  name="gender"
                  value={user.gender}
                >
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="contact" className="form-label">
                  <b>Contact No</b>
                </label>
                <input
                  type="tel"
                  className="form-control"
                  id="contact"
                  name="contact"
                  onChange={handleUserInput}
                  value={user.contact}
                />
              </div>
              <div className="col-md-6 mb-3">
                <label htmlFor="street" className="form-label">
                  <b>Street</b>
                </label>
                <textarea
                  className="form-control"
                  id="street"
                  name="street"
                  rows="3"
                  onChange={handleUserInput}
                  value={user.street}
                />
              </div>
              <div className="col-md-6 mb-3">
                <label htmlFor="city" className="form-label">
                  <b>City</b>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="city"
                  name="city"
                  onChange={handleUserInput}
                  value={user.city}
                />
              </div>
              <div className="col-md-6 mb-3">
                <label htmlFor="pincode" className="form-label">
                  <b>Pincode</b>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  id="pincode"
                  name="pincode"
                  onChange={handleUserInput}
                  value={user.pincode}
                />
              </div>

              <div className="d-flex aligns-items-center justify-content-center">
                <button type="submit" className="btn bg-color custom-bg-text" disabled={submitting}>
                  {submitting ? "Registering..." : "Register User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserRegister;
