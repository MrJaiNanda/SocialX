import { Link } from "react-router-dom";

export default function MessageUserButton({ username }) {
  if (!username) return null;
  return (
    <Link
      to={"/chat/" + encodeURIComponent(username)}
      className="inline-flex min-h-10 items-center justify-center rounded-full border border-brand px-5 text-sm font-semibold text-brand transition-colors hover:bg-brand-light"
    >
      Message
    </Link>
  );
}
