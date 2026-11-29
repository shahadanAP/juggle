# Juggle tutorial videos (Remotion)

Two short how-to videos the app plays, rendered into `../public/tutorials/`:

| Video | Where it shows | Length |
|---|---|---|
| `connect-d2l.mp4`: download, unzip in File Explorer, Chrome's ⋮ → Extensions → Manage Extensions, Developer mode, Load unpacked, pin, open D2L | Setup's Courses step (Connect D2L) and `/connect` | 51 s |
| `weekly.mp4`: open D2L, see what's new on Home, mark hand-ins done, add lectures, check in (classes too) | Home, "How a week with Juggle works" | 30 s |

They're built from **real screenshots of Juggle** (`public/shots/`, with each button's position in
`shots.json` so the cursor clicks the right spot) plus drawn pages for steps outside Juggle. The connect video draws everything (`src/chrome.tsx`,
`src/juggle.tsx`): Chrome laid out like the real desktop browser on Windows (tab strip, address bar,
puzzle piece, ⋮ menu, the extensions page), File Explorer, the folder picker, and Juggle's Courses
step, with no logos. Positions for the cursor are exported next to each drawn page.

## Change and re-render

```bash
cd video
npm install
npm run studio     # preview and edit in the browser
npm run render     # writes ../public/tutorials/*.mp4 and poster .jpg files
```

## New screenshots

The screens come from the real app with the real extension and a fake D2L, captured with Playwright
(the capture script lives with the extension's end-to-end test harness). After UI changes, re-capture
so the videos match the app, then render again. Keep the shots 1280×720.

Scenes live in `src/ConnectD2L.tsx` and `src/Weekly.tsx`; shared pieces (window, cursor, captions,
title cards) in `src/ui.tsx`. Animations are driven by `useCurrentFrame()` only (no CSS animations).
