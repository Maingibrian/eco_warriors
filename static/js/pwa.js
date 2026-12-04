/* Eco Rangers PWA — service-worker registration, the always-visible
 * "Download the app" buttons and the how-to-install dialog.
 * Included by index.html, comic.html and 404.html. Everything degrades
 * quietly: no serviceWorker support or a failed registration leaves the
 * plain website exactly as it was.
 */
(function () {
  "use strict";

  // ---- service worker -------------------------------------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      // updateViaCache "none": the worker script itself must always be
      // revalidated against the network — a stale sw.js is exactly how
      // "I deployed but nothing changed" happens.
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(function (err) {
        console.warn("Eco Rangers: service worker did not register:", err);
      });
    });
  }

  // ---- the download buttons ------------------------------------------
  // Every element with [data-pwa-install] (gold pill in the footer,
  // quiet link in the hero) opens the same flow:
  //   browser offered installation? -> show its native install sheet
  //   no offer (iOS, Firefox, already used…)? -> show the instructions
  var deferred = null; // the browser's one-shot install offer, if any
  var buttons = Array.prototype.slice.call(
    document.querySelectorAll("[data-pwa-install]")
  );

  // Running as an installed app: the button's job is done everywhere.
  function runningStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true
    );
  }

  function syncButtons() {
    buttons.forEach(function (b) {
      b.hidden = runningStandalone();
    });
  }
  syncButtons();

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
  });

  window.addEventListener("appinstalled", function () {
    deferred = null;
    buttons.forEach(function (b) { b.hidden = true; });
  });

  // ---- how-to-install dialog -----------------------------------------
  // Built lazily so every page gets it from this one script, with zero
  // duplicated markup. iOS has no programmatic install, so the steps are
  // the only honest thing a "Download" button can offer there.
  var help = null;
  var lastFocus = null;

  function buildHelp() {
    if (help) return help;
    help = document.createElement("div");
    help.className = "pwa-help";
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-modal", "true");
    help.setAttribute("aria-label", "How to get the Eco Rangers app");
    help.hidden = true;
    help.innerHTML =
      '<div class="pwa-help-card">' +
      '  <button class="pwa-help-close" type="button" aria-label="Close">&times;</button>' +
      '  <p class="pwa-help-kicker">★ Eco Rangers app</p>' +
      '  <h2>Take the park home!</h2>' +
      '  <p class="pwa-help-lead">Free, tiny, and it works with no signal at all — ' +
      "the comic, the game rules and your badge live right on your phone or tablet.</p>" +
      '  <dl class="pwa-help-steps">' +
      "    <dt>On Android</dt>" +
      "    <dd>Tap the <b>&#8942;</b> menu in Chrome, then <b>Install&nbsp;app</b>.</dd>" +
      "    <dt>On iPhone &amp; iPad</dt>" +
      "    <dd>Tap <b>Share</b> — the square with an arrow — scroll down, " +
      "then <b>Add&nbsp;to&nbsp;Home&nbsp;Screen</b>.</dd>" +
      "    <dt>On a computer</dt>" +
      "    <dd>Click the install icon at the right end of the address bar, " +
      "then <b>Install</b>.</dd>" +
      "  </dl>" +
      '  <button class="btn btn-gold pwa-help-ok" type="button">Got it!</button>' +
      "</div>";
    document.body.appendChild(help);

    help.addEventListener("click", function (e) {
      // overlay itself, the × or "Got it!" — everything else stays live
      if (e.target === help || e.target.closest(".pwa-help-close, .pwa-help-ok")) {
        closeHelp();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !help.hidden) closeHelp();
    });
    return help;
  }

  function openHelp() {
    var dialog = buildHelp();
    lastFocus = document.activeElement;
    dialog.hidden = false;
    var close = dialog.querySelector(".pwa-help-close");
    if (close) close.focus();
  }

  function closeHelp() {
    if (!help || help.hidden) return;
    help.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // public hook: handy for a "how do I install?" link anywhere on the site
  window.ecoPwaHelp = openHelp;

  // ---- the flow --------------------------------------------------------
  function download() {
    if (deferred) {
      var offer = deferred;
      deferred = null; // a prompt() can only be shown once
      offer
        .prompt()
        .catch(openHelp); // sheet refused to open? offer the steps instead
      return;
    }
    openHelp();
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      download();
    });
  });
})();
