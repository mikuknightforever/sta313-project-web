#!/usr/bin/env python3
"""Real wheel/touch/keyboard acceptance for the continuous film and readers.

Serve the repository using ``python3 static_server.py 8768``. Run this file,
optionally passing unittest case names; override SCROLL_JOURNEY_URL,
SCROLL_JOURNEY_SCREENSHOTS or CHROMIUM_PATH when needed.
"""
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')
SHOTS = Path(os.environ.get('SCROLL_JOURNEY_SCREENSHOTS', '/tmp/scroll-journey-qa'))
FOCUS = {'q2': 3, 'q1': 7.8, 'q3': 14.96}


class ScrollJourneyTests(unittest.TestCase):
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
        self.context = self.browser.new_context(
            viewport={'width': 1440, 'height': 1000}, has_touch=True)
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors, self.bad_http, self.requests = [], [], []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.context.on('request', lambda request: self.requests.append(request.url))
        self.context.on('response', lambda response: self.bad_http.append((response.status, response.url))
                        if response.status >= 400 else None)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'JavaScript errors')
        self.assertEqual(self.bad_http, [], 'Missing runtime assets')
        self.assertEqual([u for u in self.requests if urlparse(u).scheme in ('http', 'https')
                          and urlparse(u).netloc != urlparse(BASE).netloc], [], 'External runtime dependency')

    def open(self, reduced=False):
        if reduced:
            self.page.emulate_media(reduced_motion='reduce')
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function(
            "s=>document.querySelector('#stage').dataset.mediaState===s", arg='static' if reduced else 'ready')
        self.page.evaluate("""()=>{
          const video=document.querySelector('video'),dialog=document.querySelector('#chapter-dialog');
          window.__qaOpenFrames=[];window.__qaPresented=null;
          const cb=(_,m)=>{window.__qaPresented=m.mediaTime;video.requestVideoFrameCallback(cb)};
          video.requestVideoFrameCallback(cb);
          new MutationObserver(()=>{if(dialog.open)window.__qaOpenFrames.push({
            chapter:dialog.dataset.chapter,time:video.currentTime,presented:window.__qaPresented,
            seeking:video.seeking,mode:document.querySelector('#stage').dataset.mediaState
          })}).observe(dialog,{attributes:true,attributeFilter:['open']});
        }""")

    def opened(self, chapter=None):
        return self.page.evaluate("""c=>{const d=document.querySelector('#chapter-dialog');
          return d.open&&(!c||d.dataset.chapter===c)}""", chapter)

    def closed(self):
        return self.page.evaluate("!document.querySelector('#chapter-dialog').open")

    def reader(self, chapter, manual=False):
        if manual:
            self.page.locator(f'header [data-open-chapter="{chapter}"]').click()
        self.page.wait_for_function("""c=>{const d=document.querySelector('#chapter-dialog');
          return d.open&&d.dataset.chapter===c&&d.dataset.transition==='ready'}""", arg=chapter)
        self.page.locator(f'#chapter-frame-{chapter}[data-ready="true"]').wait_for()
        frame = self.page.locator(f'#chapter-frame-{chapter}').element_handle().content_frame()
        if chapter == 'q1':
            frame.locator('#q1-tree-story[data-ready="true"]').wait_for()
        else:
            frame.wait_for_function("v=>document.body.dataset.ready===v", arg='1' if chapter == 'q2' else 'true')
            if chapter == 'q2':
                frame.wait_for_function("document.body.dataset.story==='1'")
                frame.locator('#scSteps .step[data-scene="6"]').wait_for(state='attached')
        return frame

    def point(self, frame=None, x=.08, y=.55):
        viewport = self.page.viewport_size
        if frame is None:
            return viewport['width'] * x, viewport['height'] * y
        box = frame.frame_element().bounding_box()
        self.assertIsNotNone(box)
        left, right = max(0, box['x']), min(viewport['width'], box['x'] + box['width'])
        top, bottom = max(60, box['y']), min(viewport['height'] - 2, box['y'] + box['height'])
        self.assertGreater(bottom, top, 'Target frame must be on screen')
        return left + (right - left) * x, top + (bottom - top) * y

    def wheel(self, delta, frame=None, x=None, y=.55):
        # Q3's left rail now owns wheel input for the period picker. General
        # reading gestures belong over its content; explicit coordinates still
        # allow the picker and other local controls to be tested independently.
        if x is None:
            x = .6 if frame is not None and urlparse(frame.url).path.endswith('/q3-final/regions.html') else .08
        self.page.mouse.move(*self.point(frame, x, y))
        self.page.mouse.wheel(0, delta)
        self.page.wait_for_timeout(260)

    def wheel_until(self, predicate, delta=1000, frame=None, attempts=80, label='wheel destination'):
        for _ in range(attempts):
            if predicate():
                return
            self.wheel(delta, frame)
        self.fail(label + ': ' + json.dumps(self.diagnostic(), ensure_ascii=False))

    def diagnostic(self):
        return self.page.evaluate("""()=>({filmScroll:scrollY,filmTime:document.querySelector('video').currentTime,
          dialog:{...document.querySelector('#chapter-dialog').dataset},
          frames:[...document.querySelectorAll('[data-reader-chapter]')].map(f=>({
            id:f.id,scroll:f.contentWindow?.scrollY,height:f.contentDocument?.documentElement.scrollHeight}))})""")

    def assert_focus_frame(self, chapter):
        sample = self.page.evaluate('window.__qaOpenFrames.at(-1)')
        self.assertEqual(sample['chapter'], chapter)
        self.assertEqual(sample['mode'], 'ready')
        self.assertFalse(sample['seeking'])
        self.assertIsNotNone(sample['presented'])
        self.assertAlmostEqual(sample['time'], FOCUS[chapter], delta=.045)
        self.assertAlmostEqual(sample['presented'], FOCUS[chapter], delta=.045)

    def body_focus(self, frame):
        frame.evaluate('document.body.tabIndex=-1;document.body.focus({preventScroll:true})')

    def local_scene(self, regions, name, period=None):
        return regions.evaluate("""({name,period})=>{const n=document.querySelector('#regional-stage');
          return n.dataset.scene===name&&n.dataset.transition==='settled'
            &&(!period||window.regionStory.getState().period.id===period)}""",
                                {'name':name, 'period':period})

    def to_q3_map(self, q3):
        self.wheel_until(lambda: q3.locator('#intro').get_attribute('data-stage') == 'charts',
                         delta=450, frame=q3, label='Q3 question to time charts')
        self.wheel_until(lambda: q3.locator('#regional-chapter').evaluate('n=>!n.inert'),
                         delta=650, frame=q3, label='Q3 time charts to regional map')
        regions = q3.locator('#regional-frame').element_handle().content_frame()
        regions.wait_for_function("document.body.dataset.ready==='1'")
        self.wheel_until(lambda: self.local_scene(regions, 'map'), delta=0, frame=regions,
                         attempts=30, label='Q3 map settled')
        return regions

    def test_01_wheel_only_forward_film_q2_q1_q3_and_exit(self):
        self.open()
        for chapter in ['q2', 'q1']:
            self.wheel_until(lambda: self.opened(chapter), label='Film opens ' + chapter)
            frame = self.reader(chapter)
            self.assert_focus_frame(chapter)
            self.page.screenshot(path=str(SHOTS / f'forward-{chapter}.png'))
            # Real document scrolling, with no reader-opening or closing buttons.
            self.wheel_until(self.closed, frame=frame, delta=1400, label=chapter + ' bottom exits to film')
            self.assertLessEqual(frame.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY'), 2,
                                 chapter + ' must finish its own content before exiting')
            self.page.wait_for_timeout(450)
            self.assertTrue(self.closed(), 'Finished reader must not bounce open without another gesture')
        self.wheel_until(lambda: self.opened('q3'), label='Film opens Q3')
        q3 = self.reader('q3')
        self.assert_focus_frame('q3')
        regions = self.to_q3_map(q3)
        for period in ['latest', 'post', 'during', 'pre', 'all']:
            for scene in ['map', 'ranking', 'context']:
                self.wheel_until(lambda s=scene, p=period: self.local_scene(regions, s, p), frame=regions,
                                 delta=600, label=f'Q3 {period} {scene}')
                self.assertTrue(self.opened('q3'), 'Every period must be read before Q3 exits')
                if period in ['latest', 'all']:
                    self.page.screenshot(path=str(SHOTS / f'forward-q3-{period}-{scene}.png'))
        self.wheel_until(self.closed, frame=regions, delta=800, label='Q3 context exits to ending')
        self.page.wait_for_timeout(450)
        self.assertTrue(self.closed())
        self.assertAlmostEqual(self.page.locator('video').evaluate('v=>v.currentTime'), 14.96, delta=.045)
        opened = self.page.evaluate('window.__qaOpenFrames.map(f=>f.chapter)')
        self.assertEqual(opened, ['q2', 'q1', 'q3'])
        self.wheel(300)
        for width, height in [(1024,768), (390,844)]:
            self.page.set_viewport_size({'width':width, 'height':height})
            self.page.wait_for_timeout(450)
            self.assertTrue(self.closed(), 'Ending resize must not replay the Q3 entry gate')

    def test_02_reverse_from_q3_enters_q1_and_q2_at_their_bottoms(self):
        self.open()
        q3 = self.reader('q3', manual=True)
        self.wheel_until(self.closed, delta=-500, frame=q3, label='Q3 question exits backwards')
        self.page.wait_for_timeout(400)
        self.assertTrue(self.closed())
        for chapter in ['q1', 'q2']:
            self.wheel_until(lambda c=chapter: self.opened(c), delta=-900,
                             label='Reverse film enters ' + chapter)
            frame = self.reader(chapter)
            frame.wait_for_function('document.documentElement.scrollHeight-innerHeight-scrollY<=2')
            self.assert_focus_frame(chapter)
            before = frame.evaluate('scrollY')
            self.wheel(-400, frame=frame)
            frame.wait_for_function('before=>scrollY<before-20', arg=before)
            self.assertTrue(self.opened(chapter), 'Reader content must scroll before the film moves')
            # Home only establishes the boundary; the real wheel performs the exit.
            self.body_focus(frame)
            self.page.keyboard.press('Home')
            frame.wait_for_function('scrollY<2')
            self.wheel_until(self.closed, delta=-500, frame=frame, label=chapter + ' top exits backwards')
            self.page.wait_for_timeout(400)
            self.assertTrue(self.closed())
        self.wheel_until(lambda: self.page.evaluate('scrollY<2'), delta=-1200, label='Return to film opening')
        self.assertTrue(self.closed())

    def test_03_q2_year_and_scene7_own_their_scroll_and_messages(self):
        self.page.set_viewport_size({'width':1024, 'height':768})
        self.open()
        q2 = self.reader('q2', manual=True)
        q2.locator('#fig1').scroll_into_view_if_needed()
        q2.locator('#f1').hover()
        before = q2.locator('#tNow').inner_text()
        self.page.mouse.wheel(0, 120)
        q2.wait_for_function('before=>document.querySelector("#tNow").innerText!==before', arg=before)
        self.assertTrue(self.opened('q2'), 'Treemap year wheel must not exit the reader')
        self.wheel_until(lambda: q2.evaluate('window.__scene===6'), delta=650, frame=q2,
                         label='Q2 reaches its seventh scene with real wheel input')
        self.assertEqual(q2.locator('#explorerFrame').count(), 0)
        self.assertEqual(q2.locator('#story').get_attribute('data-explore'), 'true')
        self.assertEqual(q2.locator('#cmaSel option').count(), 16)
        q2.locator('#period').get_by_role('button', name='During', exact=True).click()
        q2.locator('#cmaSel').select_option('532')
        q2.wait_for_function("document.querySelector('#scCard h3').textContent==='Oshawa'")
        self.assertEqual(q2.locator('#scCard .per').inner_text(), '2019 Q4 → 2023 Q1')
        self.page.screenshot(path=str(SHOTS / 'q2-scene7-exploration.png'))
        # A short window makes the real card overflow without changing its CSS.
        self.page.set_viewport_size({'width':1024, 'height':400})
        q2.wait_for_function('innerHeight<360')
        q2.locator('.explore-step').evaluate('n=>n.scrollIntoView({block:"start",behavior:"instant"})')
        q2.wait_for_function('window.__scene===6')
        card = q2.locator('.explore-step .step-card')
        self.assertGreater(card.evaluate('n=>n.scrollHeight-n.clientHeight'), 20)
        card.evaluate('n=>n.scrollTop=0')
        card_box = card.bounding_box()
        before_scroll = q2.evaluate('scrollY')
        self.page.mouse.move(card_box['x'] + 15, max(75, card_box['y']) + 40)
        self.page.mouse.wheel(0, 40)
        q2.wait_for_function("document.querySelector('.explore-step .step-card').scrollTop>20")
        self.assertAlmostEqual(q2.evaluate('scrollY'), before_scroll, delta=2)
        self.assertTrue(self.opened('q2'), 'The exploration card must consume its own scroll first')
        self.page.screenshot(path=str(SHOTS / 'q2-scene7-inner-scroll.png'))
        # Wrong source, wrong origin and wrong chapter must be ignored.
        self.page.evaluate("""()=>{
          const frame=document.querySelector('#chapter-frame-q2');
          postMessage({type:'chapter:boundary',chapter:'q2',direction:1},location.origin);
          dispatchEvent(new MessageEvent('message',{origin:'https://invalid.example',source:frame.contentWindow,
            data:{type:'chapter:boundary',chapter:'q2',direction:1}}));
        }""")
        q2.evaluate("parent.postMessage({type:'chapter:boundary',chapter:'q1',direction:1},location.origin)")
        self.page.wait_for_timeout(350)
        self.assertTrue(self.opened('q2'), 'Only the registered matching chapter may request its boundary')
        self.assertEqual(q2.locator('#cmaSel').input_value(), '532')
        self.assertEqual(q2.locator('#period').get_by_role('button', name='During', exact=True).get_attribute('aria-pressed'), 'true')

    def test_04_q3_local_scroll_and_reverse_preserve_selected_region(self):
        self.page.set_viewport_size({'width':390, 'height':844})
        self.open(reduced=True)
        q3 = self.reader('q3', manual=True)
        regions = self.to_q3_map(q3)
        # A nested regional frame cannot bypass its registered Q3 parent.
        regions.evaluate("top.postMessage({type:'chapter:boundary',chapter:'q3',direction:1},location.origin)")
        self.page.wait_for_timeout(350)
        self.assertTrue(self.opened('q3'), 'Nested direct boundary messages must be ignored')
        regions.locator('#periodSeg').get_by_role('button', name='Pandemic', exact=True).click()
        regions.locator('#f2map g.blk[data-code="535"]').focus()
        self.page.keyboard.press('Enter')
        content = regions.locator('.regional-scene[data-scene="map"] > .scene-content')
        bounds = content.bounding_box()
        can_scroll = content.evaluate('n=>n.scrollHeight>n.clientHeight+20')
        self.assertTrue(can_scroll, 'Small-screen map should have local content to read')
        self.page.mouse.move(bounds['x']+bounds['width']*.5, min(700, bounds['y']+150))
        self.page.mouse.wheel(0, 70)
        content.evaluate('n=>n.scrollTop')
        regions.wait_for_function("document.querySelector('.regional-scene[data-scene=map] > .scene-content').scrollTop>0")
        self.assertTrue(self.local_scene(regions, 'map'), 'Local map content scroll takes precedence')
        for scene in ['ranking', 'context']:
            self.wheel_until(lambda s=scene: self.local_scene(regions, s), frame=regions,
                             delta=450, label='Mobile ' + scene)
        self.page.screenshot(path=str(SHOTS / 'mobile-q3-context.png'))
        for scene in ['ranking', 'map']:
            self.wheel_until(lambda s=scene: self.local_scene(regions, s), frame=regions,
                             delta=-450, label='Reverse mobile ' + scene)
        self.assertEqual(regions.evaluate('regionStory.getState().cma'), '535')
        self.assertEqual(regions.evaluate('regionStory.getState().period.id'), 'during')
        self.wheel_until(lambda: not q3.locator('#analysis > .chapter').evaluate('n=>n.hidden'),
                         delta=-650, frame=regions, label='Return through earlier periods to time charts')
        self.wheel_until(lambda: q3.locator('#intro').get_attribute('data-stage') == 'question',
                         delta=-650, frame=q3, label='Time charts to question')
        self.wheel_until(self.closed, delta=-500, frame=q3, label='Question to film')
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'))

    def test_05_mobile_touch_and_keyboard_cross_reader_boundaries(self):
        self.page.set_viewport_size({'width':320, 'height':740})
        self.open(reduced=True)
        q2 = self.reader('q2', manual=True)
        self.body_focus(q2)
        self.page.keyboard.press('Home')
        q2.wait_for_function('scrollY<2')
        self.page.wait_for_timeout(450)
        # CDP injects actual touch input, including browser dispatch/scroll handling.
        cdp = self.context.new_cdp_session(self.page)
        x, y = self.point(q2, .1, .35)
        cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        for offset in [35,70,110,150]:
            cdp.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[{'x':x,'y':y+offset}]})
            self.page.wait_for_timeout(25)
        cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.page.wait_for_timeout(450)
        self.assertTrue(self.closed())
        self.body_focus(self.page)
        for _ in range(8):
            if self.opened('q2'):
                break
            self.page.keyboard.press('PageDown')
            self.page.wait_for_timeout(300)
        q2 = self.reader('q2')
        # Continue the same cached document with real input after the touch/keyboard handoff.
        previous = q2.evaluate('scrollY')
        for _ in range(80):
            if q2.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY<=2'):
                break
            self.wheel(1400, frame=q2)
            current = q2.evaluate('scrollY')
            self.assertGreaterEqual(current, previous - 2,
                                    'Forward input after reentry must not restore an earlier scroll position')
            previous = current
        else:
            self.fail('Q2 did not reach its bottom with real forward wheel input')
        self.body_focus(q2)
        self.page.keyboard.press('PageDown')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.page.wait_for_timeout(400)
        self.assertTrue(self.closed())
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
        cdp.detach()


if __name__ == '__main__':
    names = sys.argv[1:]
    suite = unittest.defaultTestLoader.loadTestsFromNames(names, module=sys.modules[__name__]) if names else unittest.defaultTestLoader.loadTestsFromTestCase(ScrollJourneyTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.failures)-len(result.errors),
                      'failures':len(result.failures),'errors':len(result.errors),'screenshots':str(SHOTS)}))
    raise SystemExit(not result.wasSuccessful())
