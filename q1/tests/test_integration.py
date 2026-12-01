#!/usr/bin/env python3
"""Browser acceptance checks for Q1 inside the scroll-controlled Blender film.

Start ``python3 static_server.py 8768`` at the repository root, then run this
file. Override Q1_INTEGRATION_URL, CHROMIUM_PATH or Q1_INTEGRATION_SCREENSHOTS
as needed. Uses Python Playwright and Chromium; all requests must stay local.
"""
import json
import os
from pathlib import Path
import re
import unittest
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright


BASE = os.environ.get('Q1_INTEGRATION_URL', 'http://127.0.0.1:8768/teddy-door/')
CHROMIUM = os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
SHOTS = Path(os.environ.get('Q1_INTEGRATION_SCREENSHOTS', '/tmp/q1-integration-qa'))
LAST_FRAME = 14.96
PORTRAIT_TIME = 7.8
FILM_CHAPTERS = [
    (0,'Living room'), (1.68,'Approaching map'), (3,'Tabletop map'),
    (5.4,'Back in room'), (6.4,'Approaching portrait'),
    (7.8,'Family portrait'), (10.4,'Back in room'),
    (11.68,'Approaching window'), (14.96,'Window'),
]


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

    def seek(self, seconds, reduced=False, wait=True):
        self.page.evaluate("""p=>{
          const journey=document.querySelector('#journey'),stage=document.querySelector('#stage');
          scrollTo({top:journey.offsetTop+p*(journey.offsetHeight-stage.offsetHeight),behavior:'instant'});
        }""", seconds/LAST_FRAME)
        if not reduced and wait:
            self.at_time(seconds)

    def q1(self, selector='header [data-open-q1]', automatic=False):
        if not automatic:
            self.page.locator(selector).click()
        self.page.wait_for_function("document.querySelector('#q1-dialog').open")
        self.page.wait_for_function("document.querySelector('#q1-dialog').dataset.transition==='ready'")
        self.text(self.page,'#chapter','Family portrait')
        if self.page.locator('#stage').get_attribute('data-media-state')=='static':
            self.assertTrue(self.page.locator('#story-still').is_visible())
            self.assertTrue(self.page.locator('#story-still').evaluate(
                "n=>n.src.endsWith('/toronto-portrait.jpg')&&n.complete&&n.naturalWidth>0"))
        else:
            self.at_time(PORTRAIT_TIME)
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

    def english_ui(self, frame, label):
        """Audit rendered copy and accessible names, including SVG descriptions."""
        evidence=frame.evaluate("""()=>({
          lang:document.documentElement.lang,
          strings:[{kind:'document title',text:document.title},{kind:'page text',text:document.body.innerText},
            ...[...document.querySelectorAll('[aria-label],[aria-description],[aria-valuetext],[aria-roledescription],[title],[alt],[placeholder]')]
              .flatMap(n=>['aria-label','aria-description','aria-valuetext','aria-roledescription','title','alt','placeholder']
                .filter(key=>n.hasAttribute(key)).map(key=>({kind:n.tagName+' '+key,text:n.getAttribute(key)}))),
            ...[...document.querySelectorAll('svg text,svg title,svg desc')]
              .map(n=>({kind:'SVG '+n.tagName,text:n.textContent}))]
        })""")
        self.assertTrue(evidence['lang'].lower().startswith('en'),label+' language metadata')
        leftovers=[item for item in evidence['strings'] if re.search(r'[\u3400-\u9fff\uf900-\ufaff]',item['text'])]
        self.assertEqual(leftovers,[],label+' untranslated text')

    def test_01_portrait_opens_automatically_and_close_continue_rearm_loop(self):
        self.open()
        self.assertFalse(self.page.locator('#q1-dialog').evaluate('n=>n.open'))
        for seconds,chapter in [(3,'Tabletop map'),(6.4,'Approaching portrait'),(7.4,'Family portrait')]:
            self.seek(seconds)
            self.text(self.page,'#chapter',chapter)
            self.assertFalse(self.page.locator('#q1-dialog').evaluate('n=>n.open'))
        # A fast gesture that crosses the focus point must still present the
        # portrait before revealing Q1, rather than opening over the window.
        self.page.evaluate("""()=>{
          const dialog=document.querySelector('#q1-dialog');
          const video=document.querySelector('video');
          window.__qaPresentedTime=null;
          const presented=(_,metadata)=>{window.__qaPresentedTime=metadata.mediaTime;video.requestVideoFrameCallback(presented);};
          video.requestVideoFrameCallback(presented);
          window.__qaOpenFrames=[];
          new MutationObserver(()=>{
            if(!dialog.open)return;
            window.__qaOpenFrames.push({time:video.currentTime,presented:window.__qaPresentedTime,seeking:video.seeking,ready:video.readyState});
          }).observe(dialog,{attributes:true,attributeFilter:['open']});
        }""")
        self.seek(LAST_FRAME,wait=False)
        frame=self.q1(automatic=True)
        opened=self.page.evaluate('window.__qaOpenFrames[0]')
        self.assertIsNotNone(opened)
        self.assertAlmostEqual(opened['time'],PORTRAIT_TIME,delta=.045)
        self.assertIsNotNone(opened['presented'])
        self.assertAlmostEqual(opened['presented'],PORTRAIT_TIME,delta=.045)
        self.assertFalse(opened['seeking'])
        self.assertGreaterEqual(opened['ready'],2)
        self.assertEqual(frame.locator('iframe').count(),0)
        self.assertGreater(frame.locator('#trend-chart path').count(),1)
        self.assertEqual(frame.locator('#story-viz .story-dot').count(),64)
        self.assertEqual(frame.locator('#adequacy-chart .chart-income-bar').count(),2)
        self.close_escape(frame)
        self.at_time(PORTRAIT_TIME)
        self.assertFalse(self.page.evaluate("document.querySelector('#q1-dialog').contains(document.activeElement)"))
        self.seek(8.2)
        self.assertFalse(self.page.locator('#q1-dialog').evaluate('n=>n.open'))
        self.seek(LAST_FRAME)
        self.text(self.page,'#chapter','Window')
        self.seek(5.4)
        self.text(self.page,'#chapter','Back in room')
        self.seek(8.0,wait=False)
        self.q1(automatic=True)
        self.page.locator('#close-q1').click()
        self.page.wait_for_function("!document.querySelector('#q1-dialog').open")
        self.at_time(PORTRAIT_TIME)

    def test_02_inner_scroll_isolated_and_reopen_retains_year_and_position(self):
        self.open()
        self.seek(8.0,wait=False)
        frame = self.q1(automatic=True)
        before = self.film_position()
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
        self.assertTrue(self.page.evaluate("document.activeElement.matches('header [data-open-q1]')"))

    def test_03_resize_inside_dialog_preserves_film_then_continues(self):
        self.open()
        self.seek(8.0,wait=False)
        frame = self.q1(automatic=True)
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
        self.page.wait_for_function("document.querySelector('#chapter').textContent==='Window'")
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
        self.english_ui(self.page,'Standalone opening')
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
        self.english_ui(self.page,'Standalone after all three interactions')
        self.page.screenshot(path=str(SHOTS/'standalone-offline-2020.png'),animations='disabled')
        self.assertEqual(self.page.locator('a[href="../teddy-door/"]').count(),0)
        self.page.locator('.back-to-opening').last.click()
        self.page.wait_for_function("location.hash==='#q1-title'")
        self.assertEqual(self.requests,[url], 'Interactions must not fetch runtime resources')

    def test_07_english_copy_accessibility_and_focus_slider_stays_in_place(self):
        self.page.set_viewport_size({'width':390,'height':844})
        self.open(reduced=True)
        for seconds,chapter in FILM_CHAPTERS:
            self.seek(8.0 if seconds==PORTRAIT_TIME else seconds,reduced=True)
            self.text(self.page,'#chapter',chapter)
            self.english_ui(self.page,'Film '+chapter)
            if seconds==PORTRAIT_TIME:
                self.close_escape(self.q1(automatic=True))
        frame=self.q1()
        for quarter in ['2020 Q2','2021 Q3','2025 Q4']:
            frame.locator('#trend-quarter').select_option(quarter)
            self.english_ui(frame,'Trend '+quarter)
        for phase in range(7):
            frame.locator(f'#q1-tree-story .phase-nav button[data-phase="{phase}"]').click()
            frame.wait_for_function('p=>Number(document.querySelector("#story-viz").dataset.progress)===p',arg=phase)
            self.english_ui(frame,f'Tree stage {phase}')
        for year in [2024,2020]:
            frame.locator(f'#q1-adequacy button[data-year="{year}"]').click()
            self.english_ui(frame,f'Annual scenario {year}')
        for detail in frame.locator('details').all():
            if detail.get_attribute('open') is None:
                detail.locator('summary').click()
        self.english_ui(frame,'Expanded data tables and source notes')
        self.page.emulate_media(reduced_motion='no-preference')
        for width,height in [(390,844),(320,740)]:
            self.page.set_viewport_size({'width':width,'height':height})
            frame.locator('#q1-tree-story .phase-nav button[data-phase="4"]').click()
            frame.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===4')
            slider=frame.locator('#story-progress')
            slider.scroll_into_view_if_needed()
            start_y=slider.evaluate('n=>n.getBoundingClientRect().top+scrollY')
            start_view_y=slider.bounding_box()['y']
            for progress in [4.125,4.375,4.625,4.875,5]:
                bounds=slider.bounding_box()
                current=float(slider.input_value())
                self.page.mouse.move(bounds['x']+8+(bounds['width']-16)*(current/6),bounds['y']+bounds['height']/2)
                self.page.mouse.down()
                self.page.mouse.move(bounds['x']+8+(bounds['width']-16)*(progress/6),bounds['y']+bounds['height']/2)
                self.page.mouse.up()
                frame.wait_for_function('p=>Math.abs(Number(document.querySelector("#story-viz").dataset.progress)-p)<.04',arg=progress)
                self.assertAlmostEqual(slider.evaluate('n=>n.getBoundingClientRect().top+scrollY'),start_y,delta=1,
                                       msg=f'{width}px focus text must not move the slider')
                self.assertAlmostEqual(slider.bounding_box()['y'],start_view_y,delta=1,
                                       msg=f'{width}px focus text must not move the reader viewport')
                self.english_ui(frame,f'{width}px focus {progress}')
                self.no_overflow(frame,f'{width}px focus {progress}')
            self.page.screenshot(path=str(SHOTS/f'english-focus-{width}.png'),animations='disabled')


if __name__ == '__main__':
    result=unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(IntegrationTests))
    print(json.dumps({'tests':result.testsRun,
                      'passed':result.testsRun-len(result.errors)-len(result.failures),
                      'failures':len(result.failures),'errors':len(result.errors),
                      'screenshots':str(SHOTS)},ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
