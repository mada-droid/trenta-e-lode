<p align="center"><img src="build/icon.png" width="128" alt="Full Mark icon"></p>

<h1 align="center">Full Mark</h1>

<p align="center"><b>A free, open-source study planner for university students.</b><br>
Your subjects · a study plan built from your own files · Pomodoro with a lofi focus mode · flashcards and mock exams · prayer times for any city.</p>

<p align="center"><a href="../../releases/latest"><b>⬇ Download for Windows</b></a> · <a href="#build-from-source">Build from source</a> · MIT license</p>

> *Full Mark* was called *Trenta e Lode* ("thirty with honours", the top grade at Italian universities) until version 1.7.0. It grew out of one student's exam preparation and is now free for everyone. Updating from Trenta e Lode keeps all your settings and data.

![Today](docs/screenshots/today.png)

## What it does

- **Your own subjects.** The app starts empty. Add the subjects you are studying, with an optional exam date and colour, and switch between them from the sidebar.
- **A plan built from your files.** In **Materials**, upload lecture notes, slides and exercises, one folder per topic. Press **Reload** and every file becomes a study or practice task, every topic gets a review, and the last days before the exam get a mock exam and a final review. Tasks are spread until the exam date, respecting a daily goal across all subjects (lighter Sundays). Ticked tasks keep their day; everything else is re-planned.
- **Ask an AI, any AI.** For a smarter plan, one click prepares a request for **Claude Code**, **Claude**, **ChatGPT** or **Gemini**: it writes real topics, learning objectives, exam-style questions, YouTube lectures and flashcards. Claude Code works directly in your data folder. For Claude, ChatGPT and Gemini the app does everything by itself: it combines your files by type (all PDFs into one PDF, all images into one PDF, all text files into one file), opens the website in its own window, attaches them, types the request, sends it, waits for the answer and imports it. You only sign in the first time, with your email: Google does not allow *Continue with Google* inside another app's window, so if you pick it the app offers to continue in the AI's desktop app or your browser instead, with the files and the instructions ready to drag and paste (the app imports the answer as soon as you copy it). *Do it by hand instead* does the same at any time. Every YouTube ID is verified before it is added, and nothing you already have is deleted.
- **Study tools.** Today dashboard with exam countdown and readiness, calendar, to-do list with natural-language input (`redo exercise 7 tomorrow !! #limits 2🍅`), a **Completed** list of everything you ticked off, topics with checklists, flashcards with spaced repetition, a formula sheet, timed mock exams you answer in the app (multiple choice and short answers are checked when you hand in, every mistake goes to the mistakes log by itself), quick quizzes from your flashcards and from the videos you watched, a mistakes log with a **Needs repetition** list, **AI notes** (every note you sent to an AI and its answer), and statistics.
- **Pomodoro with lofi.** Offline generated lofi music, Lofi Girl / Chillhop live radios, **your own playlist** (music and video files, YouTube links) or **any radio station in the world**. YouTube radios are stored by name, not by link: the app always finds the stream that is live now and switches to another one if a stream ends. Change the session lengths in one click on the Pomodoro page (25/5, 50/10, 90/20 or your own).
- **World radio on a 3D globe.** A hand-painted Earth in real time: it turns under the Sun at its real speed, the Sun (a living ball of plasma) and the Moon (with today's phase) float over the places where they are overhead, and the night side lights up with the cities. Over every capital, the weather right now (clouds, rain, snow, fog, storms with lightning, wind, heat), and auroras around the poles at night. Drag to look from another side, scroll to zoom. Click a country for its stations and its weather, or a dot to listen: the station becomes your Pomodoro music, and its card shows its real town with the local time and weather. **Search by city** — as you type, cities are suggested; pick one to see its time, its weather and the stations within 30 km (or a note if it has none). Tap ☆ to keep a station in your **Favourites**.
- **A player built in.** Music, radio stations and the audio and video files you upload to Materials play in a small player under the menu, without opening another app.
- **Full-screen focus mode.** Pick one of six animated 120-second scenes (downloaded once) or **your own picture or video**. The background follows your music, behind the timer and in full screen alike: a YouTube live radio shows the stream itself (with no YouTube bars or titles on top), World radio shows the globe turned towards the station, a video from your playlist shows that video. If a world station is playing and you pick another theme on the Pomodoro page, the station keeps playing until you press **Start**. When the window is minimised, a liquid-glass "notch" with a soft aurora keeps the timer at the top centre of the screen: drag it anywhere, and dropped near an edge (top, bottom, left or right) it docks to that edge. Or choose a round glass bubble on the right edge, with the timer as its orbit, that you can drag anywhere on the screen (or show nothing, if you prefer). Both carry their own buttons to make them almost transparent, swap one for the other or hide them, and Settings follow at once. The × button quits the app; in Settings you can keep it running in the hidden icons next to the clock instead (the music and reminders keep going, a running Pomodoro is paused).
- **Prayer times anywhere (optional).** Choose your city: prayer times are computed on your computer for three years ahead (12 calculation methods, Shafiʿi or Hanafi ʿAsr), with the Hijri calendar, Ramaḍān and ʿĪd styling, prayer popups (never for Fajr), and gentle morning/evening adhkar, about 70 everyday duʿāʾ (forgiveness, mercy, help, protection, faith, health, provision, family) and short Qur'an passages every few minutes. All the reminder options are on the Prayers page and in Settings. Everything can be turned off.
- **General tasks for any day.** Add things that don't belong to a subject (a workout, a prayer, calling home) to any day, once or repeating (every day, Mon–Fri, weekly), from the day's panel, from **New task** or from the To-do tab (choose *✦ General* as the subject). They appear in *Today* and in the plan's day panel whatever subject is selected, and count towards "everything done today".
- **Study method coach.** In *Videos → Study method*, answer 11 quick questions about how you study and take exams; the app ranks what to improve (spaced review, active recall, covering the syllabus, consistency, proofs, written and oral exam strategy, anxiety, focus, sleep, mindset…) and recommends hand-picked YouTube videos for each, with a concrete tip.
- **Cross off days.** Double right-click a day in the *Study plan* calendar to cross it out with an X (do it again to remove it).
- **Motivating sounds.** Soft sounds when you hover buttons and tabs; a tick that climbs in pitch as today's plan fills up; a fanfare when every task of the day is done, and bigger ones for the daily Pomodoro goal, finishing today's flashcards, catching up on overdue tasks and completing a whole phase. All synthesised offline; turn them off in Settings → *Interface sounds*.
- **Automatic updates.** When you are online the app checks for a new release: by default it downloads it in the background and installs it when you close the app, and a popup tells you when it is ready. Both behaviours can be turned off in Settings → *Updates* (the portable version shows a download link instead). If you miss the popup, a banner at the top of the app and the *Update now* button in Settings → *Updates* stay there until you update, and the reminder comes back every time you open the app.
- **A menu that gets out of the way.** Use the round arrow (with a soft swoosh) or Ctrl+B to switch between the full sidebar and its icon rail. Related pages share one menu button with tabs on top (To-do & Completed, Flashcards & Mock exams, Materials & AI notes); Settings opens from the gear in the title bar.
- **Daily sayings.** Today shows an English saying from 06:00 to 17:00 and an evening reflection through the night. Optional desktop reminders show the same sayings.
- **Day/month/year dates** everywhere: type `25/12/2026` or pick from the calendar.
- **Light and dark themes**, a guided tutorial, and a first-run setup wizard (with separate lists for upcoming exams and exams already passed, with grades).
- **A tidy window.** On Windows the app has no title bar: rounded corners with its own minimise, maximise and close buttons (drag it by the top bar). On large screens (3440×1440 and up) it opens at 1730×1100. On Windows and macOS it can start when you sign in (Settings).

| | |
|---|---|
| ![Materials](docs/screenshots/materials.png) | ![Study plan](docs/screenshots/plan.png) |
| ![Pomodoro](docs/screenshots/pomodoro.png) | ![Prayers](docs/screenshots/prayers.png) |
| ![Focus mode](docs/screenshots/focus.png) | ![Tutorial](docs/screenshots/tour.png) |

## Install

1. Download `Full-Mark-Setup-x.y.z.exe` (installer) or `Full-Mark-x.y.z-portable.exe` from the [latest release](../../releases/latest).
2. Windows may show "Windows protected your PC" because the app is not code-signed: click **More info → Run anyway**.
3. The setup wizard asks for your name (optional), your subjects and, if you want them, your city for prayer times. A short tour then shows you around; replay it any time with the **?** button.

## How to use it

1. **Add a subject** (sidebar → *Add a subject*): name, optional code, exam date and colour.
2. **Materials → Upload files**: type a topic (it becomes a folder) and drop the files. Repeat for each topic.
3. **Reload & build plan**: tasks appear in *Today*, *Study plan* and the calendar.
4. **Optional, ask an AI**: pick Claude Code, Claude, ChatGPT or Gemini and press *Ask*. The first time, sign in to the AI in the window that opens. From then on the app attaches your files, sends the request and imports the answer by itself, and your plan updates when the AI has finished.
5. Study with the **Pomodoro** (link a task so the time is counted), tick tasks off, and review them in **Completed**.

Your files live in the data folder (default `Documents\Full Mark`):

```
Full Mark/
├─ Subjects/<subject>/<topic>/…      your files (+ subject.json written by an AI)
├─ Requests/                          prompts prepared for the AI assistants
├─ Offline/                           prayer table, adhkar and Qur'an passages
├─ Media/                             focus-mode backgrounds
└─ CLAUDE.md                          instructions for Claude Code
```

The `subject.json` format is documented in [`src/data/AI-GUIDE.md`](src/data/AI-GUIDE.md).

## Privacy

Everything stays on your computer: there is no account and no analytics (see the [privacy policy](PRIVACY.md)). The app only goes online to search your city (Open-Meteo), show the weather on the radio globe (Open-Meteo) and the town of a station (OpenStreetMap), download the adhkar, duʿāʾ and Qur'an passages once, download the background videos from this repository's releases, play YouTube videos and radios, list and play world radio stations (radio-browser.info), look up a subject code when you press *Look up* (a DuckDuckGo search, then the first course pages), and check YouTube IDs suggested by an AI. When you press *Ask* for Claude, ChatGPT or Gemini, the app sends your request and the new files of that subject to the AI you picked, in a window signed in with your own account (or you send them yourself in that AI's app or your browser). Nothing is sent to an AI otherwise.

## Build from source

Requires [Node.js](https://nodejs.org/) 20 or later.

```bash
git clone https://github.com/mada-droid/trenta-e-lode.git
cd trenta-e-lode
npm install
npm start          # run the app
npm run dist       # build the Windows installer and portable exe into dist/
```

`npm run dist:mac` and `npm run dist:linux` build for macOS and Linux (run them on those systems). The app is plain JavaScript with no build step: the main process is `main.js`, the interface is in `src/` (`src/js/*.js` share one global scope; every page is a function returning HTML).

The source of the animated backgrounds (Remotion) is in [`video-loops/`](video-loops/).

## Credits

See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md): Electron, KaTeX, adhan-js, the Amiri fonts, duasrevival.com for the adhkar and duʿāʾ, quran.com for the Qur'an text and translation, Open-Meteo for the city search.

## License

[MIT](LICENSE): free to use, change and share.
