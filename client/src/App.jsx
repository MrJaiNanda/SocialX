import { Routes, Route } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import Feed from "./pages/Feed.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Profile from "./pages/Profile.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Settings from "./pages/Settings.jsx";
import Search from "./pages/Search.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import InAppNotifications from "./components/InAppNotifications.jsx";
import ChatDock from "./components/ChatDock.jsx";

export default function App() {
  const { user } = useAuth();

  return (
    <div className={`min-h-screen bg-muted ${user ? "pb-20 sm:pb-0" : ""}`}>
      <Navbar />
      {user && <InAppNotifications />}
      {user && <ChatDock />}
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Feed />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/search"
          element={
            <ProtectedRoute>
              <Search />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat"
          element={
            <ProtectedRoute>
              <Feed />
            </ProtectedRoute>
          }
        />
        <Route
          path="/chat/:username"
          element={
            <ProtectedRoute>
              <Feed />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/profile/:username" element={<Profile />} />
        <Route path="*" element={<p className="text-center text-subtext py-20">Page not found.</p>} />
      </Routes>
    </div>
  );
}
