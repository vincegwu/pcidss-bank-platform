import ListCard from "../components/ListCard";
import TransactionTable from "../components/TransactionTable";
import useApiList from "../utils/useApiList";

const ViewAllBankTransactions = () => {
  const { items, loading } = useApiList("/api/bank/transaction/all", null, "bankTransactions");

  return (
    <ListCard title="All Customer Transactions">
      <TransactionTable transactions={items} loading={loading} />
    </ListCard>
  );
};

export default ViewAllBankTransactions;
