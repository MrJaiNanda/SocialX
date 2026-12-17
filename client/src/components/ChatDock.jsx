import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import Avatar from "./Avatar.jsx";
import MediaPicker, { MediaAttachment } from "./MediaPicker.jsx";
import { createMediaFormData, prepareAudio } from "../utils/media.js";

export default function ChatDock() {
  const { user } = useAuth();
  const { socket, connected, onlineUserIds } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [selectedUsername, setSelectedUsername] = useState("");
  const [peer, setPeer] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [typingUserId, setTypingUserId] = useState("");
  const [text, setText] = useState("");
  const [media, setMedia] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deletingMessageId, setDeletingMessageId] = useState("");
  const recorder = useRef(null);
  const chunks = useRef([]);
  const stopTimer = useRef(null);
  const messagesEnd = useRef(null);
  const typingStopTimer = useRef(null);
  const typingClearTimer = useRef(null);

  const loadConversations = async () => {
    try {
      const response = await api.get("/chats/conversations");
      setConversations(response.data.conversations);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load chats.");
    }
  };

  const loadChat = async (username) => {
    if (!username) return;
    try {
      const response = await api.get(`/chats/${encodeURIComponent(username)}`);
      setPeer(response.data.conversation.peer);
      setConversationId(response.data.conversation._id);
      setMessages(response.data.messages);
      setError("");
      void loadConversations();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not open this chat.");
    }
  };

  useEffect(() => {
    if (!user) return undefined;
    void loadConversations();
  }, [user]);

  useEffect(() => {
    if (!user || connected) return undefined;
    const sync = () => {
      void loadConversations();
      if (open && !minimized && selectedUsername) void loadChat(selectedUsername);
    };
    const interval = window.setInterval(sync, 30_000);
    return () => window.clearInterval(interval);
  }, [user, connected, open, minimized, selectedUsername]);

  useEffect(() => {
    if (!user) return undefined;
    const openChat = (event) => {
      setOpen(true);
      setMinimized(false);
      if (event?.detail?.username) {
        setSelectedUsername(event.detail.username);
        setConversationId(event.detail.conversationId || "");
        void loadChat(event.detail.username);
      }
    };
    window.addEventListener("socialx-chat-toggle", openChat);
    return () => window.removeEventListener("socialx-chat-toggle", openChat);
  }, [user]);

  useEffect(() => {
    const match = location.pathname.match(/^\/chat\/([^/]+)\/?$/);
    if (match) {
      const username = decodeURIComponent(match[1]);
      setOpen(true);
      setMinimized(false);
      setSelectedUsername(username);
      void loadChat(username);
    } else {
      setConversationId("");
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!socket || !conversationId) return undefined;
    const joinConversation = () => socket.emit("conversation:join", conversationId);
    joinConversation();
    socket.on("connect", joinConversation);
    return () => {
      socket.off("connect", joinConversation);
      socket.emit("conversation:leave", conversationId);
    };
  }, [socket, conversationId]);

  useEffect(() => {
    if (!socket || !user) return undefined;

    const handleNewMessage = ({ conversationId: incomingConversationId, message } = {}) => {
      if (!message?._id) return;
      const activeChat = incomingConversationId === conversationId &&
        open &&
        !minimized &&
        selectedUsername === message.sender?.username;
      if (activeChat) {
        setMessages((current) => current.some((item) => item._id === message._id)
          ? current
          : [...current, message]);
        void loadChat(selectedUsername);
      } else {
        void loadConversations();
      }
    };
    const handleReadReceipt = ({ conversationId: readConversationId, readerId, messageIds = [] } = {}) => {
      if (readConversationId !== conversationId || !readerId) return;
      const readIds = new Set(messageIds.map(String));
      setMessages((current) => current.map((message) => readIds.has(String(message._id))
        ? { ...message, readBy: [...new Set([...(message.readBy || []).map(String), String(readerId)])] }
        : message));
    };
    const handleTypingStart = ({ conversationId: typingConversationId, userId } = {}) => {
      if (typingConversationId !== conversationId || !userId) return;
      setTypingUserId(String(userId));
      window.clearTimeout(typingClearTimer.current);
      typingClearTimer.current = window.setTimeout(() => setTypingUserId(""), 3000);
    };
    const handleTypingStop = ({ conversationId: typingConversationId, userId } = {}) => {
      if (typingConversationId !== conversationId || !userId) return;
      setTypingUserId("");
      window.clearTimeout(typingClearTimer.current);
    };
    const syncAfterReconnect = () => {
      void loadConversations();
      if (conversationId && open && !minimized && selectedUsername) {
        socket.emit("conversation:join", conversationId);
        void loadChat(selectedUsername);
      }
    };

    socket.on("message:new", handleNewMessage);
    socket.on("message:read", handleReadReceipt);
    socket.on("typing:start", handleTypingStart);
    socket.on("typing:stop", handleTypingStop);
    socket.on("connect", syncAfterReconnect);

    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("message:read", handleReadReceipt);
      socket.off("typing:start", handleTypingStart);
      socket.off("typing:stop", handleTypingStop);
      socket.off("connect", syncAfterReconnect);
      window.clearTimeout(typingClearTimer.current);
    };
  }, [socket, user, conversationId, open, minimized, selectedUsername]);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const toggleDock = () => {
    setOpen((current) => !current);
    setMinimized(false);
  };

  const chooseConversation = (conversation) => {
    setSelectedUsername(conversation.peer.username);
    setConversationId("");
    setMessages([]);
    setPeer(conversation.peer);
    setMedia(null);
    setMinimized(false);
    void loadChat(conversation.peer.username);
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    if (!selectedUsername || sending) return;
    if (!text.trim() && !media) return;
    setSending(true);
    setError("");
    if (typingStopTimer.current) window.clearTimeout(typingStopTimer.current);
    if (conversationId) socket?.emit("typing:stop", conversationId);
    setTypingUserId("");
    try {
      const response = await api.post(
        `/chats/${encodeURIComponent(selectedUsername)}/messages`,
        createMediaFormData(text.trim(), media),
        {
          onUploadProgress: ({ loaded, total }) => {
            if (total) setUploadProgress(Math.round((loaded / total) * 100));
          },
        }
      );
      setMessages((current) => [...current, response.data.message]);
      setText("");
      setMedia(null);
      void loadConversations();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not send the message.");
    } finally {
      setSending(false);
      setUploadProgress(0);
    }
  };

  const deleteMessage = async (messageId) => {
    if (!window.confirm("Delete this message?")) return;
    setDeletingMessageId(messageId);
    try {
      await api.delete(
        `/chats/${encodeURIComponent(selectedUsername)}/messages/${encodeURIComponent(messageId)}`
      );
      setMessages((current) => current.filter((message) => message._id !== messageId));
      void loadConversations();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not delete this message.");
    } finally {
      setDeletingMessageId("");
    }
  };

  const stopRecording = () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const startRecording = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported in this browser.");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const currentRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.current = currentRecorder;
      chunks.current = [];
      currentRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data);
      };
      currentRecorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        const blob = new Blob(chunks.current, { type: currentRecorder.mimeType || "audio/webm" });
        chunks.current = [];
        try {
          setMedia(prepareAudio(blob));
        } catch (recordingError) {
          setError(recordingError.message || "Could not prepare the voice note.");
        }
      };
      currentRecorder.start();
      setRecording(true);
      stopTimer.current = setTimeout(stopRecording, 30000);
    } catch (requestError) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(requestError.name === "NotAllowedError"
        ? "Allow microphone access to record a voice note."
        : "Could not start recording.");
    }
  };

  useEffect(() => () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (typingStopTimer.current) window.clearTimeout(typingStopTimer.current);
    if (typingClearTimer.current) window.clearTimeout(typingClearTimer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  if (!user) return null;

  return (
    <>
      {!open && (
        <button type="button" onClick={toggleDock} aria-label="Open chats" title="Open chats"
          className="fixed bottom-20 right-4 z-[55] inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-lg sm:bottom-5">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
            <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
          </svg>
        </button>
      )}
      {open && (
        <aside aria-label="Messages" className={`fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-0 z-[55] overflow-hidden border border-border bg-surface shadow-2xl sm:bottom-5 sm:right-5 sm:h-[min(620px,calc(100vh-6rem))] sm:w-[760px] sm:rounded-2xl ${
          minimized ? "h-14 w-full sm:w-80" : "h-[min(760px,calc(100dvh-9rem))] w-full sm:flex"
        }`}>
          {minimized ? (
            <button type="button" onClick={() => setMinimized(false)} className="flex h-14 w-full items-center gap-3 px-4 text-left">
              <Avatar username={peer?.username || "Chats"} color={peer?.avatarColor} profilePhoto={peer?.profilePhoto} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{peer?.displayName || peer?.username || "Chats"}</span>
              <span className="text-xs text-brand">Open</span>
            </button>
          ) : (
            <div className="flex h-full w-full">
              <div className="hidden w-64 shrink-0 border-r border-border sm:flex sm:flex-col">
                <div className="flex h-14 items-center justify-between border-b border-border px-4">
                  <h2 className="font-bold text-ink">Chats</h2>
                  <button type="button" onClick={() => { setMedia(null); setMinimized(true); }} aria-label="Minimize chats" className="h-8 w-8 rounded-full text-subtext hover:bg-muted">−</button>
                </div>
                <ChatList conversations={conversations} selectedUsername={selectedUsername} onlineUserIds={onlineUserIds} onChoose={chooseConversation} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3">
                  {peer ? (
                    <>
                      <Avatar username={peer.username} color={peer.avatarColor} profilePhoto={peer.profilePhoto} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-ink">{peer.displayName || peer.username}</p>
                        <p className="flex items-center gap-1.5 truncate text-xs text-subtext">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${onlineUserIds.has(String(peer._id)) ? "bg-emerald-500" : "bg-subtext/40"}`} />
                          {onlineUserIds.has(String(peer._id)) ? "Online" : `@${peer.username}`}
                        </p>
                      </div>
                    </>
                  ) : (
                    <h2 className="min-w-0 flex-1 font-bold text-ink">Messages</h2>
                  )}
                  <button type="button" onClick={() => { setMedia(null); setMinimized(true); }} aria-label="Minimize chat" className="hidden h-9 w-9 items-center justify-center rounded-full text-subtext hover:bg-muted sm:inline-flex">−</button>
                  <button type="button" onClick={() => { setMedia(null); setOpen(false); if (location.pathname.startsWith("/chat")) navigate("/"); }} aria-label="Close chat" className="h-9 w-9 rounded-full text-subtext hover:bg-muted">×</button>
                </div>
                {selectedUsername ? (
                  <>
                    <div className="flex-1 overflow-y-auto px-4 py-4">
                      {typingUserId && typingUserId !== String(user.id || user._id) && (
                        <p role="status" className="mb-2 text-xs text-subtext">{peer?.displayName || peer?.username} is typing…</p>
                      )}
                      {messages.length === 0 && <p className="py-12 text-center text-sm text-subtext">Start the conversation.</p>}
                      {messages.map((message) => {
                        const own = message.sender._id === user.id || message.sender._id === user._id;
                        return (
                          <div key={message._id} className={`mb-3 flex ${own ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[82%] rounded-2xl px-3 py-2 ${own ? "bg-brand text-white" : "border border-border bg-muted text-ink"}`}>
                              {message.text && <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>}
                              {message.media && <div className={message.text ? "mt-2" : ""}><MediaAttachment media={message.media} /></div>}
                              <p className={`mt-1 text-[10px] ${own ? "text-white/70" : "text-subtext"}`}>
                                {new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                {own && message.readBy?.some((readerId) => String(readerId?._id || readerId) === String(peer?._id)) && (
                                  <span className="ml-1.5">Seen</span>
                                )}
                              </p>
                              {own && (
                                <button
                                  type="button"
                                  onClick={() => void deleteMessage(message._id)}
                                  disabled={deletingMessageId === message._id}
                                  className={`mt-1 text-[10px] underline disabled:opacity-50 ${own ? "text-white/70" : "text-subtext"}`}
                                  aria-label="Delete message"
                                >
                                  {deletingMessageId === message._id ? "Deleting..." : "Delete"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEnd} />
                    </div>
                    <form onSubmit={sendMessage} className="shrink-0 border-t border-border p-3">
                      {error && <p role="alert" className="mb-2 text-xs text-accent">{error}</p>}
                      {media && <MediaAttachment media={media} />}
                      <div className="flex items-end gap-2">
                        <textarea value={text} onChange={(event) => {
                          const nextText = event.target.value.slice(0, 2000);
                          setText(nextText);
                          if (conversationId && socket?.connected) {
                            if (nextText.trim()) {
                              socket.emit("typing:start", conversationId);
                              window.clearTimeout(typingStopTimer.current);
                              typingStopTimer.current = window.setTimeout(
                                () => socket.emit("typing:stop", conversationId),
                                1400
                              );
                            } else {
                              socket.emit("typing:stop", conversationId);
                            }
                          }
                        }}
                          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) sendMessage(event); }}
                          rows={1} placeholder="Write a message..."
                          className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-border bg-muted px-3 py-2 text-sm text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand" />
                        <button type="submit" disabled={sending || (!text.trim() && !media)} className="h-11 rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40">
                          {sending ? uploadProgress ? `${uploadProgress}%` : "..." : "Send"}
                        </button>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <MediaPicker media={media} onChange={setMedia} showPhotoVideo showDocuments />
                        {!recording ? (
                          <button type="button" onClick={startRecording} className="text-xs font-semibold text-brand">Record voice</button>
                        ) : (
                          <button type="button" onClick={stopRecording} className="text-xs font-semibold text-accent">Stop recording</button>
                        )}
                      </div>
                    </form>
                  </>
                ) : (
                  <div className="flex-1 overflow-y-auto p-3 sm:hidden">
                    <ChatList conversations={conversations} selectedUsername={selectedUsername} onlineUserIds={onlineUserIds} onChoose={chooseConversation} />
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      )}
    </>
  );
}

function ChatList({ conversations, selectedUsername, onlineUserIds, onChoose }) {
  if (!conversations.length) {
    return <p className="px-4 py-8 text-center text-sm text-subtext">No chats yet. Follow someone back to start chatting.</p>;
  }
  return (
    <div className="flex-1 overflow-y-auto p-2">
      {conversations.map((conversation) => (
        <button type="button" key={conversation._id} onClick={() => onChoose(conversation)}
          className={`mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left ${selectedUsername === conversation.peer.username ? "bg-brand-light" : "hover:bg-muted"}`}>
          <Avatar username={conversation.peer.username} color={conversation.peer.avatarColor} profilePhoto={conversation.peer.profilePhoto} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${onlineUserIds.has(String(conversation.peer._id)) ? "bg-emerald-500" : "bg-subtext/40"}`} />
              {conversation.peer.displayName || conversation.peer.username}
            </span>
            <span className="block truncate text-xs text-subtext">{conversation.lastMessage || "Start a conversation"}</span>
          </span>
          {conversation.unreadCount > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">{conversation.unreadCount}</span>
          )}
        </button>
      ))}
    </div>
  );
}
