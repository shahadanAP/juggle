# Made-up work rosters + labels (Task 7)

15 roster images for the roster-photo eval (`api/ai/_eval/roster-eval.ts`, PRD target ≥ 85%).
Every business, person and shift is invented. The images were drawn by a script, so the true
shifts are known exactly.

`labels.json`: `[{ file, kind, rosterName, weekStart, shifts: [{ date, start, end }] }]`

- `rosterName` is the name to send as `RosterRequest.rosterName`; only that row should be read.
- `weekStart` is the Monday to send as `RosterRequest.weekStart`.
- `shifts` are local wall-clock times. A shift past midnight keeps its start `date` (e.g. `22:00–02:00`).
- `kind`: `printed` (clean print), `screenshot` (scheduling app or spreadsheet), `photo` (simulated phone photo).

| File | Kind | What it tests |
| --- | --- | --- |
| r01_printed_grid.png | printed | Basic weekly grid, "5p-9p" times |
| r02_printed_grid_24h.png | printed | 24-hour times, a :30 start |
| r03_printed_similar_names.png | printed | Decoys "Priya M." and "Priyanka R." next to "Priya K." |
| r04_printed_list_by_day.png | printed | Day-by-day list instead of a grid |
| r05_printed_split_shift.png | printed | Sam (grocery), a split shift on Saturday |
| r06_app_week_view.png | screenshot | App-style coloured shift blocks |
| r07_app_dark_mode.png | screenshot | Dark-mode app, "AM/PM" times |
| r08_spreadsheet.png | screenshot | Spreadsheet, 24-hour times (Sam, warehouse) |
| r09_spreadsheet_overnight.png | screenshot | Overnight shift 22:00–02:00 |
| r10_app_one_shift.png | screenshot | Reading-break week with a single shift |
| r11_photo_tilted.jpg | photo | Tilted page, shadow |
| r12_photo_glare.jpg | photo | Tilt + glare washing out part of the row |
| r13_photo_blurry.jpg | photo | Blurry day-by-day list |
| r14_photo_of_screen.jpg | photo | Photo of an app screen: tilt, glare, blur |
| r15_photo_grocery.jpg | photo | Strong tilt, glare, shadow, 24-hour times |

**Note:** the 5 `photo` files are simulated (tilt, blur, glare and shadow added by the script).
Real phone photos are messier. Adding a few real photos of printed rosters (same labels format)
would make the eval stricter.
