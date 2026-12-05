#!/usr/bin/env python3
"""Q2's real wheel handoff, including its animated entrance from the film.

Run a repository-root static_server.py on port 8768, then run this file.
Q2_WHEEL_URL and CHROMIUM_PATH can override the local URL and browser.
"""
import os
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


BASE = os.environ.get('Q2_WHEEL_URL', 'http://127.0.0.1:8768/teddy-door/')


class YearWheelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.errors = []
        self.external = []
        self.context = self.browser.new_context()
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('request', lambda request: self.external.append(request.url)
                     if urlparse(request.url).scheme in ('http', 'https') and
                     urlparse(request.url).netloc != urlparse(BASE).netloc else None)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])
        self.assertEqual(self.external, [], 'The preview must work offline')

    def open_map(self, width, height, resize_height=None):
        # Each viewport exercises a fresh entrance, not browser scroll restore.
        self.page.goto('about:blank')
        self.page.set_viewport_size({'width': width, 'height': height})
        self.page.goto(BASE, wait_until='domcontentloaded')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        # Position just before the map gate, then enter by real wheel input.
        # Clicking the chapter shortcut skips the paper entrance and misses
        # the regression: that entrance used to land beyond the year region.
        self.page.evaluate("""() => {
          const journey = document.querySelector('#journey');
          scrollTo(0, journey.offsetTop + (journey.offsetHeight - innerHeight) * (3 / 14.96) - 60);
        }""")
        self.page.wait_for_timeout(200)
        self.page.mouse.move(width / 2, height / 2)
        self.page.mouse.wheel(0, 120)
        self.page.locator('#q2-map-transition').wait_for()
        if resize_height is not None:
            # Check the initial landing and overlay together, without several
            # IPC round trips that can let the 4.5-second entrance finish.
            self.page.wait_for_function("""() => {
              const view = document.querySelector('#chapter-frame-q2')?.contentWindow;
              if (!document.querySelector('#q2-map-transition') || !(view?.scrollY > 2) ||
                  view.document.body.dataset.ready !== '1') return false;
              window.__q2ResizeState = () => ({
                time: performance.now(), canvas: Boolean(document.querySelector('#q2-map-transition')),
                phase: document.querySelector('#chapter-dialog').dataset.q2Transition,
                paper: view.frameElement.dataset.paperEntry, height: view.innerHeight, scroll: view.scrollY,
                cover: Math.max(0, view.document.querySelector('.story-slide').getBoundingClientRect().top + view.scrollY - view.innerHeight),
                anchor: view.getComputedStyle(view.document.documentElement).overflowAnchor
              });
              window.__q2ResizeBefore = window.__q2ResizeState();
              return true;
            }""")
            self.page.set_viewport_size({'width': width, 'height': resize_height})
            evidence = self.page.evaluate("({before: __q2ResizeBefore, after: __q2ResizeState()})")
            self.assertTrue(evidence['after']['canvas'],
                            f'Resize must occur while the paper entrance is still running: {evidence}')
        self.page.wait_for_function("""() => {
          const dialog = document.querySelector('#chapter-dialog');
          return dialog.open && dialog.dataset.chapter === 'q2' && dialog.dataset.transition === 'ready';
        }""", timeout=15000)
        self.frame = self.page.locator('#chapter-frame-q2').element_handle().content_frame()
        self.frame.wait_for_function("document.body.dataset.ready === '1'")
        bounds = self.page.locator('#chapter-frame-q2').bounding_box()
        # Keep the pointer outside SVG blocks: the whole map scene owns years.
        self.page.mouse.move(bounds['x'] + 12, bounds['y'] + bounds['height'] / 2)
        self.assert_map_owns_wheel()
        self.assert_year('2003 Q1')

    def assert_year(self, quarter):
        self.frame.wait_for_function(
            "quarter => document.querySelector('#tNow').textContent.startsWith(quarter + ' ·')", arg=quarter)

    def assert_map_owns_wheel(self):
        bounds = self.frame.evaluate("""() => ({
          scroll: scrollY,
          start: Math.max(0, document.querySelector('.story-slide').getBoundingClientRect().top + scrollY - innerHeight)
        })""")
        self.assertLessEqual(bounds['scroll'], bounds['start'] + 2,
                             'Animated entrance must land inside the map-year wheel region')

    def year_gesture(self, direction, expected):
        # One small native wheel gesture changes exactly one year, without
        # the page scroll or fullscreen passage stealing it. Avoid depending
        # on sub-180 ms host/IPC timing to accumulate multiple tiny packets.
        self.page.wait_for_timeout(150)
        self.page.mouse.wheel(0, direction * 80)
        self.assert_year(expected)
        self.assert_map_owns_wheel()

    def test_01_animated_entry_viewport_matrix(self):
        for width, height in ((1024, 768), (1440, 1000), (1980, 1030), (1920, 1080)):
            with self.subTest(viewport=(width, height)):
                self.open_map(width, height)
                self.year_gesture(1, '2004 Q1')
                self.year_gesture(1, '2005 Q1')
                self.year_gesture(-1, '2004 Q1')

    def test_02_all_years_then_story_and_reverse(self):
        self.open_map(1440, 1000)
        labels = self.frame.evaluate('window.__out.LAB')
        last = len(labels) - 1
        for index in [*range(4, last, 4), last]:
            self.year_gesture(1, labels[index])
        self.assertTrue(self.frame.locator('#nextYear').is_disabled())
        # The gesture after the last year can move to the next chart.
        self.page.mouse.wheel(0, 120)
        self.page.wait_for_timeout(150)
        self.page.mouse.wheel(0, 120)
        self.frame.wait_for_function("document.querySelector('.story-slide').getBoundingClientRect().top <= 1")
        self.assert_year(labels[last])
        self.page.wait_for_timeout(200)
        self.page.mouse.wheel(0, -120)
        self.page.wait_for_timeout(150)
        self.page.mouse.wheel(0, -120)
        self.frame.wait_for_function("""scrollY <= Math.max(0,
          document.querySelector('.story-slide').getBoundingClientRect().top + scrollY - innerHeight) + 2""")
        for index in [*range(last - 4, 0, -4), 0]:
            self.year_gesture(-1, labels[index])
        self.assertTrue(self.frame.locator('#previousYear').is_disabled())

    def test_03_resize_during_animated_entrance(self):
        self.open_map(1440, 900, resize_height=1200)
        self.page.mouse.wheel(0, 120)
        self.assert_year('2004 Q1')
        self.assert_map_owns_wheel()


if __name__ == '__main__':
    unittest.main(verbosity=2)
