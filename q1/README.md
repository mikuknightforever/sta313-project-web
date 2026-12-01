# Q1 — selected charts integrated with the animation website

This chapter combines the user-selected designs:

- Figure 1: the revised `q1-comparison` indexed difference-area chart, including
  all 36 quarters and an aligned unemployment panel.
- Figure 2: the accepted `q1-radial-story` continuous temporal tree, numerical
  radial encoding, four-quarter divergence sequence, and final shared scatter
  axes. The same 64 program-quarter nodes persist throughout.
- Figure 3: the cinematic income/MBM columns, showing 2020 and 2024 as separate
  Toronto model-household snapshots. The default is 2024.

All three read one `data.js` snapshot. OW remains blue and ODSP green across
the chapter; the two programs use lighter variants on the dark first chart.
Data, formulas, report-vintage limitations, and the pinned source commit are
documented in `DATA.md`.

## Entry and reading

Serve the repository with `python3 static_server.py 8768`, then open
`/teddy-door/`. The navigation's “疫情与保障” link and the final window invitation
open a full-screen Q1 dialog. The child page has its own scrolling viewport;
the film remains at its current position. Closing or pressing Escape returns
focus to the entry link. Reopening retains the Q1 reading position and choices.

The same chapter can be visited directly at `/q1/`, or read without a server
using `q1/standalone.html`. The direct web page's return link points to the
film; the dialog's return link closes the reader. The self-contained chapter
instead links back to its opening, since it has no sibling film files.

## Source and build

`page-head.html`, `trend.html`, `tree.html`, `adequacy.html`, and
`page-foot.html` compose `index.html`. Each chart has scoped CSS, its own
controller, and a dedicated SVG renderer. Figure 2 uses the chapter window's
scroll position; it is not placed in another iframe. Compact or short viewports
use its continuous progress control. Reduced motion snaps to complete states.

```sh
python3 q1/build.py
python3 q1/tools/build-data.py --check --check-js
python3 q1/tests/test_story.py
python3 q1/tests/test_integration.py
```

The build also generates a self-contained `standalone.html`. Tests require
the repository's Range-capable server and Playwright/Chromium. They check
numeric geometry and the reader/film boundary; they do not substitute for
device-specific Safari testing.

The Blender media, film timeline, and player are unchanged. This branch adds
only Q1 resources and its entry/reader layer; Q2 and Q3 remain separate work.
