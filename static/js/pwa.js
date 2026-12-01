/* Eco Rangers PWA — service-worker registration and the install pill.
 * Included by index.html, comic.html and 404.html. Everything degrades
 * quietly: no serviceWorker support or a failed registration leaves the
 * plain website exactly as it was.
 */
(function () {
  "use strict";

  // ---- service worker -------------------------------------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function (err) {
        console.warn("Eco Rangers: service worker did not register:", err);
      });
    });
  }

  // ---- install pill ---------------------------------------------------
  // Browsers that support installation fire beforeinstallprompt once
  // the PWA criteria are met (manifest + SW + engagement). Until then
  // the button stays hidden; on iOS (no prompt) it never appears and
  // families use Share → Add to Home Screen instead.
  var deferred = null;
  var pill = document.querySelector(".pwa-install");

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (pill) pill.hidden = false;
  });

  if (pill) {
    pill.addEventListener("click", function () {
      if (!deferred) return;
      pill.hidden = true;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; });
    });
    window.addEventListener("appinstalled", function () {
      deferred = null;
      pill.hidden = true;
    });
  }
})();
