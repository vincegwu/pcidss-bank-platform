import { logout } from "../api";

/**
 * Shown to bank staff whose login session has no bank. Happens when the admin
 * assigned the bank after this user logged in (the session keeps the user
 * object from login time).
 */
const NoBankNotice = () => (
  <div className="container mt-4">
    <div className="alert alert-warning" role="alert">
      Your account is not linked to a bank yet. If an admin has just assigned you a bank,
      please{" "}
      <button type="button" className="btn btn-link p-0 align-baseline" onClick={logout}>
        log out
      </button>{" "}
      and log in again.
    </div>
  </div>
);

export default NoBankNotice;
