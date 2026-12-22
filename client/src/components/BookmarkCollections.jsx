import { useEffect, useState } from "react";
import api from "../api/axios.js";
import PostCard from "./PostCard.jsx";
import { announceCollectionChange } from "./CollectionPicker.jsx";

const base = "/users/me/bookmark-collections";

export default function BookmarkCollections() {
  const [collections, setCollections] = useState([]);
  const [selected, setSelected] = useState("");
  const [posts, setPosts] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("socialx-collections-changed", refresh);
    return () => window.removeEventListener("socialx-collections-changed", refresh);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const request = selected
      ? api.get(`${base}/${selected}/posts`, { params: { page: 1 } })
      : api.get(base);
    request.then(({ data }) => {
      if (!active) return;
      if (selected) { setPosts(data.posts); setPage(1); setHasMore(data.hasMore); }
      else setCollections(data.collections);
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.message || "Could not load collections.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selected, revision]);

  const saveName = async (event) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      if (editing) await api.patch(`${base}/${editing}`, { name });
      else await api.post(base, { name });
      setName("");
      setEditing("");
      announceCollectionChange();
    } catch (requestError) { setError(requestError.response?.data?.message || "Could not save collection."); }
    finally { setBusy(false); }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this collection? Saved posts will remain in Saved.")) return;
    setBusy(true);
    setError("");
    try { await api.delete(`${base}/${id}`); announceCollectionChange(); }
    catch (requestError) { setError(requestError.response?.data?.message || "Could not delete collection."); }
    finally { setBusy(false); }
  };

  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await api.get(`${base}/${selected}/posts`, { params: { page: page + 1 } });
      setPosts((current) => [...current, ...data.posts.filter((post) => !current.some((item) => item._id === post._id))]);
      setPage(data.page);
      setHasMore(data.hasMore);
    } catch { setError("Could not load more posts."); }
    finally { setBusy(false); }
  };

  return (
    <section aria-label="Bookmark collections" className="space-y-4">
      {selected ? (
        <button type="button" onClick={() => { setSelected(""); setPosts([]); }} className="text-sm font-semibold text-brand">
          ← All collections
        </button>
      ) : (
        <form onSubmit={saveName} className="flex flex-wrap gap-2">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60}
            aria-label="Collection name" placeholder="Collection name"
            className="min-w-0 flex-1 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-ink" />
          <button disabled={busy || !name.trim()} className="rounded-lg bg-brand-fill px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {editing ? "Save name" : "Create collection"}
          </button>
          {editing && <button type="button" onClick={() => { setEditing(""); setName(""); }} className="text-sm text-brand">Cancel</button>}
        </form>
      )}
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
      {loading ? <p role="status" className="text-sm text-subtext">Loading collections…</p> : selected ? (
        <>
          {!posts.length && <p className="text-sm text-subtext">No posts in this collection yet.</p>}
          {posts.map((post) => <PostCard key={post._id} post={post} onPostDeleted={announceCollectionChange} />)}
          {hasMore && <button type="button" onClick={() => void loadMore()} disabled={busy} className="text-sm text-brand">Load more</button>}
        </>
      ) : (
        <>
          {!collections.length && <p className="text-sm text-subtext">Create a collection to organize your saved posts.</p>}
          {collections.map((collection) => (
            <div key={collection._id} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4">
              <button type="button" onClick={() => setSelected(collection._id)} className="min-w-0 flex-1 text-left">
                <span className="block font-semibold text-ink">{collection.name}</span>
                <span className="text-xs text-subtext">{collection.count} posts</span>
              </button>
              <button type="button" disabled={busy} onClick={() => { setEditing(collection._id); setName(collection.name); }} className="text-sm text-brand">Rename</button>
              <button type="button" disabled={busy} onClick={() => void remove(collection._id)} className="text-sm text-accent">Delete</button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
