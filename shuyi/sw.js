/* 数一学习台 · 离线缓存（改内容后把 VERSION 加一即可让旧缓存失效） */
const VERSION = "shuyi-202612061642";
const CORE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./data.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./vendor/katex.min.js",
  "./vendor/katex.min.css",
  "./vendor/marked.min.js",
  "./vendor/pdfjs/pdf.js",
  "./vendor/pdfjs/pdf.worker.js",
  "./pdf_reader.js"
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || caches.match("./index.html")))
    );
    return;
  }
  // PDF 走 Range 请求（206 片段），一旦被缓存就会把"半截文件"当成完整文件发回去，
  // 表现为阅读器一直转圈 / 报 Invalid PDF structure。所以：带 Range 的请求与 pdf/ 目录
  // 一律直连网络，不进缓存；206 响应也不缓存。
  const hasRange = req.headers.has("range");
  const isPdf = /\/pdf\/|\.pdf($|\?)/i.test(new URL(req.url).pathname + new URL(req.url).search);
  if (hasRange || isPdf) {
    e.respondWith(fetch(req).catch(() => caches.match(req).then(hit => hit || Response.error())));
    return;
  }
  e.respondWith(
    caches.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res.ok && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
