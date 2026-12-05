#!/usr/bin/env python3
"""Small real-wheel crossings must not strand the film at a reader gate.

Run against the repository's Range-capable server using SCROLL_JOURNEY_URL.
These focused tests isolate one configured reader at a time and position the
film just beside its gate. Actual wheel input performs every tested crossing;
the complete, unmodified journey has separate wheel acceptance coverage.
"""
import json
import os
import unittest

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright


BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')


class FocusGateTests(unittest.TestCase):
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
        self.context = self.browser.new_context(viewport={'width': 1980, 'height': 1030})
        self.context.add_init_script("""document.addEventListener('chapter:scroll-entry', event => {
          window.__focusEntry = {...event.detail};
        });""")
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def open_only(self, chapter):
        def configure(route):
            response = route.fetch()
            route.fulfill(response=response, body=response.text() +
                          '\nwindow.storyPlayback.readers = window.storyPlayback.readers.filter('
                          f'chapter => chapter.id === {json.dumps(chapter)});')
        self.page.route('**/playback-config.js', configure)
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'ready'")
        return self.page.evaluate("""()=>{
          const journey = document.querySelector('#journey');
          return Math.ceil(journey.offsetTop +
            (journey.offsetHeight - innerHeight) * storyPlayback.readers[0].focus);
        }""")

    def settle_at(self, top):
        self.page.evaluate("top => scrollTo({top, behavior: 'instant'})", top)
        self.page.wait_for_function("""()=>{
          const journey = document.querySelector('#journey'), video = document.querySelector('video');
          const progress = Math.min(1, (scrollY - journey.offsetTop) / (journey.offsetHeight - innerHeight));
          return !video.seeking && document.querySelector('#stage').dataset.mediaState === 'ready'
            && Math.abs(video.currentTime - progress * (video.duration - 1 / 25)) < .00001;
        }""")

    def state(self):
        return self.page.evaluate("""()=>({scroll: scrollY,
          time: document.querySelector('video').currentTime,
          seeking: document.querySelector('video').seeking,
          open: document.querySelector('#chapter-dialog').open,
          reader: {...document.querySelector('#chapter-dialog').dataset},
          stage: {...document.querySelector('#stage').dataset}})""")

    def ready_reader(self, chapter, edge):
        try:
            self.page.wait_for_function("""chapter => {
              const dialog = document.querySelector('#chapter-dialog');
              const frame = document.querySelector('#chapter-frame-' + chapter);
              return dialog.open && dialog.dataset.chapter === chapter && dialog.dataset.transition === 'ready'
                && frame.dataset.ready === 'true' && !frame.inert;
            }""", arg=chapter)
        except PlaywrightTimeoutError:
            self.fail(f'{chapter} did not enter after crossing its gate: {json.dumps(self.state())}')
        frame = self.page.locator('#chapter-frame-' + chapter).element_handle().content_frame()
        frame.wait_for_function("edge => window.__focusEntry?.edge === edge", arg=edge)
        self.assertEqual(frame.evaluate('window.__focusEntry.direction'), 1 if edge == 'start' else -1)
        self.assertFalse(self.page.locator('video').evaluate('video => video.seeking'))
        return frame

    def forward(self, chapter):
        gate = self.open_only(chapter)
        self.settle_at(gate - 2)
        before = self.state()
        focus_time = self.page.evaluate('storyPlayback.readers[0].focus * 14.96')
        self.assertGreater(focus_time - before['time'], 0)
        self.assertLess(focus_time - before['time'], .008,
                        'Fixture must exercise the former 8 ms seek shortcut')
        self.page.mouse.move(990, 600)
        self.page.mouse.wheel(0, 3)
        frame = self.ready_reader(chapter, 'start')
        self.assertAlmostEqual(self.state()['time'], focus_time, delta=.003)
        if chapter == 'q3':
            frame.wait_for_function("document.querySelector('#intro').dataset.stage === 'opening'")
            self.assertFalse(frame.locator('#enter').is_visible())
            self.assertTrue(frame.evaluate("q3StoryFlow.getState().openingTime<1200 || +getComputedStyle(document.querySelector('.room')).opacity===0"),
                            'A visible window belongs only to the opening expansion')
            # The crossing gesture itself starts the expansion and sun/moon.
            frame.wait_for_function("document.querySelector('#intro').dataset.stage === 'question'")
            self.assertEqual(frame.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'), 0)
            self.assertAlmostEqual(frame.locator('#scene').evaluate('n=>new DOMMatrixReadOnly(getComputedStyle(n).transform).a'), 1.45, places=3)
            self.assertTrue(self.state()['open'], 'Q3 must retain its day/night introduction')

    def reverse(self, chapter):
        gate = self.open_only(chapter)
        # Establish a normal completed visit without testing the whole reader.
        self.page.locator(f'header [data-open-chapter="{chapter}"]').click()
        self.page.wait_for_function("""()=>{
          const dialog = document.querySelector('#chapter-dialog');
          return dialog.open && dialog.dataset.transition === 'ready';
        }""")
        self.page.locator('#close-chapter').click()
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        # Approach from farther ahead so the last decoded time is actually
        # two pixels beyond the gate, rather than a frame cached at the gate.
        self.settle_at(gate + 40)
        self.settle_at(gate + 2)
        before = self.state()
        if chapter != 'q3':
            focus_time = self.page.evaluate('storyPlayback.readers[0].focus * 14.96')
            self.assertGreater(before['time'] - focus_time, 0)
            self.assertLess(before['time'] - focus_time, .008)
        self.page.mouse.move(990, 600)
        self.page.mouse.wheel(0, -3)
        self.ready_reader(chapter, 'end')

    def test_01_q2_small_forward_crossing(self):
        self.forward('q2')

    def test_02_q1_small_forward_crossing(self):
        self.forward('q1')

    def test_03_q3_small_forward_crossing_retains_opening(self):
        self.forward('q3')

    def test_04_q2_small_reverse_crossing(self):
        self.reverse('q2')

    def test_05_q1_small_reverse_crossing(self):
        self.reverse('q1')

    def test_06_q3_small_reverse_crossing(self):
        self.reverse('q3')

    def test_07_unchanged_target_does_not_repeat_seeks(self):
        gate = self.open_only('q2')
        self.settle_at(gate - 30)
        self.page.evaluate("""()=>{
          window.__gateSeeks = 0; window.__gateFrames = 0;
          document.querySelector('video').addEventListener('seeking', () => window.__gateSeeks++);
          addEventListener('story:frame', () => window.__gateFrames++);
        }""")
        for _ in range(8):
            self.page.evaluate("dispatchEvent(new Event('scroll'))")
            self.page.wait_for_timeout(35)
        self.assertEqual(self.page.evaluate('window.__gateSeeks'), 0,
                         'An unchanged target must not depend on another seeked event')
        frames = self.page.evaluate('window.__gateFrames')
        self.page.wait_for_timeout(400)
        self.assertEqual(self.page.evaluate('window.__gateFrames'), frames,
                         'A settled player must not keep scheduling animation frames')
        self.assertEqual(self.state()['stage']['mediaState'], 'ready')


if __name__ == '__main__':
    unittest.main(verbosity=2)
