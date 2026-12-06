# Q1 — selected charts integrated with the animation website

This chapter combines the user-selected designs:

- Figure 1: the revised `q1-comparison` indexed difference-area chart, including
  all 36 quarters and an aligned unemployment panel. A prominent quarter above
  the chart follows the three scroll beats: 2019 Q4 → 2021 Q3 → 2025 Q4, in both
  directions. The bottom quarter selector and range slider are removed. Click
  either chart, or focus it and use Left/Right, Home or End, to inspect any of
  the 36 quarters. Compact layouts advance the same beats while the date moves
  through the visible viewport, rather than relying on the horizontal cards.
  Wide layouts fade between complete chart/readout snapshots; compact layouts
  update the exact quarter immediately and finish a brief emphasis animation
  while the date is still in view. Releasing the wheel does not stop either
  transition halfway.
- Figure 2: the accepted `q1-radial-story` temporal tree, numerical
  radial encoding, four-quarter divergence sequence, regrouping by change
  direction, and final shared scatter axes. The same 64 program-quarter
  nodes persist throughout; regrouping does not add observations. A left-hand
  stage wheel follows the scrolling narrative, centering the active stage with
  the same sliding, tilt and fade treatment as Q3. The horizontal stage bar
  and bottom progress slider are removed. Scrolling triggers timed transitions
  between finished scenes; releasing the wheel never leaves the tree midway
  through a morph. The four divergence quarters each have a complete highlight.
- Figure 3: the cinematic income/MBM columns, showing 2020 and 2024 as separate
  Toronto model-household snapshots. It starts at 2020 and alternates with 2024
  after five seconds of reading time per year, fading between complete snapshots.
  Playback starts only when the plot is visible and pauses outside the viewport,
  in an inactive chapter/tab, or with reduced motion enabled. Selecting a year
  pauses the cycle for inspection; leaving and revisiting the plot resumes it
  after a fresh reading interval once focus leaves its controls. Keyboard focus
  also pauses playback.

All three read one `data.js` snapshot. The chapter uses warm-white `#FFFAF8`
surfaces and blush `#F8E6E3` navigation, including the outer Q1 reader header.
Decorative section and readout dividers are replaced by whitespace. Chart
guides, control boundaries and selection indicators retain their meaning.
OW remains blue and ODSP green; the first chart uses darker variants for
readability on the light background.
Large headings use Fraunces Regular 400; subheadings and controls use DM Serif
Display 400; body text and chart labels use Lora. The local WOFF2 files and SIL
OFL notices are in `assets/fonts/`. The standalone build embeds both font data
and license notices, so the same typography works offline.
Data, formulas, report-vintage limitations, and the pinned source commit are
documented in `DATA.md`.

## Entry and reading

Q1 opens on Figure 1 with the chapter question in the header and a short
problem introduction beside the first narrative beat. It identifies both
programs and connects caseloads, unemployment and income adequacy. The main
opening headline and the chart headline form a large, left-aligned pair:
the pandemic pressure sets up the two programs' different paths. At a normal
desktop width they use 56 px and 48 px, with responsive sizes for compact views.
The main
chart grows with taller viewports; the narrative steps use shorter intervals
to avoid a large empty area below a fixed-height plot. There is no separate
introduction screen or start-reading link. The first view starts at 2019 Q4; scrolling
advances the existing three narrative moments and reverses them on the way back.
The portrait transition reveals this same chart-first landing.

Serve the repository with `python3 static_server.py 8768`, then open
`/teddy-door/`. The film and selected Q1 chapter use English throughout.
Scrolling forward to the focused family portrait (7.8 seconds) automatically
fades into a full-screen Q1 dialog, after that frame has actually been rendered.
Fast scrolling across the cue docks at the portrait first. The navigation's
“Q1 · Portrait” link follows the same sequence.

The child page has its own scrolling viewport while the film stays at the
portrait. Closing or pressing Escape returns to that position, restores focus,
and allows the film to continue toward the window without immediately reopening
Q1. Automatic entry is rearmed only after returning before the portrait approach
(5.84 seconds). Reopening retains the Q1 reading position and choices. Reduced
motion and video fallback use the portrait still; reduced motion also omits the
entry animation.

The same chapter can be visited directly at `/q1/`, or read without a server
using `q1/standalone.html`. The direct web page's return link points to the
film; the dialog's return link closes the reader. The self-contained chapter
instead links back to its opening, since it has no sibling film files.

## Source and build

