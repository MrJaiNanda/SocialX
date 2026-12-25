import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios.js";

function usePeopleSearch(query) {
  const [results, setResults] = useState([]);
  useEffect(() => {
    let active = true;
    setResults([]);
    if (query.trim().length < 2) return undefined;
    const timer = window.setTimeout(() => {
      api.get("/users/search", { params: { q: query.trim() } })
        .then(({ data }) => { if (active) setResults((data.users || []).slice(0, 6)); })
        .catch(() => { if (active) setResults([]); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);
  return results;
}

function Suggestions({ users, onSelect }) {
  if (!users.length) return null;
  return <div className="rounded-xl border border-border bg-surface p-1">
    {users.map((user) => <button key={user._id} type="button" onClick={() => onSelect(user)}
      className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-muted">
      {user.displayName || user.username} <span className="text-subtext">@{user.username}</span>
    </button>)}
  </div>;
}

export function MentionTextarea({ value, onChange, ...props }) {
  const input = useRef(null);
  const [range, setRange] = useState(null);
  const users = usePeopleSearch(range?.query || "");
  const updateRange = (text, cursor) => {
    const match = text.slice(0, cursor).match(/(?:^|\s)@([a-zA-Z0-9_]{1,20})$/);
    setRange(match ? { start: cursor - match[1].length - 1, end: cursor, query: match[1] } : null);
  };
  const select = (user) => {
    if (!range) return;
    const insert = "@" + user.username + " ";
    const next = value.slice(0, range.start) + insert + value.slice(range.end);
    if (next.length > (props.maxLength || 500)) return;
    const cursor = range.start + insert.length;
    onChange(next);
    setRange(null);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(cursor, cursor); });
  };
  return <div className="min-w-0 flex-1" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setRange(null);
  }}>
    <textarea {...props} aria-label={props["aria-label"] || props.placeholder || "Text"} ref={input} value={value}
      onChange={(event) => {
        const next = event.target.value.slice(0, props.maxLength || 500);
        onChange(next);
        updateRange(next, event.target.selectionStart);
      }}
      onKeyUp={(event) => { if (event.key === "Escape") setRange(null); }}
      onClick={(event) => updateRange(value, event.target.selectionStart)} />
    <Suggestions users={range ? users : []} onSelect={select} />
  </div>;
}

export function TagPeoplePicker({ people, onChange, children }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const users = usePeopleSearch(open ? query : "");
  const tagAction = <button type="button" aria-expanded={open} title="Tag people" onClick={() => setOpen((value) => !value)}
    className="inline-flex h-10 shrink-0 items-center justify-center rounded-full px-3 text-sm font-semibold text-brand hover:bg-brand/10">Tag</button>;
  return <>
    {children ? children(tagAction) : tagAction}
    {(people.length > 0 || open) && <div className="my-2 space-y-2">
    {people.length > 0 && <div className="flex flex-wrap gap-2">
      {people.map((person) => <button type="button" key={person._id}
        onClick={() => onChange(people.filter((item) => item._id !== person._id))}
        aria-label={`Remove tag for ${person.username}`}
        className="rounded-full bg-brand-light px-3 py-1 text-xs text-brand">
        @{person.username} ×
      </button>)}
    </div>}
    {open && <>
      <input value={query} onChange={(event) => setQuery(event.target.value)}
        aria-label="Search people to tag" placeholder="Search people to tag" className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm text-ink" />
      <Suggestions users={users.filter((user) => !people.some((person) => person._id === user._id))}
        onSelect={(user) => {
          if (people.length < 10) onChange([...people, user]);
          setQuery("");
          setOpen(false);
        }} />
    </>}
    </div>}
  </>;
}

export function TaggedPeople({ people }) {
  const visible = (people || []).filter((person) => person?.username);
  if (!visible.length) return null;
  return <p className="mt-2 text-sm text-subtext">Tagged
    {visible.map((person, index) => <span key={person._id}>{index ? ", " : " "}
      <Link to={"/profile/" + encodeURIComponent(person.username)} className="font-medium text-brand hover:underline">
        @{person.username}
      </Link>
    </span>)}
  </p>;
}
