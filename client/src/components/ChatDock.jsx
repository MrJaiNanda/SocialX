import { preferredScrollBehavior } from "../utils/accessibility.js";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import Avatar from "./Avatar.jsx";
import MediaPicker, { MediaAttachment } from "./MediaPicker.jsx";
import { createMediaFormData, prepareAudio } from "../utils/media.js";
import { formatMessageDate, getChatSendError } from "../utils/messageDisplay.js";

export default function ChatDock({ page = false, collapsed = false, onToggleCollapsed }) {
  const { user } = useAuth();
  const { socket, connected, onlineUserIds } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();
  const [wideScreen, setWideScreen] = useState(() => window.matchMedia("(min-width: 1280px)").matches);
  const open = page || (wideScreen && !collapsed);
  const minimized = false;
  const [conversations, setConversations] = useState([]);
  const [selectedUsername, setSelectedUsername] = useState("");
  const [peer, setPeer] = useState(null);
  const [messages, setMessages] = useState([]);
  const [historyCursor, setHistoryCursor] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatLoadError, setChatLoadError] = useState("");
  const [pendingReads, setPendingReads] = useState([]);
  const [unreadDivider, setUnreadDivider] = useState(null);
  const [reactingId, setReactingId] = useState("");
  const chatRequest = useRef(0);
  const preserveScroll = useRef(null);
  const scrollArea = useRef(null);
  const dividerElement = useRef(null);
  const jumpToDivider = useRef(false);
  const lastScrolledMessage = useRef(null);
  const [conversationId, setConversationId] = useState("");
  const [typingUserId, setTypingUserId] = useState("");
  const [incomingAnnouncement, setIncomingAnnouncement] = useState(null);
  const lastAnnouncedMessage = useRef(null);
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

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const update = () => setWideScreen(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);

  const loadConversations = async () => {
    try {
      const response = await api.get("/chats/conversations");
      setConversations(response.data.conversations);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not load chats.");
    }
  };

  const loadChat = async (username, refresh = false) => {
    if (!username) return;
    const request = ++chatRequest.current;
    if (!refresh) {
      setChatLoading(true);
      setChatLoadError("");
      setPeer(null);
      setConversationId("");
      setHistoryCursor(null);
      setLoadingHistory(false);
      setPendingReads([]);
      setMessages([]);
      setUnreadDivider(null);
      jumpToDivider.current = false;
    }
    try {
      const response = await api.get(`/chats/${encodeURIComponent(username)}`);
      if (request !== chatRequest.current) return;
      setPeer(response.data.conversation.peer);
      setConversationId(response.data.conversation._id);
      if (refresh) {
        setMessages((current) => mergeMessages(current, response.data.messages));
      } else {
        setMessages(response.data.messages);
        setHistoryCursor(response.data.nextCursor);
        const viewerId = String(user?.id || user?._id);
        const firstUnread = response.data.messages.find((message) =>
          String(message.sender?._id || message.sender) !== viewerId &&
          !(message.readBy || []).some((id) => String(id?._id || id) === viewerId));
        setUnreadDivider(firstUnread?._id || null);
        jumpToDivider.current = Boolean(firstUnread);
      }
      setError("");
      void loadConversations();
    } catch (requestError) {
      if (request !== chatRequest.current) return;
      const message = requestError.response?.data?.message || requestError.userMessage || "Could not open this chat.";
      if (refresh) setError(message);
      else setChatLoadError(message);
    } finally {
      if (!refresh && request === chatRequest.current) setChatLoading(false);
    }
  };

  const loadHistory = async () => {
    if (!historyCursor || loadingHistory) return;
    const request = chatRequest.current;
    setLoadingHistory(true);
    try {
      const { data } = await api.get(`/chats/${encodeURIComponent(selectedUsername)}`, {
        params: { cursor: historyCursor },
      });
      if (request !== chatRequest.current) return;
      if (scrollArea.current) preserveScroll.current = scrollArea.current.scrollHeight;
      setMessages((current) => mergeMessages(data.messages, current));
      setHistoryCursor(data.nextCursor);
    } catch {
      if (request === chatRequest.current) setError("Could not load older messages.");
    } finally {
      if (request === chatRequest.current) setLoadingHistory(false);
    }
  };

  const queueRead = useCallback((id) => {
    setPendingReads((current) => current.includes(id) ? current : [...current, id]);
  }, []);

  useEffect(() => {
    if (!pendingReads.length || !selectedUsername || !open || minimized) return undefined;
    let cancelled = false;
    let timer;
    const send = async () => {
      if (document.visibilityState !== "visible") {
        timer = window.setTimeout(send, 1500);
        return;
      }
      const ids = pendingReads.slice(0, 100);
      try {
        await api.post(`/chats/${encodeURIComponent(selectedUsername)}/read`, { messageIds: ids });
        if (cancelled) return;
        const read = new Set(ids);
        setMessages((current) => current.map((message) => read.has(message._id)
          ? { ...message, readBy: [...new Set([...(message.readBy || []).map(String), String(user.id || user._id)])] }
          : message));
        setPendingReads((current) => current.filter((id) => !read.has(id)));
        void loadConversations();
      } catch {
        if (!cancelled) timer = window.setTimeout(send, 5000);
      }
    };
    timer = window.setTimeout(send, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [pendingReads, selectedUsername, open, minimized, user]);

  useEffect(() => {
    if (!user) return undefined;
    void loadConversations();
  }, [user]);

  useEffect(() => {
    if (!user || connected) return undefined;
    const sync = () => {
      void loadConversations();
      if (open && !minimized && selectedUsername) void loadChat(selectedUsername, true);
    };
    const interval = window.setInterval(sync, 30_000);
    return () => window.clearInterval(interval);
  }, [user, connected, open, minimized, selectedUsername]);

  useEffect(() => {
    if (!user) return undefined;
    const openChat = (event) => {
      if (event?.detail?.username) {
        navigate("/chat/" + encodeURIComponent(event.detail.username));
      } else {
        navigate("/chat");
      }
    };
    window.addEventListener("socialx-chat-toggle", openChat);
    return () => window.removeEventListener("socialx-chat-toggle", openChat);
  }, [user, navigate]);

  useEffect(() => {
    const match = location.pathname.match(/^\/chat\/([^/]+)\/?$/);
    if (match) {
      const username = decodeURIComponent(match[1]);
      setSelectedUsername(username);
      void loadChat(username);
    } else if (location.pathname === "/chat") {
      chatRequest.current += 1;
      setSelectedUsername("");
      setConversationId("");
      setMessages([]);
      setPeer(null);
      setPendingReads([]);
      setUnreadDivider(null);
      setChatLoading(false);
      setChatLoadError("");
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
        if (message.sender?.username !== user.username && lastAnnouncedMessage.current !== message._id) {
          lastAnnouncedMessage.current = message._id;
          setIncomingAnnouncement({ id: message._id, text: `New message from ${message.sender?.displayName || message.sender?.username || "your contact"}` });
        }
        setMessages((current) => current.some((item) => item._id === message._id)
          ? current
          : [...current, message]);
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
    const handleReaction = ({ conversationId: reactionConversationId, messageId, reactions } = {}) => {
      if (reactionConversationId !== conversationId || !messageId || !Array.isArray(reactions)) return;
      setMessages((current) => current.map((message) => message._id === messageId
        ? { ...message, reactions } : message));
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
        void loadChat(selectedUsername, true);
      }
    };

    socket.on("message:new", handleNewMessage);
    socket.on("message:read", handleReadReceipt);
    socket.on("message:reaction", handleReaction);
    socket.on("typing:start", handleTypingStart);
    socket.on("typing:stop", handleTypingStop);
    socket.on("connect", syncAfterReconnect);

    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("message:read", handleReadReceipt);
      socket.off("message:reaction", handleReaction);
      socket.off("typing:start", handleTypingStart);
      socket.off("typing:stop", handleTypingStop);
      socket.off("connect", syncAfterReconnect);
      window.clearTimeout(typingClearTimer.current);
    };
  }, [socket, user, conversationId, open, minimized, selectedUsername]);

  useLayoutEffect(() => {
    if (jumpToDivider.current && dividerElement.current && scrollArea.current) {
      const area = scrollArea.current;
      area.scrollTop += dividerElement.current.getBoundingClientRect().top - area.getBoundingClientRect().top;
      jumpToDivider.current = false;
      lastScrolledMessage.current = messages[messages.length - 1]?._id;
      return;
    }
    if (preserveScroll.current !== null && scrollArea.current) {
      scrollArea.current.scrollTop += scrollArea.current.scrollHeight - preserveScroll.current;
      preserveScroll.current = null;
      return;
    }
    const lastId = messages[messages.length - 1]?._id;
    if (lastId && lastId !== lastScrolledMessage.current) {
      messagesEnd.current?.scrollIntoView({ behavior: preferredScrollBehavior() });
    }
    lastScrolledMessage.current = lastId;
  }, [messages]);

  const backToList = () => {
    chatRequest.current += 1;
    setSelectedUsername("");
    setConversationId("");
    setMessages([]);
    setPeer(null);
    setPendingReads([]);
    setUnreadDivider(null);
    setChatLoading(false);
    setChatLoadError("");
    setMedia(null);
    if (page) navigate("/chat");
  };

  const chooseConversation = (conversation) => {
    if (page) {
      navigate("/chat/" + encodeURIComponent(conversation.peer.username));
      return;
    }
    setSelectedUsername(conversation.peer.username);
    setConversationId("");
    setMessages([]);
    setPeer(conversation.peer);
    setMedia(null);
    void loadChat(conversation.peer.username);
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    if (!selectedUsername || !peer || chatLoading || chatLoadError || sending) return;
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
      setError(getChatSendError(requestError, Boolean(media)));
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

  const reactToMessage = async (messageId, emoji) => {
    if (!selectedUsername || reactingId) return;
    setReactingId(messageId);
    setError("");
    try {
      const { data } = await api.post(
        `/chats/${encodeURIComponent(selectedUsername)}/messages/${encodeURIComponent(messageId)}/reaction`,
        { emoji }
      );
      setMessages((current) => current.map((message) => message._id === messageId
        ? { ...message, reactions: data.reactions } : message));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not update reaction.");
    } finally {
      setReactingId("");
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

  if (!page && collapsed) {
    return null;
  }

  return (
    <aside aria-label="Messages" className={page
      ? "chat-page mx-auto flex h-[calc(100dvh-9rem)] min-h-0 w-full max-w-4xl flex-col bg-surface sm:my-4 sm:h-[calc(100dvh-7rem)] sm:rounded-2xl sm:border sm:border-border"
      : "sticky top-14 hidden h-[calc(100dvh-3.5rem)] min-h-0 flex-col overflow-hidden border-x border-border bg-surface xl:flex"}>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {incomingAnnouncement && <span key={incomingAnnouncement.id}>{incomingAnnouncement.text}</span>}
      </div>
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        {selectedUsername && (
          <button type="button" aria-label="Back to conversations" onClick={backToList}
            className="rounded-full px-3 py-2 text-brand hover:bg-muted">←</button>
        )}
        {selectedUsername && peer ? (
          <>
            <Avatar username={peer.username} color={peer.avatarColor} profilePhoto={peer.profilePhoto} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">{peer.displayName || peer.username}</p>
              <p className="text-xs text-subtext">{onlineUserIds.has(String(peer._id)) ? "Online" : peer.username}</p>
            </div>
          </>
        ) : <h2 className="flex-1 font-bold text-ink">Messages</h2>}
        {!page && <button type="button" onClick={onToggleCollapsed} aria-label="Minimize messages" title="Minimize messages"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-subtext hover:bg-muted">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
            <path d="M5 12h14" />
          </svg>
        </button>}
      </div>
                {selectedUsername ? (
                  <>
                    <div ref={scrollArea} className="chat-scroll-area flex-1 overflow-y-auto px-4 py-4">
                      {historyCursor && <button type="button" onClick={() => void loadHistory()} disabled={loadingHistory}
                        className="mb-3 block w-full text-sm font-semibold text-brand disabled:opacity-50">
                        {loadingHistory ? "Loading..." : "Load older messages"}
                      </button>}
                      {typingUserId && typingUserId !== String(user.id || user._id) && (
                        <p role="status" className="mb-2 text-xs text-subtext">{peer?.displayName || peer?.username} is typing…</p>
                      )}
                      {chatLoading ? (
                        <p role="status" className="py-12 text-center text-sm text-subtext">Loading conversation…</p>
                      ) : chatLoadError ? (
                        <div role="alert" className="space-y-3 py-12 text-center">
                          <p className="text-sm text-accent">{chatLoadError}</p>
                          <button type="button" onClick={() => void loadChat(selectedUsername)}
                            className="rounded-full border border-brand px-4 py-2 text-sm font-semibold text-brand">
                            Retry opening chat
                          </button>
                        </div>
                      ) : messages.length === 0 && <p className="py-12 text-center text-sm text-subtext">Start the conversation.</p>}
                      {messages.map((message) => {
                        const own = message.sender._id === user.id || message.sender._id === user._id;
                        return (
                          <div key={message._id}>
                            {unreadDivider === message._id && <div ref={dividerElement} role="separator" aria-label="New messages"
                              className="mb-3 flex items-center gap-2 text-xs font-semibold text-brand">
                              <span className="h-px flex-1 bg-brand/40" />New messages<span className="h-px flex-1 bg-brand/40" />
                            </div>}
                          <VisibleMessage id={message._id} onVisible={queueRead}
                            observe={!own && open && !minimized && !(message.readBy || []).some((id) => String(id?._id || id) === String(user.id || user._id))}
                            className={`mb-3 flex ${own ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[82%] rounded-2xl px-3 py-2 ${own ? "bg-brand-fill text-white" : "border border-border bg-muted text-ink"}`}>
                              {message.text && <p className="whitespace-pre-wrap break-words text-sm">
                                {message.text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
                                  /^https?:\/\//.test(part)
                                    ? <a key={index} href={part} target="_blank" rel="noreferrer" className="underline">{part}</a>
                                    : part)}
                              </p>}
                              {message.media && <div className={message.text ? "mt-2" : ""}><MediaAttachment media={message.media} /></div>}
                              <p className={`mt-1 text-xs ${own ? "text-white" : "text-subtext"}`}>
                                <time dateTime={message.createdAt}>
                                  {formatMessageDate(message.createdAt)}
                                </time>
                                {own && message.readBy?.some((readerId) => String(readerId?._id || readerId) === String(peer?._id)) && (
                                  <span className="ml-1.5">Seen</span>
                                )}
                              </p>
                              {own && (
                                <button
                                  type="button"
                                  onClick={() => void deleteMessage(message._id)}
                                  disabled={deletingMessageId === message._id}
                                  className={`mt-1 text-xs underline disabled:opacity-50 ${own ? "text-white" : "text-subtext"}`}
                                  aria-label="Delete message"
                                >
                                  {deletingMessageId === message._id ? "Deleting..." : "Delete"}
                                </button>
                              )}
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {[...new Set((message.reactions || []).map((reaction) => reaction.emoji))].map((emoji) => (
                                  <button key={emoji} type="button" disabled={Boolean(reactingId)}
                                    aria-label={`React ${emoji}`}
                                    aria-pressed={(message.reactions || []).some((reaction) =>
                                      reaction.emoji === emoji && String(reaction.user?._id || reaction.user) === String(user.id || user._id))}
                                    onClick={() => void reactToMessage(message._id, emoji)}
                                    className="rounded-full bg-surface px-2 py-0.5 text-xs text-ink">
                                    {emoji} {(message.reactions || []).filter((reaction) => reaction.emoji === emoji).length}
                                  </button>
                                ))}
                                <details className="open:w-full">
                                  <summary className="cursor-pointer py-1 text-xs" aria-label="Choose reaction">＋ React</summary>
                                  <div className="mt-1 flex flex-wrap rounded-lg border border-border bg-surface p-1 text-ink">
                                    {["❤️", "👍", "😂", "😮", "😢", "🔥"].map((emoji) => (
                                      <button key={emoji} type="button" disabled={Boolean(reactingId)}
                                        aria-label={`React ${emoji}`} onClick={(event) => {
                                          event.currentTarget.closest("details").open = false;
                                          void reactToMessage(message._id, emoji);
                                        }} className="min-h-8 min-w-8 rounded-md p-1 hover:bg-muted">{emoji}</button>
                                    ))}
                                  </div>
                                </details>
                              </div>
                            </div>
                          </VisibleMessage>
                          </div>
                        );
                      })}
                      <div ref={messagesEnd} />
                    </div>
                    <form onSubmit={sendMessage} className="shrink-0 border-t border-border p-3">
                      {error && <p role="alert" className="mb-2 text-xs text-accent">{error}</p>}
                      {media && <MediaAttachment media={media} />}
                      <span id="chat-compose-help" className="sr-only">Press Enter to send. Press Shift and Enter for a new line.</span>
                      <div className="flex items-end gap-2">
                        <textarea aria-label="Write a message" aria-describedby="chat-compose-help" value={text} onChange={(event) => {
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
                          className="max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-border bg-muted px-3 py-2 text-sm text-ink placeholder:text-subtext focus:outline-none focus:ring-2 focus:ring-brand" />
                        <button type="submit" disabled={sending || chatLoading || Boolean(chatLoadError) || !peer || (!text.trim() && !media)} className="h-11 rounded-full bg-brand-fill px-4 text-sm font-semibold text-white disabled:opacity-40">
                          {sending ? uploadProgress ? `${uploadProgress}%` : "..." : "Send"}
                        </button>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <MediaPicker media={media} onChange={(next) => { setMedia(next); setError(""); }} showPhotoVideo showDocuments />
                        {!recording ? (
                          <button type="button" onClick={startRecording} className="text-xs font-semibold text-brand">Record voice</button>
                        ) : (
                          <button type="button" onClick={stopRecording} className="text-xs font-semibold text-accent">Stop recording</button>
                        )}
                      </div>
                    </form>
                  </>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto p-3">
                    {error && <p role="alert" className="text-sm text-accent">{error}</p>}
                    <ChatList conversations={conversations} selectedUsername={selectedUsername} onlineUserIds={onlineUserIds} onChoose={chooseConversation} />
                  </div>
                )}
      {!page && <button type="button"
        onClick={() => navigate(selectedUsername ? "/chat/" + encodeURIComponent(selectedUsername) : "/chat")}
        className="shrink-0 border-t border-border px-4 py-3 text-center text-sm font-semibold text-brand hover:bg-muted">
        Open full Messages page
      </button>}
    </aside>
  );
}

function mergeMessages(first, second) {
  const byId = new Map(first.map((message) => [message._id, message]));
  second.forEach((message) => byId.set(message._id, message));
  return [...byId.values()].sort((a, b) =>
    new Date(a.createdAt) - new Date(b.createdAt) || String(a._id).localeCompare(String(b._id)));
}

function VisibleMessage({ id, observe, onVisible, className, children }) {
  const element = useRef(null);
  useEffect(() => {
    if (!observe || !element.current || typeof IntersectionObserver === "undefined") return undefined;
    let inView = false;
    const report = () => {
      if (inView && document.visibilityState === "visible") onVisible(id);
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio > 0;
      report();
    });
    observer.observe(element.current);
    document.addEventListener("visibilitychange", report);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", report);
    };
  }, [id, observe, onVisible]);
  return <div ref={element} className={className}>{children}</div>;
}

function ChatList({ conversations, selectedUsername, onlineUserIds, onChoose }) {
  const [search, setSearch] = useState("");
  const filtered = conversations.filter(({ peer }) =>
    [peer.username, peer.displayName].some((name) =>
      (name || "").toLowerCase().includes(search.trim().toLowerCase())));
  if (!conversations.length) {
    return <p className="px-4 py-8 text-center text-sm text-subtext">No chats yet. Follow someone back to start chatting.</p>;
  }
  return (
    <div className="flex-1 overflow-y-auto p-2">
      <input value={search} onChange={(event) => setSearch(event.target.value)}
        aria-label="Search conversations" placeholder="Search conversations"
        className="mb-3 w-full rounded-xl border border-border bg-muted px-3 py-2 text-sm text-ink" />
      {!filtered.length && <p className="py-4 text-center text-sm text-subtext">No matching conversations.</p>}
      {filtered.map((conversation) => (
        <button type="button" key={conversation._id} onClick={() => onChoose(conversation)}
          className={`mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left ${selectedUsername === conversation.peer.username ? "bg-brand-light" : "hover:bg-muted"}`}>
          <Avatar username={conversation.peer.username} color={conversation.peer.avatarColor} profilePhoto={conversation.peer.profilePhoto} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-ink">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${onlineUserIds.has(String(conversation.peer._id)) ? "bg-emerald-500" : "bg-subtext/40"}`} />
              {conversation.peer.displayName || conversation.peer.username}
            </span>
            <span className="block truncate text-xs text-subtext">{conversation.lastMessage || "Start a conversation"}</span>
            {conversation.lastMessageAt && <span className="block text-xs text-subtext">
              {formatMessageDate(conversation.lastMessageAt)}
            </span>}
          </span>
          {conversation.unreadCount > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-fill px-1 text-xs font-bold text-white">{conversation.unreadCount}</span>
          )}
        </button>
      ))}
    </div>
  );
}
