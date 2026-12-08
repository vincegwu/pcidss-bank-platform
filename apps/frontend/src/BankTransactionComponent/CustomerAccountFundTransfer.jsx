import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, currentUser } from "../api";
import { parseAmount } from "../utils/format";
import { notifyError, notifySuccess } from "../utils/notify";

const emptyTransfer = {
  amount: "",
  toBankAccount: "",
  toBankIfsc: "",
  accountTransferPurpose: "",
};

// Route is guarded to CUSTOMER, so currentUser() is the logged-in customer.
// The backend takes the sender from the JWT; userId/bankId are sent only for
// compatibility and must match the logged-in customer.
const CustomerAccountFundTransfer = () => {
  const navigate = useNavigate();
  const customer = currentUser();

  const [transferRequest, setTransferRequest] = useState(emptyTransfer);
  const [submitting, setSubmitting] = useState(false);

  const handleInput = (e) => {
    setTransferRequest({ ...transferRequest, [e.target.name]: e.target.value });
  };

  const saveTransfer = async (e) => {
    e.preventDefault();
    const amount = parseAmount(transferRequest.amount);
    if (!transferRequest.toBankAccount.trim() || !transferRequest.toBankIfsc.trim()) {
      notifyError("Please enter the recipient account number and IFSC code.");
      return;
    }
    if (amount === null) {
      notifyError("Please enter a valid amount greater than 0 (max 2 decimals).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiPost("/api/bank/transaction/account/transfer", {
        ...transferRequest,
        toBankAccount: transferRequest.toBankAccount.trim(),
        toBankIfsc: transferRequest.toBankIfsc.trim(),
        amount,
        userId: customer.id,
        bankId: customer.bank ? customer.bank.id : undefined,
      });
      notifySuccess(res.responseMessage);
      setTransferRequest(emptyTransfer);
      setTimeout(() => navigate("/customer/bank/account/statement"), 1000);
    } catch (error) {
      // keep the form filled in so the customer can correct it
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
            <h5 className="card-title">Transfer Money</h5>
          </div>
          <div className="card-body text-color">
            <form className="row g-3" onSubmit={saveTransfer} noValidate>
              <div className="col-md-6 mb-3">
                <label htmlFor="toBankAccount" className="form-label">
                  <b>Account Number</b>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  id="toBankAccount"
                  name="toBankAccount"
                  onChange={handleInput}
                  value={transferRequest.toBankAccount}
                  required
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="toBankIfsc" className="form-label">
                  <b>IFSC Code</b>
                </label>
                <input
                  type="text"
                  className="form-control"
                  id="toBankIfsc"
                  name="toBankIfsc"
                  onChange={handleInput}
                  value={transferRequest.toBankIfsc}
                  required
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="amount" className="form-label">
                  <b>Amount</b>
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-control"
                  id="amount"
                  name="amount"
                  onChange={handleInput}
                  value={transferRequest.amount}
                  required
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="accountTransferPurpose" className="form-label">
                  <b>Purpose</b>
                </label>
                <textarea
                  className="form-control"
                  id="accountTransferPurpose"
                  name="accountTransferPurpose"
                  rows="3"
                  onChange={handleInput}
                  value={transferRequest.accountTransferPurpose}
                  placeholder="reason for transfer..."
                />
              </div>

              <div className="d-flex aligns-items-center justify-content-center">
                <button
                  type="submit"
                  className="btn bg-color custom-bg-text col-md-4"
                  disabled={submitting}
                >
                  {submitting ? "Transferring..." : "Transfer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomerAccountFundTransfer;
