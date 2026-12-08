import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, currentUser } from "../api";
import NoBankNotice from "../components/NoBankNotice";
import NoCustomerNotice from "../components/NoCustomerNotice";
import { notifyError, notifySuccess } from "../utils/notify";
import useSelectedCustomer from "../utils/useSelectedCustomer";

const AddBankAccount = () => {
  const navigate = useNavigate();
  const customer = useSelectedCustomer();
  const staff = currentUser();
  const bank = staff && staff.bank ? staff.bank : null;

  const [bankAccount, setBankAccount] = useState({ number: "", ifscCode: "", type: "" });
  const [submitting, setSubmitting] = useState(false);

  if (!bank) return <NoBankNotice />;
  if (!customer) return <NoCustomerNotice />;

  const handleInput = (e) => {
    setBankAccount({ ...bankAccount, [e.target.name]: e.target.value });
  };

  const saveAccount = async (e) => {
    e.preventDefault();
    if (!bankAccount.number || !bankAccount.ifscCode || !bankAccount.type) {
      notifyError("Account number, IFSC code and account type are required.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiPost("/api/bank/account/add", {
        ...bankAccount,
        bankId: bank.id,
        userId: customer.id,
      });
      notifySuccess(res.responseMessage);
      setTimeout(
        () =>
          navigate("/customer/bank/account/detail", {
            state: { ...customer, isAccountLinked: "Yes" },
          }),
        1000
      );
    } catch (error) {
      notifyError(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mt-2 d-flex aligns-items-center justify-content-center">
        <div className="card form-card border-color custom-bg" style={{ width: "50rem" }}>
          <div className="card-header bg-color custom-bg-text text-center">
            <h5 className="card-title">Add Bank Account</h5>
          </div>
          <div className="card-body text-color">
            <form className="row g-3" onSubmit={saveAccount} noValidate>
              <div className="col-md-6 mb-3">
                <label className="form-label">
                  <b>Bank Name</b>
                </label>
                <input type="text" className="form-control" value={bank.name || ""} readOnly />
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">
                  <b>Bank Code</b>
                </label>
                <input type="text" className="form-control" value={bank.code || ""} readOnly />
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">
                  <b>Customer Name</b>
                </label>
                <input type="text" className="form-control" value={customer.name || ""} readOnly />
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">
                  <b>Customer Email</b>
                </label>
                <input type="text" className="form-control" value={customer.email || ""} readOnly />
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">
                  <b>Customer Contact</b>
                </label>
                <input type="text" className="form-control" value={customer.contact || ""} readOnly />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="number" className="form-label">
                  <b>Account Number</b>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  id="number"
                  name="number"
                  onChange={handleInput}
                  value={bankAccount.number}
                  required
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="ifscCode" className="form-label">
                  <b>IFSC Code</b>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="ifscCode"
                  name="ifscCode"
                  onChange={handleInput}
                  value={bankAccount.ifscCode}
                  required
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="type" className="form-label">
                  <b>Account Type</b>
                </label>
                <select
                  id="type"
                  onChange={handleInput}
                  className="form-control"
                  name="type"
                  value={bankAccount.type}
                  required
                >
                  <option value="">Select Account Type</option>
                  <option value="Saving">Saving</option>
                  <option value="Current">Current</option>
                </select>
              </div>

              <div className="d-flex aligns-items-center justify-content-center">
                <button
                  type="submit"
                  className="btn bg-color custom-bg-text col-md-4"
                  disabled={submitting}
                >
                  {submitting ? "Adding..." : "Add Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddBankAccount;
