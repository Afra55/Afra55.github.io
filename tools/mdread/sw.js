/* 独立 MD 阅读 PWA · 缓存本目录壳；vendor 网络优先再缓存 */
"use strict";

const CACHE = "mdread-shell-v32";
const PRECACHE = [
  "./",
  "./index.html",
  "./app.js",
  "./app.css",
  "./preview.js",
  "../lib/mdm-pure.js",
  "../lib/md-figure.js",
  "./manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("mdread-shell-") && k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  const isShell = url.pathname.includes("/mdread/");
  const isLib = /\/tools\/(vendor|lib)\//.test(url.pathname);
  if (!isShell && !isLib) return;

  const isDoc =
    req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  const network = () =>
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    });

  // 页面与第三方库：网络优先，断网用缓存（装到桌面后离线也能读）
  if (isDoc || isLib) {
    event.respondWith(
      network().catch(async () => {
        const hit = (await caches.match(req)) || (await caches.match(req, { ignoreSearch: true }));
        return hit || (isDoc ? caches.match("./index.html") : Response.error());
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const fresh = network().catch(() => cached || caches.match(req, { ignoreSearch: true }));
      return cached || fresh;
    })
  );
});
