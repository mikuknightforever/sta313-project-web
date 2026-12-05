#!/usr/bin/env python3
"""Read the whole site with real wheel input and a stationary mouse pointer.

Run against static_server.py with SCROLL_JOURNEY_URL; set STATIONARY_DEVICE_SCALE
to test desktop scaling (for example 1.25). No reader shortcuts,
scripted scroll positions, boundary messages, or Home/End keys establish the
journey. The tall desktop viewport also exercises the map paper handoff.
"""
import json
import os
from pathlib import Path
import unittest

from playwright.sync_api import sync_playwright


BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')
OUTPUT = Path(os.environ.get('STATIONARY_JOURNEY_OUTPUT', '/tmp/stationary-wheel-journey'))
DEVICE_SCALE = float(os.environ.get('STATIONARY_DEVICE_SCALE', '1'))

STATE = """() => {
  const dialog=document.querySelector('#chapter-dialog'),video=document.querySelector('video');
  const frames=[...document.querySelectorAll('[data-reader-chapter]')].map(frame=>{
    const w=frame.contentWindow,d=frame.contentDocument;
    const regional=d?.querySelector('#regional-frame')?.contentWindow;
    const stage=regional?.document.querySelector('#regional-stage');
    const continuation=regional?.regionContinuation?.getState();
    const intro=d?.querySelector('#intro'),room=d?.querySelector('.room'),enter=d?.querySelector('#enter');
    const enterStyle=enter?w.getComputedStyle(enter):null;
    return {id:frame.dataset.readerChapter,ready:frame.dataset.ready,inert:frame.inert,
      active:w?.ChapterBridge?.active,scroll:w?.scrollY,
      max:Math.max(0,(d?.documentElement?.scrollHeight||0)-(w?.innerHeight||0)),
      year:d?.querySelector('#tNow')?.textContent,finalYear:d?.querySelector('#nextYear')?.disabled,
      storyTop:d?.querySelector('.story-slide')?.getBoundingClientRect().top,
      height:w?.innerHeight,scene:w?.__scene,intro:d?.querySelector('#intro')?.dataset.stage,
      openingTime:w?.q3StoryFlow?.getState().openingTime,entryReceived:Boolean(w?.__journeyEntry),
      introVisible:Boolean(intro&&!intro.hidden),roomOpacity:room?Number(w.getComputedStyle(room).opacity):null,
      windowPrompt:Boolean(enter&&!enter.hidden&&enterStyle.display!=='none'&&enterStyle.visibility!=='hidden'),
      regionalBusy:w?.q3RegionsFlow?.getState().busy,
      regional:stage?{...stage.dataset,period:regional.regionStory?.getState().period.id,
        moving:Boolean(continuation?.transition),periodChanging:continuation?.periodChanging}:null,
      wheels:w?.__journeyWheels?.slice(-2)};
  });
  return {scroll:scrollY,deviceScale:devicePixelRatio,film:{time:video.currentTime,seeking:video.seeking,
    stage:{...document.querySelector('#stage').dataset}},
    dialog:{open:dialog.open,...dialog.dataset},frames,wheels:window.__journeyWheels?.slice(-2)};
}"""


class StationaryWheelJourneyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUTPUT.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'),
            args=['--no-sandbox', f'--force-device-scale-factor={DEVICE_SCALE}'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1980,'height':1030},
                                               device_scale_factor=DEVICE_SCALE)
        self.context.add_init_script("""window.__journeyWheels=[];window.__journeyEntry=null;
          document.addEventListener('chapter:scroll-entry',event=>window.__journeyEntry={...event.detail});
          addEventListener('wheel',event=>{
            window.__journeyWheels.push({trusted:event.isTrusted,delta:event.deltaY,
              x:event.clientX,y:event.clientY,target:event.target.id||event.target.tagName,
              scroll:scrollY,active:window.ChapterBridge?.active});
            if(window.__journeyWheels.length>8)window.__journeyWheels.shift();
          },{capture:true});""")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.trace = []
        self.inputs = 0
        self.extra_inputs = 0
        self.phase = 'Opening the film'

    def tearDown(self):
        (OUTPUT/'journey.json').write_text(json.dumps(self.trace, indent=2))
        self.context.close()
        self.assertEqual(self.errors, [], 'JavaScript errors during the wheel journey')

    def state(self):
        state = self.page.evaluate(STATE)
        state.update(phase=self.phase,inputCount=self.inputs+self.extra_inputs)
        self.trace.append(state)
        (OUTPUT/'current.json').write_text(json.dumps(state))
        return state

    def wheel(self, direction=1):
        # Deliberately never move/refocus the pointer between wheel events or
        # across iframe/film handoffs. Mix common Windows mouse delta sizes.
        self.page.mouse.wheel(0, direction * (120, 360, 900)[self.inputs % 3])
        self.inputs += 1
        # Separate gestures let intentional chart transition locks settle.
        self.page.wait_for_timeout(280)

    def advance(self, predicate, label, direction=1, attempts=180):
        self.phase=label
        for _ in range(attempts):
            state = self.state()
            if predicate(state):
                return state
            if not state['dialog']['open'] and state['dialog'].get('entryState')=='focusing':
                # The gesture has crossed a film gate. Let the decoded frame
                # arrive before sending another gesture into the new reader.
                # A genuine pending-gate stall still fails this bounded wait.
                self.page.wait_for_function("""()=>{
                  const d=document.querySelector('#chapter-dialog');
                  return d.open||d.dataset.entryState!=='focusing';
                }""",timeout=8000)
                continue
            if self.opened(state,'q3'):
                q3=self.frame(state,'q3')
                regional=q3.get('regional') or {}
                if q3.get('intro') in ('opening','transition') or q3.get('regionalBusy') or regional.get('moving') or regional.get('periodChanging'):
                    # Observe the reading stop before the next real gesture;
                    # otherwise a transition can finish between sampling and
                    # dispatch, hiding a genuinely displayed scene in traces.
                    self.page.wait_for_function("""()=>{
                      const w=document.querySelector('#chapter-frame-q3').contentWindow;
                      const stage=w.document.querySelector('#intro')?.dataset.stage;
                      const region=w.document.querySelector('#regional-frame')?.contentWindow;
                      const state=region?.regionContinuation?.getState();
                      return !['opening','transition'].includes(stage)&&!w.q3RegionsFlow?.getState().busy
                        &&!state?.transition&&!state?.periodChanging;
                    }""",timeout=15000)
                    continue
            self.wheel(direction)
        self.page.screenshot(path=str(OUTPUT/'failure.png'))
        self.fail(label + ': ' + json.dumps(state))

    @staticmethod
    def opened(state, chapter):
        return state['dialog']['open'] and state['dialog'].get('chapter') == chapter

    @staticmethod
    def frame(state, chapter):
        return next(frame for frame in state['frames'] if frame['id'] == chapter)

    def ready(self, chapter, direction=1):
        self.advance(lambda s:self.opened(s,chapter), 'Film opens '+chapter, direction)
        self.page.wait_for_function("""chapter=>{
          const d=document.querySelector('#chapter-dialog'),f=document.querySelector('#chapter-frame-'+chapter);
          const doc=f.contentDocument;
          const contentReady=chapter==='q1' ? doc?.querySelector('#q1-tree-story')?.dataset.ready==='true'
            : chapter==='q2' ? doc?.body?.dataset.ready==='1'&&doc?.body?.dataset.story==='1'
            : doc?.body?.dataset.ready==='true';
          return d.open&&d.dataset.chapter===chapter&&d.dataset.transition==='ready'
            &&f.dataset.ready==='true'&&!f.inert&&contentReady;
        }""", arg=chapter)
        self.page.wait_for_timeout(350)
        return self.frame(self.state(), chapter)

    def exit_reader(self, chapter, direction):
        self.advance(lambda s:not s['dialog']['open'],
                     chapter+(' exits forward to film' if direction>0 else ' exits backward to film'),direction)
        self.page.wait_for_timeout(350)
        state=self.state()
        self.assertFalse(state['dialog']['open'], 'A finished reader must stay closed until more input')
        frame=self.frame(state,chapter)
        if chapter != 'q3':
            self.assertLessEqual(frame['max']-frame['scroll'] if direction>0 else frame['scroll'],2,
                                 'Read the whole document before returning to the film')

    def test_full_forward_and_reverse_without_moving_the_pointer(self):
        self.page.goto(BASE, wait_until='load')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        # One pointer move for the entire test, before the first wheel input.
        self.page.mouse.move(990,566)
        self.ready('q2')
        self.phase='Q2 map years'
        years=[]
        for _ in range(120):
            state=self.state()
            self.assertTrue(self.opened(state,'q2'))
            q2=self.frame(state,'q2')
            year=int(q2['year'][:4])
            if not years or years[-1]!=year:
                years.append(year)
            self.assertGreaterEqual(q2['storyTop'],q2['height']-2,
                'Q2 must keep the map visible until every year is shown')
            if q2['finalYear']:
                break
            self.wheel()
        else:
            self.fail('Map years did not finish: '+json.dumps(self.state()))
        self.assertEqual(years,list(range(years[0],years[-1]+1)), 'Do not skip map years')
        self.assertGreaterEqual(len(years),20, 'The complete historical map must be traversed')
        self.exit_reader('q2',1)
        # Reverse on the very next gesture while the film still displays the
        # map focus frame. This catches near-focus video/gate tolerance stalls.
        self.page.mouse.wheel(0,-120)
        self.extra_inputs+=1
        self.page.wait_for_timeout(280)
        q2=self.ready('q2',-1)
        self.assertLessEqual(q2['max']-q2['scroll'],2,'Immediate reversal reenters at the end')
        self.exit_reader('q2',1)
        self.ready('q1')
        self.exit_reader('q1',1)
        q3_start=len(self.trace)
        self.ready('q3')
        self.exit_reader('q3',1)
        q3_states=[self.frame(state,'q3') for state in self.trace[q3_start:]]
        intro_stages={frame.get('intro') for frame in q3_states}
        self.assertTrue({'opening','question','charts'} <= intro_stages,
                        'Q3 must play its sun/moon opening before the question and Ontario charts')
        exposed_intro = [self.frame(state, 'q3')
            for state in self.trace[q3_start:] if self.opened(state, 'q3')
            and self.frame(state, 'q3').get('introVisible')]
        self.assertEqual([frame for frame in exposed_intro if frame['windowPrompt']], [],
                         'Visible Q3 frames must not expose the removed start prompt')
        self.assertEqual([frame for frame in exposed_intro if frame['entryReceived'] and
            (frame['intro'] == 'window' or frame['roomOpacity'] > .001 and not
             (frame['intro'] == 'opening' and frame['openingTime'] < 1200))], [],
            'After entry, the window may appear only during the automatic opening expansion')
        regional_views={(frame['regional']['period'],frame['regional'].get('scene'))
            for frame in q3_states if frame.get('regional')
            and frame['regional'].get('transition')=='settled'}
        for period in ['latest','post','during','pre','all']:
            for scene in ['map','ranking','context']:
                self.assertIn((period,scene),regional_views,
                              'Q3 must present every regional scene and period before exiting')
        # Enter the ending before reversing, through the final film gate.
        self.wheel()
        for chapter in ['q3','q1','q2']:
            frame=self.ready(chapter,-1)
            if chapter=='q3':
                self.assertEqual((frame['regional']['period'],frame['regional']['scene']),('all','context'),
                                 'Reverse Q3 entry resumes at its final regional scene')
            else:
                self.assertLessEqual(frame['max']-frame['scroll'],2,
                                     'Reverse entry starts at the end of '+chapter)
            self.exit_reader(chapter,-1)
        self.advance(lambda s:s['scroll']<=2,'Reverse journey returns to the opening',-1)
        self.assertFalse(self.state()['dialog']['open'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
