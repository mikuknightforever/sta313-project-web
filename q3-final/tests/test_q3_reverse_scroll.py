#!/usr/bin/env python3
"""Small wheel deltas must return through Q3 without lifting the trackpad.

Serve the repository root on 8768, or set Q3_REVERSE_URL to /teddy-door/.
The header shortcut is fixture setup; every tested return uses real wheel input.
"""
import os
import time
import unittest
from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q3_REVERSE_URL', 'http://127.0.0.1:8768/teddy-door/')


class ReverseScrollTests(unittest.TestCase):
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
        self.context = self.browser.new_context(viewport={'width':1280, 'height':900})
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.errors = []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def open_q3(self, reduced=True):
        self.page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        self.page.goto(BASE)
        self.page.wait_for_function("s=>document.querySelector('#stage').dataset.mediaState===s",
                                    arg='static' if reduced else 'ready')
        self.page.locator('header [data-open-chapter=q3]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.q3 = self.page.locator('#chapter-frame-q3').element_handle().content_frame()
        self.q3.wait_for_function('window.q3ScrollFlow?.getState().ready && ChapterBridge.active')
        self.page.wait_for_timeout(380)
        box = self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(box['x']+box['width']*.2, box['y']+box['height']*.65)

    def state(self):
        return self.q3.locator('#intro').get_attribute('data-stage')

    def is_open(self):
        return self.page.locator('#chapter-dialog').evaluate('node=>node.open')

    def continue_up(self):
        seen = []
        for _ in range(100):
            seen.append(self.state())
            if not self.is_open():
                break
            self.page.mouse.wheel(0, -2)
            self.page.wait_for_timeout(20)
        self.assertFalse(self.is_open(), 'Continuous upward input must reach the film')
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'), '-1')
        return seen

    def test_01_single_small_delta_at_window_returns_to_film(self):
        self.open_q3()
        self.assertEqual(self.state(), 'window')
        self.page.mouse.wheel(0, -2)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'), '-1')

    def test_02_continuous_reverse_keeps_window_stop_then_exits(self):
        self.open_q3()
        self.page.mouse.wheel(0, 450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.page.mouse.wheel(0, -2)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='window'")
        self.assertTrue(self.is_open())
        started = time.monotonic()
        self.continue_up()
        self.assertGreater(time.monotonic()-started, .18, 'The window remains a visible reading stop')

    def test_03_reversal_during_normal_opening_can_continue_to_film(self):
        self.open_q3(reduced=False)
        self.page.mouse.wheel(0, 450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening'")
        seen = self.continue_up()
        self.assertIn('window', seen)

    def test_04_chart_content_scrolls_before_question_and_window(self):
        self.open_q3()
        self.page.set_viewport_size({'width':1280, 'height':500})
        self.q3.locator('#skip').click()
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.q3.evaluate('scrollTo({top:80,behavior:"instant"})')
        self.q3.wait_for_function('scrollY>50')
        box = self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(box['x']+20, box['y']+box['height']*.6)
        before = self.q3.evaluate('scrollY')
        self.page.mouse.wheel(0, -2)
        self.q3.wait_for_function('y=>scrollY<y', arg=before)
        self.assertEqual(self.state(), 'charts')
        seen = self.continue_up()
        self.assertIn('question', seen)
        self.assertIn('window', seen)


if __name__ == '__main__':
    unittest.main(verbosity=2)
