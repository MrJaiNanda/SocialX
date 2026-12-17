import { Link } from "react-router-dom";

const TOKEN_PATTERN = /(^|[^\p{L}\p{N}_])([#][\p{L}\p{N}_]{1,50}(?![\p{L}\p{N}_])|@[a-zA-Z0-9_]{3,20}(?![a-zA-Z0-9_]))/gu;

export default function parseRichText(text = "") {
  const parts = [];
  let cursor = 0;
  let tokenIndex = 0;

  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const prefix = match[1];
    const token = match[2];
    const start = match.index;
    if (start > cursor) parts.push(text.slice(cursor, start));
    if (prefix) parts.push(prefix);

    const destination = token.startsWith("#")
      ? `/search?q=%23${encodeURIComponent(token.slice(1))}`
      : `/profile/${encodeURIComponent(token.slice(1))}`;
    parts.push(
      <Link
        key={`${token}-${tokenIndex}`}
        to={destination}
        className="font-medium text-brand hover:underline"
      >
        {token}
      </Link>
    );
    cursor = start + match[0].length;
    tokenIndex += 1;
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}
