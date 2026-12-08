import "./App.css";
import { Navigate, Route, Routes } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { ROLES } from "./api";
import RequireRole from "./components/RequireRole";
import AboutUs from "./page/AboutUs";
import ContactUs from "./page/ContactUs";
import Header from "./NavbarComponent/Header";
import HomePage from "./page/HomePage";
import UserRegister from "./UserComponent/UserRegister";
import UserLoginForm from "./UserComponent/UserLoginForm";
import AdminRegisterForm from "./UserComponent/AdminRegisterForm";
import AddBankForm from "./BankComponent/AddBankForm";
import ViewAllBanks from "./BankComponent/ViewAllBanks";
import ViewBankManagers from "./UserComponent/ViewBankManagers";
import ViewAllBankCustomers from "./UserComponent/ViewAllBankCustomers";
import ViewBankAccount from "./BankAccountComponent/ViewBankAccount";
import ViewBankCustomers from "./UserComponent/ViewBankCustomers";
import ViewAllBankAccounts from "./BankAccountComponent/ViewAllBankAccounts";
import ViewBankAccounts from "./BankAccountComponent/ViewBankAccounts";
import AddBankAccount from "./BankAccountComponent/AddBankAccount";
import ViewBankAllTransactions from "./BankTransactionComponent/ViewBankAllTransactions";
import ViewCustomerTransactions from "./BankTransactionComponent/ViewCustomerTransactions";
import ViewAllBankTransactions from "./BankTransactionComponent/ViewAllBankTransactions";
import CustomerAccountFundTransfer from "./BankTransactionComponent/CustomerAccountFundTransfer";

const { ADMIN, BANK, CUSTOMER } = ROLES;

// wraps a page in the role guard
const guard = (roles, element) => <RequireRole roles={roles}>{element}</RequireRole>;

function App() {
  return (
    <div>
      <Header />
      <Routes>
        {/* public */}
        <Route path="/" element={<HomePage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/about" element={<AboutUs />} />
        <Route path="/user/login" element={<UserLoginForm />} />
        {/* Bootstrap only: the backend allows anonymous admin registration only
            while no admin exists. Deliberately not linked from the navbar. */}
        <Route path="/user/admin/register" element={<AdminRegisterForm />} />

        {/* admin */}
        <Route path="/user/bank/register" element={guard([ADMIN], <UserRegister role={BANK} />)} />
        <Route path="/admin/bank/register" element={guard([ADMIN], <AddBankForm />)} />
        <Route path="/admin/bank/all" element={guard([ADMIN], <ViewAllBanks />)} />
        <Route path="/admin/bank/managers" element={guard([ADMIN], <ViewBankManagers />)} />
        <Route path="/admin/all/bank/customers" element={guard([ADMIN], <ViewAllBankCustomers />)} />
        <Route path="/admin/bank/account/all" element={guard([ADMIN], <ViewAllBankAccounts />)} />
        <Route
          path="/admin/bank/customer/transaction/all"
          element={guard([ADMIN], <ViewAllBankTransactions />)}
        />

        {/* bank staff */}
        <Route path="/user/customer/register" element={guard([BANK], <UserRegister role={CUSTOMER} />)} />
        <Route path="/bank/customer/all" element={guard([BANK], <ViewBankCustomers />)} />
        <Route path="/bank/account/all" element={guard([BANK], <ViewBankAccounts />)} />
        <Route path="/bank/customer/account/add" element={guard([BANK], <AddBankAccount />)} />
        <Route
          path="/bank/customer/account/transactions"
          element={guard([BANK], <ViewBankAllTransactions />)}
        />

        {/* customer (own data) or staff viewing a selected customer */}
        <Route
          path="/customer/bank/account/detail"
          element={guard([ADMIN, BANK, CUSTOMER], <ViewBankAccount />)}
        />
        <Route
          path="/customer/bank/account/statement"
          element={guard([ADMIN, BANK, CUSTOMER], <ViewCustomerTransactions />)}
        />
        <Route
          path="/customer/account/transfer"
          element={guard([CUSTOMER], <CustomerAccountFundTransfer />)}
        />

        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
      <ToastContainer />
    </div>
  );
}

export default App;
