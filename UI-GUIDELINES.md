# Juggle UI guidelines: show, don't make them read

Who this is for: anyone changing a Juggle screen. Read it before you add text, a card or a colour.

## The student we design for
Assume a tired, busy student who opens Juggle for **five seconds between a shift and a class**, on
a phone, and will not read a paragraph. If a screen needs reading to be understood, it has failed.
Every screen must answer its one question at a glance, and offer one obvious next tap.

## The rules

1. **One question per screen, answered in the first glance.** Home answers "What do I do now, and
   is a bad week coming?" The answer is the biggest, highest thing on the screen. Everything else
   is smaller and lower.
2. **One primary action per screen.** Exactly one filled pen-blue button in view. Other actions are
   quiet (ghost or text buttons) or one tap away. More choices mean slower decisions (Hick's law).
3. **Numbers and shapes before words.** "3 h", a bar, a dot or a countdown beats a sentence. Use
   words only for the labels a number needs.
4. **Cut every repeated word.** Don't print "ENTI 333" in a chip and again in the title, or "Study"
   under every study block. If a colour or icon already says it, the text doesn't have to.
5. **Explain on demand, not up front.** Legends, how-it-works notes and caveats go behind an ⓘ or a
   "How this works" link (progressive disclosure). The screen itself teaches by being obvious.
6. **Size, weight and colour make the hierarchy; spacing groups things.** People scan top-left to
   right, then down the left edge (F-pattern), and jump between headings. Put the key fact
   top-left; keep labels left-aligned; group related things tightly and separate groups with space,
   not with more boxes.
7. **Colour is earned, and never the only signal.** Paper and ink stay quiet. Indigo and
   Juggle yellow are the theme; use them before adding any other colour. Status colours (OK / Tight /
   Overloaded) always come with an icon and a word.
8. **Show the next thing, hide the rest.** Today shows what's on now and next; the whole day is one
   tap away. The Radar shows the coming weeks; past weeks fold away.
9. **No guilt, no nagging.** Calm words, no streaks, no red for things the student "failed" to do.
   Red only means "act now": a week with more work than free time, or something due today.
10. **Mobile first, thumb first.** Design at 375 px wide. Primary actions sit within thumb reach
    and never under the bottom navigation. Tap targets are at least 44 px.
11. **Accessible by default.** Text contrast at least 4.5:1, a real heading order, labels for icons
    (screen-reader text), and motion that respects "reduce motion".
12. **Every state is designed.** Empty, loading, error and "all done" each get a short, friendly
    line and, when useful, one action. Never a blank area.

## Theme: keep it consistent
Use the tokens in `src/index.css`. Never hard-code a colour or a shadow.

| Use | Token |
| --- | --- |
| Page background / cards / sunk areas | `paper` / `paper-raised` / `paper-sunk` |
| Text: main / secondary / hints | `ink` / `ink-soft` / `ink-muted` |
| Actions, current selection, load bars | `brand-*` (pen blue, `brand-700` for primary) |
| The one thing that matters on a screen | `highlight` / `highlight-soft` |
| Banners | `BrandHeader` look: `brand-700`, `.planner-rule-blue`, a `highlight` circle, yellow actions |
| Day chart: class, study, work, personal | `load-*` (deep indigo, indigo, yellow, grey) |
| How close a deadline is | `due-now` (red), `due-next` (yellow), `due-soon` (pale yellow), each with its word |
| Courses (labels only, never status) | `course-*` via `lib/courseColor` (theme tints) |
| Status, always with an icon and a word | `ok-*`, `tight-*`, `over-*` via `StatusBadge` |
| Headlines and big numbers | `font-display`; times and counts use `.nums` |
| Corners and depth | `rounded-control` / `rounded-card` / `rounded-panel`; `shadow-card`, `shadow-float` |

## Reuse before you build
`components/ui`: `Button`, `ButtonLink`, `Card`, `Banner`, `StatusBadge`, `Icon`, `PageHeader`,
`EmptyState` / `LoadingState` / `ErrorState`. Radar: `LoadBar`, `WeekRow`, `FixList`. Courses:
`lib/courseColor`, `week/itemStyle`. Add a new component only when none of these fits, and put
it next to the feature that uses it.

## A quick check before you ship a screen
- Cover the screen with your hand except the top third. Do you still know what to do next?
- Count filled pen-blue buttons in view: exactly one.
- Count sentences: could any become a number, an icon or disappear?
- Squint: do the most important things still stand out?
- Check it at 375 px, with a screen reader label on every icon-only control.

## Sources
- Nielsen Norman Group on scanning: [F-shaped reading pattern](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/) (most users scan; few read word by word)
- Nielsen Norman Group: [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/)
- Laws of UX: [Hick's law](https://lawsofux.com/hicks-law/), [Jakob's law](https://lawsofux.com/jakobs-law/)
- Interaction Design Foundation: [Mobile UX design](https://ixdf.org/literature/topics/mobile-ux-design) (one primary action per screen)
- Apple: [Human Interface Guidelines: layout and typography](https://developer.apple.com/design/human-interface-guidelines/layout) (clarity, deference, hierarchy)
- Juggle's own direction: the token notes at the top of `src/index.css`, and PRD Appendix J (calm, no guilt, colour never the only signal)
