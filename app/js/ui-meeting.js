/* Inner Table - UI: bringing in a table meeting from a file.

   The way in (paste or pick a .md file), the check-it-over panel - when, what
   was on the table, who was there and what each of them is in the library,
   the round of the table - and then the writing-in, one part at a time, with
   what happened said plainly at the end. The reading and the saving are
   meeting.js; this is only what the person sees and decides.

   Nothing is saved until the person taps Save, and every row is theirs to
   change: a speaker matched to the wrong part, a heading mistaken for a part,
   a reading that wasn't one. */
(function () {
  "use strict";
  var UI = window.IFS.ui._share;
  var S = window.IFS.schema;
  var ST = window.IFS.store;
  var T = window.IFS.templates;
  var LLM = window.IFS.llm;
  var IN = window.IFS.integrate;
  var F = window.IFS.files;
  var P = window.IFS.portrait;
  var M = window.IFS.meeting;
  var esc = UI.esc, toast = UI.toast, bind = UI.bind, buzz = UI.buzz, $ = UI.$;
  var openSheet = UI.openSheet, closeSheet = UI.closeSheet;
  var openPanel = UI.openPanel, closePanel = UI.closePanel;

  /* The AI this can use right now, or null: the person's own, or the free AI
     once they have said yes to it - never before. */
  function aiNow() {
    var ai = UI.sessionAi();
    return LLM.configured(ai) ? ai : null;
  }

  function nameList(names) {
    names = names || [];
    if (names.length <= 2) return names.join(" and ");
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  /* ================= the way in ================= */

  function importSheet(text, filename) {
    var fname = filename || "";
    openSheet(
      '<h2 class="sheet-title serif">Bring in a meeting</h2>' +
      '<p class="dim">A table meeting held somewhere else &mdash; in another AI chat, or written up by hand afterwards. ' +
      "Inner Table finds who was there and what each part said, updates their profiles, records the round of the table, " +
      "and can add any part it hasn&rsquo;t met yet. You see all of it before anything is saved.</p>" +
      '<textarea id="mtiBox" placeholder="**Self:** Welcome, everyone&hellip;&#10;**The Critic:** &hellip;">' + esc(text || "") + "</textarea>" +
      '<div style="height:10px"></div>' +
      '<div style="display:flex;gap:10px">' +
      '<button class="btn btn-soft" id="mtiFile" style="flex:1">Pick a .md file</button>' +
      '<button class="btn btn-primary" id="mtiGo" style="flex:1">Read it</button>' +
      "</div>" +
      '<div id="mtiResult"></div>' +
      '<p class="dim" style="margin:14px 2px 0">It reads best when each turn starts with the speaker&rsquo;s name in bold &mdash; ' +
      "<b>**The Critic:**</b> &mdash; the way Inner Table&rsquo;s own meetings are written. A name in the file&rsquo;s name " +
      "like <b>2026-11-20-table-job-offer.md</b> gives the date and the topic.</p>"
    );
    bind("#mtiFile", function () {
      F.pickTextFiles({ accept: F.TEXT_ACCEPT, multiple: false, onStart: function () {
        var res = $("#mtiResult");
        if (res) res.innerHTML = '<div class="readiness ok" style="margin-top:14px">Reading the file&hellip;</div>';
      } }, function (r) {
        var res = $("#mtiResult");
        if (!res) return;                      // sheet closed while reading
        var trouble = F.trouble(r);
        if (!r.text.trim()) {
          res.innerHTML = '<div class="readiness no" style="margin-top:14px">' + esc(trouble || "That file came through empty.") + "</div>" +
            '<p class="dim" style="margin:8px 2px">If it lives in iCloud or Drive, open it there once so this device has its own copy, then try again &mdash; or open the file and paste the text into the box above.</p>';
          return;
        }
        fname = (r.files && r.files[0] && r.files[0].name) || "";
        $("#mtiBox").value = r.text;
        if (trouble) toast(trouble);
        read(r.text, fname);
      });
    });
    bind("#mtiGo", function () { read($("#mtiBox").value, fname); });
  }

  /* Read it and, if there is anything to show, move to the review. */
  function read(text, filename) {
    var res = $("#mtiResult");
    if (!String(text || "").trim()) {
      if (res) res.innerHTML = '<div class="readiness no" style="margin-top:14px">Paste the meeting first, or pick its file.</div>';
      return;
    }
    var parsed = M.parse(text, { filename: filename, roster: ST.listParts() });
    var pl = M.plan(parsed, ST.listParts());
    if (!pl.rows.length && !aiNow() && !LLM.freeReady()) {
      if (res) res.innerHTML = '<div class="readiness no" style="margin-top:14px">I couldn&rsquo;t find who was at this meeting</div>' +
        '<p class="dim" style="margin:8px 2px">Start each turn on its own line with the speaker&rsquo;s name in bold and a colon &mdash; ' +
        "<b>**The Critic:**</b> I don&rsquo;t trust it &mdash; or add a line like <b>Attended: The Critic, The Dreamer</b>, then try again.</p>";
      return;
    }
    closeSheet();
    setTimeout(function () { review(parsed, pl); }, 240);
  }

  /* Read text that arrived another way (Add a part, a copy-prompt meeting)
     straight into the review. */
  function readText(text, filename) {
    var parsed = M.parse(text, { filename: filename, roster: ST.listParts() });
    review(parsed, M.plan(parsed, ST.listParts()));
  }

  /* ================= checking it over ================= */

  var PRESENCE = {
    spoke: function (r) { return r.turns ? "spoke " + (r.turns === 1 ? "once" : r.turns + " times") : "spoke"; },
    attended: function () { return "listed as at the table"; },
    observed: function () { return "watched from the room"; },
    declined: function () { return "declined the invitation"; },
    mentioned: function () { return "came up in the meeting"; }
  };

  function review(parsed, pl) {
    var had = M.already(parsed);
    if (had) { alreadyPanel(had); return; }
    var st = { scanning: false, scanned: false, scanFailed: "", saving: false, open: true };
    var today = S.todayISO();

    openPanel("Bring in a meeting", "check it over",
      '<div class="profile">' +
      '<div class="card"><h3>The meeting</h3>' +
      '<label class="fieldlabel" for="mtiDate">When it was held</label>' +
      '<input type="date" id="mtiDate" max="' + esc(today) + '" value="' + esc(parsed.date) + '">' +
      (parsed.dateFound ? "" : '<p class="dim" style="margin:6px 2px 0">No date in the file, so it says today. If it was held another day, change it: the readings are filed on the day of the meeting.</p>') +
      '<label class="fieldlabel" for="mtiTopic">What was on the table</label>' +
      '<input id="mtiTopic" autocomplete="off" placeholder="a decision, a plan, a draft&hellip;" value="' + esc(parsed.topic || "") + '">' +
      "</div>" +
      '<div class="card"><h3>Who was there</h3>' +
      '<p class="dim" style="margin:0 0 8px">Check each one: the part it is in your library, a new part to add, or not a part at all.</p>' +
      '<div id="mtiRows"></div></div>' +
      '<div class="card"><h3>Round the table</h3><div id="mtiReadings"></div></div>' +
      '<div id="mtiAi"></div>' +
      '<div class="profile-cta">' +
      '<button class="btn btn-primary btn-big" id="mtiSave"></button>' +
      '<button class="btn btn-ghost btn-big" id="mtiCancel">Not now</button>' +
      "</div></div>", "",
      function () { st.open = false; return true; });

    function drawRows() {
      var box = $("#mtiRows");
      if (!box) return;
      var roster = ST.listParts();
      if (!pl.rows.length) {
        box.innerHTML = '<div class="prose none">' + (st.scanning
          ? "looking for who was there&hellip;"
          : "nobody found &mdash; each turn needs the speaker&rsquo;s name at the start of its line") + "</div>";
        return;
      }
      box.innerHTML = pl.rows.map(function (r, i) {
        var p = r.action === "update" && r.slug ? ST.getPart(r.slug) : null;
        var face = p ? '<span class="mti-ava' + P.cls(p) + '">' + P.face(p) + "</span>"
          : '<span class="mti-ava' + (r.action === "skip" ? " off" : " new") + '">' + esc(S.initial(r.names[0])) + "</span>";
        var asWritten = p && S.nameKey(p.name) !== S.nameKey(r.names[0]) ? " &middot; written as &ldquo;" + esc(r.names[0]) + "&rdquo;" : "";
        var sub = (PRESENCE[r.presence] || PRESENCE.spoke)(r) + asWritten + (r.byAI ? " &middot; found by AI" : "");
        var opts = roster.map(function (q) {
          var on = r.action === "update" && r.slug === q.slug;
          return '<option value="u:' + esc(q.slug) + '"' + (on ? " selected" : "") + ">" + esc(q.name) + "</option>";
        }).join("");
        return '<div class="mti-row">' + face +
          '<div class="mti-main"><div class="mti-name">' + esc(p ? p.name : r.names[0]) + "</div>" +
          '<div class="mti-sub">' + sub + "</div>" +
          '<select data-row="' + i + '" aria-label="What ' + esc(r.names[0]) + ' is">' +
          (roster.length ? '<optgroup label="A part in your library">' + opts + "</optgroup>" : "") +
          '<option value="new"' + (r.action === "new" ? " selected" : "") + ">Add &ldquo;" + esc(r.names[0]) + "&rdquo; as a new part</option>" +
          '<option value="skip"' + (r.action === "skip" ? " selected" : "") + ">Not a part &mdash; leave it out</option>" +
          "</select></div></div>";
      }).join("");
      document.querySelectorAll("#mtiRows select").forEach(function (sel) {
        sel.addEventListener("change", function () {
          var r = pl.rows[+sel.dataset.row];
          var v = sel.value;
          r.auto = false;
          if (v.indexOf("u:") === 0) { r.action = "update"; r.slug = v.slice(2); r.name = (ST.getPart(r.slug) || {}).name || r.name; }
          else if (v === "new") { r.action = "new"; r.slug = null; r.name = r.names[0]; }
          else r.action = "skip";
          buzz();
          drawRows(); drawReadings(); drawSave();
        });
      });
    }

    /* A reading only counts between two parts that are both kept. */
    function usable(x) {
      var a = M.rowOf(pl, x.from), b = M.rowOf(pl, x.toward);
      return a && b && a !== b && a.action !== "skip" && b.action !== "skip";
    }
    function shownName(n) {
      var r = M.rowOf(pl, n);
      if (!r) return n;
      var p = r.action === "update" && r.slug ? ST.getPart(r.slug) : null;
      return p ? p.name : r.names[0];
    }

    function drawReadings() {
      var box = $("#mtiReadings");
      if (!box) return;
      var list = pl.readings.filter(usable);
      if (!list.length) {
        box.innerHTML = '<div class="prose none">' + (st.scanning ? "looking for a round of the table&hellip;"
          : "No round of the table found in this file. You can take one afterwards, from the meeting&rsquo;s card on the Table tab.") + "</div>";
        return;
      }
      box.innerHTML = list.map(function (x) {
        var i = pl.readings.indexOf(x);
        return '<label class="mti-reading"><input type="checkbox" data-r="' + i + '"' + (x.on ? " checked" : "") + ">" +
          "<span><b>" + esc(shownName(x.from)) + "</b> toward <b>" + esc(shownName(x.toward)) + "</b>: " +
          esc(S.feelingLabel(x.rating).toLowerCase()) + (x.byAI ? ' <span class="dim">&middot; found by AI</span>' : "") + "</span></label>";
      }).join("") +
        '<p class="dim" style="margin:8px 2px 0">Each reading goes on the part that gave it, dated the day of the meeting, and thickens the thread between them on the map. Untick any that weren&rsquo;t really said.</p>';
      document.querySelectorAll("#mtiReadings input[type=checkbox]").forEach(function (cb) {
        cb.addEventListener("change", function () { pl.readings[+cb.dataset.r].on = cb.checked; drawSave(); });
      });
    }

    function drawAi() {
      var box = $("#mtiAi");
      if (!box) return;
      var ai = aiNow();
      if (ai) {
        box.innerHTML =
          (st.scanning ? '<div class="readiness ok">Reading it once more with AI, for anyone the names in bold missed&hellip;</div>' : "") +
          (st.scanFailed ? '<p class="dim" style="margin:0 2px 10px">The AI couldn&rsquo;t read it just now (' + esc(st.scanFailed) + "), so this is what the file itself shows.</p>" : "") +
          '<p class="dim" style="margin:0 2px 12px">When you save, each part&rsquo;s profile gets what this meeting showed about it &mdash; only its own words and what was said to it &mdash; written in by the AI and added to what is already there. Nothing is erased.</p>';
      } else if (LLM.freeReady()) {
        box.innerHTML = '<p class="dim" style="margin:0 2px 8px">Inner Table&rsquo;s free AI can write what each part said into its profile. ' +
          window.IFS.ui.connect.WHERE_WORDS_GO + ' <button class="linkbtn" id="mtiFree">Use the free AI</button></p>' +
          '<p class="dim" style="margin:0 2px 12px">Without it, the meeting card, the transcript, the readings and a dated line on each part are still saved.</p>';
        bind("#mtiFree", function () { window.IFS.ui.connect.sayYes(); drawAi(); scanIt(); });
      } else {
        box.innerHTML = '<p class="dim" style="margin:0 2px 12px">No AI is available right now, so this saves the meeting card, the transcript, the readings and a dated line on each part. ' +
          "Afterwards you can copy a prompt for any AI chat that writes what each part said into its profile.</p>";
      }
    }

    function drawSave() {
      var btn = $("#mtiSave");
      if (!btn) return;
      var keep = pl.rows.filter(function (r) { return r.action !== "skip"; });
      var fresh = keep.filter(function (r) { return r.action === "new" && !ST.getPart(S.slugify(r.name)); }).length;
      var upd = keep.length - fresh;
      btn.disabled = !keep.length || st.saving;
      btn.textContent = !keep.length ? "Nobody to save it to yet"
        : "Save" + (upd ? " · update " + upd + (upd === 1 ? " part" : " parts") : "") +
          (fresh ? (upd ? ", add " : " · add ") + fresh + " new" : "");
    }

    async function scanIt() {
      var ai = aiNow();
      if (!ai || st.scanning || st.scanned) return;
      st.scanning = true; st.scanFailed = "";
      drawAi(); if (!pl.rows.length) drawRows();
      try {
        var topicBefore = parsed.topic;
        await M.scan(ai, parsed, pl, ST.listParts());
        st.scanned = true;
        var tb = $("#mtiTopic");
        if (tb && !tb.value.trim() && parsed.topic && parsed.topic !== topicBefore) tb.value = parsed.topic;
      } catch (e) {
        st.scanFailed = e.message || "no answer";
      } finally {
        st.scanning = false;
        if (st.open) { drawRows(); drawReadings(); drawAi(); drawSave(); }
      }
    }

    drawRows(); drawReadings(); drawAi(); drawSave();
    bind("#mtiCancel", closePanel);
    $("#mtiSave").addEventListener("click", function () {
      if (st.saving) return;
      st.saving = true;
      drawSave();
      var res = M.apply(parsed, pl, {
        date: $("#mtiDate").value, topic: $("#mtiTopic").value, color: UI.voiceColor
      });
      st.open = false;
      if (res.already) { alreadyPanel(res.already); return; }
      UI.renderParts();
      window.IFS.ui.renderTable();
      buzz(12);
      var ai = aiNow();
      if (ai && res.writeFor.length) writeIn(res.transcriptId, res.writeFor, ai, res);
      else donePanel(res, null);
    });
    scanIt();
  }

  /* ================= writing it in ================= */

  function transcriptById(id) {
    return ST.state.transcripts.filter(function (x) { return x.id === id; })[0] || null;
  }

  /* One part at a time, so the person can watch it land - and so a failure
     part-way keeps everything written before it. Anything left is picked up
     from the meeting's card, or the next time the app opens. */
  async function writeIn(transcriptId, slugs, ai, res) {
    var t = transcriptById(transcriptId);
    if (!t) return;
    var status = {};
    slugs.forEach(function (sl) { status[sl] = "waiting"; });
    var open = true;
    openPanel("Writing it in", t.date,
      '<div class="profile"><div class="card"><h3>Into each part</h3><div id="mtiProg"></div></div>' +
      '<p class="dim" style="margin:0 2px">Each part is written in on its own, from what it said. You can close this &mdash; anything not finished is picked up from the meeting&rsquo;s card on the Table tab.</p></div>',
      "", function () { open = false; return true; });
    var LABEL = { waiting: "waiting", writing: "writing&hellip;", done: "&#10003; written in", nothing: "nothing new in it", later: "not yet" };
    var draw = function () {
      var box = $("#mtiProg");
      if (!box || !open) return;
      box.innerHTML = slugs.map(function (sl) {
        var p = ST.getPart(sl);
        if (!p) return "";
        return '<div class="sessionrow"><span class="rt-who"><span class="mini-ava' + P.cls(p) + '">' + P.face(p) + "</span>" + esc(p.name) +
          '</span><span class="dim" style="margin-left:auto">' + LABEL[status[sl]] + "</span></div>";
      }).join("");
    };
    draw();
    var wrote = [], none = [], failed = "";
    for (var i = 0; i < slugs.length; i++) {
      var sl = slugs[i];
      if (!ST.getPart(sl)) continue;
      status[sl] = "writing"; draw();
      try {
        var saved = await IN.transcript(ai, t, [sl]);
        if (saved.length) { wrote.push(sl); status[sl] = "done"; } else { none.push(sl); status[sl] = "nothing"; }
      } catch (e) {
        failed = e.message || "the AI didn't answer";
        slugs.slice(i).forEach(function (x) { status[x] = "later"; });
        draw();
        break;
      }
      draw();
      UI.renderParts();
    }
    UI.renderParts();
    var outcome = { wrote: wrote, none: none, failed: failed, left: M.pendingFor(t) };
    if (open) donePanel(res, outcome);
    else {
      var names = function (l) { return l.map(function (x) { var p = ST.getPart(x); return p ? p.name : x; }); };
      toast(wrote.length ? "Wrote the meeting into " + nameList(names(wrote)) : failed ? "Couldn't write the meeting in yet: " + failed : "The meeting is saved");
    }
  }

  /* What happened, plainly. res: what apply() returned (or a stand-in for a
     meeting brought in earlier); outcome: what the writing-in did, or null
     when there was no AI to do it. */
  function donePanel(res, outcome) {
    var t = transcriptById(res.transcriptId);
    var names = function (l) {
      return (l || []).map(function (x) { return ST.getPart(x); }).filter(Boolean);
    };
    var chips = function (parts) {
      return parts.map(function (p) {
        return '<button class="chip chip-btn" data-open="' + esc(p.slug) + '">' + esc(p.name) + "</button>";
      }).join(" ");
    };
    var line = function (label, html) { return html ? '<div class="sumrow"><b>' + label + "</b><div>" + html + "</div></div>" : ""; };
    var createdParts = names(res.createdSlugs);
    var changes = res.changes || [];
    var behind = changes.filter(function (c) { return !c.current; }).length;
    var left = outcome ? outcome.left : M.pendingFor(t);
    var noAI = !outcome;

    openPanel("Meeting saved", res.date || (t && t.date) || "",
      '<div class="profile">' +
      '<div class="readiness ok">&#10003; The meeting from ' + esc(res.date || (t && t.date) || "") + " is on the Table tab, and its transcript is in Past sessions.</div>" +
      '<div class="card"><h3>What changed</h3><div class="sumrows">' +
      line("New parts", chips(createdParts)) +
      (outcome ? line("Written into", chips(names(outcome.wrote))) : "") +
      (outcome ? line("Nothing new for", chips(names(outcome.none))) : "") +
      (noAI ? line("A dated line on", chips(names(res.updatedSlugs))) : "") +
      line("Round the table", changes.length
        ? esc(changes.length + (changes.length === 1 ? " reading" : " readings") + " recorded") +
          (behind ? esc(" - " + behind + " filed behind newer ones, so they count without changing where those parts stand now") : "")
        : "") +
      (left.length ? line("Not written in yet", chips(names(left)) +
        (outcome && outcome.failed ? '<div class="dim" style="margin-top:4px">' + esc(outcome.failed) + "</div>" : "")) : "") +
      "</div></div>" +
      (left.length && noAI
        ? '<p class="dim" style="margin:4px 2px 10px">To write what each part said into its profile without AI here: copy a prompt, paste it into any AI chat, and bring the profiles it writes back through <b>Add a part</b>. They merge into what is already there.</p>' +
          '<button class="btn btn-soft btn-big" id="mtiCopy">Copy the prompt</button>'
        : left.length && aiNow()
        ? '<button class="btn btn-soft btn-big" id="mtiRetry">Try writing it in again</button>'
        : "") +
      '<div class="profile-cta">' +
      (res.meetingId ? '<button class="btn btn-primary btn-big" id="mtiSee">See the meeting</button>' : "") +
      '<button class="btn btn-ghost btn-big" id="mtiDone">Done</button>' +
      "</div></div>");
    document.querySelectorAll("#panelBody [data-open]").forEach(function (el) {
      el.addEventListener("click", function () {
        closePanel();
        setTimeout(function () { UI.openProfile(el.dataset.open); }, 220);
      });
    });
    bind("#mtiCopy", function () { copyPrompt(res.transcriptId); });
    bind("#mtiRetry", function () {
      var ai = aiNow();
      if (ai && t) writeIn(t.id, M.pendingFor(t), ai, res);
    });
    bind("#mtiSee", function () {
      closePanel();
      UI.showView("table");
      setTimeout(function () { window.IFS.ui.openMeeting(res.meetingId); }, 260);
    });
    bind("#mtiDone", closePanel);
  }

  /* The same file a second time: say so, and offer only what is still to do. */
  function alreadyPanel(t) {
    var left = M.pendingFor(t);
    var m = (ST.state.table.meetings || []).filter(function (x) { return x.transcript === t.id; })[0];
    var who = left.map(ST.getPart).filter(Boolean).map(function (p) { return p.name; });
    var ai = aiNow();
    openPanel("Already brought in", t.date,
      '<div class="profile"><div class="card"><div class="prose">You brought this meeting in' + (t.imported ? " on " + esc(t.imported) : "") +
      ". Its card, transcript and readings are already saved, and bringing it in again would count its round of the table twice.</div>" +
      (who.length ? '<div class="prose" style="margin-top:10px">It hasn&rsquo;t been written into ' + esc(nameList(who)) + " yet.</div>" : "") +
      "</div>" +
      '<div class="profile-cta">' +
      (who.length && ai ? '<button class="btn btn-primary btn-big" id="mtiAgain">Write it into ' + esc(nameList(who)) + "</button>" : "") +
      (who.length && !ai ? '<button class="btn btn-soft btn-big" id="mtiCopy">Copy a prompt for any AI chat</button>' : "") +
      (m ? '<button class="btn btn-soft btn-big" id="mtiSee">See the meeting</button>' : "") +
      '<button class="btn btn-ghost btn-big" id="mtiDone">Done</button>' +
      "</div></div>");
    bind("#mtiAgain", function () {
      writeIn(t.id, left, ai, { transcriptId: t.id, meetingId: m ? m.id : "", date: t.date, createdSlugs: [], updatedSlugs: [], changes: [] });
    });
    bind("#mtiCopy", function () { copyPrompt(t.id); });
    bind("#mtiSee", function () {
      closePanel();
      UI.showView("table");
      setTimeout(function () { window.IFS.ui.openMeeting(m.id); }, 260);
    });
    bind("#mtiDone", closePanel);
  }

  /* No AI here: a prompt for any AI chat, carrying the meeting and the
     profiles of the parts still to be written into. */
  function copyPrompt(transcriptId) {
    var t = transcriptById(transcriptId);
    if (!t) return;
    var left = M.pendingFor(t);
    var parts = (left.length ? left : t.writeFor || []).map(ST.getPart).filter(Boolean);
    if (!parts.length) { toast("Every part from this meeting is already written in"); return; }
    var prompt = T.meetingPortable(parts, t.text, t.date);
    if (!navigator.clipboard) { toast("Copying isn't available here - try another browser"); return; }
    navigator.clipboard.writeText(prompt).then(function () {
      toast("Prompt copied - paste it into any AI chat, then bring the profiles back through Add a part");
      buzz();
    }, function () { toast("Copy failed - try again, or use a device that allows copying"); });
  }

  /* From a meeting's own card: the parts it has not reached yet. */
  function finishFromCard(transcriptId, meetingId) {
    var t = transcriptById(transcriptId);
    if (!t) return;
    var ai = aiNow();
    var left = M.pendingFor(t);
    if (!left.length) { toast("Every part from this meeting is already written in"); return; }
    if (ai) writeIn(t.id, left, ai, { transcriptId: t.id, meetingId: meetingId, date: t.date, createdSlugs: [], updatedSlugs: [], changes: [] });
    else copyPrompt(t.id);
  }

  window.IFS.ui.meetingImport = {
    open: importSheet, readText: readText, finishFromCard: finishFromCard, copyPrompt: copyPrompt
  };
})();
