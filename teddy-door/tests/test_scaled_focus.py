#!/usr/bin/env python3
"""Chapter cues stay reachable when physical pixels quantize scroll offsets.

The forced Chromium device scale exercises the fractional CSS-pixel scroll
positions also encountered at browser zoom. This is a raster-scale fixture,
not a claim of native Windows/Edge zoom coverage. Run with SCROLL_JOURNEY_URL
pointing at the repository's Range-capable server.
"""
import json
import os
import unittest

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright


BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')


class ScaledFocusTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()

    @classmethod
    def tearDownClass(cls):
        cls.playwright.stop()

    def run_scale(self, scale, cases):
        # Emulated devicePixelRatio alone does not reproduce the compositor's
        # physical scroll quantization. Keep both browser and context aligned.
        browser = self.playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--no-sandbox', f'--force-device-scale-factor={scale}'])
        try:
            for chapter, height in cases:
                with self.subTest(scale=scale, chapter=chapter, height=height):
                    self.cross_gate(browser, scale, chapter, height)
        finally:
            browser.close()

    def cross_gate(self, browser, scale, chapter, height):
        context = browser.new_context(
            viewport={'width': 1980, 'height': height}, device_scale_factor=scale)
        errors = []
        try:
            page = context.new_page()
            page.set_default_timeout(10000)
            page.on('pageerror', lambda error: errors.append(str(error)))

            def configure(route):
                response = route.fetch()
                route.fulfill(response=response, body=response.text() +
                              '\nwindow.storyPlayback.readers = window.storyPlayback.readers.filter('
                              f'chapter => chapter.id === {json.dumps(chapter)});')
            page.route('**/playback-config.js', configure)
            page.goto(BASE, wait_until='load')
            page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'ready'")
            self.assertAlmostEqual(page.evaluate('devicePixelRatio'), scale, places=3)
            cue = page.evaluate("""()=>{
              const journey = document.querySelector('#journey'), video = document.querySelector('video');
              const focus = storyPlayback.readers[0].focus;
              return {top: journey.offsetTop + (journey.offsetHeight - innerHeight) * focus,
                seconds: focus * (video.duration - 1 / storyPlayback.clip.frameRate)};
            }""")
            # Position a fixture on the preceding shot; only real wheel input
            # crosses the cue. No opening shortcut or synthetic boundary call.
            page.evaluate("top => scrollTo({top: top - 40, behavior: 'instant'})", cue['top'])
            page.wait_for_timeout(120)
            page.mouse.move(990, height * .55)
            page.mouse.wheel(0, 120)
            try:
                page.wait_for_function("""chapter => {
                  const dialog = document.querySelector('#chapter-dialog');
                  const frame = document.querySelector('#chapter-frame-' + chapter);
                  return dialog.open && dialog.dataset.chapter === chapter && dialog.dataset.transition === 'ready'
                    && frame.dataset.ready === 'true' && !frame.inert;
                }""", arg=chapter)
            except PlaywrightTimeoutError:
                state = page.evaluate("""()=>({scroll: scrollY, dpr: devicePixelRatio,
                  range: document.querySelector('#journey').offsetHeight - innerHeight,
                  time: document.querySelector('video').currentTime,
                  seeking: document.querySelector('video').seeking,
                  reader: {...document.querySelector('#chapter-dialog').dataset}})""")
                self.fail(f'Fractional scroll stranded {chapter}: {json.dumps(state)}')
            video = page.locator('video')
            self.assertFalse(video.evaluate('video => video.seeking'))
            self.assertAlmostEqual(video.evaluate('video => video.currentTime'), cue['seconds'], delta=.000002,
                                   msg='Chapter entry must seek its configured cue, independent of rounded scrollY')
            if chapter == 'q3':
                frame = page.locator('#chapter-frame-q3').element_handle().content_frame()
                frame.wait_for_function("document.querySelector('#intro').dataset.stage === 'opening'")
                self.assertFalse(frame.locator('#enter').is_visible())
                self.assertTrue(frame.evaluate("q3StoryFlow.getState().openingTime<1200 || +getComputedStyle(document.querySelector('.room')).opacity===0"),
                                'A visible window belongs only to the opening expansion')
                page.mouse.wheel(0, -3)
                page.wait_for_function("!document.querySelector('#chapter-dialog').open")
                self.assertLess(page.evaluate('scrollY'), cue['top'], 'Upward input must return before the window cue')
                page.wait_for_timeout(200)
                self.assertFalse(page.locator('#chapter-dialog').evaluate('dialog => dialog.open'),
                                 'Returning to the film must not bounce back into Q3')
        finally:
            context.close()
        self.assertEqual(errors, [], 'Unexpected JavaScript errors')

    def test_01_fractional_125_percent_scale_all_cues(self):
        self.run_scale(1.25, [('q3', 1030), ('q2', 1030), ('q1', 1030), ('q3', 1000)])

    def test_02_fractional_150_percent_scale_window(self):
        self.run_scale(1.5, [('q3', 1030), ('q3', 1029), ('q3', 1000)])

    def test_03_combined_display_and_browser_scale_window(self):
        # 125% display scaling combined with a 150% browser scale.
        self.run_scale(1.875, [('q3', 1030)])


if __name__ == '__main__':
    unittest.main(verbosity=2)
