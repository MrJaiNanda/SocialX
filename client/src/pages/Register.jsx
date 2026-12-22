import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const CODE_LENGTH = 6;

export default function Register() {
  const { requestSignupOtp, resendSignupOtp, verifySignupOtp } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState("details");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState(Array(CODE_LENGTH).fill(""));
  const [secondsUntilResend, setSecondsUntilResend] = useState(0);
  const [attemptsRemaining, setAttemptsRemaining] = useState(5);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const codeInputs = useRef([]);

  useEffect(() => {
    if (secondsUntilResend <= 0) return undefined;
    const timer = window.setInterval(
      () => setSecondsUntilResend((seconds) => Math.max(0, seconds - 1)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [secondsUntilResend]);

  useEffect(() => {
    if (
      secondsUntilResend === 0 &&
      error === "Please wait before requesting another verification code."
    ) {
      setError("");
    }
  }, [secondsUntilResend, error]);

  const handleRequestCode = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await requestSignupOtp({ name, username, email, password });
      setMessage(data.message);
      setSecondsUntilResend(data.resendAfterSeconds || 60);
      setAttemptsRemaining(5);
      setOtp(Array(CODE_LENGTH).fill(""));
      setStep("verify");
      window.setTimeout(() => codeInputs.current[0]?.focus(), 0);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not send a verification code.");
      if (requestError.response?.data?.retryAfterSeconds) {
        setSecondsUntilResend(requestError.response.data.retryAfterSeconds);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (event) => {
    event.preventDefault();
    setError("");
    const code = otp.join("");
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the complete six-digit code.");
      return;
    }
    setSubmitting(true);
    try {
      await verifySignupOtp(email, code);
      navigate("/");
    } catch (requestError) {
      const data = requestError.response?.data;
      if (typeof data?.attemptsRemaining === "number") {
        setAttemptsRemaining(data.attemptsRemaining);
      }
      setError(data?.message || "Could not verify your email.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const { data } = await resendSignupOtp(email);
      setMessage(data.message);
      setSecondsUntilResend(data.resendAfterSeconds || 60);
      setAttemptsRemaining(5);
      setOtp(Array(CODE_LENGTH).fill(""));
      codeInputs.current[0]?.focus();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not resend the code.");
      if (requestError.response?.data?.retryAfterSeconds) {
        setSecondsUntilResend(requestError.response.data.retryAfterSeconds);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const updateCode = (index, value) => {
    const digits = value.replace(/\D/g, "");
    if (!digits) {
      setOtp((current) => current.map((digit, position) => position === index ? "" : digit));
      return;
    }
    const next = [...otp];
    digits.slice(0, CODE_LENGTH - index).split("").forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    setOtp(next);
    codeInputs.current[Math.min(index + digits.length, CODE_LENGTH - 1)]?.focus();
  };

  const handleCodeKeyDown = (index, event) => {
    if (event.key === "Backspace" && !otp[index] && index > 0) {
      codeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      codeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < CODE_LENGTH - 1) {
      codeInputs.current[index + 1]?.focus();
    }
  };

  const editDetails = () => {
    setError("");
    setMessage("");
    setStep("details");
  };

  return (
    <div className="mx-auto mt-12 max-w-md px-4 pb-8 sm:mt-16">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <h1 className="mb-1 text-2xl font-extrabold text-ink">
          {step === "details" ? "Create your account" : "Verify your email"}
        </h1>
        <p className="mb-6 text-sm text-subtext">
          {step === "details"
            ? "Join SocialX after confirming your email address."
            : `Enter the six-digit code sent to ${email}.`}
        </p>

        {step === "details" ? (
          <form onSubmit={handleRequestCode} className="space-y-4">
            <div>
              <label htmlFor="signup-name" className="mb-1 block text-sm font-medium text-ink">Name</label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                maxLength={50}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
            <div>
              <label htmlFor="signup-username" className="mb-1 block text-sm font-medium text-ink">Username</label>
              <input
                id="signup-username"
                type="text"
                autoCapitalize="none"
                autoComplete="username"
                minLength={3}
                maxLength={20}
                pattern="[A-Za-z0-9_]{3,20}"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
              <p className="mt-1 text-xs text-subtext">3–20 letters, numbers, or underscores.</p>
            </div>
            <div>
              <label htmlFor="signup-email" className="mb-1 block text-sm font-medium text-ink">Email</label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
            <div>
              <label htmlFor="signup-password" className="mb-1 block text-sm font-medium text-ink">Password</label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
            <div>
              <label htmlFor="signup-confirm-password" className="mb-1 block text-sm font-medium text-ink">Confirm password</label>
              <input
                id="signup-confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                maxLength={128}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
            {error && <p role="alert" className="text-sm text-accent">{error}</p>}
            <button
              type="submit"
              disabled={submitting || secondsUntilResend > 0}
              className="w-full rounded-lg bg-brand-fill py-2.5 font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
            >
              {submitting
                ? "Sending code..."
                : secondsUntilResend > 0
                  ? `Try again in ${secondsUntilResend}s`
                  : "Send Verification Code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="space-y-5">
            {message && <p role="status" className="text-sm text-subtext">{message}</p>}
            <div>
              <label className="mb-2 block text-sm font-medium text-ink" htmlFor="signup-code-0">
                Verification code
              </label>
              <div className="flex justify-between gap-2">
                {otp.map((digit, index) => (
                  <input
                    key={index}
                    ref={(element) => { codeInputs.current[index] = element; }}
                    id={`signup-code-${index}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    pattern="[0-9]*"
                    maxLength={index === 0 ? 6 : 1}
                    aria-label={`Verification digit ${index + 1}`}
                    required
                    value={digit}
                    onChange={(event) => updateCode(index, event.target.value)}
                    onKeyDown={(event) => handleCodeKeyDown(index, event)}
                    onPaste={(event) => {
                      const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, CODE_LENGTH);
                      if (!pasted) return;
                      event.preventDefault();
                      updateCode(0, pasted);
                    }}
                    className="h-12 min-w-0 w-12 rounded-lg border border-border bg-surface text-center text-xl font-bold text-ink focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-subtext">
                {attemptsRemaining} {attemptsRemaining === 1 ? "attempt" : "attempts"} remaining.
              </p>
            </div>
            {error && <p role="alert" className="text-sm text-accent">{error}</p>}
            <button
              type="submit"
              disabled={submitting || otp.join("").length !== CODE_LENGTH}
              className="w-full rounded-lg bg-brand-fill py-2.5 font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
            >
              {submitting ? "Verifying..." : "Verify & Create Account"}
            </button>
            <div className="flex flex-col items-center gap-3 text-sm">
              <button
                type="button"
                onClick={handleResend}
                disabled={submitting || secondsUntilResend > 0}
                className="font-medium text-brand hover:underline disabled:cursor-not-allowed disabled:text-subtext"
              >
                {secondsUntilResend > 0 ? `Resend code in ${secondsUntilResend}s` : "Resend code"}
              </button>
              <button type="button" onClick={editDetails} className="font-medium text-subtext hover:text-brand">
                Edit details / Change email
              </button>
            </div>
          </form>
        )}
      </div>

      <p className="mt-5 text-center text-sm text-subtext">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-brand hover:underline">Log in</Link>
      </p>
    </div>
  );
}
