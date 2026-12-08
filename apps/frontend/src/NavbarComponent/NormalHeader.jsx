import { Link } from "react-router-dom";

// "Register Admin" is intentionally not linked here: /user/admin/register only
// works for bootstrapping the first admin (the backend rejects it afterwards).
const NormalHeader = () => {
  return (
    <ul className="navbar-nav ms-auto mb-2 mb-lg-0 me-5">
      <li className="nav-item">
        <Link to="/user/login" className="nav-link active" aria-current="page">
          <b className="text-color">Login</b>
        </Link>
      </li>
    </ul>
  );
};

export default NormalHeader;
