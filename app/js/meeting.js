/* Inner Table - bringing in a table meeting that was held somewhere else.

   A meeting run in another AI chat (copy-prompt mode), through the Claude Code
   skill, or written up by hand after sitting at the table alone comes back as
   a markdown file. This reads it: when it happened and what was on the table,
   who spoke, who watched from the room and who declined, and the round of the
   table at the end - then lands it the way a meeting held here lands. A card on
   the Table tab, the transcript in Past sessions, the readings on the parts that
   gave them, a dated line on each part that was there, a new profile for any
   part the library has not met yet, and (with AI) each part's own profile
   written into from what it said.

   Nothing here touches the DOM, so the whole of it runs under test in Node.
   ui-meeting.js shows the person what was found before anything is saved; the
   reading below is a proposal, and the person has the last word on every row.

   What it must never do:
   - count a meeting twice. A round's `rounds` counts meetings that actually
     happened, so the same file brought in again is recognised (by a hash of
     its text) and its readings are not applied a second time;
   - guess a reading. Only a feeling word tied to a named part counts, and only
     the five words of the scale;
   - put Self, the person, or the facilitating AI into the library as parts. */
(function () {
  "use strict";
  var S = window.IFS.schema;
  var MD = window.IFS.md;
  var ST = window.IFS.store;

  var nameKey = S.nameKey;

  var FEEL = {};
  S.FEELINGS.forEach(function (f) { FEEL[f.key] = f.val; });
  var FEEL_RE = "hostile|wary|neutral|warm|close";

  /* Who chairs or facilitates: Self, or the AI standing in for it. */
  var SELF_KEYS = ["self", "selfsynthesis", "facilitator", "chair", "guide", "narrator", "host", "assistant", "ai",
    "claude", "chatgpt", "gemini", "copilot", "selffacilitating", "selfchair", "selfasfacilitator"];
  /* The person whose parts these are. */
  var PERSON_KEYS = ["you", "me", "i", "person", "user", "client", "myself", "human"];

  /* Labels that look like a speaker's name in bold but are a heading or a
     field of the write-up. Never a part, never shown as one. */
  var META_KEYS = {
    date: "date", when: "date", held: "date", meetingdate: "date",
    topic: "topic", agenda: "topic", onthetable: "topic", material: "topic", thematerial: "topic", question: "topic",
    subject: "topic", about: "topic", whatsonthetable: "topic", decision: "topic",
    attended: "attended", attendees: "attended", present: "attended", atthetable: "attended", seated: "attended",
    participants: "attended", partspresent: "attended", whowasthere: "attended", seatedatthetable: "attended",
    observed: "observed", observers: "observed", observing: "observed", intheroom: "observed", watching: "observed",
    sideoftheroom: "observed", observedfromtheroom: "observed",
    declined: "declined", decliners: "declined", absent: "declined", notpresent: "declined", stayedaway: "declined",
    declinedtheinvitation: "declined"
  };
  var LABEL_KEYS = ["openinground", "opening", "discussion", "discussionround", "synthesis", "selfsynthesis", "selfssynthesis",
    "wherethepartsagree", "wheretheyagree", "agreements", "agreement", "wheretheyrepolarized", "wheretheyarepolarized",
    "polarizations", "polarization", "whateachpartneeds", "needs", "recommendation", "selfledrecommendation",
    "roundthetable", "roundofthetable", "theround", "close", "closing", "closethetable", "convene", "convening",
    "summary", "notes", "note", "nextsteps", "nextstep", "takeaways", "reflection", "checkin", "background", "context",
    "transcript", "part", "parts", "outcome", "result", "results", "room", "theroom", "time", "location", "title",
    "meeting", "tablemeeting", "session", "intro", "introduction", "ending", "end", "afterwards", "aftercare"];
  /* A name holding one of these words reads as a heading more often than as a
     part. It is still offered - as "not a part" until the person says so. */
  var LABELISH = /\b(round|synthesis|agree|agreement|polari[sz]\w*|needs?|recommend\w*|summary|reflection|discussion|opening|closing|meeting|session|notes?|takeaways?|steps?|question|answer|what|where|how|why)\b/i;
  /* ...and a label over what Self said: its words are Self's. */
  var SELF_LABEL = /synthesis|agree|polari[sz]|\bneeds?\b|recommend|where (?:the parts|they)|what each part|selfled/i;

  /* ---------------- small helpers ---------------- */

  function hashText(text) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    var h = 5381, h2 = 52711;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h = ((h * 33) ^ c) >>> 0;
      h2 = ((h2 * 31) + c) >>> 0;
    }
    return "mf" + h.toString(36) + h2.toString(36) + s.length.toString(36);
  }

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* A speaker's name as written, cleaned of the markup around it:
     "**The Critic (manager):**" and "[The Critic]" are both The Critic. */
  function cleanName(raw) {
    var s = String(raw == null ? "" : raw)
      .replace(/[*_`~]/g, "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/^\s*(?:as|from)\s+/i, "")
      .replace(/\s+(?:says|said|speaks|speaking|answers|replies|responds)\s*$/i, "")
      .replace(/[^A-Za-z0-9'’.&\- ]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s.\-'’]+|[\s.\-:]+$/g, "")
      .trim();
    if (!s || s.length > 48) return "";
    return s;
  }

  function roleOf(name, roster) {
    var k = nameKey(name);
    if (!k) return "none";
    if (S.findPart(name, roster)) {
      // a part the person named "The Guide" is a part, not the facilitator
      var hit = S.findPart(name, roster);
      if (nameKey(hit.name) === k || nameKey(hit.slug) === k) return "part";
    }
    if (SELF_KEYS.indexOf(k) >= 0 || /^self/.test(k) && k.length <= 16) return "self";
    if (PERSON_KEYS.indexOf(k) >= 0) return "person";
    return "part";
  }

  /* ---------------- dates and topics ---------------- */

  var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

  function isoOf(y, m, d, today) {
    y = +y; m = +m; d = +d;
    if (!(y >= 1990 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
    var iso = y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
    return iso <= today ? iso : "";   // a meeting cannot have happened tomorrow
  }

  function dateIn(text, today) {
    var s = String(text || "");
    var m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) { var a = isoOf(m[1], m[2], m[3], today); if (a) return a; }
    var mon = "(" + MONTHS.join("|") + "|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?";
    m = new RegExp(mon + "\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})", "i").exec(s);
    if (m) { var b = isoOf(m[3], monthNum(m[1]), m[2], today); if (b) return b; }
    m = new RegExp("(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?" + mon + ",?\\s+(\\d{4})", "i").exec(s);
    if (m) { var c = isoOf(m[3], monthNum(m[2]), m[1], today); if (c) return c; }
    return "";
  }
  function monthNum(word) {
    var w = String(word).toLowerCase().slice(0, 3);
    for (var i = 0; i < MONTHS.length; i++) if (MONTHS[i].slice(0, 3) === w) return i + 1;
    return 0;
  }

  var GENERIC_TOPIC = /^(?:inner\s+)?(?:table|meeting|table meeting|transcript|session|notes?|minutes|parts meeting|meeting notes|table session|fraser'?s table|dissociative table)$/i;

  function topicFromFilename(name) {
    var base = String(name || "").replace(/^.*[\\/]/, "").replace(/\.[A-Za-z0-9]{1,9}$/, "");
    base = base.replace(/\d{4}-\d{1,2}-\d{1,2}/, " ")
      .replace(/\b(?:inner|table|meeting|session|transcript|notes|parts|minutes)\b/gi, " ")
      .replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    return base.length >= 3 && /[a-z]/i.test(base) ? base : "";
  }

  function topicFromHeading(line) {
    var t = String(line || "").replace(/^#+\s*/, "").replace(/[*_`]/g, "").trim();
    t = t.replace(/\d{4}-\d{1,2}-\d{1,2}/g, " ")
      .replace(/^(?:inner\s+)?(?:table\s+meeting|parts\s+meeting|meeting|table|session|transcript)\b\s*/i, "")
      .replace(/^[\s:—–\-·|,]+|[\s:—–\-·|,]+$/g, "")
      .replace(/^(?:on|about|re|regarding)\b[:\s]*/i, "")
      .replace(/\s+/g, " ").trim();
    return t.length >= 3 && !GENERIC_TOPIC.test(t) ? t : "";
  }

  /* ---------------- reading the file ---------------- */

  /* A turn that starts mid-line ("... **The Dreamer:** ...") is given a line
     of its own, so every turn begins where a line does. */
  function splitInlineTurns(text) {
    return String(text).replace(/([^\n])[ \t]*(\*\*[^*\n]{1,48}?:\*\*|\*\*[^*\n]{1,48}?\*\*:)/g, "$1\n$2");
  }

  /* What a line opens with, if it opens a turn: { name, rest, how }. */
  function markerOf(line) {
    var l = String(line).replace(/^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?/, "");
    var m = /^(\*\*|__)([^*_\n]{1,60}?)\1/.exec(l);
    if (m) {
      var inner = m[2], after = l.slice(m[0].length);
      var colonIn = /:\s*$/.test(inner);
      var sep = /^\s*(?::|—|–|-(?=\s))\s*/.exec(after);
      if (colonIn || sep || !after.trim()) {
        return { name: inner.replace(/:\s*$/, ""), rest: sep ? after.slice(sep[0].length) : after.replace(/^\s+/, ""), how: "bold" };
      }
      return null;
    }
    m = /^\[([^\]\n]{1,60})\](?!\()\s*:?\s*/.exec(l);
    if (m) return { name: m[1], rest: l.slice(m[0].length), how: "bracket" };
    m = /^#{1,6}\s+(.{1,60}?)\s*#*\s*$/.exec(l);
    if (m) return { name: m[1], rest: "", how: "heading" };
    m = /^([A-Z][A-Za-z0-9'’.&\- ]{0,40}?|[A-Z]{2,12})\s*:\s+(.*)$/.exec(l);
    if (m && m[1].trim().split(/\s+/).length <= 5) return { name: m[1], rest: m[2], how: "plain" };
    return null;
  }

  function listNames(value) {
    return String(value || "").split(/,|;|\/|&|\band\b|\bwith\b/i).map(function (x) { return cleanName(x); })
      .filter(function (n) { return n && !/^(?:none|nobody|no one|n\/?a|nothing|-)$/i.test(n); });
  }

  /* text -> {
       text, hash, date, dateFound, topic,
       speakers: [{ name, role: part|self|person, turns, chars }],
       listed: { attended: [names], observed: [names], declined: [names] },
       readings: [{ from, toward, rating }],
       voices: [{ name, line }], synthesis,
       segments: [{ name, role, text, at }]      // at: character offset
     }
     opts: { filename, today, roster } */
  function parse(text, opts) {
    opts = opts || {};
    var today = opts.today || S.todayISO();
    var roster = opts.roster || (ST ? ST.listParts() : []);
    var src = String(text == null ? "" : text).replace(/^﻿/, "").replace(/\r\n?/g, "\n");
    var body = splitInlineTurns(src);
    var lines = body.split("\n");

    // plain "Name: ..." turns count only when the name recurs or is known -
    // "Note: ..." once in a write-up is not a speaker
    var plainCount = {};
    lines.forEach(function (ln) {
      var mk = markerOf(ln);
      if (mk && mk.how === "plain") { var k = nameKey(cleanName(mk.name)); if (k) plainCount[k] = (plainCount[k] || 0) + 1; }
    });

    var meta = { date: "", topic: "" };
    var listed = { attended: [], observed: [], declined: [] };
    var segments = [], current = null, pos = 0, firstHeading = "";

    /* A heading or a bold label rather than a name: a known section word,
       or two or more words that read like one ("Where the parts agree"). */
    var isLabel = function (name, k) {
      if (LABEL_KEYS.indexOf(k) >= 0) return true;
      if (S.findPart(name, roster) && nameKey(S.findPart(name, roster).name) === k) return false;
      return name.split(/\s+/).length >= 2 && LABELISH.test(name);
    };

    lines.forEach(function (ln, idx) {
      var at = pos;
      pos += ln.length + 1;
      var mk = markerOf(ln);
      // an app transcript's "GUIDE: **Self:** ..." - the bold name is the speaker
      if (mk && mk.how === "plain" && /^(?:YOU|GUIDE)$/.test(mk.name.trim())) {
        var inner = markerOf(mk.rest);
        if (inner && inner.how === "bold") mk = inner;
      }
      if (mk) {
        var name = cleanName(mk.name);
        var k = nameKey(name);
        var metaKind = META_KEYS[k];
        if (metaKind) {
          var val = mk.rest.replace(/[*_`]/g, "").trim();
          if (metaKind === "date" && !meta.date) meta.date = dateIn(val, today);
          else if (metaKind === "topic" && !meta.topic && val) meta.topic = val;
          else if (listed[metaKind]) listed[metaKind] = listed[metaKind].concat(listNames(val));
          current = null;
          return;
        }
        if (mk.how === "heading") {
          if (!firstHeading && idx < 20) firstHeading = ln;
          var role = k ? roleOf(name, roster) : "none";
          var known = role === "part" && S.findPart(name, roster);
          if ((role === "self" || role === "person" || known) && !isLabel(name, k)) {
            current = { name: known ? known.name : name, role: role, text: "", at: at };
            segments.push(current);
          } else current = null;          // a section heading ends the turn before it
          return;
        }
        if (name && k && isLabel(name, k)) {
          // "**Self's synthesis:**" opens Self's words; any other label ends a turn
          if (mk.how !== "plain" && SELF_LABEL.test(name)) {
            current = { name: "Self", role: "self", text: mk.rest, at: at };
            segments.push(current);
          } else current = null;
          return;
        }
        var ok = name && k &&
          (mk.how !== "plain" || plainCount[k] >= 2 || roleOf(name, roster) !== "part" || S.findPart(name, roster));
        if (ok) {
          current = { name: name, role: roleOf(name, roster), text: mk.rest, at: at };
          segments.push(current);
          return;
        }
      }
      if (current) current.text += (current.text ? "\n" : "") + ln;
      else if (!firstHeading && /^#\s/.test(ln)) firstHeading = ln;
    });
    segments.forEach(function (s) { s.text = s.text.trim(); });
    segments = segments.filter(function (s) { return s.text || s.role !== "part"; });

    /* speakers, in the order they first spoke */
    var byKey = {}, speakers = [];
    segments.forEach(function (s) {
      var k = nameKey(s.name);
      if (!byKey[k]) { byKey[k] = { name: s.name, role: s.role, turns: 0, chars: 0 }; speakers.push(byKey[k]); }
      byKey[k].turns++;
      byKey[k].chars += s.text.length;
    });

    var date = meta.date || dateIn(opts.filename, today) || dateIn(src.slice(0, 2000), today);
    var topic = meta.topic || topicFromFilename(opts.filename) || topicFromHeading(firstHeading);

    /* where the round of the table starts: the first mention of it in the
       later part of the write-up (the convening often promises one early on) */
    var roundAt = -1;
    var ROUND = /round(?:ing)?\s+(?:of\s+)?the\s+table|round[- ]the[- ]table|\bthe round\b|feelings?\s+round|how\s+(?:each|every|they|the\s+parts?)\s+(?:part\s+)?(?:is\s+|are\s+)?feel(?:s|ing)?\s+toward/i;
    var cuts = [];
    var re = new RegExp(ROUND.source, "gi"), mm;
    while ((mm = re.exec(body)) !== null) cuts.push(mm.index);
    var late = cuts.filter(function (c) { return c >= body.length * 0.4; });
    if (late.length) roundAt = late[0];
    else if (cuts.length) roundAt = cuts[0];

    var parsed = {
      text: src, hash: hashText(src), date: date || today, dateFound: !!date, topic: topic,
      speakers: speakers, listed: listed, segments: segments, roundAt: roundAt
    };
    parsed.readings = findReadings(parsed, body, roster);
    var sum = landings(parsed);
    parsed.voices = sum.voices;
    parsed.synthesis = sum.synthesis;
    return parsed;
  }

  /* ---------------- the round of the table ---------------- */

  /* Everyone a reading could be about: the library, and whoever spoke or was
     listed. Longest spellings first, so "The Little One" beats "Little". */
  function entitiesFor(parsed, roster) {
    var ents = [], seen = {};
    var add = function (name) {
      var k = nameKey(name);
      if (!k || seen[k] || roleOf(name, roster) !== "part") return;
      var hit = S.findPart(name, roster);
      var key = hit ? nameKey(hit.name) : k;
      var canon = hit ? hit.name : name;
      var e = ents.filter(function (x) { return x.key === key; })[0];
      if (!e) { e = { key: key, name: canon, variants: [] }; ents.push(e); }
      seen[k] = 1;
      [name, String(name).replace(/^the\s+/i, ""), hit ? hit.name : "", hit ? hit.name.replace(/^the\s+/i, "") : "",
        hit ? hit.slug.replace(/-/g, " ") : ""].forEach(function (v) {
        v = String(v || "").trim();
        if (v.length >= 3 && e.variants.indexOf(v.toLowerCase()) < 0) e.variants.push(v.toLowerCase());
      });
    };
    roster.forEach(function (p) { add(p.name); });
    parsed.speakers.forEach(function (s) { add(s.name); });
    ["attended", "observed", "declined"].forEach(function (k) { parsed.listed[k].forEach(add); });
    return ents;
  }

  /* Replace every part named in `text` with \u0001P<i>\u0002 and every feeling
     word with \u0001F<rating>\u0002 - so the patterns below read structure, not
     spelling. A feeling word with a "not" in front of it is not a reading. */
  function tag(text, ents) {
    var all = [];
    ents.forEach(function (e, i) { e.variants.forEach(function (v) { all.push({ v: v, i: i }); }); });
    all.sort(function (a, b) { return b.v.length - a.v.length; });
    var out = String(text);
    if (all.length) {
      var re = new RegExp("(^|[^A-Za-z0-9])(" + all.map(function (x) { return escRe(x.v); }).join("|") + ")(?![A-Za-z0-9])", "gi");
      out = out.replace(re, function (m, pre, v) {
        var hit = all.filter(function (x) { return x.v === v.toLowerCase(); })[0];
        return pre + "\u0001P" + hit.i + "\u0002";
      });
    }
    var NEG = /\b(?:not|never|isn'?t|wasn'?t|aren'?t|don'?t|doesn'?t|didn'?t|no longer|hardly|barely)\s+(?:\w+\s+){0,2}$/i;
    out = out.replace(new RegExp("\\b(" + FEEL_RE + ")\\b", "gi"), function (m, w, off, str) {
      return NEG.test(str.slice(Math.max(0, off - 30), off)) ? m : "\u0001F" + FEEL[w.toLowerCase()] + "\u0002";
    });
    return out;
  }

  var P = "\\u0001P(\\d+)\\u0002", F = "\\u0001F(\\d)\\u0002", THE = "(?:the\\s+)?";
  var FILL = "(?:\\s*(?:i'?m|i am|i feel|i'd say|it'?s|probably|maybe|still|now|just|feeling|pretty|quite|a bit|more|less|mostly|really|very|so|somewhat|kind of|sort of)\\b)*";
  // from-part, then toward-part, then feeling: "The Critic -> The Dreamer: wary",
  // or a table row - these name both sides, so they count anywhere in the file
  var LINE_SYM = new RegExp(P + "\\s*(?:→|->|=>|⟶|⇒)\\s*" + P + "\\s*(?:[:\\-–—=|,]\\s*)?" + FILL + "\\s*\\**\\s*" + F, "gi");
  var LINE_TABLE = new RegExp("\\|\\s*" + P + "\\s*\\|\\s*" + P + "\\s*\\|\\s*\\**\\s*" + F, "gi");
  // ...and in words, which count only in the round itself: "The Critic toward
  // the Dreamer: wary", "The Critic feels wary toward the Dreamer"
  var LINE_WORD = new RegExp(P + "\\s+(?:toward|towards|feels\\s+toward|feels\\s+towards|to)\\s+" + THE + P + "\\s*[:\\-–—=,]\\s*" + FILL + "\\s*\\**\\s*" + F, "gi");
  var SAYS_OF = new RegExp(P + "\\s+(?:feels?|felt|is|was|said(?:\\s+it\\s+(?:is|was|felt|feels))?|says(?:\\s+it\\s+(?:is|feels))?|answered|named)" + FILL + "\\s+" + F + "\\s+(?:toward|towards|to|of|about|with)\\s+" + THE + P, "gi");
  // a part's own words in the round: "warm toward the Dreamer", "toward the
  // Dreamer - wary", "The Dreamer: wary", "The Dreamer (warm)", "The Dreamer: 4"
  var OWN = [
    { re: new RegExp(F + "\\s+(?:toward|towards|to|of|about|for|with|at)\\s+" + THE + P, "gi"), f: 1, p: 2 },
    { re: new RegExp("(?:toward|towards|to|with)\\s+" + THE + P + "[\\s:\\-–—,.…]*" + FILL + "\\s*\\**\\s*" + F, "gi"), p: 1, f: 2 },
    { re: new RegExp(P + "\\s*\\(\\s*" + F, "gi"), p: 1, f: 2 },
    { re: new RegExp(P + "[\\s.…]*(?:[:\\-–—=→]|->)\\s*\\**\\s*" + F, "gi"), p: 1, f: 2 },
    { re: new RegExp(P + "\\s*(?:[:\\-–—=]|->)\\s*([1-5])(?:\\s*/\\s*5)?(?![0-9])", "gi"), p: 1, f: 2 }
  ];

  function spaces(n) { return new Array(n + 1).join(" "); }

  function findReadings(parsed, body, roster) {
    var ents = entitiesFor(parsed, roster);
    var found = {}, order = [];
    var put = function (fromI, towardI, rating) {
      var a = ents[fromI], b = ents[towardI];
      var r = Math.round(Number(rating));
      if (!a || !b || a.key === b.key || !(r >= 1 && r <= 5)) return;
      var k = a.key + ">" + b.key;
      if (!found[k]) order.push(k);
      found[k] = { from: a.name, toward: b.name, rating: r };
    };
    var run = function (re, text, fn) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(text)) !== null) fn(m);
      re.lastIndex = 0;
      return text.replace(re, function (x) { return spaces(x.length); });
    };
    var round = parsed.roundAt >= 0;

    // lines that name both sides
    run(LINE_TABLE, tag(body, ents), function (m) { put(+m[1], +m[2], +m[3]); });
    run(LINE_SYM, tag(body, ents), function (m) { put(+m[1], +m[2], +m[3]); });
    if (round) {
      var tail = tag(body.slice(parsed.roundAt), ents);
      tail = run(LINE_WORD, tail, function (m) { put(+m[1], +m[2], +m[3]); });
      run(SAYS_OF, tail, function (m) { put(+m[1], +m[3], +m[2]); });
    }

    // a part's own words, from the round on
    if (!round) return order.map(function (k) { return found[k]; });
    var keys = ents.map(function (e) { return e.key; });
    parsed.segments.forEach(function (s) {
      if (s.role !== "part" || s.at < parsed.roundAt - 1) return;
      var hit = S.findPart(s.name, roster);
      var me = keys.indexOf(hit ? nameKey(hit.name) : nameKey(s.name));
      if (me < 0) return;
      var t = tag(s.text, ents);
      // lines naming both sides were read above
      [LINE_TABLE, LINE_SYM, LINE_WORD, SAYS_OF].forEach(function (re) { t = run(re, t, function () {}); });
      /* Every way a phrase can tie a feeling to a part, taken earliest first
         and never two over the same words: "warm toward the Dreamer, wary of
         Little One" is two readings, not one reading of the Dreamer twice. */
      var cands = [];
      OWN.forEach(function (o) {
        o.re.lastIndex = 0;
        var m;
        while ((m = o.re.exec(t)) !== null) {
          cands.push({ s: m.index, e: m.index + m[0].length, p: +m[o.p], f: +m[o.f] });
          o.re.lastIndex = m.index + 1;
        }
      });
      cands.sort(function (a, b) { return a.s - b.s || (a.e - a.s) - (b.e - b.s); });
      var taken = [];
      cands.forEach(function (c) {
        if (taken.some(function (x) { return c.s < x.e && x.s < c.e; })) return;
        if (c.p === me) return;
        taken.push(c);
        put(me, c.p, c.f);
      });
      taken.forEach(function (x) { t = t.slice(0, x.s) + spaces(x.e - x.s) + t.slice(x.e); });
      // what is left: one other part and one feeling in the same clause
      t.split(/[.!?;\n]+/).forEach(function (clause) {
        var ps = [], fs = [], r = /\u0001([PF])(\d+)\u0002/g, x;
        while ((x = r.exec(clause)) !== null) {
          if (x[1] === "P" && +x[2] !== me) ps.push(+x[2]);
          if (x[1] === "F") fs.push(+x[2]);
        }
        if (ps.length === 1 && fs.length === 1) put(me, ps[0], fs[0]);
      });
    });
    return order.map(function (k) { return found[k]; });
  }

  /* Where each part landed, and what Self made of it, for the card - the last
     thing each part said before the round, and Self's longest late word. */
  function landings(parsed) {
    var before = function (s) { return parsed.roundAt < 0 || s.at < parsed.roundAt; };
    var voices = [];
    parsed.speakers.filter(function (sp) { return sp.role === "part"; }).forEach(function (sp) {
      var mine = parsed.segments.filter(function (s) { return nameKey(s.name) === nameKey(sp.name) && s.text; });
      var pick = mine.filter(before).pop() || mine[mine.length - 1];
      if (pick) voices.push({ name: sp.name, line: MD.firstSentences(MD.dropFillerLead(pick.text), 2, 160) });
    });
    var selfs = parsed.segments.filter(function (s) { return s.role === "self" && s.text; });
    var late = selfs.filter(before).slice(-3);
    var best = late.filter(function (s) { return s.text.length >= 200; }).pop() ||
      late.slice().sort(function (a, b) { return b.text.length - a.text.length; })[0];
    return { voices: voices, synthesis: best ? MD.firstSentences(MD.dropFillerLead(best.text), 3, 260) : "" };
  }

  /* Does pasted text read as a meeting rather than notes about one part? Two
     or more parts taking turns, or one turn and the words "table meeting". */
  function looksLikeMeeting(text, roster) {
    var t = String(text || "");
    if (!t.trim()) return false;
    var p = parse(t, { roster: roster || [] });
    var parts = p.speakers.filter(function (s) { return s.role === "part"; }).length;
    return parts >= 2 || (parts >= 1 && /table\s+meeting|round\s+(?:of\s+)?the\s+table|fraser/i.test(t));
  }

  /* ---------------- who was there: a plan the person can change ---------------- */

  /* rows: [{ id, name, names: [spellings], slug (existing part) | null,
             action: "update" | "new" | "skip", presence: spoke | attended |
             observed | declined | mentioned, turns, type, byAI, auto }]
     readings: [{ from, toward, rating, on, byAI }] */
  function plan(parsed, roster) {
    roster = roster || (ST ? ST.listParts() : []);
    var rows = [];
    var rowFor = function (name) {
      var k = nameKey(name);
      var hit = S.findPart(name, roster);
      return rows.filter(function (r) {
        return (hit && r.slug === hit.slug) || r.names.some(function (n) { return nameKey(n) === k; });
      })[0] || null;
    };
    var add = function (name, presence, turns) {
      name = cleanName(name);
      var k = nameKey(name);
      if (!k || roleOf(name, roster) !== "part" || LABEL_KEYS.indexOf(k) >= 0) return null;
      var r = rowFor(name);
      if (r) {
        if (r.names.indexOf(name) < 0) r.names.push(name);
        if (presence === "spoke" || (r.presence !== "spoke" && presence === "attended")) r.presence = presence;
        r.turns += turns || 0;
        return r;
      }
      var hit = S.findPart(name, roster);
      r = {
        id: "r" + rows.length, name: hit ? hit.name : name, names: [name], slug: hit ? hit.slug : null,
        presence: presence, turns: turns || 0, type: "", byAI: false, auto: true
      };
      r.action = hit ? "update" : (LABELISH.test(name) || presence === "mentioned" ? "skip" : "new");
      rows.push(r);
      return r;
    };
    parsed.speakers.forEach(function (s) { if (s.role === "part") add(s.name, "spoke", s.turns); });
    parsed.listed.attended.forEach(function (n) { add(n, "attended"); });
    parsed.listed.observed.forEach(function (n) { var r = add(n, "observed"); if (r && r.presence !== "spoke") r.presence = "observed"; });
    parsed.listed.declined.forEach(function (n) { var r = add(n, "declined"); if (r && r.presence !== "spoke") r.presence = "declined"; });
    return {
      rows: rows,
      readings: parsed.readings.map(function (r) { return { from: r.from, toward: r.toward, rating: r.rating, on: true, byAI: false }; })
    };
  }

  /* The row a name in a reading belongs to, or null. */
  function rowOf(pl, name, roster) {
    var k = nameKey(name);
    var hit = S.findPart(name, roster || (ST ? ST.listParts() : []));
    return pl.rows.filter(function (r) {
      return r.names.some(function (n) { return nameKey(n) === k; }) || nameKey(r.name) === k || (hit && r.slug === hit.slug);
    })[0] || null;
  }

  /* What a second reading by the AI found that the first one did not: parts
     that spoke without a name in bold, or only appeared in the telling, and
     readings said in prose. Added as proposals - the person still decides -
     and never over a choice the person already made. scan is the AI's JSON:
     { topic, synthesis, parts: [{name, slug, type, present}], readings: [{from, toward, feeling}] } */
  function mergeScan(pl, parsed, scan, roster) {
    roster = roster || (ST ? ST.listParts() : []);
    if (!scan || typeof scan !== "object") return pl;
    var str = function (v) { return typeof v === "string" ? v.trim() : ""; };
    (Array.isArray(scan.parts) ? scan.parts : []).forEach(function (sp) {
      if (!sp || typeof sp !== "object") return;
      var name = cleanName(str(sp.name) || str(sp.slug));
      if (!name || roleOf(name, roster) !== "part" || LABEL_KEYS.indexOf(nameKey(name)) >= 0) return;
      var present = ["spoke", "observed", "declined", "mentioned", "attended"].indexOf(str(sp.present).toLowerCase()) >= 0
        ? str(sp.present).toLowerCase() : "mentioned";
      var bySlug = str(sp.slug) ? roster.filter(function (p) { return p.slug === str(sp.slug); })[0] : null;
      var hit = bySlug || S.findPart(name, roster);
      var type = str(sp.type).toLowerCase();
      var r = rowOf(pl, hit ? hit.name : name, roster);
      if (r) {
        if (r.auto) {
          if (present === "spoke" && r.presence !== "spoke") r.presence = "spoke";
          if (!r.slug && r.action === "skip" && (present === "spoke" || present === "observed" || present === "attended")) r.action = "new";
        }
        if (!r.type && S.PART_TYPES.indexOf(type) >= 0 && type !== "unknown") r.type = type;
        return;
      }
      pl.rows.push({
        id: "r" + pl.rows.length, name: hit ? hit.name : name, names: [name], slug: hit ? hit.slug : null,
        action: hit ? "update" : (present === "mentioned" ? "skip" : "new"),
        presence: present, turns: 0, type: S.PART_TYPES.indexOf(type) >= 0 && type !== "unknown" ? type : "",
        byAI: true, auto: true
      });
    });
    (Array.isArray(scan.readings) ? scan.readings : []).forEach(function (r) {
      if (!r || typeof r !== "object") return;
      var rating = FEEL[str(r.feeling).toLowerCase()] || 0;
      var from = str(r.from), toward = str(r.toward);
      if (!rating || !from || !toward || nameKey(from) === nameKey(toward)) return;
      var a = rowOf(pl, from, roster), b = rowOf(pl, toward, roster);
      if (!a || !b || a === b) return;
      // the file's own words stand over the AI's reading of them
      var have = pl.readings.some(function (x) {
        return rowOf(pl, x.from, roster) === a && rowOf(pl, x.toward, roster) === b;
      });
      if (!have) pl.readings.push({ from: a.name, toward: b.name, rating: rating, on: true, byAI: true });
    });
    if (!parsed.topic && str(scan.topic)) parsed.topic = str(scan.topic).slice(0, 200);
    if (!parsed.synthesis && str(scan.synthesis)) parsed.synthesis = str(scan.synthesis).slice(0, 600);
    return pl;
  }

  /* Ask the AI for its reading of the meeting (templates.meetingScanSystem)
     and fold it into the plan. A failed or empty answer changes nothing:
     what the file itself showed is still there to save. */
  async function scan(ai, parsed, pl, roster) {
    var T = window.IFS.templates, LLM = window.IFS.llm, IN = window.IFS.integrate;
    roster = roster || ST.listParts();
    var reply = await LLM.chat(ai, T.meetingScanSystem(roster),
      [{ role: "user", text: T.meetingScanAsk(parsed.text) }], { json: true });
    var obj = IN.jsonObjects(reply).filter(function (o) { return Array.isArray(o.parts) || Array.isArray(o.readings); })[0];
    if (obj) mergeScan(pl, parsed, obj, roster);
    return !!obj;
  }

  /* ---------------- saving it ---------------- */

  /* The transcript this file already came in as, if it did. */
  function already(parsed) {
    return (ST.state.transcripts || []).filter(function (t) { return t.source === parsed.hash; })[0] || null;
  }

  /* The parts an imported meeting is still to be written into: asked for,
     still in the library, not yet written, and not given up on. */
  function pendingFor(t) {
    if (!t || !t.imported || !Array.isArray(t.writeFor)) return [];
    var done = t.integrated || [], tries = t.writeTries || {};
    return t.writeFor.filter(function (sl) { return ST.getPart(sl) && done.indexOf(sl) < 0 && (tries[sl] || 0) < 3; });
  }

  var PRESENCE_NOTE = {
    spoke: "At a table meeting",
    attended: "At a table meeting",
    mentioned: "Came up at a table meeting",
    observed: "Watched a table meeting from the room",
    declined: "Declined the invitation to a table meeting"
  };

  /* Save the meeting as the person confirmed it. opts: { date, topic, today,
     color(name) }. Returns { already } for a file brought in before, or
     { transcriptId, meetingId, created, updated (names), createdSlugs,
     updatedSlugs, writeFor, changes, date }. */
  function apply(parsed, pl, opts) {
    opts = opts || {};
    var had = already(parsed);
    if (had) return { already: had };
    var today = opts.today || S.todayISO();
    var date = /^\d{4}-\d{2}-\d{2}$/.test(opts.date || "") && opts.date <= today ? opts.date : parsed.date;
    var topic = String(opts.topic != null ? opts.topic : parsed.topic || "").trim().slice(0, 200);
    var about = topic ? " - \"" + MD.firstSentences(topic, 1, 70) + "\"" : "";
    var table = ST.state.table;
    var created = [], updated = [], createdSlugs = [], updatedSlugs = [], slugOf = {};

    pl.rows.forEach(function (r) {
      if (r.action === "skip") return;
      var p = r.action === "update" && r.slug ? ST.getPart(r.slug) : null;
      // a "new" part whose name the library already holds is that part
      if (!p && r.action === "new") p = ST.getPart(S.slugify(r.name));
      if (!p && r.action === "new") {
        var slug = S.slugify(r.name);
        p = S.blankPart(r.name);
        p.slug = slug;
        if (S.PART_TYPES.indexOf(r.type) >= 0) p.type = r.type;
        p.sessions = [{ date: date, mode: "meeting", categories: [],
          note: r.presence === "declined" ? "Declined the invitation to a table meeting" + about
            : r.presence === "observed" ? "First seen at a table meeting, watching from the room" + about
            : "First met at a table meeting" + about }];
        // only where it was seen - everything else stays unknown until it is said
        p.narrative.session_notes = date + " - " + (r.presence === "declined"
          ? "Invited to a table meeting" + about + ", and declined. Nothing else is known yet."
          : r.presence === "observed"
          ? "Showed up at a table meeting" + about + ", watching from the side of the room. Nothing else is known yet."
          : "Showed up at a table meeting" + about + ". Its profile starts from what it said there.");
        ST.upsertPart(p);
        // it was in the room: give it the place it took there, if it has none
        if (table && table.built && !table.seats[slug] && r.presence !== "declined" && r.presence !== "mentioned") {
          table.seats[slug] = r.presence === "observed" ? "room" : "table";
          ST.saveTable({ seats: table.seats });
        }
        created.push(p.name);
        createdSlugs.push(p.slug);
      } else if (p) {
        var copy = JSON.parse(JSON.stringify(p));
        copy.sessions.push({ date: date, mode: "meeting", categories: [],
          note: (PRESENCE_NOTE[r.presence] || PRESENCE_NOTE.spoke) + about + " - brought in from a file" });
        ST.upsertPart(copy);
        updated.push(p.name);
        updatedSlugs.push(p.slug);
      }
      if (!p) return;
      r.slug = p.slug;
      slugOf[r.id] = p.slug;
    });

    var present = pl.rows.filter(function (r) { return slugOf[r.id] && r.presence !== "declined"; })
      .map(function (r) { return slugOf[r.id]; });
    var writeFor = pl.rows.filter(function (r) {
      return slugOf[r.id] && (r.presence === "spoke" || r.presence === "attended" || r.presence === "mentioned");
    }).map(function (r) { return slugOf[r.id]; });
    var names = present.map(function (sl) { return ST.getPart(sl).name; });

    var transcriptId = ST.addTranscript({
      date: date, mode: "meeting",
      title: "Table meeting" + (names.length ? " · " + names.join(", ") : "") + " (brought in)",
      parts: present, text: parsed.text, source: parsed.hash, imported: today, writeFor: writeFor
    });

    /* the round: each reading to the part that gave it, on the meeting's day */
    var picked = {};
    pl.readings.forEach(function (x) {
      if (!x.on) return;
      var a = rowOf(pl, x.from), b = rowOf(pl, x.toward);
      if (!a || !b || !slugOf[a.id] || !slugOf[b.id] || slugOf[a.id] === slugOf[b.id]) return;
      picked[slugOf[a.id]] = picked[slugOf[a.id]] || {};
      picked[slugOf[a.id]][slugOf[b.id]] = x.rating;
    });
    var round = S.applyReadings(ST.getPart, picked, date);
    round.touched.forEach(function (sl) { ST.upsertPart(ST.getPart(sl)); });

    /* the card, in the names the parts go by now */
    var color = typeof opts.color === "function" ? opts.color : function () { return ""; };
    var voices = (parsed.voices || []).map(function (v) {
      var r = rowOf(pl, v.name);
      if (!r || !slugOf[r.id]) return null;
      var nm = ST.getPart(slugOf[r.id]).name;
      var out = { name: nm, line: v.line };
      var c = color(nm);
      if (c) out.color = c;
      return out;
    }).filter(Boolean);
    var meetingId = ST.addMeeting({
      date: date, topic: topic, parts: present, voices: voices, synthesis: parsed.synthesis || "",
      transcript: transcriptId, readings: round.changes.length, imported: true
    });
    // an older meeting takes its place among the others, not at the top
    var ms = ST.state.table.meetings.slice();
    ms.sort(function (a, b) { return String(a.date || "").localeCompare(String(b.date || "")); });
    ST.saveTable({ meetings: ms });

    return {
      transcriptId: transcriptId, meetingId: meetingId, created: created, updated: updated,
      createdSlugs: createdSlugs, updatedSlugs: updatedSlugs,
      writeFor: writeFor, changes: round.changes, date: date
    };
  }

  /* ---------------- the history on the Table tab ---------------- */

  var SHORT_MONTHS = MONTHS.map(function (m) { return m.charAt(0).toUpperCase() + m.slice(1, 3); });
  var LONG_MONTHS = MONTHS.map(function (m) { return m.charAt(0).toUpperCase() + m.slice(1); });
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function ymd(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  /* "Nov 28" - a row's date, inside a month that already says the year. */
  function shortDate(iso) {
    var x = ymd(iso);
    return x ? SHORT_MONTHS[x.m - 1] + " " + x.d : "undated";
  }
  /* "Friday, November 28, 2026" - a meeting's own page. */
  function longDate(iso) {
    var x = ymd(iso);
    if (!x) return String(iso || "");
    var dow = DAYS[new Date(Date.UTC(x.y, x.m - 1, x.d)).getUTCDay()];
    return dow + ", " + LONG_MONTHS[x.m - 1] + " " + x.d + ", " + x.y;
  }

  /* The room's history, organised the way it is remembered: by month, newest
     first, with the last `months` months each on their own and anything
     older gathered into its year - so a table that has met every week for
     two years is still a short list. opts.part keeps only the meetings that
     part sat in. Each group: { key, kind: month|year|undated, label, meetings
     (newest first), rounds (how many recorded a round), parts (slugs, most
     often there first) }. */
  function timeline(meetings, opts) {
    opts = opts || {};
    var thisYear = String(opts.today || S.todayISO()).slice(0, 4);
    var keep = opts.months || 6;
    var list = (meetings || []).map(function (m, i) { return { m: m, i: i }; })
      .filter(function (x) { return x.m && (!opts.part || (x.m.parts || []).indexOf(opts.part) >= 0); })
      .sort(function (a, b) { return String(b.m.date || "").localeCompare(String(a.m.date || "")) || b.i - a.i; })
      .map(function (x) { return x.m; });
    var months = [];
    list.forEach(function (m) {
      var k = String(m.date || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(k) && months.indexOf(k) < 0) months.push(k);
    });
    var recent = months.slice(0, keep);
    var groups = [], byKey = {}, counts = {};
    list.forEach(function (m) {
      var mk = String(m.date || "").slice(0, 7);
      var dated = /^\d{4}-\d{2}$/.test(mk);
      var key = !dated ? "undated" : recent.indexOf(mk) >= 0 ? mk : mk.slice(0, 4);
      var g = byKey[key];
      if (!g) {
        var kind = !dated ? "undated" : key.length === 7 ? "month" : "year";
        var label = kind === "undated" ? "Undated"
          : kind === "year" ? (key === thisYear ? "Earlier in " + key : key)
          : LONG_MONTHS[+key.slice(5, 7) - 1] + (key.slice(0, 4) === thisYear ? "" : " " + key.slice(0, 4));
        g = byKey[key] = { key: key, kind: kind, label: label, meetings: [], rounds: 0, parts: [] };
        counts[key] = {};
        groups.push(g);
      }
      g.meetings.push(m);
      if (m.readings) g.rounds++;
      (m.parts || []).forEach(function (sl) { counts[key][sl] = (counts[key][sl] || 0) + 1; });
    });
    groups.forEach(function (g) {
      var c = counts[g.key];
      g.parts = Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); });
    });
    return groups;
  }

  /* Who sat in how many meetings, most first: [{ slug, count }]. */
  function attendance(meetings) {
    var c = {};
    (meetings || []).forEach(function (m) { (m && m.parts || []).forEach(function (sl) { c[sl] = (c[sl] || 0) + 1; }); });
    return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); })
      .map(function (sl) { return { slug: sl, count: c[sl] }; });
  }

  window.IFS.meeting = {
    timeline: timeline, attendance: attendance, shortDate: shortDate, longDate: longDate,
    parse: parse, plan: plan, mergeScan: mergeScan, scan: scan, apply: apply, already: already, pendingFor: pendingFor,
    looksLikeMeeting: looksLikeMeeting, rowOf: rowOf, cleanName: cleanName, hashText: hashText,
    _dateIn: dateIn, _topicFromFilename: topicFromFilename // for tests
  };
})();
