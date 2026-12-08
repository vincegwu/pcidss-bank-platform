import ListCard, { EmptyRow } from "../components/ListCard";
import useApiList from "../utils/useApiList";

const ViewAllBanks = () => {
  const { items: allBanks, loading } = useApiList("/api/bank/fetch/all", null, "banks");

  return (
    <ListCard title="All Banks">
      <div className="table-responsive">
        <table className="table table-hover text-color text-center">
          <thead className="table-bordered border-color bg-color custom-bg-text">
            <tr>
              <th scope="col">Bank</th>
              <th scope="col">Bank Code</th>
              <th scope="col">Address</th>
              <th scope="col">Phone Number</th>
              <th scope="col">Email</th>
              <th scope="col">Website</th>
              <th scope="col">Country</th>
              <th scope="col">Currency</th>
            </tr>
          </thead>
          <tbody>
            {allBanks.map((bank) => (
              <tr key={bank.id}>
                <td><b>{bank.name}</b></td>
                <td><b>{bank.code}</b></td>
                <td><b>{bank.address}</b></td>
                <td><b>{bank.phoneNumber}</b></td>
                <td><b>{bank.email}</b></td>
                <td><b>{bank.website}</b></td>
                <td><b>{bank.country}</b></td>
                <td><b>{bank.currency}</b></td>
              </tr>
            ))}
            {allBanks.length === 0 && <EmptyRow colSpan="8" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewAllBanks;
