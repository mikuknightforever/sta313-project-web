#!/usr/bin/env python3
"""Visual regression for Q2's cached return after reading Q1.

Run with the repository Range server and SCROLL_JOURNEY_URL. These Chromium
checks cover geometry, hit testing and actual screenshot pixels; they do not
claim native Safari reproduction.
"""
from io import BytesIO
import json
from pathlib import Path
import sys
import unittest
from PIL import Image

from test_scroll_journey import ScrollJourneyTests

OUT = Path('/tmp/q2-reentry-qa')


class Q2ReentryTests(ScrollJourneyTests):
    def setUp(self):
        super().setUp()
        OUT.mkdir(parents=True, exist_ok=True)
        self.page.set_viewport_size({'width':2000,'height':1250})
        self.samples = {}

    def input(self, delta, frame=None):
        self.page.mouse.move(*self.point(frame,.99,.5))
        self.page.mouse.wheel(0,delta)
        self.page.wait_for_timeout(self.cadence)

    def advance(self, predicate, delta, frame=None):
        for _ in range(200):
            if predicate(): return
            self.input(delta,frame)
        self.fail('Wheel destination not reached: '+json.dumps(self.diagnostic()))

    def snapshot(self,q2):
        root=self.page.evaluate("""()=>({dialog:{...document.querySelector('#chapter-dialog').dataset},
          viewport:[innerWidth,innerHeight],overlay:Boolean(document.querySelector('#q2-map-transition')),
          hit:document.elementFromPoint(innerWidth*.5,innerHeight*.5)?.id,
          frames:[...document.querySelectorAll('.chapter-frame')].map(n=>{const s=getComputedStyle(n);return {
            id:n.id,rect:n.getBoundingClientRect().toJSON(),dataset:{...n.dataset},inert:n.inert,
            display:s.display,visibility:s.visibility,opacity:s.opacity,zIndex:s.zIndex}})})""")
        child=q2.evaluate("""()=>({viewport:[innerWidth,innerHeight],y:scrollY,
          max:document.documentElement.scrollHeight-innerHeight,scene:window.__scene,
          active:ChapterBridge.active,identity:window.__qaQ2Document,
          events:window.__qaQ2Events||[],
          nodes:['body','.story-slide','#story','#scG','#scChart','#scChart svg','.explore-step .step-card','.step.on .step-card'].map(selector=>{
            const n=document.querySelector(selector),s=getComputedStyle(n),r=n.getBoundingClientRect();
            const x=Math.max(1,Math.min(innerWidth-1,r.left+r.width/2));
            const y=Math.max(1,Math.min(innerHeight-1,r.top+r.height/2));
            const hit=document.elementFromPoint(x,y);
            return {selector,rect:r.toJSON(),dataset:{...n.dataset},display:s.display,visibility:s.visibility,
              opacity:s.opacity,background:s.backgroundColor,transform:s.transform,translate:s.translate,scale:s.scale,
              hit:hit?.tagName+'#'+hit?.id,containsHit:n.contains(hit)}})})""")
        return {'root':root,'child':child}

    def assert_visible_q2(self,q2,label,scene=6,card='.explore-step .step-card'):
        state=self.snapshot(q2)
        self.samples[label]=state
        root,child=state['root'],state['child']
        active=next(f for f in root['frames'] if f['id']=='chapter-frame-q2')
        self.assertEqual(root['hit'],'chapter-frame-q2','The visible reader must own hit testing, not a cached sibling or overlay')
        self.assertEqual(root['dialog']['chapter'],'q2')
        self.assertFalse(root['overlay'],'No paper canvas may obscure a reverse entry')
        self.assertNotIn('paperEntry',active['dataset'])
        self.assertFalse(active['inert'])
        self.assertEqual(active['visibility'],'visible')
        self.assertNotEqual(active['display'],'none')
        self.assertGreater(float(active['opacity']),.99)
        for sibling in root['frames']:
            if sibling['id']==active['id']: continue
            self.assertTrue(sibling['inert'])
            a,b=active['rect'],sibling['rect']
            overlap=max(0,min(a['right'],b['right'])-max(a['left'],b['left']))*max(0,min(a['bottom'],b['bottom'])-max(a['top'],b['top']))
            self.assertLessEqual(overlap,1,'An inactive cached frame must not cover the active reader surface')
        self.assertAlmostEqual(active['rect']['width'],child['viewport'][0],delta=1)
        self.assertAlmostEqual(active['rect']['height'],child['viewport'][1],delta=1)
        self.assertGreater(child['viewport'][1],1000)
        self.assertTrue(child['active'])
        self.assertEqual(child['scene'],scene)
        for selector in ['#scG','#scChart','#scChart svg',card]:
            node=next(n for n in child['nodes'] if n['selector']==selector)
            rect=node['rect']
            self.assertEqual(node['visibility'],'visible',selector)
            self.assertGreater(float(node['opacity']),.99,selector)
            self.assertGreater(min(child['viewport'][1],rect['bottom'])-max(0,rect['top']),100,selector)
            self.assertGreater(rect['width'],200,selector)
            self.assertTrue(node['containsHit'],selector+' must be reachable at its visible center')
        raw=self.page.screenshot(path=str(OUT/(label+'.png')))
        image=Image.open(BytesIO(raw)).convert('RGB')
        body=image.crop((0,int(active['rect']['top'])+5,image.width,image.height))
        colors=body.getcolors(body.width*body.height)
        light=sum(count for count,(r,g,b) in colors if min(r,g,b)>230)
        chart=next(n['rect'] for n in child['nodes'] if n['selector']=='#scChart')
        chart_pixels=image.crop((max(0,int(chart['left']+active['rect']['left'])),
                                 max(0,int(chart['top']+active['rect']['top'])),
                                 min(image.width,int(chart['right']+active['rect']['left'])),
                                 min(image.height,int(chart['bottom']+active['rect']['top']))))
        chart_colors=chart_pixels.getcolors(chart_pixels.width*chart_pixels.height)
        if scene==6:
            colored=sum(count for count,(r,g,b) in chart_colors
                        if (r>180 and r-g>35 and r-b>35) or (b>140 and b-r>35))
        else:
            colored=sum(count for count,rgb in chart_colors if max(rgb)-min(rgb)>35 and min(rgb)<200)
        state['pixels']={'lightFraction':light/(body.width*body.height),'coloredPixels':colored}
        self.assertGreater(state['pixels']['lightFraction'],.65,'The frame must paint its light page, not the dark parent surface')
        self.assertGreater(colored,150,'Actual chart marks must be painted, not merely a blank light frame')

    def journey(self,name,cadence):
        # Let the first reading gesture settle before interacting with its
        # controls. The fast case exercises Q1 and the entire return journey.
        self.cadence=160
        try:
            self.open()
            self.advance(lambda:self.opened('q2'),900)
            q2=self.reader('q2')
            identity=q2.evaluate("window.__qaQ2Document=crypto.randomUUID()")
            self.advance(lambda:q2.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY<=2'),1200,q2)
            q2.wait_for_function('window.__scene===6')
            q2.locator('#period').get_by_role('button',name='During',exact=True).click()
            q2.locator('#cmaSel').select_option('532')
            q2.wait_for_function("document.querySelector('#scCard h3').textContent==='Oshawa'")
            self.page.wait_for_timeout(800)
            self.assert_visible_q2(q2,name+'-first-end')
            before=self.snapshot(q2)
            q2.evaluate("""()=>{window.__qaQ2Events=[];
              const note=(type,data={})=>__qaQ2Events.push({type,at:performance.now(),y:scrollY,
                max:document.documentElement.scrollHeight-innerHeight,...data});
              document.addEventListener('chapter:scroll-entry',e=>note('entry',e.detail));
              addEventListener('wheel',e=>note('wheel',{delta:e.deltaY}),true);
              addEventListener('scroll',()=>note('scroll'));}""")
            self.cadence=cadence
            self.advance(self.closed,500,q2)
            self.advance(lambda:self.opened('q1'),900)
            q1=self.reader('q1')
            self.advance(lambda:q1.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY<=2'),1200,q1)
            self.samples['inactive']=self.snapshot(q2)
            inactive=self.samples['inactive']['child']
            self.assertEqual(inactive['viewport'],before['child']['viewport'],'Deactivation must preserve the cached layout size')
            self.assertFalse(inactive['active'])
            self.page.wait_for_timeout(400)
            self.advance(self.closed,-1200,q1)
            self.advance(lambda:self.opened('q2'),-800)
            q2=self.reader('q2')
            self.samples['return-before-wait']=self.snapshot(q2)
            # A fast upward gesture can have a real tail event after entry.
            # Check that entry restored the end, then honor that reading input.
            self.page.wait_for_timeout(800)
            returned=self.snapshot(q2)['child']
            entry=next(e for e in reversed(returned['events']) if e['type']=='entry')
            self.assertEqual(entry['edge'],'end')
            self.assertAlmostEqual(entry['y'],entry['max'],delta=2)
            self.assertAlmostEqual(returned['max'],entry['max'],delta=2)
            tail=[e for e in returned['events'] if e['type']=='wheel' and e['at']>entry['at']]
            self.assertTrue(all(e['delta']<0 for e in tail))
            self.assertAlmostEqual(returned['y'],entry['y']+sum(e['delta'] for e in tail),delta=2,
                                   msg='Only actual upward input may move the restored reader away from its end')
            if tail:
                self.assert_visible_q2(q2,name+'-gesture-tail',scene=returned['scene'],card='.step.on .step-card')
                self.input(entry['max']-returned['y'],q2)
                q2.wait_for_function('document.documentElement.scrollHeight-innerHeight-scrollY<=2&&window.__scene===6')
                self.page.wait_for_timeout(800)
            self.assertEqual(q2.evaluate('window.__qaQ2Document'),identity,'Return must retain the same cached document')
            self.assertEqual(q2.locator('#cmaSel').input_value(),'532')
            self.assertEqual(q2.locator('#period').get_by_role('button',name='During',exact=True).get_attribute('aria-pressed'),'true')
            self.assert_visible_q2(q2,name+'-reopened')
            self.page.wait_for_timeout(700)
            self.assert_visible_q2(q2,name+'-settled')
            previous=q2.evaluate('scrollY')
            film=self.page.evaluate('scrollY')
            self.input(-80,q2)
            q2.wait_for_function('y=>Math.abs(scrollY-y)<2',arg=previous-80)
            self.assertAlmostEqual(self.page.evaluate('scrollY'),film,delta=1)
            self.assert_visible_q2(q2,name+'-reading-back')
        finally:
            if 'q2' in locals():
                self.samples['final-state']=self.snapshot(q2)
                self.page.screenshot(path=str(OUT/(name+'-final-state.png')))
            (OUT/(name+'-regression.json')).write_text(json.dumps(self.samples,indent=2))

    def test_01_cached_q2_is_painted_after_ordinary_q1_reverse_journey(self):
        self.journey('ordinary',160)

    def test_02_cached_q2_is_painted_after_fast_q1_reverse_journey(self):
        self.journey('fast',25)


def load_tests(loader,tests,pattern):
    # Reuse the existing browser helpers without rerunning their unrelated suite.
    return loader.loadTestsFromNames([f'Q2ReentryTests.{n}' for n in sorted(Q2ReentryTests.__dict__) if n.startswith('test_')],module=sys.modules[__name__])


if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromNames(sys.argv[1:],module=sys.modules[__name__]) if sys.argv[1:] else load_tests(unittest.defaultTestLoader,None,None)
    result=unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.failures)-len(result.errors),
                      'failures':len(result.failures),'errors':len(result.errors),'artifacts':str(OUT),
                      'engine':'Chromium; native Safari unavailable'}))
    raise SystemExit(not result.wasSuccessful())
