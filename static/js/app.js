/* Eco Rangers — the 5-Day Recycling Challenge (one-page kid edition)
 * Vanilla JS: no frameworks, no build step. Every element lookup is
 * optional, so the file keeps working if a section is ever removed.
 *
 * 1. Loads community stats from the Rust server (where the chips are).
 * 2. In the log-in band: sends the report (name, email, bin photo,
 *    plastic count) to /api/report.
 * 3. Fetches the personalised badge SVG and offers SVG/PNG downloads.
 * 4. Every report wins instantly: the badge is personalised in the
 *    browser and lands with the toss, while the report keeps sending in
 *    the background — if the campaign server answers, it quietly takes
 *    over as the record of truth.
 */

(function () {
  "use strict";

  // Flags JS availability so CSS reveal animations only hide content when
  // there is a script guaranteed to un-hide it again.
  document.documentElement.classList.add("js");

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  // One shared AudioContext for the game chimes. The old code created a
  // fresh context on every answer; browsers cap live contexts at about
  // six, so late in a long game the chimes silently stopped playing.
  var chimeCtx = null;
  function chimeContext() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!chimeCtx) chimeCtx = new Ctx();
    if (chimeCtx.state === "suspended") chimeCtx.resume();
    return chimeCtx;
  }

  // Stats chips can appear more than once on a page (and do in the merged
  // static preview), so they are collected as lists, not single elements.
  var statItems = $$("#stat-items");
  var statRangers = $$("#stat-rangers");

  var els = {
    form: $("#report-form"),
    name: $("#f-name"),
    email: $("#f-email"),
    photo: $("#f-photo"),
    photoPreview: $("#photo-preview"),
    photoCta: $("#photo-cta"),
    plastics: $("#f-plastics"),
    stepUp: $("#step-up"),
    stepDown: $("#step-down"),
    status: $("#form-status"),
    submit: $("#submit-btn"),
    panel: $("#badge-panel"),
    badgeText: $("#badge-text"),
    badgeHolder: $("#badge-holder"),
    dlSvg: $("#dl-svg"),
    dlPng: $("#dl-png"),
  };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------- server or local badges?
  // On a static host (e.g. Netlify) there is no /api yet — the badge is
  // then personalised in the visitor's browser so the flow still works.
  // The Rust server remains the live system of record once it is added.
  var apiOnline = null; // null = not probed yet, false = static host
  var probeApi = fetch("/api/stats", { method: "HEAD" })
    .then(function (r) { apiOnline = r.ok; })
    .catch(function () { apiOnline = false; });

  // ------------------------------------------------------------- stats

  function countUp(el, target) {
    if (reduceMotion) { el.textContent = String(target); return; }
    var start = parseInt(el.textContent, 10) || 0;
    var t0 = null;
    function tick(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / 800);
      el.textContent = String(Math.round(start + (target - start) * p));
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function countUpAll(list, target) {
    list.forEach(function (el) { countUp(el, target); });
  }

  // Community chips are social proof only when there IS a community: a
  // "1 ranger playing" counter would tell a kid they are alone. Show the
  // items chip from the first report, the rangers chip from the second
  // ranger on, and hide the row entirely while both stay hidden.
  var lastStats = { items: 0, rangers: 0 };
  function syncLiveRow() {
    var itemsChip = statItems.length ? statItems[0].closest(".live-chip") : null;
    var rangersChip = statRangers.length ? statRangers[0].closest(".live-chip") : null;
    var row = document.querySelector(".live-row");
    var showItems = lastStats.items >= 1;
    var showRangers = lastStats.rangers >= 2;
    if (itemsChip) itemsChip.hidden = !showItems;
    if (rangersChip) rangersChip.hidden = !showRangers;
    if (row) row.hidden = !(showItems || showRangers);
  }

  function loadStats() {
    if (!statItems.length || !statRangers.length) return;
    fetch("/api/stats")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.ok) {
          lastStats = { items: data.items, rangers: data.rangers };
          countUpAll(statItems, data.items);
          countUpAll(statRangers, data.rangers);
          syncLiveRow();
        }
      })
      .catch(function () {
        // Static host: no campaign data yet — the chips stay hidden
        // until the server arrives.
        apiOnline = false;
      });
  }

  // ------------------------------------------------------------- confetti

  function confetti() {
    if (reduceMotion) return;
    var colors = ["#428e41", "#ffd500", "#27c5ef", "#b60705", "#9fc157"];
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 46; i++) {
      var piece = document.createElement("i");
      piece.className = "confetti-piece";
      piece.style.left = (Math.random() * 100) + "vw";
      piece.style.background = colors[i % colors.length];
      piece.style.width = (6 + Math.random() * 7) + "px";
      piece.style.height = (8 + Math.random() * 9) + "px";
      piece.style.borderRadius = Math.random() < 0.4 ? "50%" : "2px";
      piece.style.animationDelay = (Math.random() * 0.7) + "s";
      piece.style.animationDuration = (1.5 + Math.random() * 1.4) + "s";
      frag.appendChild(piece);
    }
    document.body.appendChild(frag);
    setTimeout(function () {
      var pieces = document.querySelectorAll(".confetti-piece");
      for (var j = 0; j < pieces.length; j++) pieces[j].remove();
    }, 3600);
  }

  // ---------------------------------------------------------- leaderboard
  // The hall of fame in the log-in band. The comic crew holds the first
  // times (they are story characters — the fine print says so), and every
  // win logged on THIS device joins the board via localStorage, so a kid
  // watches themselves climb it right after they send a report.
  var LB_KEY = "er-wins";
  // the whole story cast holds the board: the comic crew up top, the
  // deputy and the snack/trash squads filling the lower places
  var LB_CREW = [
    { name: "Kito", items: 118 },
    { name: "Zuri", items: 104 },
    { name: "Ranger Kid", items: 92 },
    { name: "Binny", items: 71 },
    { name: "Deputy Eco", items: 63 },
    { name: "The Snack Squad", items: 54 },
    { name: "The Trash Busters", items: 41 }
  ];
  // the cast's podium faces come straight from the site art; pos frames
  // each face inside the round avatar and z eases the zoom (group shots
  // like the squads need a wider crop than a portrait does)
  var LB_FACES = {
    "kito": { src: "/img/char-kito.webp", pos: "28% 20%" },
    "zuri": { src: "/img/char-zuri.webp", pos: "20% 16%" },
    "ranger kid": { src: "/img/girl-hello.webp", pos: "50% 42%" },
    "binny": { src: "/img/char-binny.webp", pos: "48% 42%", z: 300 },
    "deputy eco": { src: "/img/mascot-look.webp", pos: "50% 40%" },
    "the snack squad": { src: "/img/char-scraps.webp", pos: "50% 45%", z: 300 },
    "the trash busters": { src: "/img/char-trash.webp", pos: "50% 38%", z: 300 }
  };
  var LB_MAX = 10; // podium (3) + rows (7)
  var lbShowAll = false;   // the "show all rangers" expander flips this

  function lbLoadWins() {
    try { return JSON.parse(window.localStorage.getItem(LB_KEY) || "[]") || []; }
    catch (e) { return []; }   // private mode: the story crew alone holds the board
  }

  function lbSaveWin(name, items) {
    try {
      var wins = lbLoadWins();
      wins.push({ name: name, items: Number(items) || 0, ts: Date.now() });
      window.localStorage.setItem(LB_KEY, JSON.stringify(wins.slice(-40)));
    } catch (e) { /* storage unavailable: the celebration still lands */ }
  }

  // small round avatar: crew members wear their comic faces, real rangers
  // get their own initials on a colour spun out of their name
  function lbHash(s) {
    var h = 0; s = String(s || "");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
  function lbInitials(s) {
    var parts = String(s || "").trim().split(/\s+/), out = "";
    for (var i = 0; i < parts.length && out.length < 2; i++) {
      if (parts[i]) out += parts[i].charAt(0).toUpperCase();
    }
    return out || "?";
  }
  function lbAvatar(row) {
    var av = document.createElement("span");
    av.className = "lb-av";
    av.setAttribute("aria-hidden", "true");
    var face = LB_FACES[String(row.name || "").toLowerCase()];
    if (face) {
      // painted as a background so the zoom can frame the face tightly —
      // object-fit: cover cannot scale past the source frame
      av.classList.add("face");
      av.style.backgroundImage = 'url("' + face.src + '")';
      av.style.backgroundSize = "auto " + (face.z || 380) + "%";
      av.style.backgroundPosition = face.pos;
    } else {
      av.style.background = "hsl(" + (lbHash(row.name) % 360) + ", 52%, 84%)";
      av.textContent = lbInitials(row.name);
    }
    return av;
  }

  function lbChip(text, cls) {
    var chip = document.createElement("span");
    chip.className = cls;
    chip.textContent = text;
    return chip;
  }

  function lbRender() {
    var podium = $("#lb-podium"), list = $("#lb-list"), hint = $("#lb-hint");
    if (!podium || !list) return;
    // aggregate this device's wins per name (a kid can report more than once)
    var mine = lbLoadWins(), byName = {}, rows = [], i, k;
    for (i = 0; i < mine.length; i++) {
      k = String(mine[i].name || "").toLowerCase();
      if (!k) continue;
      if (!byName[k]) byName[k] = { name: String(mine[i].name), items: 0, me: true, wins: 0 };
      byName[k].items += Number(mine[i].items) || 0;
      byName[k].wins++;
    }
    // a real ranger logging under a crew name adds onto that crew row
    for (i = 0; i < LB_CREW.length; i++) {
      var row = { name: LB_CREW[i].name, items: LB_CREW[i].items, crew: true, wins: 0 };
      k = LB_CREW[i].name.toLowerCase();
      if (byName[k]) { row.items += byName[k].items; row.me = true; row.wins = byName[k].wins; delete byName[k]; }
      rows.push(row);
    }
    for (k in byName) {
      if (Object.prototype.hasOwnProperty.call(byName, k)) rows.push(byName[k]);
    }
    rows.sort(function (a, b) { return b.items - a.items; });

    // the personal nudge: what stands between this ranger and the next place
    if (hint) {
      var best = -1;
      for (i = 0; i < rows.length; i++) if (rows[i].me) { best = i; break; }
      if (best === -1) hint.textContent = "Log your first win — it puts YOU on the board!";
      else if (best === 0) hint.textContent = "\uD83D\uDC51 You lead the board, Ranger " + rows[0].name + "! Binny is proud!";
      else hint.textContent = "Just " + (rows[best - 1].items - rows[best].items + 1) + " more \u267B\uFE0F to catch " + rows[best - 1].name + "!";
    }

    // the shared trophy count under the lead: every ranger's plastic added up
    var total = 0;
    for (i = 0; i < rows.length; i++) total += rows[i].items;
    var tp = $("#lb-total");
    if (tp) tp.textContent = "\uD83C\uDF0D " + total + " \u267B\uFE0F rescued together!";

    // podium: rendered 2nd · 1st · 3rd so the winner stands in the middle
    var top = rows.slice(0, 3);
    var classes = ["gold", "silver", "bronze"];
    var order = [1, 0, 2];
    var frag = document.createDocumentFragment();
    for (i = 0; i < order.length; i++) {
      if (!top[order[i]]) break;   // fewer than three rangers on the board
      frag.appendChild(lbCol(top[order[i]], order[i], classes[order[i]]));
    }
    podium.textContent = "";
    podium.appendChild(frag);

    // the remaining places as list rows, each with a climb bar scaled to the leader
    var leader = rows.length ? rows[0].items : 1;
    var count = lbShowAll ? rows.length : Math.min(rows.length, LB_MAX);
    var listFrag = document.createDocumentFragment();
    for (i = 3; i < count; i++) listFrag.appendChild(lbRowEl(rows[i], i, leader));
    list.textContent = "";
    list.appendChild(listFrag);

    // the expander, whenever the board runs past the first ten places
    var more = $("#lb-more");
    if (more) {
      more.textContent = "";
      if (rows.length > LB_MAX) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lb-more-btn";
        btn.textContent = lbShowAll ? "Show fewer \u2191" : "Show all " + rows.length + " rangers \u2193";
        btn.onclick = function () { lbShowAll = !lbShowAll; lbRender(); };
        more.appendChild(btn);
      }
    }
  }

  function lbCol(row, rank, cls) {
    var col = document.createElement("div");
    col.className = "lb-col " + cls + (row.me ? " me" : "");
    if (rank === 0) {
      var crown = document.createElement("span");
      crown.className = "lb-crown";
      crown.textContent = "\uD83D\uDC51";
      crown.setAttribute("aria-hidden", "true");
      col.appendChild(crown);
    }
    col.appendChild(lbAvatar(row));
    var name = document.createElement("span");
    name.className = "lb-pname";
    name.textContent = row.name;
    col.appendChild(name);
    var chips = document.createElement("span");
    chips.className = "lb-chips";
    chips.appendChild(lbChip(row.me ? "you!" : "story", "lb-chip"));
    if (row.wins > 1) chips.appendChild(lbChip(row.wins + " wins", "lb-wins"));
    col.appendChild(chips);
    col.appendChild(lbChip(String(row.items) + " \u267B\uFE0F", "lb-pscore"));
    var step = document.createElement("div");
    step.className = "lb-step";
    // big rank number on the front face (medal emojis render too small)
    step.appendChild(lbChip(String(rank + 1), "lb-step-num"));
    col.appendChild(step);
    return col;
  }

  function lbRowEl(row, rank, leaderItems) {
    var li = document.createElement("li");
    li.className = "lb-row" + (row.me ? " me" : "");
    var rk = document.createElement("span");
    rk.className = "lb-rank";
    rk.textContent = rank + 1;
    li.appendChild(rk);
    li.appendChild(lbAvatar(row));
    var name = document.createElement("span");
    name.className = "lb-name";
    name.textContent = row.name;
    li.appendChild(name);
    li.appendChild(lbChip(row.me ? "you!" : "story", "lb-tag"));
    if (row.wins > 1) li.appendChild(lbChip(row.wins + " wins", "lb-wins"));
    li.appendChild(lbChip(String(row.items) + " \u267B\uFE0F", "lb-score"));
    // the climb bar: this ranger's bottle filled against the leader's
    var bar = document.createElement("span");
    bar.className = "lb-bar";
    bar.style.width = Math.max(4, Math.round(row.items / leaderItems * 100)) + "%";
    bar.setAttribute("aria-hidden", "true");
    li.appendChild(bar);
    return li;
  }
  lbRender();

  // ------------------------------------------------------------- easter egg
  // Hover (or tap) the hero logo: the rangers step aside, a bottle gets
  // sorted into their bin, and they pop right back. It plays ONCE per
  // visit — the first hover or tap wins, and after that the logo stays
  // calm instead of popping on every mouse pass.
  $$(".logo-egg").forEach(function (egg) {
    var settle = null;
    var played = false;
    egg.addEventListener("mouseenter", play);
    egg.addEventListener("click", play);
    function play() {
      if (played) return;                            // once per visit
      if (reduceMotion) return;                      // the gag is pure motion
      played = true;
      egg.classList.add("playing");
      // the landing "boop-beep… plop!" rings as the bottle meets the bin
      if (window.EcoTune) setTimeout(function () { EcoTune.egg(); }, 1350);
      clearTimeout(settle);
      settle = setTimeout(function () { egg.classList.remove("playing"); }, 3500);
    }
  });

  // ----------------------------------------------------- report (log-in band)

  if (els.form) {
    var photoData = null; // { base64, mime }

    // The camera icon lives inside #photo-cta, whose innerHTML the photo
    // handler rewrites — so keep one copy of it here and re-use it.
    var camSvg = '<svg class="photo-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 4.8a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4zm0 2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z"/></svg>';
    var photoDrop = document.querySelector(".photo-drop");
    var submitLabel = els.submit.querySelector(".submit-txt") || els.submit;

    function setStatus(msg, kind) {
      els.status.textContent = msg;
      els.status.className = "form-status" + (kind ? " " + kind : "");
    }

    // The submit button plays a little game: the report is a bottle that
    // gets tossed into the bin. "tossing" mid-send, "scored" on success,
    // "fizzle" when it bounces back out.
    function submitState(state) {
      els.submit.classList.remove("tossing", "scored", "fizzle");
      if (state) els.submit.classList.add(state);
    }
    function submitReset() {
      submitState("");
      els.submit.disabled = false;
      submitLabel.textContent = "Send It!";
    }

    // ------------------------------------------------------------- wizard
    // The report is a 3-step guided trail and the mascot kid walks it with
    // you: waves hello, watches you type, snaps a photo when you do, and
    // jumps up with a thumbs up when the report lands.
    var form = els.form;
    var bubble = $("#mascot-bubble");
    var mascotStage = form.querySelector(".mascot-stage");
    var poses = [].slice.call(form.querySelectorAll(".pose"));
    var trailItems = [].slice.call(form.querySelectorAll(".wiz-trail .wt"));
    var panels = [].slice.call(form.querySelectorAll(".step-panel"));
    var wizStep = 1;

    function say(text) {
      if (!bubble) return;
      bubble.textContent = text;
      bubble.classList.remove("pop");
      void bubble.offsetWidth;            // restart the pop
      bubble.classList.add("pop");
    }
    function setPose(name) {
      form.dataset.pose = name;
      poses.forEach(function (img) {
        img.classList.toggle("on", img.classList.contains("pose-" + name));
      });
    }
    function watch(on) { form.classList.toggle("bubble-down", !!on); }

    function goStep(n) {
      wizStep = n;
      panels.forEach(function (p) { p.hidden = Number(p.dataset.panel) !== n; });
      trailItems.forEach(function (li, i) {
        li.classList.toggle("current", i === n - 1);
        li.classList.toggle("done", i < n - 1);
        if (i === n - 1) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
      });
      watch(false);
      if (n === 1) { setPose("hi"); say("Hi, Ranger! I'm Deputy Eco! 👋"); }
      if (n === 2) {
        setPose("snap");
        say(photoData ? "KACHUNK! Got it! ⭐" : "Say cheese! I'll snap one too! 📸");
      }
      if (n === 3) { setPose("look"); say("How many did you rescue? 🔢"); }
      setStatus("", "");
    }

    // the kid leans in and the bubble drops beside the text bar you're on
    function watchField(input, text) {
      input.addEventListener("focus", function () {
        if (wizStep !== 1) return;
        setPose("look"); watch(true); say(text);
      });
      input.addEventListener("blur", function () {
        if (wizStep !== 1) return;
        watch(false);
      });
    }
    watchField(els.name, "Ooh, a cool Ranger name!");
    watchField(els.email, "Your badge flies to your email! ✉️");

    [].forEach.call(form.querySelectorAll(".wiz-next"), function (btn) {
      btn.addEventListener("click", function () {
        var n = Number(btn.dataset.next);
        if (n === 2) {
          var vname = els.name.value.trim();
          var vemail = els.email.value.trim();
          if (!vname) { setStatus("Please tell us your Eco Ranger name.", "error"); els.name.focus(); return; }
          if (!vemail || vemail.indexOf("@") < 1 || vemail.indexOf(".") < 0) {
            setStatus("Please enter a valid email address so we can send your badge.", "error");
            els.email.focus(); return;
          }
        }
        if (n === 3 && !photoData) {
          setStatus("Please add a photo of your bin — it is your proof!", "error");
          return;
        }
        goStep(n);
      });
    });
    [].forEach.call(form.querySelectorAll(".wiz-back"), function (btn) {
      btn.addEventListener("click", function () { goStep(Number(btn.dataset.back)); });
    });

    goStep(1);

    els.photo.addEventListener("change", function () {
      var file = els.photo.files && els.photo.files[0];
      photoData = null;
      if (!file) {
        els.photoPreview.hidden = true;
        els.photoPreview.removeAttribute("src");
        els.photoCta.innerHTML = camSvg + "<b>Tap to take a picture of your bin!</b><small>It's your proof!</small>";
        if (photoDrop) photoDrop.classList.remove("got-it");
        if (wizStep === 2) say("Let's try again! 📸");
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        setStatus("That photo is over 4 MB — please pick a smaller one.", "error");
        els.photo.value = "";
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || "");
        var match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
        if (!match) {
          setStatus("That file type is not supported — please use JPG, PNG or WebP.", "error");
          return;
        }
        photoData = { mime: match[1], base64: match[2] };
        els.photoPreview.src = dataUrl;
        els.photoPreview.hidden = false;
        els.photoCta.innerHTML = camSvg + "<b>Tap to change it</b><small>Not happy? Pick another!</small>";
        if (photoDrop) photoDrop.classList.add("got-it");
        setStatus("", "");
        // the kid takes its photo at the very same moment: flash + caption
        if (mascotStage) {
          mascotStage.classList.remove("flash");
          void mascotStage.offsetWidth;
          mascotStage.classList.add("flash");
        }
        say("KACHUNK! Got it! ⭐");
        setTimeout(function () {
          if (wizStep === 2) say("Nice shot! Tap the gold button →");
        }, 1800);
      };
      reader.onerror = function () { setStatus("Could not read that photo. Try again.", "error"); };
      reader.readAsDataURL(file);
    });

    // ------------------------------------------------------------- stepper

    function clampPlastics() {
      var v = parseInt(els.plastics.value, 10);
      if (isNaN(v) || v < 1) v = 1;
      if (v > 100000) v = 100000;
      els.plastics.value = String(v);
      return v;
    }
    function bumpStepper() {
      if (reduceMotion) return;
      var s = els.stepUp.parentNode; // .stepper
      s.classList.remove("bump");
      void s.offsetWidth;            // restart the keyframe
      s.classList.add("bump");
    }
    els.stepUp.addEventListener("click", function () {
      els.plastics.value = String(clampPlastics() + 1); clampPlastics(); bumpStepper();
    });
    els.stepDown.addEventListener("click", function () {
      els.plastics.value = String(clampPlastics() - 1); clampPlastics(); bumpStepper();
    });
    els.plastics.addEventListener("change", clampPlastics);

    // ------------------------------------------------------------- submit

    var currentBadge = { svg: "", name: "eco-ranger" };
    var submitEpoch = 0; // a late server reply for an old report never wins
    var resetTimer = null;

    // The badge is downloadable straight away: the sample SVG is pulled from
    // the preview image (works with its data-URI form in the static preview
    // too), so the download buttons live before any report is sent. A
    // submitted report later swaps in the personalised one.
    var sampleSvg = "";
    var sampleImg = els.badgeHolder ? els.badgeHolder.querySelector("img") : null;
    if (sampleImg) {
      fetch(sampleImg.src)
        .then(function (r) { return r.text(); })
        .then(function (svg) {
          sampleSvg = svg;
          if (currentBadge.svg) return; // a personalised badge already arrived
          currentBadge.svg = svg;
          currentBadge.name = "sample";
          els.dlSvg.disabled = false;
          els.dlPng.disabled = false;
          els.panel.classList.add("ready"); // gentle pulse on the PNG button
        })
        .catch(function () { /* downloads stay report-gated */ });
    }
    function getSampleSvg() {
      if (sampleSvg) return Promise.resolve(sampleSvg);
      return fetch(sampleImg ? sampleImg.src : "/img/badge-sample.svg")
        .then(function (r) { return r.text(); });
    }

    els.form.addEventListener("submit", function (e) {
      e.preventDefault();

      var name = els.name.value.trim();
      var email = els.email.value.trim();
      var plastics = clampPlastics();

      // a late server reply for an old report never wins (and the wizard
      // jumps back to the step that needs fixing)
      if (!name) { setStatus("Please tell us your Eco Ranger name.", "error"); goStep(1); els.name.focus(); return; }
      if (!email || email.indexOf("@") < 1 || email.indexOf(".") < 0) {
        setStatus("Please enter a valid email address so we can send your badge.", "error");
        goStep(1); els.email.focus(); return;
      }
      if (!photoData) { setStatus("Please add a photo of your bin — it is your proof!", "error"); goStep(2); return; }

      form.classList.remove("cheered");   // so a second win can jump again

      // open the audio context inside this tap so the success fanfare can
      // ring the moment the badge lands
      if (window.EcoTune) EcoTune.arm();

      var body = new URLSearchParams();
      body.set("name", name);
      body.set("email", email);
      body.set("plastics", String(plastics));
      body.set("photo", photoData.base64);
      body.set("photo_mime", photoData.mime);

      els.submit.disabled = true;
      submitState("tossing");
      submitLabel.textContent = "Tossing it in…";
      setStatus("Sending your report to the Eco Rangers camp…", "");

      // The badge is personalised in the browser so the win can land with
      // the toss itself; its code is a friendly placeholder until the
      // campaign server issues a real one.
      function xmlEscape(s) {
        return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").
          replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      }
      function truncateChars(s, max) {
        var chars = Array.from(s);
        return chars.length > max ? chars.slice(0, max - 1).join("") + "\u2026" : s;
      }
      function utcToday() {
        var M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        var d = new Date();
        return d.getUTCDate() + " " + M[d.getUTCMonth()] + " " + d.getUTCFullYear();
      }
      function personalizeBadge(svg) {
        return svg.
          replace("Your Name", xmlEscape(truncateChars(name, 15))).
          replace('fill="#FFFFFF">25</text>', 'fill="#FFFFFF">' + plastics + "</text>").
          replace("13 Nov 2026", utcToday()).
          replace("ER-2026-0001", code);
      }
      var code = "";
      function finishLocal() {
        getSampleSvg().then(function (svg) {
          code = "ER-" + new Date().getUTCFullYear() + "-" +
            String(1000 + Math.floor(Math.random() * 9000));
          var data = {
            ok: true,
            code: code,
            badge_svg: personalizeBadge(svg),
          };
          showBadge(data, name, plastics);
          lbSaveWin(name, plastics); // the win climbs the leaderboard too
          lbRender();
          setStatus("Report logged — badge " + code + " issued! \uD83C\uDF3F", "ok");
          submitState("scored"); // the bin ate it — check pops over the lid
          // the kid celebrates too: thumbs up, a jump and a proud bubble
          setPose("thumbs");
          say("You did it, Ranger! 🌟");
          watch(false);
          form.classList.add("cheered");
          trailItems.forEach(function (li) { li.classList.add("done"); li.classList.remove("current"); });
          if (window.EcoTune) EcoTune.success(); // the victory fanfare
          submitLabel.textContent = "Logged! 🌿";
          clearTimeout(resetTimer);
          resetTimer = setTimeout(submitReset, 2400);
        }).catch(function () {
          setStatus("Could not prepare your badge — please try again.", "error");
          submitState("fizzle"); // the bottle bounces back out
          clearTimeout(resetTimer);
          resetTimer = setTimeout(submitReset, 1100);
        });
      }

      // Success lands with the toss (~0.6s) — never after the network.
      // The report keeps sending in the background, and if the campaign
      // server answers, it quietly takes over as the record of truth:
      // real badge, real community totals, no second celebration.
      var myEpoch = ++submitEpoch;
      setTimeout(finishLocal, 580);

      probeApi.then(function () {
        if (apiOnline === false || myEpoch !== submitEpoch) return;
        fetch("/api/report", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        })
          .then(function (r) {
            if (!r.ok) throw new TypeError("API not available"); // static host
            return r.json();
          })
          .then(function (data) {
            if (!data.ok || myEpoch !== submitEpoch) return;
            setStatus("Report saved — badge " + data.code + " issued! 🌿", "ok");
            if (data.totals) {
              lastStats = { items: data.totals.items, rangers: data.totals.rangers };
              countUpAll(statItems, lastStats.items);
              countUpAll(statRangers, lastStats.rangers);
              syncLiveRow();
            }
            // quietly swap the server's badge over the local one
            var svgPromise = data.badge_svg
              ? Promise.resolve(data.badge_svg)
              : fetch(data.badge_url).then(function (r) { return r.text(); });
            svgPromise.then(function (svg) {
              if (myEpoch !== submitEpoch) return;
              currentBadge.svg = svg;
              els.badgeHolder.innerHTML = svg;
              els.badgeHolder.classList.remove("stamped");
              void els.badgeHolder.offsetWidth;
              els.badgeHolder.classList.add("stamped");
              els.dlSvg.disabled = false;
              els.dlPng.disabled = false;
              els.panel.classList.add("ready");
            }).catch(function () { /* the local badge stands */ });
          })
          .catch(function () { /* the report could not reach the server —
                                   the local success stands */ });
      });
    });

    // ------------------------------------------------------------- badge

    function showBadge(data, name, plastics) {
      currentBadge.name = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "eco-ranger";
      els.badgeText.textContent =
        "Way to go, " + name + "! You kept " + plastics +
        " plastic item" + (plastics === 1 ? "" : "s") + " out of nature. Here is your badge:";
      var svgPromise = data.badge_svg
        ? Promise.resolve(data.badge_svg) // static host: personalised locally
        : fetch(data.badge_url).then(function (r) { return r.text(); });
      svgPromise
        .then(function (svg) {
          currentBadge.svg = svg;
          els.badgeHolder.innerHTML = svg;
          // stamp the badge in, then let it swing (replays on re-submits)
          els.badgeHolder.classList.remove("stamped");
          void els.badgeHolder.offsetWidth;
          els.badgeHolder.classList.add("stamped");
          els.dlSvg.disabled = false;
          els.dlPng.disabled = false;
          els.panel.classList.add("ready");
          confetti();
          els.panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        })
        .catch(function () {
          els.badgeText.textContent = "Your report is saved, but the badge could not be loaded — refresh to try again.";
        });
    }

    function download(blob, filename) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    els.dlSvg.addEventListener("click", function () {
      if (!currentBadge.svg) return;
      download(new Blob([currentBadge.svg], { type: "image/svg+xml" }),
        "climate-champion-" + currentBadge.name + ".svg");
    });

    els.dlPng.addEventListener("click", function () {
      if (!currentBadge.svg) return;
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = 840;
        canvas.height = 1080;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, 840, 1080);
        canvas.toBlob(function (blob) {
          if (blob) download(blob, "climate-champion-" + currentBadge.name + ".png");
        }, "image/png");
      };
      img.onerror = function () { setStatus("PNG export failed — try the SVG download.", "error"); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(currentBadge.svg);
    });
  }

  // ------------------------------------------------------------- polish

  var statsLoaded = false;
  function loadStatsOnce() {
    if (statsLoaded) return;
    statsLoaded = true;
    loadStats();
  }

  // Reveal-on-scroll: sections and cards glide in once, as they appear.
  // The live stat chips count up the moment they enter the screen.
  //
  // The two showpiece entrances (win banner + step trail) must be started by
  // a real scroll gesture, never by the page simply loading: on a tall screen
  // or with a restored scroll position they are already on screen at load and
  // would otherwise replay on every refresh. Until the visitor wheels, swipes,
  // arrow-scrolls, drags the scrollbar or jumps to a section via a link, they
  // hold their pre-animation state (board hidden, bubbles paused, trail
  // undrawn) even when visible. NOTE: anchor jumps and scrollbar drags never
  // fire wheel/touchmove — the plain "scroll" event below catches them all.
  var userGestured = false;
  var pendingShows = [];
  function gestureMade() {
    if (userGestured) return;
    userGestured = true;
    window.removeEventListener("wheel", gestureMade);
    window.removeEventListener("touchmove", gestureMade);
    window.removeEventListener("scroll", gestureMade);
    window.removeEventListener("keydown", gestureKey);
    // flush any showpiece that was already on screen at load
    pendingShows.splice(0).forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) el.classList.add("in");
      // still off-screen: leave it observed, it reveals normally later
    });
  }
  window.addEventListener("wheel", gestureMade, { passive: true });
  window.addEventListener("touchmove", gestureMade, { passive: true });
  window.addEventListener("scroll", gestureMade, { passive: true });
  var SCROLL_KEYS = [" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
                     "PageUp", "PageDown", "Home", "End"];
  function gestureKey(e) {
    if (SCROLL_KEYS.indexOf(e.key) > -1) gestureMade();
  }
  window.addEventListener("keydown", gestureKey);

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          if (!userGestured &&
              (entry.target.classList.contains("win-banner") ||
               entry.target.classList.contains("bubble-trail"))) {
            pendingShows.push(entry.target);
            return;                       // keep observed: the gesture flushes it
          }
          entry.target.classList.add("in");
          io.unobserve(entry.target);
          // The stats row itself is hidden until real numbers exist, so any
          // reveal inside the log-in section (e.g. the step pills) starts it.
          if (entry.target.classList.contains("live-row") ||
              entry.target.closest("#log-in")) loadStatsOnce();
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    document.querySelectorAll(".reveal").forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll(".reveal").forEach(function (el) { el.classList.add("in"); });
    loadStatsOnce();
  }

  // --- the mission thread: an SVG line that draws itself card-to-card ---
  // Desktop only. The path is rebuilt from the real card positions (so it
  // runs mission 1 → 5 behind the sticker mosaic at every width), and a
  // white mask path's dash offset is driven by how far the board has been
  // scrolled into view — the dotted line reveals itself as you scroll.
  // Reduced motion: the finished line shows at once, no scroll drawing.
  (function () {
    var missions = document.querySelector(".missions");
    var trail = missions && missions.querySelector(".trail");
    var svg = missions && missions.querySelector(".bd-path");
    var dotsPath = svg && svg.querySelector(".bd-path-line");
    var maskPath = svg && svg.querySelector(".bd-path-mask");
    var maskEl = svg && svg.querySelector("mask");
    if (!missions || !trail || !dotsPath || !maskPath || !maskEl) return;
    var totalLen = 0;
    var cutEls = [];
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    // Catmull-Rom through the card centres → cubic bezier string
    function smoothPath(pts) {
      var d = "M " + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1);
      for (var i = 0; i < pts.length - 1; i++) {
        var p0 = pts[Math.max(0, i - 1)], p1 = pts[i],
            p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
        var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
        d += " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) + ", " +
             c2x.toFixed(1) + " " + c2y.toFixed(1) + ", " +
             p2[0].toFixed(1) + " " + p2[1].toFixed(1);
      }
      return d;
    }

    function build() {
      if (window.innerWidth <= 760) return;   // phones: the deck, no decor
      var tb = trail.getBoundingClientRect();
      if (tb.width < 10) return;
      var mb = missions.getBoundingClientRect();
      // the SVG's box (the WHOLE section: the route swings through the
      // side margins, which sit outside the trail's own box) is owned by
      // CSS — inset:0 / 100%×100%, never re-sized inline here. JS owns
      // only the coordinate system: the viewBox must track the live
      // pixel size so path coords map 1:1 onto the section.
      svg.setAttribute("viewBox", "0 0 " + Math.round(mb.width) + " " + Math.round(mb.height));

      // gather the five badge pins in section coords (with their cards,
      // for the washi-tape cutouts)
      var pins = [], cards = [];
      ["c1", "c2", "c3", "c4", "c5"].forEach(function (c) {
        var el = trail.querySelector(".stop." + c);
        if (!el) return;
        cards.push(el.getBoundingClientRect());
        var pin = el.querySelector(".stop-num") || el;
        var r = pin.getBoundingClientRect();
        pins.push([r.left - mb.left + r.width / 2, r.top - mb.top + r.height / 2]);
      });
      if (pins.length < 5) return;

      // the string threads UNDER every badge AND under each card's washi
      // tape: black shapes punched into the draw mask (white = revealed,
      // black = hidden)
      if (!cutEls.length) {
        for (var k = 0; k < 5; k++) {
          var circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          circle.setAttribute("fill", "#000");
          maskEl.appendChild(circle);
          cutEls.push(circle);
          var tape = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          tape.setAttribute("fill", "#000");
          tape.setAttribute("width", "124");
          tape.setAttribute("height", "34");
          maskEl.appendChild(tape);
          cutEls.push(tape);
        }
      }
      pins.forEach(function (p, i) {
        cutEls[i * 2].setAttribute("cx", p[0].toFixed(1));
        cutEls[i * 2].setAttribute("cy", p[1].toFixed(1));
        cutEls[i * 2].setAttribute("r", "46");
        // tape centre from the transform-aware badge rect: the cards tilt,
        // so the card AABB's top-left drifts and would miss the tape — the
        // generous 170px width covers tilt drift + the tape's own rotation
        var tapeX = p[0] - 15 + cards[i].width / 2, tapeY = p[1] - 9;
        cutEls[i * 2 + 1].setAttribute("x", (tapeX - 85).toFixed(1));
        cutEls[i * 2 + 1].setAttribute("y", (tapeY - 25).toFixed(1));
        cutEls[i * 2 + 1].setAttribute("width", "170");
        cutEls[i * 2 + 1].setAttribute("height", "50");
      });

      // route along clean channels so the string never slices card text:
      // sagging hops badge→badge along the card tops (a pinned string
      // droops), then along card 3's top strip out into the right margin,
      // a sweep down the margin, a long sag left through the open band
      // between the rows into badge 4, and the final hop to badge 5
      var c3 = cards[2];
      // on narrow desktops the side margin shrinks: keep the sweep's bow
      // inside the section box or the viewBox would clip it at the edge
      var swingX = Math.min(c3.right - mb.left + 46, mb.width - 34);
      // a hop from badge i to badge i+1 hugs each card's TOP STRIP (below
      // the washi tape, above the art) and dips through the gutter — free
      // sagging between the staggered badges would land in the artwork
      function stripLeg(i) {
        return [
          [cards[i].right - mb.left - 28, pins[i][1] + 9],
          [cards[i].right - mb.left + 26, pins[i + 1][1] + 9]
        ];
      }
      // the loose end swings gently below pin 1 (two points = one easy
      // curve, no dead-straight plumb line)
      var route = [
        [pins[0][0] - 14, pins[0][1] + 62],
        [pins[0][0] - 6, pins[0][1] + 118]
      ];
      route.push(pins[0]);
      [0, 1].forEach(function (i) {                        // hops 1→2→3
        stripLeg(i).forEach(function (w) { route.push(w); });
        route.push(pins[i + 1]);
      });
      // row 3 reads serpentine (4 sits at cols 4-5): along card 3's strip
      // out into the right margin, a bowed sweep down that lands on
      // badge 4, then the last hop left to badge 5 — the trail never
      // passes over a badge it hasn't pinned yet
      route.push([c3.right - mb.left + 30, pins[2][1] + 9]);       // along card 3's strip
      route.push([swingX + 30, (pins[2][1] + pins[3][1]) / 2]);   // outward bow
      route.push([pins[3][0] + 130, pins[3][1] - 10]);             // curve in from the right
      route.push(pins[3]);
      stripLeg(3).forEach(function (w) { route.push(w); });        // hop 4→5
      route.push(pins[4]);
      var d = smoothPath(route);
      dotsPath.setAttribute("d", d);
      maskPath.setAttribute("d", d);
      try { totalLen = dotsPath.getTotalLength(); } catch (e) { totalLen = 0; }
      maskPath.style.strokeDasharray = totalLen ? totalLen + "px " + totalLen + "px" : "";
      paint();
    }

    // reveal progress: 0 as the board's top tip enters (85% down the
    // screen), 1 once its bottom has climbed to ~82% — the string
    // completes while the last row is still comfortably in view
    function paint() {
      if (!totalLen) return;
      if (reduced.matches) {
        maskPath.style.strokeDashoffset = "0px";
        return;
      }
      var tb = trail.getBoundingClientRect();
      var vh = window.innerHeight || 1;
      var passed = vh * 0.85 - tb.top;
      var span = tb.height + vh * 0.03;
      var p = Math.min(1, Math.max(0, passed / span));
      maskPath.style.strokeDashoffset = (totalLen * (1 - p)) + "px";
    }

    var resizeTimer = 0;
    function debouncedBuild() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(build, 120);
    }
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; paint(); });
    }, { passive: true });
    window.addEventListener("resize", debouncedBuild);
    window.addEventListener("load", build);
    // cards glide 24px on reveal (transforms shift rects) — rebuild after settle
    trail.addEventListener("transitionend", function (e) {
      if (e.target && e.target.classList && e.target.classList.contains("stop")) debouncedBuild();
    });
    build();
  })();

  // Compact header once scrolled.
  var header = $("#site-header");
  function onScroll() {
    if (header) header.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // the footer march video: reduced-motion users get a still ranger pair
  // (the poster) instead of the endless walking loop
  var marchVid = document.querySelector(".footer-march-vid");
  if (marchVid && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    marchVid.removeAttribute("autoplay");
    marchVid.pause();
  }
  // some browsers sit the muted autoplay out — nudge the march into
  // motion as soon as the clip can play (harmless if it already runs)
  if (marchVid && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var kickMarch = function () {
      if (marchVid.paused && marchVid.readyState >= 2) marchVid.play().catch(function () {});
    };
    marchVid.addEventListener("loadeddata", kickMarch);
    kickMarch();
  }

  // buttons that watch you: every [data-eyes] button gets a pair of eyes
  // whose pupils follow the cursor across the page (reduced-motion users
  // get the eyes too, but the pupils stay centered and never chase)
  var eyeBtns = $$("[data-eyes]");
  if (eyeBtns.length) {
    var watchingEyes = [];
    eyeBtns.forEach(function (btn) {
      var wrap = document.createElement("span");
      wrap.className = "btn-eyes";
      wrap.setAttribute("aria-hidden", "true");
      wrap.innerHTML =
        '<span class="btn-eye"><span class="btn-pupil"></span></span>' +
        '<span class="btn-eye"><span class="btn-pupil"></span></span>';
      btn.appendChild(wrap);
      watchingEyes = watchingEyes.concat([].slice.call(wrap.querySelectorAll(".btn-eye")));
    });
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      var MAX_TRAVEL = 3;   // px a pupil may stray from the center of its eye
      function moveEyes(cx, cy) {
        watchingEyes.forEach(function (eye) {
          var r = eye.getBoundingClientRect();
          if (!r.width) return;
          var dx = cx - (r.left + r.width / 2);
          var dy = cy - (r.top + r.height / 2);
          var dist = Math.hypot(dx, dy) || 1;
          var travel = Math.min(MAX_TRAVEL, dist / 10);
          eye.firstChild.style.transform =
            "translate(" + (dx / dist) * travel + "px," + (dy / dist) * travel + "px)";
        });
      }
      document.addEventListener("mousemove", function (e) { moveEyes(e.clientX, e.clientY); });
      document.addEventListener("touchmove", function (e) {
        var t = e.touches[0];
        if (t) moveEyes(t.clientX, t.clientY);
      }, { passive: true });
    }
  }

  // ------------------------------------------------------------- mission deck
  // On phones the How to Play trail becomes a FULL-SCREEN card player, one
  // screen tall: three mascot "hello" cards open the story, then the five
  // mission cards continue it. The stage PINS to the screen and page scroll
  // flips the cards — one step of scroll per card, so the story can't be
  // scrolled past by accident any more. Swiping (or the arrows / dots / a
  // sideways trackpad scroll) still flips, and glides the page to the
  // matching scroll position so scroll and deck can never disagree.
  // "Start the Challenge!" in the hero rewinds to the ranger girl's welcome
  // card; the last card links to the log-in form. Wider screens keep the
  // numbered rows, so all of it is gated.
  function missionDeck() {
    var trail = $("#missions .trail");
    if (!trail) return;
    var stops = $$("#missions .trail > .stop");
    if (stops.length < 2) return;
    var stage = trail.closest(".deck-stage") || trail;
    var nav = $("#missions .deck-nav");
    var hint = $("#missions .deck-hint");
    var introCount = stops.filter(function (s) {
      return s.classList.contains("intro");
    }).length;
    var mq = window.matchMedia("(max-width: 760px)");
    // --- button voices: short generated clips give the big CTAs a voice ---
    // One delegated listener: any element with data-voice="yes|join|game|…"
    // speaks on click, whatever else its own handler does.
    var VOICE_URLS = {
      yes: "/audio/voice-yes.mp3",
      join: "/audio/voice-join.mp3",
      game: "/audio/voice-game.mp3",
      start: "/audio/voice-start.mp3",
      done: "/audio/voice-done.mp3"
    };
    var voiceCache = {};
    function say(name) {
      var url = VOICE_URLS[name];
      if (!url) return;
      try {
        if (!voiceCache[name]) {
          voiceCache[name] = new Audio(url);
          voiceCache[name].preload = "auto";
        }
        voiceCache[name].currentTime = 0;
        var p = voiceCache[name].play();
        if (p && p.catch) p.catch(function () { /* autoplay rules: stay quiet */ });
      } catch (err) { /* a voice is garnish — never block the button */ }
    }
    document.addEventListener("click", function (e) {
      var el = e.target.closest && e.target.closest("[data-voice]");
      if (el) say(el.getAttribute("data-voice"));
    }, true);

    // --- a soft synth pop for the deck controls (no audio file needed) ---
    var popCtx = null;
    function pop(up) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        popCtx = popCtx || new AC();
        if (popCtx.state === "suspended") popCtx.resume();
        var t = popCtx.currentTime;
        var o = popCtx.createOscillator(), g = popCtx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(up ? 620 : 460, t);
        o.frequency.exponentialRampToValueAtTime(up ? 920 : 330, t + 0.09);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.07, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        o.connect(g);
        g.connect(popCtx.destination);
        o.start(t);
        o.stop(t + 0.15);
      } catch (err) { /* silence is fine */ }
    }

    var calm = window.matchMedia("(prefers-reduced-motion: reduce)");

    // --- step bubbles: every hover plays a haptic tick that climbs a
    // five-note scale (one note per step) and a child voice reads the
    // step out loud. Hover is not a user gesture, so both stay silent
    // until a first tap anywhere unlocks audio — the same rule as the
    // easter-egg landing sound.
    var BUB_VOICES = {
      build: "/audio/voice-step-build.mp3",
      place: "/audio/voice-step-place.mp3",
      label: "/audio/voice-step-label.mp3",
      check: "/audio/voice-step-check.mp3",
      snap:  "/audio/voice-step-snap.mp3"
    };
    var bubAudio = null, bubWord = null;
    function bubSay(word) {
      if (!word || !BUB_VOICES[word]) return;
      try {
        if (!bubAudio) { bubAudio = new Audio(); bubAudio.preload = "auto"; }
        if (bubWord !== word) { bubAudio.src = BUB_VOICES[word]; bubWord = word; }
        bubAudio.currentTime = 0;                 // re-hover replays; hopping bubbles switches clips
        var p = bubAudio.play();
        if (p && p.catch) p.catch(function () { /* autoplay rules: stay quiet */ });
      } catch (err) { /* a voice is garnish — never block anything */ }
    }
    var BUB_NOTES = [523.25, 587.33, 659.25, 783.99, 880];  // C5 D5 E5 G5 A5
    function bubTick(i) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        popCtx = popCtx || new AC();
        if (popCtx.state === "suspended") popCtx.resume();
        if (popCtx.state !== "running") return;   // no gesture yet: hush
        var t = popCtx.currentTime;
        var o = popCtx.createOscillator(), g = popCtx.createGain();
        o.type = "triangle";                      // soft marimba-ish tap, like the tune
        o.frequency.value = BUB_NOTES[i % BUB_NOTES.length];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.07, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g);
        g.connect(popCtx.destination);
        o.start(t);
        o.stop(t + 0.2);
      } catch (err) { /* silence is fine */ }
    }
    document.addEventListener("pointerover", function (e) {
      var b = e.target.closest && e.target.closest(".steps-trail .bub");
      if (!b || (e.relatedTarget && b.contains(e.relatedTarget))) return;
      var i = Array.prototype.indexOf.call(b.parentNode.children, b);
      bubTick(i);
      bubSay(b.getAttribute("data-say"));
    }, true);

    var idx = 0, busy = false, cleanupTimer = null, bounceTimer = null;
    var prevBtn = null, nextBtn = null, dots = [];

    var CHEV_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var CHEV_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function buildNav() {
      if (!nav || nav.childNodes.length) return;
      prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "deck-btn deck-prev";
      prevBtn.setAttribute("aria-label", "Previous card");
      prevBtn.innerHTML = CHEV_L;
      nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "deck-btn deck-next";
      nextBtn.setAttribute("aria-label", "Next card");
      nextBtn.innerHTML = CHEV_R;
      var dotsBox = document.createElement("div");
      dotsBox.className = "deck-dots";
      stops.forEach(function (stop, i) {
        var isIntro = i < introCount;
        var dot = document.createElement("button");
        dot.type = "button";
        dot.className = "deck-dot";
        dot.setAttribute("aria-label",
          (isIntro ? "Hello card " + (i + 1) + " of " + introCount
                   : "Mission " + (i - introCount + 1) + " of " + (stops.length - introCount)));
        dot.addEventListener("click", function () { jump(i); });
        dotsBox.appendChild(dot);
        dots.push(dot);
      });
      prevBtn.addEventListener("click", function () { go(-1); });
      nextBtn.addEventListener("click", function () { go(1); });
      nav.appendChild(prevBtn);
      nav.appendChild(dotsBox);
      nav.appendChild(nextBtn);
    }

    function renderNav() {
      dots.forEach(function (dot, i) {
        if (i === idx) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      if (prevBtn) prevBtn.disabled = idx === 0;
      if (nextBtn) nextBtn.disabled = idx === stops.length - 1;
      if (hint) hint.hidden = idx !== 0;   // the swipe hint is a first-card thing
    }

    function bounce(dir) {
      if (busy || calm.matches) return;
      var card = stops[idx];
      card.style.transition = "";
      card.style.transform = "";      // let go of any drag pose first
      var cls = dir > 0 ? "bounce-next" : "bounce-prev";
      card.classList.remove("bounce-next", "bounce-prev");
      void card.offsetWidth;
      card.classList.add(cls);
      clearTimeout(bounceTimer);
      bounceTimer = setTimeout(function () { card.classList.remove(cls); }, 500);
    }

    function flipTo(to, dir) {
      busy = true;
      var out = stops[idx], inn = stops[to];
      var fast = calm.matches;
      var tOut = fast ? "none" : "transform .5s cubic-bezier(.3,1.25,.4,1), opacity .4s ease";
      var tIn = fast ? "none" : "transform .55s cubic-bezier(.25,1.35,.4,1), opacity .46s ease .06s";
      // the old card flips away — from wherever the finger left it
      out.style.transition = tOut;
      out.style.transform = dir > 0 ? "rotateY(-108deg) translateZ(-40px)" : "rotateY(108deg) translateZ(-40px)";
      out.style.opacity = "0";
      out.style.zIndex = "1";
      // the new card starts edge-on, then flips upright into place
      inn.classList.remove("is-hidden");
      inn.setAttribute("aria-hidden", "false");
      inn.style.transition = "none";
      inn.style.transform = dir > 0 ? "rotateY(104deg)" : "rotateY(-104deg)";
      inn.style.opacity = "0";
      inn.style.zIndex = "2";
      void inn.offsetWidth;            // commit the start pose…
      inn.style.transition = tIn;      // …then glide to the resting pose
      inn.style.transform = "";
      inn.style.opacity = "";
      idx = to;
      renderNav();
      clearTimeout(cleanupTimer);
      cleanupTimer = setTimeout(function () {
        out.style.cssText = "";
        inn.style.cssText = "";
        out.classList.add("is-hidden");
        out.setAttribute("aria-hidden", "true");
        busy = false;
        // the page may have scrolled on while this flip ran (a fast flick
        // crosses several cards) — keep flipping until the deck catches up
        if (mq.matches && wantIdx !== null && wantIdx !== idx) {
          flipTo(wantIdx, wantIdx > idx ? 1 : -1);
        }
      }, fast ? 60 : 650);
    }

    function go(dir) {
      if (busy) return;
      var to = idx + dir;
      if (to < 0 || to >= stops.length) { bounce(dir); return; }
      pop(dir > 0);
      flipTo(to, dir);
      glideToCard(to);
    }

    function jump(to) {
      if (busy || to === idx) return;
      if (to < 0 || to >= stops.length) return;
      pop(to > idx);
      flipTo(to, to > idx ? 1 : -1);
      glideToCard(to);
    }

    // --- swipe (pointer events cover touch and mouse drags alike) ---
    var drag = null;
    trail.addEventListener("pointerdown", function (e) {
      if (!mq.matches || busy) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // never steal taps from links and buttons: capturing the pointer here
      // retargets the click to the trail, so on touch screens the link the
      // finger tapped never fires at all
      if (e.target.closest && e.target.closest("a, button")) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, moved: false };
      try { trail.setPointerCapture(e.pointerId); } catch (err) { /* keep going */ }
    });
    trail.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) drag.moved = true;
        else if (Math.abs(dy) > 12) { drag = null; return; }  // a scroll, let it go
        else return;
      }
      drag.dx = Math.max(-140, Math.min(140, dx));
      var card = stops[idx];
      card.style.transition = "none";
      card.style.transform = "translateX(" + (drag.dx * 0.38).toFixed(1) + "px) rotateY(" + (drag.dx * 0.09).toFixed(1) + "deg)";
    });
    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = drag.dx, moved = drag.moved;
      drag = null;
      if (!moved) return;
      var card = stops[idx];
      if (!cancelled && Math.abs(dx) > 46) {
        go(dx < 0 ? 1 : -1);            // hand the drag pose to the flip
      } else {
        card.style.transition = "transform .3s cubic-bezier(.3,1.4,.4,1)";
        card.style.transform = "";      // spring back home
      }
    }
    trail.addEventListener("pointerup", function (e) { endDrag(e, false); });
    trail.addEventListener("pointercancel", function (e) { endDrag(e, true); });

    // --- sideways trackpad scroll counts as a swipe; vertical stays page scroll ---
    var wheelAcc = 0, wheelTimer = null, wheelCool = 0;
    trail.addEventListener("wheel", function (e) {
      if (!mq.matches || busy) return;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) + 4) return;
      e.preventDefault();
      var now = Date.now();
      if (now < wheelCool) return;
      wheelAcc += e.deltaX;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { wheelAcc = 0; }, 220);
      if (Math.abs(wheelAcc) > 60) {
        var dir = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0;
        wheelCool = now + 700;
        go(dir);
      }
    }, { passive: false });

    // --- the scroll lock -----------------------------------------------------
    // CSS pins the stage (.deck-pin grows one step of scroll per card, the
    // stage sticks to the screen); this half maps scroll position to cards.
    // Reading it from the page — not hijacking wheel/touch events — means
    // momentum flicks, keyboard PgDn, scrollbar drags and screen readers all
    // flip the deck the same way, and there is nothing to un-jam.
    var pin = stage.parentElement;
    var syncing = null;               // a glide-to-card scroll is in flight
    var wantIdx = null;               // the card the scroll position asks for
    var scrollTick = false;
    var STEP_SVH = 65;                // scroll travel per card, in screenfuls

    function pinRun() {               // scrollable pixels inside the pin
      return Math.max(0, pin.offsetHeight - window.innerHeight);
    }
    function readScroll() {
      if (!mq.matches || !pinRun()) return;
      var r = pin.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, -r.top / pinRun()));
      var target = Math.round(p * (stops.length - 1));
      if (syncing) {                  // hold still while our own glide lands
        if (target === syncing.target || Math.abs(window.scrollY - syncing.lastY) < 2) {
          syncing = null;
        } else {
          syncing.lastY = window.scrollY;
          return;
        }
      }
      wantIdx = target;
      if (busy || target === idx) return;
      flipTo(target, target > idx ? 1 : -1);   // silent — scrolling must not chirp
    }
    window.addEventListener("scroll", function () {
      if (!mq.matches || scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(function () { scrollTick = false; readScroll(); });
    }, { passive: true });

    // flip a card by hand (swipe, arrow, dot, story button) and bring the
    // page along, so the scroll position always matches the card on screen.
    // While pinned the stage fills the screen, so the catch-up scroll is
    // invisible and can snap; only pulling the stage up onto the screen
    // (it was still peeking at the page bottom) glides, as the visible
    // "locks to the whole screen" moment.
    function glideToCard(to) {
      if (!mq.matches || !pinRun()) return;
      var pinTop = pin.getBoundingClientRect().top;
      var pinned = Math.abs(pinTop) < 2;
      var y = Math.max(0, pinTop + window.scrollY + (to / (stops.length - 1)) * pinRun());
      syncing = { target: to, lastY: window.scrollY };
      try {
        window.scrollTo({
          top: y,
          behavior: (calm.matches || pinned) ? "instant" : "smooth"
        });
      } catch (err) {
        window.scrollTo(0, y);        // old browsers have no smooth anyway
      }
      syncing.lastY = window.scrollY;
    }

    // --- the story's buttons ---
    // "YES! I'm in!" on the third hello card runs straight into mission 1
    $$("#missions .intro-cta").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        var m1 = stops[introCount];
        if (!m1) return;
        e.preventDefault();               // the anchor is the no-JS fallback
        if (mq.matches) {
          jump(introCount);
        } else {
          m1.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" });
          m1.classList.remove("pop");
          void m1.offsetWidth;
          m1.classList.add("pop");
          setTimeout(function () { m1.classList.remove("pop"); }, 1000);
        }
      });
    });

    // "Start the Challenge!" rewinds to the ranger girl's welcome and puts
    // the full-screen player right at the top of the screen
    // The page grows while it scrolls (lazy pictures above the player wake
    // up and push it down), so keep easing the player to the top until it
    // truly lands — and give up the moment the user scrolls for themselves.
    var landTimer = null;
    function landStage() {
      clearInterval(landTimer);
      var t0 = Date.now();
      landTimer = setInterval(function () {
        if (!mq.matches || Date.now() - t0 > 2500) { clearInterval(landTimer); return; }
        if (Math.abs(stage.getBoundingClientRect().top) < 4) { clearInterval(landTimer); return; }
        stage.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
      }, 150);
    }
    ["pointerdown", "wheel", "touchstart", "keydown"].forEach(function (evt) {
      window.addEventListener(evt, function () {
        clearInterval(landTimer);
        // the user took over: drop any pending glide so the deck follows
        // the scroll position again from the very next event
        syncing = null;
        wantIdx = null;
      }, { passive: true, capture: true });
    });
    function rewind() {
      syncing = null;
      wantIdx = null;
      if (idx === 0) { renderNav(); return; }
      if (busy) {                        // mid-flip: snap straight home
        clearTimeout(cleanupTimer);
        busy = false;
        stops.forEach(function (stop, i) {
          stop.style.cssText = "";
          stop.classList.toggle("is-hidden", i !== 0);
          stop.setAttribute("aria-hidden", i === 0 ? "false" : "true");
        });
        idx = 0;
        renderNav();
      } else {
        flipTo(0, -1);
      }
    }
    var startBtn = $(".btn-play");
    if (startBtn) startBtn.addEventListener("click", function (e) {
      if (!mq.matches) return;           // desktop: the plain anchor jump is right
      e.preventDefault();
      rewind();
      // the stage is sticky: once pinned, scrollIntoView would see it
      // already "in view" and no-op, and the scroll lock would then snap
      // the deck straight back to the last card. Glide to the top of the
      // pin instead — that is where the welcome card lives.
      glideToCard(0);
      landStage();
    });

    // the last card's "Join the Team!" / "or log your win" links land on the
    // form with a warm glow so young rangers see exactly where to type
    $$("#missions .join-cta, #missions .cta-alt").forEach(function (a) {
      a.addEventListener("click", function () {
        var card = $(".form-card");
        if (!card) return;
        card.classList.remove("form-pulse");
        void card.offsetWidth;
        card.classList.add("form-pulse");
        setTimeout(function () { card.classList.remove("form-pulse"); }, 2400);
      });
    });

    // --- switch the layout when the viewport crosses the phone breakpoint ---
    function enter() {
      buildNav();
      if (nav) nav.hidden = false;
      if (pin) pin.style.setProperty("--deck-run", ((stops.length - 1) * STEP_SVH) + "svh");
      trail.setAttribute("role", "region");
      trail.setAttribute("aria-roledescription", "carousel");
      trail.setAttribute("aria-label", "How to play — the ranger hello and the five missions");
      stops.forEach(function (stop, i) {
        stop.classList.toggle("is-hidden", i !== idx);
        stop.setAttribute("aria-hidden", i === idx ? "false" : "true");
        stop.style.cssText = "";
      });
      renderNav();
      // arriving mid-page (a refresh that restores the scroll): show the
      // card the scroll position asks for, not whichever was open last
      requestAnimationFrame(readScroll);
      // a deep link to a mission (#mission-1) opens the deck right there
      var hit = -1;
      stops.forEach(function (stop, i) {
        if (stop.id && "#" + stop.id === location.hash) hit = i;
      });
      if (hit > 0 && hit !== idx) {
        setTimeout(function () {
          if (busy) return;
          pop(true);
          flipTo(hit, 1);
          glideToCard(hit);
        }, 350);
      }
    }
    function leave() {
      clearTimeout(cleanupTimer);
      busy = false;
      syncing = null;
      wantIdx = null;
      if (pin) pin.style.removeProperty("--deck-run");
      if (nav) nav.hidden = true;
      trail.removeAttribute("role");
      trail.removeAttribute("aria-roledescription");
      trail.removeAttribute("aria-label");
      stops.forEach(function (stop) {
        stop.classList.remove("is-hidden", "bounce-next", "bounce-prev");
        stop.removeAttribute("aria-hidden");
        stop.style.cssText = "";
      });
    }
    function apply() { if (mq.matches) enter(); else leave(); }
    if (mq.addEventListener) mq.addEventListener("change", apply);
    else if (mq.addListener) mq.addListener(apply);   // old Safari
    apply();
  }
  missionDeck();



  // --- Read-aloud narration for early readers ---
  // Every question, prompt and message is voiced by a recorded,
  // child-friendly narrator (mp3 clips under /audio/narration/, cached
  // by the service worker on first use so they work offline too). The
  // browser's built-in speech is only a live fallback for a missing or
  // unplayable clip. The background tune ducks politely under both,
  // and the family's choice persists in localStorage ("eco-narrate").
  var narr = (function () {
    var DIR = "/audio/narration/";
    var synth = (typeof window !== "undefined" && window.speechSynthesis) || null;
    var tts = !!synth && typeof SpeechSynthesisUtterance !== "undefined";
    var voice = null;
    var buttons = [];
    var audioEl = null;

    function ensureAudio() {
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.preload = "auto";
        window.EcoNarr = { el: audioEl };   // tiny hook for debugging
      }
      return audioEl;
    }

    function pickVoice() {
      if (!synth) return null;
      var vs = synth.getVoices() || [];
      var best = null, bestScore = -1e9;
      // prefer the genuinely natural voices: Google's, Siri's and the
      // "Natural / Premium"-marked ones; keep the old robotic SAPI and
      // eSpeak-style voices out of the running entirely.
      var PREFER = [
        /google us english/i, /google uk english female/i, /google .*english/i,
        /aria|jenny|emma|libby|sonia|ava|allison|michelle/i,
        /samantha|karen|moira|tessa|serena/i,
        /natural|premium|enhanced|neural/i,
        /female/i, /^en[-_]/i, /english/i
      ];
      var AVOID = /david|mark|george|alex|fred|bruce|ralph|albert|bad news|bells|bubbles|cello|organ|pipe|zarvox|trinoid|whisper|espeak|pico|compact/i;
      for (var i = 0; i < vs.length; i++) {
        var v = vs[i];
        var s = (v.lang || "").toLowerCase().indexOf("en") === 0 ? 0 : -1000;
        for (var p = 0; p < PREFER.length; p++) {
          if (PREFER[p].test(v.name)) { s += 100 - p; break; }
        }
        if (AVOID.test(v.name)) s -= 200;
        if (s > bestScore) { bestScore = s; best = v; }
      }
      voice = best || vs[0] || null;
      return voice;
    }
    if (tts) {
      pickVoice();
      if (typeof synth.onvoiceschanged !== "undefined") {
        synth.onvoiceschanged = pickVoice;
      }
    }

    function enabled() {
      try { return localStorage.getItem("eco-narrate") !== "off"; } catch (e) { return true; }
    }
    function duck(on) {
      try {
        var t = window.EcoTune;
        if (t && typeof t.duckForSpeech === "function") t.duckForSpeech(on);
      } catch (e) {}
    }
    function settle() { duck(false); }

    function stopAudio() {
      if (!audioEl) return;
      audioEl.onended = audioEl.onerror = null;
      try { audioEl.pause(); } catch (e) {}
    }
    function stopTTS() {
      try { if (synth) synth.cancel(); } catch (e) {}
    }

    function speakTTS(text) {
      if (!tts || !enabled() || !text) return;
      try {
        stopTTS();
        var clean = String(text).replace(/[★⭐🔥]/g, "").replace(/\s+/g, " ").trim();
        if (!clean) return;
        var u = new SpeechSynthesisUtterance(clean);
        u.lang = "en-US";
        u.rate = 0.95;    // a touch slower for little ears
        u.pitch = 1.18;   // brighter, kid-like
        if (!voice) pickVoice();
        if (voice) u.voice = voice;
        u.onend = settle;
        u.onerror = settle;
        duck(true);
        synth.speak(u);
      } catch (e) {}
    }

    // Warm the service worker cache for clips we are about to need.
    // Plain GET, never a range request, so the SW fills its runtime
    // cache and the clips keep working offline afterwards. On a very
    // first visit the worker may still be installing while these
    // fetches fly past it, so rerun them once it is in control.
    function preload(ids) {
      var run = function () {
        (ids || []).forEach(function (id) {
          try { fetch(DIR + id + ".mp3").catch(function () {}); } catch (e) {}
        });
      };
      run();
      try {
        if (!navigator.serviceWorker.controller && navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready.then(function () {
            if (navigator.serviceWorker.controller) run();
          }).catch(function () {});
        }
      } catch (e) {}
    }

    // A say() that fires before the visitor's first tap (the quiz's first
    // question, the park intro) is blocked by autoplay rules and would be
    // lost forever. Keep it, with the section it belongs to, and speak it
    // on the first real gesture — but only when that gesture happens
    // outside the section (a tap on a bin brings its own voice) and the
    // section is actually on screen, so nothing ever speaks out of context.
    var pendingSay = null;
    var gestureHooked = false;
    function hookFirstGesture() {
      if (gestureHooked) return;
      gestureHooked = true;
      function fire(e) {
        document.removeEventListener("pointerdown", fire, true);
        document.removeEventListener("keydown", fire, true);
        var p = pendingSay;
        pendingSay = null;
        if (!p || !p.zone || !enabled()) return;
        var r = p.zone.getBoundingClientRect();
        var inView = r.top < window.innerHeight && r.bottom > 0;
        var inside = e.target && e.target.nodeType === 1 && p.zone.contains(e.target);
        if (inView && !inside) say(p.id, p.text, p.zone);
      }
      document.addEventListener("pointerdown", fire, true);
      document.addEventListener("keydown", fire, true);
    }

    function say(id, text, zone) {
      if (!enabled() || (!id && !text) || document.hidden) return;
      stopAudio();
      stopTTS();
      if (id) {
        var el = ensureAudio();
        el.onended = settle;
        el.onerror = function () {
          el.onerror = el.onended = null;
          speakTTS(text);   // clip missing or unplayable → built-in voice
        };
        el.src = DIR + id + ".mp3";
        duck(true);
        var p = el.play();
        if (p && p.catch) p.catch(function (err) {
          settle();        // blocked before a first tap: stay quiet for now
          if (zone && err && err.name === "NotAllowedError") {
            pendingSay = { id: id, text: text, zone: zone };
            hookFirstGesture();
          }
        });
        return;
      }
      speakTTS(text);
    }

    function paint(btn) {
      var on = enabled();
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = on ? "🔊 Read Aloud" : "🔇 Read Aloud";
    }
    function bindToggle(btn) {
      if (!btn) return;
      buttons.push(btn);
      paint(btn);
      btn.addEventListener("click", function () {
        var on = !enabled();
        try { localStorage.setItem("eco-narrate", on ? "on" : "off"); } catch (e) {}
        buttons.forEach(paint);
        if (on) say("nar-on", "Read aloud is on! Let's play, Eco Ranger!");
        else { stopAudio(); stopTTS(); settle(); }
      });
    }
    return { say: say, speak: speakTTS, bindToggle: bindToggle, preload: preload, enabled: enabled, supported: tts };
  })();

  // --- "Which Bin?" Mini-Quiz (diverse Eco Rangers cast + board game questions) ---
  function initWhichBinQuiz() {
    var root = $("#quiz-app");
    if (!root) return;

    var QUESTIONS = [
      {
        art: "🍌",
        name: "Banana Peel",
        hostName: "Kito asks",
        hostImg: "/img/char-kito.webp",
        q: "Hmm… this banana peel decomposes easily in nature. Which bin turns it into plant food?",
        bin: "green",
        okImg: "/img/char-scraps.webp",
        okTitle: "Woohoo! The Snack Squad cheers!",
        okText: "Kito & The Snack Squad say: Banana peels rot quickly and become rich compost for gardens!",
        badImg: "/img/char-kito.webp",
        badText: "Kito nudges: Banana peels break down naturally—feed them to the Green Compost Bin!"
      },
      {
        art: "🧴",
        name: "Plastic Bottle",
        hostName: "Binny asks",
        hostImg: "/img/char-binny.webp",
        q: "Ooh, a plastic bottle! It's tough to decompose—which bin recycles it into new things?",
        bin: "blue",
        okImg: "/img/mascot-thumbs.webp",
        okTitle: "Thumbs up! Binny & Ranger Kid cheer!",
        okText: "Plastic bottles go straight into the Blue Bin so they can be recycled instead of littering parks!",
        badImg: "/img/char-binny.webp",
        badText: "Binny waves: I'm ALWAYS hungry for plastic bottles—drop me in the Blue Bin!"
      },
      {
        art: "🍾",
        name: "Broken Glass Bottle",
        hostName: "Zuri asks",
        hostImg: "/img/char-zuri.webp",
        q: "Careful, Ranger! Where does sharp broken glass go to keep Sunnybrook Park safe?",
        bin: "grey",
        okImg: "/img/char-trash.webp",
        okTitle: "Safe! The Trash Busters salute you!",
        okText: "Zuri & The Trash Busters say: Broken glass goes carefully in the Grey Bin so nobody gets hurt!",
        badImg: "/img/char-zuri.webp",
        badText: "Zuri reminds you: Broken glass is tricky and sharp—keep it safe in the Grey Bin!"
      },
      {
        art: "🥚",
        name: "Crushed Eggshell",
        hostName: "The Snack Squad asks",
        hostImg: "/img/char-scraps.webp",
        q: "Eggshells come from living things and enrich garden soil. Which bin is their home?",
        bin: "green",
        okImg: "/img/mascot-thumbs.webp",
        okTitle: "Crack-tastic! Ranger Kid gives two thumbs up!",
        okText: "The Snack Squad loves eggshells—they add healthy minerals to compost in the Green Bin!",
        badImg: "/img/char-scraps.webp",
        badText: "The Snack Squad says: Eggshells come from nature and belong in the Green Compost Bin!"
      },
      {
        art: "🥤",
        name: "Sticky Food Wrapper & Cup",
        hostName: "The Trash Busters ask",
        hostImg: "/img/char-trash.webp",
        q: "Sticky wrappers and greasy cups can't be recycled or composted. Where do they go?",
        bin: "grey",
        okImg: "/img/char-zuri.webp",
        okTitle: "Spot on! Zuri & The Trash Busters cheer!",
        okText: "Keeping sticky wrappers in the Grey Bin protects clean plastic and paper from getting ruined!",
        badImg: "/img/char-trash.webp",
        badText: "The Trash Busters say: Sticky wrappers spoil recycling—put them in the Grey Bin!"
      },
      {
        art: "📦",
        name: "Clean Cardboard Box",
        hostName: "Ranger Kid asks",
        hostImg: "/img/mascot-look.webp",
        q: "Final round! Clean cardboard can be reused or recycled. Which bin takes it?",
        bin: "blue",
        okImg: "/img/char-binny.webp",
        okTitle: "Awesome! Binny & Ranger Kid celebrate!",
        okText: "Clean cardboard goes in the Blue Bin—or becomes your very own Day 1 Eco Ranger bin!",
        badImg: "/img/mascot-look.webp",
        badText: "Ranger Kid says: Clean paper and cardboard are recyclable—pop them in the Blue Bin!"
      }
    ];

    var idx = 0;
    var score = 0;
    var results = [];
    var locked = false;

    var pipsEl = $("#quiz-pips");
    var progEl = $("#quiz-progress");
    var scoreEl = $("#quiz-score");
    var hostImgEl = $("#quiz-host-avatar");
    var hostNameEl = $("#quiz-host-name");
    var artEl = $("#quiz-item-art");
    var nameEl = $("#quiz-item-name");
    var qEl = $("#quiz-question");
    var bins = $$(".quiz-bin", root);
    var fbEl = $("#quiz-feedback");
    var fbImg = $("#quiz-fb-avatar");
    var fbTitle = $("#quiz-fb-title");
    var fbText = $("#quiz-fb-text");
    var nextBtn = $("#quiz-next");
    var stageEl = $("#quiz-stage");
    var doneEl = $("#quiz-done");
    var starsEl = $("#quiz-done-stars");
    var doneTitle = $("#quiz-done-title");
    var doneCopy = $("#quiz-done-copy");
    var replayBtn = $("#quiz-replay");
    narr.bindToggle($("#quiz-nar-btn"));

    function playChime(ok) {
      try {
        var ctx = chimeContext();
        if (!ctx) return;
        var now = ctx.currentTime;
        var freqs = ok ? [523.25, 659.25, 783.99] : [280, 220];
        freqs.forEach(function (f, i) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = ok ? "triangle" : "sine";
          osc.frequency.setValueAtTime(f, now + i * 0.08);
          gain.gain.setValueAtTime(0.08, now + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.08);
          osc.stop(now + i * 0.08 + 0.2);
        });
      } catch (e) {}
    }

    function renderPips() {
      pipsEl.innerHTML = QUESTIONS.map(function (_, i) {
        var cls = "quiz-pip";
        if (results[i] === true) cls += " ok";
        else if (results[i] === false) cls += " bad";
        else if (i === idx) cls += " current";
        return '<span class="' + cls + '"></span>';
      }).join("");
    }

    function renderQuestion() {
      locked = false;
      var item = QUESTIONS[idx];
      stageEl.hidden = false;
      doneEl.hidden = true;
      fbEl.hidden = true;
      fbEl.classList.remove("ok", "bad");
      fbImg.classList.remove("celebrate", "nudge");
      hostImgEl.src = item.hostImg;
      hostImgEl.alt = item.hostName;
      hostNameEl.textContent = item.hostName;
      artEl.textContent = item.art;
      nameEl.textContent = item.name;
      qEl.textContent = item.q;
      progEl.textContent = "Question " + (idx + 1) + " / " + QUESTIONS.length;
      scoreEl.textContent = "★ " + score + " pts";
      nextBtn.textContent = idx === QUESTIONS.length - 1 ? "See My Score! ★" : "Next Item ▶";
      bins.forEach(function (b) {
        b.disabled = false;
        b.classList.remove("is-dim", "is-right", "is-wrong");
      });
      renderPips();
      narr.preload(["quiz-q" + (idx + 1), "quiz-ok" + (idx + 1), "quiz-bad" + (idx + 1)]);
      narr.say("quiz-q" + (idx + 1), item.hostName + ". " + item.name + ". " + item.q, root);
    }

    bins.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (locked) return;
        locked = true;
        var chosen = btn.getAttribute("data-bin");
        var item = QUESTIONS[idx];
        var isRight = chosen === item.bin;
        results[idx] = isRight;
        if (isRight) score += 1;
        scoreEl.textContent = "★ " + score + " pts";

        bins.forEach(function (b) {
          b.disabled = true;
          var binKey = b.getAttribute("data-bin");
          if (binKey === item.bin) b.classList.add("is-right");
          else if (b === btn && !isRight) b.classList.add("is-wrong");
          else b.classList.add("is-dim");
        });

        fbImg.src = isRight ? item.okImg : item.badImg;
        fbImg.classList.remove("celebrate", "nudge");
        void fbImg.offsetWidth;
        fbImg.classList.add(isRight ? "celebrate" : "nudge");
        fbEl.classList.toggle("ok", isRight);
        fbEl.classList.toggle("bad", !isRight);
        fbTitle.textContent = isRight ? item.okTitle : "Not quite — let's check!";
        fbText.textContent = isRight ? item.okText : item.badText;
        fbEl.hidden = false;
        renderPips();
        narr.say(isRight ? "quiz-ok" + (idx + 1) : "quiz-bad" + (idx + 1), isRight ? item.okTitle + " " + item.okText : "Not quite! " + item.badText);
        playChime(isRight);
      });
    });

    nextBtn.addEventListener("click", function () {
      if (idx < QUESTIONS.length - 1) {
        idx += 1;
        renderQuestion();
      } else {
        stageEl.hidden = true;
        doneEl.hidden = false;
        var total = QUESTIONS.length;
        starsEl.textContent = score >= 5 ? "⭐⭐⭐" : (score >= 3 ? "⭐⭐" : "⭐");
        doneTitle.textContent = score === total ? "Perfect! Master Eco Ranger!" : (score >= 4 ? "Awesome Sorting!" : "Good Effort, Ranger!");
        doneCopy.textContent = "Zuri, Ranger Kid & Binny cheer: You sorted " + score + " out of " + total + " items!";
        narr.say("quiz-done-" + score, doneTitle.textContent + " " + doneCopy.textContent);
        if (score >= 4 && typeof burstConfetti === "function") burstConfetti(root);
      }
    });

    replayBtn.addEventListener("click", function () {
      idx = 0;
      score = 0;
      results = [];
      renderQuestion();
    });

    renderQuestion();
  }
  initWhichBinQuiz();


  // --- "Spot & Sort" Interactive Park Clean-Up (3 rounds + hints) ---
  function initParkCleanup() {
    var root = $("#park-app");
    if (!root) return;

    var ROUNDS = [
      {
        title: "Round 1 · Sunnybrook Park",
        bg: "/img/park-cleanup-bg.webp",
        intro: "Zuri says: 6 pieces of litter are hiding around Sunnybrook Park—tap one to start!",
        items: [
          { name: "Plastic Bottle", icon: "🧴", bin: "blue", flower: "🌸", left: "13%", top: "74%", rot: -8, depth: 1, mascot: "/img/char-binny.webp", hint: "Plastic bottles can be melted and recycled—check Binny's Blue Bin!", msg: "Binny cheers: Plastic bottle recycled—a pink flower bloomed!" },
          { name: "Banana Peel", icon: "🍌", bin: "green", flower: "🌻", left: "33%", top: "81%", rot: 6, depth: 1, mascot: "/img/char-scraps.webp", hint: "Food scraps like banana peels turn into plant food in the Green Bin!", msg: "The Snack Squad says: Compost power! A sunflower sprouted!" },
          { name: "Sticky Wrapper", icon: "🍬", bin: "grey", flower: "🌼", left: "51%", top: "58%", rot: -6, depth: 0.84, mascot: "/img/char-trash.webp", hint: "Sticky sweet wrappers can't be recycled or composted—use the Grey Bin!", msg: "Trash Busters salute: Wrapper safely binned—daisies bloomed!" },
          { name: "Cardboard Box", icon: "📦", bin: "blue", flower: "🌷", left: "69%", top: "67%", rot: 10, depth: 0.92, mascot: "/img/char-kito.webp", hint: "Clean paper and cardboard boxes belong in the Blue Recyclables Bin!", msg: "Kito cheers: Clean box recycled—a bright tulip popped up!" },
          { name: "Broken Glass", icon: "🍾", bin: "grey", flower: "🌺", left: "87%", top: "77%", rot: -10, depth: 1, mascot: "/img/char-zuri.webp", hint: "Sharp broken glass goes safely into the Grey General Waste Bin!", msg: "Zuri says: Park is safe now—a hibiscus bloomed!" },
          { name: "Newspaper", icon: "📰", bin: "blue", flower: "🌸", left: "22%", top: "39%", rot: 8, depth: 0.7, alpha: 0.9, mascot: "/img/char-binny.webp", hint: "Dry paper and newspapers are recycled in the Blue Bin!", msg: "Binny cheers: Newspaper recycled—a cherry blossom bloomed!" }
        ]
      },
      {
        title: "Round 2 · Riverbank Picnic",
        bg: "/img/park-cleanup-river.webp",
        intro: "Kito says: 7 sneakier pieces at the Riverbank Picnic—check the far grass too!",
        items: [
          { name: "Soda Can", icon: "🥫", bin: "blue", flower: "🪷", left: "11%", top: "73%", rot: 8, depth: 1, mascot: "/img/char-binny.webp", hint: "Metal cans are super recyclable—drop them in the Blue Bin!", msg: "Binny cheers: Aluminum can recycled—a lotus bloomed by the stream!" },
          { name: "Apple Core", icon: "🍎", bin: "green", flower: "🌼", left: "29%", top: "82%", rot: -6, depth: 1, mascot: "/img/char-scraps.webp", hint: "Fruit cores break down naturally into compost—try the Green Bin!", msg: "The Snack Squad cheers: Apple core composted—daisies popped up!" },
          { name: "Juice Pouch", icon: "🧃", bin: "grey", flower: "🌸", left: "45%", top: "63%", rot: 10, depth: 0.86, mascot: "/img/char-trash.webp", hint: "Mixed foil-and-plastic juice pouches belong in the Grey Bin!", msg: "Trash Busters salute: Juice pouch binned—a blossom appeared!" },
          { name: "Glass Jar", icon: "🫙", bin: "blue", flower: "🌻", left: "62%", top: "47%", rot: -8, depth: 0.74, alpha: 0.92, mascot: "/img/char-kito.webp", hint: "Glass jars and bottles get melted and reborn—Blue Bin, please!", msg: "Kito cheers: Jar recycled—a bright sunflower sprouted!" },
          { name: "Plastic Bag", icon: "🛍️", bin: "grey", flower: "🌷", left: "80%", top: "71%", rot: 6, depth: 0.95, mascot: "/img/char-zuri.webp", hint: "Thin, dirty plastic bags tangle recycling machines—use the Grey Bin!", msg: "Zuri cheers: Stream is safe—a tulip bloomed!" },
          { name: "Watermelon Rind", icon: "🍉", bin: "green", flower: "🌺", left: "19%", top: "52%", rot: -6, depth: 0.76, alpha: 0.92, mascot: "/img/char-scraps.webp", hint: "Fruit rinds rot into rich compost—feed them to the Green Bin!", msg: "The Snack Squad says: Rind composted—a hibiscus bloomed!" },
          { name: "Bread Crusts", icon: "🥖", bin: "green", flower: "🌸", left: "53%", top: "34%", rot: 8, depth: 0.7, alpha: 0.9, mascot: "/img/char-scraps.webp", hint: "Bread and crusts are food scraps—the Green Bin loves them!", msg: "The Snack Squad cheers: Crusts composted—blossoms everywhere!" }
        ]
      },
      {
        title: "Round 3 · Schoolyard Garden",
        bg: "/img/park-cleanup-school.webp",
        intro: "Ranger Kid says: Final round! 8 pieces in the Schoolyard Garden—some hide far away!",
        items: [
          { name: "Milk Jug", icon: "🥛", bin: "blue", flower: "🌻", left: "9%", top: "75%", rot: -8, depth: 1, mascot: "/img/char-binny.webp", hint: "Clean plastic jugs are recyclable—toss it in the Blue Bin!", msg: "Binny cheers: Milk jug recycled—a sunflower grew tall!" },
          { name: "Orange Peel", icon: "🍊", bin: "green", flower: "🌺", left: "26%", top: "66%", rot: 6, depth: 0.9, mascot: "/img/char-scraps.webp", hint: "Citrus peels feed the garden soil—put them in the Green Compost Bin!", msg: "The Snack Squad cheers: Garden soil is happy—a hibiscus bloomed!" },
          { name: "Chip Bag", icon: "🥨", bin: "grey", flower: "🌼", left: "42%", top: "57%", rot: -10, depth: 0.82, mascot: "/img/char-trash.webp", hint: "Foil-lined snack bags can't be recycled—use the Grey Bin!", msg: "Trash Busters salute: Chip bag cleared—daisies bloomed!" },
          { name: "Eggshell", icon: "🥚", bin: "green", flower: "🌷", left: "58%", top: "72%", rot: 8, depth: 0.95, mascot: "/img/char-scraps.webp", hint: "Eggshells add calcium to garden compost—pick the Green Bin!", msg: "The Snack Squad cheers: Eggshell composted—a tulip bloomed!" },
          { name: "Plastic Cup", icon: "🥤", bin: "blue", flower: "🌸", left: "76%", top: "62%", rot: -6, depth: 0.86, mascot: "/img/char-zuri.webp", hint: "Clean plastic cups can be recycled—choose the Blue Bin!", msg: "Zuri cheers: Schoolyard is spotless—a cherry blossom bloomed!" },
          { name: "Crumpled Paper", icon: "📄", bin: "blue", flower: "🌸", left: "16%", top: "37%", rot: 10, depth: 0.7, alpha: 0.9, mascot: "/img/char-kito.webp", hint: "Clean paper, even crumpled, is recyclable—Blue Bin!", msg: "Kito cheers: Paper recycled—blossoms popped up!" },
          { name: "Broken Ruler", icon: "📏", bin: "grey", flower: "🌼", left: "68%", top: "30%", rot: -8, depth: 0.72, alpha: 0.88, mascot: "/img/char-trash.webp", hint: "Mixed plastic school supplies can't be recycled—Grey Bin!", msg: "Trash Busters salute: Ruler binned—daisies bloomed!" },
          { name: "Teabag", icon: "🍵", bin: "green", flower: "🌺", left: "85%", top: "44%", rot: 12, depth: 0.76, alpha: 0.9, mascot: "/img/char-zuri.webp", hint: "Used teabags are plant food waiting to happen—Green Bin!", msg: "Zuri says: Garden tea break over—a hibiscus bloomed!" }
        ]
      }
    ];

    var spots = $$(".park-spot", root);
    var binBtns = $$(".park-bin-btn", root);
    var roundEl = $("#park-round");
    var bgEl = $("#park-bg");
    var countEl = $("#park-count");
    var msgImg = $("#park-mascot-img");
    var msgText = $("#park-msg-text");
    var promptEl = $("#park-dock-prompt");
    var resetBtn = $("#park-reset");
    var hintBtn = $("#park-hint-btn");
    var hintBox = $("#park-hint-box");
    var hintText = $("#park-hint-text");

    var roundIdx = 0;
    var activeIdx = null;
    var cleaned = 0;
    var totalCleaned = 0;   // across all three rounds
    var misses = 0;         // wrong bins across the whole game
    var streak = 0;         // correct sorts in a row
    var doneEl = $("#park-done");
    var doneStarsEl = $("#park-done-stars");
    var doneTitleEl = $("#park-done-title");
    var doneCopyEl = $("#park-done-copy");
    narr.bindToggle($("#park-nar-btn"));

    function chime(ok) {
      try {
        var ctx = chimeContext();
        if (!ctx) return;
        var now = ctx.currentTime;
        (ok ? [587.33, 783.99] : [260, 210]).forEach(function (f, i) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = ok ? "triangle" : "sine";
          o.frequency.setValueAtTime(f, now + i * 0.08);
          g.gain.setValueAtTime(0.08, now + i * 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.16);
          o.connect(g); g.connect(ctx.destination);
          o.start(now + i * 0.08); o.stop(now + i * 0.08 + 0.18);
        });
      } catch (e) {}
    }

    function loadRound(rIdx) {
      roundIdx = rIdx;
      var r = ROUNDS[roundIdx];
      cleaned = 0;
      activeIdx = null;
      roundEl.textContent = r.title;
      bgEl.src = r.bg;
      countEl.textContent = "0 / " + r.items.length + " Cleaned";
      msgImg.src = "/img/char-zuri.webp";
      msgText.textContent = r.intro;
      promptEl.textContent = "Step 1: Tap a litter item above to sort it!";
      resetBtn.hidden = true;
      hintBox.hidden = true;
      binBtns.forEach(function (x) { x.disabled = true; });
      spots.forEach(function (s, i) {
        var item = r.items[i];
        if (!item) { s.hidden = true; return; }   // extra spots when a round has fewer items
        s.hidden = false;
        s.disabled = false;
        s.classList.remove("is-clean", "is-picked");
        s.style.left = item.left;
        s.style.top = item.top;
        s.style.setProperty("--rot", (item.rot || 0) + "deg");
        s.style.setProperty("--depth", item.depth || 1);
        s.style.setProperty("--alpha", item.alpha || 0.94);
        s.setAttribute("aria-label", "Pick up " + item.name);
        s.querySelector(".spot-icon").textContent = item.icon;
      });
      var warm = ["r" + (rIdx + 1) + "-intro"];
      if (rIdx < ROUNDS.length - 1) warm.push("round-done");
      else warm.push("park-finale-3", "park-finale-2", "park-finale-1");
      r.items.forEach(function (it, k) {
        warm.push("r" + (rIdx + 1) + "-item" + k + "-ask");
        warm.push("r" + (rIdx + 1) + "-item" + k + "-msg");
      });
      narr.preload(warm);
      narr.say("r" + (rIdx + 1) + "-intro", r.title + ". " + r.intro, root);
    }

    spots.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.classList.contains("is-clean")) return;
        activeIdx = Number(btn.getAttribute("data-spot"));
        spots.forEach(function (s) { s.classList.remove("is-picked"); });
        btn.classList.add("is-picked");
        var item = ROUNDS[roundIdx].items[activeIdx];
        promptEl.textContent = "Step 2: Which bin takes the " + item.name + "?";
        binBtns.forEach(function (b) { b.disabled = false; });
        if (!hintBox.hidden) hintText.textContent = "Kito's Hint: " + item.hint;
        narr.say("r" + (roundIdx + 1) + "-item" + activeIdx + "-ask", "Which bin takes the " + item.name + "?");
      });
    });

    binBtns.forEach(function (b) {
      b.addEventListener("click", function () {
        if (activeIdx === null) return;
        var r = ROUNDS[roundIdx];
        var itemIdx = activeIdx;
        var item = r.items[activeIdx];
        var chosen = b.getAttribute("data-park-bin");
        if (chosen === item.bin) {
          var spotBtn = spots[activeIdx];
          spotBtn.classList.remove("is-picked");
          spotBtn.classList.add("is-clean");
          spotBtn.disabled = true;
          spotBtn.querySelector(".spot-icon").textContent = item.flower;
          cleaned += 1;
          totalCleaned += 1;
          streak += 1;
          countEl.textContent = cleaned + " / " + r.items.length + " Cleaned";
          msgImg.src = item.mascot;
          msgText.textContent = item.msg;
          if (streak > 0 && streak % 3 === 0) {
            msgImg.src = "/img/mascot-thumbs.webp";
            msgText.textContent = "🔥 " + streak + " in a row! Super sorting streak—keep going, Ranger!";
            if (typeof burstConfetti === "function") burstConfetti(root);
          }
          activeIdx = null;
          hintBox.hidden = true;
          binBtns.forEach(function (x) { x.disabled = true; });
          chime(true);
          narr.say(streak > 0 && streak % 3 === 0 ? "park-streak" : "r" + (roundIdx + 1) + "-item" + itemIdx + "-msg", msgText.textContent);

          if (cleaned === r.items.length) {
            var hasNext = roundIdx < ROUNDS.length - 1;
            promptEl.textContent = hasNext ? "Area spotless! Ready for the next location?" : "All 3 locations are spotless and blooming!";
            msgImg.src = "/img/mascot-thumbs.webp";
            msgText.textContent = hasNext
              ? "Hooray! You cleaned all " + r.items.length + " items here—every flower is blooming!"
              : "Hooray! You cleaned every last piece of litter—Sunnybrook is blooming everywhere!";
            resetBtn.textContent = hasNext ? "Next Round ▶" : "Play Again ↻";
            resetBtn.hidden = false;
            if (typeof burstConfetti === "function") burstConfetti(root);
            if (hasNext) narr.say("round-done", "Area spotless! Hooray! You cleaned every item here. Ready for the next location?");
            else showFinale();
          } else {
            promptEl.textContent = streak >= 3 ? "🔥 On fire! Tap another litter item in the scene!" : "Nice! Tap another litter item in the scene!";
          }
        } else {
          streak = 0;
          misses += 1;
          chime(false);
          msgImg.src = "/img/char-kito.webp";
          msgText.textContent = "Oops! Try another bin for the " + item.name + "—or tap Hint!";
          narr.say("r" + (roundIdx + 1) + "-item" + itemIdx + "-oops", msgText.textContent);
        }
      });
    });

    hintBtn.addEventListener("click", function () {
      var r = ROUNDS[roundIdx];
      if (activeIdx !== null) {
        hintText.textContent = "Kito's Hint: " + r.items[activeIdx].hint;
      } else {
        hintText.textContent = "Kito's Hint: Look closely at the grass, path, bushes, and far-away hills—litter hides everywhere. Tap one to pick it up!";
      }
      hintBox.hidden = !hintBox.hidden;
      if (!hintBox.hidden) narr.say(activeIdx !== null ? "r" + (roundIdx + 1) + "-item" + activeIdx + "-hint" : "park-hint-generic", hintText.textContent);
    });

    function showFinale() {
      if (!doneEl) return;
      var tier = misses <= 2 ? 3 : (misses <= 6 ? 2 : 1);
      var stars = tier === 3 ? "⭐⭐⭐" : (tier === 2 ? "⭐⭐" : "⭐");
      var title = tier === 3 ? "Perfect Park Hero!" : (tier === 2 ? "Super Park Ranger!" : "Park Cleanup Champion!");
      var total = ROUNDS.reduce(function (n, r) { return n + r.items.length; }, 0);
      var copy = "You cleaned all " + total + " pieces of litter across Sunnybrook Park, the Riverbank, and the Schoolyard" +
        (misses === 0 ? "—without a single wrong bin!" : " with just " + (misses === 1 ? "1 little oopsie" : misses + " little oopsies") + ". Great sorting!");
      doneStarsEl.textContent = stars;
      doneTitleEl.textContent = title;
      doneCopyEl.textContent = copy;
      doneEl.hidden = false;
      doneEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      narr.say("park-finale-" + tier, title + ". " + copy);
    }

    function resetGame() {
      totalCleaned = 0;
      misses = 0;
      streak = 0;
      if (doneEl) doneEl.hidden = true;
      loadRound(0);
    }

    resetBtn.addEventListener("click", function () {
      if (roundIdx < ROUNDS.length - 1) loadRound(roundIdx + 1);
      else resetGame();
    });
    var doneReplayBtn = $("#park-done-replay");
    if (doneReplayBtn) doneReplayBtn.addEventListener("click", resetGame);

    loadRound(0);
  }
  initParkCleanup();

  // --- Watch & Learn: click-to-play privacy-enhanced YouTube embeds ---
  $$(".watch-player").forEach(function (box) {
    box.addEventListener("click", function () {
      var id = box.getAttribute("data-yt");
      if (!id || box.querySelector("iframe")) return;
      var iframe = document.createElement("iframe");
      iframe.className = "watch-iframe";
      iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1&rel=0&playsinline=1&modestbranding=1";
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      iframe.title = box.getAttribute("data-title") || "Eco Rangers video";
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      iframe.allowFullscreen = true;
      box.innerHTML = "";
      box.appendChild(iframe);
    });
  });

  // ------------------------------------------------------------- go

})();
