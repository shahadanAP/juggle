# How Juggle plans a semester

> Draft based on repository commit `57bd91a` (November 27). The project has changed since then; verify all details against the latest implementation before relying on this page.

The planner compares how much work a week needs with how much time is available. These are estimates, not predictions of academic or job outcomes.

## Capacity and demand

A week starts with 168 hours. The calibration fixture subtracts 56 hours sleep, 13 classes, 15 shifts, 6 protected time, 5 commute, 21 living and 7 social; 45 hours remain, and 10% slack leaves 40.5 hours (see `tests/calibration.test.ts`). The capacity code subtracts sleep, classes, work shifts, protected blocks, commute, living time, social reserve and other events, then applies the configured slack. The remaining hours are capacity. Confirmed shifts take precedence over a projected usual shift pattern; projected weeks are labeled estimated.

Demand combines recurring coursework, preparation for assessments, application tasks and a recruiting buffer when applicable. Estimates depend on course credits, difficulty, target, assessment weight and learned pace. Work is distributed across a lead-up window, with more of the assessment estimate allocated nearer the deadline.

Weekly load is demand divided by capacity. Green is at most 85%, amber is above 85% through 100%, and red is above 100%. For example, 45 hours of work against 40.5 hours of capacity gives approximately 111%; the exact week 9 value depends on its input data. This example is illustrative, not a verified measurement of the current demo.

## Making and changing a plan

The simple scheduler and full scheduler are implemented in `src/logic`. The full version uses smaller time slots and considers urgency, availability, breaks and constraints. Hours it cannot fit are reported as unplaced. A change can trigger a replan of the next three weeks; history, completed and pinned blocks are treated as fixed, and the app can show a diff and undo a change.

Daily check-ins carry unfinished work forward when possible. Weekly review compares actual and planned time for blocks marked done or partial and adjusts future estimates, within bounds. What-if explores a change before applying it. These are implementation intentions and test targets, not a guarantee for every input; see [testing](testing.md) for observed limitations.
