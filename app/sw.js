/* Inner Table - service worker: cache-first app shell for offline use,
   plus the push/notificationclick handlers that let it show notifications
   even when the app isn't open. */
var CACHE = "inner-table-v66";
var SHELL = [
  "./",
  "index.html",
  "css/app.css",
  "fonts/dm-sans-latin.woff2",
  "fonts/newsreader-latin.woff2",
  "js/icons.js",
  "js/schema.js",
  "js/questions.js",
  "js/reference.js",
  "js/markdown.js",
  "js/store.js",
  "js/portrait.js",
  "js/templates.js",
  "js/llm.js",
  "js/integrate.js",
  "js/meeting.js",
  "js/voice.js",
  "js/graph.js",
  "js/auth.js",
  "js/sync.js",
  "js/files.js",
  "js/push.js",
  "js/ui.js",
  "js/ui-table.js",
  "js/ui-meeting.js",
  "js/ui-portrait.js",
  "js/ui-learn.js",
  "js/ui-bridge.js",
  "js/ui-connect.js",
  "js/ui-practice.js",
  "js/ui-ground.js",
  "js/ui-usage.js",
  "js/app.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  // never intercept LLM API calls
  if (url.origin !== location.origin) return;
  // never cache sync/login - a cached GET would hand back a stale state blob
  if (url.pathname.indexOf("/api/") === 0) return;
  // nor the way back from OpenRouter's sign-in: it is a server redirect
  if (url.pathname.indexOf("/connect/") === 0) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
      if (hit) {
        // refresh in the background
        fetch(e.request).then(function (res) {
          if (res && res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, res); });
        }).catch(function () {});
        return hit;
      }
      return fetch(e.request).then(function (res) {
        if (res && res.ok && e.request.method === "GET") {
          var clone = res.clone();
          caches.open(CACHE).then(function (c) { c.put(e.request, clone); });
        }
        return res;
      });
    })
  );
});

self.addEventListener("push", function (e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) {}
  var title = data.title || "Inner Table";
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    data: { url: data.url || "./" }
  }));
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ("focus" in list[i]) {
          // an open app is told where the notification points (the notice),
          // rather than reloaded in the middle of whatever it was doing
          list[i].postMessage({ type: "open", url: url });
          return list[i].focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
