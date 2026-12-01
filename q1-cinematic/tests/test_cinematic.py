#!/usr/bin/env python3
"""Functional browser checks for Q1's three-scene visual study.

Build standalone.html with tools/build-preview.py, start a static server at
the repository root, then run:
    python3 q1-cinematic/tests/test_cinematic.py
Environment: Q1_BASE_URL (default localhost:8766/q1-cinematic/),
CHROMIUM_PATH, Q1_SCREENSHOTS. Requires Python Playwright and Chromium.
Screenshots use reduced motion so every reveal is complete.
"""
import json
import os
from pathlib import Path
import re
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("Q1_BASE_URL", "http://127.0.0.1:8766/q1-cinematic/")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
SHOTS = Path(os.environ.get("Q1_SCREENSHOTS", "/tmp/q1-cinematic-qa"))
ANNUAL = {
    2020: {"threshold": 24722, "OW": {"income": 10309, "gap": 14413}, "ODSP": {"income": 15655, "gap": 9067}},
    2024: {"threshold": 29329, "OW": {"income": 10455, "gap": 18874}, "ODSP": {"income": 17826, "gap": 11503}},
}


class CinematicTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=CHROMIUM, headless=True, args=["--no-sandbox"])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 1000})
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.errors = []
        self.requests = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", lambda request: self.requests.append(request.url))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "Unexpected JavaScript errors")

    def open(self):
        response = self.page.goto(BASE, wait_until="load")
        self.assertEqual(response.status, 200)
        self.page.wait_for_function("document.documentElement.dataset.ready === 'true'")
        self.assertTrue(self.page.locator("#load-error").is_hidden())

    def text(self, selector, expected):
        self.page.wait_for_function("""([selector, expected]) =>
            document.querySelector(selector).textContent.trim() === expected""", arg=[selector, expected])

    def slider(self, selector, value):
        self.page.locator(selector).evaluate("""(input, value) => {
          input.value = String(value);
          input.dispatchEvent(new Event('input', {bubbles: true}));
        }""", value)

    def axis_ticks(self):
        # Compare visible numerical tick labels and their positions across
        # program changes; shared domains must not silently rescale the chart.
        return self.page.locator("#response-chart").evaluate(r"""svg =>
          [...svg.querySelectorAll('text')]
            .filter(t => /^[+−-]?\d+$/.test(t.textContent))
            .map(t => [t.textContent, Number(t.getAttribute('x')), Number(t.getAttribute('y'))])""")

    def bar_ratios(self):
        # Measure actual column heights against the drawn 0 and 100% lines.
        # This checks graphical encoding, not just a copied data attribute.
        return self.page.locator("#adequacy-chart").evaluate("""svg => {
          const lines = [...svg.querySelectorAll(':scope > line')];
          const top = Number(lines[0].getAttribute('y1'));
          const bottom = Number(lines[1].getAttribute('y1'));
          return [...svg.querySelectorAll('.chart-income-bar')].map(bar => ({
            height: Number(bar.getAttribute('height')),
            ratio: Number(bar.getAttribute('height')) / (bottom - top),
            bottom: Number(bar.getAttribute('y')) + Number(bar.getAttribute('height')),
            baseline: bottom
          }));
        }""")

    def test_01_loads_three_charts_and_works_without_network(self):
        self.open()
        for selector in ["#pressure-chart", "#response-chart", "#adequacy-chart"]:
            chart = self.page.locator(selector)
            self.assertEqual(chart.get_attribute("role"), "img")
            self.assertGreater(chart.locator("title").count(), 0)
            self.assertGreater(chart.locator("desc").count(), 0)
            self.assertGreater(chart.locator("path, circle, rect").count(), 2)
        self.assertEqual(self.page.locator("#quarter-table tr").count(), 36)
        self.assertEqual(self.page.locator("#annual-table tr").count(), 4)
        external = [url for url in self.requests if urlparse(url).scheme in ("http", "https")
                    and urlparse(url).netloc != urlparse(BASE).netloc]
        self.assertEqual(external, [], "The preview unexpectedly depends on external assets")
        # Test the single-file deliverable over the local server. This managed
        # Chromium blocks file:// navigation by administrator policy, so do
        # not weaken that policy just to run a direct-file smoke test.
        self.requests.clear()
        standalone = BASE.rstrip("/") + "/standalone.html"
        self.page.goto(standalone, wait_until="load")
        self.page.wait_for_function("document.documentElement.dataset.ready === 'true'")
        dependencies = [url for url in self.requests if url != standalone and not url.endswith("/favicon.ico")]
        self.assertEqual(dependencies, [], "The standalone page fetched external assets")
        self.context.set_offline(True)
        self.slider("#pressure-quarter", 18)
        self.text("#pressure-ow", "178,872")
        self.page.locator('[data-year="2020"]').click()
        self.text("#benchmark-amount", "$24,722")

    def test_02_pressure_slider_updates_real_values_and_linked_quarter(self):
        self.open()
        self.slider("#pressure-quarter", 0)
        self.text("#pressure-quarter-label", "2017 Q1")
        self.text("#pressure-ow", "253,832")
        self.text("#pressure-odsp", "353,183")
        self.text("#pressure-unemployment", "6.4%")
        # The joint annual-change view has no unemployment comparison in 2017.
        self.text("#response-quarter-label", "2018 Q1")
        self.slider("#pressure-quarter", 13)
        self.text("#pressure-quarter-label", "2020 Q2")
        self.text("#pressure-ow", "235,208")
        self.text("#pressure-odsp", "380,006")
        self.text("#pressure-unemployment", "13.0%")
        self.text("#response-quarter-label", "2020 Q2")
        self.text("#peak-quarter", "2020 Q2")
        self.slider("#pressure-quarter", 18)
        self.text("#pressure-quarter-label", "2021 Q3")
        self.text("#pressure-ow", "178,872")
        self.text("#pressure-odsp", "372,545")
        self.text("#pressure-unemployment", "7.7%")
        self.text("#benchmark-year", "2024 annual benchmark")
        # Native range keyboard operation remains available.
        self.page.locator("#pressure-quarter").focus()
        self.page.keyboard.press("End")
        self.text("#pressure-quarter-label", "2025 Q4")

    def test_03_program_switch_changes_data_but_preserves_axes(self):
        self.open()
        self.page.locator('[data-quarter="2020 Q2"]').click()
        self.text("#response-unemployment", "+7.5 pp")
        self.text("#response-cases", "−3.3%")
        ow_ticks = self.axis_ticks()
        ow_path = self.page.locator("#response-chart path").first.get_attribute("d")
        self.page.locator('[data-program="ODSP"]').click()
        self.text("#response-cases", "+1.2%")
        self.text("#response-program-label", "ODSP cases")
        self.text("#response-unemployment", "+7.5 pp")
        self.assertEqual(self.axis_ticks(), ow_ticks)
        self.assertNotEqual(self.page.locator("#response-chart path").first.get_attribute("d"), ow_path)
        self.assertEqual(self.page.locator('[data-program="ODSP"]').get_attribute("aria-pressed"), "true")
        self.page.locator('[data-program="OW"]').click()
        self.text("#response-cases", "−3.3%")
        self.assertEqual(self.axis_ticks(), ow_ticks)

    def test_04_path_play_pause_end_and_direct_quarter_buttons(self):
        self.open()
        for quarter, expected_index in [("2019 Q4", 11), ("2020 Q2", 13), ("2021 Q3", 18), ("2023 Q2", 25)]:
            self.page.locator(f'[data-quarter="{quarter}"]').click()
            self.text("#response-quarter-label", quarter)
            self.text("#pressure-quarter-label", quarter)
            self.assertEqual(self.page.locator("#response-quarter").input_value(), str(expected_index))
        self.slider("#response-quarter", 13)
        self.page.locator("#play-path").click()
        self.page.wait_for_function("Number(document.querySelector('#response-quarter').value) > 13")
        self.page.locator("#play-path").click()
        paused = self.page.locator("#response-quarter").input_value()
        self.assertEqual(self.page.locator("#play-path").get_attribute("aria-pressed"), "false")
        self.page.wait_for_timeout(750)
        self.assertEqual(self.page.locator("#response-quarter").input_value(), paused)
        self.slider("#response-quarter", 34)
        self.page.locator("#play-path").click()
        self.text("#response-playhead", "2025 Q4")
        self.page.wait_for_function("document.querySelector('#play-path').getAttribute('aria-pressed') === 'false'")
        self.page.locator("#play-path").click()
        self.text("#response-playhead", "2018 Q1")
        self.page.keyboard.press("Escape")
        self.assertEqual(self.page.locator("#play-path").get_attribute("aria-pressed"), "false")

    def test_05_annual_switch_preserves_true_values_and_column_proportions(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open()
        heights = {}
        for year in [2024, 2020, 2024]:
            self.page.locator(f'[data-year="{year}"]').click()
            expected = ANNUAL[year]
            self.text("#benchmark-amount", f"${expected['threshold']:,}")
            self.text("#benchmark-year", f"{year} annual benchmark")
            self.assertEqual(self.page.locator(f'[data-year="{year}"]').get_attribute("aria-pressed"), "true")
            text = self.page.locator("#income-readout").inner_text()
            bars = self.bar_ratios()
            self.assertEqual(len(bars), 2)
            for i, program in enumerate(["OW", "ODSP"]):
                scenario = expected[program]
                self.assertIn(f"${scenario['income']:,}", text)
                self.assertIn(f"${scenario['gap']:,} below", text)
                self.assertAlmostEqual(bars[i]["ratio"], scenario["income"] / expected["threshold"], places=6)
                self.assertAlmostEqual(bars[i]["bottom"], bars[i]["baseline"], places=6)
            heights[year] = [bar["height"] for bar in bars]
            self.text("#pressure-quarter-label", "2020 Q2")
        self.assertGreater(heights[2020][0], heights[2024][0])
        self.assertGreater(heights[2020][1], heights[2024][1])

    def test_06_reduced_motion_reveals_all_data_and_controls_work(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open()
        self.assertTrue(self.page.locator("#pressure-chart").evaluate("""svg => {
          const clip = svg.querySelector('clipPath rect');
          const path = svg.querySelector('g[clip-path] path');
          return Number(clip.getAttribute('width')) >= path.getBBox().width;
        }"""))
        self.assertTrue(self.page.locator("#adequacy-chart").evaluate("""svg =>
          [...svg.querySelectorAll('.chart-income-bar')].every(bar => Number(bar.getAttribute('opacity')) === 1)"""))
        self.slider("#pressure-quarter", 18)
        self.text("#pressure-ow", "178,872")
        self.page.locator('[data-program="ODSP"]').click()
        self.text("#response-cases", "−1.9%")
        self.page.locator('[data-year="2020"]').click()
        self.text("#benchmark-amount", "$24,722")

    def test_07_values_are_available_in_accessible_tables(self):
        self.open()
        self.page.get_by_text("Read the values behind the graphics", exact=True).click()
        self.assertEqual(self.page.get_by_role("table").count(), 2)
        quarterly = self.page.get_by_role("region", name="Quarterly data table")
        self.assertTrue(quarterly.is_visible())
        first = self.page.locator("#quarter-table tr").first
        self.assertEqual(first.locator("th").get_attribute("scope"), "row")
        self.assertEqual(first.locator("th").inner_text(), "2017 Q1")
        self.assertEqual(first.locator("td").all_inner_texts()[:3], ["253,832", "353,183", "6.4%"])
        last = self.page.locator("#quarter-table tr").last
        self.assertEqual(last.locator("th").inner_text(), "2025 Q4")
        rows = self.page.locator("#annual-table tr").all_inner_texts()
        self.assertEqual(len(rows), 4)
        for year, expected in ANNUAL.items():
            for program in ["OW", "ODSP"]:
                scenario = expected[program]
                matches = [row for row in rows if str(year) in row and re.search(rf'\b{program}\b', row)]
                self.assertEqual(len(matches), 1)
                self.assertIn(f"${scenario['income']:,}", matches[0])
                self.assertIn(f"${expected['threshold']:,}", matches[0])
                self.assertIn(f"${scenario['gap']:,}", matches[0])

    def test_08_responsive_scenes_and_screenshots(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open()
        for name, width, height in [("desktop", 1440, 1000), ("mobile", 390, 844), ("narrow", 320, 740)]:
            self.page.set_viewport_size({"width": width, "height": height})
            self.page.wait_for_timeout(150)
            for scene in ["opening", "pressure", "response", "enough"]:
                self.page.locator(f"#{scene}").scroll_into_view_if_needed()
                self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"),
                                 f"Horizontal overflow at {width}px in {scene}")
                if scene != "opening":
                    chart_id = {"pressure": "pressure-chart", "response": "response-chart", "enough": "adequacy-chart"}[scene]
                    self.assertGreater(self.page.locator(f"#{chart_id}").bounding_box()["width"], 200)
                if name != "narrow":
                    # A full-height element capture can include fixed elements
                    # outside the real viewport (even the offscreen skip link).
                    # Capture the actual viewport at a clear chapter anchor.
                    self.page.locator(f"#{scene}").evaluate("""element => {
                      const top = scrollY + element.getBoundingClientRect().top;
                      const header = document.querySelector('.masthead').getBoundingClientRect().height;
                      scrollTo({top: Math.max(0, top - header), behavior: 'instant'});
                    }""")
                    self.page.screenshot(path=str(SHOTS / f"{name}-{scene}.png"))
                    if name == "mobile" and scene != "opening":
                        self.page.locator(f"#{chart_id}").scroll_into_view_if_needed()
                        self.page.screenshot(path=str(SHOTS / f"mobile-{scene}-chart.png"))


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(CinematicTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests": result.testsRun,
                      "passed": result.testsRun - len(result.failures) - len(result.errors),
                      "failures": len(result.failures), "errors": len(result.errors),
                      "browser": "Chromium", "screenshots": str(SHOTS)}, ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
