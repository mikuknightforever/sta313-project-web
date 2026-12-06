#!/usr/bin/env python3
"""Q3 opening regression through the real film reader and physical wheel input.

Serve the repository root on 8768, or set Q3_OPENING_URL to its /teddy-door/ URL.
Normal motion checks the actual visible sun and moon, not just the final stage.
"""
import json
import os
from pathlib import Path
import unittest
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q3_OPENING_URL', 'http://127.0.0.1:8768/teddy-door/')
SHOTS = Path(os.environ.get('Q3_OPENING_SCREENSHOTS', '/tmp/q3-opening-scroll-qa'))


class OpeningScrollTests(unittest.TestCase):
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
        self.context = self.browser.new_context(viewport={'width':1280, 'height':900})
        # Observe the first exposed frames as well as the synchronous entry
        # callback. Waiting for the final stage alone would miss a skipped zoom.
        self.context.add_init_script("""window.__openingFrames=[];window.__openingEntries=[];
          const sample=()=>{
            const intro=document.querySelector('#intro'),room=document.querySelector('.room');
            const enter=document.querySelector('#enter'),scene=document.querySelector('#scene');
            if(!intro||!room||!enter||!scene)return null;
            const style=getComputedStyle(enter);
            const handoff=window.parent.document.querySelector('#q3-window-entry');
            const dialog=window.parent.document.querySelector('#chapter-dialog');
            return {stage:intro.dataset.stage,time:window.q3StoryFlow?.getState().openingTime,
              at:performance.now(),entryReceived:window.__openingEntries.length>0,
              room:Number(getComputedStyle(room).opacity),
              city:Number(getComputedStyle(document.querySelector('.city')).opacity),
              film:handoff?{opacity:Number(getComputedStyle(handoff).opacity),
                scale:Number(handoff.dataset.scale),time:Number(handoff.dataset.openingTime)}:null,
              hostScale:dialog?getComputedStyle(dialog).scale:null,
              prompt:!enter.hidden&&style.display!=='none'&&style.visibility!=='hidden',
              scale:new DOMMatrixReadOnly(getComputedStyle(scene).transform).a};
          };
          document.addEventListener('chapter:scroll-entry',event=>{
            if(window.ChapterBridge?.chapter==='q3')
              window.__openingEntries.push({...event.detail,...sample()});
          });
          function frame(){
            if(window.ChapterBridge?.embedded&&window.frameElement?.dataset.active==='true'
              &&parent.document.querySelector('#chapter-dialog')?.open
              &&document.querySelector('#intro')&&!document.querySelector('#intro').hidden){
              const state=sample();if(state)window.__openingFrames.push(state);
            }
            requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);""")
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.errors = []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def open_from_film(self, reduced=False):
        self.page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        self.page.goto(BASE)
        self.page.wait_for_function("s=>document.querySelector('#stage').dataset.mediaState===s",
                                    arg='static' if reduced else 'ready')
        # Use the existing Q1 shortcut only as setup. Q3 itself must be entered
        # through the film's real forward scroll gate, which delivers edge=start.
        self.page.locator('header [data-open-chapter="q1"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.page.locator('#chapter-frame-q1[data-ready="true"]').wait_for()
        q1 = self.page.locator('#chapter-frame-q1').element_handle().content_frame()
        q1.wait_for_function('window.ChapterBridge?.active')
        q1.evaluate('document.body.tabIndex=-1;document.body.focus({preventScroll:true})')
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.page.wait_for_timeout(400)
        self.page.mouse.move(80,450)
        for _ in range(24):
            if self.page.evaluate("document.querySelector('#chapter-dialog').open && document.querySelector('#chapter-dialog').dataset.chapter==='q3'"):
                break
            self.page.mouse.wheel(0,650)
            self.page.wait_for_timeout(260)
        self.page.wait_for_function("document.querySelector('#chapter-dialog').open && document.querySelector('#chapter-dialog').dataset.chapter==='q3'")
        self.q3 = self.page.locator('#chapter-frame-q3').element_handle().content_frame()
        self.q3.wait_for_function("window.q3ScrollFlow && ChapterBridge.active && window.__openingEntries.length")
        self.assertEqual(self.q3.locator('#intro').get_attribute('data-stage'), 'question' if reduced else 'opening')
        self.assertFalse(self.q3.locator('#intro').is_hidden())
        entry = self.q3.evaluate('window.__openingEntries.at(-1)')
        self.assertEqual(entry['edge'], 'start')
        self.assertEqual(entry['stage'], 'question' if reduced else 'opening')
        self.assertEqual(entry['room'], 0,
                         'The differently cropped standalone room must not enter the film handoff')
        if not reduced:
            self.assertIsNotNone(entry['film'], 'Cover the reader with the exact current film frame before painting')
            self.assertEqual(entry['film']['opacity'], 1)
            self.assertAlmostEqual(entry['film']['scale'], 1, places=3)
            self.assertIn(entry['hostScale'], ('none', '1'), 'Do not concurrently shrink the reader')
        self.assertFalse(entry['prompt'], 'Do not briefly expose the removed Scroll to continue stop')
        self.assertAlmostEqual(entry['scale'], 1.45 if reduced else 1, places=3)
        self.assertEqual(entry['time'], 4400 if reduced else 0)

    def assert_no_static_window_stop(self):
        samples = self.q3.evaluate('window.__openingFrames')
        self.assertTrue(samples, 'Observe actual exposed animation frames')
        self.assertEqual([s for s in samples if s['prompt']], [],
                         'No displayed Q3 frame may expose the removed start prompt')
        entered = [s for s in samples if s['entryReceived'] and not (s['stage'] == 'window' and s['film'] and s['film']['opacity'] == 1)]
        self.assertEqual([s for s in entered if s['stage'] == 'window'], [],
                         'Entry must move automatically instead of retaining a window reading stop')
        self.assertEqual([s for s in entered if s['room'] > .001 and
                          not (s['stage'] == 'opening' and s['time'] < 1200)], [],
                         'The window is visible only during its opening expansion')
        for sample in entered:
            if sample['stage'] == 'opening' and sample['time'] >= 1200:
                self.assertEqual(sample['room'], 0)
                self.assertAlmostEqual(sample['scale'], 1.45, places=3)

    def assert_gradual_expansion(self):
        samples = self.q3.evaluate("window.__openingFrames.filter(s=>s.stage==='opening'&&s.time>0&&s.time<1200)")
        self.assertGreaterEqual(len(samples), 3, 'The expansion must have intermediate rendered frames')
        self.assertTrue(all(s['room'] == 0 for s in samples), 'Never crossfade a second window artwork')
        self.assertTrue(all(s['hostScale'] in ('none', '1') for s in samples))
        moving = [s for s in samples if s['film'] and 100 <= s['film']['time'] <= 600]
        self.assertGreaterEqual(len(moving), 3)
        self.assertTrue(all(s['film']['scale'] > 1 and s['film']['opacity'] == 1 for s in moving))
        self.assertEqual([s['film']['scale'] for s in moving], sorted(s['film']['scale'] for s in moving))
        dissolving = [s for s in samples if s['film'] and 700 <= s['film']['time'] <= 950]
        self.assertGreaterEqual(len(dissolving), 3)
        self.assertTrue(all(0 < s['film']['opacity'] < 1 and s['city'] == 0 for s in dissolving),
                        'Dissolve the live shot before revealing the different cutout silhouette')
        arriving = [s for s in samples if 1050 <= s['time'] <= 1150]
        self.assertTrue(arriving)
        self.assertTrue(all(0 < s['city'] < 1 and (not s['film'] or s['film']['opacity'] == 0) for s in arriving))
        times = [s['time'] for s in samples]
        self.assertEqual(times, sorted(times), 'One child clock must drive the whole handoff')
        self.assertGreater(times[-1] - times[0], 800)
        self.assertGreater(samples[-1]['scale'] - samples[0]['scale'], .3)
        entry_at = self.q3.evaluate('window.__openingEntries[0].at')
        self.assertGreater(samples[-1]['at'] - entry_at, 1000,
                           'The complete expansion must last at least a real second')

    def wheel(self, delta):
        box = self.page.locator('#chapter-frame-q3').bounding_box()
        self.page.mouse.move(box['x'] + box['width']*.25, box['y'] + box['height']*.65)
        self.page.mouse.wheel(0,delta)

    def test_01_normal_motion_shows_sun_and_moon_and_resumes_the_opening(self):
        self.open_from_film()
        self.q3.wait_for_function("q3StoryFlow.getState().openingTime>=500 && q3StoryFlow.getState().openingTime<1200 && +getComputedStyle(document.querySelector('.room')).opacity<1")
        self.page.screenshot(path=str(SHOTS/'q3-expansion.png'))
        # No additional wheel input may be needed to see the sun or moon.
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening' && +getComputedStyle(document.querySelector('.sun')).opacity>.35")
        sun = self.q3.evaluate("({time:window.q3StoryFlow.getState().openingTime,sky:getComputedStyle(document.querySelector('.sky')).backgroundColor})")
        self.assertGreater(sun['time'], 1200)
        self.assertLess(sun['time'], 2800)
        self.assert_gradual_expansion()
        self.assertEqual(self.q3.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'), 0)
        self.assertAlmostEqual(self.q3.locator('#scene').evaluate('n=>new DOMMatrixReadOnly(getComputedStyle(n).transform).a'), 1.45, places=3)
        self.page.screenshot(path=str(SHOTS/'q3-sun.png'))

        # Closing during the opening must pause, not silently jump to question.
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.q3.wait_for_function('!window.ChapterBridge.active')
        paused = self.q3.evaluate('window.q3StoryFlow.getState().openingTime')
        self.page.wait_for_timeout(350)
        self.assertEqual(self.q3.evaluate('window.q3StoryFlow.getState().openingTime'), paused)
        self.assertEqual(self.q3.locator('#intro').get_attribute('data-stage'), 'opening')
        self.page.locator('header [data-open-chapter="q3"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening' && +getComputedStyle(document.querySelector('.moon')).opacity>.35")
        moon = self.q3.evaluate("({time:window.q3StoryFlow.getState().openingTime,sky:getComputedStyle(document.querySelector('.sky')).backgroundColor})")
        self.assertGreater(moon['time'], 2800)
        self.assertLess(moon['time'], 4400)
        self.assertNotEqual(sun['sky'], moon['sky'])
        self.page.screenshot(path=str(SHOTS/'q3-moon.png'))
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.assertGreater(self.q3.locator('.question').evaluate('n=>+getComputedStyle(n).opacity'), .99)
        self.assertTrue(self.q3.locator('#analysis').evaluate('n=>n.inert'))
        self.page.screenshot(path=str(SHOTS/'q3-question.png'))
        self.wheel(450)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.assertFalse(self.q3.locator('#analysis').evaluate('n=>n.inert'))
        self.assertEqual(self.q3.locator('#area .duration-area').count(),4)
        self.assert_no_static_window_stop()

    def test_02_reduced_motion_enters_question_and_reverses_directly_to_film(self):
        self.open_from_film(reduced=True)
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.assertEqual(self.q3.locator('.sun').evaluate('n=>+getComputedStyle(n).opacity'),0)
        self.assertEqual(self.q3.locator('.moon').evaluate('n=>+getComputedStyle(n).opacity'),0)
        self.page.wait_for_timeout(260)
        self.wheel(-450)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(self.page.locator('#chapter-dialog').get_attribute('data-exit-direction'), '-1')
        self.assert_no_static_window_stop()

    def test_03_early_reverse_and_forward_reentry_restart_the_expansion_without_a_stop(self):
        self.open_from_film()
        self.wheel(-2)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.q3.wait_for_function('!ChapterBridge.active')
        self.page.wait_for_timeout(400)
        self.page.mouse.move(80,450)
        for _ in range(12):
            if self.page.locator('#chapter-dialog').evaluate('n=>n.open'):
                break
            self.page.mouse.wheel(0,120)
            self.page.wait_for_timeout(180)
        self.q3.wait_for_function("ChapterBridge.active && window.__openingEntries.length===2")
        entry = self.q3.evaluate('window.__openingEntries.at(-1)')
        self.assertEqual((entry['edge'], entry['stage'], entry['time']), ('start', 'opening', 0))
        self.assertEqual(entry['room'], 0)
        self.assertIsNotNone(entry['film'])
        self.assertAlmostEqual(entry['scale'], 1, places=3)
        self.q3.wait_for_function("+getComputedStyle(document.querySelector('.sun')).opacity>.35")
        self.assert_no_static_window_stop()

    def test_04_cached_charts_resume_and_embedded_replay_expands_before_the_sun(self):
        self.open_from_film()
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='question'")
        self.q3.locator('#continue').click()
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='charts'")
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.page.locator('header [data-open-chapter="q3"]').click()
        self.page.wait_for_function("document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.q3.wait_for_function("window.__openingEntries.at(-1)?.edge==='resume'")
        self.assertEqual(self.q3.locator('#intro').get_attribute('data-stage'), 'charts')
        self.q3.locator('#replay').click()
        self.q3.wait_for_function("document.querySelector('#intro').dataset.stage==='opening'")
        self.assertLess(self.q3.evaluate('q3StoryFlow.getState().openingTime'), 1200)
        self.assertGreater(self.q3.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'), 0)
        self.assertLess(self.q3.locator('#scene').evaluate('n=>new DOMMatrixReadOnly(getComputedStyle(n).transform).a'), 1.45)
        self.q3.wait_for_function("+getComputedStyle(document.querySelector('.sun')).opacity>.35")
        self.assert_no_static_window_stop()

    def test_05_early_escape_resume_resize_and_reduced_motion_clean_up_handoff(self):
        self.open_from_film()
        self.assertTrue(self.page.locator('#q3-window-entry').count())
        self.assertLess(self.q3.evaluate('q3StoryFlow.getState().openingTime'), 1000)
        self.page.keyboard.press('Escape')
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
        self.assertEqual(self.page.locator('#q3-window-entry').count(), 0)
        self.assertEqual(self.q3.evaluate('q3StoryFlow.getState().stage'), 'window')
        self.page.locator('header [data-open-chapter="q3"]').click()
        self.q3.wait_for_function("window.__openingEntries.length===2")
        entry = self.q3.evaluate('window.__openingEntries.at(-1)')
        self.assertEqual((entry['edge'], entry['stage'], entry['time']), ('resume', 'opening', 0))
        self.assertEqual(entry['film']['opacity'], 1)
        self.assertEqual(entry['room'], 0)
        self.page.set_viewport_size({'width':853, 'height':500})
        self.page.wait_for_function("document.querySelector('#q3-window-entry')?.width===853")
        self.page.emulate_media(reduced_motion='reduce')
        self.q3.wait_for_function("q3StoryFlow.getState().stage==='question'")
        self.page.wait_for_function("!document.querySelector('#q3-window-entry') && document.querySelector('#chapter-dialog').dataset.transition==='ready'")
        self.assertEqual(self.q3.locator('.city').evaluate('n=>+getComputedStyle(n).opacity'), 1)
        self.assertEqual(self.q3.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'), 0)
        self.assertIsNone(self.page.locator('#chapter-frame-q3').get_attribute('data-film-entry'))
        self.wheel(-450)
        self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")

    def test_06_standalone_keeps_its_original_window_entry(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.goto(urljoin(BASE, '../q3-final/'))
        self.page.wait_for_function('window.q3ScrollFlow')
        self.page.wait_for_timeout(200)
        self.assertEqual(self.page.locator('#intro').get_attribute('data-stage'), 'window')
        self.assertEqual(self.page.locator('.room').evaluate('n=>+getComputedStyle(n).opacity'), 1)
        self.assertTrue(self.page.locator('#enter').is_visible())
        self.page.locator('#enter').click()
        self.page.wait_for_function("document.querySelector('#intro').dataset.stage==='opening'")
        self.assertLess(self.page.evaluate('q3StoryFlow.getState().openingTime'), 1200)


if __name__ == '__main__':
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(OpeningScrollTests))
    print(json.dumps({'tests':result.testsRun, 'failures':len(result.failures), 'errors':len(result.errors), 'screenshots':str(SHOTS)}))
    raise SystemExit(not result.wasSuccessful())
