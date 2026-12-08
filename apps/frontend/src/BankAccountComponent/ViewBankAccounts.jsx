import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, currentUser } from "../api";
import ListCard, { EmptyRow, SearchForm } from "../components/ListCard";
import NoBankNotice from "../components/NoBankNotice";
import { notifyError, notifySuccess } from "../utils/notify";
import useApiList from "../utils/useApiList";

// Bank staff view of their own bank's accounts.
const ViewBankAccounts = () => {
  const navigate = useNavigate();
  const staff = currentUser();
  const bankId = staff && staff.bank ? staff.bank.id : null;

  const [accountNumber, setAccountNumber] = useState("");
  const [tempAccountNumber, setTempAccountNumber] = useState("");
  const [busyId, setBusyId] = useState(null);

  const searching = accountNumber.trim() !== "";
  let path = null;
  if (bankId) path = searching ? "/api/bank/account/search" : "/api/bank/account/fetch/bankwise";
  const { items: allAccounts, loading, reload } = useApiList(
    path,
    searching ? { bankId, accountNumber: accountNumber.trim() } : { bankId },
    "accounts"
  );

  if (!bankId) return <NoBankNotice />;

  const viewAccountDetails = (customer) => {
    navigate("/customer/bank/account/detail", { state: customer });
  };

  const viewAccountStatement = (customer) => {
    navigate("/customer/bank/account/statement", { state: customer });
  };

  const updateAccountStatus = async (accountId, status) => {
    setBusyId(accountId);
    try {
      const res = await apiPost("/api/bank/account/update/status", { accountId, status });
      notifySuccess(res.responseMessage);
      reload();
    } catch (error) {
      notifyError(error);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ListCard title="All Bank Accounts">
      <SearchForm
        label="Account Number"
        placeholder="Enter account no..."
        type="number"
        value={tempAccountNumber}
        onChange={setTempAccountNumber}
        onSubmit={() => setAccountNumber(tempAccountNumber)}
      />

      <div className="table-responsive mt-2">
        <table className="table table-hover text-color text-center">
          <thead className="table-bordered border-color bg-color custom-bg-text">
            <tr>
              <th scope="col">Customer Name</th>
              <th scope="col">Bank Name</th>
              <th scope="col">Account No.</th>
              <th scope="col">Ifsc Code</th>
              <th scope="col">Account Type</th>
              <th scope="col">Complete Detail</th>
              <th scope="col">Status</th>
              <th scope="col">Action</th>
              <th scope="col">Statement</th>
            </tr>
          </thead>
          <tbody>
            {allAccounts.map((account) => (
              <tr key={account.id}>
                <td><b>{account.user ? account.user.name : ""}</b></td>
                <td><b>{account.bank ? account.bank.name : ""}</b></td>
                <td><b>{account.number}</b></td>
                <td><b>{account.ifscCode}</b></td>
                <td><b>{account.type}</b></td>
                <td>
                  <button
                    type="button"
                    onClick={() => viewAccountDetails(account.user)}
                    className="btn btn-sm bg-color custom-bg-text"
                    disabled={!account.user}
                  >
                    View Detail
                  </button>
                </td>
                <td><b>{account.status}</b></td>
                <td>
                  <button
                    type="button"
                    disabled={busyId === account.id}
                    onClick={() =>
                      updateAccountStatus(account.id, account.status === "Open" ? "Lock" : "Open")
                    }
                    className="btn btn-sm bg-color custom-bg-text ms-2"
                  >
                    {account.status === "Open" ? "Lock account" : "Open Account"}
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => viewAccountStatement(account.user)}
                    className="btn btn-sm bg-color custom-bg-text"
                    disabled={!account.user}
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
            {allAccounts.length === 0 && <EmptyRow colSpan="9" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewBankAccounts;
