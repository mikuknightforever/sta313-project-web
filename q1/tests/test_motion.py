#!/usr/bin/env python3
"""Browser checks for gentle tree motion that preserves quantitative values.

Run against the repository server using Q1_TREE_STORY_URL. These tests leave
ambient motion enabled; coordinate-regression suites switch it off through
the visible control. Uses Chromium, not native Safari.
"""
import math
import os
from pathlib import Path
import unittest

from playwright.sync_api import sync_playwright


BASE = os.environ.get('Q1_TREE_STORY_URL', 'http://127.0.0.1:8768/q1/')
OUT = Path(os.environ.get('Q1_MOTION_SCREENSHOTS', '/tmp/q1-motion-qa'))


class MotionTests(unittest.TestCase):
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
        self.context = self.browser.new_context(viewport={'width': 1440, 'height': 1000},
                                                reduced_motion='no-preference')
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.goto(BASE, wait_until='load')
        self.page.locator('#q1-tree-story[data-ready="true"]').wait_for()
        self.page.evaluate("window.__motionNodes=[...document.querySelectorAll('#story-viz .story-dot')]")

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'No JavaScript errors during animation')

    def stage(self, phase):
        self.page.locator(f'#q1-tree-story .phase-nav button[data-phase="{phase}"]').click()
        self.page.wait_for_function(
            "p=>Number(document.querySelector('#story-viz').dataset.progress)===p", arg=phase)
        self.page.evaluate("""()=>new Promise(resolve=>{
          let last=scrollY,stable=0;
          function check(){stable=scrollY===last?stable+1:0;last=scrollY;
            if(stable>=4)resolve();else requestAnimationFrame(check);}
          requestAnimationFrame(check);
        })""")
        self.page.mouse.move(1435, 120)

    def motion(self, mode):
        self.page.wait_for_function(
            "mode=>document.querySelector('#story-viz').dataset.motion===mode", arg=mode)

    def positions(self):
        return self.page.locator('#story-viz').evaluate("""svg=>{
          const point=n=>{const p=new DOMPoint(Number(n.getAttribute('cx')),
            Number(n.getAttribute('cy'))).matrixTransform(n.getScreenCTM());return [p.x,p.y];};
          return {
            dots:[...svg.querySelectorAll('.story-dot')].map(n=>({
              program:n.dataset.program,quarter:n.dataset.quarter,xy:point(n),
              xValue:n.dataset.xValue,yValue:n.dataset.yValue})),
            roots:Object.fromEntries([...svg.querySelectorAll('.story-program-root')]
              .map(n=>[n.dataset.program,point(n)])),
            branches:[...svg.querySelectorAll('.story-quarter-branch,.story-year-branch,.story-group-branch,.story-selection-leader')]
              .map(n=>[n.getAttribute('d'),n.getAttribute('transform')])
          };
        }""")

    def displacement(self, before, after):
        self.assertEqual([(p['program'], p['quarter']) for p in before['dots']],
                         [(p['program'], p['quarter']) for p in after['dots']])
        return [math.dist(a['xy'], b['xy']) for a, b in zip(before['dots'], after['dots'])]

    def same_nodes(self):
        self.assertTrue(self.page.evaluate("""()=>{
          const dots=[...document.querySelectorAll('#story-viz .story-dot')];
          return dots.length===64&&dots.every((n,i)=>n===window.__motionNodes[i]);
        }"""))

    def still(self, milliseconds=500):
        before = self.positions()
        self.page.wait_for_timeout(milliseconds)
        after = self.positions()
        self.assertLess(max(self.displacement(before, after)), .002)
        self.assertEqual(before['branches'], after['branches'], 'Paused branches and callouts must also stay still')

    def moving(self, milliseconds=1000):
        self.motion('running')
        before = self.positions()
        self.page.wait_for_timeout(milliseconds)
        after = self.positions()
        self.assertGreater(max(self.displacement(before, after)), .04,
                           'Enabled ambient motion must visibly change coordinates')
        return before, after

    def point(self, program='OW', quarter='2020 Q2'):
        return self.page.locator(
            f'.story-dot-hit[data-program="{program}"][data-quarter="{quarter}"]')

    def hover_point(self, program='OW', quarter='2020 Q2'):
        # A human can point at a moving target. Locator.hover() waits for
        # stable geometry, which is intentionally absent while motion runs.
        box = self.point(program, quarter).bounding_box()
        self.page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)

    def test_01_time_and_direction_trees_move_gently_without_rigid_rotation(self):
        self.assertEqual(self.page.locator('#toggle-tree-motion').get_attribute('aria-pressed'), 'true')
        for phase in (3, 6):
            self.stage(phase)
            before, after = self.moving(1200)
            # Measure the actual envelope against the canonical layout,
            # not merely the distance between two nearby animation frames.
            control = self.page.locator('#toggle-tree-motion')
            control.click()
            self.motion('disabled')
            canonical = self.positions()
            for sample in (before, after):
                self.assertLessEqual(max(self.displacement(canonical, sample)), 8.05,
                                     'Each leaf must stay within 8 px of its canonical position')
            control.click()
            self.page.mouse.move(1435, 120)
            self.motion('running')
            # Translation or rigid rotation preserves every pair distance.
            # Independent branch motion changes distances within each tree.
            for program in ('OW', 'ODSP'):
                a = [p['xy'] for p in before['dots'] if p['program'] == program]
                b = [p['xy'] for p in after['dots'] if p['program'] == program]
                distance_changes = [abs(math.dist(a[i], a[j]) - math.dist(b[i], b[j]))
                                    for i in range(len(a)) for j in range(i)]
                self.assertGreater(max(distance_changes), .02,
                                   f'{program} should drift locally rather than rotate as one object')
            self.same_nodes()
            self.page.locator('.graphic-shell').screenshot(path=str(OUT / f'moving-phase-{phase}.png'))

    def test_02_numeric_radii_and_values_stay_exact_while_angles_move(self):
        for phase in (4, 5):
            self.stage(phase)
            values = self.page.locator('#point-details').inner_text()
            before, after = self.moving(1200)
            for a, b in zip(before['dots'], after['dots']):
                program = a['program']
                radius_before = math.dist(a['xy'], before['roots'][program])
                radius_after = math.dist(b['xy'], after['roots'][program])
                self.assertAlmostEqual(radius_before, radius_after, delta=.003,
                                       msg=f'{program} {a["quarter"]}: motion must not alter encoded radius')
                self.assertEqual((a['xValue'], a['yValue']), (b['xValue'], b['yValue']))
            self.assertEqual(self.page.locator('#point-details').inner_text(), values)
            self.same_nodes()

    def test_03_inspection_and_pin_freeze_motion_and_public_toggle_controls_it(self):
        self.stage(6)
        self.moving(700)
        before_hover = self.positions()
        self.hover_point()
        self.motion('paused')
        self.assertLess(max(self.displacement(before_hover, self.positions())), .75,
                        'Inspecting freezes the current arrangement without snapping to the base layout')
        self.still()
        self.page.locator('#point-tooltip').wait_for(state='visible')
        self.page.mouse.move(1435, 120)
        self.moving(700)
        self.point('ODSP', '2020 Q3').focus()
        self.motion('paused')
        self.still()
        self.page.keyboard.press('Space')
        self.assertEqual(self.page.locator('#pin-quarter').get_attribute('aria-pressed'), 'true')
        self.page.locator('#follow-story').focus()
        self.page.mouse.move(1435, 120)
        self.motion('paused')
        self.still()
        self.page.locator('#follow-story').click()
        self.page.mouse.move(1435, 120)
        self.moving(700)

        control = self.page.locator('#toggle-tree-motion')
        control.click()
        self.assertEqual(control.get_attribute('aria-pressed'), 'false')
        self.motion('disabled')
        self.still()
        control.click()
        self.assertEqual(control.get_attribute('aria-pressed'), 'true')
        self.page.mouse.move(1435, 120)
        self.moving(700)

    def test_04_scatter_reduced_motion_and_offscreen_are_static(self):
        self.stage(7)
        self.motion('static')
        self.still(700)
        self.page.emulate_media(reduced_motion='reduce')
        self.stage(3)
        self.motion('disabled')
        self.still(700)
        self.page.emulate_media(reduced_motion='no-preference')
        self.stage(3)
        self.moving(700)
        self.page.evaluate("scrollTo({top:0,behavior:'instant'})")
        self.motion('disabled')
        self.still(700)
        self.stage(3)
        self.moving(700)
        self.same_nodes()

    def test_05_dismissing_hover_on_blank_chart_resumes_story_and_motion(self):
        self.stage(6)
        self.motion('running')
        for target in ('chart', 'outside'):
            self.hover_point('OW', '2020 Q3')
            self.motion('paused')
            self.page.locator('#point-tooltip').wait_for(state='visible')
            # One click moves off the point and dismisses the card before
            # the delayed pointer-leave cleanup can run.
            if target == 'chart':
                box = self.page.locator('#story-viz').bounding_box()
                self.page.mouse.click(box['x'] + 5, box['y'] + 5)
            else:
                self.page.mouse.click(1435, 120)
            self.page.locator('#point-tooltip').wait_for(state='hidden')
            self.page.wait_for_function("document.querySelector('#q1-tree-story').dataset.selectionSource==='story'")
            self.assertFalse(self.page.evaluate("document.activeElement.matches('.story-dot-hit')"))
            self.moving(400)
        # Keyboard inspection must still freeze a genuine point focus;
        # the chart's background focus must not be treated as point focus.
        self.point('ODSP', '2020 Q3').focus()
        self.motion('paused')
        self.page.keyboard.press('Escape')
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.motion('paused')
        self.still(250)
        self.page.locator('#toggle-tree-motion').focus()
        self.moving(400)


if __name__ == '__main__':
    unittest.main(verbosity=2)
