import { mediaUrl } from "../utils/media.js";

// Fall back to the signup accent and initial when no profile image is set.
export default function Avatar({ username, color, profilePhoto, size = "md" }) {
  const sizeClasses = {
    sm: "w-8 h-8 text-sm",
    md: "w-10 h-10 text-base",
    lg: "w-16 h-16 text-2xl",
  };

  const initial = username ? username.charAt(0).toUpperCase() : "?";
  const photoUrl = typeof profilePhoto === "string" ? profilePhoto : mediaUrl(profilePhoto);

  return (
    <div
      className={`${sizeClasses[size]} shrink-0 overflow-hidden rounded-full flex items-center justify-center font-semibold text-white`}
      style={{ backgroundColor: color || "#2D5BFF" }}
      aria-hidden="true"
    >
      {photoUrl ? (
        <img src={photoUrl} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
      ) : (
        initial
      )}
    </div>
  );
}
