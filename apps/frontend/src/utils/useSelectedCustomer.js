import { useLocation } from "react-router-dom";
import { currentUser, ROLES } from "../api";

/**
 * The customer a page is about:
 * - a logged-in CUSTOMER always sees their own data (navigation state is ignored)
 * - ADMIN/BANK staff see the customer they picked in a list (passed as navigation
 *   state). That state is lost when the page is opened directly or in a new tab,
 *   in which case this returns null and the page shows NoCustomerNotice.
 */
const useSelectedCustomer = () => {
  const location = useLocation();
  const user = currentUser();
  if (!user) return null;
  if (user.roles === ROLES.CUSTOMER) return user;
  const picked = location.state;
  return picked && picked.id ? picked : null;
};

export default useSelectedCustomer;
