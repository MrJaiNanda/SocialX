import axios from "axios";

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

export default api;
