import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios.js";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleRequestCode = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const response = await api.post("/auth/forgot-password", { email });
      setMessage(response.data.message);
      setCodeSent(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not send a verification code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post("/auth/reset-password", { email, otp, password });
      setMessage(response.data.message);
      setComplete(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not reset your password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-16 px-4">
      <h1 className="text-2xl font-extrabold text-ink mb-1">Reset your password</h1>
      <p className="text-subtext mb-6">
        {complete
          ? "Your password has been updated."
          : "We'll email you a six-digit verification code."}
      </p>

      {!codeSent ? (
        <form onSubmit={handleRequestCode} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-ink mb-1">
              Email
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          {error && <p role="alert" className="text-accent text-sm">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-brand-fill text-white font-semibold py-2.5 rounded-lg hover:bg-brand-dark disabled:opacity-50 transition-colors"
          >
            {submitting ? "Sending code..." : "Send verification code"}
          </button>
        </form>
      ) : !complete ? (
        <form onSubmit={handleResetPassword} className="space-y-4">
          {message && <p role="status" className="text-subtext text-sm">{message}</p>}
          <div>
            <label htmlFor="reset-code" className="block text-sm font-medium text-ink mb-1">
              Six-digit code
            </label>
            <input
              id="reset-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-ink mb-1">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="block text-sm font-medium text-ink mb-1">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          {error && <p role="alert" className="text-accent text-sm">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-brand-fill text-white font-semibold py-2.5 rounded-lg hover:bg-brand-dark disabled:opacity-50 transition-colors"
          >
            {submitting ? "Updating password..." : "Update password"}
          </button>
          <button
            type="button"
            onClick={() => {
              setCodeSent(false);
              setOtp("");
              setMessage("");
              setError("");
            }}
            className="w-full text-sm text-brand font-medium hover:underline"
          >
            Use a different email address
          </button>
        </form>
      ) : (
        <p role="status" className="text-sm text-subtext">{message}</p>
      )}

      <p className="text-sm text-subtext mt-5 text-center">
        <Link to="/login" className="text-brand font-medium hover:underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}
