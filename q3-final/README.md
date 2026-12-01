# Q3 final · Window story

A standalone page based on Q3interaction1.docx, with a window opening, Figure 1a (duration mix), Figure 1b (long-term share), and the regional Figure 2 chapter.

From the web repository root, run `python3 -m http.server 8766 --bind 127.0.0.1` and open `http://127.0.0.1:8766/q3-final/`. Serve the repository root so the shared chapter bridge is available too.

## Integrated entry

The unified film opens this chapter at the final window frame (14.96 seconds).
Embedded entry starts at the research question and waits for Continue; the film
has already provided the window approach. Escape or Back to room returns to
that final frame. The reader keeps this chapter's state, including the regional
view and filters, when reopened. Direct visits retain the original opening
sequence described below.

This is the existing main-branch Q3 foundation, not a completed combination
with `kunjing/q3-scroll-design`. Selected content from that prototype can extend
it in a later change.

## Standalone opening

The first click starts the window-to-night sequence. The research question then remains on screen until a second click or keyboard activation. Only then does the arc straighten into the chart time axis. Skip intro and Replay opening are available. Reduced motion preserves the separate question stop without animation.

The room artwork comes from the supplied document. `window-mask.svg` removes its original window view. The separate transparent skyline is derived with image-assisted background removal from `design/toronto picture/toronto-soft-blush-sunset-sharp-4k.png` on main (3840 × 3149 source; 1385 × 1136 transparent output). This replaces the previous rough polygon cutout.

The compact chart panel reads the existing Ontario OW CSV directly. It includes count/share controls, individual duration bands, a highlighted 2009–2019 interval, the pandemic band, and synchronized quarterly tooltips. Focus either chart and use arrow keys, Home or End to inspect quarters. D3 7.9.0 is bundled with its ISC licence.

## Regional chapter

“Explore regional differences” continues Figure 1 into Figure 2. The four actual SVG bands split into paper strips, rotate and regroup into the filled-map silhouettes. The planar map then interpolates to the existing relief projection; its height and five difference colours use the original CMA calculations. The transition is explicitly narrative, not a mapping of quarterly values to regions. Reduced-motion users go directly to the completed map.

`regions.html` hosts the bundled regional renderer in a same-origin frame, with a story-only stylesheet and API gated by `data-story="regions"`. The original prototype in the docs repository retains its controls. The story offers only the filled map, period presets/range selection, and CMA details. Selection smoothly makes room for the detail panel; on narrow screens the details appear below the map. Closing details restores the centered map. The existing shared state continues to carry the selected CMA for the original linked analyses.

The illustrative land partitions are not census boundaries. The 14 mainland areas and separate Thunder Bay inset retain the original labels and real CMA values. Exact census boundaries, other map modes, and Figures 3/5 are not exposed in this chapter.

## Submission

Imported from [the Q3 final page in the docs repository](https://github.com/mikuknightforever/sta313-project-docs/tree/b0ac3869f147d22b0f97770be685df1f4b70076b/design/q3/final). Keep `assets/` and `data/` with the page, and `shared/` beside the chapter directory, when moving it. The bundled data include the course snapshot of Ontario Works cases for Ontario and its CMAs, the 2021 CMA boundaries and Ontario outline, and the Statistics Canada unemployment extract (table 14-10-0459-01). No build step is required.
