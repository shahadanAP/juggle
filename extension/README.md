# Juggle for D2L (Chrome extension)

Reads your own D2L courses, due dates, lecture PDFs and (if you turn it on) marks so Juggle can add them to your plan.

- **Due dates:** in Juggle, open **Add to your plan → D2L calendar** and press **Read from D2L**.
- **Lessons:** open **Add to your plan → Lessons from D2L**, tick the lecture PDFs, and Juggle reads
  each one in your browser, rates how hard it is (Easy to Very hard), sets the hours to learn it and
  writes a study plan. They go into that week's study time. See them under **More → Lessons**.

- **Hand-ins:** for assignments due in the last 30 days or the next 14, it checks whether you handed
  them in on D2L (only online dropboxes; on-paper ones can't be checked). Home then says "From D2L:
  2 assignments handed in" and offers **Mark done**, which takes their leftover prep off your plan
  (with Undo). One past due with no hand-in gets a calm note and "I handed it in another way".

You tick what to keep, and nothing is saved until you confirm.

- **Read-only.** It only makes GET requests to D2L, from your own signed-in D2L tab, as you. It sees
  only what you can see.
- **Your sign-in stays in your browser.** Cookies and tokens never leave the D2L tab. Only the
  courses, due dates and the PDFs you pick go to the Juggle page, and only when you ask. PDFs are read
  in the browser; when you're signed in, a short opening of each (about 2,500 characters) goes to
  Gemini so it can name the topics. Code, not AI, sets each level and its hours.
- **Marks are opt-in and off by default.** Turn them on in Juggle (**Courses → Turn on and read**) or in the
  popup. Juggle matches each mark to a graded item; you check it, then save. Turning it off forgets the
  marks the extension read. Marks D2L shows only as a letter or text are left out.
- Works in **Chrome and Edge** on a computer. Firefox, Safari and phones keep the calendar link and
  file options.

## Install

You need Node 22 and this repo.

1. `npm install`, then `npm run build:extension`. This makes `extension/dist`.
2. In Chrome, open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension/dist` folder.
4. Open D2L (https://d2l.ucalgary.ca) and sign in. The extension reads your courses in the background
   (about 5 seconds; at most every 6 hours unless you ask).
5. Open Juggle, go to **Add to your plan → D2L calendar**, and press **Read from D2L**.

**Updating:** after `git pull`, run `npm run build:extension` again and press the reload arrow on
the extension's card in `chrome://extensions`. Version 0.2.0 or later is needed for lessons; 0.2.1 fixes PDF downloads right after an update; 0.3.0 adds hand-ins; 0.4.0 adds marks.

The extension ID is always `alknekgkhccamkahfkiljemcfhoagkei` (the `key` in `manifest.json` pins it),
so Juggle can find it. After you change the code, run `npm run build:extension` again and press the
reload arrow on the extension's card.

## How it works

```
D2L tab ── content.ts: readD2l() with same-origin GETs ──> chrome.storage.local (the latest snapshot)
Juggle page ── chrome.runtime.sendMessage(EXT_ID) ──> background.ts ──> replies with the snapshot
```

| File | What it does |
|---|---|
| `src/content.ts` | Runs on D2L pages. Reads with `src/lib/d2l/valence.ts` and stores the snapshot (courses, due dates, recent hand-ins, the list of lecture PDFs). Downloads one PDF when asked. |
| `src/background.ts`, `src/messages.ts` | Answers Juggle (`juggle:hello`, `juggle:snapshot`, `juggle:refresh`, `juggle:marks` on or off, `juggle:file` with numeric IDs) and the popup. Ignores every other site. |
| `src/popup.html`, `src/popup.ts` | Toolbar popup: when D2L was last read, **Read D2L now**, **Open Juggle**. |
| `src/shared.ts` | The D2L host and the Juggle sites allowed to ask. Keep it in step with `manifest.json`. |
| `build.mjs` | Builds each part into `dist/` with Vite. |

The D2L reading code (`src/lib/d2l/valence.ts`) is shared with Juggle so a server can reuse it once
UCalgary approves an official D2L app. See `docs/D2L-EXTENSION.md`.

## If it doesn't read

- **"D2L asked you to sign in"**: sign in to D2L in the same Chrome profile, then press Read again.
- **"D2L didn't let Juggle read your quizzes"**: some D2L sites hide a part from students. Check D2L
  for those dates.
- **Nothing happens on Juggle**: check the extension is on in `chrome://extensions`, then reload Juggle.
  On a local dev server, use `http://localhost:5173`.
- Another school's D2L: change `D2L_HOST` in `src/shared.ts` and the URLs in `manifest.json`.
