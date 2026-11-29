# Juggle tutorial videos (Remotion)

Two short how-to videos the app plays, rendered into `../public/tutorials/`:

| Video | Where it shows | Length |
|---|---|---|
| `connect-d2l.mp4`: download the extension, add it to Chrome, open D2L, Read from D2L | Setup's "First, connect D2L" screen | 38 s |
| `weekly.mp4`: open D2L, see what's new on Home, mark hand-ins done, add lectures, check in (classes too) | Home, "How a week with Juggle works" | 30 s |

They're built from **real screenshots of Juggle** (`public/shots/`, with each button's position in
`shots.json` so the cursor clicks the right spot) plus a few drawn pages for steps outside Juggle
(Chrome's extensions page, the file explorer, a plain D2L home with no branding).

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
