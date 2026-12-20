import { useState } from "react";
import api from "../api/axios.js";

export function postShareUrl(id) {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin);
  url.hash = "/post/" + encodeURIComponent(id);
  return url.href;
}

export default function SharePost({ postId, onClose }) {
  const [conversations, setConversations] = useState(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState("");
  const link = postShareUrl(postId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Link copied.");
      setError("");
    } catch {
      setError("Copy the link from the field below.");
    }
  };
  const loadChats = async () => {
    try {
      const { data } = await api.get("/chats/conversations");
      setConversations(data.conversations);
      setError("");
    } catch {
      setError("Could not load conversations.");
    }
  };
  const send = async (username) => {
    setSending(username);
    setError("");
    setStatus("");
    try {
      await api.post("/chats/" + encodeURIComponent(username) + "/messages", { text: link });
      setStatus("Shared with " + username + ".");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not share this post.");
    } finally {
      setSending("");
    }
  };
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted p-3" aria-label="Share post">
      <div className="flex items-center justify-between">
        <strong className="text-sm text-ink">Share post</strong>
        <button type="button" onClick={onClose} className="text-sm text-subtext">Close</button>
      </div>
      <input readOnly value={link} aria-label="Post link" onFocus={(event) => event.target.select()}
        className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-sm text-ink" />
      <div className="flex gap-4 text-sm font-semibold text-brand">
        <button type="button" onClick={() => void copy()}>Copy link</button>
        <button type="button" onClick={() => void loadChats()}>Send in chat</button>
      </div>
      {conversations?.length === 0 && <p className="text-sm text-subtext">No conversations yet.</p>}
      {conversations?.filter((chat) => chat.peer?.username).map((chat) => (
        <button type="button" key={chat._id} disabled={Boolean(sending)}
          onClick={() => void send(chat.peer.username)}
          className="block text-sm text-brand disabled:opacity-50">
          {sending === chat.peer.username ? "Sending..." : "Send to " + chat.peer.username}
        </button>
      ))}
      {status && <p role="status" className="text-sm text-subtext">{status}</p>}
      {error && <p role="alert" className="text-sm text-accent">{error}</p>}
    </div>
  );
}
