# The Woodland Trail — STA313 website

One site connects the Blender film with all three data chapters. The root URL
opens the film at `/teddy-door/`; scrolling to each object opens its chapter
after the matching frame has been displayed. The interface is in English.

| Film stop | Chapter | Source |
| --- | --- | --- |
| Tabletop map, 3.00 s | Q2: regional caseloads | `q2-final/` |
| Family portrait, 7.80 s | Q1: crisis and support | `q1/` |
| Window, final frame at 14.96 s | Q3: time on assistance | `q3-final/` |

Each chapter has an independent scrolling page within the same full-screen
reader. The film pauses while reading. Scroll beyond the end of a chapter to
continue through the room; scroll above its beginning to return in the reverse
direction. Crossing an object backwards opens that chapter at its end. Values
and selections remain cached. Top navigation is an optional shortcut that
resumes the saved reading position; **Back to room** and **Escape** remain
available. After Q3, a closing section lets the reader finish or scroll back
into the last chart. No entry or exit button is required for the full journey.

Q2's seventh scene now uses the story chart itself for CMA exploration, with
period presets and a compact area card. Its standalone explorer remains available
at `/q2-final/explorer/`.

Q3 keeps the window, sun-to-moon opening, question, duration chart, paper transition, and regional
map. From the map onward, the Kunjing design continues into regional dot-and-range
rankings and an unemployment comparison with cross-period rank correlations.
Each preset runs through those three views: latest quarter, after the pandemic,
during the pandemic, before the pandemic, then all years. Scrolling past the last
view of all years exits Q3; reverse entry starts there. The selected area stays
linked, and choosing a period preserves the current figure. See
[Q3 continuation provenance](q3-final/CONTINUATION.md) for the source and
integration boundary.

Use `main` as the shared integration and preview source. Start chapter work on
branches from `main` and target pull requests back to `main`, so later Q1, Q2,
and Q3 changes stay on the same site. The existing animation branch remains
available as history.

## Run the integrated site

To enable public hosting, open the repository's **Settings → Pages**, choose
**Deploy from a branch**, select **main** and **/ (root)**, then save.
Once GitHub reports a successful deployment, the public URL will be
<https://mikuknightforever.github.io/sta313-project-web/>.
Pages will publish `main` from the repository root after each update. The root
`.nojekyll` file keeps this a plain static site; no npm build or hosted Python
server is needed. Keep `index.html`, `teddy-door/`, `q1/`, `q2-final/`,
`q3-final/`, and `shared/` together so chapter and media paths remain relative
to the project URL. The film, data and fonts are served from the same site.

For local development:

From the repository root, with Python 3.9 or newer:

```sh
python3 static_server.py 8768
```

Open `http://localhost:8768/`. This server supports the HTTP Range requests
needed for video seeking. No Node.js, Blender, or Python packages are required
to view the site. Keep the terminal running; press Control+C to stop it.

Serve the **whole repository**, because the film loads sibling chapter paths
and the shared chapter bridge. The older `Preview-Safari.command` serves only
the film directory and is not the launcher for this integrated version.
Portable Mac/Windows packaging is a separate follow-up.

Direct chapter URLs remain available: `/q1/`, `/q2-final/`, and `/q3-final/`.
Q1 also has a self-contained `q1/standalone.html`.

## Source organization

- `teddy-door/`: film, scene timing, and the common chapter reader.
- `shared/chapter-bridge.js`: chapter activation, pause, and exit messages.
- `q1/`: selected three-chart Q1 narrative; see [Q1 build/data notes](q1/README.md).
- `q2-final/`: Q2 story with exploration in scene 7, plus its standalone explorer.
- `q3-final/`: existing Q3 chapter and embedded regional map.
- `design-gallery.html`, `local.html`, and the older framework directories:
  [archived design experiments](LEGACY-DEMOS.md).

The film assets, chart data, and statistical definitions are retained from
their source branches. Scene timing and reader behavior are documented in
[the film README](teddy-door/README.md).

## Build and validate

After editing Q1 fragments or scripts, rebuild its web and standalone pages:

```sh
python3 q1/build.py
python3 q1/tools/build-data.py --check --check-js
```

Browser checks require Python Playwright, Chromium, and the root server above:

```sh
python3 q1/tests/test_story.py
python3 q1/tests/test_integration.py
python3 teddy-door/tests/test_playback.py
python3 q3-final/tests/test_continuation.py
python3 teddy-door/tests/test_scroll_journey.py
python3 teddy-door/tests/test_q1_wheel_routing.py
python3 q3-final/tests/test_opening_scroll.py
```

The chapter tests exercise the real film/reader boundary. The film-only suite
isolates the reader to test seeking and media fallback. Chromium automation
does not replace native Safari or Windows browser testing.

Project documentation and source datasets are maintained in
[sta313-project-docs](https://github.com/mikuknightforever/sta313-project-docs).
