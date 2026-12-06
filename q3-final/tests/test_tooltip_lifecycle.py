#!/usr/bin/env python3
"""A Q3 duration readout must not travel with a scrolling/changing scene.

Serve the repository root, then set Q3_TOOLTIP_URL to its /q3-final/ URL.
Uses real pointer/wheel input, with the pointer held still during navigation.
"""
import os
import unittest
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q3_TOOLTIP_URL', 'http://127.0.0.1:8768/q3-final/')


class TooltipLifecycleTests(unittest.TestCase):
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
        self.context = self.browser.new_context(viewport={'width': 1280, 'height': 600})
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def open_charts(self, height=600):
        self.page.set_viewport_size({'width': 1280, 'height': height})
        self.page.goto(BASE)
        self.page.wait_for_function('window.q3ScrollFlow?.getState().ready')
        self.page.locator('#skip').click()
        self.page.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.page.wait_for_timeout(220)

    def inspect(self, fraction=.58):
        box = self.page.locator('#area [role=slider]').bounding_box()
        self.page.mouse.move(box['x'] + box['width'] * fraction,
                             box['y'] + box['height'] * .4)
        self.page.locator('#readout').wait_for(state='visible')
        self.assertIn('All OW cases', self.page.locator('#readout').inner_text())

    def assert_dismissed(self):
        self.page.locator('#readout').wait_for(state='hidden', timeout=700)

    def test_01_native_scroll_dismisses_without_pointerleave_and_allows_new_inspection(self):
        self.open_charts()
        self.inspect()
        self.page.mouse.wheel(0, 80)
        self.page.wait_for_function('scrollY>20')
        self.assert_dismissed()
        # The same chart remains beneath the stationary pointer. It must not
        # recreate a stale readout when the browser updates hit testing.
        self.page.wait_for_timeout(300)
        self.assertFalse(self.page.locator('#readout').is_visible())
        self.assertEqual(self.page.evaluate('document.body.dataset.q3View'), 'charts')
        self.inspect(.62)
        slider = self.page.locator('#area [role=slider]')
        slider.focus()
        previous = int(slider.get_attribute('aria-valuenow'))
        self.page.keyboard.press('ArrowLeft')
        self.assertEqual(int(slider.get_attribute('aria-valuenow')), previous - 1)
        self.assertTrue(self.page.locator('#readout').is_visible(),
                        'Fresh keyboard inspection still reveals exact quarterly values')
        self.page.keyboard.press('Home')
        self.assertEqual(self.page.locator('#readout strong').inner_text(), '2003 Q1')
        self.assertIn('195,918', self.page.locator('#readout .total').inner_text())
        self.assertIn('64,379 (32.9%)', self.page.locator('#readout').inner_text())
        self.page.keyboard.press('PageDown')
        self.assert_dismissed()

    def test_02_redrawn_chart_dismisses_the_previous_readout(self):
        self.open_charts()
        self.inspect()
        self.page.set_viewport_size({'width': 1180, 'height': 600})
        self.assert_dismissed()
        self.page.wait_for_timeout(220)
        self.inspect(.62)
        # Invoke the public measure control without moving the mouse away;
        # otherwise pointerleave would mask the redraw lifecycle regression.
        self.page.locator('[data-mode=share]').dispatch_event('click')
        self.page.wait_for_function("document.querySelector('#area-title').textContent==='Share of OW cases by duration'")
        self.assert_dismissed()
        self.page.wait_for_timeout(1050)
        self.inspect(.66)

    def test_03_wheel_to_regions_keeps_readout_hidden_through_transition_and_return(self):
        self.open_charts(height=900)
        self.assertEqual(self.page.evaluate('document.documentElement.scrollHeight-innerHeight'), 0)
        self.inspect()
        self.page.mouse.wheel(0, 100)
        self.page.wait_for_function("document.body.dataset.q3View==='moving'")
        self.assert_dismissed()
        # Normal motion is deliberate: a hidden chart must not reactivate its
        # tooltip while its copied bands animate towards the regional map.
        self.page.wait_for_timeout(350)
        self.assertFalse(self.page.locator('#readout').is_visible())
        self.page.wait_for_function("document.body.dataset.q3View==='regions'")
        self.assertFalse(self.page.locator('#readout').is_visible())
        self.page.locator('#back-to-time').click()
        self.page.wait_for_function("document.body.dataset.q3View==='charts'")
        self.assert_dismissed()
        self.page.wait_for_timeout(250)
        self.inspect(.62)

    def test_04_cached_reader_does_not_restore_an_open_tooltip(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.page.goto(urljoin(BASE, '../teddy-door/'))
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='static'")
        self.page.locator('header [data-open-chapter=q3]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        q3 = self.page.locator('#chapter-frame-q3').element_handle().content_frame()
        q3.wait_for_function('window.q3ScrollFlow?.getState().ready && ChapterBridge.active')
        q3.locator('#skip').click()
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.page.wait_for_timeout(220)
        slider = q3.locator('#area [role=slider]')
        box = slider.bounding_box()
        self.page.mouse.move(box['x'] + box['width'] * .6, box['y'] + box['height'] * .4)
        q3.locator('#readout').wait_for(state='visible')
        slider.focus()
        self.page.keyboard.press('Home')
        self.assertEqual(q3.locator('#readout strong').inner_text(), '2003 Q1')
        # Escape closes without moving the pointer away from the SVG.
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        q3.wait_for_function('!ChapterBridge.active')
        self.assertTrue(q3.locator('#readout').get_attribute('hidden') is not None)
        self.page.locator('header [data-open-chapter=q3]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        q3.wait_for_function('ChapterBridge.active')
        self.assertEqual(q3.locator('#intro').get_attribute('data-stage'), 'charts')
        self.assertEqual(q3.locator('#area [role=slider]').get_attribute('aria-valuenow'), '0')
        self.assertFalse(q3.locator('#readout').is_visible())
        slider = q3.locator('#area [role=slider]')
        slider.focus()
        self.page.keyboard.press('ArrowRight')
        q3.locator('#readout').wait_for(state='visible')
        self.assertEqual(q3.locator('#readout strong').inner_text(), '2003 Q2')


if __name__ == '__main__':
    unittest.main(verbosity=2)
