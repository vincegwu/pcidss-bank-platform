import { ApiError, apiGet, apiPost, getAuth, setAuth } from "./api";

const token = () => `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.y`;

const mockResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)),
});

const originalLocation = window.location;

beforeEach(() => {
  sessionStorage.clear();
  global.fetch = jest.fn();
  delete window.location;
  window.location = { assign: jest.fn(), pathname: "/bank/customer/all" };
});

afterAll(() => {
  window.location = originalLocation;
});

test("attaches the JWT and builds the query string", async () => {
  setAuth({ id: 1, roles: "BANK" }, token());
  global.fetch.mockResolvedValue(mockResponse(200, { success: true, users: [] }));

  await apiGet("/api/user/bank/customers", { bankId: 3, empty: "" });

  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toBe("/api/user/bank/customers?bankId=3");
  expect(options.headers.Authorization).toMatch(/^Bearer x\./);
});

test("uses the backend's message for failed requests", async () => {
  global.fetch.mockResolvedValue(
    mockResponse(400, { success: false, responseMessage: "Insufficient balance" })
  );
  await expect(apiPost("/api/bank/transaction/withdraw", {})).rejects.toEqual(
    new ApiError("Insufficient balance", 400)
  );
});

test("treats success:false as a failure even with HTTP 200", async () => {
  global.fetch.mockResolvedValue(mockResponse(200, { success: false, responseMessage: "Nope" }));
  await expect(apiGet("/api/x")).rejects.toMatchObject({ message: "Nope" });
});

test("403 with an empty body gets a readable message", async () => {
  global.fetch.mockResolvedValue(mockResponse(403));
  await expect(apiGet("/api/x")).rejects.toMatchObject({
    status: 403,
    message: "You are not allowed to perform this action.",
  });
});

test("401 clears the session and redirects to the login page", async () => {
  setAuth({ id: 1, roles: "ADMIN" }, token());
  global.fetch.mockResolvedValue(mockResponse(401));

  await expect(apiGet("/api/x")).rejects.toMatchObject({ status: 401 });
  expect(getAuth()).toBeNull();
  expect(window.location.assign).toHaveBeenCalledWith("/user/login?expired=1");
});

test("network failures become a friendly error", async () => {
  global.fetch.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(apiGet("/api/x")).rejects.toMatchObject({
    status: 0,
    message: expect.stringMatching(/unable to reach the server/i),
  });
});

test("ignores tokens left by older versions of the app", () => {
  sessionStorage.setItem("admin-jwtToken", "old");
  sessionStorage.setItem("active-admin", JSON.stringify({ id: 1 }));
  expect(getAuth()).toBeNull();
});
