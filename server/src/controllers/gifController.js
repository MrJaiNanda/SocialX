const GIPHY_API_URL = "https://api.giphy.com/v1/gifs";
const GIPHY_HOSTS = [".giphy.com", ".giphyusercontent.com"];

const isGiphyUrl = (value) => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "giphy.com" ||
        url.hostname === "giphyusercontent.com" ||
        GIPHY_HOSTS.some((host) => url.hostname.endsWith(host)))
    );
  } catch {
    return false;
  }
};

export const getGifs = async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (query.length > 100) {
    return res.status(400).json({ message: "GIF searches must be 100 characters or fewer." });
  }
  if (!process.env.GIPHY_API_KEY) {
    return res.status(503).json({ message: "The GIF gallery is not configured yet." });
  }

  const limitValue = Number(req.query.limit);
  const limit = Number.isInteger(limitValue) ? Math.min(Math.max(limitValue, 1), 24) : 18;
  const endpoint = query ? "search" : "trending";
  const url = new URL(`${GIPHY_API_URL}/${endpoint}`);
  url.search = new URLSearchParams({
    api_key: process.env.GIPHY_API_KEY,
    limit: String(limit),
    rating: "g",
    ...(query ? { q: query } : {}),
  }).toString();

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return res.status(502).json({ message: "Could not load GIFs from GIPHY." });
    }

    const payload = await response.json();
    const gifs = Array.isArray(payload.data)
      ? payload.data.flatMap((gif) => {
          const previewUrl = gif.images?.fixed_width_small?.url;
          const imageUrl = gif.images?.original?.url;
          if (!isGiphyUrl(previewUrl) || !isGiphyUrl(imageUrl)) return [];
          return [{
            id: String(gif.id),
            title: typeof gif.title === "string" ? gif.title : "GIF",
            previewUrl,
            url: imageUrl,
          }];
        })
      : [];

    res.json({ gifs });
  } catch {
    res.status(502).json({ message: "Could not load GIFs from GIPHY." });
  }
};
