import { useEffect, useState } from "react";
import api from "../api/axios.js";

export const announceCollectionChange = () => window.dispatchEvent(new window.Event("socialx-collections-changed"));

export default function CollectionPicker({ postId, onClose, onSaved }) {
  const [collections, setCollections] = useState([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/users/me/bookmark-collections", { params: { postId } })
      .then(({ data }) => { if (active) setCollections(data.collections); })
      .catch(() => { if (active) setError("Could not load collections."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [postId]);

  const change = async (collection) => {
    setBusy(true);
    setError("");
    try {
      const url = `/users/me/bookmark-collections/${collection._id}/posts/${postId}`;
      if (collection.containsPost) await api.delete(url);
      else {
        await api.put(url);
        onSaved?.();
      }
      setCollections((items) => items.map((item) => item._id === collection._id
        ? { ...item, containsPost: !item.containsPost, count: item.count + (item.containsPost ? -1 : 1) } : item));
      announceCollectionChange();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update collection.");
    } finally { setBusy(false); }
  };

  const create = async (event) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/users/me/bookmark-collections", { name });
      setCollections((items) => [...items, { ...data.collection, containsPost: false }]);
      setName("");
      announceCollectionChange();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not create collection.");
    } finally { setBusy(false); }
  };

  return (
    <div role="dialog" aria-label="Bookmark collections" className="mt-3 space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-ink">Bookmark collections</h3>
        <button type="button" onClick={onClose} className="text-sm text-brand">Close</button>
      </div>
      {loading && <p role="status" className="text-sm text-subtext">Loading collections…</p>}
      {!loading && !collections.length && <p className="text-sm text-subtext">Create a collection to organize this post.</p>}
      {collections.map((collection) => (
        <button key={collection._id} type="button" disabled={busy} aria-pressed={collection.containsPost}
          onClick={() => void change(collection)}
          className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-sm text-ink">
          <span>{collection.name}</span><span className="text-brand">{collection.containsPost ? "Added ✓" : "Add"}</span>
        </button>
      ))}
      <form onSubmit={create} className="flex gap-2">
        <input aria-label="New collection name" placeholder="Collection name" maxLength={60} value={name}
          onChange={(event) => setName(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-ink" />
        <button disabled={busy || !name.trim()} className="rounded-lg bg-brand-fill px-3 text-sm font-semibold text-white disabled:opacity-50">Create</button>
      </form>
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
    </div>
  );
}
