# Trenta e Lode: data folder guide for AI assistants

This folder is the data folder of the desktop app **Trenta e Lode** (a study planner). The app copies this file here as `CLAUDE.md` so that Claude Code knows what to do; ChatGPT, Gemini and claude.ai receive the same instructions inside the prompt the app copies to the clipboard.

## Contents

| Folder or file | Content |
|---|---|
| `Subjects/<subject>/<topic>/…` | Files the student uploaded from the **Materials** page, one folder per topic. |
| `Subjects/<subject>/subject.json` | Extra data for the subject (topics, videos, flashcards, plan…). The app reads it when the student presses **Reload**. |
| `Requests/*.md` | Requests created by the **Ask an AI** buttons. |
| `Offline/` | Prayer times for the student's city, adhkar and Qur'an passages (downloaded by the app). Do not edit. |
| `Media/` | Focus-mode background videos. Do not edit. |

Without any AI, the app already builds a basic plan from the files (one study task per file, practice and review per topic). An AI makes it much better: real topics, objectives, exam-style questions, verified videos, flashcards and a smarter calendar.

## How to process a request (`Requests/<date>_<subject>.md`)

1. **Read the request** and the files it lists. Paths are relative to the subject folder.
2. **Derive the topics** from the files: a short title, what the student must know (`know`), the typical exam question (`exam`) and the resources (the uploaded files).
3. **Find YouTube lectures** in the preferred language written in the request: one main video plus 1–3 alternatives per topic.
   - Verify every ID, e.g. `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<ID>&format=json` must answer 200.
   - Record the title, channel and duration.
4. **Update `Subjects/<subject>/subject.json`.** Create it if missing and merge with what is there: never delete the student's tasks, videos or cards.
   - Add `plan` entries from tomorrow on, respecting the daily goal across all subjects (busy days are listed in the request), lighter on Sundays.
   - If the student is Muslim and the prayer table exists (`Offline/prayer-times.json`), leave the two ʿĪd days free (Hijri month 10 day 1 and month 12 day 10).
   - Add `exams` if the student gave dates.
   - Add every processed file to `processed`.
5. Add flashcards (`cards`) for definitions, theorems and formulas. Use LaTeX between `$…$`.
6. Write 1–2 mock exams (`sims`) with questions the student answers in the app (`qs`): mostly multiple choice (`options` + `answer` = index of the right option) and short answers (`answer` = the accepted answers), plus a few written exercises (`"type": "open"`) with a full `solution`. Every question has `points`, a `topic` id and a short `why`. The app checks the answers itself, so they must be exactly right.
7. For each video add 2–3 follow-up questions (`followups`): `[videoId, question, right answer, [3 plausible wrong answers]]`. They appear after the student marks the video as watched.
8. If the request has **notes from the student**, answer them in `noteReply` (a direct answer written to the student, in the language of the note) and apply them to the plan where they ask for it.
9. Reply with a short summary. The student presses **Reload** in the Materials page.

## The subject.json format

```json
{
  "processed": ["Trees/lecture3.pdf"],
  "exams": [{ "id": "e1", "t": "Written exam", "date": "2027-06-18", "oral": "2027-06-25" }],
  "phases": [{ "id": "f1", "t": "Phase 1 · Basics", "from": "2027-03-01", "to": "2027-03-21", "color": "#7ea6d8", "goals": ["…"] }],
  "topics": [{ "id": "trees", "n": 1, "t": "Binary trees", "exam": "What the exam asks", "know": ["I can…"],
               "lez": ["r_trees"], "es": [{ "r": "r_ex", "p": [3, 5] }], "color": "#7ea6d8" }],
  "resources": { "r_trees": { "t": "Lecture 3 – Trees", "f": "Trees/lecture3.pdf" } },
  "plan": { "2027-03-02": { "note": "Kick-off", "tasks": [["theory", "trees", 2, "Lecture 3: binary trees", ["r_trees:1-12"], "v_trees"]] } },
  "videos": [{ "id": "v_trees", "topic": "trees", "t": "Binary trees", "yt": [["<11-char videoId>", "Video title", "Channel", "18:20"]] }],
  "cards": [["trees", "Height of a complete binary tree with $n$ nodes?", "$\\lfloor \\log_2 n \\rfloor$"]],
  "sims": [{ "id": "m1", "t": "Mock exam 1", "minutes": 60, "qs": [
    { "q": "Worst-case height of a binary search tree with $n$ nodes?", "options": ["$\\log_2 n$", "$n-1$", "$\\sqrt n$", "$n^2$"], "answer": 1, "points": 2, "topic": "trees", "why": "Inserting sorted keys builds a chain." },
    { "q": "How many edges does a tree with 10 nodes have?", "type": "short", "answer": ["9"], "points": 2, "topic": "trees", "why": "A tree with $n$ nodes has $n-1$ edges." },
    { "q": "Prove that a complete binary tree of height $h$ has at most $2^{h+1}-1$ nodes.", "type": "open", "solution": "By induction on $h$: …", "points": 6, "topic": "trees" }
  ] }],
  "followups": [["v_trees", "In the video, which traversal visits the root first?", "Pre-order", ["In-order", "Post-order", "Level-order"]]],
  "noteReply": "Your answer to the student's notes, if the request has any."
}
```

A plan task is `[kind, topicId, pomodoros, title, resources[], videoId]`:

- `kind` is one of `theory`, `practice`, `video`, `mock`, `review`, `cards`, `oral`, `rest`.
- A resource is `"<key>"` or `"<key>:<firstPage>-<lastPage>"` (a key of `resources`).
- `f` paths in `resources` are relative to the subject folder.
