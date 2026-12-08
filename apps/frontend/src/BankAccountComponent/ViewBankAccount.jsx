import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost, apiRequest, currentRole, ROLES } from "../api";
import NoCustomerNotice from "../components/NoCustomerNotice";
import { formatDateFromEpoch, parseAmount, toEpochMillis } from "../utils/format";
import { notifyError, notifySuccess } from "../utils/notify";
import useSelectedCustomer from "../utils/useSelectedCustomer";

const ReadOnlyField = ({ label, value }) => (
  <div className="col-md-6 mb-3">
    <label className="form-label">
      <b>{label}</b>
    </label>
    <input type="text" className="form-control" value={value ?? ""} readOnly />
  </div>
);

const ViewBankAccount = () => {
  const customer = useSelectedCustomer();
  const customerId = customer ? customer.id : null;
  // only bank staff may deposit/withdraw at the counter (the backend enforces this too)
  const isBankStaff = currentRole() === ROLES.BANK;

  const [bankAccount, setBankAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notLinked, setNotLinked] = useState(false);

  const [amountToDeposit, setAmountToDeposit] = useState("");
  const [amountToWithdraw, setAmountToWithdraw] = useState("");
  const [busy, setBusy] = useState(false);
  const [statementRange, setStatementRange] = useState({ startDate: "", endDate: "" });

  const loadAccount = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    try {
      const res = await apiGet("/api/bank/account/fetch/user", { userId: customerId });
      const account = Array.isArray(res.accounts) && res.accounts.length > 0 ? res.accounts[0] : null;
      setBankAccount(account);
      setNotLinked(!account);
    } catch (error) {
      setBankAccount(null);
      // the backend answers 400 "No Bank Account found for User" when nothing is linked
      if (error.status === 400) {
        setNotLinked(true);
      } else {
        notifyError(error);
      }
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  if (!customer) return <NoCustomerNotice />;

  const handleStatementInput = (e) => {
    setStatementRange({ ...statementRange, [e.target.name]: e.target.value });
  };

  const downloadStatement = async (e) => {
    e.preventDefault();
    const startTime = toEpochMillis(statementRange.startDate);
    const endTime = toEpochMillis(statementRange.endDate);
    if (startTime === null || endTime === null) {
      notifyError("Please select both a start and an end date.");
      return;
    }
    if (endTime <= startTime) {
      notifyError("The end date must be after the start date.");
      return;
    }

    setBusy(true);
    try {
      const response = await apiRequest("/api/bank/transaction/statement/download", {
        params: { accountId: bankAccount.id, startTime, endTime },
        raw: true,
      });
      // the backend answers 200 with an empty body when the period has no transactions
      const contentType = response.headers.get("Content-Type") || "";
      if (!contentType.includes("application/pdf")) {
        notifyError("There are no transactions in the selected period, so there is no statement to download.");
        return;
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bank_statement_${bankAccount.number || bankAccount.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      // revoke after the browser has started the download
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const counterTransaction = async (type, rawAmount, resetAmount) => {
    const amount = parseAmount(rawAmount);
    if (amount === null) {
      notifyError("Please enter a valid amount greater than 0 (max 2 decimals).");
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost(`/api/bank/transaction/${type}`, {
        sourceBankAccountId: bankAccount.id,
        amount,
      });
      notifySuccess(res.responseMessage);
      resetAmount("");
      await loadAccount();
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const depositAmount = (e) => {
    e.preventDefault();
    counterTransaction("deposit", amountToDeposit, setAmountToDeposit);
  };

  const withdrawAmount = (e) => {
    e.preventDefault();
    counterTransaction("withdraw", amountToWithdraw, setAmountToWithdraw);
  };

  if (loading) {
    return <div className="container mt-4 text-color">Loading account...</div>;
  }

  if (notLinked || !bankAccount) {
    return (
      <div className="container mt-4">
        <div className="alert alert-info" role="alert">
          {customer.name ? `${customer.name} has` : "This customer has"} no bank account linked yet.
          {currentRole() === ROLES.CUSTOMER && " Please contact your bank."}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="row ms-2 mt-2">
        <div className="col">
          <form className="row g-3 align-items-center" onSubmit={downloadStatement} noValidate>
            <div className="col-auto">
              <label htmlFor="startDate">
                <b>Select Start Date</b>
              </label>
              <input
                type="datetime-local"
                className="form-control"
                id="startDate"
                name="startDate"
                onChange={handleStatementInput}
                value={statementRange.startDate}
                required
              />
            </div>
            <div className="col-auto">
              <label htmlFor="endDate">
                <b>Select End Date</b>
              </label>
              <input
                type="datetime-local"
                className="form-control"
                id="endDate"
                name="endDate"
                onChange={handleStatementInput}
                value={statementRange.endDate}
                required
              />
            </div>

            <div className="col-auto">
              <button type="submit" className="btn bg-color custom-bg-text btn-lg" disabled={busy}>
                Download Statement
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="row mt-2">
        <div className="col-md-8 mt-4 ms-3">
          <div className="card form-card border-color custom-bg">
            <div className="card-header bg-color custom-bg-text text-center">
              <h5 className="card-title">Customer Bank Account Detail</h5>
            </div>
            <div className="card-body text-color">
              <div className="row g-3">
                <ReadOnlyField
                  label="Bank"
                  value={bankAccount.bank ? bankAccount.bank.name : customer.bank && customer.bank.name}
                />
                <ReadOnlyField label="Bank Account No." value={bankAccount.number} />
                <ReadOnlyField label="Ifsc Code" value={bankAccount.ifscCode} />
                <ReadOnlyField label="Customer" value={customer.name} />
                <ReadOnlyField label="Customer Contact" value={customer.contact} />
                <ReadOnlyField label="Creation Date" value={formatDateFromEpoch(bankAccount.creationDate)} />
                <ReadOnlyField label="Available Balance" value={bankAccount.balance} />
                <ReadOnlyField label="Account Status" value={bankAccount.status} />
              </div>
            </div>
          </div>
        </div>

        {isBankStaff && (
          <div className="col mt-4">
            <div className="container">
              <div className="card form-card border-color custom-bg">
                <div className="card-header bg-color text-center custom-bg-text">
                  <h4 className="card-title">Bank Deposit</h4>
                </div>
                <div className="card-body">
                  <form onSubmit={depositAmount} noValidate>
                    <div className="mb-3 text-color">
                      <label htmlFor="depositAmount" className="form-label">
                        <b>Amount To Deposit</b>
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        className="form-control"
                        id="depositAmount"
                        name="amount"
                        onChange={(e) => setAmountToDeposit(e.target.value)}
                        value={amountToDeposit}
                      />
                    </div>
                    <button type="submit" className="btn bg-color custom-bg-text" disabled={busy}>
                      Deposit
                    </button>
                  </form>
                </div>
              </div>

              <div className="card form-card border-color custom-bg mt-4">
                <div className="card-header bg-color text-center custom-bg-text">
                  <h4 className="card-title">Bank Withdraw</h4>
                </div>
                <div className="card-body">
                  <form onSubmit={withdrawAmount} noValidate>
                    <div className="mb-3 text-color">
                      <label htmlFor="withdrawAmount" className="form-label">
                        <b>Amount To Withdraw</b>
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        className="form-control"
                        id="withdrawAmount"
                        name="amount"
                        onChange={(e) => setAmountToWithdraw(e.target.value)}
                        value={amountToWithdraw}
                      />
                    </div>
                    <button type="submit" className="btn bg-color custom-bg-text" disabled={busy}>
                      Withdraw
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ViewBankAccount;
