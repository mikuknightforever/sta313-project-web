# Q1 cinematic exploration: data and interpretation

This is a presentation candidate for the existing **economic pressure → recorded caseload response → household income adequacy** research. It does not change the research calculations or select a final project design.

The data snapshot comes from [`sta313-project-docs`](https://github.com/mikuknightforever/sta313-project-docs/tree/89e0d69557336f9c86b898c37470ea705662faef), commit `89e0d69557336f9c86b898c37470ea705662faef`. Exact source paths, URLs, and SHA-256 checksums are in `data/source-snapshot.json`. Original CSV bytes are retained. The source prototype's pure calculations and recorded numerical checks are preserved as `data/reference-analysis.mjs` and `data/reference-verification.json`.

## Rebuild

```bash
python3 q1-cinematic/tools/build-data.py
python3 q1-cinematic/tools/build-data.py --check --check-js
```

Building uses Python's standard library. `--check-js` additionally needs Node and compares every derived field against the original prototype's JavaScript. A normal build also checks source hashes and verifies the principal figures against the source verification record. The generated `data.js` works offline and needs no runtime data requests.

## Browser interface

`window.Q1_DATA` contains:

- `quarters`: 36 observations, 2017 Q1–2025 Q4. Each has `quarter`, `year`, `quarterNumber`, `date`, `period`, `ow`, `odsp`, `unemployment`, `owIndex`, `odspIndex`, `owYoY`, `odspYoY`, and `unemploymentYoY`.
- `adequacy`: four annual household scenarios, 2020/2024 × OW/ODSP. Each retains the source `household`, `geography`, `source_url`, `note`, `threshold_status`, and `threshold_source_url`, and provides numeric `year`, `income`, `threshold`, `ratio`, and `gap`.
- `events`: the source prototype's policy-context dates and citations. Dates provide context, not causal effects.
- `metadata`: the pinned source commit and links, time windows, program names, and plain-language definitions.

`owYoY` and `odspYoY` are available in 2017 because the case files include earlier observations. `unemploymentYoY` is `null` in 2017. Filter for a non-null unemployment change before drawing the joint scatter: it contains 32 quarters, 2018 Q1–2025 Q4. Do not treat null as zero.

## Provincial time series

- Cases are administrative individual/family case units, **not people**, all people needing assistance, or eligibility coverage. Published decimal OW values remain unrounded for calculations.
- The index is `100 × cases / cases in 2019 Q4`. Its 100 reference is **not** an income-adequacy standard.
- Unemployment is the arithmetic mean of each quarter's three published monthly seasonally adjusted Ontario rates, total gender, age 15+, from Statistics Canada table 14-10-0287-01. It is not a newly calculated quarterly labour-force ratio.
- Case change is year over year in **percent**; unemployment-rate change is year over year in **percentage points**. These different units must stay labeled and cannot be subtracted into a score.
- The pandemic classification is 2020 Q1–2023 Q1. It is an exploration label; CERB/CRB eligibility dates are separate.
- The 2020 Q2 unemployment peak is 12.9667%; the OW low is 178,872.3333 cases in 2021 Q3, with index 75.9541, or 24.0459% below 2019 Q4. These are different quarters.

## Annual Toronto household scenarios

The source is Maytree's *Welfare in Canada* 2020 and 2024 editions. They model an unattached adult without children receiving assistance for the full year, without employment income and renting privately in Toronto. OW's example is a person considered employable; ODSP's is a person with a disability.

| Snapshot | Program | Annual total welfare income (CAD) | Matching MBM (CAD) | Income / MBM | Shortfall (CAD) |
| --- | --- | ---: | ---: | ---: | ---: |
| 2020 | OW | 10,309 | 24,722 | 41.7% | 14,413 |
| 2020 | ODSP | 15,655 | 24,722 | 63.3% | 9,067 |
| 2024 | OW | 10,455 | 29,329 | 35.6% | 18,874 |
| 2024 | ODSP | 17,826 | 29,329 | 60.8% | 11,503 |

The numerator includes other government transfers and credits: it is **not only the OW or ODSP payment**. Both snapshots retain their publications' 2018-base Toronto MBM; the 2020 benchmark was a publication-time estimate. The 2024 benchmark is reported by that edition and must not be labeled an independently verified final Statistics Canada release. The two years are separate snapshots: use separate panels or a year switch, never interpolate or connect them into a measured improvement/deterioration trend.

The denominator is a basic-needs income benchmark, not observed household expenditure or a province-wide cost-of-living threshold. It does not include additional disability-related costs. A higher ODSP ratio does not rank program performance. These scenarios do not measure take-up, access barriers, population coverage, or overall system success. Full provenance and source caveats are in `data/adequacy.sources.json`.
