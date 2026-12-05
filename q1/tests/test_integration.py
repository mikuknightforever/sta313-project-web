#!/usr/bin/env python3
"""Browser acceptance checks for the unified Q2 → Q1 → Q3 film journey.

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
SHOTS = Path(os.environ.get('Q1_INTEGRATION_SCREENSHOTS', '/tmp/unified-journey-qa'))
LAST_FRAME = 14.96
PORTRAIT_TIME = 7.8
READER_FOCUS = {'q2':3.0, 'q1':PORTRAIT_TIME, 'q3':LAST_FRAME}
READER_SHOTS = {'q2':('Tabletop map','map'), 'q1':('Family portrait','portrait'), 'q3':('Window','window')}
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
        self.errors, self.requests, self.failed_responses = [], [], []
        self.allow_video_failure = False
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))
        self.page.on('request', lambda request:self.requests.append(request.url))
        self.page.on('response', lambda response:self.failed_responses.append((response.status,response.url))
                     if response.status>=400 else None)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')
        unexpected=[item for item in self.failed_responses
                    if not (self.allow_video_failure and urlparse(item[1]).path.endswith('.mp4'))]
        self.assertEqual(unexpected, [], 'Missing chapter assets or data')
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
            progress:(scrollY-journey.offsetTop)/(journey.offsetHeight-innerHeight)};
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
          scrollTo({top:journey.offsetTop+p*(journey.offsetHeight-innerHeight),behavior:'instant'});
        }""", seconds/LAST_FRAME)
        if not reduced and wait:
            self.at_time(seconds)

    def reader(self, chapter, automatic=False):
        if not automatic:
            self.page.locator(f'header [data-open-chapter="{chapter}"]').click()
        self.page.wait_for_function("""chapter=>{
          const dialog=document.querySelector('#chapter-dialog');
          return dialog.open&&dialog.dataset.chapter===chapter&&dialog.dataset.transition==='ready';
        }""",arg=chapter)
        self.page.locator(f'#chapter-frame-{chapter}[data-ready="true"]').wait_for()
        label,still=READER_SHOTS[chapter]
        self.text(self.page,'#chapter',label)
        state=self.page.locator('#stage').get_attribute('data-media-state')
        if state in ('static','error'):
            self.assertTrue(self.page.locator('#story-still').is_visible())
            self.assertTrue(self.page.locator('#story-still').evaluate(
                "(n,name)=>n.src.endsWith('/toronto-'+name+'.jpg')&&n.complete&&n.naturalWidth>0",still))
        else:
            self.at_time(READER_FOCUS[chapter])
        frame=self.page.locator(f'#chapter-frame-{chapter}').element_handle().content_frame()
        if chapter=='q1':
            for root in ['#q1-tree-story','#q1-comparison','#q1-adequacy']:
                frame.locator(root+'[data-ready="true"]').wait_for()
        elif chapter=='q2':
            frame.wait_for_function("document.body.dataset.ready==='1'")
        else:
            frame.wait_for_function("document.body.dataset.ready==='true'")
        return frame

    def q1(self, automatic=False):
        return self.reader('q1',automatic=automatic)

    def assert_closed(self):
        self.assertFalse(self.page.locator('#chapter-dialog').evaluate('n=>n.open'))

    def close_escape(self, frame):
        frame.evaluate("document.body.tabIndex=-1;document.body.focus({preventScroll:true})")
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")

    def no_overflow(self, frame, label):
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'), label+' film')
        self.assertFalse(frame.evaluate('document.documentElement.scrollWidth>innerWidth+1'), label+' Q1')

    def text(self, frame, selector, expected):
        frame.wait_for_function(
            "([s,v])=>document.querySelector(s).textContent.trim()===v", arg=[selector,expected])

    def select_trend_quarter(self, frame, quarter):
        """Read any exact quarter through the chart's real keyboard interface."""
        year, part = quarter.split(' Q')
        index = (int(year) - 2017) * 4 + int(part) - 1
        self.assertTrue(0 <= index <= 35)
        chart = frame.locator('#trend-chart')
        chart.scroll_into_view_if_needed()
        at_end = index > 17
        chart.press('End' if at_end else 'Home')
        for _ in range(35 - index if at_end else index):
            chart.press('ArrowLeft' if at_end else 'ArrowRight')
        self.text(frame, '#trend-date', quarter)
        self.assertEqual(chart.get_attribute('data-selected-quarter'), quarter)
        self.assertEqual(frame.locator('#pressure-chart').get_attribute('data-selected-quarter'), quarter)

    def phase_centered(self, frame, phase):
        frame.wait_for_function("""phase=>{
          const wheel=document.querySelector('#q1-tree-story .phase-wheel');
          const active=wheel.querySelector('button[aria-pressed="true"]');
          const a=active.getBoundingClientRect(),b=wheel.getBoundingClientRect();
          return active.dataset.phase===String(phase)
            &&Math.abs(a.top+a.height/2-b.top-b.height/2)<1;
        }""", arg=phase)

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

    def test_01_full_journey_fast_scroll_presents_each_focus_in_both_directions(self):
        self.open()
        self.assert_closed()
        self.page.evaluate("""()=>{
          const dialog=document.querySelector('#chapter-dialog'),video=document.querySelector('video');
          window.__qaPresentedTime=null;window.__qaOpenFrames=[];
          const presented=(_,m)=>{window.__qaPresentedTime=m.mediaTime;video.requestVideoFrameCallback(presented);};
          video.requestVideoFrameCallback(presented);
          new MutationObserver(()=>{if(dialog.open)window.__qaOpenFrames.push({
            chapter:dialog.dataset.chapter,time:video.currentTime,presented:window.__qaPresentedTime,
            seeking:video.seeking,ready:video.readyState
          });}).observe(dialog,{attributes:true,attributeFilter:['open']});
        }""")
        self.seek(1.68)
        self.assert_closed()
        for chapter in ['q2','q1','q3']:
            # A fast jump is intercepted at the first crossed chapter.
            self.seek(LAST_FRAME,wait=False)
            frame=self.reader(chapter,automatic=True)
            opened=self.page.evaluate('window.__qaOpenFrames.at(-1)')
            self.assertEqual(opened['chapter'],chapter)
            self.assertAlmostEqual(opened['time'],READER_FOCUS[chapter],delta=.045)
            self.assertIsNotNone(opened['presented'])
            self.assertAlmostEqual(opened['presented'],READER_FOCUS[chapter],delta=.045)
            self.assertFalse(opened['seeking'])
            self.assertGreaterEqual(opened['ready'],2)
            self.page.screenshot(path=str(SHOTS/f'journey-{chapter}.png'))
            self.close_escape(frame)
            self.at_time(READER_FOCUS[chapter])
            self.page.wait_for_timeout(100)
            self.assert_closed()
            if chapter=='q2':
                for t in [5.4,6.4,7.4]:self.seek(t);self.assert_closed()
            elif chapter=='q1':
                self.seek(8.2);self.assert_closed()
        self.assert_closed()
        # Reverse crossing immediately re-enters each cached chapter from its
        # end. The pure-wheel suite separately traverses all internal content.
        for chapter in ['q3','q1','q2']:
            self.seek(0,wait=False)
            frame=self.reader(chapter,automatic=True)
            opened=self.page.evaluate('window.__qaOpenFrames.at(-1)')
            self.assertEqual(opened['chapter'],chapter)
            self.assertAlmostEqual(opened['presented'],READER_FOCUS[chapter],delta=.045)
            self.assertFalse(opened['seeking'])
            if chapter in ('q1','q2'):
                frame.wait_for_function('Math.abs(scrollY-(document.documentElement.scrollHeight-innerHeight))<3')
            frame.evaluate('window.ChapterBridge.requestBoundary(-1)')
            self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
            self.at_time(READER_FOCUS[chapter])
            self.assertLess(self.film_position()['progress'],READER_FOCUS[chapter]/LAST_FRAME)
        self.seek(0)
        self.assert_closed()

    def test_02_inner_scroll_isolated_and_reopen_retains_year_and_position(self):
        self.open()
        frame = self.q1()
        before = self.film_position()
        frame.evaluate('window.__qaDocumentIdentity = {}')
        initial = frame.evaluate('scrollY')
        bounds = self.page.locator('#chapter-frame-q1').bounding_box()
        self.page.mouse.move(bounds['x'] + bounds['width']/2, bounds['y'] + bounds['height']/2)
        self.page.mouse.wheel(0, 700)
        frame.wait_for_function('start=>scrollY>start+100', arg=initial)
        self.at_time(7.8)
        self.assertAlmostEqual(self.film_position()['progress'], before['progress'], delta=.001)
        frame.locator('#q1-adequacy button[data-year="2020"]').click()
        # Scroll within the final screen; crossing the chapter bottom now
        # intentionally exits, and is covered by the continuous-wheel suite.
        frame.evaluate('scrollTo({top:document.documentElement.scrollHeight-innerHeight-400,behavior:"instant"})')
        self.page.mouse.wheel(0, 160)
        self.page.wait_for_timeout(350)
        self.assertTrue(self.page.locator('#chapter-dialog').evaluate('n=>n.open'))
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
        self.assertTrue(self.page.evaluate("document.activeElement.matches('header [data-open-chapter=q1]')"))

    def test_03_resize_inside_dialog_preserves_film_then_continues(self):
        self.open()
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
        self.seek(14.2)
        self.at_time(14.2)
        frame=self.reader('q2')
        self.close_escape(frame)
        self.at_time(3)

    def test_04_three_figures_display_true_values_and_annual_change(self):
        self.page.set_viewport_size({'width':850,'height':1000})
        self.open()
        frame = self.q1()
        self.select_trend_quarter(frame, '2021 Q3')
        self.text(frame,'#ow-index-change','−24.0%')
        self.text(frame,'#odsp-index-change','−1.7%')
        self.assertIn('22.3',frame.locator('#index-gap').inner_text())
        self.select_trend_quarter(frame, '2020 Q2')
        self.text(frame,'#pressure-value','13.0%')
        for phase in [4,5,6,7]:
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
        self.seek(14.96,reduced=True,wait=False)
        frame=self.reader('q3',automatic=True)
        self.close_escape(frame)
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

        self.select_trend_quarter(self.page, '2021 Q3')
        self.text(self.page,'#ow-index-change','−24.0%')
        self.text(self.page,'#odsp-index-change','−1.7%')
        self.select_trend_quarter(self.page, '2020 Q2')
        self.text(self.page,'#pressure-value','13.0%')

        self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'manual')
        self.assertEqual(self.page.locator('#q1-tree-story input[type="range"],.scrub-control').count(),0)
        nav = self.page.locator('#q1-tree-story .phase-nav')
        nav.locator('button[data-phase="3"]').click()
        self.page.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===3')
        self.phase_centered(self.page,3)
        nav.locator('button[data-phase="4"]').press('Enter')
        self.page.wait_for_function("""()=>{
          const progress=Number(document.querySelector('#story-viz').dataset.progress);
          return progress>3.3&&progress<3.7&&!Number.isInteger(progress);
        }""")
        self.page.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===4')
        self.phase_centered(self.page,4)
        nav.locator('button[data-phase="7"]').click()
        self.page.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===7')
        self.phase_centered(self.page,7)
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

    def test_07_english_copy_accessibility_and_stage_wheel_stays_centered(self):
        self.page.set_viewport_size({'width':390,'height':844})
        self.open(reduced=True)
        for seconds,chapter in FILM_CHAPTERS:
            target=min(LAST_FRAME,seconds+.08) if seconds in READER_FOCUS.values() else seconds
            self.seek(target,reduced=True)
            self.text(self.page,'#chapter',chapter)
            self.english_ui(self.page,'Film '+chapter)
            gate=next((name for name,time in READER_FOCUS.items() if seconds==time),None)
            if gate:
                self.close_escape(self.reader(gate,automatic=True))
        frame=self.q1()
        for quarter in ['2020 Q2','2021 Q3','2025 Q4']:
            self.select_trend_quarter(frame, quarter)
            self.english_ui(frame,'Trend '+quarter)
        for phase in range(8):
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
            wheel=frame.locator('#q1-tree-story .phase-wheel')
            wheel.scroll_into_view_if_needed()
            self.phase_centered(frame,4)
            start_scroll=frame.evaluate('scrollY')
            start_view_y=wheel.bounding_box()['y']
            for key,phase in [('ArrowDown',5),('ArrowDown',6),('ArrowDown',7),('ArrowUp',6),('ArrowUp',5),('ArrowUp',4)]:
                wheel.locator('button[aria-pressed="true"]').press(key)
                if phase==5 and key=='ArrowDown':
                    frame.wait_for_function("""()=>{
                      const p=Number(document.querySelector('#story-viz').dataset.progress);
                      return p>4&&p<5;
                    }""")
                frame.wait_for_function('p=>Number(document.querySelector("#story-viz").dataset.progress)===p',arg=phase)
                self.phase_centered(frame,phase)
                self.assertAlmostEqual(frame.evaluate('scrollY'),start_scroll,delta=1,
                                       msg=f'{width}px stage navigation must not move the reader viewport')
                self.assertAlmostEqual(wheel.bounding_box()['y'],start_view_y,delta=1,
                                       msg=f'{width}px focus text must not move the stage wheel')
                self.english_ui(frame,f'{width}px phase {phase}')
                self.no_overflow(frame,f'{width}px phase {phase}')
            self.page.screenshot(path=str(SHOTS/f'english-focus-{width}.png'),animations='disabled')

    def test_08_q2_year_scroll_and_cached_scene7(self):
        self.open()
        frame = self.reader('q2')
        self.assertEqual(frame.locator('#tSlider').count(), 0)
        self.assertEqual(frame.locator('html').get_attribute('data-theme'), 'light')
        frame.evaluate('window.__qaDocumentIdentity = {}')
        # Enter naturally at the page top. Forcing the entire figure into view
        # can cross the cover boundary before the first year gesture.
        box = self.page.locator('#chapter-frame-q2').bounding_box()
        self.page.mouse.move(box['x'] + 12, box['y'] + 100)
        self.page.mouse.wheel(0, 120)
        frame.wait_for_function("document.querySelector('#tNow').textContent.includes('2004 Q1')")
        # A wheel gesture outside the blocks also changes the year while the map is showing.
        frame.wait_for_timeout(200)
        self.page.mouse.wheel(0, 120)
        frame.wait_for_function("document.querySelector('#tNow').textContent.includes('2005 Q1')")
        selected_year = frame.locator('#tNow').inner_text()
        self.close_escape(frame)
        q1 = self.q1()
        q1.locator('#q1-adequacy button[data-year="2020"]').click()
        self.close_escape(q1)
        frame = self.reader('q2')
        self.assertTrue(frame.evaluate('Boolean(window.__qaDocumentIdentity)'))
        self.assertEqual(frame.locator('#tNow').inner_text(), selected_year)
        for scene in (4, 5):
            frame.locator(f'#scSteps .step[data-scene="{scene}"]').evaluate(
                "(el)=>scrollTo(0,el.getBoundingClientRect().top+scrollY)")
            frame.wait_for_function("k=>window.__scene===k", arg=scene)
            self.assertEqual(frame.locator('#story path.sc-gl.c.hl').count(), 2)
            self.assertEqual(frame.locator('#story path.sc-gl.c.best').count(), 1)
            self.assertEqual(frame.locator('#story path.sc-gl.c.worst').count(), 1)
        # Scene 7 is the last story step: the pinned chart becomes interactive and the card sits in the left column.
        self.assertEqual(frame.locator('#explorerFrame').count(), 0)
        frame.locator('#scSteps .step[data-scene="6"]').evaluate(
            "(el)=>scrollTo(0,el.getBoundingClientRect().top+scrollY)")
        frame.wait_for_function("window.__scene===6")
        self.assertEqual(frame.locator('#cmaSel option').count(), 16)
        self.assertEqual(frame.locator('html').get_attribute('data-theme'), 'light')
        frame.locator('#period button', has_text='During').click()
        frame.wait_for_function("document.querySelector('#scCard .per').textContent.startsWith('2019 Q4')")
        frame.locator('#cmaSel').select_option('532')
        frame.wait_for_function("document.querySelector('#scCard h3').textContent==='Oshawa'")
        before = frame.evaluate('scrollY')
        self.close_escape(frame)
        q1 = self.q1()
        self.assertEqual(q1.locator('#q1-adequacy button[data-year="2020"]').get_attribute('aria-pressed'), 'true')
        self.close_escape(q1)
        frame = self.reader('q2')
        self.assertEqual(frame.locator('#period button', has_text='During').get_attribute('aria-pressed'), 'true')
        self.assertEqual(frame.locator('#scCard h3').inner_text(), 'Oshawa')
        self.assertAlmostEqual(frame.evaluate('scrollY'), before, delta=2)
        self.assertEqual(frame.locator('#tNow').inner_text(), selected_year)
        self.assertTrue(frame.url.endswith('/q2-final/?embedded=1'))
        self.page.screenshot(path=str(SHOTS/'q2-scene7-reopened.png'))
        self.close_escape(frame)
        self.at_time(3)

    def test_09_direct_window_entry_and_q3_nested_escape_keep_state(self):
        self.open()
        # Manual Q3 entry must focus only the window and never load intermediate readers.
        frame=self.reader('q3')
        for name in ['q2','q1']:
            self.assertIsNone(self.page.locator(f'#chapter-frame-{name}').get_attribute('src'))
        # The film's window focus leads into Q3's own sun-and-moon opening.
        frame.wait_for_function("document.querySelector('#intro').dataset.stage==='opening'&&ChapterBridge.active")
        bounds=self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(bounds['x']+bounds['width']*.12,bounds['y']+bounds['height']*.55)
        self.assertFalse(frame.locator('#enter').is_visible())
        for body in ['.sun','.moon']:
            frame.wait_for_function("s=>Number(getComputedStyle(document.querySelector(s)).opacity)>.15",arg=body)
        frame.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.assertTrue(frame.locator('#continue').is_visible())
        self.assertTrue(frame.locator('#analysis').evaluate('n=>n.inert'))
        frame.locator('#continue').click()
        frame.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.assertEqual(frame.locator('#area .duration-area').count(),4)
        frame.wait_for_function("!document.querySelector('#explore-regions').disabled")
        frame.locator('#explore-regions').click()
        frame.wait_for_function("!document.querySelector('#regional-chapter').hidden&&!document.querySelector('#regional-chapter').inert")
        regions=frame.locator('#regional-frame').element_handle().content_frame()
        regions.wait_for_function("document.body.dataset.ready==='1'")
        self.assertEqual(regions.locator('#f2map .sym').count(),15)
        regions.locator('#periodSeg').get_by_role('button',name='Pandemic',exact=True).click()
        regions.locator('#f2map g.blk[data-code="535"]').focus()
        self.page.keyboard.press('Enter')
        self.assertEqual(regions.locator('#f2map g.blk[data-code="535"]').get_attribute('aria-pressed'),'true')
        self.at_time(LAST_FRAME)
        regions.evaluate('window.__qaDocumentIdentity = {}')
        # Escape originates in the second-level chart iframe, not the film document.
        self.close_escape(regions)
        self.at_time(LAST_FRAME)
        self.assertTrue(self.page.evaluate("document.activeElement.matches('header [data-open-chapter=q3]')"))
        frame=self.reader('q3')
        regions=frame.locator('#regional-frame').element_handle().content_frame()
        self.assertTrue(regions.evaluate('Boolean(window.__qaDocumentIdentity)'))
        self.assertFalse(frame.locator('#regional-chapter').evaluate('n=>n.hidden'))
        self.assertEqual(regions.locator('#periodSeg').get_by_role('button',name='Pandemic',exact=True).get_attribute('aria-pressed'),'true')
        self.assertEqual(regions.locator('#f2map g.blk[data-code="535"]').get_attribute('aria-pressed'),'true')
        self.page.screenshot(path=str(SHOTS/'q3-regions-reopened.png'))
        self.close_escape(regions)
        self.page.mouse.wheel(0,200)
        self.page.wait_for_timeout(150)
        self.at_time(LAST_FRAME)
        self.assert_closed()

    def test_10_root_redirect_and_static_fallback_keep_all_three_readers(self):
        self.allow_video_failure = True
        self.page.route('**/*.mp4',lambda route:route.fulfill(status=404,body='Not found'))
        root=urljoin(BASE,'../')+'?qa-route=unified#qa-redirect'
        self.page.goto(root,wait_until='load')
        self.assertEqual(urlparse(self.page.url).path,urlparse(BASE).path)
        self.assertEqual(urlparse(self.page.url).query,'qa-route=unified')
        self.assertEqual(urlparse(self.page.url).fragment,'qa-redirect')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='error'")
        for width,height,chapter in [(1440,1000,'q2'),(390,844,'q1'),(320,740,'q3')]:
            self.page.set_viewport_size({'width':width,'height':height})
            self.seek(LAST_FRAME,reduced=True,wait=False)
            frame=self.reader(chapter,automatic=True)
            self.assertTrue(self.page.locator('#story-still').is_visible())
            self.assertAlmostEqual(self.film_position()['progress'],READER_FOCUS[chapter]/LAST_FRAME,delta=.001)
            self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
            close=self.page.locator('#close-chapter').bounding_box()
            self.assertGreaterEqual(close['x'],0)
            self.assertLessEqual(close['x']+close['width'],width+1)
            self.assertLessEqual(close['y']+close['height'],height+1)
            self.close_escape(frame)
        self.assert_closed()

    def test_11_restart_at_first_frame_and_during_pending_media_rearms_map(self):
        self.open()
        self.page.locator('#restart').click()
        self.at_time(0)
        self.seek(LAST_FRAME,wait=False)
        frame=self.reader('q2',automatic=True)
        self.close_escape(frame)

        # Hold the actual MP4 request, so entry remains pending before any focus frame.
        # The real reader/player remain intact; only network delivery is delayed.
        held=[]
        self.page.route('**/*.mp4',lambda route:held.append(route))
        self.page.goto(BASE,wait_until='domcontentloaded')
        self.page.evaluate("""()=>{
          window.__qaUnexpectedOpen=[];
          const d=document.querySelector('#chapter-dialog');
          new MutationObserver(()=>{if(d.open)window.__qaUnexpectedOpen.push(d.dataset.chapter);})
            .observe(d,{attributes:true,attributeFilter:['open']});
        }""")
        self.page.locator('header [data-open-chapter=q2]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.entryState==='focusing'")
        self.page.locator('#restart').click()
        self.assertGreater(len(held),0,'The MP4 must be held while Restart cancels pending entry')
        for route in held:route.continue_()
        self.page.unroute('**/*.mp4')
        self.at_time(0)
        self.assert_closed()
        self.assertEqual(self.page.evaluate('window.__qaUnexpectedOpen'),[])
        self.seek(LAST_FRAME,wait=False)
        frame=self.reader('q2',automatic=True)
        self.close_escape(frame)
        self.at_time(3)

    def test_12_shorter_stage_can_reach_all_gates_at_actual_scroll_bottom(self):
        self.open()
        # Model mobile browser chrome changing the viewport while 100svh stays shorter.
        self.page.add_style_tag(content='#stage { height:calc(100vh - 100px)!important; }')
        self.page.evaluate("dispatchEvent(new Event('resize'))")
        self.assertAlmostEqual(self.page.evaluate("innerHeight-document.querySelector('#stage').offsetHeight"),100,delta=1)
        for chapter in ['q2','q1','q3']:
            # Use the real document bottom, independent of the player's range calculation.
            self.page.evaluate("scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
            frame=self.reader(chapter,automatic=True)
            self.close_escape(frame)
            self.at_time(READER_FOCUS[chapter])
        self.assertAlmostEqual(self.film_position()['progress'],1,delta=.001)
        self.assert_closed()


if __name__ == '__main__':
    result=unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(IntegrationTests))
    print(json.dumps({'tests':result.testsRun,
                      'passed':result.testsRun-len(result.errors)-len(result.failures),
                      'failures':len(result.failures),'errors':len(result.errors),
                      'screenshots':str(SHOTS)},ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
