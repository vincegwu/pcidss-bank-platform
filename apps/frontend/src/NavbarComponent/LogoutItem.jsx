import { logout } from "../api";

/** Shared "Logout" nav item: clears the session first, then reloads on /home. */
const LogoutItem = () => (
  <li className="nav-item">
    <button
      type="button"
      className="nav-link active btn btn-link"
      aria-current="page"
      onClick={logout}
    >
      <b className="text-color">Logout</b>
    </button>
  </li>
);

export default LogoutItem;
