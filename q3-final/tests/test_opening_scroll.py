#!/usr/bin/env python3
"""Q3 opening regression through the real film reader and physical wheel input.

Serve the repository root on 8768, or set Q3_OPENING_URL to its /teddy-door/ URL.
Normal motion checks the actual visible sun and moon, not just the final stage.
"""
import json
import os
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q3_OPENING_URL', 'http://127.0.0.1:8768/teddy-door/')
SHOTS = Path(os.environ.get('Q3_OPENING_SCREENSHOTS', '/tmp/q3-opening-scroll-qa'))


class OpeningScrollTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True, exist_ok=True)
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
        self.page.set_default_timeout(15000)
        self.errors = []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def open_from_film(self, reduced=False):
        self.page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        self.page.goto(BASE)
        self.page.wait_for_function("s=>document.querySelector('#stage').dataset.mediaState===s",
                                    arg='static' if reduced else 'ready')
        # Use the existing Q1 shortcut only as setup. Q3 itself must be entered
        # through the film's real forward scroll gate, which delivers edge=start.
        self.page.locator('header [data-open-chapter="q1"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.page.locator('#chapter-frame-q1[data-ready="true"]').wait_for()
        q1 = self.page.locator('#chapter-frame-q1').element_handle().content_frame()
        q1.wait_for_function('window.ChapterBridge?.active')
        q1.evaluate('document.body.tabIndex=-1;document.body.focus({preventScroll:true})')
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.page.wait_for_timeout(400)
        self.page.mouse.move(80,450)
        for _ in range(24):
            if self.page.evaluate("document.querySelector('#chapter-dialog').open && document.querySelector('#chapter-dialog').dataset.chapter==='q3'"):
                break
            self.page.mouse.wheel(0,650)
            self.page.wait_for_timeout(260)
        self.page.wait_for_function("document.querySelector('#chapter-dialog').open && document.querySelector('#chapter-dialog').dataset.chapter==='q3' && document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.q3 = self.page.locator('#chapter-frame-q3').element_handle().content_frame()
        self.q3.wait_for_function("document.body.dataset.ready==='true' && window.q3ScrollFlow")
        self.assertEqual(self.q3.locator('#intro').get_attribute('data-stage'), 'window')
        self.assertFalse(self.q3.locator('#intro').is_hidden())
        self.page.wait_for_timeout(350)

    def wheel(self, delta):
        box = self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(box['x'] + box['width']*.25, box['y'] + box['height']*.65)
        self.page.mouse.wheel(0,delta)

    def test_01_normal_motion_shows_sun_and_moon_and_resumes_the_opening(self):
        self.open_from_film()
        self.wheel(450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening' && +getComputedStyle(document.querySelector('.sun')).opacity>.35")
        sun = self.q3.evaluate("({time:window.q3StoryFlow.getState().openingTime,sky:getComputedStyle(document.querySelector('.sky')).backgroundColor})")
        self.assertGreater(sun['time'], 1200)
        self.assertLess(sun['time'], 2800)
        self.page.screenshot(path=str(SHOTS/'q3-sun.png'))

        # Closing during the opening must pause, not silently jump to question.
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.q3.wait_for_function('!window.ChapterBridge.active')
        paused = self.q3.evaluate('window.q3StoryFlow.getState().openingTime')
        self.page.wait_for_timeout(350)
        self.assertEqual(self.q3.evaluate('window.q3StoryFlow.getState().openingTime'), paused)
        self.assertEqual(self.q3.locator('#intro').get_attribute('data-stage'), 'opening')
        self.page.locator('header [data-open-chapter="q3"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening' && +getComputedStyle(document.querySelector('.moon')).opacity>.35")
        moon = self.q3.evaluate("({time:window.q3StoryFlow.getState().openingTime,sky:getComputedStyle(document.querySelector('.sky')).backgroundColor})")
        self.assertGreater(moon['time'], 2800)
        self.assertLess(moon['time'], 4400)
        self.assertNotEqual(sun['sky'], moon['sky'])
        self.page.screenshot(path=str(SHOTS/'q3-moon.png'))
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.assertGreater(self.q3.locator('.question').evaluate('n=>+getComputedStyle(n).opacity'), .99)
        self.assertTrue(self.q3.locator('#analysis').evaluate('n=>n.inert'))
        self.page.screenshot(path=str(SHOTS/'q3-question.png'))
        self.wheel(450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.assertFalse(self.q3.locator('#analysis').evaluate('n=>n.inert'))
        self.assertEqual(self.q3.locator('#area .duration-area').count(),4)

    def test_02_reduced_motion_keeps_window_question_and_reverse_scroll_stops(self):
        self.open_from_film(reduced=True)
        self.wheel(450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.assertEqual(self.q3.locator('.sun').evaluate('n=>+getComputedStyle(n).opacity'),0)
        self.assertEqual(self.q3.locator('.moon').evaluate('n=>+getComputedStyle(n).opacity'),0)
        self.page.wait_for_timeout(260)
        self.wheel(-450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='window'")
        self.assertTrue(self.page.locator('#chapter-dialog').evaluate('n=>n.open'))
        self.assertEqual(self.q3.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'),1)
        self.page.wait_for_timeout(260)
        self.wheel(-450)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")


if __name__ == '__main__':
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(OpeningScrollTests))
    print(json.dumps({'tests':result.testsRun, 'failures':len(result.failures), 'errors':len(result.errors), 'screenshots':str(SHOTS)}))
    raise SystemExit(not result.wasSuccessful())
