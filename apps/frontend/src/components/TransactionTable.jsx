import { formatDateFromEpoch } from "../utils/format";

const isTransfer = (transaction) =>
  transaction.type === "Account Transfer" && transaction.destinationBankAccount;

/** Shared table for the three transaction list pages. */
const TransactionTable = ({ transactions, loading }) => (
  <div className="table-responsive mt-3">
    <table className="table table-hover text-color text-center">
      <thead className="table-bordered border-color bg-color custom-bg-text">
        <tr>
          <th scope="col">Transaction Id</th>
          <th scope="col">Source Bank</th>
          <th scope="col">Customer Name</th>
          <th scope="col">Source Account</th>
          <th scope="col">Transaction Type</th>
          <th scope="col">Amount</th>
          <th scope="col">Recipient Bank</th>
          <th scope="col">Recipient Account</th>
          <th scope="col">Narration</th>
          <th scope="col">Transaction Time</th>
        </tr>
      </thead>
      <tbody>
        {transactions.map((transaction) => (
          <tr key={transaction.id || transaction.transactionId}>
            <td><b>{transaction.transactionId}</b></td>
            <td><b>{transaction.bank ? transaction.bank.name : ""}</b></td>
            <td><b>{transaction.user ? transaction.user.name : ""}</b></td>
            <td><b>{transaction.bankAccount ? transaction.bankAccount.number : ""}</b></td>
            <td><b>{transaction.type}</b></td>
            <td><b>{transaction.amount}</b></td>
            <td>
              <b>
                {isTransfer(transaction) && transaction.destinationBankAccount.bank
                  ? transaction.destinationBankAccount.bank.name
                  : "---"}
              </b>
            </td>
            <td>
              <b>{isTransfer(transaction) ? transaction.destinationBankAccount.number : "---"}</b>
            </td>
            <td><b>{transaction.narration}</b></td>
            <td><b>{formatDateFromEpoch(transaction.transactionTime)}</b></td>
          </tr>
        ))}
        {!loading && transactions.length === 0 && (
          <tr>
            <td colSpan="10">No transactions found.</td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);

export default TransactionTable;
