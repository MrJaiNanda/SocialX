import { useState } from "react";
import api from "../api/axios.js";

export default function MessageUserButton({ userId, username }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  const openConversation = async () => {
    if (opening) return;
    setOpening(true);
    setError("");
    try {
      const { data } = await api.post(`/chats/with/${encodeURIComponent(userId)}`);
      window.dispatchEvent(new CustomEvent("socialx-chat-toggle", {
        detail: {
          username: data.conversation.peer.username || username,
          conversationId: data.conversation._id,
        },
      }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not open this conversation.");
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void openConversation()}
        disabled={opening}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-brand px-5 text-sm font-semibold text-brand transition-colors hover:bg-brand-light disabled:cursor-wait disabled:opacity-60"
      >
        {opening && (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-brand/30 border-t-brand"
          />
        )}
        {opening ? "Opening…" : "Message"}
      </button>
      {error && <span role="alert" className="max-w-48 text-xs text-accent">{error}</span>}
    </div>
  );
}
