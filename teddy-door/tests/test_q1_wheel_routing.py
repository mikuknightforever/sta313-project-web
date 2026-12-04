#!/usr/bin/env python3
"""Chromium protocol regression for Q1's single-owner wheel routing.

This does not claim to reproduce native Safari. Serve the repository with its
Range server and set SCROLL_JOURNEY_URL (default http://127.0.0.1:8768/teddy-door/).
Optional unittest case names select individual checks.
"""
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')
OUT = Path(os.environ.get('Q1_WHEEL_SCREENSHOTS', '/tmp/q1-wheel-routing-qa'))


class Q1WheelRoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUT.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1440,'height':1000})
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.errors, self.bad_http, self.requests = [], [], []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))
        self.context.on('request', lambda request:self.requests.append(request.url))
        self.context.on('response', lambda response:self.bad_http.append((response.status,response.url))
                        if response.status>=400 else None)
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        self.open_q1()
        self.baseline = self.film()

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')
        self.assertEqual(self.bad_http, [], 'Missing runtime resources')
        self.assertEqual([u for u in self.requests if urlparse(u).scheme in ('http','https')
                          and urlparse(u).netloc!=urlparse(BASE).netloc], [], 'External runtime dependency')

    def open_q1(self):
        self.page.locator('header [data-open-chapter="q1"]').click()
        self.page.wait_for_function("""()=>{const d=document.querySelector('#chapter-dialog');
          return d.open&&d.dataset.chapter==='q1'&&d.dataset.transition==='ready'}""")
        self.page.locator('#chapter-frame-q1[data-ready="true"]').wait_for()
        self.q1 = self.page.locator('#chapter-frame-q1').element_handle().content_frame()
        for root in ['#q1-comparison','#q1-tree-story','#q1-adequacy']:
            self.q1.locator(root+'[data-ready="true"]').wait_for()
        self.page.wait_for_function("Math.abs(document.querySelector('video').currentTime-7.8)<.045&&!document.querySelector('video').seeking")

    def film(self):
        return self.page.evaluate("({y:scrollY,time:document.querySelector('video').currentTime})")

    def assert_film_frozen(self):
        current = self.film()
        self.assertAlmostEqual(current['y'], self.baseline['y'], delta=1)
        self.assertAlmostEqual(current['time'], self.baseline['time'], delta=.045)

    def position(self):
        return self.q1.evaluate('scrollY')

    def place(self, top):
        self.q1.evaluate('y=>scrollTo({top:y,behavior:"instant"})', top)
        self.q1.wait_for_function('y=>Math.abs(scrollY-y)<1', arg=top)

    def point(self):
        box = self.page.locator('#chapter-frame-q1').bounding_box()
        return box['x']+box['width']*.76, box['y']+box['height']*.60

    def wait_position(self, expected):
        self.q1.wait_for_function('y=>Math.abs(scrollY-y)<1', arg=expected)
        # Catch a later native scroll added on top of the explicit scroll owner.
        self.page.wait_for_timeout(100)
        self.assertAlmostEqual(self.position(), expected, delta=1)
        self.assert_film_frozen()

    def real_wheel(self, delta):
        before = self.position()
        self.page.mouse.move(*self.point())
        self.page.mouse.wheel(0, delta)
        self.wait_position(before+delta)

    def parent_wheel(self, delta, point=None, **extra):
        x,y = point or self.point()
        return self.page.locator('#chapter-frame-q1').evaluate("""(node,options)=>{
          const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,...options});
          node.dispatchEvent(event);return event.defaultPrevented;
        }""", {'deltaY':delta,'clientX':x,'clientY':y,**extra})

    def test_01_real_wheel_crosses_trend_and_tree_once_and_keeps_fractional_input(self):
        self.place(self.q1.locator('#q1-comparison').evaluate('n=>n.getBoundingClientRect().top+scrollY'))
        tree_top = self.q1.locator('#q1-tree-story').evaluate('n=>n.getBoundingClientRect().top+scrollY')
        while self.position()<tree_top+400:
            self.real_wheel(400)
        self.assertGreater(self.position(), tree_top)
        self.real_wheel(-400)
        self.real_wheel(400)
        before = self.position()
        self.page.mouse.move(*self.point())
        for _ in range(16):
            self.page.mouse.wheel(0,.25)
        self.wait_position(before+4)
        for _ in range(16):
            self.page.mouse.wheel(0,-.25)
        self.wait_position(before)
        layout = self.page.evaluate("""()=>{const f=document.querySelector('#chapter-frame-q1'),r=f.getBoundingClientRect();
          return {viewport:innerHeight,frameHeight:r.height,frameTop:r.top,childHeight:f.contentWindow.innerHeight,
            childWidth:f.contentWindow.innerWidth,childScrollHeight:f.contentDocument.documentElement.scrollHeight}}""")
        self.assertAlmostEqual(layout['frameHeight'],layout['childHeight'],delta=2)
        self.assertLessEqual(layout['frameTop']+layout['frameHeight'],layout['viewport']+1)
        (OUT/'layout.json').write_text(json.dumps(layout,indent=2))
        self.page.screenshot(path=str(OUT/'q1-tree-after-real-wheel.png'))

    def test_02_outer_document_wheel_relay_moves_only_q1_by_the_same_amount(self):
        self.place(1200)
        before = self.position()
        self.assertTrue(self.parent_wheel(400))
        self.wait_position(before+400)
        self.assertTrue(self.parent_wheel(-400))
        self.wait_position(before)
        for _ in range(16):
            self.assertTrue(self.parent_wheel(.25))
        self.wait_position(before+4)

    def test_03_overlays_modifiers_and_uncancelable_events_are_not_relayed(self):
        self.place(1200)
        before = self.position()
        header = self.page.locator('.chapter-reader-header').bounding_box()
        self.assertFalse(self.parent_wheel(400,point=(header['x']+30,header['y']+20)))
        status = self.page.locator('#chapter-reader-status')
        status.evaluate('n=>n.hidden=false')
        try:
            box = status.bounding_box()
            self.assertIsNotNone(box)
            self.assertFalse(self.parent_wheel(400,point=(box['x']+box['width']/2,box['y']+box['height']/2)))
        finally:
            status.evaluate('n=>n.hidden=true')
        for options in [{'ctrlKey':True},{'shiftKey':True},{'deltaX':800},{'cancelable':False}]:
            self.assertFalse(self.parent_wheel(400,**options),str(options))
        self.q1.evaluate("""()=>{const node=document.elementFromPoint(innerWidth*.75,innerHeight*.6);
          node.dispatchEvent(new WheelEvent('wheel',{deltaY:400,bubbles:true,cancelable:false}));}""")
        self.page.wait_for_timeout(250)
        self.assertEqual(self.position(),before)
        self.assert_film_frozen()

    def test_04_real_table_scrolls_inside_first_and_shift_preserves_horizontal_scroll(self):
        self.q1.locator('.report-sources details > summary').click()
        box = self.q1.locator('.quarter-table-wrap')
        # The real 36-row table normally expands vertically; constrain only this
        # fixture to exercise the shared router's nested-scroll contract.
        box.evaluate("n=>Object.assign(n.style,{height:'140px',width:'360px',overflow:'auto'})")
        box.scroll_into_view_if_needed()
        self.assertEqual(self.q1.locator('#report-quarter-table tr').count(),36)
        self.assertTrue(box.evaluate('n=>n.scrollHeight>n.clientHeight+300&&n.scrollWidth>n.clientWidth'))
        bounds = box.bounding_box()
        point = (bounds['x']+bounds['width']/2,bounds['y']+bounds['height']/2)
        before_doc = self.position()
        self.page.mouse.move(*point)
        self.page.mouse.wheel(0,100)
        self.q1.wait_for_function("Math.abs(document.querySelector('.quarter-table-wrap').scrollTop-100)<1")
        self.assertEqual(self.position(),before_doc)
        self.assertTrue(self.parent_wheel(100,point=point))
        self.q1.wait_for_function("Math.abs(document.querySelector('.quarter-table-wrap').scrollTop-200)<1")
        self.assertEqual(self.position(),before_doc)
        self.page.keyboard.down('Shift')
        try:
            self.page.mouse.wheel(0,80)
        finally:
            self.page.keyboard.up('Shift')
        self.q1.wait_for_function("document.querySelector('.quarter-table-wrap').scrollLeft>10")
        self.assertAlmostEqual(box.evaluate('n=>n.scrollTop'),200,delta=1)
        self.assertEqual(self.position(),before_doc)
        box.evaluate('n=>n.scrollTop=0')
        self.page.mouse.wheel(0,-100)
        self.wait_position(before_doc-100)
        self.assertAlmostEqual(box.evaluate('n=>n.scrollTop'),0,delta=1)

    def test_05_untrusted_messages_do_nothing_and_both_q1_edges_exit(self):
        self.place(1200)
        before = self.position()
        self.q1.evaluate("""()=>{
          const data={type:'chapter:wheel',chapter:'q1',delta:400,x:innerWidth*.75,y:innerHeight*.6};
          postMessage(data,location.origin);
          dispatchEvent(new MessageEvent('message',{origin:'https://invalid.example',source:parent,data}));
          dispatchEvent(new MessageEvent('message',{origin:location.origin,source:parent,data:{...data,chapter:'q2'}}));
        }""")
        self.page.evaluate("""()=>{
          postMessage({type:'chapter:boundary',chapter:'q1',direction:1},location.origin);
          dispatchEvent(new MessageEvent('message',{origin:'https://invalid.example',source:document.querySelector('#chapter-frame-q1').contentWindow,
            data:{type:'chapter:boundary',chapter:'q1',direction:1}}));
        }""")
        self.page.wait_for_timeout(200)
        self.assertEqual(self.position(),before)
        self.assertTrue(self.page.locator('#chapter-dialog').evaluate('n=>n.open'))
        self.assert_film_frozen()
        self.place(0)
        self.page.mouse.move(*self.point())
        self.page.mouse.wheel(0,-100)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'),'-1')
        self.open_q1()
        positions = []
        # Establish the end with real input: tree exploration can add document
        # content while its last stage is revealed, so a stored maximum is stale.
        for _ in range(40):
            state = self.q1.evaluate('({y:scrollY,max:document.documentElement.scrollHeight-innerHeight})')
            positions.append(state)
            if state['max']-state['y']<=2:
                break
            self.page.mouse.move(*self.point())
            self.page.mouse.wheel(0,800)
            self.page.wait_for_timeout(160)
            self.assertGreaterEqual(self.position(),state['y']-2,'Real forward input must not jump backwards')
        else:
            self.fail('Q1 did not reach the document end: '+json.dumps(positions))
        (OUT/'cached-forward-positions.json').write_text(json.dumps(positions,indent=2))
        self.page.mouse.move(*self.point())
        self.page.mouse.wheel(0,100)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'),'1')
        self.page.wait_for_timeout(250)
        self.assertFalse(self.page.locator('#chapter-dialog').evaluate('n=>n.open'))


if __name__=='__main__':
    names=sys.argv[1:]
    suite=unittest.defaultTestLoader.loadTestsFromNames(names,module=sys.modules[__name__]) if names else unittest.defaultTestLoader.loadTestsFromTestCase(Q1WheelRoutingTests)
    result=unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.failures)-len(result.errors),
                      'failures':len(result.failures),'errors':len(result.errors),'artifacts':str(OUT),
                      'engine':'Chromium; native Safari not reproduced'}))
    raise SystemExit(not result.wasSuccessful())
