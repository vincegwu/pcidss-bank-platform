import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost, currentUser } from "../api";
import ListCard, { EmptyRow, SearchForm } from "../components/ListCard";
import NoBankNotice from "../components/NoBankNotice";
import { notifyError, notifySuccess } from "../utils/notify";
import useApiList from "../utils/useApiList";

// Bank staff view of their own bank's customers.
const ViewBankCustomers = () => {
  const navigate = useNavigate();
  const staff = currentUser();
  const bankId = staff && staff.bank ? staff.bank.id : null;

  const [customerName, setCustomerName] = useState("");
  const [tempCustomerName, setTempCustomerName] = useState("");
  const [busyId, setBusyId] = useState(null);

  const searching = customerName.trim() !== "";
  let path = null;
  if (bankId) path = searching ? "/api/user/bank/customer/search" : "/api/user/bank/customers";
  const { items: allCustomer, loading, reload } = useApiList(
    path,
    searching ? { bankId, customerName: customerName.trim() } : { bankId },
    "users"
  );

  if (!bankId) return <NoBankNotice />;

  const viewAccountDetails = (customer) => {
    navigate("/customer/bank/account/detail", { state: customer });
  };

  const addBankAccountPage = (customer) => {
    navigate("/bank/customer/account/add", { state: customer });
  };

  const updateUserStatus = async (userId, status) => {
    setBusyId(userId);
    try {
      const res = await apiPost("/api/user/update/status", { userId, status });
      notifySuccess(res.responseMessage);
      reload();
    } catch (error) {
      notifyError(error);
    } finally {
      setBusyId(null);
    }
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
              <th scope="col">Action</th>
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
                    <button
                      type="button"
                      onClick={() => addBankAccountPage(customer)}
                      className="btn btn-sm bg-color custom-bg-text"
                    >
                      Add Account
                    </button>
                  )}
                </td>
                <td><b>{customer.status}</b></td>
                <td>
                  <button
                    type="button"
                    disabled={busyId === customer.id}
                    onClick={() =>
                      updateUserStatus(
                        customer.id,
                        customer.status === "Active" ? "Deactivated" : "Active"
                      )
                    }
                    className="btn btn-sm bg-color custom-bg-text ms-2"
                  >
                    {customer.status === "Active" ? "Deactivate" : "Activate"}
                  </button>
                </td>
              </tr>
            ))}
            {allCustomer.length === 0 && <EmptyRow colSpan="11" loading={loading} />}
          </tbody>
        </table>
      </div>
    </ListCard>
  );
};

export default ViewBankCustomers;
