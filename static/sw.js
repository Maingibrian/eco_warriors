/* Eco Rangers service worker — the whole park in your pocket.
 *
 * Deliberately dependency-free (the site has no build step; Netlify
 * serves static/ at the root, so this file is /sw.js with root scope).
 *
 *   install   pre-caches the entire site (~4 MB, PDFs excluded) so the
 *             app works offline end-to-end after the first visit
 *   activate  deletes caches from older versions and takes over at once
 *   fetch     navigations  -> network first (fresh pages; navigation
 *                             preload lets the request leave while the
 *                             worker boots), cache fill, offline.html
 *                             as the last resort
 *             same-origin  -> cache first, then network with a runtime
 *                             cache fill (the 6.8 MB PDFs land here: a
 *                             downloaded comic PDF re-opens offline)
 *             Google Fonts -> stale-while-revalidate (opaque responses
 *                             are cacheable and cached as-is)
 *             /api/*       -> always live: campaign-server endpoints,
 *             no caching (they only exist on the Rust host anyway)
 *
 * Cache keys are EXACT URLs — queries included — on purpose: the pages
 * version styles.css as ?v=N, so a bumped query string is a brand-new
 * cache key and evades the cache automatically. Never strip queries here.
 *
 * Bump VERSION when PRECACHE content changes; the old cache is purged
 * on activation. Keep PRECACHE in sync with the assets the pages
 * reference (the list is exactly: every page, the CSS/JS/fonts, the
 * images and audio the markup and scripts name, and the icons the
 * manifest names — everything except the 6.8 MB PDFs).
 */
"use strict";

var VERSION = "eco-rangers-v25";

