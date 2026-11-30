/* A table meeting brought in from a file (app/js/meeting.js).

   What must hold: the file is read for who spoke, who was listed as there,
   watching or declining, when it was held and what was on the table; Self,
   the person and the facilitating AI never become parts, and neither do the
   write-up's own headings; a reading is only ever a feeling word tied to a
   named part in the round of the table, never a guess; an existing part is
   found however the file spells it, and a part the library hasn't met is
   offered as a new one; saving lands like a meeting held here - card,
   transcript, readings on the rater, a dated line on each part - and a new
   part starts with nothing but where it was seen; the same file twice is
   recognised, so its round never counts twice; and the AI's write-in gives a
   part only its own words. All parts here are fictional. */
"use strict";
var H = require("./harness.js");

function json(obj, status) {
  return Promise.resolve({ ok: !status || status < 400, status: status || 200,
    json: function () { return Promise.resolve(obj); }, text: function () { return Promise.resolve(JSON.stringify(obj)); } });
}
function said(text) { return json({ choices: [{ message: { role: "assistant", content: text }, finish_reason: "stop" }] }); }

var MEETING = [
  "# Table meeting — the job offer",
  "",
  "Attended: The Critic, The Dreamer, Little One",
  "Observed: The Watcher",
  "",
  "**Self:** Welcome, everyone. We'll close with a round of the table. On the table today is the job offer. The Critic is wary of change, I know.",
  "",
  "**Opening round:**",
  "",
  "**The Critic:** I don't trust it. We'll fail again and everyone will see. I have to keep checking the numbers.",
  "",
  "**The Dreamer:** It's the chance we've waited for! I want to say yes.",
  "",
  "**Little One:** I'm scared. I want someone to stay with me.",
  "",
  "**Where the parts agree:** Both protectors want us safe.",
  "",
  "**Self's synthesis:** You both want us safe. The Critic is wary of the Dreamer's speed, and the Dreamer wants room to hope. A next step: ask for a week to decide, and check in with Little One first. That honours every concern without letting one drive.",
  "",
  "## Round the table",
  "",
  "**The Critic:** Toward the Dreamer — wary. Toward Little One, warm.",
  "**The Dreamer:** I'm warm toward the Critic but close to Little One.",
  "**Little One:** The Critic: neutral. The Dreamer (close).",
  "",
  "**Self:** Thank you all. Let's close the table."
].join("\n");

