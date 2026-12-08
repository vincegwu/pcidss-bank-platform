import { useState } from "react";
import { apiPost } from "../api";
import { notifyError, notifySuccess } from "../utils/notify";
import useApiList from "../utils/useApiList";

const emptyBank = {
  name: "",
  code: "",
  address: "",
  phoneNumber: "",
  email: "",
  website: "",
  country: "",
  currency: "",
  userId: "",
};

const AddBankForm = () => {
  // bank managers that can be assigned to the new bank
  const { items: bankUsers, reload: reloadManagers } = useApiList(
    "/api/user/fetch/bank/managers",
    null,
    "users"
  );

  const [bank, setBank] = useState(emptyBank);
  const [submitting, setSubmitting] = useState(false);

  const handleInput = (e) => {
    setBank({ ...bank, [e.target.name]: e.target.value });
  };

  const saveBank = async (e) => {
    e.preventDefault();
    if (!bank.name || !bank.code) {
      notifyError("Bank name and bank code are required.");
      return;
    }
    if (!bank.userId) {
      notifyError("Please select a bank manager. Register one first if the list is empty.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiPost("/api/bank/register", { ...bank, userId: Number(bank.userId) });
      notifySuccess(res.responseMessage);
      setBank(emptyBank);
      reloadManagers();
    } catch (error) {
      notifyError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const textField = (name, label, type = "text") => (
    <div className="col-md-6 mb-3">
      <label htmlFor={name} className="form-label">
        <b>{label}</b>
      </label>
      <input
        type={type}
        className="form-control"
        id={name}
        name={name}
        onChange={handleInput}
        value={bank[name]}
      />
    </div>
  );

  return (
    <div>
      <div className="mt-2 d-flex aligns-items-center justify-content-center">
        <div className="card form-card border-color custom-bg" style={{ width: "50rem" }}>
          <div className="card-header bg-color custom-bg-text text-center">
            <h5 className="card-title">Add Bank</h5>
          </div>
          <div className="card-body text-color">
            <form className="row g-3" onSubmit={saveBank} noValidate>
              {textField("name", "Bank Name")}
              {textField("code", "Bank Code")}

              <div className="col-md-6 mb-3">
                <label htmlFor="userId" className="form-label">
                  <b>Bank Manager</b>
                </label>
                <select
                  id="userId"
                  name="userId"
                  onChange={handleInput}
                  className="form-control"
                  value={bank.userId}
                >
                  <option value="">Select Bank Manager</option>
                  {bankUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </div>

              {textField("website", "Website")}

              <div className="col-md-6 mb-3">
                <label htmlFor="address" className="form-label">
                  <b>Bank Address</b>
                </label>
                <textarea
                  className="form-control"
                  id="address"
                  name="address"
                  rows="3"
                  onChange={handleInput}
                  value={bank.address}
                />
              </div>

              {textField("email", "Bank Email", "email")}
              {textField("phoneNumber", "Phone Number", "tel")}
              {textField("country", "Country")}
              {textField("currency", "Currency")}

              <div className="d-flex aligns-items-center justify-content-center">
                <button
                  type="submit"
                  className="btn bg-color custom-bg-text col-md-4"
                  disabled={submitting}
                >
                  {submitting ? "Registering..." : "Register Bank"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddBankForm;