const PRECACHE = [
    "/",
    "/404.html",
    "/audio/voice-done.mp3",
    "/audio/voice-game.mp3",
    "/audio/voice-join.mp3",
    "/audio/voice-start.mp3",
    "/audio/voice-step-build.mp3",
    "/audio/voice-step-check.mp3",
    "/audio/voice-step-label.mp3",
    "/audio/voice-step-place.mp3",
    "/audio/voice-step-snap.mp3",
    "/audio/voice-yes.mp3",
    "/challenge.html",
    "/comic.html",
    "/css/styles.css?v=13",
    "/fonts/baloo2-var.woff2",
    "/fonts/lilitaone-latin.woff2",
    "/img/badge-sample.svg",
    "/img/bin-blue.webp",
    "/img/bin-green.webp",
    "/img/bin-grey.webp",
    "/img/char-binny.webp",
    "/img/char-kito.webp",
    "/img/char-scraps.webp",
    "/img/char-trash.webp",
    "/img/char-zuri.webp",
    "/img/comic-cover.webp",
    "/img/comic-page-1.webp",
    "/img/comic-page-2.webp",
    "/img/comic-page-3.webp",
    "/img/comic-peek-left.webp",
    "/img/comic-peek-right.webp",
    "/img/day1-build.webp",
    "/img/day2-place.webp",
    "/img/day3-label.webp",
    "/img/day4-girl.webp",
    "/img/day5-photo.webp",
    "/img/favicon.png",
    "/img/game-cover.webp",
    "/img/game-peek-left.webp",
    "/img/game-peek-right.webp",
    "/img/girl-hello.webp",
    "/img/girl-invite.webp",
    "/img/hero-landscape.webp",
    "/img/hero-mobile.webp",
    "/img/icons/apple-touch-icon.png",
    "/img/icons/icon-192.png",
    "/img/icons/icon-512.png",
    "/img/icons/maskable-192.png",
    "/img/icons/maskable-512.png",
    "/img/lb-kid-left.webp",
    "/img/lb-kid-right.webp",
    "/img/logo.webp",
    "/img/march-poster.jpg",
    "/img/mascot-look.webp",
    "/img/mascot-snap.webp",
    "/img/mascot-thumbs.webp",
    "/img/mascot.webp",
    "/img/panels/panel-01.webp",
    "/img/panels/panel-02.webp",
    "/img/panels/panel-03.webp",
    "/img/panels/panel-04.webp",
    "/img/panels/panel-05.webp",
    "/img/panels/panel-06.webp",
    "/img/panels/panel-07.webp",
    "/img/panels/panel-08.webp",
    "/img/panels/panel-09.webp",
    "/img/panels/panel-10.webp",
    "/img/panels/panel-11.webp",
    "/img/panels/panel-12.webp",
    "/img/comic-bg.webp",
    "/img/friends-bg.webp",
    "/img/game-bg.webp",
    "/img/missions-bg.webp",
    "/img/park-cleanup-bg.webp",
    "/img/park-cleanup-river.webp",
    "/img/park-cleanup-school.webp",
    "/img/pastel-band-bg.webp",
    "/img/screenshots/shot-deck.png",
    "/img/screenshots/shot-game-wide.png",
    "/img/screenshots/shot-home.png",
    "/img/win-peek-boy.webp",
    "/img/win-peek-girl.webp",
    "/index.html",
    "/js/app.js?v=12",
    "/js/pwa.js?v=3",
    "/js/tune.js",
    "/login.html",
    "/manifest.webmanifest",
    "/media/march-kids.mp4",
    "/offline.html",
  ];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) =>
        Promise.all(
          PRECACHE.map((url) =>
            cache.match(url).then(
              (hit) =>
                hit || // keeps a failed install resumable
                // cache:'reload' skips the HTTP cache and the __sw query
                // defeats If-Modified-Since: together they guarantee a
                // full 200 — a conditional fetch can come back 304 (not
                // ok), which would fail the whole install for one URL.
                // The query is unique per ATTEMPT (Date.now): even the
                // bust URL itself would otherwise be HTTP-cached and
                // revalidated to a 304 on a retried install.
                // Stored under the CLEAN url; the query only lives on
                // the wire.
                fetch(
                  new Request(
                    url +
                      (url.includes("?") ? "&" : "?") +
                      "__sw=" +
                      VERSION +
                      "-" +
                      Date.now(),
                    { cache: "reload" }
                  )
                ).then((res) => {
                  if (!res.ok) throw new Error("precache failed: " + url);
                  return cache.put(url, res);
                })
            )
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      // A browser holding any older cache (the reskin's v8, or the
      // fully-reverted v7) is showing a superseded design offline-first.
      // After purging it, reload the open pages so the current design
      // appears now, not only on the next manual reload.
      const flipped = keys.some((k) => k !== VERSION);
      return Promise.all(
        keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))
      )
        .then(() =>
          // navigation preload: let the page's network request leave
          // while this worker is still booting, so a cold worker never
          // adds its own round-trip to a navigation. Old browsers (or
          // a failed enable) are skipped silently.
          self.registration.navigationPreload
            ? self.registration.navigationPreload.enable()
            : Promise.resolve()
        )
        .then(() => self.clients.claim())
        .then(() => {
          if (!flipped) return;
          return self.clients
            .matchAll({ type: "window" })
            .then((wins) => Promise.all(wins.map((w) => w.navigate(w.url))));
        });
    })
  );
});

