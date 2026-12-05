#!/usr/bin/env python3
"""A reader awaiting a film frame must still let the user reverse direction.

The fixture withholds real story:frame confirmations at the event boundary;
the video still loads and seeks normally. Crossings and cancellation use real
browser input. SCROLL_JOURNEY_URL selects the repository's Range server.
"""
import json
import os
import unittest

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

BASE = os.environ.get('SCROLL_JOURNEY_URL', 'http://127.0.0.1:8768/teddy-door/')


class PendingFocusCancelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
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
            viewport={'width':1440, 'height':900}, has_touch=True)
        self.context.add_init_script("""window.__holdFocusFrames=false;
          window.__heldFocusFrame=null;
          addEventListener('story:frame',event=>{
            if(window.__holdFocusFrames){
              window.__heldFocusFrame={...event.detail};
              event.stopImmediatePropagation();
            }
          },{capture:true});""")
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.errors = []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def open_only(self, chapter='q3'):
        def configure(route):
            response=route.fetch()
            route.fulfill(response=response, body=response.text()+
                '\nwindow.storyPlayback.readers=window.storyPlayback.readers.filter('
                f'chapter=>chapter.id==={json.dumps(chapter)});')
        self.page.route('**/playback-config.js', configure)
        self.page.goto(BASE, wait_until='domcontentloaded')
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState==='ready'")
        self.chapter=chapter
        self.gate=self.page.evaluate("""()=>{
          const journey=document.querySelector('#journey');
          return Math.ceil(journey.offsetTop+
            (journey.offsetHeight-innerHeight)*storyPlayback.readers[0].focus);
        }""")
        self.page.mouse.move(720,500)

    def place(self, top):
        self.page.evaluate("top=>scrollTo({top,behavior:'instant'})", top)
        self.page.wait_for_function("""()=>{
          const journey=document.querySelector('#journey'),video=document.querySelector('video');
          const p=Math.min(1,(scrollY-journey.offsetTop)/(journey.offsetHeight-innerHeight));
          return !video.seeking&&Math.abs(video.currentTime-p*(video.duration-.04))<.00001;
        }""")

    def wait_pending(self):
        self.page.wait_for_function("""()=>{
          const d=document.querySelector('#chapter-dialog');
          return !d.open&&d.dataset.entryState==='focusing'&&window.__heldFocusFrame!==null
            &&Math.abs(window.__heldFocusFrame.progress-storyPlayback.readers[0].focus)<.0005;
        }""")
        self.assertTrue(self.page.evaluate('window.__holdFocusFrames'))
        self.page.evaluate('window.__pendingFocusFrame={...window.__heldFocusFrame}')

    def pending_forward(self):
        self.open_only()
        self.place(self.gate-100)
        self.page.evaluate('window.__holdFocusFrames=true;window.__heldFocusFrame=null')
        self.page.mouse.wheel(0,120)
        self.wait_pending()

    def assert_cancelled(self, direction):
        try:
            self.page.wait_for_function("""({gate,direction})=>{
              const d=document.querySelector('#chapter-dialog');
              return !d.open&&d.dataset.entryState!=='focusing'
                &&(scrollY-gate)*direction>2;
            }""", arg={'gate':self.gate,'direction':direction}, timeout=4000)
        except PlaywrightTimeoutError:
            self.fail('Opposite input did not release the pending gate: '+json.dumps(
                self.page.evaluate("""()=>({scroll:scrollY,
                  dialog:{...document.querySelector('#chapter-dialog').dataset},
                  open:document.querySelector('#chapter-dialog').open,
                  video:document.querySelector('video').currentTime})""")))

    def release_and_replay_stale(self):
        # Replay a confirmation captured from the actual pending film seek,
        # after cancellation. It must not open the cancelled reader.
        self.page.evaluate("""()=>{
          window.__holdFocusFrames=false;
          dispatchEvent(new CustomEvent('story:frame',{detail:window.__pendingFocusFrame}));
        }""")
        self.page.wait_for_timeout(120)
        self.assertFalse(self.page.locator('#chapter-dialog').evaluate('d=>d.open'))
        self.assertNotEqual(self.page.locator('#chapter-dialog').get_attribute('data-entry-state'),'focusing')

    def wait_reader(self):
        self.page.wait_for_function("""chapter=>{
          const d=document.querySelector('#chapter-dialog');
          const f=document.querySelector('#chapter-frame-'+chapter);
          return d.open&&d.dataset.chapter===chapter&&d.dataset.transition==='ready'
            &&f.dataset.ready==='true'&&!f.inert;
        }""",arg=self.chapter)

    def test_01_wheel_reverses_pending_q3_and_late_frame_cannot_reopen(self):
        self.pending_forward()
        self.page.mouse.wheel(0,-120)
        self.assert_cancelled(-1)
        self.release_and_replay_stale()
        self.page.mouse.wheel(0,300)
        self.wait_reader()

    def test_02_touch_reverses_pending_q3(self):
        self.pending_forward()
        cdp=self.context.new_cdp_session(self.page)
        cdp.send('Input.dispatchTouchEvent',{
            'type':'touchStart','touchPoints':[{'x':720,'y':400}]})
        for y in (430,460,490,520):
            cdp.send('Input.dispatchTouchEvent',{
                'type':'touchMove','touchPoints':[{'x':720,'y':y}]})
            self.page.wait_for_timeout(30)
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        self.assert_cancelled(-1)
        self.release_and_replay_stale()

    def test_03_keyboard_reverses_pending_q3(self):
        self.pending_forward()
        self.page.keyboard.press('PageUp')
        self.assert_cancelled(-1)
        self.release_and_replay_stale()

    def test_04_forward_key_cancels_pending_reverse_entry(self):
        self.open_only('q1')
        # Establish a previous visit, then approach the gate from its far side.
        self.page.locator('header [data-open-chapter="q1"]').click()
        self.wait_reader()
        self.page.locator('#close-chapter').click()
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.place(self.gate+100)
        self.page.evaluate('window.__holdFocusFrames=true;window.__heldFocusFrame=null')
        self.page.mouse.wheel(0,-120)
        self.wait_pending()
        self.page.keyboard.press('PageDown')
        self.assert_cancelled(1)
        self.release_and_replay_stale()

    def test_05_modifier_and_horizontal_wheels_keep_waiting(self):
        self.pending_forward()
        for modifier in ('Control','Shift'):
            self.page.keyboard.down(modifier)
            try:
                self.page.mouse.wheel(0,-120)
            finally:
                self.page.keyboard.up(modifier)
            self.page.wait_for_timeout(80)
            self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-entry-state'),'focusing')
            self.assertFalse(self.page.locator('#chapter-dialog').evaluate('d=>d.open'))
        self.page.mouse.wheel(120,-20)
        self.page.wait_for_timeout(80)
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-entry-state'),'focusing')
        self.page.mouse.wheel(0,-120)
        self.assert_cancelled(-1)


if __name__=='__main__':
    unittest.main(verbosity=2)
