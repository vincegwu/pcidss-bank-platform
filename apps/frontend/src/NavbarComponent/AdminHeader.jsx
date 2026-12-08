import { Link } from "react-router-dom";
import LogoutItem from "./LogoutItem";

const links = [
  ["/user/bank/register", "Register Bank Manager"],
  ["/admin/bank/register", "Add Bank"],
  ["/admin/bank/all", "View Banks"],
  ["/admin/bank/managers", "Bank Managers"],
  ["/admin/all/bank/customers", "All Customers"],
  ["/admin/bank/account/all", "All Bank Accounts"],
  ["/admin/bank/customer/transaction/all", "All Bank Transactions"],
];

const AdminHeader = () => {
  return (
    <ul className="navbar-nav ms-auto mb-2 mb-lg-0 me-5">
      {links.map(([to, label]) => (
        <li className="nav-item" key={to}>
          <Link to={to} className="nav-link active" aria-current="page">
            <b className="text-color">{label}</b>
          </Link>
        </li>
      ))}
      <LogoutItem />
    </ul>
  );
};

export default AdminHeader;