`page-head.html`, `trend.html`, `tree.html`, `adequacy.html`, and
`page-foot.html` compose `index.html`. Each chart has scoped CSS, its own
controller, and a dedicated SVG renderer. Figure 2 uses the chapter window's
scroll position; it is not placed in another iframe. Compact or short viewports
use the left-hand stage wheel. Click a stage, scroll over the wheel, or focus
a stage and use Up/Down, Home or End. Stage order has two ends even though
the visual wheel wraps. Scrolling elsewhere on the desktop selects the next
completed scene, including the longer By direction hold. Layout transitions
finish in 820 ms; the four quarterly highlights take 480 ms each. If reading
continues during a transition, only the latest requested scene is retained:
the current transition finishes and briefly holds before advancing. Upward
scrolling reverses the sequence. Page scrolling stays native, so chapter entry
and exit keep their existing behavior. Reduced motion selects complete states
immediately, including each of the four quarterly highlights.

Figure 2's fixed data panel follows the narrated quarter and compares both
programs' current cases, cases four quarters earlier, absolute change and YoY,
alongside the Ontario unemployment level and its YoY change in percentage points.
The original unrounded values drive all calculations; displayed case counts are
rounded to integers and represent case units, not individual beneficiaries.
Previous-year values come directly from the bundle, including 2017 for the first
comparable quarters in 2018.

Visible points can be inspected from the tree stages onward. Hover or keyboard
focus previews a quarter; click, tap, Enter or Space pins it in both programs.
Left/Right moves between quarters in the focused program. The quarter selector
offers the observations revealed so far. “Follow story” restores automatic
selection; rewinding before a pinned observation is introduced also restores it.
Morphing layouts do not accept point input until their positions settle.

Selected leaves carry nearby two-line quarter/YoY labels with short leaders.
Hover and keyboard focus show a styled, viewport-clamped card containing the
quarter's exact display values instead of a browser-native SVG title bubble.
The card can be hovered, dismissed with Escape, and closes on scrolling or a
stage change. Its color identifies the program, not whether a change is good.
Pinned comparisons stay fixed in the ledger while another point is inspected.

Ambient tree motion uses slow, bounded drift: small movements at junctions and
slightly larger, partly independent movements at quarter leaves. Structural
junctions drift within 2.5 px and leaves within 8 px. Tree leaves are 14 px across
(16 px when selected); stronger trunks and finer twigs keep the hierarchy visible.
The scatter returns to its smaller markers. This motion is
decorative, not a change in the observations. Numerical radial stages move leaves
tangentially while preserving their exact value radius and the zero-to-value
segment. These baseline-ring stages use 30% more angular sway; time and direction
trees retain their existing amplitude. The final scatter stays static. Hover, keyboard focus, or pinning pauses
the motion for inspection. There is no separate motion toggle. Reduced-motion
preferences disable ambient movement and restore the canonical geometry; animation
does not run while the chart, browser tab, or embedded chapter is inactive.

The eight stages end at progress 7: 6 groups by the signs of unemployment and
caseload YoY, and 7 uses the shared scatter scales. Group labels use 32 quarters per program as the denominator and
keep zero changes separate. The four 2020 Q2–2021 Q1 observations stay ringed as
they move from radial values into direction groups: OW has four in unemployment-up,
cases-down; ODSP has two there and two in unemployment-up, cases-up. Focus counts
use four as their denominator; all-quarter group counts still use 32. Other
quarters are muted but remain inspectable, then regain prominence in the scatter.
The completed direction layout has a 70vh scroll hold (roughly a second of
ordinary scrolling, depending on reading speed). Extra section height preserves
the adjacent morph distances. The hold works in both directions, and stage
navigation lands in its center; it does not lock scrolling or use a timer.
Branch lengths in the grouping stages are structural;
only the numerical radial stages and final scatter encode values by position.

```sh
python3 q1/build.py
python3 q1/tools/build-data.py --check --check-js
python3 q1/tests/test_story.py
python3 q1/tests/test_point_details.py
python3 q1/tests/test_motion.py
python3 q1/tests/test_integration.py
```

The build also generates a self-contained `standalone.html`. Tests require
the repository's Range-capable server and Playwright/Chromium. They check
numeric geometry and the reader/film boundary; they do not substitute for
device-specific Safari testing.

The Blender media, shot timings, and video player are unchanged. The story
controller coordinates portrait arrival and reader pause/resume. The unified
reader also opens Q2 at the map and Q3 at the window, using a separate cached
iframe for each chapter. On a full forward visit, Q2 opens before Q1. `q1/tests/test_integration.py` exercises the real film/Q1
boundary; the film's renderer-specific suite isolates the reader script so it
can continue checking arbitrary seek positions and replacement media.
