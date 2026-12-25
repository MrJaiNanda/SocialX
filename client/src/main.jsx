import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { SocketProvider } from "./context/SocketContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { InstallProvider } from "./context/InstallContext.jsx";
import { AccessibilityProvider } from "./context/AccessibilityContext.jsx";
import "./index.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((error) => console.error("Could not register the SocialX service worker:", error));
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <HashRouter>
      <ThemeProvider>
        <AccessibilityProvider>
        <AuthProvider>
          <SocketProvider>
            <InstallProvider><App /></InstallProvider>
          </SocketProvider>
        </AuthProvider>
        </AccessibilityProvider>
      </ThemeProvider>
    </HashRouter>
  </React.StrictMode>
);
