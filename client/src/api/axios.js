import axios from "axios";

let handleAuthFailure = null;
let authFailureHandled = false;

export const registerAuthFailureHandler = (handler) => {
  handleAuthFailure = handler;
  return () => {
    if (handleAuthFailure === handler) handleAuthFailure = null;
  };
};

export const resetAuthFailureGuard = () => {
  authFailureHandled = false;
};

// One shared axios instance for the whole app.
// The base URL points at our Express API (see .env -> VITE_API_URL).
const configuredApiUrl = import.meta.env.VITE_API_URL;
const productionApiUrl =
  configuredApiUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configuredApiUrl)
    ? configuredApiUrl
    : "https://socialx-3fcx.onrender.com/api";

const api = axios.create({
  baseURL: import.meta.env.PROD
    ? productionApiUrl
    : configuredApiUrl || "http://localhost:5000/api",
});

// Attach the saved login token (if any) to every outgoing request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("socialx_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      if (error.code !== "ERR_CANCELED") {
        error.userMessage = "Unable to reach SocialX. Check your connection and try again.";
      }
      return Promise.reject(error);
    }

    if (error.response.status === 401) {
      const requestUrl = error.config?.url || "";
      const isAuthEntryPoint =
        /\/auth\/(?:login|register|refresh|forgot-password|reset-password)(?:[?#]|$)/i.test(requestUrl);
      const isPublicRead =
        error.config?.method === "get" &&
        (requestUrl === "/posts" || /^\/(?:posts(?:\/|$)|users\/[^/]+$)/i.test(requestUrl));
      if (!isAuthEntryPoint && !isPublicRead && !authFailureHandled) {
        authFailureHandled = true;
        localStorage.removeItem("socialx_token");
        handleAuthFailure?.();
      }
      error.userMessage = "Your session expired. Please log in again.";
    }

    return Promise.reject(error);
  }
);

export default api;
