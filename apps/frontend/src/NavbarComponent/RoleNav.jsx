import AdminHeader from "./AdminHeader";
import NormalHeader from "./NormalHeader";
import CustomerHeader from "./CustomerHeader";
import BankHeader from "./BankHeader";
import { currentRole, ROLES } from "../api";

const RoleNav = () => {
  switch (currentRole()) {
    case ROLES.ADMIN:
      return <AdminHeader />;
    case ROLES.BANK:
      return <BankHeader />;
    case ROLES.CUSTOMER:
      return <CustomerHeader />;
    default:
      return <NormalHeader />;
  }
};

export default RoleNav;
