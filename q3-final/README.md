# Q3 · Window story and regional continuation

A chapter based on Q3interaction1.docx, with the existing window opening, Figure 1a (duration mix), Figure 1b (long-term share), and regional map, followed by Kunjing’s regional ranking and unemployment comparison.

From the web repository root, run `python3 -m http.server 8766 --bind 127.0.0.1` and open `http://127.0.0.1:8766/q3-final/`. Serve the repository root so the shared chapter bridge is available too.

## Integrated entry

The unified film opens this chapter at the final window frame (14.96 seconds).
Forward scroll entry immediately plays the original window-to-sky expansion:
the scene gradually enlarges and the window fades over 1.2 seconds, then the
sun-and-moon day-to-night sequence continues. There is no static window stop or
extra starting gesture. The research question follows. Another
downward gesture continues to the charts. At the chart's lower edge, scrolling continues through
the paper transition into the map for Latest quarter. The regional chapter
visits five presets: Latest quarter → After pandemic → Pandemic → Before
pandemic → All years. Each preset has its own map → ranking → unemployment
comparison stops. Only the lower edge of All years' unemployment comparison
returns to the film. Upward scrolling reverses the same sequence; above Latest
quarter's map it returns to the end of the time charts → question → film.
Upward input during the opening also returns directly to the film. Reverse entry
from the film starts at the bottom of All years' unemployment
comparison. A fresh forward entry starts again at Latest quarter. Ordinary reopening retains
the current view and filters. Escape and the optional navigation controls remain
available. Embedded Replay restarts the expansion; direct visits retain the window
entry described below. Reduced motion goes directly to the question. Closing
the reader during the sequence pauses it; ordinary reopening resumes from the
same sun/moon position rather than jumping to the question.

The integration boundary is the transition out of the map. The original
opening, time charts, paper transition, and map remain the foundation; the
following ranking and unemployment views use the selected Kunjing design.
See [continuation provenance and definitions](CONTINUATION.md).

## Standalone opening

Scrolling down starts the window-to-night sequence. The research question remains
on screen until the next downward gesture, when the arc straightens into the
chart time axis. The opening and Continue controls remain optional keyboard
and click alternatives. Skip intro and Replay opening are available. Reduced
motion preserves the separate question stop without animation.

The room artwork comes from the supplied document. `window-mask.svg` removes its original window view. The separate transparent skyline is derived with image-assisted background removal from `design/toronto picture/toronto-soft-blush-sunset-sharp-4k.png` on main (3840 × 3149 source; 1385 × 1136 transparent output). This replaces the previous rough polygon cutout.

The compact chart panel reads the existing Ontario OW CSV directly. It includes count/share controls, individual duration bands, a highlighted 2009–2019 interval, the pandemic band, and synchronized quarterly tooltips. Focus either chart and use arrow keys, Home or End to inspect quarters. D3 7.9.0 is bundled with its ISC licence.

## Regional chapter

Continuing to scroll at the end of Figure 1 leads into Figure 2. The four actual
SVG bands split into paper strips, rotate and regroup into the filled-map
silhouettes. The planar map then interpolates to the existing relief projection;
its height and five difference colours use the original CMA calculations. The
transition is explicitly narrative, not a mapping of quarterly values to
regions. Reduced-motion users go directly to the completed map.

`regions.html` hosts the bundled regional renderer in a same-origin frame, with a story-only stylesheet and API gated by `data-story="regions"`. The original prototype in the docs repository retains its controls. The story uses five period presets in a side navigation, without the custom-quarter brush. Choosing a preset updates the current figure in place. The map retains CMA details; selection smoothly makes room for the detail panel, which appears below the map on narrow screens. Closing details restores the centered map. The same data state carries the period, selected CMA, and sorting into the continuation.

The illustrative land partitions are not census boundaries. The 14 mainland areas and separate Thunder Bay inset retain the original labels and real CMA values. The retained map uses the filled illustrative regions. Its existing geometry and statistical encodings remain unchanged.

## After the map

Continue downward from the regional map into the ranked dot-and-range chart,
then into the unemployment comparison. The Kunjing transition follows each
CMA by its code: a map shape becomes that CMA's ranking dot, and the dot moves
into the scatterplot. Scrolling back reverses the correspondence. Longer scene
content, including the separately scrolling conclusion column, scrolls internally
before moving to the next view. Continuing from a preset's unemployment comparison
opens the next preset's map. Reversing above a map opens the previous preset's
unemployment comparison at its bottom. The first and last preset boundaries
connect to the time charts and film respectively. Reduced motion uses completed
views without the animated morph.

The outer Q3 page and its regional iframe declare
`data-chapter-scroll-managed`: their local scroll controller consumes internal
boundaries before asking the shared reader to exit. The regional frame sends
same-origin `q3:regional-boundary` messages only to its direct parent; Q3 validates
the window identity and active state before returning to the time charts or
calling `ChapterBridge.requestBoundary`. Entry instructions use
`ChapterBridge.onScrollEntry` and wait for the real data before restoring the
end view. The current gesture is consumed at a boundary so inertia does not
skip the next reading stop.

The ranking dot represents the pooled long-term share over the selected period;
its horizontal line shows the lowest and highest quarterly shares. It is not a
time-series line. The next view compares unemployment and long-term share over
their common quarters and shows fixed before/during/after-pandemic Spearman
correlations. The interpretation remains descriptive, without a causal claim.

The regional iframe has a stable viewport height, with its own scene scrolling;
the parent no longer sizes it from the child's multi-screen scroll track. Return
to Ontario over time remains available. Closing and reopening the film reader
keeps the current regional scene and choices.

## Validation

With the repository's Range server running on port 8768 and Python Playwright
plus Chromium installed:

```sh
python3 q3-final/tests/test_continuation.py
python3 q3-final/tests/test_opening_scroll.py
```

The focused suite checks actual CMA path correspondence and reverse movement,
period/selection/sort retention, data against CSV calculations, all five preset
sequences in both directions, preset changes within the current figure, and the
common unemployment-data interval. It also checks responsive and reduced-motion
layouts, the actual sun/moon opening, and the film reader's pause/resume and return
behavior. The existing unified-reader suite
also exercises the full film journey and Q3 entry/exit.

## Submission

Imported from [the Q3 final page in the docs repository](https://github.com/mikuknightforever/sta313-project-docs/tree/b0ac3869f147d22b0f97770be685df1f4b70076b/design/q3/final). Keep `assets/` and `data/` with the page, and `shared/` beside the chapter directory, when moving it. The bundled data include the course snapshot of Ontario Works cases for Ontario and its CMAs, the 2021 CMA boundaries and Ontario outline, and the Statistics Canada unemployment extract (table 14-10-0459-01). No build step is required.
