const APP_CACHE = "socialx-app-v3";
const APP_SCOPE = self.registration.scope;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll([
      new URL("./", APP_SCOPE).href,
      new URL("manifest.webmanifest", APP_SCOPE).href,
      new URL("socialx-logo.svg", APP_SCOPE).href,
      new URL("icons/socialx-192.png", APP_SCOPE).href,
      new URL("icons/socialx-512.png", APP_SCOPE).href,
    ]))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("socialx-") && key !== APP_CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  const isApiRequest = requestUrl.pathname.split("/").includes("api");
  if (isApiRequest) {
    event.respondWith(fetch(event.request));
    return;
  }
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request).then(async (response) => {
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(APP_CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") return caches.match(new URL("./", APP_SCOPE).href);
      return Response.error();
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "SocialX", body: event.data.text() };
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      if (clients.some((client) => client.visibilityState === "visible")) return;
      return self.registration.showNotification(payload.title || "SocialX", {
        body: payload.body || "There's something new in your community.",
        icon: new URL("icons/socialx-192.png", APP_SCOPE).href,
        badge: new URL("icons/socialx-192.png", APP_SCOPE).href,
        tag: payload.tag || "socialx-update",
        data: { url: payload.url || "#/" },
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL(event.notification.data?.url || "#/", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
      return existing ? existing.navigate(destination).then((client) => client.focus()) : self.clients.openWindow(destination);
    })
  );
});
