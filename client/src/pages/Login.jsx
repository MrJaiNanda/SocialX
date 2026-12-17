import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verificationPrompt, setVerificationPrompt] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedInUser = await login(email, password);
      if (loggedInUser.emailVerified) {
        navigate("/");
      } else {
        setVerificationPrompt(true);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Could not log you in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <div className="max-w-sm mx-auto mt-16 px-4">
      <h1 className="text-2xl font-extrabold text-ink mb-1">Welcome back</h1>
      <p className="text-subtext mb-6">Log in to your SocialX account.</p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-ink mb-1">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-border rounded-lg px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

      <div className="relative">
  <label htmlFor="password" className="block text-sm font-medium text-ink mb-1">
    Password
  </label>
  <input
    id="password"
    type={showPassword ? "text" : "password"}
    required
    value={password}
    onChange={(e) => setPassword(e.target.value)}
    className="w-full border border-border rounded-lg px-3 py-2 pr-16 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
  />
  <button
    type="button"
    onClick={() => setShowPassword((s) => !s)}
    className="absolute right-3 top-9 text-xs font-semibold text-subtext hover:text-brand"
  >
    {showPassword ? "Hide" : "Show"}
  </button>
  </div>

        {error && <p className="text-accent text-sm">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-brand text-white font-semibold py-2.5 rounded-lg hover:bg-brand-dark disabled:opacity-50 transition-colors"
        >
          {submitting ? "Logging in..." : "Log in"}
        </button>
      </form>

      <p className="text-sm text-center mt-4">
        <Link to="/forgot-password" className="text-brand font-medium hover:underline">
          Forgot password?
        </Link>
      </p>

      <p className="text-sm text-subtext mt-5 text-center">
        Don't have an account?{" "}
        <Link to="/register" className="text-brand font-medium hover:underline">
          Sign up
        </Link>
      </p>
    </div>
    {verificationPrompt && (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-verification-prompt-heading"
          className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl"
        >
          <h2 id="email-verification-prompt-heading" className="text-xl font-bold text-ink">
            Verify your email
          </h2>
          <p className="mt-2 text-sm leading-6 text-subtext">
            Your email address hasn’t been verified yet. Complete verification in Settings to help confirm your account.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-subtext hover:bg-muted"
            >
              Do this later
            </button>
            <button
              type="button"
              onClick={() => navigate("/settings?verifyEmail=1")}
              className="min-h-11 rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Continue to verification
            </button>
          </div>
        </section>
      </div>
    )}
    </>
  );
}
