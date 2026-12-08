import { currentUser } from "../api";
import ListCard from "../components/ListCard";
import NoBankNotice from "../components/NoBankNotice";
import TransactionTable from "../components/TransactionTable";
import useApiList from "../utils/useApiList";

const ViewBankAllTransactions = () => {
  const staff = currentUser();
  const bankId = staff && staff.bank ? staff.bank.id : null;

  const { items, loading } = useApiList(
    bankId ? "/api/bank/transaction/all/customer/fetch" : null,
    { bankId },
    "bankTransactions"
  );

  if (!bankId) return <NoBankNotice />;

  return (
    <ListCard title="All Customer Transactions">
      <TransactionTable transactions={items} loading={loading} />
    </ListCard>
  );
};

export default ViewBankAllTransactions;
