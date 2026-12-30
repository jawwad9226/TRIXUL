/**
 * api/client.js
 * Centralized Axios instance pointed at the Django backend.
 * Automatically injects JWT Bearer tokens and refreshes on 401.
 */
import axios from "axios";

const API_BASE_URL =
  import.meta.env.API_BASE_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  "";

export const TOKEN_KEY = "trixul_token";
export const LEGACY_TOKEN_KEY = "access_token";
export const REFRESH_KEY = "trixul_refresh";
export const ADMIN_USER_KEY = "trixul_admin_user";

const AUTH_EXPIRED_LISTENERS = new Set();
let refreshPromise = null;

export function getStoredAccessToken() {
  return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY);
}

export function getStoredAdminUser() {
  try {
    const raw = localStorage.getItem(ADMIN_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAdminSession({ access, refresh, employee }) {
  if (access) {
    localStorage.setItem(TOKEN_KEY, access);
  }
  if (refresh) {
    localStorage.setItem(REFRESH_KEY, refresh);
  }
  if (employee) {
    localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(employee));
  }
}

export function clearAdminSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
}

export function onAuthExpired(listener) {
  AUTH_EXPIRED_LISTENERS.add(listener);
  return () => AUTH_EXPIRED_LISTENERS.delete(listener);
}

function notifyAuthExpired() {
  AUTH_EXPIRED_LISTENERS.forEach((listener) => {
    try {
      listener();
    } catch {
      // Listener errors should not block session cleanup.
    }
  });
}

function isAuthBypassUrl(url = "") {
  return (
    url.includes("/api/v1/admin/auth/login/") ||
    url.includes("/api/v1/auth/refresh/")
  );
}

function buildRefreshUrl() {
  const base = API_BASE_URL.replace(/\/+$/, "");
  return `${base}/api/v1/auth/refresh/`;
}

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});

// Attach JWT access token when present in storage
client.interceptors.request.use(
  (config) => {
    if (!isAuthBypassUrl(config.url)) {
      const token = getStoredAccessToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Single-flight 401 token refresh with retry guard
client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    if (
      status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isAuthBypassUrl(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) {
      clearAdminSession();
      notifyAuthExpired();
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = axios
          .post(
            buildRefreshUrl(),
            { refresh: refreshToken },
            {
              headers: { "Content-Type": "application/json" },
              timeout: 10000,
            },
          )
          .then((res) => {
            const newAccess = res.data?.access || res.data?.token;
            if (!newAccess) {
              throw new Error("Refresh response missing access token.");
            }
            localStorage.setItem(TOKEN_KEY, newAccess);
            if (res.data?.refresh) {
              localStorage.setItem(REFRESH_KEY, res.data.refresh);
            }
            return newAccess;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const freshAccessToken = await refreshPromise;
      originalRequest.headers.Authorization = `Bearer ${freshAccessToken}`;
      return client(originalRequest);
    } catch (refreshError) {
      clearAdminSession();
      notifyAuthExpired();
      return Promise.reject(refreshError);
    }
  },
);

export default client;
