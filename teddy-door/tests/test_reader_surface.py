#!/usr/bin/env python3
"""Cached readers must remain visible when an ancestor receives a scroll request.

Uses the real Q2 → Q1 → reverse-Q2 journey. The probes only call browser scroll
APIs; they do not modify layout styles or switch the active chapter themselves.
Run with the Range server and SCROLL_JOURNEY_URL, as for test_scroll_journey.py.
"""
from io import BytesIO
import json
from pathlib import Path
import sys
import unittest
from PIL import Image

from test_q2_reentry import Q2ReentryTests

OUT = Path('/tmp/reader-surface-qa')


class ReaderSurfaceTests(Q2ReentryTests):
    def surface(self):
        return self.page.evaluate("""()=>({
          open:document.querySelector('#chapter-dialog').open,
          chapter:document.querySelector('#chapter-dialog').dataset.chapter,
          hit:document.elementFromPoint(innerWidth*.5,innerHeight*.5)?.id,
          nodes:['#chapter-dialog','.chapter-frames','#chapter-frame-q2','#chapter-frame-q1'].map(selector=>{
            const node=document.querySelector(selector),style=getComputedStyle(node);
            return {selector,scrollLeft:node.scrollLeft,scrollWidth:node.scrollWidth,
              clientWidth:node.clientWidth,rect:node.getBoundingClientRect().toJSON(),
              visibility:style.visibility,inert:node.inert};
          })})""")

    def assert_surface(self, name):
        state=self.surface()
        raw=self.page.screenshot(path=str(OUT/(name+'.png')))
        image=Image.open(BytesIO(raw)).convert('RGB')
        view=next(node for node in state['nodes'] if node['selector']=='.chapter-frames')
        active=next(node for node in state['nodes'] if node['selector']=='#chapter-frame-q2')
        crop=image.crop((0,int(view['rect']['top'])+2,image.width,image.height))
        light=sum(count for count,rgb in crop.getcolors(crop.width*crop.height) if min(rgb)>230)
        state['lightFraction']=light/(crop.width*crop.height)
        (OUT/(name+'.json')).write_text(json.dumps(state,indent=2))
        self.assertTrue(state['open'])
        self.assertEqual(state['chapter'],'q2')
        self.assertEqual(view['scrollLeft'],0,'The reader viewport must not scroll its active surface away')
        self.assertEqual(state['hit'],'chapter-frame-q2','Q2 must remain under the reader, not its dark parent')
        self.assertAlmostEqual(active['rect']['left'],view['rect']['left'],delta=1)
        self.assertAlmostEqual(active['rect']['right'],view['rect']['right'],delta=1)
        self.assertFalse(active['inert'])
        self.assertEqual(active['visibility'],'visible')
        self.assertGreater(state['lightFraction'],.65,'The light Q2 document must still paint below the header')

    def test_01_cached_q2_cannot_be_displaced_by_scroll_requests(self):
        OUT.mkdir(parents=True,exist_ok=True)
        self.journey('surface-cache',160)
        self.assert_surface('baseline')
        requests={
            'wrapper-positive':"const n=document.querySelector('.chapter-frames');n.scrollLeft=n.clientWidth",
            'wrapper-negative':"const n=document.querySelector('.chapter-frames');n.scrollLeft=-n.clientWidth",
            'inactive-q1-into-view':"document.querySelector('#chapter-frame-q1').scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})",
            'iframe-scroll':"const n=document.querySelector('#chapter-frame-q2');n.scrollLeft=n.clientWidth",
            'dialog-scroll':"const n=document.querySelector('#chapter-dialog');n.scrollLeft=n.clientWidth",
        }
        for name,script in requests.items():
            with self.subTest(request=name):
                try:
                    self.page.evaluate(script)
                    self.page.wait_for_timeout(100)
                    self.assert_surface(name)
                finally:
                    self.page.evaluate("""()=>{
                      for(const selector of ['#chapter-dialog','.chapter-frames','#chapter-frame-q2'])
                        document.querySelector(selector).scrollLeft=0;
                    }""")
                    self.page.wait_for_timeout(60)

        # Older engines can fall back to overflow:hidden. Parking inactive
        # frames on the negative side must also eliminate its scrollable range.
        previous=self.page.evaluate("""()=>{
          const node=document.querySelector('.chapter-frames'),before=node.style.overflow;
          node.style.overflow='hidden';return before;
        }""")
        try:
            for name in ['wrapper-positive','inactive-q1-into-view']:
                with self.subTest(request='hidden-fallback-'+name):
                    view=next(node for node in self.surface()['nodes'] if node['selector']=='.chapter-frames')
                    self.assertLessEqual(view['scrollWidth'],view['clientWidth'])
                    self.page.evaluate(requests[name])
                    self.page.wait_for_timeout(100)
                    self.assert_surface('hidden-fallback-'+name)
        finally:
            self.page.evaluate("""before=>{
              const node=document.querySelector('.chapter-frames');
              node.style.overflow=before;node.scrollLeft=0;
            }""",previous)


def load_tests(loader,tests,pattern):
    # Reuse browser/journey helpers without rerunning their unrelated cases.
    return loader.loadTestsFromNames(
        [f'ReaderSurfaceTests.{name}' for name in ReaderSurfaceTests.__dict__ if name.startswith('test_')],
        module=sys.modules[__name__])


if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(load_tests(unittest.defaultTestLoader,None,None))
    print(json.dumps({'tests':result.testsRun,'failures':len(result.failures),
                      'errors':len(result.errors),'artifacts':str(OUT)}))
    raise SystemExit(not result.wasSuccessful())
