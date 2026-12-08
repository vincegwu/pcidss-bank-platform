import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ListCard, { EmptyRow, SearchForm } from "../components/ListCard";
import useApiList from "../utils/useApiList";

// Admin view of every bank account (read-only).
const ViewAllBankAccounts = () => {
  const navigate = useNavigate();
  const [accountNumber, setAccountNumber] = useState("");
  const [tempAccountNumber, setTempAccountNumber] = useState("");

  const searching = accountNumber.trim() !== "";
  const { items: allAccounts, loading } = useApiList(
    searching ? "/api/bank/account/search/all" : "/api/bank/account/fetch/all",
    searching ? { accountNumber: accountNumber.trim() } : null,
    "accounts"
  );

  const viewAccountDetails = (customer) => {
    navigate("/customer/bank/account/detail", { state: customer });
  };

  const viewAccountStatement = (customer) => {
    navigate("/customer/bank/account/statement", { state: customer });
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
                    onClick={() => viewAccountStatement(account.user)}
                    className="btn btn-sm bg-color custom-bg-text"
                    disabled={!account.user}
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
            {allAccounts.length === 0 && <EmptyRow colSpan="8" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewAllBankAccounts;
