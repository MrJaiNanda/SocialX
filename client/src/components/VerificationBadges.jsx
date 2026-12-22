function VerifiedBadge({ type, label }) {
  return (
    <span
      role="img"
      aria-label={`${label} verified`}
      title={`${label} verified`}
      className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-fill text-white"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3 w-3">
        <path d="m3.5 8.2 2.8 2.7 6.2-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only">{type}</span>
    </span>
  );
}

export default function VerificationBadges({ emailVerified }) {
  if (!emailVerified) return null;

  return (
    <span className="inline-flex items-center gap-1" aria-label="Email verified">
      {emailVerified && <VerifiedBadge type="email" label="Email" />}
    </span>
  );
}
