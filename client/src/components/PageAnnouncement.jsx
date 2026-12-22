import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

function pageName(pathname) {
  if (pathname === "/") return "Feed";
  if (pathname === "/chat" || pathname.startsWith("/chat/")) return "Messages";
  if (pathname.startsWith("/profile/")) return "Profile";
  if (pathname.startsWith("/post/")) return "Post";
  return ({ "/settings": "Settings", "/search": "Search", "/notifications": "Activity",
    "/login": "Log in", "/register": "Sign up", "/forgot-password": "Forgot password" })[pathname] || "Page not found";
}

export default function PageAnnouncement() {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const name = pageName(pathname);
    document.title = `${name} | SocialX`;
    if (previous.current !== pathname) {
      setAnnouncement(`Opened ${name}`);
      previous.current = pathname;
    }
  }, [pathname]);
  return <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</div>;
}
