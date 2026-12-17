import { createContext, useContext, useEffect, useState } from "react";
import api, {
  registerAuthFailureHandler,
  resetAuthFailureGuard,
} from "../api/axios.js";

const AuthContext = createContext(null);

// Wraps the whole app so any component can ask "who is logged in?"
// via the useAuth() hook below.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true while we check for a saved session
  const [sessionNotice, setSessionNotice] = useState("");

  useEffect(() => registerAuthFailureHandler(() => {
    setUser(null);
    setSessionNotice("Your session expired. Please log in again.");
  }), []);

  // On first load, if there's a saved token, ask the API who it belongs to.
  useEffect(() => {
    const token = localStorage.getItem("socialx_token");
    if (!token) {
      setLoading(false);
      return;
    }

    api
      .get("/auth/me")
      .then((res) => setUser(res.data.user))
      .catch(() => localStorage.removeItem("socialx_token"))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await api.post("/auth/login", { email, password });
    localStorage.setItem("socialx_token", res.data.token);
    resetAuthFailureGuard();
    setSessionNotice("");
    setUser(res.data.user);
    return res.data.user;
  };

  const requestSignupOtp = async (details) =>
    api.post("/auth/register/request-otp", details);

  const resendSignupOtp = async (email) =>
    api.post("/auth/register/resend-otp", { email });

  const verifySignupOtp = async (email, otp) => {
    const res = await api.post("/auth/register/verify-otp", { email, otp });
    localStorage.setItem("socialx_token", res.data.token);
    resetAuthFailureGuard();
    setSessionNotice("");
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          try {
            await api.delete("/notifications/push/subscription", {
              data: subscription.toJSON(),
            });
          } catch (error) {
            console.error("Could not remove the logged-out push subscription:", error);
          }
          await subscription.unsubscribe();
        }
      }
    } catch (error) {
      console.error("Could not clean up push notifications during logout:", error);
    }
    localStorage.removeItem("socialx_token");
    resetAuthFailureGuard();
    setSessionNotice("");
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        sessionNotice,
        dismissSessionNotice: () => setSessionNotice(""),
        login,
        requestSignupOtp,
        resendSignupOtp,
        verifySignupOtp,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// Convenience hook: const { user, login, logout } = useAuth();
export function useAuth() {
  return useContext(AuthContext);
}
