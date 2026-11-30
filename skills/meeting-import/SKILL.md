---
name: meeting-import
description: Bring a table meeting held elsewhere into the part profiles - read a meeting transcript (.md), update each part that was there from what it said, record the round of the table, and create profiles for parts that showed up for the first time. Use when the user has a meeting file to add ("import this table meeting", "update my parts from this meeting", "a new part showed up at the table").
---

# Meeting Import

The same job as Inner Table's **Bring in a meeting**: a meeting transcript in,
every part that was there updated, nothing invented. Arguments: the path to
the meeting file. If none is given, list `sessions/*table*.md` and ask which
(AskUserQuestion).

## Steps

1. **Read the meeting.** Find:
   - the date (`Date:` line, the file name `YYYY-MM-DD-table-<topic>.md`, or
     the first date in the text; if none, ask - readings are filed on it);
   - the topic (a `Topic:`/`Agenda:` line, the file name, or the title);
   - every speaker - turns usually open with a bold name (`**The Critic:**`),
     a `[Name]` label, or a plain `Name:` - and any `Attended:`, `Observed:`
     and `Declined:` lines. **Self**, the person ("You"), and any
     facilitator or AI are not parts. Section labels ("Opening round",
     "Where the parts agree") are not parts.
   - the round of the table: each part saying how it feels toward another
     *right now*, in one of the five words (hostile / wary / neutral / warm /
     close). Only readings actually said; a pass is no reading.
2. **Match speakers to profiles** in `parts/`: by name or slug, allowing for
   a missing "The" or a short form ("Critic" is `the-critic`). Anything that
   matches no profile is a candidate new part.
3. **Confirm with the user before writing** (AskUserQuestion): the date, the
   matches, which candidates are new parts and which are not parts at all,
   and the readings found. The user's word decides every row.
4. **New parts:** create `parts/<slug>.md` per
   `${CLAUDE_PLUGIN_ROOT}/schema/part-schema.md` with only the name, a
   `sessions` entry (`date`: the meeting's, `mode: meeting`, note "First met
   at a table meeting") and a dated Session notes line. Type, age, intent and
   everything else stay empty unless the meeting made them plain.
5. **Each part that spoke** (existing or new): add what *this part itself*
   said, did or felt at the table, and what was said to it directly -
   never another part's or Self's words. Quote its own phrases under "In its
   own words". Lists are added to, narrative is appended, nothing is erased;
   coverage only climbs and `declined` stays declined. Append one `sessions`
   entry (`mode: meeting`, the meeting's date, categories touched, one-line
   note) and a dated Session notes entry. Parts that only watched or
   declined get the sessions line and nothing else.
6. **The round:** write each reading into the **rater's** `feelings` list,
   per the schema's ordering rules: `rounds` climbs; the reading becomes
   current only if its date is not older than the stored one (an older one
   goes to `prev` only where nothing truer sits there). Note the round under
   "How it relates to other parts". Never mirror a reading.
7. **Relationships** the meeting plainly named (who protects whom, who is
   polarized) go into both profiles, mirrored, as `/part-map` writes them.
8. **Keep the transcript** at `sessions/YYYY-MM-DD-table-<topic>.md` if it
   isn't there already, and say in two or three lines what changed: parts
   updated, parts created, readings recorded.

A meeting already brought in (its transcript already in `sessions/` and its
readings already on the profiles) must not be applied twice - a second round
would count a meeting that happened once. Check before step 6.

All safety rules from `${CLAUDE_PLUGIN_ROOT}/templates/embody-part.md` and
`${CLAUDE_PLUGIN_ROOT}/docs/safety.md` apply: headline level only for anything
painful, no trauma detail written into a profile.
