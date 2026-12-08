import ListCard from "../components/ListCard";
import NoCustomerNotice from "../components/NoCustomerNotice";
import TransactionTable from "../components/TransactionTable";
import useApiList from "../utils/useApiList";
import useSelectedCustomer from "../utils/useSelectedCustomer";

const ViewCustomerTransactions = () => {
  const customer = useSelectedCustomer();
  const userId = customer ? customer.id : null;

  const { items, loading } = useApiList(
    userId ? "/api/bank/transaction/history" : null,
    { userId },
    "bankTransactions"
  );

  if (!customer) return <NoCustomerNotice />;

  return (
    <ListCard title={`Customer Transactions${customer.name ? ` - ${customer.name}` : ""}`}>
      <TransactionTable transactions={items} loading={loading} />
    </ListCard>
  );
};

export default ViewCustomerTransactions;
