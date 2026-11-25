# Real course outlines + hand-checked labels (Task 1)

12 real University of Calgary course outlines, used to test syllabus extraction (`api/ai/syllabus`).
`labels.json` is the truth for each file: `[{ file, deliverables: [{ title, type, due, weight_pct }] }]`.

## Where they came from

All 12 are public PDFs from official ucalgary.ca sites, downloaded Nov 25, 2026:

| File | Course | Faculty | Term | Source |
| --- | --- | --- | --- | --- |
| CPSC217_F24.pdf | CPSC 217 | Science (Computer Science) | Fall 2024 | cspages.ucalgary.ca |
| CPSC217_F25.pdf | CPSC 217 | Science (Computer Science) | Fall 2025 | cspages.ucalgary.ca |
| CPSC231_2025.pdf | CPSC 231 | Science (Computer Science) | Spring 2025 | cspages.ucalgary.ca |
| CPSC231_F24.pdf | CPSC 231 | Science (Computer Science) | Fall 2024 | cspages.ucalgary.ca |
| CPSC351_F25.pdf | CPSC 351 | Science (Computer Science) | Fall 2025 | cspages.ucalgary.ca |
| DSGN231_F25.pdf | DSGN 231 | Architecture, Planning & Landscape | Fall 2025 | sapl.ucalgary.ca |
| DSGN241_F25.pdf | DSGN 241 | Architecture, Planning & Landscape | Fall 2025 | sapl.ucalgary.ca |
| DSGN401_F25.pdf | DSGN 401 | Architecture, Planning & Landscape | Fall 2025 | sapl.ucalgary.ca |
| DSGN431_F25.pdf | DSGN 431 | Architecture, Planning & Landscape | Fall 2025 | sapl.ucalgary.ca |
| EDUC521_F25.pdf | EDUC 521 | Werklund School of Education | Fall 2025 | werklund.ucalgary.ca |
| EDUC535_F25.pdf | EDUC 535.15 | Werklund School of Education | Fall 2025 | werklund.ucalgary.ca |
| FNCE449_F24.pdf | FNCE 449 / 668 | Haskayne School of Business | Fall 2024 (block week) | haskayne.ucalgary.ca |

The 4 DSGN outlines have their grading tables as **images**, a harder test for the extractor.

## What was removed

Real redaction (the text is deleted, not covered): instructor, coordinator, TA and guest-lecturer
names, their emails, personal office phone numbers, office rooms, pronoun tags next to names, and
PDF metadata (one file had an author name). Department and campus service contacts (e.g.
`cpsc@cpsc.ucalgary.ca`, the ombuds office) were kept. In DSGN231 page 11, the "Lecturer" column of
the schedule image was blanked. Re-extracting the text afterwards found no names, personal emails or
phone numbers left.

## Label conventions

- `due` is a UTC ISO string converted from Calgary local time with the tz database.
- When the outline gives a **date but no time**, `due` is **23:59 local** on that date. Compare
  extractor output by Calgary local date, and by time only where the outline states one.
- `due: null` for anything without a single fixed date: TBA, registrar-scheduled finals,
  "ongoing" or weekly items, and "due within a week of your discussion".
- `type` uses the app's types (`quiz`, `assignment`, `case_report`, `project`, `midterm`, `final`).
  Term tests count as `midterm`; certification tests as `quiz`; participation as `assignment`.
- Weights are as printed. Two files don't sum to 100 on purpose:
  - **DSGN231**: 102, because Future Skills #2 is 2% extra credit.
  - **FNCE449**: 110, because 5 assignments are 10% each but only the best 4 count.

Judgement calls to double-check:
- **DSGN431** lists 11 weekly-quiz dates but says "10 × 4%", so it's one row (40%, no date).
- **EDUC521** Learning Tasks 1 and 3 have two parts each, with no separate weights. Each is one row
  dated at its final part (Oct 24).
- **DSGN241** term project milestones (20%) point to a separate guide, so no date.

## Human check

Each row was drafted from the PDF and must be checked against it by William before merging.

| File | Checked against PDF |
| --- | --- |
| CPSC217_F24.pdf | ☐ |
| CPSC217_F25.pdf | ☐ |
| CPSC231_2025.pdf | ☐ |
| CPSC231_F24.pdf | ☐ |
| CPSC351_F25.pdf | ☐ |
| DSGN231_F25.pdf | ☐ |
| DSGN241_F25.pdf | ☐ |
| DSGN401_F25.pdf | ☐ |
| DSGN431_F25.pdf | ☐ |
| EDUC521_F25.pdf | ☐ |
| EDUC535_F25.pdf | ☐ |
| FNCE449_F24.pdf | ☐ |
