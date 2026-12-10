---
id: I-XCTMG-14
status: done
implements: FS-XCTMG
blocked_by: []
labels: [feature]
title: "FS-XCTMG slice 14: wording C across the hero, chrome bar, close, captions and design guideline"
---
Implements FS-XCTMG §Requirements (R41–R45, R54), §Design decisions D20–D22, §Acceptance Criteria (Amendment 2, 2026-12-11)

## What to Build

The landing speaks in the owner's picked voice ("C · Your dream project"). Words only: no layout,
no mock, no reveal changes. Every string is verbatim with straight apostrophes (U+0027; `&apos;`
in JSX renders it).

**Hero (R41).** In `HeroSection.tsx`:
- badge: "New · My day, Focus mode and Search ↗", still `href="#today"`;
- `h1` line 1 "Get the most out of today.", line 2 "It's cozy by the fire.", keeping the `{' '}`
  before the `<br />` and the coral underline on "fire" (the `CORAL_WORD` split still works: "fire"
  occurs once in line 2);
- subhead: "Learning something new, or building the project you've been dreaming about? Fireplace
  shows you the whole road and the next few steps on it.";
- solid CTA "Start your project"; "Sign in" unchanged;
- scroll hint "How a day here goes ↓";
- comments that cite D4 as the copy's lock cite D20.

**CTA label everywhere (R42).** "Start your project" in `ChromeBar.tsx` and `ReturnSection.tsx`
too. Check the chrome bar at 320px: logo, toggle and both pills on one line, no wrapped label, no
horizontal scroll. If the longer label doesn't fit, tighten the sub-`sm` padding in `BAR_PILL`;
never drop a control.

**Close (R43).** `ReturnSection.tsx` `h2` "Come back tomorrow. The fire's still lit."; subhead
"Every day adds a little to the thing you're making. Your milestones fill in, so you can watch it
grow." No coral, no underline. Sizes, glow and the CTA pair unchanged.

**Captions (R44).** In `BentoGrid.tsx` (and the `TILES` table in `BentoGrid.test.tsx`), Plan,
Today and Milestones change; the other six keep their text:

| Tile | Caption |
|---|---|
| Plan | Turn the dream into milestones you can actually finish. |
| Today | Ask for a day plan and get the few steps that move it forward. |
| Milestones | Watch the project come together, one bar per milestone. |

All nine still pass the R35 caption-rule test (checked at spec time: 43–69 characters, one
sentence, no banned words).

**Design guideline (R45, D22).** In `client/docs/design-guideline.md`: the anchor phrase line
(line 27) reads *"Get the most out of today. It's cozy by the fire."*, and §Voice & Tone's
hearth-metaphor example quotes "It's cozy by the fire" in place of "Sit down by the fire". No
other line changes. This is the one file outside the landing directory D22 allows.

Leave the single grid, its order and its spans exactly as they are: slice 15 owns the layout.

Files expected to touch:
- `client/src/components/landing/sections/HeroSection.tsx`
- `client/src/components/landing/sections/HeroSection.test.tsx`
- `client/src/components/landing/ChromeBar.tsx`
- `client/src/components/landing/ChromeBar.test.tsx`
- `client/src/components/landing/sections/ReturnSection.tsx`
- `client/src/components/landing/sections/ReturnSection.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx` (three caption strings)
- `client/src/components/landing/bento/BentoGrid.test.tsx` (the `TILES` captions)
- `client/src/components/landing/LandingTour.test.tsx` (badge and CTA names in the tab-order test)
- `client/docs/design-guideline.md`

Hotspot: `BentoGrid.tsx`, `BentoGrid.test.tsx` and `LandingTour.test.tsx` are touched again by
I-XCTMG-15.

## Acceptance Criteria

- [ ] The hero renders R41's badge (to `#today`), two-line `h1` with "fire" underlined in coral
      and nothing else coral, subhead, "Start your project" and "Sign in", and the scroll hint,
      verbatim.
- [ ] Hero, chrome bar and close each render "Start your project" to `/auth?tab=signup`; "Start
      your plan" appears nowhere under `client/src/components/landing/`.
- [ ] At 320px the chrome bar fits on one line with no wrapped pill label.
- [ ] The close renders R43's `h2` and subhead verbatim, in `foreground`, with no underline.
- [ ] The nine captions match R44; the caption-rule test passes.
- [ ] `client/docs/design-guideline.md` carries the new anchor phrase and Voice & Tone example;
      `git diff` shows no other change in it.
- [ ] No change to mocks, `content.ts`, `reveal.tsx`, `bento.module.css`, `BentoTile.tsx`, or the
      grid's order and spans.
- [ ] Nothing outside `client/src/components/landing/**`, its tests and
      `client/docs/design-guideline.md` changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

None.

## Spec Reference

FS-XCTMG §Requirements R41 (hero wording), R42 (CTA label, 320px chrome bar), R43 (close), R44
(captions), R45 (design guideline), R54 (the copy tests); §Design decisions D20, D21, D22;
§Edge States "Chrome bar at 320px with 'Start your project'"; User stories 54–57, 68–70.

## TDD Approach

- RED: `HeroSection.test.tsx` expects the badge link named "New · My day, Focus mode and Search ↗"
  and a link named "Start your project"; both fail on the old copy.
- GREEN: swap the hero strings.
- Then: the `h1` lines and underline, chrome bar and close CTAs, the close copy, the three
  captions in the grid test, the tab-order names in `LandingTour.test.tsx`, then the guideline doc.
