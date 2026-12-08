import { Link } from "react-router-dom";
import { currentRole, ROLES } from "../api";

/** Shown to staff who open a customer page without picking a customer first. */
const NoCustomerNotice = () => {
  const listPath = currentRole() === ROLES.ADMIN ? "/admin/all/bank/customers" : "/bank/customer/all";
  return (
    <div className="container mt-4">
      <div className="alert alert-info" role="alert">
        No customer selected. Please choose a customer from the{" "}
        <Link to={listPath}>customer list</Link>.
      </div>
    </div>
  );
};

export default NoCustomerNotice;
