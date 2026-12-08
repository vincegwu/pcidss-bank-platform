import ListCard, { EmptyRow } from "../components/ListCard";
import useApiList from "../utils/useApiList";

const ViewBankManagers = () => {
  const { items: allManagers, loading } = useApiList(
    "/api/user/fetch/role",
    { role: "BANK" },
    "users"
  );

  return (
    <ListCard title="All Bank Managers">
      <div className="table-responsive">
        <table className="table table-hover text-color text-center">
          <thead className="table-bordered border-color bg-color custom-bg-text">
            <tr>
              <th scope="col">Manager Name</th>
              <th scope="col">Bank Name</th>
              <th scope="col">Email</th>
              <th scope="col">Gender</th>
              <th scope="col">Contact</th>
              <th scope="col">Street</th>
              <th scope="col">City</th>
              <th scope="col">Pincode</th>
            </tr>
          </thead>
          <tbody>
            {allManagers.map((manager) => (
              <tr key={manager.id}>
                <td><b>{manager.name}</b></td>
                <td><b>{manager.bank ? manager.bank.name : "NA"}</b></td>
                <td><b>{manager.email}</b></td>
                <td><b>{manager.gender}</b></td>
                <td><b>{manager.contact}</b></td>
                <td><b>{manager.street}</b></td>
                <td><b>{manager.city}</b></td>
                <td><b>{manager.pincode}</b></td>
              </tr>
            ))}
            {allManagers.length === 0 && <EmptyRow colSpan="8" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewBankManagers;
