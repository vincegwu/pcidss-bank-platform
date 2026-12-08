import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { API_BASE_URL, setAuth } from "./api";

// unsigned token whose payload only carries an expiry; the app never verifies
// signatures (the backend does), it only reads exp
const fakeToken = (expSecondsFromNow = 3600) => {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }));
  return `x.${payload}.y`;
};

const loginAs = (roles, extra = {}) =>
  setAuth({ id: 7, name: "Test User", roles, ...extra }, fakeToken());

const renderAt = (path, state) =>
  render(
    <MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}>
      <App />
    </MemoryRouter>
  );

beforeEach(() => {
  sessionStorage.clear();
  global.fetch = jest.fn();
});

test("home page renders for an anonymous visitor without an admin-registration link", () => {
  renderAt("/home");
  expect(
    screen.getByRole("heading", { name: /welcome to online banking system/i })
  ).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: /login/i }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("link", { name: /register admin/i })).not.toBeInTheDocument();
});

test("API calls are same-origin by default (no hardcoded host)", () => {
  expect(API_BASE_URL).toBe("");
});

test("protected pages send anonymous visitors to the login page", () => {
  renderAt("/admin/bank/all");
  expect(screen.getByRole("heading", { name: /user login/i })).toBeInTheDocument();
});

test("a customer cannot open admin pages", () => {
  loginAs("CUSTOMER");
  renderAt("/admin/bank/all");
  expect(screen.queryByRole("heading", { name: /all banks/i })).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: /welcome to online banking system/i })
  ).toBeInTheDocument();
});

test("an expired session is treated as logged out", () => {
  setAuth({ id: 1, name: "Old", roles: "ADMIN" }, fakeToken(-60));
  renderAt("/admin/bank/all");
  expect(screen.getByRole("heading", { name: /user login/i })).toBeInTheDocument();
});

test("login requires a role before calling the backend", async () => {
  renderAt("/user/login");
  await userEvent.type(screen.getByLabelText(/email id/i), "a@b.com");
  await userEvent.type(screen.getByLabelText(/password/i), "secret");
  await userEvent.click(screen.getByRole("button", { name: /^login$/i }));
  expect(await screen.findByText(/please select your role/i)).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test("staff opening a customer page directly get a notice instead of a crash", () => {
  loginAs("BANK", { bank: { id: 3, name: "Berry Bank" } });
  renderAt("/customer/bank/account/detail");
  expect(screen.getByText(/no customer selected/i)).toBeInTheDocument();
});

test("bank staff without a bank get a notice instead of a crash", () => {
  loginAs("BANK", { bank: null });
  renderAt("/bank/customer/all");
  expect(screen.getByText(/not linked to a bank yet/i)).toBeInTheDocument();
});

test("a customer without a linked account sees a message, not an error page", async () => {
  global.fetch.mockResolvedValue({
    ok: false,
    status: 400,
    text: () =>
      Promise.resolve(JSON.stringify({ success: false, responseMessage: "No Bank Account found for User" })),
  });
  loginAs("CUSTOMER", { bank: { id: 3, name: "Berry Bank" } });
  renderAt("/customer/bank/account/detail");
  expect(await screen.findByText(/no bank account linked yet/i)).toBeInTheDocument();
  expect(global.fetch.mock.calls[0][0]).toBe("/api/bank/account/fetch/user?userId=7");
  expect(global.fetch.mock.calls[0][1].headers.Authorization).toMatch(/^Bearer /);
});

test("transfer rejects an invalid amount before calling the backend", async () => {
  loginAs("CUSTOMER", { bank: { id: 3 } });
  renderAt("/customer/account/transfer");
  await userEvent.type(screen.getByLabelText(/account number/i), "12345");
  await userEvent.type(screen.getByLabelText(/ifsc code/i), "BERRY001");
  await userEvent.type(screen.getByLabelText(/amount/i), "0");
  await userEvent.click(screen.getByRole("button", { name: /transfer/i }));
  expect(await screen.findByText(/valid amount greater than 0/i)).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});
