import { Link } from "react-router-dom";
import LogoutItem from "./LogoutItem";

// Customers always see their own data (the pages read the logged-in user), so
// no navigation state is needed and the links survive refreshes / new tabs.
// Whether an account is linked is checked by the pages against the backend,
// not against the (possibly stale) user object saved at login.
const links = [
  ["/customer/account/transfer", "Money Transfer"],
  ["/customer/bank/account/detail", "Bank Account"],
  ["/customer/bank/account/statement", "Transaction History"],
];

const CustomerHeader = () => {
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

export default CustomerHeader;