/* future update flow: a "new version ready" toast can post SKIP_WAITING */
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  var req = event.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);

  // campaign-server API: always live, never cached
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) return;

  // page navigations: fresh when online, cached when not, offline page last
  if (req.mode === "navigate") {
    event.respondWith(
      // navigation preload already has the page on the wire if the
      // worker started mid-flight; otherwise (or when the preload
      // failed) this falls through to the plain fetch
      Promise.resolve(event.preloadResponse)
        .catch(() => null)
        .then((pre) => pre || fetch(req))
        .then((res) => {
          if (res.ok) {
            caches
              .open(VERSION)
              .then((cache) => cache.put(req, res.clone()))
              .catch(function (e) {
                console.error("[sw] nav put failed " + req.url + " :: " + e);
              });
          }
          return res;
        })
        .catch(() =>
          caches
            .match(req)
            .then(
              // a shared link often carries ?utm=… — queries never select
              // different content on this static site, so retry without
              // them before giving up
              (hit) => hit || caches.match(req, { ignoreSearch: true })
            )
            .then((hit) => hit || caches.match("/offline.html"))
            .then(
              (page) =>
                page ||
                // belt and braces: even offline.html missing must not hang
                new Response(
                  "<title>You're offline · Eco Rangers</title><p>offline</p>",
                  { headers: { "Content-Type": "text/html; charset=utf-8" } }
                )
            )
        )
    );
    return;
  }

  // Google Fonts (CSS + woff2): stale-while-revalidate, opaque is fine
  if (url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(VERSION).then((cache) =>
        cache.match(req).then((hit) => {
          var network = fetch(req)
            .then((res) => {
              // opaque responses carry status 0 but are perfectly cacheable
              if (res.status === 200 || res.type === "opaque") {
                cache.put(req, res.clone());
              }
              return res;
            })
            .catch(() => hit || Response.error());
          return hit || network;
        })
      )
    );
    return;
  }

  // anything else cross-origin: straight to the network
  if (url.origin !== self.location.origin) return;

  // Read-aloud narration clips: cache-first, with a put that cannot
  // lose the body. The generic fill below stores a clone of a live
  // network stream, which can quietly fail to land; these clips are
  // small, so materialising the bytes first makes the entry durable.
  // Media playback arrives as Range requests — a cached full-body 200
  // answers those fine — and preloading arrives as plain GETs, so both
  // paths fill the same cache entry under the clean URL.
  if (url.pathname.indexOf("/audio/narration/") === 0) {
    event.respondWith(
      caches.open(VERSION).then(function (cache) {
        return cache.match(url.pathname).then(function (hit) {
          if (hit) return hit;
          return fetch(
            new Request(url.pathname + "?__swfill=" + Date.now())
          ).then(function (res) {
            if (res.status !== 200) return Response.error();
            return res.arrayBuffer().then(function (buf) {
              var full = new Response(buf, {
                status: 200,
                headers: {
                  "Content-Type": "audio/mpeg",
                  "Content-Length": String(buf.length)
                }
              });
              cache.put(url.pathname, full.clone()).catch(function () {});
              return full;
            });
          });
        });
      })
    );
    return;
  }

  // a cache-bypassing fetch (req.cache 'reload'/'no-store' — a future
  // version's install uses 'reload') must never be answered from this
  // cache, or it would poison the new precache with this version's bytes
  if (req.cache === "reload" || req.cache === "no-store") return;

  // same-origin assets: cache first, runtime fill (PDFs, audio, video…)
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      // fill with an UNCONDITIONAL request: a plain fetch can revalidate
      // to a 304 (not 200), and this branch only caches 200s — the css
      // once fell through exactly that hole and the page went offline-
      // unstyled. The __swfill query defeats the conditionals AND is
      // unique per attempt (Date.now): the bust URL itself would other-
      // wise get HTTP-cached and revalidated to a 304 on the next miss.
      // Range requests (media players) keep their own URL: a 200 full
      // body would break seeking, and 206s are never cached anyway.
      var fill = req.headers.has("range")
        ? req
        : new Request(
            req.url +
              (req.url.includes("?") ? "&" : "?") +
              "__swfill=" +
              Date.now()
          );
      return fetch(fill).then((res) => {
        // 200 only: never cache 206 partials (range requests from the
        // audio/video players) or error pages
        if (res.status === 200) {
          caches
            .open(VERSION)
            .then((cache) => cache.put(req, res.clone()))
            .catch(function (e) {
              console.error("[sw] fill put failed " + req.url + " :: " + e);
            });
        }
        return res;
      });
    })
  );
});
