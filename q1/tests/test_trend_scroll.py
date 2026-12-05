#!/usr/bin/env python3
"""Figure 1's date follows real scrolling, with keyboard access to every quarter.

Serve the complete repository and set Q1_TREND_URL to its /teddy-door/ route.
The header shortcut only establishes the reader; tested progression uses real
wheel input, without scripted scroll positions or selection API calls.
"""
import os
from pathlib import Path
import unittest

from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q1_TREND_URL', 'http://127.0.0.1:8768/teddy-door/')
SHOTS = Path(os.environ.get('Q1_TREND_SCREENSHOTS', '/tmp/q1-trend-scroll-qa'))
EXPECTED = {
    '2019 Q4': ('0.0%', '0.0%', '5.4%'),
    '2021 Q3': ('−24.0%', '−1.7%', '7.7%'),
    '2025 Q4': ('+22.8%', '−0.2%', '7.6%'),
}


class TrendScrollTests(unittest.TestCase):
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
        self.context = self.browser.new_context()
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def open_q1(self, width, height):
        self.page.set_viewport_size({'width': width, 'height': height})
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        self.page.locator('header [data-open-chapter=q1]').click()
        self.page.wait_for_function("""()=>{
          const dialog=document.querySelector('#chapter-dialog'), frame=document.querySelector('#chapter-frame-q1');
          return dialog.open&&dialog.dataset.chapter==='q1'&&dialog.dataset.transition==='ready'
            &&frame.dataset.ready==='true'&&!frame.inert;
        }""")
        self.q1 = self.page.locator('#chapter-frame-q1').element_handle().content_frame()
        self.q1.wait_for_function("document.querySelector('#q1-comparison').dataset.ready==='true' && ChapterBridge.active")
        self.assertEqual(self.q1.locator('#q1-comparison input, #q1-comparison select, #q1-comparison .time-control').count(), 0)
        self.assertEqual(self.q1.locator('#trend-date').count(), 1)
        self.assertGreaterEqual(self.q1.locator('#trend-date').evaluate('n=>parseFloat(getComputedStyle(n).fontSize)'),
                                28 if width <= 800 else 32)
        self.assertFalse(self.q1.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
        self.film = self.page.evaluate('({top:scrollY,time:document.querySelector("video").currentTime})')
        box = self.page.locator('#chapter-frame-q1').bounding_box()
        self.page.mouse.move(box['x'] + box['width'] * .15, box['y'] + box['height'] * .65)

    def state(self):
        return self.q1.evaluate("""()=>{
          const date=document.querySelector('#trend-date'), r=date.getBoundingClientRect();
          return {quarter:date.textContent.trim(),top:r.top,bottom:r.bottom,height:innerHeight,scroll:scrollY};
        }""")

    def wheel_to(self, quarter, direction=1):
        for _ in range(140):
            state = self.state()
            if state['quarter'] == quarter and state['top'] >= 0 and state['bottom'] <= state['height']:
                self.assert_synchronized(quarter)
                return state
            self.page.mouse.wheel(0, direction * 55)
            self.page.wait_for_timeout(70)
        self.fail(f'Date did not visibly reach {quarter} using wheel direction {direction}: {self.state()}')

    def assert_synchronized(self, quarter):
        self.assertEqual(self.q1.locator('#trend-date').inner_text().strip(), quarter)
        self.assertEqual(self.q1.locator('#q1-comparison').get_attribute('data-selected-quarter'), quarter)
        for chart in ['#trend-chart', '#pressure-chart']:
            self.assertEqual(self.q1.locator(chart).get_attribute('data-selected-quarter'), quarter)
            self.assertEqual(self.q1.locator(chart).get_attribute('data-row-count'), '36')
        self.assertEqual(self.q1.locator('#trend-chart .selected-index-point').count(), 2)
        for point in self.q1.locator('#trend-chart .selected-index-point, #pressure-chart .selected-unemployment-point').all():
            self.assertEqual(point.get_attribute('data-quarter'), quarter)
        if quarter in EXPECTED:
            for selector, expected in zip(['#ow-index-change', '#odsp-index-change', '#pressure-value'], EXPECTED[quarter]):
                self.assertEqual(self.q1.locator(selector).inner_text().strip(), expected)

    def scroll_story(self, width, height):
        self.open_q1(width, height)
        positions = [self.wheel_to(quarter)['scroll'] for quarter in EXPECTED]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(len(set(positions)), 3, 'Each reading beat is reached at a distinct scroll position')
        self.page.screenshot(path=str(SHOTS / f'trend-latest-{width}x{height}.png'))
        self.wheel_to('2021 Q3', -1)
        self.wheel_to('2019 Q4', -1)
        self.page.screenshot(path=str(SHOTS / f'trend-baseline-{width}x{height}.png'))
        self.assertFalse(self.q1.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
        self.assertAlmostEqual(self.page.evaluate('scrollY'), self.film['top'], delta=1)
        self.assertAlmostEqual(self.page.locator('video').evaluate('v=>v.currentTime'), self.film['time'], delta=.001)

    def test_01_wide_three_beats_follow_forward_and_reverse_scroll(self):
        self.scroll_story(1440, 1000)

    def test_02_short_viewport_keeps_date_changes_visible(self):
        self.scroll_story(1440, 650)

    def test_03_narrow_viewport_keeps_date_changes_visible(self):
        self.scroll_story(390, 844)

    def test_04_both_charts_keep_exact_quarter_keyboard_and_pointer_access(self):
        self.open_q1(1440, 1000)
        chart = self.q1.locator('#trend-chart')
        chart.scroll_into_view_if_needed()
        chart.press('Home')
        self.assert_synchronized('2017 Q1')
        chart.press('ArrowLeft')
        self.assert_synchronized('2017 Q1')
        for _ in range(13):
            chart.press('ArrowRight')
        self.assert_synchronized('2020 Q2')
        self.assertEqual(self.q1.locator('#pressure-value').inner_text(), '13.0%')
        self.assertTrue(chart.evaluate('n=>n===document.activeElement'), 'Redrawing must preserve chart keyboard focus')

        pressure = self.q1.locator('#pressure-chart')
        pressure.press('End')
        self.assert_synchronized('2025 Q4')
        pressure.press('ArrowRight')
        self.assert_synchronized('2025 Q4')
        pressure.press('ArrowLeft')
        self.assert_synchronized('2025 Q3')
        self.assertTrue(pressure.evaluate('n=>n===document.activeElement'))

        # A genuine pointer click still inspects an arbitrary quarter.
        box = pressure.bounding_box()
        left, right = (36, 52) if box['width'] < 480 else (48, 64)
        self.page.mouse.click(box['x'] + left + (box['width'] - left - right) * 13 / 35,
                              box['y'] + 25)
        self.q1.wait_for_function("document.querySelector('#trend-date').textContent.trim()==='2020 Q2'")
        self.assert_synchronized('2020 Q2')


if __name__ == '__main__':
    unittest.main(verbosity=2)
