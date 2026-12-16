import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios.js";
import Avatar from "../components/Avatar.jsx";
import VerificationBadges from "../components/VerificationBadges.jsx";

export default function Search() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const trimmedQuery = query.trim();

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setUsers([]);
      setLoading(false);
      setError("");
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get("/users/search", {
          params: { q: trimmedQuery },
          signal: controller.signal,
        });
        setUsers(response.data.users);
      } catch (requestError) {
        if (requestError.code !== "ERR_CANCELED") {
          setError(requestError.response?.data?.message || "Could not search for users.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [trimmedQuery]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
      <header className="mb-5">
        <h1 className="text-2xl font-extrabold text-ink">Find people</h1>
        <p className="mt-1 text-sm text-subtext">
          Search by username or name. Relevant matches appear first, with people you follow prioritized.
        </p>
      </header>

      <label htmlFor="people-search" className="sr-only">Search by name or username</label>
      <div className="relative">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-subtext">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          id="people-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value.slice(0, 60))}
          placeholder="Search name or username"
          className="min-h-12 w-full rounded-xl border border-border bg-surface pl-12 pr-4 text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </div>

      {trimmedQuery.length < 2 && (
        <p className="py-10 text-center text-sm text-subtext">Type at least 2 characters to search.</p>
      )}
      {loading && <p role="status" className="py-8 text-center text-sm text-subtext">Searching...</p>}
      {error && <p role="alert" className="py-8 text-center text-sm text-accent">{error}</p>}
      {!loading && !error && trimmedQuery.length >= 2 && users.length === 0 && (
        <p className="py-10 text-center text-sm text-subtext">No people found for “{trimmedQuery}”.</p>
      )}

      <ul className="mt-4 space-y-3">
        {users.map((profile) => (
          <li key={profile._id}>
            <Link
              to={`/profile/${encodeURIComponent(profile.username)}`}
              className="flex min-h-20 items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50 hover:bg-muted"
            >
              <Avatar
                username={profile.displayName || profile.username}
                color={profile.avatarColor}
                profilePhoto={profile.profilePhoto}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  <span className="truncate">{profile.displayName || profile.username}</span>
                  <VerificationBadges
                    emailVerified={profile.emailVerified}
                  />
                </span>
                <span className="mt-0.5 block truncate text-sm text-subtext">@{profile.username}</span>
              </span>
              {profile.isFollowing && (
                <span className="shrink-0 rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                  Following
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
