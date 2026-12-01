#!/usr/bin/env python3
"""Browser acceptance checks for Q1 inside the scroll-controlled Blender film.

Start ``python3 static_server.py 8768`` at the repository root, then run this
file. Override Q1_INTEGRATION_URL, CHROMIUM_PATH or Q1_INTEGRATION_SCREENSHOTS
as needed. Uses Python Playwright and Chromium; all requests must stay local.
"""
import json
import os
from pathlib import Path
import unittest
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright


BASE = os.environ.get('Q1_INTEGRATION_URL', 'http://127.0.0.1:8768/teddy-door/')
CHROMIUM = os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
SHOTS = Path(os.environ.get('Q1_INTEGRATION_SCREENSHOTS', '/tmp/q1-integration-qa'))
LAST_FRAME = 14.96


class IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=CHROMIUM, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1440, 'height':1000})
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.errors, self.requests = [], []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))
        self.page.on('request', lambda request:self.requests.append(request.url))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')
        origin = urlparse(BASE).netloc
        external = [url for url in self.requests
                    if urlparse(url).scheme in ('http', 'https')
                    and urlparse(url).netloc != origin]
        self.assertEqual(external, [], 'Runtime resources must work offline')

    def open(self, reduced=False):
        if reduced:
            self.page.emulate_media(reduced_motion='reduce')
        response = self.page.goto(BASE, wait_until='load')
        self.assertEqual(response.status, 200)
        state = 'static' if reduced else 'ready'
        self.page.wait_for_function(
            "state=>document.querySelector('#stage').dataset.mediaState===state", arg=state)

    def film_position(self):
        return self.page.evaluate("""()=>{
          const journey=document.querySelector('#journey'),stage=document.querySelector('#stage');
          return {time:document.querySelector('video').currentTime,scroll:scrollY,
            progress:(scrollY-journey.offsetTop)/(journey.offsetHeight-stage.offsetHeight)};
        }""")

    def at_time(self, seconds):
        self.page.wait_for_function("""t=>{
          const v=document.querySelector('video');
          return v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-t)<.045
            &&document.querySelector('#stage').dataset.mediaState==='ready';
        }""", arg=seconds)

    def seek(self, seconds, reduced=False):
        self.page.evaluate("""p=>{
          const journey=document.querySelector('#journey'),stage=document.querySelector('#stage');
          scrollTo({top:journey.offsetTop+p*(journey.offsetHeight-stage.offsetHeight),behavior:'instant'});
        }""", seconds/LAST_FRAME)
        if not reduced:
            self.at_time(seconds)

    def q1(self, selector='header [data-open-q1]'):
        self.page.locator(selector).click()
        self.page.wait_for_function("document.querySelector('#q1-dialog').open")
        frame = self.page.locator('#q1-frame').content_frame
        frame.locator('#q1-tree-story[data-ready="true"]').wait_for()
        frame.locator('#q1-comparison[data-ready="true"]').wait_for()
        return self.page.locator('#q1-frame').element_handle().content_frame()

    def close_escape(self, frame):
        frame.evaluate("document.body.tabIndex=-1;document.body.focus({preventScroll:true})")
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#q1-dialog').open")

    def no_overflow(self, frame, label):
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'), label+' film')
        self.assertFalse(frame.evaluate('document.documentElement.scrollWidth>innerWidth+1'), label+' Q1')

    def text(self, frame, selector, expected):
        frame.wait_for_function(
            "([s,v])=>document.querySelector(s).textContent.trim()===v", arg=[selector,expected])

    def test_01_open_from_map_portrait_window_escape_returns_focus(self):
        self.open()
        for seconds, chapter in [(3,'桌面地图'), (7.8,'全家福'), (14.96,'窗户')]:
            self.seek(seconds)
            self.page.wait_for_function(
                "name=>document.querySelector('#chapter').textContent===name", arg=chapter)
            before = self.film_position()
            opener = '.q1-invitation [data-open-q1]' if chapter=='窗户' else 'header [data-open-q1]'
            frame = self.q1(opener)
            self.assertEqual(frame.locator('iframe').count(), 0)
            self.assertGreater(frame.locator('#trend-chart path').count(), 1)
            self.assertEqual(frame.locator('#story-viz .story-dot').count(), 64)
            self.assertEqual(frame.locator('#adequacy-chart .chart-income-bar').count(), 2)
            self.close_escape(frame)
            self.at_time(seconds)
            self.assertTrue(self.page.evaluate("selector=>document.activeElement.matches(selector)",opener))
            self.assertAlmostEqual(self.film_position()['progress'], before['progress'], delta=.001)

    def test_02_inner_scroll_isolated_and_reopen_retains_year_and_position(self):
        self.open()
        self.seek(7.8)
        before = self.film_position()
        frame = self.q1()
        frame.evaluate('window.__qaDocumentIdentity = {}')
        initial = frame.evaluate('scrollY')
        bounds = self.page.locator('#q1-frame').bounding_box()
        self.page.mouse.move(bounds['x'] + bounds['width']/2, bounds['y'] + bounds['height']/2)
        self.page.mouse.wheel(0, 700)
        frame.wait_for_function('start=>scrollY>start+100', arg=initial)
        self.at_time(7.8)
        self.assertAlmostEqual(self.film_position()['progress'], before['progress'], delta=.001)
        frame.locator('#q1-adequacy button[data-year="2020"]').click()
        frame.evaluate('scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"})')
        self.page.mouse.wheel(0, 1500)
        self.page.wait_for_timeout(100)
        bottom = frame.evaluate('scrollY')
        self.at_time(7.8)
        self.assertAlmostEqual(self.film_position()['progress'], before['progress'], delta=.001)
        self.close_escape(frame)
        frame = self.q1()
        self.assertTrue(frame.evaluate('Boolean(window.__qaDocumentIdentity)'))
        self.assertEqual(frame.locator('#q1-adequacy button[data-year="2020"]').get_attribute('aria-pressed'),'true')
        self.assertAlmostEqual(frame.evaluate('scrollY'), bottom, delta=2)
        self.at_time(7.8)
        self.page.screenshot(path=str(SHOTS/'desktop-q1-reopened.png'))
        self.close_escape(frame)

    def test_03_resize_inside_dialog_preserves_film_then_continues(self):
        self.open()
        self.seek(7.8)
        frame = self.q1()
        for width,height in [(390,844),(1024,768),(1440,1000)]:
            self.page.set_viewport_size({'width':width,'height':height})
            frame.wait_for_function('width=>innerWidth<=width', arg=width)
            self.page.wait_for_timeout(100)
            self.at_time(7.8)
            self.no_overflow(frame, f'{width} resized dialog')
        self.close_escape(frame)
        self.at_time(7.8)
        self.assertAlmostEqual(self.film_position()['progress'],7.8/LAST_FRAME,delta=.001)
        self.seek(14.96)
        self.seek(3)
        self.at_time(3)

    def test_04_three_figures_display_true_values_and_annual_change(self):
        self.page.set_viewport_size({'width':850,'height':1000})
        self.open()
        frame = self.q1()
        frame.locator('#trend-quarter').select_option('2021 Q3')
        self.text(frame,'#ow-index-change','−24.0%')
        self.text(frame,'#odsp-index-change','−1.7%')
        self.assertIn('22.3',frame.locator('#index-gap').inner_text())
        frame.locator('#trend-quarter').select_option('2020 Q2')
        self.text(frame,'#pressure-value','13.0%')
        for phase in [4,5,6]:
            frame.locator(f'#q1-tree-story .phase-nav button[data-phase="{phase}"]').click()
            frame.wait_for_function('p=>Math.abs(Number(document.querySelector("#story-viz").dataset.progress)-p)<.005',arg=phase)
        frame.locator('#selected-quarter').select_option('2021 Q3')
        self.text(frame,'#read-u','−2.8')
        self.text(frame,'#read-ow','−16.0%')
        self.text(frame,'#read-odsp','−1.9%')
        self.assertEqual(frame.locator('#q1-adequacy button[data-year="2024"]').get_attribute('aria-pressed'),'true')
        annual = frame.locator('#q1-adequacy')
        annual.scroll_into_view_if_needed()
        values = {}
        for year, threshold, ow, odsp in [(2024,29329,10455,17826),(2020,24722,10309,15655)]:
            annual.locator(f'button[data-year="{year}"]').click()
            content=annual.inner_text()
            for number in [threshold,ow,odsp]:self.assertIn(f'{number:,}',content)
            values[year]=[]
            for program,income in [('ow',ow),('odsp',odsp)]:
                bar=annual.locator(f'.chart-income-bar.chart-{program}')
                self.assertAlmostEqual(float(bar.get_attribute('data-ratio')),100*income/threshold,places=6)
                values[year].append(float(bar.get_attribute('height')))
        self.assertTrue(all(a>b for a,b in zip(values[2020],values[2024])))
        self.page.screenshot(path=str(SHOTS/'three-figures-annual-2020.png'))

    def test_05_responsive_reduced_motion_and_no_external_resources(self):
        self.open(reduced=True)
        frame=self.q1()
        self.assertFalse(any(urlparse(url).path.endswith('.mp4') for url in self.requests))
        for width,height in [(1440,1000),(1024,768),(390,844),(320,740)]:
            self.page.set_viewport_size({'width':width,'height':height})
            self.page.wait_for_timeout(100)
            for root in ['#q1-comparison','#q1-tree-story','#q1-adequacy']:
                frame.locator(root).scroll_into_view_if_needed()
                self.no_overflow(frame,f'{width} {root}')
            frame.locator('#q1-tree-story .phase-nav button[data-phase="4"]').click()
            frame.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===4')
            self.assertEqual(frame.locator('#story-viz .story-dot[data-visible="true"]').count(),64)
            frame.locator('#story-viz').scroll_into_view_if_needed()
            self.page.screenshot(path=str(SHOTS/f'dialog-{width}-radial.png'))
            frame.locator('#q1-adequacy button[data-year="2020"]').click()
            self.assertEqual(frame.locator('#q1-adequacy button[data-year="2020"]').get_attribute('aria-pressed'),'true')
        self.close_escape(frame)
        self.seek(14.96,reduced=True)
        self.page.wait_for_function("document.querySelector('#chapter').textContent==='窗户'")
        self.assertTrue(self.page.locator('#story-still').is_visible())

    def test_06_standalone_three_figures_work_offline_without_asset_requests(self):
        self.page.set_viewport_size({'width':850,'height':1000})
        url = urljoin(BASE, '../q1/standalone.html')
        response = self.page.goto(url,wait_until='load')
        self.assertEqual(response.status,200)
        for root in ['#q1-report','#q1-comparison','#q1-tree-story','#q1-adequacy']:
            self.page.locator(root+'[data-ready="true"]').wait_for()
        self.assertEqual(self.page.locator('script[src],link[rel="stylesheet"],iframe').count(),0)
        self.assertEqual(self.requests,[url])
        self.context.set_offline(True)

        self.page.locator('#trend-quarter').select_option('2021 Q3')
        self.text(self.page,'#ow-index-change','−24.0%')
        self.text(self.page,'#odsp-index-change','−1.7%')
        self.page.locator('#trend-quarter').select_option('2020 Q2')
        self.text(self.page,'#pressure-value','13.0%')

        self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'manual')
        slider = self.page.locator('#story-progress')
        slider.scroll_into_view_if_needed()
        bounds = slider.bounding_box()
        self.page.mouse.click(bounds['x']+8+(bounds['width']-16)*(3.5/6),bounds['y']+bounds['height']/2)
        self.page.wait_for_function("""()=>{
          const progress=Number(document.querySelector('#story-viz').dataset.progress);
          return progress>3.3&&progress<3.7&&!Number.isInteger(progress);
        }""")
        self.page.locator('#q1-tree-story .phase-nav button[data-phase="6"]').click()
        self.page.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===6')
        self.assertEqual(self.page.locator('#story-viz .story-dot[data-visible="true"]').count(),64)
        self.page.locator('#selected-quarter').select_option('2021 Q3')
        self.text(self.page,'#read-ow','−16.0%')
        self.text(self.page,'#read-odsp','−1.9%')

        self.page.locator('#q1-adequacy button[data-year="2020"]').click()
        self.text(self.page,'#benchmark-amount','$24,722')
        self.assertIn('$10,309',self.page.locator('#income-readout').inner_text())
        self.assertIn('$15,655',self.page.locator('#income-readout').inner_text())
        self.page.screenshot(path=str(SHOTS/'standalone-offline-2020.png'),animations='disabled')
        self.assertEqual(self.page.locator('a[href="../teddy-door/"]').count(),0)
        self.page.locator('.back-to-opening').last.click()
        self.page.wait_for_function("location.hash==='#q1-title'")
        self.assertEqual(self.requests,[url], 'Interactions must not fetch runtime resources')


if __name__ == '__main__':
    result=unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(IntegrationTests))
    print(json.dumps({'tests':result.testsRun,
                      'passed':result.testsRun-len(result.errors)-len(result.failures),
                      'failures':len(result.failures),'errors':len(result.errors),
                      'screenshots':str(SHOTS)},ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
