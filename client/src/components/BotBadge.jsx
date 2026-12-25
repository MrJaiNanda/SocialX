export default function BotBadge({ isBot, botLabel }) {
  if (!isBot) return null;
  return (
    <span
      role="img"
      aria-label="Automated SocialX account"
      title={botLabel ? `Automated account: ${botLabel}` : "Automated SocialX account"}
      className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 dark:bg-indigo-950 dark:text-indigo-200 dark:ring-indigo-800"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="mr-1 h-3 w-3" fill="currentColor">
        <rect x="4" y="7" width="12" height="9" rx="2" />
        <rect x="8" y="3" width="4" height="3" rx="1" />
        <circle cx="8" cy="11" r="1" fill="white" />
        <circle cx="12" cy="11" r="1" fill="white" />
      </svg>
      {botLabel || "Bot"}
    </span>
  );
}