module.exports = async function (t) {
  var answer = null, asked = [];
  var env = H.load(["schema", "questions", "reference", "markdown", "store", "templates", "llm", "integrate", "meeting"], {
    fetch: function (url, opts) {
      var b = JSON.parse(opts.body);
      var msgs = b.messages || [];
      asked.push({ system: msgs[0] && msgs[0].content, ask: msgs[msgs.length - 1].content, body: b });
      return answer(asked[asked.length - 1]);
    }
  });
  var S = env.IFS.schema, ST = env.IFS.store, M = env.IFS.meeting, T = env.IFS.templates, IN = env.IFS.integrate, MD = env.IFS.md;
  var ai = { provider: "openai", key: "sk-k", model: "" };
  var TODAY = S.todayISO();

  ST.load();
  ["The Critic", "The Dreamer", "The Wandering Magician"].forEach(function (n) {
    var p = S.blankPart(n);
    p.fears = ["being caught out"];
    ST.upsertPart(p);
  });
  var roster = function () { return ST.listParts(); };

  /* ---------------- reading the file ---------------- */
  var p = M.parse(MEETING, { filename: "2026-11-20-table-job-offer.md", roster: roster(), today: TODAY });
  t.eq([p.date, p.dateFound, p.topic], ["2026-11-20", true, "job offer"], "the file's name gives the meeting's date and topic");
  t.eq(p.speakers.map(function (s) { return s.name + ":" + s.role; }),
    ["Self:self", "The Critic:part", "The Dreamer:part", "Little One:part"],
    "every voice is found in the order it first spoke, and Self is the chair, not a part");
  t.ok(!p.speakers.some(function (s) { return /round|agree|synthesis/i.test(s.name); }),
    "the write-up's own labels (\"Opening round:\", \"Where the parts agree:\") are never speakers");
  t.eq(p.listed, { attended: ["The Critic", "The Dreamer", "Little One"], observed: ["The Watcher"], declined: [] },
    "who attended, watched and declined is read from the lines that say so");
  t.eq(p.readings.map(function (r) { return r.from + ">" + r.toward + "=" + r.rating; }), [
    "The Critic>The Dreamer=2", "The Critic>Little One=4", "The Dreamer>The Critic=4", "The Dreamer>Little One=5",
    "Little One>The Critic=3", "Little One>The Dreamer=5"
  ], "the round is read in every way it is said: 'toward X - wary', 'warm toward X but close to Y', 'X: neutral', 'X (close)'");
  t.ok(!p.readings.some(function (r) { return r.from === "Self"; }),
    "and 'the Critic is wary of change' in the convening, before the round, is not a reading");
  t.eq(p.voices.map(function (v) { return v.name; }), ["The Critic", "The Dreamer", "Little One"], "each part's landing is kept for the card");
  t.ok(/^I don't trust it\. We'll fail again/.test(p.voices[0].line), "...from what it said before the round");
  t.ok(/^You both want us safe\./.test(p.synthesis), "and Self's synthesis is found under its label");

  /* readings: what is and is not one */
  var r = function (lines, extra) {
    return M.parse(lines.join("\n"), { roster: roster(), today: TODAY }).readings
      .map(function (x) { return x.from + ">" + x.toward + "=" + x.rating; });
  };
  t.eq(r(["**The Critic:** blah", "**The Dreamer:** blah", "## The round of the table",
    "**The Critic:** I'm not hostile toward the Dreamer. Not anymore.", "**The Dreamer:** Let's close."]), [],
    "'not hostile' is not a reading, and 'let's close' is not 'close'");
  t.eq(r(["The Critic → The Dreamer: wary", "| The Dreamer | The Critic | warm |"]).sort(),
    ["The Critic>The Dreamer=2", "The Dreamer>The Critic=4"], "an arrow line or a table row is a reading anywhere in the file");
  t.eq(r(["**The Critic:** I'm close to giving up. The Dreamer is warm.", "**The Dreamer:** fine."]), [],
    "without a round of the table, a part's prose is never read as a rating");
  t.eq(r(["**The Critic:** first", "**The Dreamer:** second", "**Self:** Now, the round of the table.",
    "The Critic said it feels wary toward the Dreamer. The Dreamer: pass."]),
    ["The Critic>The Dreamer=2"], "Self telling the round in prose ('the Critic feels wary toward the Dreamer') counts; a pass gives nothing");
  t.eq(r(["**Critic:** a", "**Magician:** b", "Round the table:", "**Critic:** The Magician - 4."]),
    ["The Critic>The Wandering Magician=4"], "a number on the scale counts, and short names find the parts they mean");

  /* other ways a meeting gets written */
  var app = M.parse("YOU: I'd like to talk about the move.\n\nGUIDE: **Self:** Welcome.\n\n**The Critic:** No.\n\n**Little One:** Maybe.\n\nYOU: ok",
    { roster: roster(), today: TODAY });
  t.eq(app.speakers.map(function (s) { return s.name + ":" + s.role; }), ["YOU:person", "Self:self", "The Critic:part", "Little One:part"],
    "an app transcript reads too: YOU is the person, and GUIDE's bold names are the speakers");
  var plain = M.parse("Note: typed up after.\nCritic: It's too soon.\nDreamer: It's now or never.\nCritic: Then wait.\nDreamer: No.",
    { roster: roster(), today: TODAY });
  t.eq(plain.speakers.map(function (s) { return s.name; }), ["Critic", "Dreamer"],
    "plain 'Name:' turns count when the name recurs or is a known part; a one-off 'Note:' does not");
  t.eq(M.parse("[The Critic] Not now.\n[Self] Thank you.", { roster: roster(), today: TODAY }).speakers.map(function (s) { return s.name; }),
    ["The Critic", "Self"], "the Claude Code skill's [Name] labels read as turns");

  /* dates */
  t.eq(M._dateIn("Held on November 3, 2026.", TODAY), "2026-11-03", "a written-out date is read");
  t.eq(M._dateIn("3rd of March 2026", TODAY), "2026-03-03", "...either way round");
  t.eq(M._dateIn("2099-01-01", TODAY), "", "a date in the future is not a meeting's date");
  t.eq(M._dateIn("2026-02-30", TODAY), "", "nor is a day that does not exist");
  var undated = M.parse("**The Critic:** a\n**The Dreamer:** b", { roster: roster(), today: TODAY });
  t.eq([undated.date, undated.dateFound], [TODAY, false], "no date anywhere: today, and the review says so");
  t.eq(M._topicFromFilename("2026-11-20-table-budget-q3.md"), "budget q3", "a filename's topic is read past the date and the word table");

  /* is it a meeting at all? */
  t.ok(M.looksLikeMeeting(MEETING, roster()), "a meeting reads as one");
  t.ok(!M.looksLikeMeeting("---\nname: The Critic\n---\n", roster()), "a profile does not");
  t.ok(!M.looksLikeMeeting("There's a voice that shows up when I work. It says I'm lazy.", roster()), "nor do notes about one part");

  /* ---------------- who was there ---------------- */
  var pl = M.plan(p, roster());
  var row = function (plan, n) { return plan.rows.filter(function (x) { return x.names.indexOf(n) >= 0; })[0]; };
  t.eq(pl.rows.map(function (x) { return x.name + ":" + x.action + ":" + x.presence; }), [
    "The Critic:update:spoke", "The Dreamer:update:spoke", "Little One:new:spoke", "The Watcher:new:observed"
  ], "existing parts are updated, a part the library hasn't met is offered as new, and a watcher is a watcher");
  var odd = M.plan(M.parse("**Critic:** a\n**What I noticed:** b\n**Self:** c", { roster: roster(), today: TODAY }), roster());
  t.eq(odd.rows.map(function (x) { return x.name + ":" + x.action; }), ["The Critic:update"],
    "'Critic' finds The Critic, and a label like 'What I noticed' is never offered as a part");
  var declinedPlan = M.plan(M.parse("**The Critic:** a\n**The Dreamer:** b\nDeclined: The Sleeper", { roster: roster(), today: TODAY }), roster());
  t.eq(row(declinedPlan, "The Sleeper").presence, "declined", "a part that declined is recorded as declining");

  /* ---------------- the AI's second reading ---------------- */
  var scanPlan = M.plan(p, roster());
  row(scanPlan, "The Watcher").action = "skip";
  row(scanPlan, "The Watcher").auto = false;           // the person said so
  answer = function () {
    return said("```json\n" + JSON.stringify({
      topic: "the offer", synthesis: "ignored - the file has one",
      parts: [
        { name: "Self", slug: "", present: "spoke" },
        { name: "Critic", slug: "the-critic", type: "manager", present: "spoke" },
        { name: "The Watcher", slug: "", present: "spoke" },
        { name: "The Night Owl", slug: "", type: "firefighter", present: "spoke" },
        { name: "The Accountant", slug: "", present: "mentioned" }
      ],
      readings: [
        { from: "The Critic", toward: "The Dreamer", feeling: "hostile" },
        { from: "The Night Owl", toward: "The Critic", feeling: "wary" },
        { from: "Self", toward: "The Critic", feeling: "warm" },
        { from: "The Dreamer", toward: "The Critic", feeling: "fond" }
      ]
    }) + "\n```");
  };
  var ok = await M.scan(ai, p, scanPlan, roster());
  t.ok(ok, "the AI's reading is taken from its reply, fence and all");
  t.ok(/the-critic \(The Critic\)/.test(asked[0].system) && /One JSON object and nothing else/.test(asked[0].system),
    "...asked for as one JSON object, with the person's parts by slug");
  t.ok(/----- meeting -----\n# Table meeting/.test(asked[0].ask), "...over the whole file");
  t.eq(scanPlan.rows.map(function (x) { return x.name + ":" + x.action + (x.byAI ? ":ai" : ""); }), [
    "The Critic:update", "The Dreamer:update", "Little One:new", "The Watcher:skip", "The Night Owl:new:ai", "The Accountant:skip:ai"
  ], "it adds a part the bold names missed; one only mentioned is offered but left out; Self is never a part; the person's own choice stands");
  t.eq(row(scanPlan, "The Critic").type, "manager", "a kind it was sure of rides along");
  t.eq(scanPlan.readings.filter(function (x) { return x.byAI; }).map(function (x) { return x.from + ">" + x.toward + "=" + x.rating; }),
    ["The Night Owl>The Critic=2"], "its readings are added only where the file had none, and only in the five words");
  t.eq(p.synthesis.indexOf("ignored"), -1, "the file's own synthesis stands over the AI's");
  asked = [];
  answer = function () { return json({ choices: [{ message: { role: "assistant", content: "{}" }, finish_reason: "stop" }] }); };
  t.ok(!(await M.scan({ provider: "free", key: "session", model: "" }, p, M.plan(p, roster()), roster())),
    "an answer with nothing in it changes nothing");
  t.eq(asked[0].body.json, true, "...and through the free AI, the scan asks its server to hold the model to JSON");

  /* ---------------- saving it ---------------- */
  ST.saveTable({ built: true, seats: { "the-critic": "table", "the-dreamer": "table" } });
  // a reading already stored from after the meeting: the round being brought in is older than it
  var critic = ST.getPart("the-critic");
  S.setFeeling(critic, "the-dreamer", 4, "2026-11-25");
  ST.upsertPart(critic);

  var saved = M.apply(p, pl, { color: function (n) { return n === "The Critic" ? "#7c9ce8" : ""; } });
  t.ok(saved.transcriptId && saved.meetingId, "saving files a transcript and a meeting card");
  t.eq([saved.created, saved.updated], [["Little One", "The Watcher"], ["The Critic", "The Dreamer"]], "...creates the parts it hasn't met, and updates the rest");
  var little = ST.getPart("little-one"), watcher = ST.getPart("the-watcher");
  t.ok(little && watcher, "new parts are in the library");
  t.eq([little.type, little.positive_intent, little.fears, little.narrative.in_its_own_words], ["unknown", "", [], ""],
    "a new part starts with nothing invented - no kind, no job, no words put in its mouth");
  t.ok(little.sessions[0].mode === "meeting" && /First met at a table meeting - "job offer"/.test(little.sessions[0].note) &&
    little.sessions[0].date === "2026-11-20", "...only where it was met, dated the day of the meeting");
  t.ok(/watching from the side of the room/.test(watcher.narrative.session_notes), "a part that watched is noted as watching");
  t.eq([ST.state.table.seats["little-one"], ST.state.table.seats["the-watcher"]], ["table", "room"],
    "new parts take the place they took at the meeting: the one who spoke at the table, the watcher in the room");
  t.ok(ST.getPart("the-dreamer").sessions.some(function (s) {
    return s.date === "2026-11-20" && s.mode === "meeting" && /brought in from a file/.test(s.note);
  }), "an existing part gets a dated line in its log");
  t.eq(ST.getPart("the-dreamer").fears, ["being caught out"], "...and nothing else is touched without the AI");

  var tr = ST.state.transcripts.filter(function (x) { return x.id === saved.transcriptId; })[0];
  t.eq([tr.mode, tr.date, tr.text, tr.source, tr.imported], ["meeting", "2026-11-20", MEETING, p.hash, TODAY],
    "the transcript keeps the file as it was, marked as brought in");
  t.eq(tr.writeFor, ["the-critic", "the-dreamer", "little-one"], "...and the parts to write it into: those that spoke, not the watcher");

  t.eq(ST.getPart("the-dreamer").feelings.map(function (f) { return f.part + "=" + f.rating; }), ["the-critic=4", "little-one=5"],
    "each reading goes to the part that gave it");
  var cd = S.getFeeling(ST.getPart("the-critic"), "the-dreamer");
  t.eq([cd.rating, cd.date, cd.prev, cd.rounds], [4, "2026-11-25", 2, 2],
    "a round older than a stored reading counts (rounds climbs) but does not overwrite where the two stand now");
  var behind = saved.changes.filter(function (c) { return !c.current; }).map(function (c) { return c.from + ">" + c.to; });
  t.eq(behind, ["The Critic>The Dreamer"], "...and says so");

  var card = ST.state.table.meetings.filter(function (m) { return m.id === saved.meetingId; })[0];
  t.eq([card.date, card.topic, card.readings, card.imported, card.transcript], ["2026-11-20", "job offer", 6, true, saved.transcriptId],
    "the card is dated the meeting's day, with its topic and how many readings");
  t.eq(card.parts, ["the-critic", "the-dreamer", "little-one", "the-watcher"], "...everyone who was in the room");
  t.eq(card.voices.map(function (v) { return v.name + (v.color ? ":" + v.color : ""); }), ["The Critic:#7c9ce8", "The Dreamer", "Little One"],
    "...and where each part landed, in the colours the app gives them");

  /* an earlier meeting takes its place among the others */
  ST.addMeeting({ date: "2026-11-28", topic: "later", parts: [], voices: [] });
  var early = M.parse("**The Critic:** a\n**The Dreamer:** b", { filename: "2026-10-01-table-early.md", roster: roster(), today: TODAY });
  M.apply(early, M.plan(early, roster()), {});
  var dates = ST.state.table.meetings.map(function (m) { return m.date; });
  t.eq(dates, dates.slice().sort(), "meetings stay in the order they were held, so an old one is not shown as the newest");

  /* the same file again */
  var again = M.apply(M.parse(MEETING, { filename: "copy.md", roster: roster(), today: TODAY }), M.plan(p, roster()), {});
  t.ok(again.already && again.already.id === saved.transcriptId, "the same meeting brought in twice is recognised, whatever the file is called");
  t.eq(S.getFeeling(ST.getPart("the-dreamer"), "little-one").rounds, 1, "...and its round is not counted a second time");
  t.eq(ST.state.table.meetings.filter(function (m) { return m.transcript === saved.transcriptId; }).length, 1, "...nor its card");

  /* a date the person changed, and a part they said is another */
  var moved = M.parse("**The Critic:** a\n**Nighty:** b\n\nRound of the table\n\n**Nighty:** The Critic: wary.", { roster: roster(), today: TODAY });
  var mp = M.plan(moved, roster());
  row(mp, "Nighty").action = "update";
  row(mp, "Nighty").slug = "the-wandering-magician";
  var mres = M.apply(moved, mp, { date: "2026-09-09", topic: "  what to keep  " });
  t.eq(mres.date, "2026-09-09", "the date the person set is the one it is filed on");
  t.eq(S.getFeeling(ST.getPart("the-wandering-magician"), "the-critic").rating, 2,
    "a speaker the person matched to another part speaks as that part - readings included");
  t.ok(!ST.getPart("nighty"), "...and no stray part is made from its spelling");
  var skipped = M.parse("**The Critic:** a\n**Odd Heading:** b", { roster: roster(), today: TODAY });
  var sp = M.plan(skipped, roster());
  row(sp, "Odd Heading").action = "skip";
  M.apply(skipped, sp, {});
  t.ok(!ST.getPart("odd-heading"), "a row the person marked as not a part makes nothing");
  t.ok(M.apply(early, M.plan(early, roster()), {}).already, "and an earlier file, too, comes in once");

  /* ---------------- writing it in ---------------- */
  asked = [];
  answer = function (a) {
    var who = (/only these: (.*?)\. The conversation/.exec(a.ask) || [])[1];
    if (who === "Little One") return said(JSON.stringify({ part: "Little One", note: "Spoke up, scared, about the offer.", type: "exile",
      emotions: ["scared"], wants_needs: ["someone to stay with it"], own_words: ["I want someone to stay with me"],
      coverage: { emotions_feelings: "partial" } }));
    if (who === "The Critic") return said(JSON.stringify({ part: "The Critic", note: "Didn't trust the offer.", fears: ["failing in front of everyone"],
      own_words: ["I have to keep checking the numbers"] }));
    return said("Thank you for sharing.");
  };
  var t1 = ST.state.transcripts.filter(function (x) { return x.id === saved.transcriptId; })[0];
  var wrote = await IN.transcript(ai, t1, t1.writeFor);
  t.eq(wrote.map(function (x) { return x.slug; }), ["the-critic", "little-one"], "each part is written into on its own; one with nothing new is left as it was");
  t.ok(/inner table meeting: several parts took turns/.test(asked[0].ask) && /own_words holds only lines The Critic spoke/.test(asked[0].ask),
    "the write-in is told it is a meeting, and that a part's own words are only the lines it spoke");
  t.ok(/already recorded: leave them out/.test(asked[0].ask), "...and to leave the round, already recorded, alone");
  t.ok(/2026-11-20, not today/.test(asked[0].ask), "...dated the day of the meeting");
  little = ST.getPart("little-one");
  t.eq([little.type, little.emotions, little.narrative.in_its_own_words, little.coverage.emotions_feelings],
    ["exile", ["scared"], "\"I want someone to stay with me\"", "partial"], "a new part's profile starts from what it said at the table");
  t.ok(little.sessions.some(function (s) { return s.mode === "meeting" && s.note === "Spoke up, scared, about the offer."; }),
    "...logged as a meeting, not a check-in");
  t.eq(ST.getPart("the-critic").fears, ["being caught out", "failing in front of everyone"], "an existing part's update is added to what was there");
  t.eq(S.getFeeling(ST.getPart("the-critic"), "the-dreamer").rating, 4, "and its readings are left exactly as they were");
  t.eq(M.pendingFor(t1), ["the-dreamer"], "what is still to write in is known: the part the AI had nothing for, until it has been tried three times");
  t1.writeTries = { "the-dreamer": 3 };
  t.eq(M.pendingFor(t1), [], "...after which it stops asking");
  t.eq(M.pendingFor({ mode: "meeting", writeFor: ["the-critic"] }), [], "a meeting held in the app is never 'pending'");

  /* ---------------- no AI: a prompt for any chat ---------------- */
  var prompt = T.meetingPortable([ST.getPart("the-dreamer")], MEETING, "2026-11-20");
  t.ok(/name: The Dreamer/.test(prompt) && prompt.indexOf(MEETING) >= 0 && /date 2026-11-20, mode: meeting/.test(prompt),
    "the copy-prompt carries the profile as it stands, the meeting, and its date");
  t.ok(/Leave the round of the table out/.test(prompt) && /not its own words/.test(prompt),
    "...and the same rules: only the part's own words, and the round left alone");
  t.ok(typeof MD.dropFillerLead === "function", "markdown shares its filler trim for the card");

  /* ---------------- the history on the Table tab ---------------- */
  var mk = function (date, parts, readings) { return { id: "m" + date, date: date, parts: parts, readings: readings || 0 }; };
  var hist = [
    mk("2025-03-02", ["a"]), mk("2026-01-10", ["a", "b"]), mk("2026-04-01", ["b"]), mk("2026-06-05", ["a"], 2),
    mk("2026-07-07", ["a", "c"]), mk("2026-08-08", ["c"]), mk("2026-09-09", ["a"]), mk("2026-10-10", ["b", "c"], 3),
    mk("2026-11-02", ["a", "b"]), mk("2026-11-28", ["a", "b", "c"], 4), mk("", ["a"])
  ];
  var g = M.timeline(hist, { today: "2026-11-30" });
  t.eq(g.map(function (x) { return x.label + ":" + x.meetings.length; }),
    ["November:2", "October:1", "September:1", "August:1", "July:1", "June:1", "Earlier in 2026:2", "2025:1", "Undated:1"],
    "the last six months each stand alone, newest first; older months gather into their year, and undated ones last");
  t.eq(g[0].meetings.map(function (m) { return m.date; }), ["2026-11-28", "2026-11-02"], "inside a month, newest first");
  t.eq([g[0].rounds, g[0].parts], [1, ["a", "b", "c"]], "a month knows how many took a round, and who came most");
  t.eq(M.timeline(hist, { today: "2027-02-01" }).map(function (x) { return x.label; }).slice(0, 2), ["November 2026", "October 2026"],
    "a month from another year says its year");
  t.eq(M.timeline(hist, { today: "2026-11-30", part: "c" }).map(function (x) { return x.key; }), ["2026-11", "2026-10", "2026-08", "2026-07"],
    "filtered to one part, only the meetings it sat in");
  t.eq(M.attendance(hist).map(function (x) { return x.slug + x.count; }), ["a8", "b5", "c4"], "who came, most first");
  var order = [mk("2026-11-02", ["a"]), mk("2026-11-02", ["b"])];
  order[0].id = "first"; order[1].id = "second";
  t.eq(M.timeline(order, { today: "2026-11-30" })[0].meetings.map(function (m) { return m.id; }), ["second", "first"],
    "two on the same day: the one added later first");
  t.eq([M.shortDate("2026-11-28"), M.longDate("2026-11-28"), M.shortDate("")], ["Nov 28", "Saturday, November 28, 2026", "undated"],
    "dates read as people say them");
};
