/* Inner Table - UI: views, sheets, panels, chat sessions. */
(function () {
  "use strict";
  var S = window.IFS.schema;
  var MD = window.IFS.md;
  var ST = window.IFS.store;
  var T = window.IFS.templates;
  var LLM = window.IFS.llm;
  var IN = window.IFS.integrate;
  var G = window.IFS.graph;
  var V = window.IFS.voice;
  var Q = window.IFS.questions;
  var R = window.IFS.reference;
  var AUTH = window.IFS.auth;
  var SY = window.IFS.sync;
  var F = window.IFS.files;
  var P = window.IFS.portrait;
  var icon = window.IFS.icon;

  var $ = function (sel) { return document.querySelector(sel); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  function buzz(ms) {
    if (ST.state.settings.haptics && navigator.vibrate) { try { navigator.vibrate(ms || 8); } catch (e) {} }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add("hidden"); }, 2600);
  }

  /* ================= theme ================= */
  function applyTheme() {
    var t = ST.state.settings.theme;
    var dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }
  function setTheme(t) {
    ST.state.settings.theme = t;
    ST.save(); applyTheme(); buzz();
  }

  /* ================= sheet =================
     Closing animates for 210ms before the element is really hidden. A flow
     that closes one sheet and opens the next straight away would otherwise
     have the old timer hide the new sheet - so every open/close takes a
     ticket, and a stale timer does nothing. */
  var sheetSeq = 0;
  function openSheet(html) {
    sheetSeq++;
    $("#sheetBody").innerHTML = html;
    $("#sheetBody").scrollTop = 0;       // a new sheet starts at its top, not where the last one was left
    $("#sheetBackdrop").classList.remove("hidden");
    var sh = $("#sheet");
    sh.classList.remove("hidden", "closing");
    buzz();
  }
  function closeSheet() {
    var sh = $("#sheet");
    if (sh.classList.contains("hidden")) return;
    var mine = ++sheetSeq;
    sh.classList.add("closing");
    setTimeout(function () {
      if (sheetSeq !== mine) return; // a newer sheet took over
      sh.classList.add("hidden"); sh.classList.remove("closing");
      $("#sheetBackdrop").classList.add("hidden");
    }, 210);
  }

  /* ================= panel ================= */
  var panelOnClose = null;
  var panelSeq = 0;
  /* `faceHTML`, when given, sits to the left of the title - the profile uses
     it so a part keeps its face in the bar while its long page scrolls. */
  function openPanel(title, sub, bodyHTML, actionsHTML, onClose, faceHTML) {
    panelSeq++;
    var text = esc(title) + (sub ? "<small>" + esc(sub) + "</small>" : "");
    $("#panelTitle").classList.toggle("has-face", !!faceHTML);
    $("#panelTitle").innerHTML = faceHTML ? faceHTML + '<span class="pt-text">' + text + "</span>" : text;
    $("#panelBody").innerHTML = bodyHTML;
    $("#panelBody").scrollTop = 0;       // a new panel starts at its top, not where the last one was left
    $("#panelActions").innerHTML = actionsHTML || "";
    panelOnClose = onClose || null;
    var p = $("#panel");
    p.classList.remove("hidden", "closing");
    buzz();
  }
  function closePanel() {
    var p = $("#panel");
    if (p.classList.contains("hidden")) return;
    if (panelOnClose && panelOnClose() === false) return; // veto (confirm dialogs)
    var mine = ++panelSeq;
    p.classList.add("closing");
    setTimeout(function () {
      if (panelSeq !== mine) return; // a newer panel took over mid-animation
      p.classList.add("hidden"); p.classList.remove("closing"); $("#panelBody").innerHTML = "";
    }, 190);
  }

  /* ================= tabs / views ================= */
  var currentView = "parts";
  function showView(name) {
    currentView = name;
    closeProfileMenu();
    document.querySelectorAll(".tab").forEach(function (t) {
      var on = t.dataset.view === name;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".view").forEach(function (v) {
      v.classList.toggle("hidden", v.id !== "view-" + name);
    });
    // settings has no tab: the profile button is where it lives, so that is
    // what reads as "you are here" while it is open
    $("#profileBtn").classList.toggle("active", name === "settings");
    paintProfile();
    $("#fabNew").classList.toggle("hidden", name !== "parts");
    if (name === "map") renderMap(); else G.stop();
    if (name === "parts") renderParts();
    if (name === "table") window.IFS.ui.renderTable();
    if (name === "settings") renderSettings();
    buzz();
  }

  /* ================= profile menu =================
     The avatar in the top bar. Settings moved here off the tab bar - the tab
     bar is for the three places the work happens - along with the theme and
     the way out of the account. */
  function initialsOf(name) {
    var n = String(name || "").trim();
    if (!n) return "?";
    var words = n.split(/[\s._-]+/).filter(Boolean);
    var two = words.length > 1 ? words[0][0] + words[1][0] : n.slice(0, 2);
    return two.toUpperCase();
  }

  function paintProfile() {
    var who = AUTH.isLoggedIn() ? AUTH.getUsername() : "";
    $("#profileInitials").textContent = initialsOf(who);
  }

  function profileMenuHTML() {
    var who = AUTH.isLoggedIn() ? AUTH.getUsername() : "";
    var theme = ST.state.settings.theme;
    var themeBtn = function (val, ic, label) {
      return '<button data-theme-val="' + val + '"' + (theme === val ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" +
        icon(ic, 16) + "<span>" + label + "</span></button>";
    };
    return '<div class="pm-head"><span class="avatar large">' + esc(initialsOf(who)) + "</span>" +
      '<span class="pm-who"><b>' + esc(who || "Not signed in") + "</b>" +
      "<small>" + (who ? "Your parts follow you to every device" : "Sign in to reach your parts") + "</small></span></div>" +
      '<button class="pm-item" role="menuitem" data-menu="settings">' + icon("settings") + "<span>Settings</span>" + icon("chevron", 16) + "</button>" +
      '<button class="pm-item" role="menuitem" data-menu="sessions">' + icon("chat") + "<span>Past sessions</span>" + icon("chevron", 16) + "</button>" +
      '<button class="pm-item" role="menuitem" data-menu="learn">' + icon("info") + "<span>How this works</span>" + icon("chevron", 16) + "</button>" +
      '<div class="pm-label">Theme</div>' +
      '<div class="pm-theme" role="group" aria-label="Theme">' +
      themeBtn("light", "sun", "Light") + themeBtn("dark", "moon", "Dark") + themeBtn("auto", "monitor", "Auto") +
      "</div>" +
      (who
        ? '<button class="pm-item danger" role="menuitem" data-menu="signout">' + icon("logout") + "<span>Sign out</span></button>"
        : '<button class="pm-item" role="menuitem" data-menu="signin">' + icon("user") + "<span>Sign in</span></button>");
  }

  function openProfileMenu() {
    var m = $("#profileMenu");
    m.innerHTML = profileMenuHTML();
    m.classList.remove("hidden");
    $("#profileScrim").classList.remove("hidden");
    $("#profileBtn").setAttribute("aria-expanded", "true");
    buzz();
    var first = m.querySelector(".pm-item");
    if (first) first.focus({ preventScroll: true });
  }

  function closeProfileMenu() {
    var m = $("#profileMenu");
    if (!m || m.classList.contains("hidden")) return;
    m.classList.add("hidden");
    $("#profileScrim").classList.add("hidden");
    $("#profileBtn").setAttribute("aria-expanded", "false");
  }

  function onProfileMenuClick(e) {
    var tb = e.target.closest("[data-theme-val]");
    if (tb) {
      setTheme(tb.dataset.themeVal);
      $("#profileMenu").innerHTML = profileMenuHTML();
      if (currentView === "settings") renderSettings();
      return;
    }
    var it = e.target.closest("[data-menu]");
    if (!it) return;
    var what = it.dataset.menu;
    closeProfileMenu();
    if (what === "settings") showView("settings");
    if (what === "learn") window.IFS.ui.learnSheet();
    if (what === "sessions") openPastSessions();
    if (what === "signin") showLogin();
    if (what === "signout") signOut();
  }

  function signOut() {
    AUTH.logout();
    SY.reset();
    // parts live in the account; signing out closes them under their own key
    // and returns to the sign-in gate, leaving nothing of the account on
    // screen. Another person can now sign in here and reach only their own.
    ST.switchOwner(null);
    requireLogin();
    paintProfile();
    toast("Signed out - sign in to reach your parts again");
  }

  /* ================= parts list ================= */
  /* `p` is the part the ring belongs to - its picture, when it has one,
     sits inside the ring in place of the initial. */
  function ringSVG(score, p) {
    var r = 24, c = 2 * Math.PI * r;
    var off = c * (1 - score);
    return '<div class="ring"><svg width="54" height="54" viewBox="0 0 54 54">' +
      '<circle class="ring-bg" cx="27" cy="27" r="' + r + '" fill="none" stroke-width="3"/>' +
      '<circle class="ring-fg" cx="27" cy="27" r="' + r + '" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="' + c + '" stroke-dashoffset="' + off + '"/>' +
      '</svg><span class="ring-initial' + P.cls(p) + '">' + P.face(p) + "</span></div>";
  }

  function daysSince(iso) {
    if (!iso) return 9999;
    var t = Date.parse(iso);
    return isNaN(t) ? 9999 : (Date.now() - t) / 86400000;
  }

  /* markBackup only on a real success - otherwise a cancelled share would
     silence the "back up your parts" reminder without a backup existing. */
  function doExportBackup() {
    exportText(ST.exportAll(), "inner-table-backup-" + S.todayISO() + ".json",
      showTextToCopy,
      function () { ST.markBackup(); renderParts(); });
  }

  /* ================= add to home screen =================
     Android and desktop hand us a beforeinstallprompt event we can fire on
     demand. iOS Safari fires nothing and exposes no API, so there the only
     honest thing is to say where the Share-sheet item lives. */
  var deferredInstall = null;

  function isStandalone() {
    return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  }
  var isIOS = F.isIOS;
  function installHint() {
    if (deferredInstall) return "opens like an app and works offline";
    if (isIOS()) return "tap Share, then <b>Add to Home Screen</b>";
    return "use your browser menu &rarr; <b>Install</b>";
  }
  function doInstall() {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function (c) {
      if (c.outcome === "accepted") deferredInstall = null;
      renderParts();
    });
  }
  function watchInstall() {
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferredInstall = e;
      renderBanners();
    });
    window.addEventListener("appinstalled", function () {
      deferredInstall = null;
      renderBanners();
      toast("Inner Table is on your home screen");
    });
  }

  /* ================= coach cues =================
     The reference library holds the explanations that make this framework
     legible, and it opens only if someone taps the ⓘ - which means it is
     there when a person is already comfortable and absent when they are not.
     These are the same explanations, one paragraph each, placed at the moment
     the confusion actually happens. They run for an account's first day only,
     each fires once, and every one offers the full page behind it. */
  function coachPending(id) {
    var s = ST.state.settings;
    if (!s.coachOn) return null;
    if (s.taught && s.taught[id]) return null;
    return R.coach(id);
  }

  function markTaught(id) {
    var s = ST.state.settings;
    s.taught = s.taught || {};
    if (s.taught[id]) return;
    s.taught[id] = true;
    // nothing left to teach: stop checking on every render, and never revive
    var done = R.COACH.every(function (c) { return s.taught[c.id]; });
    if (done) s.coachOn = false;
    ST.save();
  }

  function coachHTML(id) {
    var c = coachPending(id);
    if (!c) return "";
    return '<div class="coach">' +
      '<button class="coach-x" data-coach-dismiss aria-label="Dismiss">&#10005;</button>' +
      '<div class="coach-title serif">' + esc(c.title) + "</div>" +
      '<div class="coach-text">' + esc(c.text) + "</div>" +
      '<button class="coach-more" data-coach-learn="' + esc(c.learn) + '">Read more &rsaquo;</button>' +
      "</div>";
  }

  /* Put a cue in a container if one is due, and wire its two exits. Both of
     them count as taught: a cue that has been read and closed has done its
     job, and one that sent someone to the full page has more than done it. */
  function mountCoach(el, id) {
    if (!el) return false;
    var html = coachHTML(id);
    el.innerHTML = html;
    if (!html) return false;
    var clear = function () { el.innerHTML = ""; markTaught(id); };
    el.querySelector("[data-coach-dismiss]").addEventListener("click", function () {
      clear(); buzz();
    });
    el.querySelector("[data-coach-learn]").addEventListener("click", function (e) {
      var page = e.currentTarget.dataset.coachLearn;
      clear(); buzz();
      window.IFS.ui.learnPage(page);
    });
    return true;
  }

  function renderCoach(sel, id) { return mountCoach($(sel), id); }

  /* ================= the daily check-in =================
     The app opened onto a library of finished profiles, which gives a
     returning person nothing to do and no reason to come back. This is the
     loop: one question, one part that has gone quiet, and a way in. Once a
     day, and never during the first run - a new account has not had time to
     leave anything alone yet, and is being taught instead. */
  function ritualDue() {
    var s = ST.state.settings;
    if (s.coachOn) return false;
    if (s.ritualDay === S.todayISO()) return false;
    // an unfinished session is the better invitation, and its banner is
    // already sitting directly below this one
    var d = ST.state.draft;
    if (d && d.messages && d.messages.length) return false;
    return ST.listParts().length > 0;
  }

  function dismissRitual() {
    ST.state.settings.ritualDay = S.todayISO();
    ST.save();
  }

  /* How long a part has been left alone, in the roughest unit that is still
     true - "quiet for 6 weeks" lands where "quiet for 43 days" reads as a
     number to feel bad about. */
  function quietLabel(p) {
    var last = S.lastSessionISO(p);
    if (!last) return "not yet interviewed";
    var d = S.daysBetween(last, S.todayISO());
    if (d <= 0) return "you sat with it today";
    if (d === 1) return "quiet since yesterday";
    if (d < 14) return "quiet for " + d + " days";
    if (d < 60) return "quiet for " + Math.round(d / 7) + " weeks";
    return "quiet for months";
  }

  function renderRitual() {
    var el = $("#ritual");
    if (!el) return;
    if (!ritualDue()) { el.innerHTML = ""; return; }
    var today = S.todayISO();
    var p = S.quietestPart(ST.listParts(), today);
    if (!p) { el.innerHTML = ""; return; }

    el.innerHTML =
      '<section class="ritual">' +
      '<div class="ritual-copy">' +
      '<span class="kicker">' + icon("spark", 15) + " Daily check-in</span>" +
      '<h2 class="ritual-q serif">' + esc(R.ritualPrompt(today)) + "</h2>" +
      '<div class="ritual-part">' +
      '<span class="rt-i' + P.cls(p) + '">' + P.face(p) + "</span>" +
      '<span class="rt-main"><b>' + esc(p.name) + "</b>" +
      '<span class="rt-sub">' + esc(quietLabel(p)) + "</span></span></div>" +
      '<div class="ritual-cta">' +
      '<button class="btn btn-primary" id="rtGo">Check in ' + icon("arrow", 18) + "</button>" +
      '<button class="btn btn-soft" id="rtNotice">Just notice it</button>' +
      '<button class="btn btn-ghost" id="rtOther">Someone else</button>' +
      "</div></div>" +
      '<div class="orbit-art" aria-hidden="true"><i class="orbit o1"></i><i class="orbit o2"></i><i class="orb b1"></i><i class="orb b2"></i><i class="orb b3"></i></div>' +
      '<button class="coach-x" id="rtSkip" aria-label="Not today">&#10005;</button>' +
      "</section>";

    bind("#rtSkip", function () { dismissRitual(); renderParts(); buzz(); });
    bind("#rtGo", function () {
      dismissRitual(); renderParts(); buzz(12);
      startSession("checkin", [p.slug]);
    });
    bind("#rtNotice", function () {
      dismissRitual(); renderParts(); buzz();
      window.IFS.ui.practice.notice(p.slug);
    });
    bind("#rtOther", function () {
      dismissRitual(); renderParts(); buzz();
      pickPart("Who would you like to sit with?", function (slug) {
        startSession("checkin", [slug]);
      });
    });
  }

  function renderBanners() {
    var el = $("#partsBanner");
    if (!el) return;
    var html = "";
    var d = ST.state.draft;
    var s = ST.state.settings;
    if (d && d.messages && d.messages.length) {
      html +=
        '<div class="banner"><span class="bn-icon">' + icon("chat") + '</span><span class="bn-main"><b>Unfinished ' + esc((d.title || "session").toLowerCase()) + "</b>" +
        '<span class="bn-sub">from ' + esc(d.updated || "recently") + " &middot; pick up where you left off</span></span>" +
        '<button class="btn btn-primary" id="bnResume">Resume</button>' +
        '<button class="btn btn-ghost" id="bnDiscard" aria-label="Discard draft">&#10005;</button></div>';
    } else if (!isStandalone() && (deferredInstall || isIOS()) && daysSince(s.installSnooze) >= 30) {
      html +=
        '<div class="banner quiet"><span class="bn-icon">' + icon("download") + '</span><span class="bn-main"><b>Add to your home screen</b>' +
        '<span class="bn-sub">' + installHint() + "</span></span>" +
        (deferredInstall ? '<button class="btn btn-soft" id="bnInstall">Install</button>' : "") +
        '<button class="btn btn-ghost" id="bnInstallNo" aria-label="Not now">&#10005;</button></div>';
    } else if (ST.listParts().length && daysSince(s.lastBackup) >= 21 && daysSince(s.backupSnooze) >= 14) {
      html +=
        '<div class="banner quiet"><span class="bn-icon">' + icon("database") + '</span><span class="bn-main"><b>Back up your parts</b>' +
        '<span class="bn-sub">' + (s.lastBackup ? "last backup " + esc(s.lastBackup) : "never backed up") + " &middot; browsers can clear site data</span></span>" +
        '<button class="btn btn-soft" id="bnBackup">Export</button>' +
        '<button class="btn btn-ghost" id="bnSnooze" aria-label="Remind me later">&#10005;</button></div>';
    }
    el.innerHTML = html;
    bind("#bnResume", resumeDraft);
    bind("#bnDiscard", function () {
      openSheet('<h2 class="sheet-title serif">Discard the draft?</h2><p class="dim">The unfinished conversation will be gone. Resuming instead keeps everything.</p>' +
        '<button class="btn btn-danger btn-big" id="bnDelYes">Discard it</button><button class="btn btn-ghost btn-big" id="bnDelNo">Keep it</button>');
      bind("#bnDelYes", function () { ST.clearDraft(); closeSheet(); renderParts(); toast("Draft discarded"); });
      bind("#bnDelNo", closeSheet);
    });
    bind("#bnBackup", doExportBackup);
    bind("#bnSnooze", function () { s.backupSnooze = S.todayISO(); ST.save(); renderParts(); });
    bind("#bnInstall", doInstall);
    bind("#bnInstallNo", function () { s.installSnooze = S.todayISO(); ST.save(); renderParts(); });
  }

  /* The page opens on a person, not a list: today's date, a greeting for
     the hour, and the one line of permission the whole app runs on. */
  function partsHeadHTML() {
    var now = new Date();
    var h = now.getHours();
    var part = h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
    var who = AUTH.isLoggedIn() ? AUTH.getUsername() : "";
    var date = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    return '<p class="eyebrow">' + esc(date) + "</p>" +
      '<h1 class="serif">' + esc(part) + (who ? ", " + esc(who) : "") + ".</h1>" +
      '<p class="subtitle">Take a moment to notice what is present today.</p>' +
      '<div class="quick-row">' +
      '<button class="btn btn-soft quick" id="qNotice">' + icon("leaf", 16) + " Notice a part</button>" +
      '<button class="btn btn-soft quick" id="qGround">' + icon("anchor", 16) + " Ground me</button></div>";
  }

  /* What IFS counts about a part: how the person last felt toward it, and
     how often they have sat with it. */
  function towardHTML(p) {
    var t = S.towardPart(p);
    var tone = t.feel ? S.feelTone(t.feel) : null;
    return '<span class="pc-feel ' + (tone === 1 ? "tone-self" : tone === -1 ? "tone-reactive" : "tone-mid") + '">' +
      (t.feel ? "you: " + esc(t.feel) : "how you feel toward it: not noted yet") + "</span>" +
      (t.times ? '<span class="pc-times">sat with ' + t.times + "&times;</span>" : "");
  }

  function partCardHTML(p, today) {
    var rd = S.readiness(p);
    var pct = Math.round(S.coverageScore(p) * 100);
    var last = p.sessions.length ? p.sessions[p.sessions.length - 1] : null;
    var note = p.positive_intent || (last ? "last session " + last.date : "Not yet interviewed - its story is still to come.");
    // a part left alone long enough to have gone quiet says so, so the
    // library reads as a system with a pulse rather than a set of files
    var lastISO = S.lastSessionISO(p);
    var quiet = lastISO && S.daysBetween(lastISO, today) >= 14;
    return '<article class="part-card t-' + esc(p.type) + (quiet ? " is-quiet" : "") + '" data-slug="' + esc(p.slug) + '" tabindex="0" role="button" aria-label="Open ' + esc(p.name) + '">' +
      '<div class="pc-top">' +
      '<span class="pc-avatar' + P.cls(p) + '">' + P.face(p) + "</span>" +
      '<span class="badge ' + esc(p.type) + '">' + esc(p.type) + "</span>" +
      (rd.ready ? '<span class="pc-ready" title="can speak for itself - at the table, or reacting to material">' + icon("check", 13) + "can speak</span>" : "") +
      "</div>" +
      '<h3 class="serif">' + esc(p.name) + "</h3>" +
      '<p class="pc-note">' + esc(note) + "</p>" +
      '<div class="pc-rel">' + towardHTML(p) + "</div>" +
      '<div class="pc-foot"><span class="readydot' + (rd.ready ? " ready" : "") + '"></span>' +
      '<span class="pc-when">' + esc(quietLabel(p)) + ' &middot; <span class="pc-depth">profile ' + pct + "%</span></span>" +
      icon("chevron", 16) + "</div>" +
      "</article>";
  }

  function renderParts() {
    $("#partsHead").innerHTML = partsHeadHTML();
    renderCoach("#partsCoach", "parts");
    renderRitual();
    renderBanners();
    var parts = ST.listParts();
    var today = S.todayISO();
    var list = $("#partsList");
    $("#partsEmpty").classList.toggle("hidden", parts.length > 0);
    var n = parts.length;
    $("#partsSection").innerHTML = n
      ? '<div class="section-head"><div><h2 class="serif">Your inner system</h2>' +
        "<p>" + (n === 1 ? "One part is" : n + " parts are") + " getting to know you.</p></div>" +
        '<button class="text-btn" id="psStart">Start something ' + icon("arrow", 16) + "</button></div>"
      : "";
    bind("#psStart", newSessionSheet);
    bind("#qNotice", function () { window.IFS.ui.practice.notice(); });
    bind("#qGround", groundAlone);
    var lb = $("#partsLookback");
    if (lb) {
      lb.innerHTML = n ? window.IFS.ui.practice.lookBackCard() : "";
      bind("#lbOpen", window.IFS.ui.practice.openLookBack);
    }
    list.innerHTML = n
      ? parts.map(function (p) { return partCardHTML(p, today); }).join("") +
        '<button class="add-part-card" id="addPartCard"><span class="apc-i">' + icon("plus") + "</span>" +
        '<b class="serif">Meet a new part</b><small>Upload, interview, or create by hand</small></button>'
      : "";
    list.querySelectorAll(".part-card").forEach(function (card) {
      card.addEventListener("click", function () { openProfile(card.dataset.slug); });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openProfile(card.dataset.slug); }
      });
    });
    bind("#addPartCard", addPartSheet);
  }

  function addPartSheet() {
    openSheet(
      '<h2 class="sheet-title serif">Meet a new part</h2>' +
      '<p class="dim">However it arrives is fine &mdash; you can deepen it later.</p>' +
      menuItem("", "Upload or paste", "one .md file, a whole parts folder, or raw notes", "ap-import") +
      menuItem("", "From a table meeting", "parts that showed up at a meeting · a .md file or pasted text", "ap-meeting") +
      menuItem("", "Meet it in an interview", "guided intake · 10-20 min", "ap-intake") +
      menuItem("", "Create by hand", "just a name is enough to start", "ap-create")
    );
    bind("#ap-import", function () { closeSheet(); setTimeout(importSheet, 220); });
    bind("#ap-meeting", function () { closeSheet(); setTimeout(function () { window.IFS.ui.meetingImport.open(); }, 220); });
    bind("#ap-intake", function () { closeSheet(); startSession("intake", []); });
    bind("#ap-create", function () { createPartSheet(""); });
  }

  /* ================= profile ================= */
  function tagList(items) {
    if (!items || !items.length) return '<div class="prose none">unknown</div>';
    return '<div class="taglist">' + items.map(function (i) { return "<span>" + esc(i) + "</span>"; }).join("") + "</div>";
  }
  function prose(v) {
    return v ? '<div class="prose">' + esc(v) + "</div>" : '<div class="prose none">unknown</div>';
  }

  /* Quick-editable fields: label + how the edit sheet should treat them. */
  var PROFILE_FIELDS = {
    positive_intent: { kind: "prose", label: "Positive intent", hint: "What is this part trying to protect you from, or move you toward?" },
    unburdened_vision: { kind: "prose", label: "If it no longer had this role", hint: "What would it rather do, if it trusted things were safe?" },
    emotions: { kind: "list", label: "Emotions" },
    fears: { kind: "list", label: "Fears" },
    hopes_goals: { kind: "list", label: "Hopes & goals" },
    behaviors: { kind: "list", label: "Behaviors" },
    wants_needs: { kind: "list", label: "Wants & needs" }
  };

  function editCard(title, bodyHTML, editKey) {
    return '<div class="card"><h3>' + esc(title) +
      '<button class="cardedit" data-edit="' + esc(editKey) + '" aria-label="Edit ' + esc(title) + '">&#9998;</button></h3>' +
      bodyHTML + "</div>";
  }

  function openProfile(slug) {
    var p = ST.getPart(slug);
    if (!p) return;
    var rd = S.readiness(p);
    var facts = [];
    if (p.age) facts.push("<b>age</b> " + esc(p.age));
    if (p.location) facts.push("<b>lives</b> " + esc(p.location));
    if (p.trust_in_self && p.trust_in_self !== "unknown") facts.push("<b>trust in Self</b> " + esc(p.trust_in_self));

    var covHTML = S.CATEGORIES.map(function (c) {
      var st = p.coverage[c];
      return '<div class="covitem cov-' + st + '" data-cov="' + c + '" title="' + st + ' - tap to ask these questions"><i></i>' + esc(S.CATEGORY_LABELS[c]) + "</div>";
    }).join("");

    // one obvious next move, rather than a wall of equal buttons
    var next = Q.nextCategory(p);
    var others = ST.listParts().filter(function (x) { return x.slug !== p.slug; });
    var unconnected = others.length && !(p.relationships || []).length;
    var nextCTA = next
      ? '<button class="btn btn-primary btn-big" id="pfAsk">Ask ' + esc(p.name) + " about " + esc(S.CATEGORY_LABELS[next].toLowerCase()) + "</button>"
      : (unconnected ? '<button class="btn btn-primary btn-big" id="pfLink">Connect ' + esc(p.name) + " to another part</button>" : "");

    /* A part it has only ever rated at the table belongs in this list too:
       "we have not named what this is, but I know how I feel about them" is
       a relationship, and leaving it out would hide what a round recorded. */
    var relSlugs = [], relSeen = {};
    (p.relationships || []).concat(p.feelings || []).forEach(function (r) {
      if (!relSeen[r.part]) { relSeen[r.part] = 1; relSlugs.push(r.part); }
    });
    var relHTML = relSlugs.length
      ? relSlugs.map(function (slug) {
          var r = (p.relationships || []).filter(function (x) { return x.part === slug; })[0];
          var f = S.getFeeling(p, slug);
          var other = ST.getPart(slug);
          // an edge naming a part that isn't here can't be drawn on the map -
          // say so rather than showing a bare slug that looks like a name
          return '<div class="sessionrow"><span class="sr-mode">' +
            esc(r ? r.type.replace(/-/g, " ") : "not named yet") + "</span><span>" +
            (other ? '<span class="mini-ava' + P.cls(other) + '">' + P.face(other) + "</span>" : "") +
            esc(other ? other.name : slug) +
            (other ? "" : ' <span class="dim">— not in your library yet</span>') +
            (r && r.notes ? ' <span class="dim">' + esc(r.notes) + "</span>" : "") +
            (f ? ' <span class="dim">feels ' + esc(S.feelingLabel(f.rating).toLowerCase()) +
                 (f.rounds > 1 ? " after " + f.rounds + " rounds" : "") + "</span>" : "") +
            "</span></div>";
        }).join("")
      : '<div class="prose none">' + (others.length
          ? "no mapped relationships yet - use Connect to another part below"
          : "no mapped relationships yet - they appear once you have a second part") + "</div>";

    var sessHTML = p.sessions.length
      ? p.sessions.slice().reverse().map(function (s) {
          return '<div class="sessionrow"><span class="sr-date">' + esc(s.date) + '</span><span class="sr-mode">' + esc(s.mode === "notice" ? "noticed" : s.mode) + "</span><span>" +
            esc(s.note || "") + (s.feel ? ' <span class="dim">&middot; you felt ' + esc(s.feel) + "</span>" : "") + "</span></div>";
        }).join("")
      : '<div class="prose none">no sessions logged</div>';

    var narrHTML = S.NARRATIVE_SECTIONS.filter(function (sec) { return sec.key !== "session_notes"; })
      .map(function (sec) {
        return editCard(sec.title, prose(p.narrative[sec.key]), "narr:" + sec.key);
      }).join("");

    var body =
      '<div class="profile">' +
      '<div class="profile-hero t-' + esc(p.type) + '">' +
      /* The portrait is the way to the picture: tap it. With none yet it is
         the same initial circle as ever, with a camera on it saying so. */
      '<button class="portrait" id="pfPicture" aria-label="' + (P.has(p) ? "Change" : "Add") + " the picture of " + esc(p.name) + '">' +
      '<span class="avatar' + P.cls(p) + '">' + P.face(p, "Picture of " + p.name) + "</span>" +
      '<span class="portrait-cam" aria-hidden="true">' + icon("camera", 15) + "</span></button>" +
      '<h1 class="serif">' + esc(p.name) + "</h1>" +
      '<div class="sub"><span class="badge ' + esc(p.type) + '">' + esc(p.type) + "</span></div>" +
      // what it looks like, in words, belongs beside what it looks like in a picture
      (p.appearance ? '<p class="hero-look">' + esc(p.appearance) + "</p>" : "") +
      '<div class="chips">' + facts.map(function (f) { return '<span class="chip">' + f + "</span>"; }).join("") +
      '<button class="chip chip-btn" id="pfAbout">&#9998; edit details</button>' +
      (P.has(p) ? "" : '<button class="chip chip-btn" id="pfAddPic">' + icon("camera", 13) + " add a picture</button>") +
      "</div></div>" +
      '<div class="card toward-card"><h3>You and ' + esc(p.name) + "</h3>" +
      '<div class="pc-rel">' + towardHTML(p) + "</div>" +
      '<p class="dim" style="margin:8px 0 10px">' + (rd.ready
        ? "&#10003; It can speak for itself &mdash; at the table, or reacting to material."
        : esc(S.unlockHint(p).text)) + "</p>" +
      '<button class="btn btn-soft" id="pfNotice">' + icon("leaf", 15) + " Notice it now</button></div>" +
      editCard("Positive intent", prose(p.positive_intent), "positive_intent") +
      '<div class="card"><h3>Coverage <span class="covhint">tap one to ask its questions</span></h3><div class="covgrid">' + covHTML + "</div></div>" +
      editCard("Fears", tagList(p.fears), "fears") +
      editCard("Hopes & goals", tagList(p.hopes_goals), "hopes_goals") +
      editCard("Behaviors", tagList(p.behaviors), "behaviors") +
      editCard("Wants & needs", tagList(p.wants_needs), "wants_needs") +
      editCard("Emotions", tagList(p.emotions), "emotions") +
      editCard("If it no longer had this role", prose(p.unburdened_vision), "unburdened_vision") +
      '<div class="card"><h3>Relationships</h3>' + relHTML + "</div>" +
      narrHTML +
      editCard("Session notes", prose(p.narrative.session_notes), "narr:session_notes") +
      '<div class="card"><h3>Session log</h3>' + sessHTML + "</div>" +
      '<div class="profile-cta">' +
      nextCTA +
      '<button class="btn btn-soft btn-big" id="pfCheckin">Check in with ' + esc(p.name) + "</button>" +
      (others.length ? '<button class="btn btn-soft btn-big" id="pfConnect">Connect to another part</button>' : "") +
      (others.length ? '<button class="btn btn-soft btn-big" id="pfMerge">Merge with a duplicate</button>' : "") +
      '<button class="btn btn-soft btn-big" id="pfEmbody">' + esc(p.name) + " reacts to something</button>" +
      '<button class="btn btn-soft btn-big" id="pfExport">Export profile (.md)</button>' +
      '<button class="btn btn-soft btn-big" id="pfEdit">Edit raw markdown</button>' +
      '<button class="btn btn-danger btn-big" id="pfDelete">Delete this part</button>' +
      "</div></div>" +
      // the + from the Parts tab, here too, with every door already pointed at this part
      '<button class="fab fab-panel" id="pfPlus" aria-label="Start something with ' + esc(p.name) + '"><span class="fab-plus">+</span></button>';

    var tw = S.towardPart(p);
    openPanel(p.name, p.type + (tw.times ? " · sat with " + tw.times + "×" : ""), body, "", null,
      '<span class="pt-face' + P.cls(p) + '">' + P.face(p) + "</span>");

    // pencil on each card -> simple edit sheet; edits save straight into the
    // stored profile, which is exactly what exports and prompts read
    document.querySelectorAll("#panelBody .cardedit").forEach(function (btn) {
      btn.addEventListener("click", function () { editFieldSheet(p.slug, btn.dataset.edit); });
    });
    $("#pfAbout").addEventListener("click", function () { aboutSheet(p.slug); });
    // pictures: the portrait itself, and (while there is none) the chip beside "edit details"
    ["#pfPicture", "#pfAddPic"].forEach(function (sel) {
      bind(sel, function () { window.IFS.ui.pictureSheet(p.slug, function () { openProfile(p.slug); }); });
    });

    // coverage: tap a category to work through its questions
    document.querySelectorAll("#panelBody .covitem").forEach(function (el) {
      el.addEventListener("click", function () {
        var c = el.dataset.cov;
        if (p.coverage[c] === "declined") {
          openSheet('<h2 class="sheet-title serif">' + esc(S.CATEGORY_LABELS[c]) + " was declined</h2>" +
            '<p class="dim">' + esc(p.name) + " chose not to go here. Reopen it only if the part brings it up.</p>" +
            '<button class="btn btn-soft btn-big" id="cvReopen">' + esc(p.name) + " brought it up — reopen</button>" +
            '<button class="btn btn-ghost btn-big" id="cvKeep">Leave it closed</button>');
          bind("#cvReopen", function () { closeSheet(); askCategory(p.slug, c); });
          bind("#cvKeep", closeSheet);
          return;
        }
        buzz();
        askCategory(p.slug, c);
      });
    });

    bind("#pfAsk", function () { askCategory(p.slug, next); });
    bind("#pfLink", function () { connectPart(p.slug); });
    bind("#pfConnect", function () { connectPart(p.slug); });
    bind("#pfMerge", function () { mergePartSheet(p.slug); });
    $("#pfCheckin").addEventListener("click", function () { startSession("checkin", [p.slug]); });
    bind("#pfEmbody", function () {
      if (S.readiness(p).ready) askMaterial("embody", [p.slug]);
      else notReadySheet([p.slug]);
    });
    bind("#pfNotice", function () { window.IFS.ui.practice.notice(p.slug); });
    bind("#pfPlus", function () { partSessionSheet(p.slug); });
    $("#pfExport").addEventListener("click", function () { exportPartMd(p); });
    $("#pfEdit").addEventListener("click", function () { editRaw(p.slug); });
    $("#pfDelete").addEventListener("click", function () {
      openSheet(
        '<h2 class="sheet-title serif">Delete ' + esc(p.name) + "?</h2>" +
        '<p class="dim">This removes the profile and its relationship edges ' +
        (AUTH.isLoggedIn()
          ? "from your account &mdash; every device you are signed in on, not just this one"
          : "from this device") +
        '. Export it first if you want to keep it.</p>' +
        '<button class="btn btn-danger btn-big" id="delYes">Delete forever</button>' +
        '<button class="btn btn-ghost btn-big" id="delNo">Keep it</button>'
      );
      $("#delYes").addEventListener("click", function () {
        ST.deletePart(p.slug); closeSheet(); closePanel(); renderParts(); toast(p.name + " deleted");
      });
      $("#delNo").addEventListener("click", closeSheet);
    });
  }

  /* One-field edit sheet: prose fields get a textarea, list fields get
     one-item-per-line. Saving updates the stored profile immediately - the
     exported .md, raw editor, and session prompts all read the same data. */
  function editFieldSheet(slug, key) {
    var p = ST.getPart(slug);
    if (!p) return;
    var isNarr = key.indexOf("narr:") === 0;
    var def, current;
    if (isNarr) {
      var nk = key.slice(5);
      var sec = S.NARRATIVE_SECTIONS.filter(function (x) { return x.key === nk; })[0];
      if (!sec) return;
      def = { kind: "prose", label: sec.title };
      current = p.narrative[nk] || "";
    } else {
      def = PROFILE_FIELDS[key];
      if (!def) return;
      current = p[key];
    }
    var value = def.kind === "list" ? (current || []).join("\n") : (current || "");
    openSheet(
      '<h2 class="sheet-title serif">' + esc(def.label) + "</h2>" +
      '<p class="dim">' + (def.kind === "list"
        ? "One per line - clearing a line removes it."
        : esc(def.hint || "Write it the way the part would recognize it.")) +
      " Saving updates " + esc(p.name) + "'s profile right away.</p>" +
      '<textarea id="efBox" style="min-height:' + (def.kind === "list" ? "120" : "150") + 'px">' + esc(value) + "</textarea>" +
      '<div style="height:12px"></div>' +
      '<button class="btn btn-primary btn-big" id="efSave">Save</button>'
    );
    $("#efSave").addEventListener("click", function () {
      var v = $("#efBox").value;
      if (isNarr) p.narrative[key.slice(5)] = v.trim();
      else if (def.kind === "list") p[key] = v.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      else p[key] = v.trim();
      ST.upsertPart(p);
      closeSheet(); buzz(10);
      openProfile(slug);
      toast("Saved to " + p.name + "'s profile");
    });
  }

  /* The hero facts: type, felt age, body location, appearance, origin,
     trust in Self - all in one sheet. */
  function aboutSheet(slug) {
    var p = ST.getPart(slug);
    if (!p) return;
    openSheet(
      '<h2 class="sheet-title serif">About ' + esc(p.name) + "</h2>" +
      '<label class="fieldlabel">Type</label>' +
      '<div class="seg" id="abType">' +
      S.PART_TYPES.map(function (t) { return segBtn(t, t.charAt(0).toUpperCase() + t.slice(1), p.type); }).join("") +
      "</div>" +
      '<label class="fieldlabel">Felt age</label>' +
      '<input id="abAge" autocomplete="off" placeholder="about 7, teenage, ageless..." value="' + esc(p.age) + '">' +
      '<label class="fieldlabel">Where it lives in or around the body</label>' +
      '<input id="abLoc" autocomplete="off" placeholder="chest, behind the eyes..." value="' + esc(p.location) + '">' +
      '<label class="fieldlabel">What it looks like</label>' +
      '<input id="abApp" autocomplete="off" placeholder="a color, a figure, a shape..." value="' + esc(p.appearance) + '">' +
      '<label class="fieldlabel">Origin (headline only)</label>' +
      '<input id="abOrigin" autocomplete="off" placeholder="when and why it first showed up" value="' + esc(p.origin) + '">' +
      '<label class="fieldlabel">Trust in Self</label>' +
      '<div class="seg" id="abTrust">' +
      S.TRUST_LEVELS.map(function (t) { return segBtn(t, t, p.trust_in_self); }).join("") +
      "</div>" +
      '<div style="height:14px"></div>' +
      '<button class="btn btn-primary btn-big" id="abSave">Save</button>'
    );
    ["#abType", "#abTrust"].forEach(function (sel) {
      $(sel).addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        document.querySelectorAll(sel + " button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); buzz();
      });
    });
    $("#abSave").addEventListener("click", function () {
      p.type = ($("#abType button.on") || { dataset: { val: p.type } }).dataset.val;
      p.trust_in_self = ($("#abTrust button.on") || { dataset: { val: p.trust_in_self } }).dataset.val;
      p.age = $("#abAge").value.trim();
      p.location = $("#abLoc").value.trim();
      p.appearance = $("#abApp").value.trim();
      p.origin = $("#abOrigin").value.trim();
      ST.upsertPart(p);
      closeSheet(); buzz(10);
      openProfile(slug);
      toast("Saved to " + p.name + "'s profile");
    });
  }

  /* Getting text off the device, in the order of what actually works.

     An installed PWA on iOS ignores <a download> entirely, and the old code
     called it, then reported success either way - so "export" looked like it
     had worked while producing nothing. It also declared the file as
     text/markdown, which iOS will not accept in a share sheet.

     So: share sheet first (text/plain, which iOS accepts, with the .md name
     preserved), then a real download, then the clipboard, and if all three
     fail, put the text on screen to select by hand. Every branch reports what
     truly happened. */
  function exportText(text, filename, onFallback, onSuccess) {
    var done = function (msg) { toast(msg); if (onSuccess) onSuccess(); };
    var blob = new Blob([text], { type: "text/plain" });
    var file = null;
    try { file = new File([blob], filename, { type: "text/plain" }); } catch (e) {}

    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file] }).then(function () {
        done("Shared - keep it private");
      }, function (err) {
        // AbortError is the person tapping Cancel: not a failure, say nothing
        if (!err || err.name !== "AbortError") tryDownload(text, filename, blob, onFallback, done);
      });
      return;
    }
    tryDownload(text, filename, blob, onFallback, done);
  }

  function tryDownload(text, filename, blob, onFallback, done) {
    // a standalone PWA is exactly where <a download> silently does nothing
    var standalone = window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    if (!standalone && downloadBlob(blob, filename)) {
      done("Downloaded " + filename + " - keep it private");
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        done("Copied to the clipboard - paste it somewhere safe");
      }, function () { if (onFallback) onFallback(text, filename); });
      return;
    }
    if (onFallback) onFallback(text, filename);
  }

  /* Last resort: the text on screen, selectable, with nothing between the
     person and their own data. */
  function showTextToCopy(text, filename) {
    openPanel(filename, "select all, then copy",
      '<div class="profile">' +
      '<div class="readiness no">This device blocked both the share sheet and the download. ' +
      'The file is below &mdash; tap the box, select all, and copy.</div>' +
      '<textarea id="rawOut" readonly style="min-height:56vh;font:.8rem/1.5 ui-monospace,Consolas,monospace">' +
      esc(text) + "</textarea>" +
      '<div class="profile-cta"><button class="btn btn-primary btn-big" id="rawCopy">Copy it for me</button></div></div>');
    $("#rawOut").addEventListener("focus", function () { this.select(); });
    $("#rawCopy").addEventListener("click", function () {
      var box = $("#rawOut");
      box.select(); box.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      toast(ok ? "Copied" : "Copy blocked - select the text and copy by hand");
    });
  }

  function exportPartMd(p) {
    exportText(MD.serialize(p), p.slug + ".md", showTextToCopy);
  }

  /* Returns whether the download was actually initiated. */
  function downloadBlob(blob, name) {
    try {
      var a = document.createElement("a");
      if (typeof a.download === "undefined") return false; // no download support
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
      return true;
    } catch (e) {
      return false;
    }
  }

  function editRaw(slug) {
    var p = ST.getPart(slug);
    var md = MD.serialize(p);
    openPanel("Edit " + p.name, "raw parts/" + p.slug + ".md",
      '<div class="profile"><textarea id="rawMd" style="min-height:60vh;font:.82rem/1.5 ui-monospace,Consolas,monospace">' + esc(md) + "</textarea>" +
      '<div class="profile-cta"><button class="btn btn-primary btn-big" id="rawSave">Validate &amp; save</button></div></div>');
    $("#rawSave").addEventListener("click", function () {
      try {
        var np = MD.parse($("#rawMd").value);
        /* The markdown is the profile in words and leaves the picture out, so
           what comes back from editing it has no picture of its own. It is
           the same part: the one it had stays. */
        np.image = p.image || "";
        np.image_at = p.image_at || "";
        if (np.slug !== slug && !ST.renamePart(slug, np)) {
          toast("Not saved: another part is already called " + np.name);
          return;
        }
        if (np.slug === slug) ST.upsertPart(np);
        closePanel(); renderParts(); toast("Saved");
        openProfile(np.slug);
      } catch (e) { toast("Not saved: " + e.message); }
    });
  }

  /* ================= new session flows ================= */
  /* An AI is at hand: connected here, linked in the person's AI app, or the
     free AI this deployment runs. */
  function hasAI() {
    var s = ST.state.settings;
    return LLM.configured(s.ai) || s.provider !== "manual" || LLM.freeReady();
  }

  /* The AI that work here runs on: the person's own connection, or - once
     they have said yes to it - the free AI (llm.js active). Nothing goes to
     the free AI before that yes, not even the background write-ins. */
  function sessionAi() {
    var s = ST.state.settings;
    return s.freeAi === "on" ? LLM.active(s.ai) : s.ai;
  }

  /* One door first - just talk, where the guide can turn the conversation
     into a check-in or a part speaking for itself - and the ten-second
     notice beside it. The specific sessions follow in IFS order: one part,
     then two, then the table. Each pair that once came twice (with and
     without AI) is one item that uses AI when there is one; the other way
     sits under More. */
  function newSessionSheet() {
    var parts = ST.listParts();
    var ai = hasAI();
    var n = parts.length;
    openSheet(
      '<h2 class="sheet-title serif">Start something</h2>' +
      menuItem("", "Just talk", "an open conversation · it remembers your parts, and can turn into a check-in", "mi-talk") +
      menuItem("", "Notice a part", "ten seconds · who showed up, and how you felt toward it", "mi-notice") +
      '<div class="mi-head">With your parts</div>' +
      menuItem("", "Get to know a part", !n ? "you need a part first" : ai ? "a check-in · picks up where you left off" : "answer its questions yourself · no AI needed", "mi-know", !n) +
      menuItem("", "How two parts relate", n < 2 ? "you need two parts first" : ai ? "a session with both · who protects, who clashes" : "record it yourself · no AI needed", "mi-relate", n < 2) +
      menuItem("", "A part reacts to something", !n ? "you need a part first" : "a decision, a draft, a situation · in its own voice", "mi-embody", !n) +
      menuItem("", "Table meeting", n < 2 ? "you need two parts first" : "several parts talk it through · Self sums up", "mi-meeting", n < 2) +
      '<div class="mi-head">Your system</div>' +
      menuItem("", "Add a part", "an interview, by hand, or upload", "mi-add") +
      menuItem("", "Bring in a meeting", "a table meeting held elsewhere · updates every part in it", "mi-bring") +
      '<details class="mi-more"><summary>More ways</summary>' +
      (ai
        ? menuItem("", "Answer a part's questions yourself", !n ? "you need a part first" : "work through a category · no AI", "mi-ask", !n) +
          menuItem("", "Record how two parts relate", n < 2 ? "you need two parts first" : "name the relationship yourself · no AI", "mi-link", n < 2)
        : menuItem("", "Check in with a part (AI)", !n ? "you need a part first" : "an AI session · connect an AI or copy a prompt", "mi-checkin", !n) +
          menuItem("", "Map two parts (AI)", n < 2 ? "you need two parts first" : "an AI session with both parts", "mi-map", n < 2)) +
      "</details>"
    );
    var askOne = function () {
      pickPart("Which part?", function (slug) {
        var p = ST.getPart(slug);
        var next = Q.nextCategory(p);
        if (!next) { openProfile(slug); toast("Every category is covered or declined - tap one to revisit"); return; }
        askCategory(slug, next);
      });
    };
    var checkOne = function () { pickPart("Who do you want to check in with?", function (slug) { startSession("checkin", [slug]); }); };
    var linkTwo = function () { pickParts("Which two parts relate?", 2, 2, false, function (slugs) { relationshipSheet(slugs[0], slugs[1]); }); };
    var mapTwo = function () { pickParts("Which two parts?", 2, 2, false, function (slugs) { startSession("mapping", slugs); }); };
    bind("#mi-talk", function () { closeSheet(); startSession("talk", []); });
    bind("#mi-notice", function () { closeSheet(); setTimeout(function () { window.IFS.ui.practice.notice(); }, 230); });
    bind("#mi-know", ai ? checkOne : askOne);
    bind("#mi-relate", ai ? mapTwo : linkTwo);
    bind("#mi-ask", askOne);
    bind("#mi-link", linkTwo);
    bind("#mi-checkin", checkOne);
    bind("#mi-map", mapTwo);
    bind("#mi-embody", function () {
      pickPart("Which part should react?", function (slug) { askMaterial("embody", [slug]); }, true);
    });
    bind("#mi-meeting", startMeeting);
    bind("#mi-add", function () { closeSheet(); setTimeout(addPartSheet, 230); });
    bind("#mi-bring", function () { closeSheet(); setTimeout(function () { window.IFS.ui.meetingImport.open(); }, 230); });
  }

  /* The same doors from a part's own page, already pointed at it: the + there
     offers everything the + on the Parts tab does - get to know it, map it
     with another part, hear it react, bring it to the table - without a walk
     back to the list and a picker that asks which part you meant. */
  function partSessionSheet(slug) {
    var p = ST.getPart(slug);
    if (!p) { newSessionSheet(); return; }
    var name = p.name;
    var others = ST.listParts().filter(function (x) { return x.slug !== slug; }).length;
    var ai = hasAI();
    var ready = S.readiness(p).ready;
    var tb = ST.state.table;
    var next = Q.nextCategory(p);
    var notYet = "not ready to speak yet · tap to see why";
    openSheet(
      '<h2 class="sheet-title serif">Start something with ' + esc(name) + "</h2>" +
      menuItem("", "Notice " + name, "ten seconds · what it is up to, and how you feel toward it", "mi-notice") +
      menuItem("", "Just talk", "an open conversation · it remembers " + name + " and your other parts", "mi-talk") +
      '<div class="mi-head">With ' + esc(name) + "</div>" +
      menuItem("", "Get to know " + name, ai ? "a check-in · picks up where you left off" : "answer its questions yourself · no AI needed", "mi-know") +
      menuItem("", "How " + name + " relates to another part", !others ? "you need a second part first" : ai ? "a session with both · who protects, who clashes" : "record it yourself · no AI needed", "mi-relate", !others) +
      menuItem("", name + " reacts to something", ready ? "a decision, a draft, a situation · in its own voice" : notYet, "mi-embody") +
      menuItem("", "Table meeting with " + name, !others ? "you need two parts first" : !ready ? notYet
        : !tb.built ? "choose who sits with it · Self sums up"
        : tb.seats[slug] === "table" ? "with everyone at your table · Self sums up" : "it isn't at your table yet · seat it, then meet", "mi-meeting", !others) +
      '<div class="mi-head">Your system</div>' +
      menuItem("", "Add a part", "an interview, by hand, or upload", "mi-add") +
      menuItem("", "Bring in a meeting", "a table meeting held elsewhere · updates every part in it", "mi-bring") +
      '<details class="mi-more"><summary>More ways</summary>' +
      (ai
        ? menuItem("", "Answer " + name + "'s questions yourself", next ? S.CATEGORY_LABELS[next].toLowerCase() + " next · no AI" : "every category is covered or declined", "mi-ask") +
          menuItem("", "Record how " + name + " relates to another part", !others ? "you need a second part first" : "name the relationship yourself · no AI", "mi-link", !others)
        : menuItem("", "Check in with " + name + " (AI)", "an AI session · connect an AI or copy a prompt", "mi-checkin") +
          menuItem("", "Map " + name + " with another part (AI)", !others ? "you need a second part first" : "an AI session with both parts", "mi-map", !others)) +
      "</details>"
    );
    var askIt = function () {
      if (!next) { closeSheet(); toast("Every category is covered or declined - tap one on the page to revisit"); return; }
      askCategory(slug, next);
    };
    var checkIn = function () { startSession("checkin", [slug]); };
    var linkIt = function () { connectPart(slug); };
    var mapIt = function () {
      pickPart("Map " + name + " with which part?", function (other) { startSession("mapping", [slug, other]); }, false, slug);
    };
    bind("#mi-notice", function () { closeSheet(); setTimeout(function () { window.IFS.ui.practice.notice(slug); }, 230); });
    bind("#mi-talk", function () { closeSheet(); startSession("talk", []); });
    bind("#mi-know", ai ? checkIn : askIt);
    bind("#mi-relate", ai ? mapIt : linkIt);
    bind("#mi-ask", askIt);
    bind("#mi-link", linkIt);
    bind("#mi-checkin", checkIn);
    bind("#mi-map", mapIt);
    bind("#mi-embody", function () {
      if (ready) askMaterial("embody", [slug]);
      else notReadySheet([slug]);
    });
    bind("#mi-meeting", function () { meetingWith(slug); });
    bind("#mi-add", function () { closeSheet(); setTimeout(addPartSheet, 230); });
    bind("#mi-bring", function () { closeSheet(); setTimeout(function () { window.IFS.ui.meetingImport.open(); }, 230); });
  }

  /* A table meeting from a part's page has that part in the room. Once the
     room is built, seating decides who is invited - and only a part seated at
     the table speaks - so a part sitting elsewhere is offered the seat first,
     never moved without asking. Before then, the person chooses who sits
     with it. */
  function meetingWith(slug) {
    var p = ST.getPart(slug);
    if (!p) return;
    if (!S.readiness(p).ready) {
      notReadySheet([slug], esc(p.name) + " can't speak for itself at a meeting yet:");
      return;
    }
    var tb = ST.state.table;
    if (tb.built) {
      if (tb.seats[slug] === "table") { startMeeting(); return; }
      closeSheet();
      setTimeout(function () {
        openSheet(
          '<h2 class="sheet-title serif">' + esc(p.name) + " isn&rsquo;t at your table</h2>" +
          '<p class="dim">Only the parts seated at the table speak at a meeting. Seat ' + esc(p.name) +
          " there and it joins this meeting and the ones after it &mdash; you can move it again on the Table tab.</p>" +
          '<button class="btn btn-primary btn-big" id="mwSeat">Seat ' + esc(p.name) + " at the table</button>" +
          '<button class="btn btn-ghost btn-big" id="mwNo">Not now</button>'
        );
        bind("#mwSeat", function () {
          tb.seats[slug] = "table";
          ST.saveTable({ seats: tb.seats });
          buzz();
          startMeeting();
        });
        bind("#mwNo", closeSheet);
      }, 230);
      return;
    }
    var rest = ST.listParts().filter(function (x) { return x.slug !== slug; });
    if (!rest.some(function (x) { return S.readiness(x).ready; })) {
      notReadySheet(rest.sort(function (a, b) { return S.coverageScore(b) - S.coverageScore(a); }).slice(0, 4).map(function (x) { return x.slug; }),
        "A meeting needs another part that can speak for itself. Closest:");
      return;
    }
    pickParts("Who sits with " + p.name + "?", 1, 98, true, function (slugs) { askMaterial("meeting", [slug].concat(slugs)); }, slug);
  }

  /* ---------- who can speak for itself ----------
     One rule everywhere - reacting to material, or speaking at a table
     meeting: a part speaks once it is ready (schema.readiness). Seating on
     the Table tab decides who is invited; readiness decides who talks. A
     part that is not ready yet says what would get it there, as a next
     step, never as a percentage. */
  function notReadySheet(slugs, why) {
    var parts = slugs.map(ST.getPart).filter(Boolean);
    closeSheet();
    setTimeout(function () {
      openSheet(
        '<h2 class="sheet-title serif">Not quite yet</h2>' +
        (why ? '<p class="dim">' + why + "</p>" : "") +
        parts.map(function (p) {
          return '<button class="menu-item" data-slug="' + esc(p.slug) + '"><span class="mi-icon mi-ava' + P.cls(p) + '">' + P.face(p) +
            '</span><span class="mi-main">' + esc(p.name) + '<span class="mi-sub">' + esc(S.unlockHint(p).text) + "</span></span>" +
            icon("chevron", 16) + "</button>";
        }).join("") +
        '<p class="dim" style="margin-top:12px">Tap a part to ' + (hasAI() ? "check in with it about that." : "answer the next questions about it yourself.") + "</p>" +
        '<button class="btn btn-ghost btn-big" id="nrClose">Not now</button>'
      );
      document.querySelectorAll("#sheetBody .menu-item").forEach(function (el) {
        el.addEventListener("click", function () {
          var p = ST.getPart(el.dataset.slug);
          var h = S.unlockHint(p);
          if (hasAI()) startSession("checkin", [p.slug]);
          else askCategory(p.slug, h.category || Q.nextCategory(p));
        });
      });
      bind("#nrClose", closeSheet);
    }, 230);
  }

  function startMeeting() {
    var tb = ST.state.table;
    var all = ST.listParts();
    var ready = all.filter(function (p) { return S.readiness(p).ready; });
    if (tb.built) {
      var seated = all.filter(function (p) { return tb.seats[p.slug] === "table"; });
      var speaking = seated.filter(function (p) { return S.readiness(p).ready; });
      if (seated.length < 2) {
        closeSheet(); closePanel(); showView("table");
        toast("Seat at least two parts at your table first");
        return;
      }
      if (speaking.length < 2) {
        notReadySheet(seated.filter(function (p) { return !S.readiness(p).ready; }).map(function (p) { return p.slug; }),
          "A meeting needs two seated parts that can speak for themselves. These are at your table but not ready yet:");
        return;
      }
      askMaterial("meeting", seated.map(function (p) { return p.slug; }));
      return;
    }
    if (ready.length < 2) {
      notReadySheet(all.filter(function (p) { return !S.readiness(p).ready; })
        .sort(function (a, b) { return S.coverageScore(b) - S.coverageScore(a); }).slice(0, 4).map(function (p) { return p.slug; }),
        "A meeting needs two parts that can speak for themselves. Closest:");
      return;
    }
    pickParts("Who takes a seat at the table?", 2, 99, true, function (slugs) { askMaterial("meeting", slugs); });
  }

  var MENU_ICONS = {
    "mi-talk": icon("mic"),
    "mi-notice": icon("leaf"),
    "mi-know": icon("chat"),
    "mi-relate": icon("map"),
    "mi-add": icon("plus"),
    "mi-intake": icon("spark"),
    "mi-checkin": icon("chat"),
    "mi-map": icon("map"),
    "mi-embody": icon("file"),
    "mi-meeting": icon("table"),
    "mi-import": icon("upload"),
    "mi-create": icon("pen"),
    "mi-ask": icon("info"),
    "mi-link": icon("sync"),
    "ap-import": icon("upload"),
    "ap-meeting": icon("table"),
    "mi-bring": icon("upload"),
    "ap-intake": icon("spark"),
    "ap-create": icon("pen")
  };

  function menuItem(glyph, title, sub, id, disabled) {
    var safe = MENU_ICONS[id] || glyph;
    return '<button class="menu-item" id="' + id + '"' + (disabled ? " disabled" : "") + '>' +
      '<span class="mi-icon">' + safe + '</span><span class="mi-main">' + esc(title) +
      '<span class="mi-sub">' + esc(sub) + "</span></span></button>";
  }

  function bind(sel, fn) {
    var el = $(sel);
    if (el && !el.disabled) el.addEventListener("click", fn);
  }

  /* Multi-select picker: choose between min and max parts, then confirm.
     Only sends the chosen parts' profiles to the AI - no more than needed.
     excludeSlug: a part already in, left off the list (the one whose page
     this was started from). */
  function pickParts(title, min, max, mustBeReady, cb, excludeSlug) {
    var all = ST.listParts().filter(function (p) { return p.slug !== excludeSlug; });
    var parts = all.filter(function (p) { return !mustBeReady || S.readiness(p).ready; });
    var waiting = mustBeReady ? all.filter(function (p) { return !S.readiness(p).ready; }) : [];
    openSheet(
      '<h2 class="sheet-title serif">' + esc(title) + "</h2>" +
      parts.map(function (p) {
        return '<button class="menu-item pk" data-slug="' + esc(p.slug) + '"><span class="mi-icon mi-ava' + P.cls(p) + '">' +
          P.face(p) + '</span><span class="mi-main">' + esc(p.name) +
          '<span class="mi-sub">' + esc(p.type) + '</span></span><span class="pk-check">&#10003;</span></button>';
      }).join("") +
      (waiting.length ? '<button class="linkbtn pk-why" id="pkWhy">' + waiting.length + (waiting.length === 1 ? " part isn&rsquo;t" : " parts aren&rsquo;t") + " ready to speak yet &mdash; why?</button>" : "") +
      '<div style="height:12px"></div>' +
      '<button class="btn btn-primary btn-big" id="pkGo" disabled>Choose ' + (min === max ? min : "at least " + min) + "</button>"
    );
    bind("#pkWhy", function () { notReadySheet(waiting.map(function (p) { return p.slug; })); });
    var chosen = [];
    var go = $("#pkGo");
    function refresh() {
      var ok = chosen.length >= min && chosen.length <= max;
      go.disabled = !ok;
      go.textContent = ok ? "Begin with " + chosen.length + " part" + (chosen.length > 1 ? "s" : "")
        : (chosen.length < min ? "Choose " + (min === max ? min : "at least " + min) : "Too many - at most " + max);
    }
    document.querySelectorAll("#sheetBody .pk").forEach(function (el) {
      el.addEventListener("click", function () {
        var slug = el.dataset.slug;
        var i = chosen.indexOf(slug);
        if (i >= 0) { chosen.splice(i, 1); el.classList.remove("on"); }
        else if (chosen.length < max) { chosen.push(slug); el.classList.add("on"); }
        buzz();
        refresh();
      });
    });
    go.addEventListener("click", function () { closeSheet(); cb(chosen.slice()); });
  }

  /* mustBeReady: every part is listed, but one that cannot speak for itself
     yet says so, and choosing it explains what would get it there. */
  function pickPart(title, cb, mustBeReady, excludeSlug) {
    var parts = ST.listParts().filter(function (p) { return p.slug !== excludeSlug; });
    var locked = function (p) { return mustBeReady && !S.readiness(p).ready; };
    openSheet(
      '<h2 class="sheet-title serif">' + esc(title) + "</h2>" +
      parts.map(function (p) {
        return '<button class="menu-item' + (locked(p) ? " is-locked" : "") + '" data-slug="' + esc(p.slug) + '"><span class="mi-icon mi-ava' + P.cls(p) + '">' +
          P.face(p) + '</span><span class="mi-main">' + esc(p.name) +
          '<span class="mi-sub">' + (locked(p) ? "not ready to speak yet &mdash; tap to see why" : esc(p.type)) + "</span></span></button>";
      }).join("")
    );
    var original = cb;
    cb = function (slug) {
      var p = ST.getPart(slug);
      if (p && locked(p)) { notReadySheet([slug]); return; }
      original(slug);
    };
    document.querySelectorAll("#sheetBody .menu-item").forEach(function (el) {
      el.addEventListener("click", function () { closeSheet(); cb(el.dataset.slug); });
    });
  }

  function askMaterial(mode, slugs) {
    closeSheet();
    setTimeout(function () {
      openSheet(
        '<h2 class="sheet-title serif">' + (mode === "meeting" ? "What goes on the table?" : "What should it react to?") + "</h2>" +
        '<p class="dim">Paste anything real: a decision you are weighing, a plan, a budget, a draft, a journal entry.</p>' +
        '<textarea id="materialBox" placeholder="Paste or type the material..."></textarea>' +
        '<div style="height:12px"></div>' +
        '<button class="btn btn-primary btn-big" id="materialGo">Begin</button>'
      );
      $("#materialGo").addEventListener("click", function () {
        var mat = $("#materialBox").value.trim();
        if (!mat) { toast("The table needs material"); return; }
        closeSheet();
        startSession(mode, slugs, mat);
      });
    }, 240);
  }

  var importFileName = "";
  function importSheet() {
    importFileName = "";
    closeSheet();
    setTimeout(function () {
      openSheet(
        '<h2 class="sheet-title serif">Add a part</h2>' +
        '<p class="dim">Paste <b>anything</b> &mdash; freeform journaling, notes about a part, a chat excerpt, or a saved profile. Raw text gets organized into the profile\'s fields automatically.</p>' +
        '<textarea id="importBox" placeholder="There\'s this voice that shows up whenever I..."></textarea>' +
        '<div style="height:10px"></div>' +
        '<div style="display:flex;gap:10px">' +
        '<button class="btn btn-soft" id="importFile" style="flex:1">Pick .md files</button>' +
        '<button class="btn btn-primary" id="importGo" style="flex:1">Add part</button>' +
        '</div>' +
        '<div id="importResult"></div>' +
        '<p class="dim" style="text-align:center;margin:14px 0 6px">prefer a blank form?</p>' +
        '<button class="btn btn-soft btn-big" id="importByHand">Create the part by hand instead</button>'
      );
      $("#importGo").addEventListener("click", function () { reviewImport($("#importBox").value); });
      $("#importByHand").addEventListener("click", function () { createPartSheet(""); });
      $("#importFile").addEventListener("click", function () {
        // analyze() already reads many profiles out of one blob - so a whole
        // parts/ folder imports by concatenating the files
        F.pickTextFiles({ accept: F.TEXT_ACCEPT, multiple: true, onStart: function (files) {
          var res = $("#importResult");
          if (res) {
            res.innerHTML = '<div class="readiness ok" style="margin-top:14px">Reading ' +
              files.length + (files.length === 1 ? " file" : " files") + "&hellip;</div>";
          }
        } }, function (r) {
          var res = $("#importResult");
          if (!res) return;                        // sheet closed while reading
          var trouble = F.trouble(r);
          if (!r.text.trim()) {
            res.innerHTML =
              '<div class="readiness no" style="margin-top:14px">' +
              esc(trouble || "That file came through empty.") + "</div>" +
              '<p class="dim" style="margin:8px 2px">If it lives in iCloud or Drive, open it there once so this device has its own copy, then try again &mdash; or open the file and paste the text into the box above.</p>';
            return;
          }
          var box = $("#importBox");
          if (box) box.value = r.text;
          importFileName = (r.files && r.files.length === 1 && r.files[0].name) || "";
          reviewImport(r.text);
          if (trouble) toast(trouble);
        });
      });
    }, 240);
  }

  /* Field-by-field preview of one organized profile: what landed where, and
     an honest development % that reflects only what the text covered. */
  function previewFieldsHTML(p) {
    var rows = [];
    var row = function (label, val) {
      if (val == null || val === "" || (Array.isArray(val) && !val.length)) return;
      var body = Array.isArray(val)
        ? '<div class="taglist">' + val.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>"
        : esc(val);
      rows.push('<div class="prevrow"><b>' + label + "</b>" + body + "</div>");
    };
    row("Age", p.age);
    row("Where it lives", p.location);
    row("Origin", p.origin);
    row("Positive intent", p.positive_intent);
    row("Emotions", p.emotions);
    row("Fears", p.fears);
    row("Hopes & goals", p.hopes_goals);
    row("Behaviors", p.behaviors);
    row("Wants & needs", p.wants_needs);
    S.NARRATIVE_SECTIONS.forEach(function (sec) {
      var v = p.narrative[sec.key];
      if (v) row(sec.title, v.length > 220 ? v.slice(0, 220) + "…" : v);
    });
    var touched = S.CATEGORIES.filter(function (c) {
      return p.coverage[c] === "partial" || p.coverage[c] === "complete";
    });
    var covLine = touched.length
      ? "Covers: " + touched.map(function (c) { return S.CATEGORY_LABELS[c].toLowerCase(); }).join(", ")
      : "No categories covered yet";
    var exists = !!ST.getPart(p.slug);
    // an import brings no picture of its own, but the part it updates may have one
    return '<div class="part-row" style="margin-top:12px">' +
      ringSVG(S.coverageScore(p), P.has(p) ? p : (ST.getPart(p.slug) || p)) +
      '<div class="part-card-main"><div class="part-card-name">' + esc(p.name) +
      ' <span class="badge ' + esc(p.type) + '">' + esc(p.type) + "</span></div>" +
      '<div class="part-card-sub">' + (exists ? "updates your existing " + esc(p.name) : "new part") +
      " &middot; " + Math.round(S.coverageScore(p) * 100) + "% developed</div></div></div>" +
      '<div class="prevrows">' + rows.join("") + "</div>" +
      '<p class="dim" style="margin:10px 2px 0">' + esc(covLine) + ". Everything else stays unknown until a check-in &mdash; nothing was invented.</p>";
  }

  /* Show organized profile(s) ready to save. One profile gets the full
     field-by-field breakdown; several get compact cards. */
  function renderImportPreview(profiles, headline) {
    var box = $("#importResult");
    if (!box) return;
    var bodyHTML;
    if (profiles.length === 1) {
      bodyHTML = previewFieldsHTML(profiles[0]);
    } else {
      bodyHTML = profiles.map(function (p) {
        var exists = !!ST.getPart(p.slug);
        return '<div class="part-card" style="cursor:default">' +
          '<div class="part-card-main"><div class="part-card-name">' + esc(p.name) +
          ' <span class="badge ' + esc(p.type) + '">' + esc(p.type) + '</span></div>' +
          '<div class="part-card-sub">' + (exists ? "updates your existing " + esc(p.name) : "new part") +
          ' &middot; ' + Math.round(S.coverageScore(p) * 100) + '% developed</div></div></div>';
      }).join("");
    }
    box.innerHTML =
      '<div class="readiness ok" style="margin-top:14px">&#10003; ' + esc(headline) + '</div>' +
      bodyHTML +
      '<button class="btn btn-primary btn-big" id="importConfirm">' +
      (profiles.length === 1 ? "Add " + esc(profiles[0].name) + " to the library" : "Add all to library") + '</button>';
    $("#importConfirm").addEventListener("click", function () {
      profiles.forEach(function (p) { ST.mergePart(p, false, "session"); });
      closeSheet(); renderParts(); buzz(12);
      toast("Welcomed: " + profiles.map(function (p) { return p.name; }).join(", "));
      if (profiles.length === 1) openProfile(profiles[0].slug);
    });
    box.scrollIntoView({ block: "nearest" });
  }

  /* Analyze pasted/loaded text and render a preview into the import sheet.
     A formatted profile imports directly; anything else goes straight to AI
     organizing (no dead end). Nothing is saved until the person confirms. */
  function reviewImport(text, opts) {
    opts = opts || {};
    var box = $("#importResult");
    if (!box) return;
    /* A conversation held in another AI chat closes with a note as well as
       any profiles. Keep the note - keyed by its own text, so pasting the
       same reply twice files it once. */
    var note = MD.extractJournal(text);
    if (note) {
      var h = 0;
      for (var i = 0; i < note.summary.length; i++) h = (h * 31 + note.summary.charCodeAt(i)) >>> 0;
      ST.addJournal({ id: "jp" + h.toString(36), summary: note.summary, parts: note.parts, via: "app" });
    }
    var res = MD.analyze(text);
    if (note && !res.profiles.length) {
      box.innerHTML = '<div class="readiness ok" style="margin-top:14px">&#10003; Conversation note saved &mdash; the next conversation will remember it.</div>';
      return;
    }

    if (res.profiles.length) {
      renderImportPreview(res.profiles,
        res.profiles.length === 1 ? "Here's how that reads as a profile" : "Found " + res.profiles.length + " profiles");
      return;
    }

    /* A table meeting is several parts talking, not notes about one: sorted
       into a single profile it would put every part's words into one. Offer
       to bring it in as a meeting instead - every part in it updated, and
       any part the library hasn't met yet added. */
    if (!opts.notMeeting && window.IFS.meeting.looksLikeMeeting(text, ST.listParts())) {
      var seen = window.IFS.meeting.parse(text, { roster: ST.listParts() }).speakers
        .filter(function (x) { return x.role === "part"; }).map(function (x) { return x.name; });
      var fname = importFileName;
      box.innerHTML =
        '<div class="readiness ok" style="margin-top:14px">This reads like a table meeting</div>' +
        '<p class="dim" style="margin:8px 2px">' + (seen.length ? esc(seen.slice(0, 6).join(", ")) + (seen.length > 6 ? " and others" : "") + " take turns in it. " : "") +
        "Brought in as a meeting, each part&rsquo;s profile is updated from what it said, the round of the table is recorded, and any part not in your library yet can be added. You check it all first.</p>" +
        '<button class="btn btn-primary btn-big" id="importAsMeeting">Bring it in as a meeting</button>' +
        '<button class="btn btn-ghost btn-big" id="importNotMeeting">No &mdash; these are notes about one part</button>';
      bind("#importAsMeeting", function () {
        closeSheet();
        setTimeout(function () { window.IFS.ui.meetingImport.readText(text, fname); }, 240);
      });
      bind("#importNotMeeting", function () { reviewImport(text, { notMeeting: true }); });
      return;
    }

    if (res.salvage) {
      var p = res.salvage;
      var missingHTML = res.missing.length
        ? '<p class="dim" style="margin:8px 2px">Still missing: ' + esc(res.missing.join("; ")) + '. A check-in session (or two) will fill that in naturally.</p>'
        : "";
      box.innerHTML =
        '<div class="readiness no" style="margin-top:14px">That wasn\'t a complete profile, but I could read most of it.</div>' +
        '<div class="part-card" style="cursor:default"><div class="part-card-main">' +
        '<div class="part-card-name">' + esc(p.name) + ' <span class="badge ' + esc(p.type) + '">' + esc(p.type) + '</span></div>' +
        '<div class="part-card-sub">' + (ST.getPart(p.slug) ? "updates your existing " + esc(p.name) : "new part") + '</div></div></div>' +
        missingHTML +
        '<button class="btn btn-primary btn-big" id="importSalvage">Import what was found</button>';
      $("#importSalvage").addEventListener("click", function () {
        ST.mergePart(p, false, "session");
        closeSheet(); renderParts(); buzz(12);
        toast("Welcomed: " + p.name);
        openProfile(p.slug);
      });
      return;
    }

    // Raw, unstructured text - the normal case. Organize it automatically.
    if (!text || !String(text).trim()) {
      box.innerHTML =
        '<div class="readiness no" style="margin-top:14px">Nothing to read yet</div>' +
        '<p class="dim" style="margin:8px 2px">Write or paste anything about the part first &mdash; even two sentences is plenty.</p>';
      return;
    }
    if (LLM.configured(sessionAi())) {
      shapeNotesWithAI(text);
      return;
    }
    if (LLM.freeReady()) {
      // asked here, in place, rather than over the sheet holding their notes
      rawFallbackOptions(text, "Inner Table&rsquo;s free AI can sort these notes into a profile. " +
        window.IFS.ui.connect.WHERE_WORDS_GO + ' <button class="linkbtn" id="importFree">Use the free AI</button> Or, without it:');
      bind("#importFree", function () { window.IFS.ui.connect.sayYes(); shapeNotesWithAI(text); });
      return;
    }
    rawFallbackOptions(text, "Sorting freeform notes automatically needs AI, and none is available right now. Without it:");
  }

  /* Manual mode / AI failure: real choices for raw text, never a dead end. */
  function rawFallbackOptions(text, leadHTML) {
    var box = $("#importResult");
    if (!box) return;
    box.innerHTML =
      '<p class="dim" style="margin:14px 2px 8px">' + leadHTML + '</p>' +
      '<button class="btn btn-primary btn-big" id="importGuided" style="margin-top:6px">Keep the notes and answer the questions yourself</button>' +
      '<p class="dim" style="margin:8px 2px">Creates the part with your text attached, then walks you through the IFS questions one at a time. No AI needed.</p>' +
      '<div style="display:flex;gap:10px;margin-top:12px">' +
      '<button class="btn btn-soft" id="importCopyPrompt" style="flex:1">Copy an AI prompt for this</button>' +
      '<button class="btn btn-soft" id="importSaveRaw" style="flex:1">Just save as notes</button>' +
      '</div>' +
      '<p class="dim" style="margin:8px 2px">The prompt bundles your text with organizing instructions &mdash; paste it into any AI chat, then paste the reply back here.</p>';
    $("#importGuided").addEventListener("click", function () { closeSheet(); createPartSheet("", text, true); });
    $("#importCopyPrompt").addEventListener("click", function () { copyConvertPrompt(text); });
    $("#importSaveRaw").addEventListener("click", function () { closeSheet(); createPartSheet("", text); });
  }

  /* Organize raw text into profile fields via the LLM, then show the
     field-by-field preview - nothing saves unseen. */
  async function shapeNotesWithAI(text) {
    var box = $("#importResult");
    if (!box) return;
    var go = $("#importGo");
    if (go) { go.disabled = true; go.textContent = "Organizing…"; }
    box.innerHTML =
      '<div class="readiness ok" style="margin-top:14px">Organizing your notes into a profile&hellip;</div>' +
      '<p class="dim" style="margin:8px 2px">Only what your text actually says goes in. The development % will reflect just the ground it covers.</p>';
    try {
      var reply = await LLM.chat(sessionAi(), T.convertNotes(), [{ role: "user", text: text }]);
      if (!$("#importResult")) return; // sheet closed while waiting
      var res = MD.analyze(reply);
      if (res.profiles.length) {
        renderImportPreview(res.profiles, "Organized into a profile - check it over");
      } else {
        rawFallbackOptions(text, "The AI reply didn't come back as a usable profile. Try Add part again, or:");
      }
    } catch (e) {
      if ($("#importResult")) {
        rawFallbackOptions(text, esc(e.message) + " Try Add part again in a moment, or:");
      }
    } finally {
      var go2 = $("#importGo");
      if (go2) { go2.disabled = false; go2.textContent = "Add part"; }
    }
  }

  /* No-AI-configured fallback: hand over a copy-paste prompt (system
     instructions + the person's own text bundled together) for any outside
     AI chat, mirroring manual-mode sessions elsewhere in the app. */
  function copyConvertPrompt(text) {
    var full = T.convertNotes() + "\n\n## The notes to convert\n\n" + text;
    navigator.clipboard.writeText(full).then(function () {
      toast("Prompt copied - paste it into any AI chat, then bring the reply back here");
      buzz();
    }, function () {
      toast("Copy failed - long-press to select the text instead");
    });
  }

  /* Create a part with a simple form - no file, no interview required.
     The profile starts thin on purpose; check-ins deepen it. rawNotes, if
     given, is preserved verbatim in Session notes rather than lost. */
  function createPartSheet(prefillName, rawNotes, thenAsk) {
    closeSheet();
    setTimeout(function () {
      openSheet(
        '<h2 class="sheet-title serif">Create a part by hand</h2>' +
        '<p class="dim">Just a name is enough &mdash; everything else can stay unknown and emerge in check-ins. Only write what you actually sense.</p>' +
        (rawNotes ? '<p class="dim">Your pasted text will be kept as Session notes on the part, untouched &mdash; a check-in (or the AI shaping option) can sort it into categories later.</p>' : "") +
        '<label class="fieldlabel">Name</label>' +
        '<input id="cpName" autocomplete="off" placeholder="The Critic, The Night Owl, the knot in my chest..." value="' + esc(prefillName || "") + '">' +
        '<label class="fieldlabel">Type &mdash; only if it\'s told you</label>' +
        '<div class="seg" id="cpType">' +
        segBtn("unknown", "Unknown", "unknown") + segBtn("manager", "Manager", "unknown") +
        segBtn("firefighter", "Firefighter", "unknown") + segBtn("exile", "Exile", "unknown") +
        '</div>' +
        '<label class="fieldlabel">Felt age (optional)</label>' +
        '<input id="cpAge" autocomplete="off" placeholder="about 7, teenage, ageless...">' +
        '<label class="fieldlabel">Where it lives in or around the body (optional)</label>' +
        '<input id="cpLoc" autocomplete="off" placeholder="chest, behind the eyes, hovering to my left...">' +
        '<label class="fieldlabel">How it tries to help (optional)</label>' +
        '<textarea id="cpIntent" placeholder="What do you sense it is trying to protect you from, or move you toward?"></textarea>' +
        '<div style="height:14px"></div>' +
        '<button class="btn btn-primary btn-big" id="cpSave">Create part</button>' +
        '<div id="cpMsg"></div>'
      );
      $("#cpType").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        document.querySelectorAll("#cpType button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); buzz();
      });
      $("#cpSave").addEventListener("click", function () {
        var name = $("#cpName").value.trim();
        var msg = $("#cpMsg");
        if (!name) {
          msg.innerHTML = '<div class="readiness no" style="margin-top:12px">It needs a name &mdash; even a working one like "the tight feeling" is fine.</div>';
          return;
        }
        var slug = S.slugify(name);
        var existing = ST.getPart(slug);
        if (existing) {
          msg.innerHTML =
            '<div class="readiness no" style="margin-top:12px">You already have a part called ' + esc(existing.name) + '.</div>' +
            '<button class="btn btn-soft btn-big" id="cpOpen" style="margin-top:8px">Open it instead</button>';
          $("#cpOpen").addEventListener("click", function () { closeSheet(); openProfile(slug); });
          return;
        }
        var p = S.blankPart(name);
        p.type = (document.querySelector("#cpType button.on") || {}).dataset ? document.querySelector("#cpType button.on").dataset.val : "unknown";
        p.age = $("#cpAge").value.trim();
        p.location = $("#cpLoc").value.trim();
        p.positive_intent = $("#cpIntent").value.trim();
        var cats = ["introduction"];
        p.coverage.introduction = "partial";
        if (p.positive_intent) { p.coverage.positive_intent = "partial"; cats.push("positive_intent"); }
        if (rawNotes) {
          p.narrative.session_notes = S.todayISO() + " - pasted notes, not yet sorted into categories:\n\n" + rawNotes;
        }
        p.sessions.push({ date: S.todayISO(), mode: "intake", categories: cats, note: rawNotes ? "profile started by hand, raw notes attached" : "profile started by hand" });
        ST.upsertPart(p);
        closeSheet(); renderParts(); buzz(12);
        toast("Welcome, " + p.name);
        if (thenAsk) askCategory(slug, Q.nextCategory(p));
        else openProfile(slug);
      });
    }, 240);
  }

  /* ================= guided questionnaire =================
     The no-AI path through the question bank: one question per screen, skip
     anything, decline the whole category. Answers write straight into the
     profile - the same fields a session would have filled. */
  function askCategory(slug, cat) {
    var p = ST.getPart(slug);
    if (!p) return;
    var qs = Q.forCategory(cat);
    if (!qs.length) return;
    var answers = [];
    var i = 0;
    var done = false;

    function finish(declined) {
      // closePanel() fires the panel's close handler, which lands back here -
      // one pass only, or the two call each other forever
      if (done) return;
      done = true;
      if (declined) {
        p.coverage[cat] = "declined";
        p.sessions.push({ date: S.todayISO(), mode: "checkin", categories: [cat],
          note: S.CATEGORY_LABELS[cat] + " declined - not to be re-asked" });
        ST.upsertPart(p);
        closePanel(); renderParts();
        toast(S.CATEGORY_LABELS[cat] + " closed - it won't be raised again");
        return;
      }
      if (!answers.length) { closePanel(); return; }

      var answered = Q.applyAnswers(p, cat, answers);
      p.narrative.session_notes = S.todayISO() + " - answered " + answered + " of " +
        qs.length + " " + S.CATEGORY_LABELS[cat].toLowerCase() + " questions.\n\n" +
        (p.narrative.session_notes || "");
      p.sessions.push({ date: S.todayISO(), mode: "checkin", categories: [cat],
        note: "guided questions: " + S.CATEGORY_LABELS[cat].toLowerCase() });

      // the introduction question can rename the part; move it properly
      var taken = null;
      if (S.slugify(p.name) !== slug) {
        if (!ST.renamePart(slug, p)) {
          taken = S.slugify(p.name);   // that name already belongs to someone
          p.slug = slug;
          ST.upsertPart(p);
        }
      } else {
        ST.upsertPart(p);
      }
      closePanel(); renderParts(); buzz(12);
      if (taken) {
        toast("A part is already called that - nothing was overwritten");
        setTimeout(function () { confirmMerge(p.slug, taken); }, 400);
        return;
      }
      afterGathering(p.slug, cat);
    }

    function step() {
      if (i >= qs.length) { finish(false); return; }
      var def = qs[i];
      openPanel(p.name, S.CATEGORY_LABELS[cat] + " · " + (i + 1) + " of " + qs.length,
        '<div class="profile">' +
        '<div class="qprogress"><i style="width:' + Math.round((i / qs.length) * 100) + '%"></i></div>' +
        '<div class="card"><h3>Ask ' + esc(p.name) + '</h3>' +
        '<div class="qtext serif">' + esc(def.q) + "</div></div>" +
        '<textarea id="qBox" placeholder="Write what it answers, in its words if you can. Blank is fine."></textarea>' +
        (def.list ? '<p class="dim" style="margin:6px 2px">One per line - each becomes its own entry.</p>' : "") +
        '<div class="profile-cta">' +
        '<button class="btn btn-primary btn-big" id="qNext">' + (i === qs.length - 1 ? "Save answers" : "Next question") + "</button>" +
        '<button class="btn btn-soft btn-big" id="qSkip">Skip this one</button>' +
        '<button class="btn btn-ghost btn-big" id="qDecline">It doesn\'t want to go here</button>' +
        "</div></div>",
        "",
        function () { if (answers.length) finish(false); return true; });

      $("#qNext").addEventListener("click", function () {
        var v = $("#qBox").value.trim();
        if (v) answers.push({ def: def, text: v });
        i++; buzz(); step();
      });
      $("#qSkip").addEventListener("click", function () { i++; buzz(); step(); });
      $("#qDecline").addEventListener("click", function () {
        openSheet(
          '<h2 class="sheet-title serif">Close ' + esc(S.CATEGORY_LABELS[cat].toLowerCase()) + "?</h2>" +
          '<p class="dim">Protectors set the pace. This category gets marked <b>declined</b> and nothing here will be asked again unless ' +
          esc(p.name) + " brings it up.</p>" +
          '<button class="btn btn-primary btn-big" id="qdYes">Yes, respect that</button>' +
          '<button class="btn btn-ghost btn-big" id="qdNo">Keep going</button>');
        bind("#qdYes", function () { closeSheet(); finish(true); });
        bind("#qdNo", closeSheet);
      });
    }
    step();
  }

  function splitLines(v) {
    return v.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* The step after gathering: connect the part up, or keep gathering. */
  function afterGathering(slug, justDid) {
    var p = ST.getPart(slug);
    var next = Q.nextCategory(p);
    var others = ST.listParts().filter(function (x) { return x.slug !== slug; });
    var unconnected = others.length && !(p.relationships || []).length;
    openSheet(
      '<h2 class="sheet-title serif">Saved to ' + esc(p.name) + "</h2>" +
      '<p class="dim">' + (justDid ? esc(S.CATEGORY_LABELS[justDid]) + " is recorded &middot; " : "") +
      Math.round(S.coverageScore(p) * 100) + "% developed</p>" +
      (unconnected ? menuItem("", "Connect " + p.name + " to another part", "how they protect, clash, or ally", "agLink") : "") +
      (next ? menuItem("", "Keep going: " + S.CATEGORY_LABELS[next], "the thinnest part of the profile", "agNext") : "") +
      menuItem("", "Open the profile", "see everything gathered so far", "agOpen")
    );
    bind("#agLink", function () { closeSheet(); connectPart(slug); });
    bind("#agNext", function () { closeSheet(); askCategory(slug, next); });
    bind("#agOpen", function () { closeSheet(); openProfile(slug); });
  }

  /* ================= merging duplicates =================
     Two profiles of the same part - one made by hand, one from an import or a
     session that named it slightly differently. Fold them into one without
     losing either side. */
  function mergePartSheet(slug) {
    var p = ST.getPart(slug);
    if (!p) return;
    pickPart("Which part is the same as " + p.name + "?", function (otherSlug) {
      confirmMerge(slug, otherSlug);
    }, false, slug);
  }

  function confirmMerge(aSlug, bSlug) {
    var keepSlug = aSlug;
    function render() {
      var keep = ST.getPart(keepSlug);
      var absorb = ST.getPart(keepSlug === aSlug ? bSlug : aSlug);
      if (!keep || !absorb) return;
      var merged = S.mergeDuplicate(keep, absorb);
      openSheet(
        '<h2 class="sheet-title serif">Merge into one part</h2>' +
        '<p class="dim">Nothing is thrown away: empty fields fill from the other side, ' +
        'lists combine, coverage takes the higher value, both session logs are kept, ' +
        'and anything written in the same section is joined rather than replaced. ' +
        'Relationships pointing at either half end up on the merged part.</p>' +
        '<label class="fieldlabel">Which name survives?</label>' +
        '<div class="seg" id="mgName" style="flex-direction:column;gap:3px">' +
        [aSlug, bSlug].map(function (s) {
          var x = ST.getPart(s);
          return '<button data-slug="' + esc(s) + '"' + (s === keepSlug ? ' class="on"' : "") +
            ' style="text-align:left;padding:11px 12px">' + esc(x.name) +
            ' <span class="dim">' + Math.round(S.coverageScore(x) * 100) + "% developed</span></button>";
        }).join("") +
        "</div>" +
        '<p class="dim" style="margin:12px 2px 0">Result &mdash; ' + esc(absorb.name) +
        " is absorbed and disappears from the library:</p>" +
        previewFieldsHTML(merged) +
        '<div style="height:12px"></div>' +
        '<button class="btn btn-primary btn-big" id="mgGo">Merge into ' + esc(keep.name) + "</button>" +
        '<button class="btn btn-ghost btn-big" id="mgNo">Keep them separate</button>'
      );
      $("#mgName").addEventListener("click", function (e) {
        var btn = e.target.closest("button"); if (!btn) return;
        keepSlug = btn.dataset.slug; buzz(); render();
      });
      bind("#mgNo", closeSheet);
      bind("#mgGo", function () {
        var absorbedName = absorb.name;
        var res = ST.absorbPart(keepSlug, absorb.slug);
        closeSheet(); buzz(12);
        renderParts();
        if (currentView === "map") renderMap();
        if (res) {
          openProfile(res.slug);
          toast(absorbedName + " merged into " + res.name);
        }
      });
    }
    render();
  }

  /* Pick another part, then reuse the map's relationship sheet. */
  function connectPart(slug) {
    pickPart("Connect " + ST.getPart(slug).name + " to which part?", function (other) {
      relationshipSheet(slug, other, function () { openProfile(slug); });
    }, false, slug);
  }

  /* ================= chat sessions ================= */
  var session = null; // {mode, slugs, material, system, messages, busy, closed}

  var MODE_TITLES = {
    intake: "Intake interview", checkin: "Check-in", mapping: "Relationship mapping", talk: "Conversation",
    embody: "Embodied reaction", meeting: "Table meeting"
  };

  function buildSystem(mode, slugs, material) {
    var parts = slugs.map(ST.getPart).filter(Boolean);
    var sys =
      mode === "intake" ? T.intake() :
      mode === "checkin" ? T.checkin(parts[0], ST.listParts()) :
      mode === "mapping" ? T.mapping(parts, ST.listParts()) :
      mode === "embody" ? T.embody(parts[0], material, ST.listParts()) :
      mode === "talk" ? T.talk(ST.listParts(), ST.state.table, ST.state.journal) :
      T.meeting(parts, material, ST.state.table, ST.listParts());
    var plan = T.groundingBlock(ST.state.plan);
    if (plan) sys += "\n\n" + plan;
    /* Copy-prompt sessions always carried pacing rules; live ones never did,
       so voice mode got the written cadence read aloud fast. */
    return ST.state.settings.voiceOn ? sys + "\n\n" + T.voicePacing() : sys;
  }

  /* ---------- the parts take their seats ----------
     A meeting is the one thing in this app where several parts are in the
     room at once, and it used to begin the way every other screen begins -
     a panel slides in and a model starts typing. This is the pause before
     that: the room is named, the parts arrive one at a time, and only then
     does the conversation open. It is short, skippable, and skipped entirely
     for anyone who has asked for reduced motion. */
  function seatingCeremony(slugs, done) {
    var t = ST.state.table;
    var parts = slugs.map(ST.getPart).filter(Boolean);
    var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!parts.length || reduced) { done(); return; }

    var el = $("#seating");
    var timers = [];
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      el.classList.add("hidden");
      el.classList.remove("go");
      done();
    }

    // the room arrives first - its photo, if it has one, then its name
    var photo = $("#seatingPhoto");
    photo.innerHTML = P.has(t) ? P.face(t) : "";
    photo.classList.toggle("hidden", !P.has(t));
    $("#seatingRoom").textContent = t.name || "The room";
    $("#seatingLine").textContent = "";
    $("#seatingChairs").innerHTML = parts.map(function (p, i) {
      return '<span class="chair" style="--d:' + (i * 340 + 260) + 'ms">' +
        '<span class="chair-i' + P.cls(p) + '">' + P.face(p) + "</span>" +
        '<span class="chair-n">' + esc(p.name) + "</span></span>";
    }).join("");

    el.classList.remove("hidden");
    // next frame, so the entrance animations actually run from their start
    requestAnimationFrame(function () { el.classList.add("go"); });
    buzz(14);

    var last = parts.length * 340 + 260;
    timers.push(setTimeout(function () {
      $("#seatingLine").textContent = parts.length === 1
        ? "one part is here"
        : "everyone is seated";
    }, last));
    timers.push(setTimeout(finish, last + 900));

    el.onclick = finish;
    $("#seatingSkip").onclick = function (e) { e.stopPropagation(); finish(); };
  }

  /* Where a session happens, in order: here, on an API key the person
     connected back when the app took them; in the AI app they linked then
     (Claude, ChatGPT, Gemini), through their private link; as a prompt to
     copy, once they have chosen that; otherwise here, on the free AI - after
     the one-time notice - or, with no free AI to be had, as a prompt to copy. */
  function startSession(mode, slugs, material) {
    closeSheet();
    var s = ST.state.settings;
    if (LLM.configured(s.ai)) { runHere(mode, slugs, material); return; }
    if (s.provider !== "manual") { linkedSession(mode, slugs, material); return; }
    var copy = function () {
      // a meeting can still run with nobody in the guide's chair: each
      // seated part answered by the person in turn, no key and no detour
      if (mode === "meeting") meetingModeSheet(slugs, material);
      else manualSession(mode, slugs, material);
    };
    if (s.copyPrompt || !LLM.freeReady()) { copy(); return; }
    hereFree(mode, slugs, material, copy);
  }

  /* Here, on the free AI - after the one-time notice, the first time. copy
     is the other way the notice offers; without it, it offers none. */
  function hereFree(mode, slugs, material, copy) {
    var begin = function () { runHere(mode, slugs, material); };
    if (ST.state.settings.freeAi === "on") begin();
    else setTimeout(function () { window.IFS.ui.connect.offerFree(begin, copy); }, 230);
  }

  function runHere(mode, slugs, material) {
    var begin = function () {
      session = {
        mode: mode, slugs: slugs, material: material || "",
        system: buildSystem(mode, slugs, material),
        messages: [], busy: false, closed: false
      };
      openChatPanel(session, false);
    };
    if (mode === "meeting") seatingCeremony(slugs, begin);
    else begin();
  }

  /* Rebuild a checkpointed session (drafts survive tab death / app close). */
  function resumeDraft() {
    var d = ST.state.draft;
    if (!d) return;
    if (!LLM.configured(sessionAi())) {
      if (LLM.freeReady()) window.IFS.ui.connect.offerFree(resumeDraft);
      else toast("The free AI isn't available right now - try again later to pick this session up");
      return;
    }
    var slugs = (d.slugs || []).filter(function (sl) { return !!ST.getPart(sl); });
    if (d.mode !== "intake" && d.mode !== "talk" && !slugs.length) {
      ST.clearDraft(); renderParts();
      toast("That draft's part no longer exists - draft removed");
      return;
    }
    session = {
      mode: d.mode, slugs: slugs, material: d.material || "",
      system: buildSystem(d.mode, d.mode === "intake" || d.mode === "talk" ? [] : slugs, d.material || ""),
      messages: (d.messages || []).slice(), busy: false, closed: false
    };
    openChatPanel(session, true);
  }

  function saveDraft() {
    if (!session || session.closed) return;
    ST.setDraft({
      mode: session.mode, slugs: session.slugs, material: session.material,
      messages: session.messages, updated: S.todayISO(),
      title: MODE_TITLES[session.mode]
    });
  }

  function openChatPanel(sess, replay) {
    var s = ST.state.settings;
    var on = sessionAi();
    var partNames = sess.slugs.map(function (sl) { var p = ST.getPart(sl); return p ? p.name : sl; }).join(", ");
    var voiceCapable = V.canSpeak() || V.canListen();
    openPanel(
      MODE_TITLES[sess.mode],
      partNames || (sess.mode === "talk" ? "an open conversation" : "a new part"),
      '<div class="chat">' +
      '<button class="groundbtn" id="groundBtn">' + icon("anchor", 14) + "<span>Ground me</span></button>" +
      '<div class="chat-scroll" id="chatScroll">' +
      '<div class="msg system-note">' + (on.provider === "free" ? "Session on " : "Private session · ") + esc(LLM.label(on)) + " · saved as you go · you can stop anytime</div>" +
      "</div>" +
      '<div class="voice-orb idle" id="voiceOrb" aria-live="polite"><i></i><span class="vo-label"></span></div>' +
      '<div class="chat-input">' +
      (V.canListen() ? '<button class="micbtn" id="chatMic" aria-label="Dictate">&#127908;</button>' : "") +
      '<textarea id="chatBox" rows="1" aria-label="Your reply, as yourself or as the part" placeholder="' + (V.canListen() ? "Type or speak…" : "Type a reply…") + '"></textarea>' +
      '<button class="sendbtn" id="chatSend" aria-label="Send">&#8593;</button>' +
      "</div></div>",
      (voiceCapable ? '<button class="btn btn-soft voicebtn' + (s.voiceOn ? " voice-on" : "") + '" id="voiceToggle" aria-label="Voice mode" aria-pressed="' + (s.voiceOn ? "true" : "false") + '">' + icon("speaker", 18) + "</button>" : "") +
      '<button class="btn btn-soft" id="endSession" style="padding:8px 14px;font-size:.8rem">End &amp; save</button>',
      function () {
        if (session && session.messages.length && !session.closed) {
          if (!confirm("Pause this session? It stays saved as a draft - resume it anytime from the Parts tab.")) return false;
        }
        V.stopSpeaking(); V.stopListening();
        session = null;
        renderParts();
        return true;
      }
    );
    $("#groundBtn").addEventListener("click", showGrounding);
    $("#endSession").addEventListener("click", endSession);
    var box = $("#chatBox");
    box.addEventListener("input", function () {
      box.style.height = "auto";
      box.style.height = Math.min(box.scrollHeight, 130) + "px";
    });
    box.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && matchMedia("(min-width: 760px)").matches) {
        e.preventDefault(); sendChat();
      }
    });
    $("#chatSend").addEventListener("click", sendChat);
    var mic = $("#chatMic");
    if (mic) mic.addEventListener("click", function () {
      if (V.isListening()) { V.stopListening(); micState(false); }
      else startDictation(false);
    });
    var vt = $("#voiceToggle");
    if (vt) vt.addEventListener("click", function () {
      s.voiceOn = !s.voiceOn; ST.save();
      vt.classList.toggle("voice-on", s.voiceOn);
      vt.setAttribute("aria-pressed", s.voiceOn ? "true" : "false");
      buzz();
      /* the pacing rules ride in the system prompt, so toggling mid-session
         has to rebuild it or the model keeps the cadence it started with */
      if (session) session.system = buildSystem(session.mode, session.slugs, session.material);
      if (s.voiceOn) {
        toast(V.canListen() ? "Voice mode: replies are spoken, mic opens after each one"
                            : "Voice mode: replies are spoken aloud (no mic support in this browser)");
        if (V.canListen() && !session.busy) startDictation(true);
      } else {
        V.stopSpeaking(); V.stopListening(); micState(false);
        toast("Voice mode off");
      }
    });

    /* First time in a live session, say what is about to happen before it
       happens - a meeting and an interview ask different things of the person
       sitting there, so they get different cues. */
    var cue = document.createElement("div");
    cue.className = "chat-coach";
    $("#chatScroll").appendChild(cue);
    if (!mountCoach(cue, sess.mode === "meeting" ? "meeting" : "session")) cue.remove();

    if (replay) {
      sess.messages.forEach(function (m) {
        if (!m.hidden) addMsg(m.role, m.role === "assistant" ? stripFences(m.text) : m.text);
      });
    } else {
      // kick off: the model opens the session
      pump("Please begin the session.", true);
    }
  }

  function addMsg(role, text) {
    var scroll = $("#chatScroll");
    if (!scroll) return null;
    var div = document.createElement("div");
    div.className = "msg " + role;
    scroll.appendChild(div);
    setMsgText(div, text);
    return div;
  }

  function setMsgText(div, text) {
    var isAssistant = div.classList.contains("assistant");
    if (isAssistant && session && session.mode === "meeting") {
      div.innerHTML = renderVoices(text);
    } else {
      div.innerHTML = "";
      var b = document.createElement("div");
      b.className = "bubble";
      b.textContent = text;
      div.appendChild(b);
    }
    var scroll = $("#chatScroll");
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  /* Table meetings: split an assistant turn into per-speaker voice bubbles
     wherever the model wrote "**Name:**". Falls back to a plain bubble. */
  var VOICE_PALETTE = ["#7c9ce8", "#e87c6a", "#b48ce8", "#7fc98b", "#e8b45a", "#6ac4c9"];
  function voiceColor(name) {
    if (/^self$/i.test(name)) return "var(--self)";
    if (session) {
      for (var i = 0; i < session.slugs.length; i++) {
        var p = ST.getPart(session.slugs[i]);
        if (p && p.name.toLowerCase() === name.toLowerCase()) return VOICE_PALETTE[i % VOICE_PALETTE.length];
      }
    }
    var h = 0;
    for (var j = 0; j < name.length; j++) h = (h * 31 + name.charCodeAt(j)) >>> 0;
    return VOICE_PALETTE[h % VOICE_PALETTE.length];
  }

  /* A meeting reads as a group chat: every part's initial and name sit above
     its own message, in that part's colour, the way a room full of people
     talking is legible and a wall of prose is not. Two lines in a row from
     the same speaker merge under one header rather than repeating it.
     No entrance animation here on purpose - this re-runs on every streamed
     chunk, and anything that animates would restart on each one. */
  function renderVoices(text) {
    var segs = MD.splitVoices(text);
    if (!segs.some(function (s) { return s.name; })) {
      return '<div class="bubble">' + esc(text) + "</div>";
    }
    var groups = [];
    segs.forEach(function (s) {
      var body = s.text.trim();
      if (s.name && !body) return;              // a name with nothing after it yet
      var prev = groups[groups.length - 1];
      if (prev && prev.name && s.name && prev.name.toLowerCase() === s.name.toLowerCase()) {
        prev.text += "\n\n" + body;
        return;
      }
      groups.push({ name: s.name, text: body });
    });
    return groups.filter(function (g) { return g.name || g.text; }).map(function (g) {
      if (!g.name) return '<div class="bubble">' + esc(g.text) + "</div>";
      var selfV = /^self$/i.test(g.name);
      // a part speaks under its own face; Self, and a name the model made up, have none
      var who = P.partNamed(g.name) || { name: g.name };
      return '<div class="voice' + (selfV ? " self-voice" : "") + '" style="--vc:' + voiceColor(g.name) + '">' +
        '<span class="vhead"><span class="vava' + P.cls(who) + '">' + P.face(who) + "</span>" +
        '<span class="vname">' + esc(g.name) + "</span></span>" +
        '<span class="vbody">' + esc(g.text) + "</span></div>";
    }).join("");
  }

  /* ---------- voice mode ---------- */
  function micState(on) {
    var mic = $("#chatMic");
    if (mic) mic.classList.toggle("listening", !!on);
  }

  /* One dictation turn. autoSend: hands-free voice mode sends the final
     transcript itself; manual mic taps leave it in the box to review. */
  function startDictation(autoSend) {
    if (!session || V.isListening()) return;
    var sess = session;
    micState(true);
    var ok = V.listen({
      onInterim: function (t) {
        var box = $("#chatBox");
        if (box && session === sess) { box.value = t; box.dispatchEvent(new Event("input")); }
      },
      onEnd: function (finalText) {
        micState(false);
        if (session !== sess) return;
        var box = $("#chatBox");
        if (box && finalText) { box.value = finalText; box.dispatchEvent(new Event("input")); }
        if (autoSend && finalText && ST.state.settings.voiceOn && !sess.busy) sendChat();
      },
      onError: function (msg) { micState(false); toast(msg); },
      onInterrupt: function () { toast("Heard that - the mic will wait longer before it closes"); }
    });
    if (!ok) micState(false);
  }

  /* Whose turn it is, said without words. In voice mode the person is often
     not looking at the screen, but when they do glance down this is the one
     thing they need to know. */
  function voiceState(state) {
    var el = $("#voiceOrb");
    if (!el) return;
    el.className = "voice-orb " + (state || "idle");
    el.querySelector(".vo-label").textContent =
      state === "speaking" ? "speaking" :
      state === "listening" ? "listening" :
      state === "thinking" ? "thinking" : "";
    micState(state === "listening");
  }

  /* After an assistant reply in voice mode: speak it with the microphone
     already open, so cutting in works and the turn passes without a tap. */
  function voiceAfterReply(sess, reply) {
    if (!ST.state.settings.voiceOn || session !== sess) return;
    V.exchange(stripFences(reply), {
      onState: function (st) { if (session === sess) voiceState(st); },
      onInterim: function (t) {
        var box = $("#chatBox");
        if (box && session === sess) { box.value = t; box.dispatchEvent(new Event("input")); }
      },
      onBargeIn: function () { buzz(12); },   // felt, so it is clear the voice stopped for them
      onInterrupt: function () { toast("Heard that - the mic will wait longer before it closes"); },
      onEnd: function (finalText) {
        if (session !== sess || sess.closed) return;
        var box = $("#chatBox");
        if (box && finalText) { box.value = finalText; box.dispatchEvent(new Event("input")); }
        if (finalText && ST.state.settings.voiceOn && !sess.busy) sendChat();
      },
      onError: function (msg) { voiceState("idle"); toast(msg); }
    });
  }

  function typingEl() {
    var scroll = $("#chatScroll");
    var div = document.createElement("div");
    div.className = "msg assistant";
    div.innerHTML = '<div class="bubble typing"><i></i><i></i><i></i></div>';
    scroll.appendChild(div);
    scroll.scrollTop = scroll.scrollHeight;
    return div;
  }

  function setBusy(b) {
    if (!session) return;
    session.busy = b;
    var send = $("#chatSend");
    if (send) send.disabled = b;
  }

  /* Show streamed text as it arrives, but never stream a raw profile block
     into view - cut at the first fence. */
  function previewText(t) {
    var i = t.indexOf("```");
    return i < 0 ? t : t.slice(0, i).trim() + "\n… writing the profile …";
  }

  async function pump(userText, hidden) {
    if (!session || session.busy) return null;
    var sess = session;
    sess.messages.push({ role: "user", text: userText, hidden: !!hidden });
    var userBubble = hidden ? null : addMsg("user", userText);
    setBusy(true);
    if (ST.state.settings.voiceOn) voiceState("thinking");
    var tip = typingEl();
    var live = null;
    try {
      var reply = await LLM.chatStream(sessionAi(), sess.system,
        sess.messages.map(function (m) { return { role: m.role, text: m.text }; }),
        function (fullText) {
          if (session !== sess) return;
          if (!live) { tip.remove(); live = addMsg("assistant", ""); }
          setMsgText(live, previewText(fullText));
        });
      sess.messages.push({ role: "assistant", text: reply });
      if (session === sess) {
        if (live) setMsgText(live, stripFences(reply));
        else { tip.remove(); addMsg("assistant", stripFences(reply)); }
        buzz(6);
        if (!hidden || sess.messages.length <= 2) voiceAfterReply(sess, reply);
      }
      saveDraft();
      return reply;
    } catch (e) {
      if (tip.parentNode) tip.remove();
      if (live) live.remove();
      sess.messages.pop(); // let them retry the same turn
      if (userBubble) userBubble.remove();
      if (!hidden && session === sess) {
        var box = $("#chatBox");
        if (box) { box.value = userText; box.dispatchEvent(new Event("input")); }
      }
      var note = document.createElement("div");
      note.className = "msg system-note";
      note.textContent = e.message;
      // the free AI busy, or used up for the day: the session can still be held elsewhere
      if (sessionAi().provider === "free") {
        var elsewhere = document.createElement("button");
        elsewhere.className = "linkbtn";
        elsewhere.textContent = "Hold this session in another AI chat instead";
        elsewhere.addEventListener("click", function () { manualSession(sess.mode, sess.slugs, sess.material); });
        note.appendChild(document.createElement("br"));
        note.appendChild(elsewhere);
      }
      var scroll = $("#chatScroll");
      if (scroll) { scroll.appendChild(note); scroll.scrollTop = scroll.scrollHeight; }
      return null;
    } finally {
      if (session === sess) setBusy(false);
    }
  }

  function stripFences(text) {
    // don't render giant profile blocks inside chat bubbles
    return text.replace(/```(?:markdown|md|yaml)?\s*\n[\s\S]*?```/g, "— profile updated —").trim();
  }

  function sendChat() {
    var box = $("#chatBox");
    var v = box.value.trim();
    if (!v || !session || session.busy) return;
    V.stopSpeaking(); V.stopListening(); micState(false);
    box.value = ""; box.style.height = "auto";
    buzz();
    pump(v);
  }

  async function endSession() {
    if (!session || session.busy) return;
    V.stopSpeaking(); V.stopListening(); micState(false);
    var sess = session;
    var interviewish = ["intake", "checkin", "mapping", "talk"].indexOf(sess.mode) >= 0;
    var reply = null;
    if (interviewish && sess.messages.length > 1) {
      toast("Closing gently and writing the profile...");
      reply = await pump(T.CLOSE_INSTRUCTION, true);
      if (!session) return; // user navigated away mid-close
      if (reply == null) { closeFailedSheet(); return; } // nothing lost - offer retry
    }
    if (!session) return;
    finalizeSession(sess, reply, interviewish);
  }

  /* The close call failed (rate limit, network). The conversation is intact
     and checkpointed - give real choices instead of silently dropping work. */
  function closeFailedSheet() {
    openSheet(
      '<h2 class="sheet-title serif">The profile didn\'t get written</h2>' +
      '<p class="dim">The AI call failed while closing (the error is in the chat). Nothing is lost &mdash; the whole conversation is still here and saved as a draft.</p>' +
      '<button class="btn btn-primary btn-big" id="closeRetry">Try closing again</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn btn-soft btn-big" id="closeSaveOnly">Save the transcript without a profile</button>' +
      '<p class="dim" style="margin:8px 2px">You can extract the profile from a saved transcript later, under Settings &rarr; Your data.</p>' +
      '<button class="btn btn-ghost btn-big" id="closeStay">Keep talking instead</button>'
    );
    bind("#closeRetry", function () { closeSheet(); endSession(); });
    bind("#closeSaveOnly", function () {
      closeSheet();
      if (session) finalizeSession(session, null, true);
    });
    bind("#closeStay", closeSheet);
  }

  /* What the model wrote, merged onto what's already stored - straight in,
     nothing to confirm, and nothing the closing reply left out is lost
     (integrate.js, which writes conversations into parts the same way). */
  var saveMerge = IN.saveMerge;

  /* A session held here leaves a dated line on each part it was about, even
     when the closing reply's profile skipped its sessions entry or never
     arrived - otherwise the profile shows no sign it happened. */
  function stampSession(sess) {
    if (sess.mode !== "checkin" && sess.mode !== "mapping") return;
    var today = S.todayISO();
    sess.slugs.forEach(function (sl) {
      var p = ST.getPart(sl);
      if (!p) return;
      var has = (p.sessions || []).some(function (x) { return x.date === today && x.mode === sess.mode; });
      if (has) return;
      p.sessions.push({ date: today, mode: sess.mode, categories: [], note: MODE_TITLES[sess.mode] + " in the app - transcript in Past sessions" });
      ST.upsertPart(p);
    });
  }

  function finalizeSession(sess, reply, interviewish) {
    sess.closed = true;

    var incoming = [];
    var noted = false;
    if (reply) {
      try { incoming = MD.extractProfiles(reply); } catch (e) { console.error(e); }
      // an open conversation leaves a note behind, so the next one remembers it
      var note = sess.mode === "talk" ? MD.extractJournal(reply) : null;
      // the note lands on every part it names (store.linkJournal)
      var journalId = note ? ST.addJournal({ summary: note.summary, parts: note.parts, via: "app" }) : null;
      noted = !!journalId;
    }
    // log meeting/embody sessions on the parts without profile rewrite
    if (!interviewish) {
      sess.slugs.forEach(function (sl) {
        var p = ST.getPart(sl);
        if (!p || !S.readiness(p).ready) return;
        p.sessions.push({ date: S.todayISO(), mode: "meeting", categories: [], note: MODE_TITLES[sess.mode] });
        ST.upsertPart(p);
      });
    }

    // save transcript
    var visible = sess.messages.filter(function (m) { return !m.hidden; });
    var transcriptId = "";
    if (visible.length) {
      var text = visible.map(function (m) {
        return (m.role === "user" ? "YOU: " : "GUIDE: ") + m.text;
      }).join("\n\n");
      transcriptId = ST.addTranscript({
        date: S.todayISO(), mode: sess.mode,
        title: MODE_TITLES[sess.mode] + (sess.slugs.length ? " · " + sess.slugs.map(function (sl) { var p = ST.getPart(sl); return p ? p.name : sl; }).join(", ") : ""),
        parts: sess.slugs, text: text, journal: journalId || undefined
      });
    }

    /* A meeting used to leave nothing behind but a transcript filed away
       under Settings, so the one event where the whole system sat down
       together was also the one that vanished fastest. Keep a card: who was
       there, what was on the table, where each part landed, and what Self
       made of it. Built from the transcript, so it costs no extra call.
       Colours are resolved while `session` is still live, which is what makes
       the card match the meeting the person just watched. */
    var meetingId = "";
    if (sess.mode === "meeting") {
      var names = sess.slugs.map(function (sl) { var p = ST.getPart(sl); return p ? p.name : sl; });
      var turns = sess.messages.filter(function (m) { return m.role === "assistant" && !m.hidden; })
        .map(function (m) { return stripFences(m.text); });
      var sum = MD.summarizeMeeting(turns, names);
      if (sum.voices.length || sum.synthesis) {
        sum.voices.forEach(function (v) { v.color = voiceColor(v.name); });
        meetingId = ST.addMeeting({
          date: S.todayISO(),
          topic: MD.firstSentences(sess.material, 1, 90),
          parts: sess.slugs.slice(),
          voices: sum.voices,
          synthesis: sum.synthesis,
          transcript: transcriptId
        });
      }
    }
    ST.clearDraft();
    var wasMeeting = sess.mode === "meeting";
    /* The last question of the script, and the only one that changes the map:
       who felt what toward whom by the end. Offered rather than asked, like
       everything else here, and read off the slugs before the session is
       dropped. */
    var roundSlugs = wasMeeting ? sess.slugs.slice() : [];
    session = null;
    panelOnClose = null;
    closePanel();
    renderParts();
    if (wasMeeting) window.IFS.ui.renderTable();   // the new card belongs on the tab behind this

    var round = function (delay) {
      if (roundSlugs.length < 2) return false;
      setTimeout(function () { window.IFS.ui.offerRound(roundSlugs, meetingId); }, delay);
      return true;
    };

    var saved = incoming.length ? saveMerge(incoming) : [];
    stampSession(sess);
    /* Every part the conversation's note names is written into, not just
       logged. Whichever the closing reply skipped get one more call, with
       the transcript, straight after - nothing to tap. */
    if (sess.mode === "talk" && transcriptId) {
      var named = noted ? slugsOf(note.parts) : [];
      var done = saved.map(function (p) { return p.slug; });
      ST.markIntegrated(transcriptId, done);
      var missing = named.filter(function (sl) { return done.indexOf(sl) < 0; });
      if (missing.length) setTimeout(function () { followUpIntegrate(transcriptId, missing); }, 1200);
    }
    /* A check-in or a mapping is about the parts it was started with. One its
       closing reply left without an update - a model that ran out of room, or
       bent the profile file until it no longer read - is written in from the
       transcript the same way, straight after. For a mapping that is how the
       relationship reaches both parts even when the reply only had room for
       one. */
    else if ((sess.mode === "checkin" || sess.mode === "mapping") && transcriptId && reply) {
      var wrote = saved.map(function (p) { return p.slug; });
      ST.markIntegrated(transcriptId, wrote);
      var skipped = sess.slugs.filter(function (sl) { return wrote.indexOf(sl) < 0 && ST.getPart(sl); });
      if (skipped.length) setTimeout(function () { followUpIntegrate(transcriptId, skipped); }, 1200);
    }
    renderParts();
    var where = saved.map(function (p) { return p.name; });
    if (noted) {
      (note.parts || []).forEach(function (who) {
        var p = ST.getPart(who) || ST.listParts().filter(function (x) { return x.name.toLowerCase() === String(who).toLowerCase(); })[0];
        if (p && where.indexOf(p.name) < 0) where.push(p.name);
      });
    }
    toast(where.length ? "Saved to " + where.join(", ") + " and Past sessions" : "Saved to Past sessions (in your profile menu)");
    if (round(saved.length ? 500 : 700)) return;
    // one part, freshly deepened, still floating alone -> offer to connect it
    var lone = saved.length === 1 ? ST.getPart(saved[0].slug) : null;
    if (lone && !(lone.relationships || []).length && ST.listParts().length > 1) {
      setTimeout(function () { afterGathering(lone.slug, null); }, 400);
    }
  }

  /* ---------- a conversation, written into its parts ---------- */
  function slugsOf(list) {
    var out = [];
    (list || []).forEach(function (who) {
      var w = String(who).trim().toLowerCase();
      var p = ST.getPart(w) || ST.listParts().filter(function (x) { return x.name.toLowerCase() === w; })[0];
      if (p && out.indexOf(p.slug) < 0) out.push(p.slug);
    });
    return out;
  }

  /* The names of these parts that the conversation from `date` has not
     reached yet - after a failed call, the ones written before it have. */
  function notYet(slugs, date) {
    return slugs.map(ST.getPart).filter(function (p) { return p && !IN.updatedOn(p, date); })
      .map(function (p) { return p.name; }).join(", ");
  }

  async function followUpIntegrate(transcriptId, slugs) {
    var t = ST.state.transcripts.filter(function (x) { return x.id === transcriptId; })[0];
    if (!t || !LLM.configured(sessionAi())) return;
    // a conversation is tried again when the app opens; a check-in or mapping
    // is not, but its transcript stays in Past sessions
    var later = t.mode === "talk" ? " - it will try again next time you open the app" : " - the transcript is in Past sessions";
    try {
      var saved = await IN.transcript(sessionAi(), t, slugs);
      if (saved.length) { renderParts(); toast("Added this conversation to " + saved.map(function (p) { return p.name; }).join(", ")); }
      else toast("The AI didn't write that conversation into the profile" + later);
    } catch (e) {
      renderParts();
      // a check-in's own line in the log reads as an update, so ask the transcript what landed
      var left = t.mode === "talk" ? notYet(slugs, t.date) : slugs.filter(function (sl) {
        return (t.integrated || []).indexOf(sl) < 0 && ST.getPart(sl);
      }).map(function (sl) { return ST.getPart(sl).name; }).join(", ");
      toast("Couldn't write it into " + left + " yet" + later);
    }
  }

  /* Conversations from before every part got an update - and any whose
     follow-up failed - are written in when the app opens, a few at a time.
     An old transcript carries no link to its note, so it is found by date
     and by which one actually talks about the part; the link is then kept.
     A part already holding a profile update from that day (anything but a
     conversation line or a notice) is left alone: it was written in then. */
  function transcriptFor(note, talks) {
    var same = talks.filter(function (t) { return t.date === note.date && (!t.journal || t.journal === note.id); });
    if (!same.length) return null;
    var keys = slugsOf(note.parts).map(function (sl) { return IN.nameKey(ST.getPart(sl).name); });
    var score = function (t) {
      var flat = IN.nameKey(t.text);
      return keys.filter(function (k) { return k && flat.indexOf(k) >= 0; }).length * 1e6 + (t.text || "").length;
    };
    return same.sort(function (a, b) { return score(b) - score(a); })[0];
  }

  var integrating = false;
  async function integratePending() {
    if (integrating || !LLM.configured(sessionAi())) return;
    integrating = true;
    try {
      var talks = ST.state.transcripts.filter(function (t) { return t.mode === "talk" && t.text; });
      var queue = [];
      ST.state.journal.forEach(function (j) {
        if (j.via !== "app" || !(j.parts || []).length) return;
        var t = talks.filter(function (x) { return x.journal === j.id; })[0] || transcriptFor(j, talks);
        if (!t) return;
        if (!t.journal) ST.linkTranscript(t.id, j.id);
        var tries = t.writeTries || {};
        var missing = slugsOf(j.parts).filter(function (sl) {
          return (tries[sl] || 0) < 3 && !IN.updatedOn(ST.getPart(sl), t.date);
        });
        if (missing.length) queue.push({ t: t, slugs: missing });
      });
      /* A meeting brought in from a file whose writing-in was cut short -
         offline, the day's allowance, the panel closed - is finished here. */
      ST.state.transcripts.forEach(function (t) {
        var left = window.IFS.meeting.pendingFor(t);
        if (left.length) queue.push({ t: t, slugs: left, meeting: true });
      });
      for (var i = 0; i < queue.length && i < 3; i++) {
        var names = queue[i].slugs.map(function (sl) { return ST.getPart(sl).name; }).join(", ");
        try {
          var saved = await IN.transcript(sessionAi(), queue[i].t, queue[i].slugs);
          renderParts();
          var what = queue[i].meeting ? " table meeting" : " conversation";
          toast(saved.length
            ? "Added your " + queue[i].t.date + what + " to " + saved.map(function (p) { return p.name; }).join(", ")
            : "Couldn't add your " + queue[i].t.date + what + " to " + names + " yet - trying again next time");
        } catch (e) {
          // offline or out of credit: try again next open, and say why
          renderParts();
          toast("Couldn't add your " + queue[i].t.date + (queue[i].meeting ? " table meeting to " + names : " conversation to " + notYet(queue[i].slugs, queue[i].t.date)) + ": " + (e.message || "the AI didn't answer"));
          break;
        }
      }
    } finally { integrating = false; }
  }

  /* ---------- manual (copy-prompt) mode ----------
     The page has one job: get the prompt into another chat and, for the
     modes that write profiles, the result back out. So the steps say what
     actually happens in each mode - a meeting or an embodied reaction never
     produces a profile to paste back - and the prompt itself sits folded
     away, because nobody needs to read four screens of instructions to
     copy them. */
  function manualSession(mode, slugs, material) {
    var parts = slugs.map(ST.getPart).filter(Boolean);
    var prompt = T.portable(mode, parts, material, ST.state.table, { roster: ST.listParts(), journal: ST.state.journal });
    var writes = mode === "intake" || mode === "checkin" || mode === "mapping" || mode === "talk";
    var names = parts.map(function (p) { return p.name; });
    var words = prompt.split(/\s+/).filter(Boolean).length;

    var finish =
      mode === "talk" ? [
        "<b>When you want to stop,</b> say &ldquo;let&rsquo;s close the session.&rdquo; It writes a short note of the conversation, and updates any part that came up.",
        "<b>Copy that reply and bring it back</b> with the button below, so the next conversation &mdash; here or there &mdash; remembers this one."
      ] : writes ? [
        "<b>When you want to stop,</b> say &ldquo;let&rsquo;s close the session.&rdquo; It thanks " +
          (names.length === 1 ? esc(names[0]) : "the part" + (mode === "mapping" ? "s" : "")) +
          " and writes the updated profile" + (mode === "mapping" ? "s" : "") + ".",
        "<b>Copy that reply and bring it back</b> with the button below. You&rsquo;ll see how it reads before it&rsquo;s saved, and it merges into what you already have rather than replacing it."
      ] : mode === "meeting" ? [
        "<b>The meeting ends with a round of the table</b> &mdash; each part says how it feels toward the others.",
        "<b>Bring the whole meeting back</b> with the button below &mdash; copy the chat, or save it as a .md file. Each part&rsquo;s profile is updated from what it said, the readings thicken the threads on the map, and a part that showed up for the first time can be added."
      ] : [
        "<b>Talk it through</b> with " + esc(names[0] || "the part") + " for as long as it helps. An embodied reaction doesn&rsquo;t change the profile, so there&rsquo;s nothing to bring back."
      ];
    var steps = [
      "<b>Copy the prompt.</b>",
      "<b>Start a new chat</b> in any AI you trust &mdash; Claude, ChatGPT, Gemini &mdash; and paste it. It opens the session on its own. Voice mode works too."
    ].concat(finish);

    var privacy = mode === "talk"
      ? "The prompt contains all your parts&rsquo; profiles and your recent conversation notes. "
      : names.length
      ? "The prompt contains " + esc(names.join(", ")) + (names.length === 1 ? "&rsquo;s profile" : "&rsquo;s profiles") +
        (material ? " and the material you added" : "") + ". "
      : "";
    privacy += "Whatever you paste is covered by that provider&rsquo;s data policy &mdash; a chat with memory switched off keeps it out of your other conversations.";

    openPanel(MODE_TITLES[mode], "copy-prompt mode",
      '<div class="profile">' +
      '<div class="card"><h3>How this works</h3><ol class="cp-steps">' +
      steps.map(function (x) { return "<li>" + x + "</li>"; }).join("") +
      "</ol></div>" +
      '<button class="btn btn-primary btn-big" id="copyPrompt">Copy the prompt</button>' +
      '<div style="height:10px"></div>' +
      (navigator.share ? '<button class="btn btn-soft btn-big" id="sharePrompt">Share to another app</button><div style="height:10px"></div>' : "") +
      (writes ? '<button class="btn btn-soft btn-big" id="pasteBack">' + (mode === "talk" ? "Bring the conversation back" : "Bring the updated profile back") + "</button>" : "") +
      (mode === "meeting" ? '<button class="btn btn-soft btn-big" id="bringMeeting">Bring the meeting back</button>' : "") +
      '<p class="dim cp-note">' + privacy + "</p>" +
      '<details class="card cp-prompt"><summary>Read the prompt <span class="dim">&middot; ' + words + " words</span></summary>" +
      '<div class="prose">' + esc(prompt) + "</div></details>" +
      (LLM.freeReady() ? '<button class="btn btn-ghost btn-big" id="cpHere">Talk here on Inner Table&rsquo;s free AI instead</button>' : "") +
      "</div>");
    $("#copyPrompt").addEventListener("click", function () {
      navigator.clipboard.writeText(prompt).then(function () {
        toast("Prompt copied - paste it into a new chat"); buzz();
        $("#copyPrompt").textContent = "Copied - copy again";
      }, function () { toast("Copy failed - open the prompt below and long-press it instead"); });
    });
    var sh = $("#sharePrompt");
    if (sh) sh.addEventListener("click", function () {
      navigator.share({ text: prompt }).catch(function () {});
    });
    bind("#pasteBack", importSheet);
    bind("#bringMeeting", function () { closePanel(); setTimeout(function () { window.IFS.ui.meetingImport.open(); }, 220); });
    bind("#cpHere", function () {
      ST.state.settings.copyPrompt = false;
      ST.save();
      hereFree(mode, slugs, material);
    });
  }

  /* ---------- a session handed to the person's linked AI ----------
     The app has no way to call Claude, ChatGPT or Gemini on the person's own account -
     only an API key would do that. What it has is their private link, which
     those apps run sessions through (start_session / save_session in
     api/bridge.js). So the session opens there, already asked for, and what
     it learns comes back here on the next sync. */
  var PROVIDER_NAMES = { anthropic: "Claude", openai: "ChatGPT", gemini: "Gemini" };

  function linkedSession(mode, slugs, material) {
    var s = ST.state.settings;
    var who = PROVIDER_NAMES[s.provider] || "your AI";
    var parts = slugs.map(ST.getPart).filter(Boolean);
    var title = MODE_TITLES[mode];
    var meeting = mode === "meeting";
    var page = function (inner) {
      openPanel(title, "in " + who, '<div class="profile">' + inner + "</div>");
    };
    page('<div class="card"><div class="prose dim">Checking your link&hellip;</div></div>');

    var go = function (token) {
      if (!token) {
        // the link was revoked (linking is no longer offered): sessions run the usual way now
        s.provider = "manual";
        ST.save();
        closePanel();
        toast(who + " isn't linked any more");
        startSession(mode, slugs, material);
        return;
      }
      var url = s.provider === "gemini" ? window.IFS.ui.linkAi.sessionUrl(token, mode, slugs, material) : "";
      var h = T.handoff(mode, parts.map(function (p) { return { slug: p.slug, name: p.name }; }), material, s.provider, url);
      var how = window.IFS.ui.linkAi.how(s.provider);
      var steps = [
        h.url ? "<b>Open " + esc(who) + ".</b> A new chat opens with the session already asked for &mdash; just send it."
              : "<b>Copy the message and open " + esc(who) + ".</b>",
        how.start || "",
        h.pasteNext ? "<b>Then paste what&rsquo;s on the table</b> &mdash; it was too long to send in the link. Copy it with the button below." : "",
        "<b>" + esc(who) + " runs the session</b> from your parts&rsquo; history" + (mode === "talk" ? " and your last conversations" : "") + ", the way this app would.",
        "<b>When you&rsquo;re done, say &ldquo;let&rsquo;s close.&rdquo;</b> It saves " +
          (meeting ? "the meeting and the round of the table" : mode === "embody" ? "nothing it doesn&rsquo;t need to &mdash; a reaction leaves the profile as it is" : mode === "talk" ? "a note of the conversation and anything new about your parts" : "the updated profile") +
          " to Inner Table" + (how.save ? " &mdash; " + how.save : "") + ", and you&rsquo;ll see &ldquo;Saved from your AI&rdquo; when you come back."
      ].filter(Boolean);
      page(
        '<div class="card"><h3>This session runs in ' + esc(who) + '</h3><ol class="cp-steps">' +
        steps.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ol>" +
        '<p class="dim cp-note">' + esc(who) + " follows the same session and safety guidance, and gets your grounding plan. Inner Table&rsquo;s own voice and saved drafts aren&rsquo;t there &mdash; and if it gets heavy, Ground me is one tap away on this app&rsquo;s home screen.</p></div>" +
        (h.url ? '<a class="btn btn-primary btn-big" id="lsOpen" href="' + esc(h.url) + '" target="_blank" rel="noopener">Open ' + esc(who) + "</a><div style=\"height:10px\"></div>"
          : how.home ? '<a class="btn btn-primary btn-big" id="lsCopyOpen" href="' + esc(how.home) + '" target="_blank" rel="noopener">Copy the message and open ' + esc(who) + "</a><div style=\"height:10px\"></div>" : "") +
        '<button class="btn ' + (h.url || how.home ? "btn-soft" : "btn-primary") + ' btn-big" id="lsCopy">Copy the message' + (how.home ? " again" : "") + '</button><div style="height:10px"></div>' +
        (h.pasteNext ? '<button class="btn btn-soft btn-big" id="lsCopyMat">Copy what&rsquo;s on the table</button><div style="height:10px"></div>' : "") +
        (s.provider === "gemini" ? '<p class="dim cp-note">Couldn&rsquo;t add Inner Table to Gemini? Paste the message anyway &mdash; Gemini can still read your parts, but can&rsquo;t save. Bring its closing reply back with Add a part.</p>' : "") +
        otherWays());
      bind("#lsOpen", function () { buzz(12); });
      // the link opens the chat; copying in the same tap keeps the clipboard allowed
      bind("#lsCopyOpen", function () {
        navigator.clipboard.writeText(h.message).then(function () { toast("Copied - paste it into the new " + who + " chat"); buzz(); },
          function () { toast("Copy failed - use Copy the message again"); });
      });
      bind("#lsCopy", function () {
        navigator.clipboard.writeText(h.message).then(function () { toast("Copied - paste it into a new " + who + " chat"); buzz(); },
          function () { toast("Copy failed"); });
      });
      bind("#lsCopyMat", function () {
        navigator.clipboard.writeText(h.pasteNext).then(function () { toast("Copied - paste it after the first message"); buzz(); },
          function () { toast("Copy failed"); });
      });
      bindOtherWays();
    };

    function otherWays() {
      return '<details class="card cp-prompt"><summary>Other ways to hold this session</summary>' +
        (LLM.freeReady() ? '<button class="btn btn-soft btn-big" id="lsFree">Talk here on Inner Table&rsquo;s free AI</button><div style="height:8px"></div>' : "") +
        (meeting ? '<button class="btn btn-soft btn-big" id="lsSelf">Hold it myself &mdash; I speak for each part</button><div style="height:8px"></div>' : "") +
        '<button class="btn btn-soft btn-big" id="lsManual">Copy-prompt mode &mdash; paste it into any AI chat</button></details>';
    }
    function bindOtherWays() {
      bind("#lsManual", function () { manualSession(mode, slugs, material); });
      bind("#lsSelf", function () { closePanel(); seatingCeremony(slugs, function () { selfMeeting(slugs, material); }); });
      bind("#lsFree", function () { hereFree(mode, slugs, material); });
    }

    window.IFS.ui.linkAi.currentToken().then(go, function () {
      // offline, or the server could not be asked: say so, and keep every other way open
      page('<div class="card"><h3>Couldn&rsquo;t reach your link</h3><div class="prose">Check your connection and try again &mdash; or hold this session another way.</div></div>' + otherWays());
      bindOtherWays();
    });
  }

  /* ---------- a meeting with no AI in the room ----------
     Offered as a choice when a meeting is started without a key configured:
     hold it right here, with the person speaking for every seated part in
     turn - the questionnaire's zero-config path, applied to the table. The
     user's typed lines stand in for the model's output, so the summary card,
     the transcript view and the closing round of the table all work the way
     they do for a live meeting. Self sits in as the voice that synthesizes,
     because the summary card reads byName["self"] as the meeting's closing
     read exactly like a live one does. */
  function meetingModeSheet(slugs, material) {
    openSheet(
      '<h2 class="sheet-title serif">How should this meeting run?</h2>' +
      '<p class="dim">With no AI here, a model can&rsquo;t host it. Two honest options:</p>' +
      '<button class="btn btn-primary btn-big" id="meetSelf">Hold it myself &mdash; I speak for each part</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn btn-soft btn-big" id="meetCopy">Copy-prompt mode &mdash; hold it in another AI chat</button>' +
      '<button class="btn btn-ghost btn-big" id="meetCancel">Not now</button>'
    );
    bind("#meetSelf", function () {
      closeSheet();
      seatingCeremony(slugs, function () { selfMeeting(slugs, material); });
    });
    bind("#meetCopy", function () { closeSheet(); manualSession("meeting", slugs, material); });
    bind("#meetCancel", closeSheet);
  }

  function selfMeeting(slugs, material) {
    var parts = slugs.map(ST.getPart).filter(Boolean);
    if (!parts.length) { toast("Nobody left at the table"); return; }
    var speakers = parts.concat([{ name: "Self" }]);
    var idx = 0;
    var lines = [];   // {name, text}, in the order they were spoken
    var saved = false;
    /* The meeting-close path reads the module `session`, so the self-run
       meeting lives there too - no system prompt, no model calls, and no
       draft checkpointing (there is nothing to resume mid-thought). */
    session = { mode: "meeting", slugs: slugs, material: material || "",
                system: "", messages: [], busy: false, closed: false };

    function bubbleHTML(name, text) {
      var selfV = /^self$/i.test(name);
      var who = P.partNamed(name) || { name: name };
      return '<div class="voice' + (selfV ? " self-voice" : "") + '" style="--vc:' + voiceColor(name) + '">' +
        '<span class="vhead"><span class="vava' + P.cls(who) + '">' + P.face(who) + '</span><span class="vname">' +
        esc(name) + "</span></span>" + '<span class="vbody">' + esc(text) + "</span></div>";
    }

    function paint() {
      var sp = speakers[idx % speakers.length];
      var scroll = $("#smScroll");
      scroll.innerHTML = lines.length
        ? lines.map(function (l) { return '<div class="msg assistant">' + bubbleHTML(l.name, l.text) + "</div>"; }).join("")
        : '<div class="prose none">' + esc(sp.name) + " speaks first</div>";
      scroll.scrollTop = scroll.scrollHeight;
      $("#smWho").innerHTML =
        '<span class="sm-ava' + P.cls(sp) + '" style="background:' + voiceColor(sp.name) + '">' + P.face(sp) + "</span>" +
        "<span>" + esc(sp.name) + " is speaking</span>";
      $("#smBox").placeholder = sp.name === "Self"
        ? "As Self, what do you make of all this?"
        : "As " + sp.name + " - what does it say?";
    }

    function speak() {
      var box = $("#smBox");
      var text = box.value.trim();
      if (!text) { toast("Say something first - or End & save when the room is done"); return; }
      var sp = speakers[idx % speakers.length];
      lines.push({ name: sp.name, text: text });
      box.value = "";
      box.style.height = "auto";
      idx++;
      paint();
      buzz(8);
    }

    // openPanel escapes its subtitle, so the dot is the character itself, not an entity
    openPanel("Table meeting", "no-AI \u00b7 you speak for each part",
      '<div class="chat">' +
      '<div class="prose dim" style="margin:0 2px 8px">' + esc(material) + "</div>" +
      '<div class="chat-scroll" id="smScroll" style="padding-top:8px"></div>' +
      '<div class="sm-who" id="smWho"></div>' +
      '<div class="chat-input">' +
      '<textarea id="smBox" rows="1" placeholder="What does it say?"></textarea>' +
      '<button class="sendbtn" id="smSend" aria-label="Say it">&#8593;</button>' +
      "</div></div>",
      '<button class="btn btn-soft" id="smNext" style="padding:8px 14px;font-size:.8rem">Next speaker</button>' +
      '<button class="btn btn-soft" id="smEnd" style="padding:8px 14px;font-size:.8rem">End &amp; save</button>',
      function () {
        if (lines.length && !saved) {
          if (!confirm("End this meeting without saving it?")) return false;
        }
        session = null;
        return true;
      }
    );
    var box = $("#smBox");
    box.addEventListener("input", function () {
      box.style.height = "auto";
      box.style.height = Math.min(box.scrollHeight, 130) + "px";
    });
    box.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && matchMedia("(min-width: 760px)").matches) {
        e.preventDefault(); speak();
      }
    });
    $("#smSend").addEventListener("click", speak);
    $("#smNext").addEventListener("click", function () { idx++; paint(); buzz(6); });
    $("#smEnd").addEventListener("click", function () {
      if (!lines.length) {
        saved = true; session = null; panelOnClose = null; closePanel();
        toast("No lines spoken - nothing to save");
        return;
      }
      /* The typed lines stand in for the model's turns, in the same
         "**Name:** text" shape the model writes - so the summary card, the
         transcript view and the round of the table work unchanged. */
      saved = true;
      session.messages = lines.map(function (l) {
        return { role: "assistant", text: "**" + l.name + ":** " + l.text, hidden: false };
      });
      finalizeSession(session, null, false);
    });
    paint();
  }

  /* ================= grounding ================= */
  var breathTimer = null;
  function showGrounding() {
    var g = $("#ground");
    window.IFS.ui.ground.render();
    g.classList.remove("hidden");
    g.scrollTop = 0;
    buzz(20);
    var label = $("#breathLabel");
    var phase = 0;
    label.textContent = "breathe in";
    clearInterval(breathTimer);
    breathTimer = setInterval(function () {
      phase = 1 - phase;
      label.textContent = phase ? "breathe out" : "breathe in";
    }, 4000);
  }
  function hideGrounding() {
    var g = $("#ground");
    g.classList.add("hidden");
    g.classList.remove("standalone");
    $("#groundResume").textContent = "Return to session";
    clearInterval(breathTimer);
  }
  /* The same pause, from the home screen: no session to return to, one way
     back to the day. */
  function groundAlone() {
    showGrounding();
    $("#ground").classList.add("standalone");
    $("#groundResume").textContent = "I'm back";
  }

  /* ================= map ================= */
  var mapTone = null;  // null = show everything, else "positive"|"negative"|"unknown"
  var keyOpen = false; // the key is closed until it is asked for

  /* The swatch a tone filter carries, and the dot the key button wears while
     that filter is the one switched on. Both are the map's own colours. */
  var TONE_SWATCH = {
    positive: '<i class="sw ln allied"></i>',
    negative: '<i class="sw ln polarized"></i>',
    unknown: '<i class="sw ln faint"></i>'
  };
  var TONE_COLOR = { positive: "var(--good)", negative: "var(--warn)", unknown: "var(--ink-faint)" };

  /* One row of the key: a swatch in the same 26px column the lines use, what
     it means, and a line under it saying why it looks like that. */
  function keyRow(swatch, label, sub) {
    return '<div class="lgrow">' + swatch + "<span>" + label +
      (sub ? "<small>" + sub + "</small>" : "") + "</span></div>";
  }

  /* The key. Its first section is the three tones, which are filters as well
     as a read on how much of the system is still unmapped; the rest is the
     map's vocabulary written out - what each thread style is saying, what a
     round of the table writes onto a thread that nobody has named, and what a
     part's colour and its fading mean. Rendered fresh on every open, because
     every count in it moves. */
  function renderLegend(parts) {
    var c = S.mapCounts(parts);

    var filter = function (tone) {
      return '<button class="lg' + (mapTone === tone ? " on" : "") + '" data-tone="' + tone + '">' +
        TONE_SWATCH[tone] + "<span>" + esc(S.TONE_LABELS[tone]) + "</span><b>" + c[tone] + "</b></button>";
    };

    /* The five schema edge types, in the order the relationship sheet offers
       them, plus the thread drawn for a pair nobody has answered for yet. */
    var named =
      keyRow('<i class="sw ln protects"></i>', "Protects",
             "the arrow points at the part being shielded") +
      keyRow('<i class="sw ln allied"></i>', "Allied",
             "they work together") +
      keyRow('<i class="sw ln polarized"></i>', "Polarized",
             "pulling opposite ways on the same thing") +
      keyRow('<i class="sw ln conflicts"></i>', "In conflict",
             "open friction between them") +
      keyRow('<i class="sw ln faint"></i>', "Not asked yet",
             "parts sharing a system already relate &mdash; tap the thread to name it") +
      keyRow('<i class="sw wedge"></i>', "Thicker",
             "more has been said about the pair &mdash; in a mapping session, at the table, or both") +
      keyRow('<i class="sw fade"></i>', "Fainter",
             "neither part, and neither the two together, has been sat with lately");

    /* What a round of the table does to the map: it gives a thread substance
       and a tone without anyone naming an edge type for it. */
    var felt =
      keyRow('<i class="sw ln felt warm"></i>', "Felt warm",
             "unnamed, and the readings came back warm or close") +
      keyRow('<i class="sw ln felt cool"></i>', "Felt cool",
             "unnamed, and the readings came back wary or hostile") +
      keyRow('<i class="sw ln felt"></i>', "Felt, neither way",
             "they sat together and it came out neutral, which is an answer");

    var scale = S.FEELINGS.map(function (f) {
      return keyRow('<i class="sw fdot ' + S.feelingTone(f.val) + '"></i>',
        "<b>" + esc(f.label) + "</b>", esc(f.blurb));
    }).join("");

    var readOut = c.readings
      ? c.readings + (c.readings === 1 ? " reading" : " readings") +
        " on " + c.rated + " of " + c.pairs + (c.pairs === 1 ? " pair" : " pairs")
      : "none taken yet";

    var note = '<p class="lg-note">At the end of a table meeting each part is asked, ' +
      "in its own voice, how it is feeling toward every other part in the room right now. " +
      "A reading is <b>directed</b> and dated &mdash; never mirrored onto the other part, because " +
      "what one feels is rarely what comes back &mdash; and it thickens the thread between them a " +
      "little more with every round, faster when <b>both</b> sides answer. " +
      (c.mutual
        ? c.mutual + (c.mutual === 1 ? " pair has" : " pairs have") + " answered both ways."
        : "A pair only one side has answered for is a claim, not yet an account.") +
      " A part may pass, and passing records nothing.</p>";

    var partRows =
      keyRow('<i class="sw dot self"></i>', "Self",
             "pinned at the top; everything else is arranged around it") +
      keyRow('<i class="sw dot manager"></i>', "Manager", "a proactive protector") +
      keyRow('<i class="sw dot firefighter"></i>', "Firefighter", "a reactive protector") +
      keyRow('<i class="sw dot exile"></i>', "Exile", "a young hurt part the protectors shield") +
      keyRow('<i class="sw dot unknown"></i>', "Not typed yet", "") +
      keyRow('<i class="sw dot lit"></i>', "Sat with lately",
             "it keeps a light on; a part left alone recedes without leaving") +
      (ST.state.table.built
        ? keyRow('<i class="sw fade"></i>', "Distance from Self",
                 "once a table exists, where a part sits is how far out it is drawn")
        : "");

    $("#mapLegend").innerHTML =
      '<header class="lg-head"><h3 class="serif" id="mapLegendTitle">Map key</h3>' +
      '<button class="iconbtn" id="lgClose" aria-label="Close the key">&times;</button></header>' +
      '<div class="lg-body">' +
      '<section><h4>Threads <small>tap to filter</small></h4>' +
      filter("positive") + filter("negative") + filter("unknown") +
      '<div class="lg-hint">' +
      (mapTone ? "tap it again to show every thread" : "showing all " + c.pairs +
        (c.pairs === 1 ? " pair" : " pairs") + " &middot; " + c.named + " named") +
      "</div></section>" +
      "<section><h4>What a thread says</h4>" + named + "</section>" +
      '<section><h4>Round the table <small>' + readOut + "</small></h4>" +
      felt + scale + note + "</section>" +
      "<section><h4>Parts</h4>" + partRows +
      (G.placedCount()
        ? '<button class="btn btn-soft lg-unpin" id="lgUnpin">Let moved parts float again</button>'
        : '<div class="lg-hint">drag a part to place it &mdash; it stays where you leave it</div>') +
      "</section>" +
      "</div>";

    $("#lgClose").addEventListener("click", closeKey);
    var unpin = $("#lgUnpin");
    if (unpin) unpin.addEventListener("click", function () { G.unpinAll(); buzz(); renderMap(); });
    document.querySelectorAll("#mapLegend .lg").forEach(function (el) {
      el.addEventListener("click", function () {
        mapTone = mapTone === el.dataset.tone ? null : el.dataset.tone;
        buzz();
        G.refresh();
        renderLegend(ST.listParts());
        setKeyButton();
      });
    });
  }

  /* Closed, the button still has to say whether a filter is on: a map drawing
     a third of its threads with the reason folded away is a bug report. */
  function setKeyButton() {
    var btn = $("#mapKeyBtn");
    if (!btn) return;
    btn.classList.toggle("filtered", !!mapTone);
    btn.setAttribute("aria-expanded", keyOpen ? "true" : "false");
    $("#mapKeyLabel").textContent = mapTone ? S.TONE_LABELS[mapTone] : "Key";
    $("#mapKeySwatch").style.background = mapTone ? TONE_COLOR[mapTone] : "";
  }

  function openKey() {
    keyOpen = true;
    renderLegend(ST.listParts());
    $("#mapLegend").classList.remove("hidden");
    $("#mapLegendScrim").classList.remove("hidden");
    $("#mapWrap").classList.add("key-open");
    setKeyButton();
    buzz();
    $("#mapLegend").focus();
  }

  function closeKey() {
    if (!keyOpen) return;
    keyOpen = false;
    $("#mapLegend").classList.add("hidden");
    $("#mapLegendScrim").classList.add("hidden");
    $("#mapWrap").classList.remove("key-open");
    setKeyButton();
  }

  /* The button and the part card share the bottom of the screen, so the key
     steps aside while a part is focused - and takes any open panel with it. */
  function showKeyButton(on) {
    if (!on) closeKey();
    $("#mapKeyBtn").classList.toggle("hidden", !on);
  }

  function renderMap() {
    var parts = ST.listParts();
    var svg = $("#swarmSvg");
    var has = parts.length > 0;
    // the threads only make sense once there is more than one part to string
    // them between, so the cue waits for the map to have something to say
    if (parts.length > 1) renderCoach("#mapCoach", "map");
    else $("#mapCoach").innerHTML = "";
    mapTone = null;
    closeKey();
    setKeyButton();
    $("#mapEmpty").classList.toggle("hidden", has);
    showKeyButton(has);
    $("#mapHint").classList.toggle("hidden", !has);
    $("#mapCard").classList.add("hidden");
    $("#mapHint").textContent = parts.length > 1
      ? "tap a thread to name it · thicker means more said"
      : "tap a part · drag to place it · pinch to zoom";
    if (has) {
      // the key renders when it is opened, not here: every count in it moves
      G.render(svg, parts, {
        tone: function () { return mapTone; },
        seats: ST.state.table.built ? ST.state.table.seats : null,
        onEdge: function (aSlug, bSlug) { relationshipSheet(aSlug, bSlug); },
        onSelect: function (node) {
            var card = $("#mapCard");
            // the card and the key button share the bottom of the screen:
            // while a part is focused the card is what matters
            var show = function (on) { showKeyButton(!on); };
            if (!node || node.self) { card.classList.add("hidden"); show(false); return; }
            var p = ST.getPart(node.id);
            if (!p) { card.classList.add("hidden"); show(false); return; }
            var edges = (p.relationships || []).length;
            var open = parts.length - 1 - edges;
            var sub = edges && open ? edges + " mapped, " + open + " open"
                    : edges ? edges + " mapped"
                    : open ? open + " to name"
                    : "the only part so far";
            // once a room exists, where it sits is the more useful fact
            if (ST.state.table.built) {
              sub = R.seatLabel(ST.state.table.seats[p.slug] || "away").toLowerCase() + " · " + sub;
            }
            card.innerHTML =
              '<span class="mc-ava' + P.cls(p) + '">' + P.face(p) + "</span>" +
              '<span class="mc-name">' + esc(p.name) +
              '<span class="mc-sub">' + esc(p.type) + " &middot; " + sub + "</span></span>" +
              '<button class="btn btn-primary" id="mcOpen">Open</button>';
            card.classList.remove("hidden");
            show(true);
            $("#mcOpen").addEventListener("click", function () { openProfile(p.slug); });
            buzz();
        }
      });
    } else {
      G.stop(); svg.innerHTML = "";
    }
  }

  /* A link was drawn between two parts: ask how they relate, then write the
     mirrored edge and the person's description to BOTH profiles. */
  function relationshipSheet(aSlug, bSlug, after) {
    var a = ST.getPart(aSlug), b = ST.getPart(bSlug);
    if (!a || !b) return;
    var existing = (a.relationships || []).filter(function (r) { return r.part === bSlug; })[0];
    var fAB = S.getFeeling(a, bSlug), fBA = S.getFeeling(b, aSlug);
    // grouped by tone, so the choice reads as supportive / in tension first
    // and the exact IFS edge type second
    var groups = [
      { tone: "positive", options: [
        { val: "allied-with", label: "Allied — they work together" },
        { val: "protects", label: a.name + " protects " + b.name },
        { val: "protected-by", label: b.name + " protects " + a.name }
      ] },
      { tone: "negative", options: [
        { val: "conflicts-with", label: "In conflict — they clash" },
        { val: "polarized-with", label: "Polarized — locked in a tug-of-war" }
      ] }
    ];
    openSheet(
      '<h2 class="sheet-title serif">' + esc(a.name) + " &amp; " + esc(b.name) + "</h2>" +
      '<p class="dim">' + (existing
        ? "Mapped as <b>" + esc(existing.type.replace(/-/g, " ")) + "</b> — saving replaces it on both profiles."
        : "These two share a system, so something already passes between them. Name it, or just say how each feels about the other, and it is written to both profiles.") + "</p>" +
      '<div class="seg" id="relType" style="flex-direction:column;gap:3px">' +
      groups.map(function (grp) {
        return '<div class="rel-tone ' + grp.tone + '">' + esc(S.TONE_LABELS[grp.tone]) + "</div>" +
          grp.options.map(function (o) {
            return '<button data-val="' + o.val + '"' + (existing && existing.type === o.val ? ' class="on"' : "") +
              ' style="text-align:left;padding:11px 12px">' + esc(o.label) + "</button>";
          }).join("");
      }).join("") +
      "</div>" +
      '<label class="fieldlabel">Describe the relationship</label>' +
      '<textarea id="relNote" placeholder="What happens between them? e.g. when one pushes to publish, the other floods me with doubt...">' + esc((existing && existing.notes) || "") + "</textarea>" +
      '<label class="fieldlabel">How each feels toward the other, right now</label>' +
      '<p class="dim" style="margin:0 2px 10px">Optional, and each side answers for itself. Every reading thickens this thread on the map.</p>' +
      '<div id="relFeel">' +
      window.IFS.ui.likertRowHTML(b, fAB && fAB.rating, fAB && fAB.prev, a.name + " \u2192 " + b.name) +
      window.IFS.ui.likertRowHTML(a, fBA && fBA.rating, fBA && fBA.prev, b.name + " \u2192 " + a.name) +
      "</div>" +
      ((fAB || fBA)
        ? '<button class="btn btn-ghost btn-big" id="relHistory">How their readings changed over time</button>'
        : "") +
      '<div style="height:14px"></div>' +
      '<button class="btn btn-primary btn-big" id="relSave">' + (existing ? "Update both profiles" : "Add to both profiles") + "</button>" +
      (existing
        ? '<button class="btn btn-ghost btn-big" id="relClear">Unmap — put it back to unknown</button>'
        : '<button class="btn btn-ghost btn-big" id="relSkip">Leave it unmapped for now</button>') +
      '<div id="relMsg"></div>'
    );
    window.IFS.ui.bindLikert("#relFeel");
    bind("#relSkip", closeSheet);
    bind("#relHistory", function () { window.IFS.ui.feelingHistorySheet(aSlug, bSlug); });
    bind("#relClear", function () {
      clearEdge(aSlug, bSlug);
      closeSheet(); buzz(12);
      if (currentView === "map") renderMap();
      if (after) after();
      toast("Unmapped — " + a.name + " and " + b.name + " are back to an open question");
    });
    $("#relType").addEventListener("click", function (e) {
      var btn = e.target.closest("button"); if (!btn) return;
      document.querySelectorAll("#relType button").forEach(function (x) { x.classList.remove("on"); });
      btn.classList.add("on"); buzz();
    });
    $("#relSave").addEventListener("click", function () {
      var sel = document.querySelector("#relType button.on");
      /* A row's data-to is who the reading is *about*, so the other part of
         the pair is the one who gave it. */
      var picked = window.IFS.ui.readLikert("#relFeel");
      var readings = {};
      Object.keys(picked).forEach(function (to) {
        var from = to === bSlug ? aSlug : bSlug;
        (readings[from] = readings[from] || {})[to] = picked[to];
      });
      var anyRead = Object.keys(readings).length > 0;
      if (!sel && !anyRead) {
        $("#relMsg").innerHTML = '<div class="readiness no" style="margin-top:12px">Pick how they relate, or take a reading.</div>';
        return;
      }
      // the edge first: applyRound re-reads each part from the store, so
      // writing it second would drop whatever drawEdge had just put there
      if (sel) drawEdge(aSlug, bSlug, sel.dataset.val, $("#relNote").value.trim());
      var changes = anyRead ? window.IFS.ui.applyRound(readings, S.todayISO()) : [];
      closeSheet(); buzz(12);
      renderParts();
      if (currentView === "map") renderMap();
      if (after) after();
      var read = changes.length + (changes.length === 1 ? " reading" : " readings");
      toast(sel
        ? "Mapped: " + a.name + " & " + b.name +
          (changes.length ? " — saved with " + read : " — saved to both profiles")
        : read + " saved — the thread has thickened");
    });
  }

  /* Write one mapped relationship to both parts: mirrored edges, honest
     coverage, a mapping entry in each session log, and the description woven
     into each part's "How it relates to other parts". */
  function drawEdge(aSlug, bSlug, type, note) {
    var a = ST.getPart(aSlug), b = ST.getPart(bSlug);
    if (!a || !b) return;
    var mirror = S.EDGE_MIRROR[type];
    a.relationships = (a.relationships || []).filter(function (r) { return r.part !== bSlug; });
    b.relationships = (b.relationships || []).filter(function (r) { return r.part !== aSlug; });
    a.relationships.push({ part: bSlug, type: type, notes: note });
    b.relationships.push({ part: aSlug, type: mirror, notes: note });
    [a, b].forEach(function (p) {
      if (p.coverage.relationships === "untouched") p.coverage.relationships = "partial";
    });
    var addNarrative = function (p, other, t) {
      var line = S.todayISO() + " - " + other.name + " (" + t.replace(/-/g, " ") + ")" + (note ? ": " + note : "");
      p.narrative.relates_to_others = (p.narrative.relates_to_others ? p.narrative.relates_to_others + "\n\n" : "") + line;
      p.sessions.push({
        date: S.todayISO(), mode: "mapping", categories: ["relationships"],
        note: "relationship with " + other.name + " drawn on the map"
      });
    };
    addNarrative(a, b, type);
    addNarrative(b, a, mirror);
    ST.upsertPart(a);
    ST.upsertPart(b);
  }

  /* Drop a mapped edge from both sides, back to the honest "we haven't asked"
     state. The narrative lines stay - they are a record of what was said. */
  function clearEdge(aSlug, bSlug) {
    [[aSlug, bSlug], [bSlug, aSlug]].forEach(function (pair) {
      var p = ST.getPart(pair[0]);
      if (!p) return;
      p.relationships = (p.relationships || []).filter(function (r) { return r.part !== pair[1]; });
      if (!p.relationships.length && p.coverage.relationships === "partial") {
        p.coverage.relationships = "untouched";
      }
      ST.upsertPart(p);
    });
  }


  /* ================= sessions ================= */
  /* Transcripts lost their tab to the table and now open as a panel from
     Settings, so the list may not be on screen when this is called. */
  /* Where a finished session lives: the transcript and the conversation
     notes, here; what it learned, on each part's profile; a meeting's card,
     on the Table tab. */
  function openPastSessions() {
    if (!ST.state.transcripts.length && !ST.state.journal.length) {
      toast("No sessions yet - each one you finish here is saved in this list");
      return;
    }
    openPanel("Past sessions", ST.state.transcripts.length + " transcripts" +
      (ST.state.journal.length ? " &middot; " + ST.state.journal.length + " conversation notes" : ""),
      '<div class="view-pad"><p class="dim" style="margin:0 2px 14px">Every session you finish is kept here. What it learned also goes on each part&rsquo;s profile (under Sessions), and a table meeting leaves a card on the Table tab. Sessions held in your Claude app save their notes and profile updates; their full transcript stays in Claude.</p><div id="sessionsList"></div></div>');
    renderSessions();
  }

  function renderSessions() {
    var ts = ST.state.transcripts;
    var list = $("#sessionsList");
    if (!list) return;
    /* Conversation notes first: they are what the next conversation - here or
       in the person's own AI - remembers, so they are worth being able to see,
       and to delete. */
    var notes = ST.state.journal.slice().reverse();
    list.innerHTML = (notes.length ? '<div class="mi-head">Conversation notes &middot; what the next conversation remembers</div>' +
      notes.map(function (j) {
        return '<div class="sess-card" data-journal="' + esc(j.id) + '">' +
          '<div class="sc-top"><span>' + esc(j.date) + "</span><span>" + (j.via === "ai" ? "your AI" : "in the app") + "</span></div>" +
          '<div class="sc-note">' + esc(j.summary) + "</div></div>";
      }).join("") + (ts.length ? '<div class="mi-head">Transcripts</div>' : "") : "") + ts.map(function (t) {
      return '<div class="sess-card" data-id="' + esc(t.id) + '">' +
        '<div class="sc-top"><span>' + esc(t.date) + "</span><span>" + esc(t.mode) + "</span></div>" +
        '<div class="sc-title">' + esc(t.title) + "</div>" +
        '<div class="sc-note">' + esc((t.text || "").slice(0, 90)) + "...</div></div>";
    }).join("");
    document.querySelectorAll(".sess-card").forEach(function (el) {
      el.addEventListener("click", function () {
        if (el.dataset.journal) { openJournalNote(el.dataset.journal); return; }
        var t = ST.state.transcripts.filter(function (x) { return x.id === el.dataset.id; })[0];
        if (t) openTranscript(t);
      });
    });
  }

  function openJournalNote(id) {
    var j = ST.state.journal.filter(function (x) { return x.id === id; })[0];
    if (!j) return;
    var names = (j.parts || []).map(function (sl) { var p = ST.getPart(sl); return p ? p.name : sl; });
    openSheet(
      '<h2 class="sheet-title serif">Conversation &middot; ' + esc(j.date) + "</h2>" +
      '<p class="dim">' + (j.via === "ai" ? "Saved by your own AI through your link." : "From a conversation in the app.") +
      " The next conversation picks up from notes like this one.</p>" +
      '<div class="card"><div class="prose">' + esc(j.summary) + "</div></div>" +
      (names.length ? '<p class="dim">Parts that came up: ' + esc(names.join(", ")) + "</p>" : "") +
      '<button class="btn btn-danger btn-big" id="delJ">Forget this conversation</button>' +
      '<button class="btn btn-ghost btn-big" id="keepJ">Close</button>'
    );
    bind("#delJ", function () { ST.deleteJournal(id); closeSheet(); renderSessions(); toast("Forgotten - it will not come up again"); });
    bind("#keepJ", closeSheet);
  }

  /* A transcript read the way the session was had: one turn per voice, the
     speaker's name above it in that voice's colour, and **bold** as bold -
     not the raw markdown in a typewriter face. Everything is escaped first;
     the only markup added back is <b> and <i>. */
  function inlineMD(s) {
    return esc(s)
      .replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>")
      .replace(/__([^_\n]+?)__/g, "<b>$1</b>")
      .replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,!?;:]|$)/g, "$1<i>$2</i>")
      .replace(/^\s*[-*]\s+/gm, "&bull; ");
  }
  function transcriptHTML(text) {
    var turns = MD.transcriptTurns(text);
    if (!turns.length) return '<div class="prose none">nothing was said</div>';
    return '<div class="tx">' + turns.map(function (x) {
      if (x.heading) return '<div class="tx-h">' + esc(x.text) + "</div>";
      // a name with nothing after it is a label in the write-up ("Opening round:")
      if (x.who && !x.text) return '<div class="tx-label">' + esc(x.who) + "</div>";
      var who = x.who || "";
      var cls = who === "You" ? " you" : (who === "Guide" || /^self\b/i.test(who)) ? " self" : who ? "" : " plain";
      var color = who && who !== "You" && who !== "Guide" ? voiceColor(who) : "";
      return '<div class="tx-turn' + cls + '"' + (color ? ' style="--vc:' + color + '"' : "") + ">" +
        (who ? '<div class="tx-who">' + esc(who) + "</div>" : "") +
        '<div class="tx-text">' + inlineMD(x.text) + "</div></div>";
    }).join("") + "</div>";
  }

  /* Also reached from a meeting card on the Table tab, which is why this is
     its own function rather than living inside the list's click handler. */
  function openTranscript(t) {
    var interviewish = ["intake", "checkin", "mapping", "talk"].indexOf(t.mode) >= 0;
    var canExtract = interviewish && LLM.configured(sessionAi());
    openPanel(t.title, t.date,
      '<div class="transcript">' +
      (canExtract ? '<button class="btn btn-primary btn-big" id="extractT" style="margin-bottom:6px">Extract the profile from this transcript</button>' +
        '<p class="dim" style="margin:0 0 14px">Rebuilds the part profile from what was said - useful if a session closed without saving one.</p>' : "") +
      transcriptHTML(t.text) +
      '<button class="btn btn-danger btn-big" id="delT">Delete transcript</button></div>');
    $("#delT").addEventListener("click", function () {
      ST.deleteTranscript(t.id); closePanel(); renderSessions(); window.IFS.ui.renderTable(); toast("Deleted");
    });
    var ex = $("#extractT");
    if (ex) ex.addEventListener("click", function () { extractFromTranscript(t, ex); });
  }

  /* Rebuild profile(s) from a saved transcript, then hand the result to the
     import review flow so nothing saves without the person seeing it. */
  async function extractFromTranscript(t, btn) {
    btn.disabled = true;
    btn.textContent = "Reading the transcript...";
    try {
      var livedParts = (t.parts || []).map(ST.getPart).filter(Boolean);
      var sys;
      if (t.mode === "checkin" && livedParts.length) sys = T.checkin(livedParts[0], ST.listParts());
      else if (t.mode === "mapping" && livedParts.length >= 2) sys = T.mapping(livedParts, ST.listParts());
      else sys = T.intake();
      var reply = await LLM.chat(sessionAi(), sys, [{
        role: "user",
        text: "Here is the transcript of a session we already had. Do not continue the interview.\n\n" +
          t.text + "\n\n" + T.CLOSE_INSTRUCTION
      }]);
      closePanel();
      importSheet();
      setTimeout(function () {
        var box = $("#importBox");
        if (box) { box.value = reply; reviewImport(reply); }
      }, 600);
    } catch (e) {
      toast(e.message);
      btn.disabled = false;
      btn.textContent = "Extract the profile from this transcript";
    }
  }

  /* Copying a voice ID out of the ElevenLabs dashboard by hand is the step
     people get wrong, and a wrong ID only shows up as a 404 mid-session. List
     the account's own voices instead. Professional and instant clones sort
     first - a cloned voice is what someone came here for. The ID field stays
     editable, so this failing never blocks anyone. */
  async function pickElevenVoice() {
    var s = ST.state.settings;
    buzz();
    if (!s.elevenKey) { toast("Add your ElevenLabs API key first"); return; }
    toast("Fetching your voices…");
    var voices;
    try {
      var res = await fetch("https://api.elevenlabs.io/v1/voices", {
        headers: { "xi-api-key": s.elevenKey }
      });
      if (!res.ok) throw new Error(await V.apiError(res, "account"));
      voices = (await res.json()).voices || [];
    } catch (e) {
      toast(e.message || "Could not reach ElevenLabs");
      return;
    }
    if (!voices.length) { toast("That account has no voices yet"); return; }

    var RANK = { professional: 0, cloned: 1, generated: 2, premade: 3 };
    var rank = function (v) { return RANK[v.category] == null ? 4 : RANK[v.category]; };
    voices.sort(function (a, b) { return rank(a) - rank(b); });

    openSheet('<h2 class="sheet-title serif">Your ElevenLabs voices</h2>' +
      '<p class="dim">Tap the one sessions should speak in.</p>' +
      voices.map(function (v) {
        var kind = v.category === "professional" ? "professional clone"
          : v.category === "cloned" ? "instant clone"
          : v.category || "voice";
        return '<button class="menu-item" data-vid="' + esc(v.voice_id) + '" data-vname="' + esc(v.name) + '">' +
          '<span class="mi-icon">♪</span><span class="mi-main">' + esc(v.name) +
          '<span class="mi-sub">' + esc(kind) + (v.voice_id === s.elevenVoiceId ? " &middot; current" : "") +
          "</span></span></button>";
      }).join(""));

    /* bind the buttons, not #sheetBody - that element outlives every sheet,
       so a listener on it would stack up one per visit */
    document.querySelectorAll("#sheetBody [data-vid]").forEach(function (b) {
      b.addEventListener("click", function () {
        s.elevenVoiceId = b.dataset.vid;
        ST.save();
        closeSheet();
        renderSettings();
        toast("Sessions will speak as " + b.dataset.vname);
      });
    });
  }

  /* Push first, then pull: local edits made offline reach the server before
     the server's copy is merged back in, so neither side is lost. */
  async function syncNow() {
    var btn = $("#syncNowBtn");
    btn.disabled = true;
    btn.textContent = "Syncing…";
    await SY.push();
    var changed = await SY.pull();
    if (changed) renderParts();
    renderSettings();
    toast(SY.status() === "synced"
      ? (changed ? "Synced - your other device's changes are here" : "Synced")
      : "Could not reach sync - your parts are safe on this device");
  }

  /* ================= settings ================= */
  /* Every section starts folded, and stays the way the person left it while
     the page redraws under them (a theme tap redraws the whole pane). */
  var openGroups = {};
  function group(id, ic, title, sub, body) {
    return '<details class="set-group" id="' + id + '"' + (openGroups[id] ? " open" : "") + ">" +
      '<summary><span class="sr-icon">' + icon(ic, 18) + '</span><span class="sg-main">' + title +
      '<span class="sg-sub">' + sub + '</span></span><span class="sg-chev">' + icon("chevron", 16) + "</span></summary>" +
      body + "</details>";
  }
  function openSettings(id) {
    openGroups[id] = true;
    showView("settings");
    setTimeout(function () { var g = document.getElementById(id); if (g) g.scrollIntoView({ block: "start" }); }, 80);
  }

  /* The device's own voices, best first, plus "automatic". getVoices() can
     come back empty on the first ask; the list fills in when they load. */
  function fillVoices() {
    var sel = $("#bvSel");
    if (!sel) return;
    var s = ST.state.settings;
    var vs = V.rankedVoices();
    var best = vs[0];
    sel.innerHTML = '<option value="">Best available' + (best ? " (" + esc(best.name) + ")" : "") + "</option>" +
      vs.map(function (v) {
        return '<option value="' + esc(v.voiceURI) + '"' + (v.voiceURI === s.browserVoice ? " selected" : "") + ">" + esc(v.name) + "</option>";
      }).join("");
    sel.onchange = function () {
      s.browserVoice = sel.value; ST.save(); buzz();
      V.speak("Hi. This is how I'll sound in your sessions.", null);
    };
    if (!vs.length && V.canSpeak() && !fillVoices.waiting) {
      fillVoices.waiting = true;
      speechSynthesis.addEventListener("voiceschanged", function () { fillVoices.waiting = false; fillVoices(); }, { once: true });
    }
  }

  function renderSettings() {
    var s = ST.state.settings;
    /* Sessions run on the free AI, with nothing to set up, so there is no
       AI section. Someone who connected a key or linked an AI app back when
       the app took them still has it, and gets one place to let it go: an
       open private link can read their parts, so it must stay revocable. */
    var ownKey = LLM.configured(s.ai);
    var linked = s.provider !== "manual";
    var link = AUTH.isLoggedIn() ? window.IFS.ui.linkAi.known() : null;
    if (link === undefined) {
      window.IFS.ui.linkAi.currentToken().then(function (t) { if (t) window.IFS.ui.renderSettings(); }, function () {});
    }
    var row = function (ic, main, sub, action, danger) {
      return '<div class="set-row"><span class="sr-icon' + (danger ? " danger" : "") + '">' + icon(ic, 18) + "</span>" +
        '<span class="sr-main"' + (danger ? ' style="color:var(--danger)"' : "") + ">" + main + '<span class="sr-sub">' + sub + "</span></span>" +
        (action || "") + "</div>";
    };
    var hasPlan = ST.PLAN_KEYS.some(function (k) { return (ST.state.plan[k] || []).length; });
    var voiceName = function () {
      if (s.elevenKey && s.elevenVoiceId) return "ElevenLabs voice";
      var v = V.pickVoice();
      return v ? esc(v.name) : "your device&rsquo;s voice";
    };
    var linkName = linked ? "Linked to " + esc(PROVIDER_NAMES[s.provider]) : "Your private link";
    // how many people come back - only ever there for whoever runs the
    // deployment (ui-usage.js); null for everyone else
    var usage = window.IFS.ui.usage ? window.IFS.ui.usage.current() : null;
    // and whether the free AI's settings fit where it points - same owners
    var freeAiSetup = window.IFS.ui.usage ? window.IFS.ui.usage.freeAi() : null;

    $("#settingsPane").innerHTML =
      group("setAccount", "user", "Account",
        AUTH.isLoggedIn() ? esc(AUTH.getUsername()) + " &middot; synced" : "not signed in",
        AUTH.isLoggedIn()
          ? '<div class="account-card"><span class="avatar large">' + esc(initialsOf(AUTH.getUsername())) + "</span>" +
            '<span class="sr-main"><b>' + esc(AUTH.getUsername()) + '</b><span class="sr-sub">your parts follow you to every device you sign in on</span></span></div>' +
            row("sync", "Sync now", "pull in changes from your other devices", '<button class="btn btn-soft" id="syncNowBtn">Sync</button>') +
            row("logout", "Sign out", "closes your parts and returns to the sign-in screen", '<button class="btn btn-soft" id="signOutBtn">Sign out</button>')
          : row("user", "Not signed in", "sign in to reach your parts", '<button class="btn btn-soft" id="signInBtn">Sign in</button>')) +

      (usage
        ? group("setUsage", "spark", "Usage", esc(String(usage.returningThisWeek || 0)) + " came back this week",
          window.IFS.ui.usage.body(usage))
        : "") +

      (freeAiSetup
        ? group("setFreeAi", "chat", "Free AI setup", esc(window.IFS.ui.usage.freeAiSummary(freeAiSetup)),
          window.IFS.ui.usage.freeAiBody(freeAiSetup))
        : "") +

      (ownKey || linked || link
        ? group("setOwnAi", "chat", "Your own AI", ownKey ? esc(LLM.label(s.ai)) : linkName,
          '<div class="set-pad"><p class="dim" style="margin:0">You set this up yourself, and sessions still use it. Disconnect it and sessions ' +
            (LLM.freeReady() ? "run on Inner Table&rsquo;s free AI" : "give you a prompt to copy") + " instead.</p></div>" +
          (ownKey ? row("chat", "Your API key", esc(LLM.label(s.ai)), '<button class="btn btn-soft" id="ownKeyOff">Disconnect</button>') : "") +
          (linked || link ? row("sync", linkName, "anyone with the link can read your parts and save sessions into them",
            '<button class="btn btn-soft" id="ownLinkOff">Unlink</button>') : ""))
        : "") +

      group("setGround", "anchor", "Ground me", hasPlan ? "your grounding plan is written" : "write your own grounding plan",
        '<div class="set-pad"><div class="sr-copy"><b>Your grounding plan</b><span class="sr-sub">Your own skills, warning signs and people to call &mdash; like a safety plan. It opens with Ground me, syncs to your devices, and sessions use it when you need grounding.</span></div>' +
        '<button class="btn btn-soft btn-big" id="setGroundOpen">' + (hasPlan ? "Open my plan" : "Write my plan") + "</button></div>") +

      group("setVoice", "speaker", "Voice", voiceName(),
        '<div class="set-pad">' +
        '<label class="fieldlabel" style="margin-top:0" for="bvSel">Voice</label>' +
        '<select id="bvSel"></select>' +
        '<p class="dim" style="margin:8px 2px 0">Built into your device, free, and nothing is sent anywhere. For a more natural one: on iPhone, Settings &rarr; Accessibility &rarr; Spoken Content &rarr; Voices, and download an <b>Enhanced</b> or <b>Premium</b> voice (Ava, Zoe or Evan are good); in Edge, pick a voice marked <b>Natural</b>. Inner Table picks the best one it finds.</p>' +
        '<label class="fieldlabel">Speaking pace</label>' +
        '<div class="seg" id="rateSeg">' +
        segBtn("0.8", "Unhurried", String(s.speechRate)) +
        segBtn("0.9", "Slow", String(s.speechRate)) +
        segBtn("1", "Normal", String(s.speechRate)) +
        "</div>" +
        '<button class="btn btn-soft" id="elTest" style="margin-top:12px">Hear a sample</button>' +
        '<details class="advanced"><summary>ElevenLabs voice (optional, paid)</summary>' +
        '<label class="fieldlabel">ElevenLabs API key</label>' +
        '<input type="password" id="elKey" autocomplete="off" placeholder="sk_..." value="' + esc(s.elevenKey) + '">' +
        '<label class="fieldlabel">Voice ID</label>' +
        '<input id="elVoice" autocomplete="off" placeholder="e.g. 21m00Tcm4TlvDq8ikWAM" value="' + esc(s.elevenVoiceId) + '">' +
        '<button class="btn btn-soft" id="elFind" style="margin-top:8px">Find my voices</button>' +
        '<label class="fieldlabel">Model</label>' +
        '<input id="elModel" autocomplete="off" value="' + esc(s.elevenModel) + '">' +
        '<p class="dim" style="margin:12px 2px 2px">Only if you want a cloned or studio voice. Reply text is sent to ElevenLabs. Keys at <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noopener">elevenlabs.io</a>.</p>' +
        "</details></div>") +

      group("setAppearance", "sun", "Appearance", ({ light: "light", dark: "dark", auto: "matches your device" })[s.theme] || "",
        '<div class="set-pad"><div class="sr-copy"><b>Theme</b><span class="sr-sub">how Inner Table looks on this device</span></div>' +
        '<div class="theme-options" id="themeSeg">' +
        themeOpt("light", "sun", "Light", s.theme) + themeOpt("dark", "moon", "Dark", s.theme) + themeOpt("auto", "monitor", "Auto", s.theme) +
        "</div></div>" +
        row("vibrate", "Haptic feedback", "tiny vibrations on taps (where supported)",
          '<input type="checkbox" class="toggle" role="switch" id="hapt" aria-label="Haptic feedback" ' + (s.haptics ? "checked" : "") + ">")) +

      group("setData", "database", "Your data", ST.state.transcripts.length + " session" + (ST.state.transcripts.length === 1 ? "" : "s") + " saved &middot; backups",
        row("chat", "Past sessions", ST.state.transcripts.length + " transcripts" + (ST.state.journal.length ? " &middot; " + ST.state.journal.length + " conversation notes" : ""), '<button class="btn btn-soft" id="openTranscripts">Open</button>') +
        row("download", "Export backup", "everything, including the table, as one JSON file", '<button class="btn btn-soft" id="expAll">Export</button>') +
        row("upload", "Import backup", "merge a previously exported file", '<button class="btn btn-soft" id="impAll">Import</button>') +
        row("table", "Export table", "the room, its seats and meeting history as one JSON file", '<button class="btn btn-soft" id="expTable">Export</button>') +
        row("table", "Import table", "merge a table file into the current room", '<button class="btn btn-soft" id="impTable">Import</button>') +
        row("trash", "Erase everything", "removes all parts and sessions from this device", '<button class="btn btn-danger" id="wipeAll">Erase</button>', true)) +

      group("setAbout", "info", "About", "Inner Table &middot; open source",
        row("home",
          isStandalone() ? "Installed" : "Add to home screen",
          isStandalone() ? "running from your home screen &middot; works offline" : installHint(),
          !isStandalone() && deferredInstall ? '<button class="btn btn-soft" id="setInstall">Install</button>' : "") +
        '<details class="advanced set-pad" style="margin:0"><summary>What this is</summary>' +
        '<p class="dim" style="margin:10px 2px"><b>Inner Table</b> is the webapp of the open-source <a href="https://github.com/joman124/ifs-agents" target="_blank" rel="noopener">ifs-agents</a> system, inspired by Internal Family Systems (Richard C. Schwartz). It is IFS-informed inner work with an AI guide: it can go as deep as your parts are willing to go, always through their protectors and never by digging for memories. The guide is not a therapist, and is not a substitute for one. Read the <a href="https://github.com/joman124/ifs-agents/blob/main/docs/safety.md" target="_blank" rel="noopener">safety guide</a>.</p>' +
        '<p class="dim" style="margin:0 2px">In crisis? Call or text <b>988</b> (US) or visit <a href="https://findahelpline.com" target="_blank" rel="noopener">findahelpline.com</a>.</p></details>');

    $("#settingsPane").querySelectorAll("details.set-group").forEach(function (d) {
      d.addEventListener("toggle", function () { openGroups[d.id] = d.open; });
    });
    fillVoices();
    bind("#setGroundOpen", groundAlone);
    bind("#ownKeyOff", async function () {
      await SY.setAi({ provider: "", key: "", model: "" });
      toast(AUTH.isLoggedIn() ? "Disconnected on all your devices" : "Disconnected");
      renderSettings(); buzz();
    });
    bind("#ownLinkOff", async function () {
      var btn = this;
      btn.disabled = true;
      try {
        if (AUTH.isLoggedIn()) await window.IFS.ui.linkAi.revoke();
      } catch (e) {
        btn.disabled = false;
        toast(e.message);
        return;
      }
      s.provider = "manual";
      ST.save();
      toast("Unlinked - no AI can read your parts through it now");
      renderSettings(); buzz();
    });
    $("#themeSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      s.theme = b.dataset.val; ST.save(); applyTheme(); renderSettings(); buzz();
    });
    $("#elKey").addEventListener("input", function (e) { s.elevenKey = e.target.value.trim(); ST.save(); });
    $("#elVoice").addEventListener("input", function (e) { s.elevenVoiceId = e.target.value.trim(); ST.save(); });
    $("#elModel").addEventListener("input", function (e) { s.elevenModel = e.target.value.trim(); ST.save(); });
    bind("#elFind", pickElevenVoice);
    $("#rateSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      s.speechRate = parseFloat(b.dataset.val); ST.save(); renderSettings(); buzz();
      V.speak("This is the pace I'll speak at.", null);
    });
    $("#elTest").addEventListener("click", function () {
      buzz();
      if (s.elevenKey && s.elevenVoiceId) toast("Generating a sample in your ElevenLabs voice...");
      V.speak("Hi, this is how your sessions will sound. Take all the time you need.", null);
    });
    $("#hapt").addEventListener("change", function (e) { s.haptics = e.target.checked; ST.save(); buzz(); });
    bind("#signInBtn", showLogin);
    bind("#signOutBtn", signOut);
    bind("#syncNowBtn", syncNow);
    bind("#setInstall", doInstall);
    $("#openTranscripts").addEventListener("click", openPastSessions);
    $("#expAll").addEventListener("click", doExportBackup);
    bind("#expTable", function () {
      exportText(ST.exportTable(), "inner-table-room-" + S.todayISO() + ".json",
        showTextToCopy, function () { toast("Table exported"); });
    });
    $("#impAll").addEventListener("click", function () {
      F.pickTextFiles({ accept: ".json,application/json" }, function (r) {
        if (!r.text.trim()) { toast(F.trouble(r) || "That backup came through empty"); return; }
        try { var n = ST.importAll(r.text); renderParts(); toast("Imported " + n + " part(s)"); }
        catch (e) { toast("Import failed: " + e.message); }
      });
    });
    $("#impTable").addEventListener("click", function () {
      F.pickTextFiles({ accept: ".json,application/json" }, function (r) {
        if (!r.text.trim()) { toast(F.trouble(r) || "That file came through empty"); return; }
        try {
          var res = ST.importTable(r.text);
          renderParts();
          if (currentView === "table") window.IFS.ui.renderTable();
          toast("Table imported - " + res.meetingsAdded +
            (res.meetingsAdded === 1 ? " meeting" : " meetings") + " added to history");
        } catch (e) { toast("Import failed: " + e.message); }
      });
    });
    $("#wipeAll").addEventListener("click", function () {
      openSheet('<h2 class="sheet-title serif">Erase everything?</h2><p class="dim">All parts, transcripts, and settings on this device. There is no undo.</p>' +
        '<button class="btn btn-danger btn-big" id="wipeYes">Erase it all</button><button class="btn btn-ghost btn-big" id="wipeNo">Keep my data</button>');
      $("#wipeYes").addEventListener("click", function () { ST.wipe(); closeSheet(); applyTheme(); showView("parts"); toast("Fresh start"); });
      $("#wipeNo").addEventListener("click", closeSheet);
    });
  }

  function themeOpt(val, ic, label, cur) {
    return '<button data-val="' + val + '"' + (cur === val ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" +
      icon(ic, 18) + "<span>" + label + "</span>" +
      (cur === val ? '<span class="theme-check">' + icon("check", 11) + "</span>" : "") + "</button>";
  }

  function segBtn(val, label, cur) {
    return '<button data-val="' + val + '"' + (cur === val ? ' class="on"' : "") + ">" + label + "</button>";
  }

  /* ================= onboarding ================= */
  function runOnboarding() {
    var slide = 0;
    var track = $("#onboardTrack");
    var dots = document.querySelectorAll("#onboardDots i");
    $("#onboarding").classList.remove("hidden");
    document.querySelectorAll("#onboarding [data-next]").forEach(function (b) {
      b.addEventListener("click", function () {
        slide++;
        track.firstElementChild.style.marginLeft = (-100 * slide) + "%";
        dots.forEach(function (d, i) { d.classList.toggle("on", i === slide); });
        buzz();
      });
    });
    $("#onboardDone").addEventListener("click", function () {
      var s = ST.state.settings;
      s.onboarded = true;
      // the three slides say what this is and what it will not do; the coach
      // cues pick up from there and say how each part of it actually works
      s.coachOn = true;
      s.firstRun = S.todayISO();
      ST.save();
      $("#onboarding").classList.add("hidden");
      // sign-in is required before the app opens: parts live in an account
      requireLogin();
      buzz(15);
    });
  }

  /* ================= sign-in (required) ================= */
  var signupMode = false;

  function setLoginMode(signup) {
    signupMode = signup;
    $("#loginTitle").textContent = signup ? "Create an account" : "Sign in";
    $("#loginIntro").textContent = signup
      ? "Pick a name and a password of at least 8 characters."
      : "Sign in to reach your parts.";
    $("#loginSubmit").textContent = signup ? "Create account" : "Sign in";
    $("#loginToggle").textContent = signup ? "I already have an account" : "Create an account";
    // lets a password manager offer to generate one, rather than autofilling
    $("#loginPass").setAttribute("autocomplete", signup ? "new-password" : "current-password");
    $("#loginError").classList.add("hidden");
  }

  async function doLogin() {
    var user = $("#loginUser").value.trim();
    var pass = $("#loginPass").value;
    var err = $("#loginError");
    err.classList.add("hidden");
    if (!user || !pass) return;
    var btn = $("#loginSubmit");
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = signupMode ? "Creating…" : "Signing in…";
    try {
      var who = signupMode ? await AUTH.signup(user, pass) : await AUTH.login(user, pass);
      $("#login").classList.add("hidden");
      toast(signupMode ? "Welcome, " + user : "Signed in as " + user);
      // Open this account's own store first. Everything below - the pull that
      // merges, the push that follows it - must happen inside that account,
      // never on top of whatever the last person to use this device left.
      ST.switchOwner(who);
      // an account is open now, so reveal the app behind the sign-in gate
      $("#app").classList.remove("hidden");
      showView("parts");
      var changed = await SY.pull();
      // seed only after the pull, so an account that already has parts
      // somewhere else never gets three examples dropped in beside them
      var seeded = signupMode ? ST.seedStarters() : 0;
      if (seeded) {
        // a brand new account starts its first run here rather than at
        // onboarding: this is the first screen with anything on it
        var st = ST.state.settings;
        st.coachOn = true;
        st.firstRun = S.todayISO();
        ST.save();
        renderParts();
        toast("Three example parts to start from - rename or delete them");
      }
      else if (changed) { renderParts(); toast("Synced with your other device"); }
      offerDeviceParts(who);
    } catch (e) {
      err.textContent = e.message || (signupMode ? "Could not create that account" : "Sign in failed");
      err.classList.remove("hidden");
    }
    btn.disabled = false;
    btn.textContent = label;
  }

  /* A one-time migration. Parts now live exclusively in an account, but some
     were built on this device back when the app allowed signed-out use, and
     this app cannot know who built them. So they are offered exactly once, to
     the first account that signs in, and the answer is recorded: after that
     the device store is claimed and a second account is never shown it.

     Silently adopting them is what once put one person's parts in another's
     library, and silently dropping them would lose real work. Asking is the
     only honest option. */
  function offerDeviceParts(who) {
    if (!who) return;
    var dev = ST.deviceStore();
    if (!dev.parts || dev.claimedBy) return;
    var n = dev.parts;
    var many = n === 1 ? "1 part" : n + " parts";
    openSheet(
      '<h2 class="sheet-title serif">Bring ' + esc(many) + ' into ' + esc(who) + "?</h2>" +
      '<p class="dim">' + esc(many) + " on this device " +
      "was made before an account was required, so it is not attached to anyone yet. " +
      "If that is your work, bring it in &mdash; it will sync to every device you " +
      "sign in on. If it belongs to whoever used this device before you, leave it.</p>" +
      '<p class="dim">Asked once. Either way, no other account will be offered these parts.</p>' +
      '<button class="btn btn-primary btn-big" id="devAdopt">Yes, they are mine</button>' +
      '<button class="btn btn-ghost btn-big" id="devLeave">No, they are not mine</button>'
    );
    $("#devAdopt").addEventListener("click", function () {
      var got = ST.claimDeviceStore();
      closeSheet(); renderParts(); buzz(12);
      toast(got ? "Brought in " + got + " part(s)" : "Nothing to bring in");
    });
    $("#devLeave").addEventListener("click", function () {
      ST.leaveDeviceStore();
      closeSheet();
      toast("Left alone - they stay out of your account");
    });
  }

  function bindLoginForm() {
    $("#loginSubmit").addEventListener("click", doLogin);
    $("#loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
    $("#loginToggle").addEventListener("click", function () { setLoginMode(!signupMode); buzz(); });
  }

  function showLogin() { $("#login").classList.remove("hidden"); }

  /* Sign-in is required: parts live in an account and nowhere else. With no
     session the app stays hidden behind the sign-in gate; a successful sign-in
     reveals it, and signing out hides it again. */
  function requireLogin() {
    if (AUTH.isLoggedIn()) {
      $("#login").classList.add("hidden");
      $("#app").classList.remove("hidden");
      showView("parts");
      return;
    }
    $("#app").classList.add("hidden");
    setLoginMode(signupMode);
    showLogin();
  }

  /* Once per open. The first run is one calendar day long: on it the coach
     cues explain the framework, and from the next open onwards the daily
     check-in is what greets a returning person instead. */
  function openTick() {
    var s = ST.state.settings;
    var today = S.todayISO();
    if (s.coachOn && s.firstRun && S.daysBetween(s.firstRun, today) >= 1) s.coachOn = false;
    s.lastOpen = today;
    ST.save();
  }

  /* ================= boot wiring ================= */
  function init() {
    if (isIOS()) document.documentElement.classList.add("ios");
    openTick();
    applyTheme();
    watchInstall();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () { showView(t.dataset.view); });
    });
    $("#learnBtn").addEventListener("click", window.IFS.ui.learnSheet);
    // the logo goes home, the way it does everywhere else
    $("#topTitle").addEventListener("click", function () {
      showView("parts");
      $("#view-parts").scrollTo({ top: 0, behavior: "smooth" });
    });
    $("#profileBtn").addEventListener("click", function () {
      if ($("#profileMenu").classList.contains("hidden")) openProfileMenu(); else closeProfileMenu();
    });
    $("#profileScrim").addEventListener("click", closeProfileMenu);
    $("#profileMenu").addEventListener("click", onProfileMenuClick);
    $("#fabNew").addEventListener("click", newSessionSheet);
    $("#sheetBackdrop").addEventListener("click", closeSheet);
    $("#panelBack").addEventListener("click", closePanel);
    $("#mapKeyBtn").addEventListener("click", function () { if (keyOpen) closeKey(); else openKey(); });
    $("#mapLegendScrim").addEventListener("click", closeKey);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("#profileMenu").classList.contains("hidden")) { closeProfileMenu(); $("#profileBtn").focus(); return; }
      closeKey();
    });
    $("#groundResume").addEventListener("click", hideGrounding);
    $("#groundEnd").addEventListener("click", function () {
      hideGrounding();
      if (session) endSession();
    });
    bindLoginForm();

    /* Everyone who was already signed in when this shipped has their parts in
       the device store, because that is where every install kept them before
       accounts had their own. Their account store opens empty, so offer them
       the claim at boot as well as at sign-in - otherwise the first thing they
       see after the update is an empty library. */
    if (AUTH.isLoggedIn()) {
      setTimeout(function () { offerDeviceParts(AUTH.getUsername()); }, 900);
    }

    // swipe-down on the sheet grip
    var sheet = $("#sheet");
    var startY = null;
    sheet.addEventListener("touchstart", function (e) { startY = e.touches[0].clientY; }, { passive: true });
    sheet.addEventListener("touchend", function (e) {
      if (startY != null && e.changedTouches[0].clientY - startY > 80) closeSheet();
      startY = null;
    }, { passive: true });

    document.body.addEventListener("click", function (e) {
      var t = e.target.closest("[data-action]");
      if (!t) return;
      if (t.dataset.action === "new-intake") startSession("intake", []);
      if (t.dataset.action === "create-part") createPartSheet("");
      if (t.dataset.action === "import-part") importSheet();
      if (t.dataset.action === "import-meeting") window.IFS.ui.meetingImport.open();
      if (t.dataset.action === "build-table") window.IFS.ui.buildTable(false);
      if (t.dataset.action === "learn-table") window.IFS.ui.learnPage("table");
      if (t.dataset.action === "load-sample") {
        try {
          ST.upsertPart(MD.parse(ST.SAMPLE_CRITIC));
          renderParts(); toast("The Critic has arrived (fictional sample)");
        } catch (e2) { toast("Sample failed: " + e2.message); }
      }
    });

    if (ST.state.settings.onboarded) {
      // sign-in gates the app: signed in reveals it, signed out shows the gate
      requireLogin();
    } else {
      runOnboarding();
    }
  }

  window.IFS.ui = {
    init: init,
    toast: toast,
    startSession: startSession,
    openSettings: openSettings,
    integratePending: integratePending,
    renderSettings: function () { if (currentView === "settings") renderSettings(); },
    refresh: function (msg) {
      renderParts();
      if (msg) toast(msg);
    },
    /* Internal handles for the split-out sections (ui-table.js, ui-learn.js),
       which load after this script and attach their public functions above.
       These are not public API: reach for window.IFS.ui.init/toast/refresh. */
    _share: {
      esc: esc, toast: toast, bind: bind, buzz: buzz, $: $,
      openSheet: openSheet, closeSheet: closeSheet,
      openPanel: openPanel, closePanel: closePanel,
      showView: showView,
      renderParts: renderParts, renderMap: renderMap, renderCoach: renderCoach,
      openProfile: openProfile, openTranscript: openTranscript,
      askMaterial: askMaterial, splitLines: splitLines, tagList: tagList,
      sessionAi: sessionAi, voiceColor: voiceColor,
      currentView: function () { return currentView; }
    }
  };
})();
