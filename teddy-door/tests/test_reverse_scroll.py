#!/usr/bin/env python3
"""Real light-wheel regression for returning from readers to the film.

Uses the same Range server and SCROLL_JOURNEY_URL as test_scroll_journey.py.
Chromium verifies input routing; these checks do not claim native Safari coverage.
"""
import json
from pathlib import Path
import sys
import unittest

from test_scroll_journey import ScrollJourneyTests

OUT = Path('/tmp/reverse-scroll-qa')


class ReverseScrollTests(ScrollJourneyTests):
    def setUp(self):
        super().setUp()
        OUT.mkdir(parents=True, exist_ok=True)

    def light_wheel(self, delta, frame, pause=30, x=.99, y=.35):
        self.page.mouse.move(*self.point(frame, x, y))
        self.page.mouse.wheel(0, delta)
        self.page.wait_for_timeout(pause)

    def gentle_exit(self, frame, chapter, x=.99, y=.35):
        # Eight separate light gestures total 120px. The former implementation
        # discarded each 15px burst at the 220ms idle reset and never exited.
        samples = []
        for _ in range(8):
            for _ in range(5):
                if self.closed():
                    break
                self.light_wheel(-3, frame, x=x, y=y)
            self.page.wait_for_timeout(320)
            samples.append({'open':self.opened(chapter), 'readerY':frame.evaluate('scrollY')})
            if self.closed():
                break
        (OUT/f'{chapter}-light-exit.json').write_text(json.dumps(samples, indent=2))
        self.assertTrue(self.closed(), f'{chapter}: light upward gestures must exit the reader: {samples}')
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'), '-1')
        self.page.wait_for_timeout(350)
        self.assertTrue(self.closed(), 'Releasing the gesture must not reopen the reader')
        self.assertTrue(self.page.evaluate("""c=>{const gate=storyPlayback.readers.find(r=>r.id===c).focus;
          const j=document.querySelector('#journey');return (scrollY-j.offsetTop)/(j.offsetHeight-innerHeight)<gate}""", chapter))

    def read_back_to_top(self, frame):
        self.light_wheel(160, frame, pause=150)
        frame.wait_for_function('scrollY>30')
        for _ in range(80):
            if frame.evaluate('scrollY<=2'):
                break
            self.light_wheel(-8, frame)
        self.assertLessEqual(frame.evaluate('scrollY'), 2, 'Real upward wheel input must reach the top without Home')
        self.page.wait_for_timeout(320)

    def forward_reentry(self, chapter):
        self.wheel_until(lambda:self.opened(chapter), delta=80, attempts=8,
                         label='Forward film reentry '+chapter)
        return self.reader(chapter)

    def parent_wheel(self, chapter, delta, point=None):
        frame = self.page.locator('#chapter-frame-'+chapter)
        x,y = point or self.point(frame.element_handle().content_frame(), .99, .35)
        return frame.evaluate("""(node,o)=>{const event=new WheelEvent('wheel',{
          bubbles:true,cancelable:true,deltaY:o.delta,clientX:o.x,clientY:o.y});
          node.dispatchEvent(event);return event.defaultPrevented;}""", {'delta':delta,'x':x,'y':y})

    def film_position(self):
        return self.page.evaluate('({y:scrollY,time:document.querySelector("video").currentTime})')

    def assert_film_unchanged(self, before):
        after=self.film_position()
        self.assertAlmostEqual(after['y'],before['y'],delta=1)
        self.assertAlmostEqual(after['time'],before['time'],delta=.045)

    def test_01_q2_chart_at_top_exits_and_forward_reentry_can_reverse(self):
        self.open(reduced=True)
        q2=self.reader('q2',manual=True)
        self.read_back_to_top(q2)
        # The top-of-reader exit must outrank the treemap's year wheel handler.
        q2.locator('#fig1').focus()
        self.page.keyboard.press('End')
        # Focusing the figure can scroll it into view. Restore the top-edge
        # precondition after selecting the year; ordinary return was read above.
        q2.evaluate("scrollTo({top:0,behavior:'instant'})")
        self.assertLessEqual(q2.evaluate('scrollY'),2)
        selected=q2.locator('#tNow').inner_text()
        box=q2.locator('#f1').bounding_box()
        x=box['x']+box['width']*.5
        y=max(80,min(self.page.viewport_size['height']-80,box['y']+100))
        self.page.mouse.move(x,y)
        self.page.mouse.wheel(0,-3)
        self.page.wait_for_timeout(200)
        self.assertTrue(self.closed(),'A light upward wheel on the treemap at document top must exit')
        self.assertEqual(q2.locator('#tNow').inner_text(),selected,'Exit must retain the selected year')
        self.page.wait_for_timeout(350)
        q2=self.forward_reentry('q2')
        self.assertLessEqual(q2.evaluate('scrollY'),2)
        self.gentle_exit(q2,'q2')
        q2=self.forward_reentry('q2')
        self.assertLessEqual(q2.evaluate('scrollY'),2)
        selected=q2.locator('#tNow').inner_text()
        # A full wheel step must not also change the cached year in the later
        # window-capture map handler after the bridge has claimed the exit.
        self.light_wheel(-120,q2,pause=200)
        self.assertTrue(self.closed(),'A strong upward wheel at the top must exit')
        self.assertEqual(q2.locator('#tNow').inner_text(),selected,'Exit must not also move the year backwards')

    def test_02_q1_reaches_top_by_small_wheels_then_exits_after_release(self):
        self.open()
        q1=self.reader('q1',manual=True)
        self.read_back_to_top(q1)
        self.gentle_exit(q1,'q1')
        q1=self.forward_reentry('q1')
        self.gentle_exit(q1,'q1')

    def test_03_q3_question_returns_to_window_then_light_wheel_exits(self):
        self.open(reduced=True)
        q3=self.reader('q3',manual=True)
        self.page.wait_for_timeout(400)
        self.light_wheel(80,q3,pause=100)
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.page.wait_for_timeout(320)
        for _ in range(8):
            if q3.locator('#intro').get_attribute('data-stage')=='window': break
            self.light_wheel(-8,q3)
        self.assertEqual(q3.locator('#intro').get_attribute('data-stage'),'window')
        self.page.wait_for_timeout(320)
        self.gentle_exit(q3,'q3')
        q3=self.forward_reentry('q3')
        self.assertEqual(q3.locator('#intro').get_attribute('data-stage'),'window')
        self.gentle_exit(q3,'q3')

    def test_04_outer_q2_wheel_reaches_chart_or_document_once(self):
        self.open(reduced=True)
        q2=self.reader('q2',manual=True)
        q2.locator('#fig1').focus()
        self.page.keyboard.press('End')
        for _ in range(3): q2.locator('#previousYear').click()
        before_year=int(q2.locator('#tNow').inner_text().split()[0])
        box=q2.locator('#f1').bounding_box()
        point=(box['x']+box['width']*.5,max(80,min(850,box['y']+100)))
        before_scroll=q2.evaluate('scrollY');film=self.film_position()
        self.assertTrue(self.parent_wheel('q2',120,point))
        q2.wait_for_function('year=>parseInt(document.querySelector("#tNow").textContent)===year',arg=before_year+1)
        self.page.wait_for_timeout(160)
        self.assertEqual(int(q2.locator('#tNow').inner_text().split()[0]),before_year+1)
        # The first forward year step intentionally aligns the whole map.
        aligned_scroll=q2.evaluate('scrollY')
        self.assertGreaterEqual(aligned_scroll,before_scroll)
        self.assertGreaterEqual(q2.locator('#fig1').evaluate('n=>n.getBoundingClientRect().top'),-2)
        self.assertTrue(q2.locator('#fig1').evaluate('n=>n.getBoundingClientRect().bottom<=innerHeight+2'))
        self.assertTrue(q2.evaluate("document.querySelector('.story-slide').getBoundingClientRect().top>=innerHeight-2"))
        # Page-wide gestures outside the blocks advance exactly one year, with
        # no extra document scrolling from the synthetic parent relay.
        for year in (before_year+2,before_year+3):
            self.assertTrue(self.parent_wheel('q2',120))
            q2.wait_for_function('year=>parseInt(document.querySelector("#tNow").textContent)===year',arg=year)
            self.page.wait_for_timeout(160)
            self.assertEqual(int(q2.locator('#tNow').inner_text().split()[0]),year)
            self.assertAlmostEqual(q2.evaluate('scrollY'),aligned_scroll,delta=2)
        self.assertTrue(q2.locator('#nextYear').is_disabled(),'The fixture must reach the final year before page scrolling')
        self.assertTrue(self.parent_wheel('q2',120))
        q2.wait_for_function('y=>Math.abs(scrollY-y)<2',arg=aligned_scroll+120)
        self.page.wait_for_timeout(120)
        self.assertAlmostEqual(q2.evaluate('scrollY'),aligned_scroll+120,delta=2)
        self.assertEqual(int(q2.locator('#tNow').inner_text().split()[0]),before_year+3)
        self.assert_film_unchanged(film)

    def test_05_outer_q3_wheel_routes_once_through_the_nested_region(self):
        self.open(reduced=True)
        q3=self.reader('q3',manual=True)
        self.page.wait_for_timeout(400)
        film=self.film_position()
        self.assertTrue(self.parent_wheel('q3',80))
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.page.wait_for_timeout(150)
        self.assertEqual(q3.locator('#intro').get_attribute('data-stage'),'question','One relay cannot skip a local scene')
        self.page.wait_for_timeout(320)
        self.assertTrue(self.parent_wheel('q3',80))
        q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        regions=self.to_q3_map(q3)
        self.page.wait_for_timeout(350)
        content=regions.locator('.regional-scene[data-scene="map"] > .scene-content')
        # The map has a small amount of local reading below the viewport.
        # A relayed event must consume it before advancing the whole scene.
        for _ in range(8):
            state=content.evaluate('n=>({top:n.scrollTop,max:n.scrollHeight-n.clientHeight})')
            if state['max']-state['top']<=2: break
            expected=min(state['max'],state['top']+80)
            self.assertTrue(self.parent_wheel('q3',80,self.point(regions,.08,.7)))
            regions.wait_for_function("y=>Math.abs(document.querySelector('.regional-scene[data-scene=map] > .scene-content').scrollTop-y)<2",arg=expected)
            self.assertTrue(self.local_scene(regions,'map','latest'),'Nested content must be read before the scene changes')
            self.page.wait_for_timeout(320)
        self.assertLessEqual(content.evaluate('n=>n.scrollHeight-n.clientHeight-n.scrollTop'),2)
        self.assertTrue(self.parent_wheel('q3',80,self.point(regions,.08,.7)))
        regions.wait_for_function("document.querySelector('#regional-stage').dataset.scene==='ranking'")
        self.page.wait_for_timeout(150)
        self.assertTrue(self.local_scene(regions,'ranking','latest'),'One nested relay must advance exactly one scene')
        self.page.wait_for_timeout(320)
        self.assertTrue(self.parent_wheel('q3',-80,self.point(regions,.08,.7)))
        regions.wait_for_function("document.querySelector('#regional-stage').dataset.scene==='map'")
        self.assert_film_unchanged(film)

    def test_06_released_reverse_input_reaches_the_previous_question_end(self):
        self.open(reduced=True)
        q3=self.reader('q3',manual=True)
        self.page.wait_for_timeout(400)
        self.gentle_exit(q3,'q3')
        self.page.wait_for_timeout(400)
        self.page.mouse.move(*self.point(None,.99,.35))
        for _ in range(800):
            if self.opened('q1'): break
            self.page.mouse.wheel(0,-8)
            self.page.wait_for_timeout(16)
        self.assertTrue(self.opened('q1'),'Small reverse film input must reach the previous question')
        q1=self.reader('q1')
        q1.wait_for_function('document.documentElement.scrollHeight-innerHeight-scrollY<=2')
        before=q1.evaluate('scrollY')
        self.page.wait_for_timeout(320)
        self.light_wheel(-8,q1,pause=100)
        self.assertAlmostEqual(q1.evaluate('scrollY'),before-8,delta=2)
        self.assertTrue(self.opened('q1'),'After release, the previous chapter must read backwards from its end')

    def test_07_q2_native_page_wheel_keeps_map_until_final_year(self):
        for height,reduced in ((1000,False),(1000,True),(1250,False)):
            with self.subTest(height=height,reduced_motion=reduced):
                self.page.set_viewport_size({'width':1440,'height':height})
                self.page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
                self.open(reduced=reduced)
                q2=self.reader('q2',manual=True)
                self.assertTrue(q2.locator('#tNow').inner_text().startswith('2003 Q1'))
                film=self.film_position()
                aligned_scroll=None
                for year in (2004,2005):
                    # Genuine wheel input over the page margin, outside fig1.
                    self.light_wheel(120,q2,pause=400)
                    q2.wait_for_function('year=>parseInt(document.querySelector("#tNow").textContent)===year',arg=year)
                    self.assertTrue(q2.locator('#fig1').evaluate('n=>{const r=n.getBoundingClientRect();return r.top>=-2&&r.bottom<=innerHeight+2}'),
                                    'Year navigation must keep the whole map readable')
                    if aligned_scroll is not None:
                        self.assertAlmostEqual(q2.evaluate('scrollY'),aligned_scroll,delta=2,
                                               msg='The second year must not accidentally enter the story')
                    aligned_scroll=q2.evaluate('scrollY')
                q2.locator('#fig1').focus()
                self.page.keyboard.press('End')
                self.assertTrue(q2.locator('#nextYear').is_disabled())
                self.light_wheel(120,q2,pause=400)
                q2.wait_for_function('y=>scrollY>y+20',arg=aligned_scroll)
                self.assertTrue(self.opened('q2'),'The final map year releases to the Q2 story, not the film')
                self.assert_film_unchanged(film)


if __name__=='__main__':
    names=sys.argv[1:] or [f'ReverseScrollTests.{name}' for name in sorted(ReverseScrollTests.__dict__) if name.startswith('test_')]
    suite=unittest.defaultTestLoader.loadTestsFromNames(names,module=sys.modules[__name__])
    result=unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.failures)-len(result.errors),
                      'failures':len(result.failures),'errors':len(result.errors),'artifacts':str(OUT),
                      'engine':'Chromium; native Safari unavailable'}))
    raise SystemExit(not result.wasSuccessful())
