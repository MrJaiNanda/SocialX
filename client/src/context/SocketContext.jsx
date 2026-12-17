import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext.jsx";

const SocketContext = createContext({
  socket: null,
  connected: false,
  onlineUserIds: new Set(),
});

const getSocketUrl = () => {
  const configuredUrl = import.meta.env.VITE_API_URL;
  if (!import.meta.env.PROD) return new URL(configuredUrl || "http://localhost:5000/api").origin;
  if (
    configuredUrl &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configuredUrl)
  ) {
    return new URL(configuredUrl).origin;
  }
  return "https://socialx-3fcx.onrender.com";
};

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState(() => new Set());

  useEffect(() => {
    const token = user ? localStorage.getItem("socialx_token") : null;
    if (!user || !token) {
      setSocket(null);
      setConnected(false);
      setOnlineUserIds(new Set());
      return undefined;
    }

    const connection = io(getSocketUrl(), {
      autoConnect: false,
      auth: { token },
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.5,
    });

    setConnected(false);
    setOnlineUserIds(new Set());
    let hasLoggedConnectError = false;
    const handleConnect = () => {
      hasLoggedConnectError = false;
      setConnected(true);
    };
    const handleDisconnect = () => {
      setConnected(false);
      setOnlineUserIds(new Set());
    };
    const handlePresenceSnapshot = ({ userIds = [] } = {}) => {
      setOnlineUserIds(new Set(userIds.map(String)));
    };
    const handlePresenceUpdate = ({ userId, online } = {}) => {
      if (!userId) return;
      setOnlineUserIds((current) => {
        const next = new Set(current);
        if (online) next.add(String(userId));
        else next.delete(String(userId));
        return next;
      });
    };
    const handleConnectError = (error) => {
      if (!hasLoggedConnectError && error.message !== "Invalid or expired session.") {
        console.error("Could not connect to SocialX real-time services:", error.message);
        hasLoggedConnectError = true;
      }
    };

    connection.on("connect", handleConnect);
    connection.on("disconnect", handleDisconnect);
    connection.on("presence:snapshot", handlePresenceSnapshot);
    connection.on("presence:update", handlePresenceUpdate);
    connection.on("connect_error", handleConnectError);
    setSocket(connection);
    connection.connect();

    return () => {
      connection.off("connect", handleConnect);
      connection.off("disconnect", handleDisconnect);
      connection.off("presence:snapshot", handlePresenceSnapshot);
      connection.off("presence:update", handlePresenceUpdate);
      connection.off("connect_error", handleConnectError);
      connection.disconnect();
      setSocket(null);
      setConnected(false);
      setOnlineUserIds(new Set());
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket, connected, onlineUserIds }}>
      {children}
    </SocketContext.Provider>
  );
}

export const useSocket = () => useContext(SocketContext);
