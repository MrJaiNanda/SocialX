import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function AuthGateModal() {
  const [gate, setGate] = useState(null);

  useEffect(() => {
    const open = (event) => setGate(event.detail);
    window.addEventListener("socialx-auth-gate", open);
    return () => window.removeEventListener("socialx-auth-gate", open);
  }, []);

  if (!gate) return null;

  const next = encodeURIComponent(gate.next || "/");
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/40 p-4 sm:items-center" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setGate(null);
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="auth-gate-title" className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-xl">
        <h2 id="auth-gate-title" className="text-lg font-extrabold text-ink">Join SocialX to continue</h2>
        <p className="mt-2 text-sm text-subtext">
          Verify your email in about one minute to {gate.actionLabel || "interact"} on SocialX.
        </p>
        <div className="mt-5 flex gap-3">
          <Link to={`/register?next=${next}`} onClick={() => setGate(null)} className="flex-1 rounded-full bg-brand-fill px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-brand-dark">
            Create account
          </Link>
          <Link to={`/login?next=${next}`} onClick={() => setGate(null)} className="flex-1 rounded-full border border-border px-4 py-2.5 text-center text-sm font-semibold text-ink hover:bg-muted">
            Log in
          </Link>
        </div>
      </section>
    </div>
  );
}
