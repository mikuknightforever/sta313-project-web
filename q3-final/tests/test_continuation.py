#!/usr/bin/env python3
"""Focused Q3 map → ranking → unemployment regressions.

Run the root Range server on 8768, then python3 q3-final/tests/test_continuation.py.
Optional: Q3_CONTINUATION_URL, CHROMIUM_PATH, Q3_CONTINUATION_SCREENSHOTS.
"""
import csv
import json
import os
from pathlib import Path
import re
import unittest
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright

BASE=os.environ.get('Q3_CONTINUATION_URL','http://127.0.0.1:8768/q3-final/')
SHOTS=Path(os.environ.get('Q3_CONTINUATION_SCREENSHOTS','/tmp/q3-continuation-qa'))
SOURCE=Path(__file__).resolve().parents[1]
CMA_ROWS=list(csv.DictReader((SOURCE/'data/ont-sa-characteristic-ow-cma.csv').open()))
PANDEMIC={}
for row in CMA_ROWS:
    if row['covid_period']=='during':
        PANDEMIC.setdefault(row['cma'].split(' - ')[0],[]).append(row)
REFERENCE={code:{
    'name':rows[0]['cma'].split(' - ')[1].replace('--','–'),
    'share':100*sum(float(r['moa19']) for r in rows)/sum(float(r['cases']) for r in rows),
    'cases':sum(float(r['cases']) for r in rows)/len(rows),
} for code,rows in PANDEMIC.items()}
CODES=sorted(REFERENCE)


class ContinuationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True,exist_ok=True)
        cls.playwright=sync_playwright().start()
        cls.browser=cls.playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.playwright.stop()

    def setUp(self):
        self.context=self.browser.new_context(viewport={'width':1440,'height':1000})
        self.page=self.context.new_page();self.page.set_default_timeout(12000)
        self.errors=[];self.requests=[];self.bad=[]
        self.page.on('pageerror',lambda e:self.errors.append(str(e)))
        self.page.on('request',lambda r:self.requests.append(r.url))
        self.page.on('response',lambda r:self.bad.append((r.status,r.url)) if r.status>=400 else None)
        self.view=self.page

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors,[],'Unexpected JavaScript errors')
        self.assertEqual(self.bad,[],'Missing runtime assets or data')
        self.assertEqual([u for u in self.requests if urlparse(u).scheme in ('http','https')
                          and urlparse(u).netloc!=urlparse(BASE).netloc],[],'External runtime requests')

    def open_regions(self,reduced=False):
        self.page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        self.page.goto(urljoin(BASE,'regions.html?theme=dark&shape=filled&step=2'),wait_until='load')
        self.view=self.page
        self.view.wait_for_function("document.body.dataset.ready==='1'&&window.regionContinuation")
        self.scene('map')

    def scene(self,name):
        self.view.wait_for_function("""name=>{
          const s=document.querySelector('#regional-stage');
          return s.dataset.scene===name&&s.dataset.transition==='settled';
        }""",arg=name)

    def next(self,name):
        if name == 'context':
            self.view.locator('section[data-scene=ranking] > .scene-content').evaluate(
                'el=>el.scrollTop=el.scrollHeight')
        self.view.locator('#next-scene').click()
        self.scene(name)

    def previous(self,name):
        self.view.locator('#previous-scene').click();self.scene(name)

    def state(self):
        return self.view.evaluate('window.regionStory.getState()')

    def select_toronto(self):
        node=self.view.locator('#f2map g.blk[data-code="535"]')
        node.focus();self.page.keyboard.press('Enter')
        self.assertEqual(node.get_attribute('aria-pressed'),'true')
        self.assertEqual(self.view.locator('#card h3').inner_text(),'Toronto')
        self.view.evaluate("Promise.all(document.getAnimations().filter(a=>a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))")

    def pandemic(self):
        self.view.locator('#periodSeg').get_by_role('button',name='Pandemic',exact=True).click()
        self.assertIn('2020 Q1',self.view.locator('#periodNow').inner_text())
        self.assertIn('2023 Q1',self.view.locator('#periodNow').inner_text())

    def english(self):
        text=self.view.evaluate("""()=>[document.title,document.body.innerText,
          ...[...document.querySelectorAll('svg text,svg title,svg desc')].map(n=>n.textContent),
          ...[...document.querySelectorAll('[aria-label],[alt],[title]')]].flatMap(n=>
            typeof n==='string'?[n]:['aria-label','alt','title'].map(a=>n.getAttribute(a)||'')).join('\\n')""")
        self.assertIsNone(re.search(r'[\u3400-\u9fff\uf900-\ufaff]',text))

    def screenshot(self,name):
        self.page.mouse.move(2,2)
        self.page.screenshot(path=str(SHOTS/name))
        self.assertFalse(self.view.evaluate('document.documentElement.scrollWidth>innerWidth+1'))

    def moving_shapes(self,from_scene,to_scene):
        self.view.wait_for_function("""()=>{
          const stage=document.querySelector('#regional-stage'),overlay=document.querySelector('#entity-transition');
          const p=Number(overlay.dataset.progress);
          return stage.dataset.transition==='moving'&&p>.12&&p<.48;
        }""")
        self.assertEqual(self.view.locator('#entity-transition').get_attribute('data-from'),from_scene)
        self.assertEqual(self.view.locator('#entity-transition').get_attribute('data-to'),to_scene)
        origin=self.view.locator('#entity-transition').evaluate('n=>({left:n.getBoundingClientRect().left,top:n.getBoundingClientRect().top})')
        first=self.view.locator('#entity-glyphs>g').evaluate_all("""nodes=>{
          return nodes.map(n=>({code:n.dataset.code,d:n.querySelector('path').getAttribute('d'),
            toX:Number(n.dataset.toX),toY:Number(n.dataset.toY)}));
        }""")
        self.assertEqual(sorted(r['code'] for r in first),CODES)
        self.view.wait_for_function("Number(document.querySelector('#entity-transition').dataset.progress)>.57")
        second=self.view.locator('#entity-glyphs>g').evaluate_all("""nodes=>nodes.map(n=>({
          code:n.dataset.code,d:n.querySelector('path').getAttribute('d'),
          toX:Number(n.dataset.toX),toY:Number(n.dataset.toY)}))""")
        before={r['code']:r['d'] for r in first};after={r['code']:r['d'] for r in second}
        self.assertEqual(sorted(after),CODES)
        self.assertTrue(all(before[c]!=after[c] for c in CODES),'Actual path geometry must change')
        self.scene(to_scene)
        # Compare destination coordinates against the real settled chart, by CMA code.
        targets=self.view.evaluate("""({scene,origin})=>{
          const selector=scene==='ranking'?'#f3 .f3dot':'#f5a .f5dot';
          return [...document.querySelectorAll(selector)].map(n=>{
            const m=n.getScreenCTM(),p=new DOMPoint(+n.getAttribute('cx'),+n.getAttribute('cy')).matrixTransform(m);
            return {code:n.dataset.code||n.closest('g.r').dataset.code,x:p.x-origin.left,y:p.y-origin.top};
          });
        }""",{'scene':to_scene,'origin':origin})
        expected={r['code']:r for r in targets}
        for point in second:
            self.assertAlmostEqual(point['toX'],expected[point['code']]['x'],delta=1.5)
            self.assertAlmostEqual(point['toY'],expected[point['code']]['y'],delta=1.5)

    def test_01_real_paths_move_map_to_ranking_to_context_and_reverse(self):
        self.open_regions();self.view.get_by_role('button',name='All years',exact=True).click();self.select_toronto()
        saved=self.state();self.screenshot('map-1440.png')
        self.view.locator('#next-scene').click();self.moving_shapes('map','ranking')
        self.assertEqual(self.view.locator('#f3 g.r').count(),15)
        self.assertEqual(self.view.locator('#f3 g.r.sel').get_attribute('data-code'),'535')
        self.screenshot('ranking-1440.png');self.english()
        self.view.locator('[data-scene=ranking] > .scene-content').evaluate('el=>el.scrollTop=el.scrollHeight')
        self.view.locator('#next-scene').click();self.moving_shapes('ranking','context')
        self.assertEqual(self.view.locator('#f5a .f5dot').count(),15)
        self.assertEqual(self.view.locator('#f5a .f5dot.sel').get_attribute('data-code'),'535')
        self.screenshot('context-1440.png');self.english()
        self.previous('ranking');self.previous('map')
        current=self.state()
        for key in ['period','cma','turn']:self.assertEqual(current[key],saved[key])
        self.assertEqual(self.view.locator('#card h3').inner_text(),'Toronto')
        # A wheel gesture and arrow key use the same continuation.
        self.view.locator('[data-scene=map] > .scene-content').evaluate('el=>el.scrollTop=el.scrollHeight')
        self.page.mouse.move(4,180);self.page.mouse.wheel(0,400);self.scene('ranking')
        self.view.evaluate('document.activeElement?.blur();document.body.focus({preventScroll:true})')
        self.page.keyboard.press('ArrowLeft');self.scene('map')

    def test_02_shared_period_sort_and_unemployment_overlap(self):
        self.open_regions(reduced=True);self.pandemic();self.select_toronto();self.next('ranking')
        for kind in ['cases','name','share']:
            self.view.locator('#sortSel').select_option(kind)
            codes=self.view.locator('#f3 g.r').evaluate_all('nodes=>nodes.map(n=>n.dataset.code)')
            expected=sorted(CODES,key=(lambda c:REFERENCE[c]['name']) if kind=='name'
                            else (lambda c:-REFERENCE[c][kind]))
            self.assertEqual(codes,expected)
        rows=self.view.locator('#f3 g.r').evaluate_all('nodes=>nodes.map(n=>({code:n.dataset.code,text:n.textContent}))')
        for row in rows:
            self.assertIn(f"{REFERENCE[row['code']]['share']:.1f}%",row['text'])
            self.assertIn(f"{REFERENCE[row['code']]['cases']:,.0f}",row['text'])
        self.assertEqual(self.view.locator('#tableWrap tbody tr').count(),15)
        self.next('context')
        toronto=self.view.locator('#f5a .f5hit[data-code="535"]').get_attribute('aria-label')
        self.assertIn('8.7%',toronto);self.assertIn('60.6%',toronto)
        self.assertEqual(self.view.locator('.rho-val').all_text_contents(),['+0.44','+0.14','−0.44'])
        self.previous('ranking');self.previous('map')
        self.assertEqual(self.view.locator('#periodStrip').count(),0)
        self.view.locator('#periodSeg').get_by_role('button',name='All years',exact=True).click()
        self.next('ranking');self.next('context')
        note=self.view.locator('#f5aNote').inner_text()
        self.assertIn('2011 Q1',note);self.assertIn('2026 Q1',note)
        self.assertEqual(self.view.locator('#f5a .f5dot').count(),15)

    def test_03_responsive_reduced_motion_and_resize_keep_current_scene(self):
        self.open_regions(reduced=True);self.pandemic();self.select_toronto()
        for width,height in [(1024,768),(390,844),(320,740)]:
            self.page.set_viewport_size({'width':width,'height':height})
            for name in ['map','ranking','context']:
                if name=='map':
                    self.view.evaluate("window.regionContinuation.showScene('map',{instant:true})")
                    self.scene('map')
                else:self.next(name)
                self.english();self.screenshot(f'{name}-{width}.png')
                self.assertEqual(self.state()['cma'],'535')
                self.assertEqual(self.state()['period']['id'],'during')
                if name=='context':
                    self.view.wait_for_function("""()=>{
                      const host=document.querySelector('#f5a'),svg=host.querySelector('svg');
                      return svg&&Math.abs(host.clientHeight-svg.viewBox.baseVal.height)<2;
                    }""")
                    height=self.view.locator('#f5a').evaluate('n=>n.clientHeight')
                    for _ in range(3):self.view.evaluate('window.regionStory.refresh()')
                    self.page.wait_for_timeout(200)
                    self.assertAlmostEqual(self.view.locator('#f5a').evaluate('n=>n.clientHeight'),height,delta=1)
                    if width<600:
                        self.assertEqual(height,300)
                        self.view.locator('#f5take').scroll_into_view_if_needed()
                        self.scene('context')
                        rect=self.view.locator('#f5take').bounding_box()
                        self.assertGreaterEqual(rect['y'],0)
                        self.assertLessEqual(rect['y']+rect['height'],self.page.viewport_size['height'])
                        self.screenshot(f'context-conclusion-{width}.png')
        self.page.set_viewport_size({'width':1440,'height':1000});self.scene('context')
        self.assertEqual(self.view.locator('#f5a .f5dot').count(),15)
        self.previous('ranking');self.previous('map')

    def test_04_portal_mid_transition_close_cache_nested_escape_and_back_to_time(self):
        self.page.goto(urljoin(BASE,'../teddy-door/'),wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        self.page.locator('header [data-open-chapter=q3]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        q3=self.page.locator('#chapter-frame-q3').element_handle().content_frame()
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='window'&&ChapterBridge.active")
        self.page.wait_for_timeout(350)  # Let the chapter-entry gesture guard settle.
        bounds=self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(bounds['x']+bounds['width']*.12,bounds['y']+bounds['height']*.55)
        self.page.mouse.wheel(0,350)
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening'")
        for body in ['.sun','.moon']:
            q3.wait_for_function("s=>Number(getComputedStyle(document.querySelector(s)).opacity)>.15",arg=body)
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        q3.locator('#continue').click()
        q3.wait_for_function("!document.querySelector('#explore-regions').disabled")
        q3.locator('#explore-regions').click()
        q3.wait_for_function("!document.querySelector('#regional-chapter').inert")
        self.view=q3.locator('#regional-frame').element_handle().content_frame()
        self.scene('map');self.pandemic();self.select_toronto()
        self.view.evaluate('window.__qaDocumentIdentity={}')
        self.view.locator('#next-scene').click()
        self.view.wait_for_function("document.querySelector('#regional-stage').dataset.transition==='moving'&&Number(document.querySelector('#regional-stage').dataset.position)>.15&&Number(document.querySelector('#regional-stage').dataset.position)<.45")
        self.view.evaluate('document.body.tabIndex=-1;document.body.focus({preventScroll:true})')
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.view.wait_for_function('!window.ChapterBridge.active')
        paused=self.view.locator('#regional-stage').get_attribute('data-position')
        self.assertGreater(float(paused),0);self.assertLess(float(paused),1)
        self.page.wait_for_timeout(250)
        self.assertEqual(self.view.locator('#regional-stage').get_attribute('data-position'),paused)
        self.assertAlmostEqual(self.page.locator('video').evaluate('v=>v.currentTime'),14.96,delta=.045)
        self.page.locator('header [data-open-chapter=q3]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.assertTrue(self.view.evaluate('Boolean(window.__qaDocumentIdentity)'))
        self.scene('ranking')
        self.assertEqual(self.state()['cma'],'535');self.assertEqual(self.state()['period']['id'],'during')
        self.view.locator('#f3 g.r[data-code="559"]').hover()
        self.assertNotEqual(self.view.locator('#card h3').text_content(),'Toronto')
        self.next('context');self.previous('ranking');self.previous('map')
        self.assertEqual(self.view.locator('#card h3').inner_text(),'Toronto')
        q3.locator('#back-to-time').click()
        q3.wait_for_function("!document.querySelector('#analysis > .chapter').hidden")
        self.assertEqual(q3.locator('#area .duration-area').count(),4)
        q3.locator('#explore-regions').click()
        q3.wait_for_function("!document.querySelector('#regional-chapter').inert")
        self.scene('map')
        self.assertEqual(self.state()['cma'],'535');self.assertEqual(self.state()['period']['id'],'during')
        self.view.evaluate('document.body.tabIndex=-1;document.body.focus({preventScroll:true})')
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertAlmostEqual(self.page.locator('video').evaluate('v=>v.currentTime'),14.96,delta=.045)

    def test_07_wheel_tail_keeps_the_new_view_readable_and_allows_reversal(self):
        self.open_regions()
        self.page.mouse.move(115,550)
        # Continue a physical wheel cadence through the first transition.
        # Its last forward tick must not immediately start another scene.
        for _ in range(8):
            self.page.mouse.wheel(0,600)
            self.page.wait_for_timeout(260)
            if self.view.locator('#regional-stage').get_attribute('data-transition')=='moving':
                break
        self.scene('ranking')
        self.page.mouse.wheel(0,600)
        self.page.wait_for_timeout(40)
        self.assertEqual(self.view.locator('#regional-stage').get_attribute('data-scene'),'ranking')
        self.assertEqual(self.view.locator('#regional-stage').get_attribute('data-transition'),'settled')
        # Reversing the wheel is a new intent, rather than the previous tail.
        self.page.mouse.wheel(0,-600)
        self.view.wait_for_function("document.querySelector('#regional-stage').dataset.transition==='moving'")
        self.scene('map')


    def test_05_scroll_all_presets_and_reverse_from_figure_five(self):
        self.open_regions(reduced=True)
        self.page.set_viewport_size({'width':1360,'height':590})
        self.select_toronto()
        periods=['latest','post','during','pre','all']

        def panel(scene):
            return self.view.locator(f'section[data-scene="{scene}"] > .scene-content')

        def wheel(scene, direction):
            self.page.wait_for_timeout(220)
            box=panel(scene).bounding_box()
            self.page.mouse.move(box['x']+10,box['y']+40)
            self.page.mouse.wheel(0,direction*800)

        def edge(scene, bottom):
            panel(scene).evaluate('''(el,bottom)=>{
                el.scrollTop=bottom?el.scrollHeight:0;
                el.querySelectorAll('.stab-panel').forEach(node=>node.scrollTop=bottom?node.scrollHeight:0);
            }''',bottom)

        for i,period in enumerate(periods):
            self.assertEqual(self.state()['period']['id'],period)
            self.assertEqual(self.state()['cma'],'535')
            edge('map',True);wheel('map',1);self.scene('ranking')
            edge('ranking',False)
            self.assertTrue(panel('ranking').evaluate('el=>el.scrollHeight>el.clientHeight+2'))
            wheel('ranking',1)
            self.assertEqual(self.state()['period']['id'],period)
            edge('ranking',True);wheel('ranking',1);self.scene('context')
            self.assertEqual(self.state()['period']['id'],period)
            self.assertEqual(self.view.locator('#f5a .f5dot').count(),15)
            self.assertEqual(self.view.locator('#f5a .f5dot.sel').get_attribute('data-code'),'535')
            self.assertEqual(self.view.locator('.rho-val').all_text_contents(),['+0.44','+0.14','−0.44'])
            if period=='pre':
                self.assertIn('2011 Q1',self.view.locator('#f5aNote').inner_text())
            if i<len(periods)-1:
                edge('context',True);wheel('context',1);self.scene('map')

        for i in range(len(periods)-1,0,-1):
            self.assertEqual(self.state()['period']['id'],periods[i])
            edge('context',False);wheel('context',-1);self.scene('ranking')
            edge('ranking',False);wheel('ranking',-1);self.scene('map')
            edge('map',False);wheel('map',-1);self.scene('context')
            self.assertTrue(panel('context').evaluate('el=>el.scrollHeight-el.clientHeight-el.scrollTop<3'))
        self.assertEqual(self.state()['period']['id'],'latest')


    def test_06_period_buttons_update_the_current_figure_in_place(self):
        self.open_regions()
        # Force a half-pixel target between the first and last scenes.
        self.view.locator('#regional-journey').evaluate(
            'el=>el.style.height=(el.offsetHeight+1)+"px"')
        self.select_toronto()
        self.next('ranking')
        self.pandemic()
        self.scene('ranking')
        self.assertEqual(self.state()['period']['id'],'during')
        self.assertIn('2020 Q1',self.view.locator('#f3Period').inner_text())
        self.next('context')
        self.view.get_by_role('button',name='After pandemic',exact=True).click()
        self.scene('context')
        self.assertEqual(self.state()['period']['id'],'post')
        self.assertEqual(self.view.locator('#f5aPeriod').inner_text(),'2023 Q2 – 2026 Q1')
        self.assertIn('Ontario 46.9%',self.view.locator('#f5a').inner_text())
        self.assertEqual(self.view.locator('#f5a .f5dot.sel').get_attribute('data-code'),'535')
        self.assertEqual(self.view.locator('.rho-val').all_text_contents(),['+0.44','+0.14','−0.44'])


if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(ContinuationTests))
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.errors)-len(result.failures),
                      'failures':len(result.failures),'errors':len(result.errors),'screenshots':str(SHOTS)}))
    raise SystemExit(not result.wasSuccessful())
