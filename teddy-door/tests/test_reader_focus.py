#!/usr/bin/env python3
"""Keyboard and background isolation for the fixed, cached chapter reader.

Serve the repository with static_server.py and set READER_FOCUS_URL as needed.
These checks exercise real Tab/Escape events, including Q3's nested document.
"""
import os
import unittest

from playwright.sync_api import sync_playwright


BASE = os.environ.get('READER_FOCUS_URL', 'http://127.0.0.1:8768/teddy-door/')


class ReaderFocusTests(unittest.TestCase):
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
        self.context = self.browser.new_context(
            viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce')
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='static'")

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def open_reader(self, chapter):
        self.page.locator(f'[data-open-chapter="{chapter}"]').click()
        self.page.wait_for_function("""chapter => {
          const reader=document.querySelector('#chapter-dialog');
          const frame=document.querySelector('#chapter-frame-'+chapter);
          return reader.open && reader.dataset.chapter===chapter &&
            reader.dataset.transition==='ready' && frame.dataset.ready==='true' && !frame.inert;
        }""", arg=chapter)
        return self.page.locator(f'#chapter-frame-{chapter}').element_handle().content_frame()

    def assert_header_focus(self):
        self.page.wait_for_function("document.activeElement===document.querySelector('#close-chapter')")

    def test_01_nonmodal_overlay_isolates_background_and_preserves_cache(self):
        # Preserve an independently inert background section when the reader closes.
        self.page.evaluate("document.querySelector('.journey-ending').inert=true")
        frame = self.open_reader('q2')
        frame.wait_for_function("document.body.dataset.story==='1'")
        self.assertTrue(self.page.evaluate("""() => {
          const reader=document.querySelector('#chapter-dialog');
          return !reader.matches(':modal') && reader.getAttribute('aria-modal')==='true' &&
            document.querySelector('#journey').inert && document.querySelector('.journey-ending').inert;
        }"""))
        frame.evaluate("window.__focusTestCache='preserved'")
        self.page.locator('#close-chapter').focus()
        self.page.evaluate("document.querySelector('#restart').focus()")
        self.assert_header_focus()
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertTrue(self.page.evaluate("""() => !document.querySelector('#journey').inert &&
          document.querySelector('.journey-ending').inert &&
          document.activeElement.matches('[data-open-chapter=q2]')"""))
        frame = self.open_reader('q2')
        self.assertEqual(frame.evaluate('window.__focusTestCache'), 'preserved')
        # Ordinary input controls retain their keyboard behavior.
        before = frame.locator('#tNow').inner_text()
        frame.locator('#nextYear').focus()
        self.page.keyboard.press('Enter')
        frame.wait_for_function("before => document.querySelector('#tNow').textContent.trim()!==before", arg=before)
        frame.locator('#cmaSel').focus()
        self.page.keyboard.press('Tab')
        self.assert_header_focus()

    def test_02_q1_dynamic_last_control_and_middle_tabs(self):
        frame = self.open_reader('q1')
        summary = frame.locator('.report-sources summary')
        self.page.locator('#close-chapter').focus()
        self.page.keyboard.press('Shift+Tab')
        frame.wait_for_function("document.activeElement===document.querySelector('.report-sources summary')")
        self.page.keyboard.press('Tab')
        self.assert_header_focus()
        # Native traversal into the document and between its navigation links.
        self.page.keyboard.press('Tab')
        frame.wait_for_function("document.activeElement.matches('.back-to-room')")
        self.page.keyboard.press('Tab')
        frame.wait_for_function("document.activeElement===document.querySelector('nav a')")
        self.page.keyboard.press('Tab')
        frame.wait_for_function("document.activeElement===document.querySelectorAll('nav a')[1]")
        summary.focus()
        self.page.keyboard.press('Enter')
        self.assertTrue(summary.evaluate('node=>node.parentElement.open'))
        self.page.locator('#close-chapter').focus()
        self.page.keyboard.press('Shift+Tab')
        frame.wait_for_function("document.activeElement===document.querySelector('.report-sources details a')")
        self.page.keyboard.press('Tab')
        self.assert_header_focus()

    def test_03_nested_q3_controls_wrap_and_escape(self):
        frame = self.open_reader('q3')
        frame.locator('#skip').click()
        frame.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        frame.wait_for_function("!document.querySelector('#explore-regions').disabled")
        frame.locator('#explore-regions').click()
        frame.wait_for_function("!document.querySelector('#regional-chapter').inert")
        regions = frame.locator('#regional-frame').element_handle().content_frame()
        regions.wait_for_function("document.body.dataset.ready==='1'")
        regions.locator('#next-scene').focus()
        self.page.keyboard.press('Tab')
        self.assert_header_focus()
        self.page.keyboard.press('Shift+Tab')
        regions.wait_for_function("document.activeElement===document.querySelector('#next-scene')")
        # Middle controls still use native Tab, and SVG controls keep Enter.
        first = regions.locator('#periodSeg button').nth(0)
        second = regions.locator('#periodSeg button').nth(1)
        first.focus()
        self.page.keyboard.press('Tab')
        self.assertTrue(second.evaluate('node=>node===document.activeElement'))
        block = regions.locator('#f2map g.blk[data-code="535"]')
        block.focus()
        self.page.keyboard.press('Enter')
        self.assertEqual(block.get_attribute('aria-pressed'), 'true')
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertTrue(self.page.evaluate("document.activeElement.matches('[data-open-chapter=q3]')"))

    def test_04_loading_frame_cannot_take_focus_after_reader_closes(self):
        waiting = []
        self.page.route('**/q1/?embedded=1', lambda route: waiting.append(route))
        self.page.locator('[data-open-chapter="q1"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').open")
        self.page.locator('#close-chapter').focus()
        self.page.keyboard.press('Tab')
        self.assert_header_focus()
        self.page.keyboard.press('Shift+Tab')
        self.assert_header_focus()
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(len(waiting), 1)
        waiting[0].continue_()
        self.page.wait_for_function("document.querySelector('#chapter-frame-q1').dataset.ready==='true'")
        self.assertTrue(self.page.evaluate("""() => {
          const reader=document.querySelector('#chapter-dialog'),frame=document.querySelector('#chapter-frame-q1');
          return !reader.open && frame.inert && frame.dataset.active==='false' &&
            !document.querySelector('#journey').inert &&
            document.activeElement.matches('[data-open-chapter=q1]');
        }"""))


if __name__ == '__main__':
    unittest.main(verbosity=2)
