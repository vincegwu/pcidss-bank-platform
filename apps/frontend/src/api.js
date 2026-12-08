// Single place for talking to the backend and for the login session.
//
// - API_BASE_URL is empty by default => same-origin relative "/api/..." requests,
//   which the ingress (deployment/ingress.yaml) routes to bank-backend-service.
//   Override at BUILD time with REACT_APP_API_URL (e.g. http://localhost:8080).
// - All requests go through apiRequest(), which attaches the JWT, turns every
//   non-2xx / success:false response into an ApiError with a readable message,
//   and on 401 clears the session and sends the user to the login page.

export const API_BASE_URL = (process.env.REACT_APP_API_URL || "").replace(/\/+$/, "");

export const ROLES = Object.freeze({
  ADMIN: "ADMIN",
  BANK: "BANK",
  CUSTOMER: "CUSTOMER",
});

const AUTH_KEY = "auth";
// keys used by older versions of the app; removed on login/logout
const LEGACY_KEYS = [
  "active-admin", "admin-jwtToken",
  "active-bank", "bank-jwtToken",
  "active-customer", "customer-jwtToken",
];

// ---------------------------------------------------------------- session

const decodeJwtPayload = (token) => {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), "=")));
  } catch {
    return null;
  }
};

const isExpired = (token) => {
  const payload = decodeJwtPayload(token);
  // no/invalid exp => let the backend decide
  return Boolean(payload && payload.exp && payload.exp * 1000 <= Date.now());
};

export const clearAuth = () => {
  sessionStorage.removeItem(AUTH_KEY);
  LEGACY_KEYS.forEach((k) => sessionStorage.removeItem(k));
};

/** Returns { user, token } for the logged-in user, or null. */
export const getAuth = () => {
  let auth = null;
  try {
    auth = JSON.parse(sessionStorage.getItem(AUTH_KEY));
  } catch {
    auth = null;
  }
  if (!auth || !auth.token || !auth.user) return null;
  if (isExpired(auth.token)) {
    clearAuth();
    return null;
  }
  return auth;
};

export const setAuth = (user, token) => {
  LEGACY_KEYS.forEach((k) => sessionStorage.removeItem(k));
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token }));
};

export const currentUser = () => {
  const auth = getAuth();
  return auth ? auth.user : null;
};

export const currentRole = () => {
  const user = currentUser();
  return user ? user.roles : null;
};

/** Log out and do a full reload so every component sees the cleared session. */
export const logout = () => {
  clearAuth();
  window.location.assign("/home");
};

// ---------------------------------------------------------------- requests

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const defaultMessage = (status) => {
  if (status === 401) return "Your session has expired. Please log in again.";
  if (status === 403) return "You are not allowed to perform this action.";
  if (status === 404) return "The requested item was not found.";
  if (status >= 500) return "Something went wrong on the server. Please try again later.";
  return "The request could not be completed.";
};

const buildUrl = (path, params) => {
  let url = API_BASE_URL + path;
  if (params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") query.append(key, value);
    });
    const qs = query.toString();
    if (qs) url += (url.includes("?") ? "&" : "?") + qs;
  }
  return url;
};

let redirectingToLogin = false;

const handleUnauthorized = () => {
  clearAuth();
  if (redirectingToLogin || window.location.pathname === "/user/login") return;
  redirectingToLogin = true;
  window.location.assign("/user/login?expired=1");
};

/**
 * Calls the backend and returns the parsed JSON body.
 * Throws ApiError (with .status and a user-facing .message) on any failure.
 *
 * options: { method, body, params, raw }
 *   raw: true returns the fetch Response (e.g. for file downloads) after the status check.
 */
export const apiRequest = async (path, { method = "GET", body, params, raw = false } = {}) => {
  const auth = getAuth();
  const headers = { Accept: raw ? "*/*" : "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) headers.Authorization = "Bearer " + auth.token;

  let response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Unable to reach the server. Please check your connection and try again.", 0);
  }

  if (response.status === 401) {
    handleUnauthorized();
    throw new ApiError(defaultMessage(401), 401);
  }

  if (raw) {
    if (!response.ok) throw new ApiError(defaultMessage(response.status), response.status);
    return response;
  }

  // some error responses (e.g. 403 from the security layer) have an empty body
  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok || (data && data.success === false)) {
    const message = (data && data.responseMessage) || defaultMessage(response.status);
    throw new ApiError(message, response.ok ? 400 : response.status);
  }
  return data || {};
};

export const apiGet = (path, params) => apiRequest(path, { params });
export const apiPost = (path, body) => apiRequest(path, { method: "POST", body });
