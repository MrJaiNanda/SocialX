const APP_CACHE = "socialx-app-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) =>
      cache.addAll([
        "/SocialX/",
        "/SocialX/manifest.webmanifest",
        "/SocialX/socialx-logo.svg",
        "/SocialX/icons/socialx-192.png",
        "/SocialX/icons/socialx-512.png",
      ])
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith("socialx-") && key !== APP_CACHE).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") return caches.match("/SocialX/");
      return Response.error();
    })
  );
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
        icon: "/SocialX/icons/socialx-192.png",
        badge: "/SocialX/icons/socialx-192.png",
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
