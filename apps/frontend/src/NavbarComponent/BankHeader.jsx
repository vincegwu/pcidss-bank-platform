import { Link } from "react-router-dom";
import LogoutItem from "./LogoutItem";

const links = [
  ["/user/customer/register", "Register Customer"],
  ["/bank/account/all", "Bank Accounts"],
  ["/bank/customer/all", "Bank Customers"],
  ["/bank/customer/account/transactions", "Customer Transactions"],
];

const BankHeader = () => {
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

export default BankHeader;
