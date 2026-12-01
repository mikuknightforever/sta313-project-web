# Q3 continuation: source and integration boundary

The existing web Q3 supplies the opening, Ontario time charts, paper transition,
and regional map. The continuation begins as the map transitions into the
regional ranking; the following unemployment comparison also uses Kunjing's
design.

| Part | Source |
| --- | --- |
| Opening, duration mix, long-term share, paper-to-map transition | web `main` at `cf2a984` |
| Map geometry, details, selection behavior | existing `q3-final/` on the same main revision |
| Ranking and unemployment layouts; CMA correspondence and scene motion | docs `kunjing/q3-scroll-design` at `057dfc5db618c55673598aa5b8c5bd17f319e743` |
| Data and statistical calculations | existing shared Q3 implementation, unchanged |

Reference: [Kunjing's prototype at the pinned commit](https://github.com/mikuknightforever/sta313-project-docs/tree/057dfc5db618c55673598aa5b8c5bd17f319e743/design/q3/prototype).
The source design is documented in its `SCROLL-DESIGN.md`; the relevant files
are `index.html`, `scroll-story.js`, `scroll-story.css`, and `q3.js`.

The adaptation uses the existing regional iframe and one data state. It does
not load a second copy of the map, repeat Kunjing's Ontario introduction, or
introduce an additional concluding scene. Map shapes, ranking dots, and
scatterplot dots correspond by CMA code. The animation shows that identity
across encodings, not a quantitative conversion between shape area and values.

## Definitions retained from the source

- Ranking dot: sum of cases open for 19+ months divided by sum of all OW cases
  over the selected quarters. This is a pooled share, not an unweighted mean
  of quarterly percentages.
- Ranking line: minimum to maximum quarterly long-term share within that
  period. It is neither a time-series trace nor a confidence interval.
- Ranking colour: the difference from Ontario's pooled long-term share, in
  the same five classes used on the map.
- Unemployment comparison: the two measures use the same available quarters.
  Each unemployment observation is the quarter-end month's three-month
  moving average. Earlier quarters without unemployment data are excluded
  from both measures in that comparison. Ottawa uses the Ontario-part series.
- Correlation panel: Spearman rank correlation over the 15 CMAs for the fixed
  before, during, and after-pandemic periods. Ties receive average ranks.

The unemployment series starts in 2011 Q1. A selected range entirely before
that date has no scatterplot observations. It must show that absence rather
than inventing dots or matching map shapes to unrelated positions.

## Reference values

For the source snapshot, the after-pandemic period is 2023 Q2–2026 Q1:
Peterborough 59.0%, Thunder Bay 54.6%, Kingston 53.5%, and Ontario 46.9%.
Fixed-period Spearman values round to +0.44 before (2011 Q1–2019 Q4), +0.14
during (2020 Q1–2023 Q1), and −0.44 after (2023 Q2–2026 Q1).

The changing association supports the source's descriptive conclusion:
unemployment alone is not a consistent indicator of regional long-term OW
case shares across these periods. It does not establish causation.
