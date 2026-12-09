# Zhú 竹 · Learn Chinese

Beginner Mandarin app (English explanations). Plain HTML, CSS and JavaScript, no build step.
Open `index.html` through any static server, e.g. `python3 -m http.server`.

## Files
| File | What it does |
|---|---|
| `index.html` | Page shell: header, five tabs (Learn, Review, Characters, Phrases, Progress), icon sprite, settings popover |
| `css/app.css` | All styling. Colours are CSS variables at the top; dark mode below them. Tone colours are `--t1`…`--t5` |
| `js/config.js` | `API_URL` (Apps Script web app) and the sheet ID |
| `js/pinyin.js` | Splits pinyin into syllables, finds tones, renders tone-coloured pinyin and characters |
| `js/speech.js` | Mandarin text-to-speech with the device's built-in voices |
| `js/store.js` | Progress in localStorage (`zhu_progress_v1`): lessons done, spaced-repetition deck, XP, streak, settings |
| `js/app.js` | Loads course data, renders the five tabs, bottom sheets, settings, stroke-order loader |
| `js/lesson.js` | Full-screen player: lesson steps, quiz questions, flashcard review, practice drills |
| `data/course.json` | Bundled copy of the lessons, built from `content/*.txt` |
| `content/*.txt` | Source of the lessons, one pipe-separated file per sheet tab |
| `scripts/build_course.py` | Rebuilds `data/course.json` from `content/` |
| `scripts/pull_sheet.py` | Pulls the live sheet into `data/course.json` and `content/*.txt` (run after editing the sheet) |
| `backend/Code.gs` | Google Apps Script: serves the sheet as JSON, saves progress to the Progress tab |
| `sw.js` | Offline cache. Bump `CACHE` after changing files |

## Data
Google Sheet "chinese db": https://docs.google.com/spreadsheets/d/1pdFvSHBSFHWkCjANgxx-QCF1h6aqtUNcNUAIF9KxVEU
Tabs: Lessons, Tones, Pinyin, Characters, Vocabulary, Phrases, Grammar, Dialogues, Progress.
Every content row has a `lesson_id` (L01…L210) that ties it to a lesson. A lesson's `kind`
(tones, initials, finals, tone_drill, characters, phrases, vocab, dialogue) decides which steps the player builds.

The app starts from `data/course.json`, then, if `API_URL` is set, fetches the sheet in the
background and keeps that copy. So editing the sheet changes the app without touching code.

Review card keys: `c:` character, `w:` word, `p:` phrase, `l:` dialogue line, followed by the hanzi.

## Stroke order
Uses Hanzi Writer from jsDelivr (loaded on first use; cached by the service worker).
