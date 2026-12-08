import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ListCard, { EmptyRow, SearchForm } from "../components/ListCard";
import useApiList from "../utils/useApiList";

// Admin view of every customer of every bank (read-only).
const ViewAllBankCustomers = () => {
  const navigate = useNavigate();
  const [customerName, setCustomerName] = useState("");
  const [tempCustomerName, setTempCustomerName] = useState("");

  const searching = customerName.trim() !== "";
  const { items: allCustomer, loading } = useApiList(
    searching ? "/api/user/all/customer/search" : "/api/user/fetch/role",
    searching ? { customerName: customerName.trim() } : { role: "CUSTOMER" },
    "users"
  );

  const viewAccountDetails = (customer) => {
    navigate("/customer/bank/account/detail", { state: customer });
  };

  return (
    <ListCard title="All Bank Customers">
      <SearchForm
        label="Customer Name"
        placeholder="Enter customer name..."
        value={tempCustomerName}
        onChange={setTempCustomerName}
        onSubmit={() => setCustomerName(tempCustomerName)}
      />

      <div className="table-responsive mt-3">
        <table className="table table-hover text-color text-center">
          <thead className="table-bordered border-color bg-color custom-bg-text">
            <tr>
              <th scope="col">Customer Name</th>
              <th scope="col">Bank Name</th>
              <th scope="col">Email</th>
              <th scope="col">Gender</th>
              <th scope="col">Contact</th>
              <th scope="col">Street</th>
              <th scope="col">City</th>
              <th scope="col">Pincode</th>
              <th scope="col">Account Details</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {allCustomer.map((customer) => (
              <tr key={customer.id}>
                <td><b>{customer.name}</b></td>
                <td><b>{customer.bank ? customer.bank.name : "NA"}</b></td>
                <td><b>{customer.email}</b></td>
                <td><b>{customer.gender}</b></td>
                <td><b>{customer.contact}</b></td>
                <td><b>{customer.street}</b></td>
                <td><b>{customer.city}</b></td>
                <td><b>{customer.pincode}</b></td>
                <td>
                  {customer.isAccountLinked === "Yes" ? (
                    <button
                      type="button"
                      onClick={() => viewAccountDetails(customer)}
                      className="btn btn-sm bg-color custom-bg-text"
                    >
                      View Account
                    </button>
                  ) : (
                    <b className="text-center text-danger">NOT LINKED</b>
                  )}
                </td>
                <td><b>{customer.status}</b></td>
              </tr>
            ))}
            {allCustomer.length === 0 && <EmptyRow colSpan="10" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewAllBankCustomers;
