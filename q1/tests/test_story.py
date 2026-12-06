#!/usr/bin/env python3
"""Acceptance checks for the integrated numeric radial story.

Serve this repository using static_server.py 8768 before running.
Environment: Q1_TREE_STORY_URL, CHROMIUM_PATH, Q1_TREE_STORY_SCREENSHOTS.
"""
import json
import math
import os
from pathlib import Path
import re
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get('Q1_TREE_STORY_URL', 'http://127.0.0.1:8768/q1/')
CHROMIUM = os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
SHOTS = Path(os.environ.get('Q1_TREE_STORY_SCREENSHOTS', '/tmp/q1-integration-qa/tree'))
SOURCE = Path(__file__).resolve().parents[1] / 'data.js'
source_text = SOURCE.read_text()
ROWS = [row for row in json.loads(source_text[source_text.index('{'):].rstrip().removesuffix(';'))['quarters']
        if row['unemploymentYoY'] is not None]
FOUR_ORDER = ['2020 Q2', '2020 Q3', '2020 Q4', '2021 Q1']
FOUR = set(FOUR_ORDER)
FINAL_PHASE = 7


class StoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(executable_path=CHROMIUM, args=['--no-sandbox'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1440,'height':1000})
        # Isolate canonical geometry from ambient drift without changing the
        # real scroll/morph clocks or adding a production testing interface.
        self.context.add_init_script("""(()=>{
          let renderer;
          Object.defineProperty(window,'Q1TreeStory',{configurable:true,
            get:()=>renderer,set:value=>{
              const create=value.create;
              value.create=(...args)=>{
                const scene=create(...args),setMotion=scene.setMotion;
                scene.setMotion=options=>setMotion({...options,enabled:false});
                return scene;
              };
              renderer=value;
            }});
        })();""")
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.errors, self.requests = [], []
        self.page.on('pageerror', lambda error:self.errors.append(str(error)))
        self.page.on('request', lambda request:self.requests.append(request.url))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected JavaScript errors')

    def chart(self):
        return self.page.locator('#story-viz')

    def open(self,name='index.html'):
        response=self.page.goto(BASE+name,wait_until='load')
        self.assertEqual(response.status,200)
        self.page.wait_for_function("document.querySelector('#q1-tree-story').dataset.ready==='true'")

    def progress(self,value,tolerance=.005):
        self.page.wait_for_function("""([v,t])=>document.querySelector('#q1-tree-story').dataset.transition==='settled'
          && Math.abs(Number(document.querySelector('#story-viz').dataset.progress)-v)<t""",arg=[value,tolerance])

    def scroll_progress(self,value,expected=None):
        # Navigation and measured document positions trigger complete states.
        # Fractional 4..5 stops are complete quarterly highlights, not morphs.
        if float(value).is_integer():
            self.page.locator(f'#q1-tree-story .phase-nav button[data-phase="{int(value)}"]').click()
        else:
            self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'scroll')
            self.page.evaluate("""value=>{
              const centers=[...document.querySelectorAll('#q1-tree-story .story-step')]
                .map(step=>scrollY+step.getBoundingClientRect().top+step.offsetHeight/2-innerHeight/2);
              // By direction holds its completed state for 70vh, bounded
              // by its adjacent intervals; morphs occupy the remaining span.
              const hold=Math.min(innerHeight*.35,(centers[6]-centers[5])*.45,(centers[7]-centers[6])*.45);
              const lower=Math.floor(value),upper=Math.ceil(value);
              const start=centers[lower]+(lower===6 ? hold : 0);
              const end=centers[upper]-(upper===6 ? hold : 0);
              scrollTo({top:start+(end-start)*(value-lower),behavior:'instant'});
            }""",value)
        target=value if expected is None else expected
        self.progress(target,tolerance=.0001 if float(target).is_integer() else .005)
        if self.page.locator('#q1-tree-story').get_attribute('data-mode')=='scroll':
            self.page.evaluate("""()=>new Promise(resolve=>{
              let last=scrollY,stable=0;
              function check(){stable=scrollY===last?stable+1:0;last=scrollY;
                if(stable>=4)resolve();else requestAnimationFrame(check);}
              requestAnimationFrame(check);
            })""")
        self.progress(target,tolerance=.0001 if float(target).is_integer() else .005)

    def stage(self,value):
        self.scroll_progress(value)

    def text(self,selector,value):
        self.page.wait_for_function("([s,v])=>document.querySelector(s).textContent.trim()===v",arg=[selector,value])

    def selected(self,quarter):
        self.text('#selected-label',quarter)
        self.assertEqual(self.chart().get_attribute('data-selected-quarter'),quarter)
        for program in ['OW','ODSP']:
            dots=self.page.locator(f'.story-dot[data-program="{program}"][data-selected="true"]')
            self.assertEqual(dots.count(),1)
            self.assertEqual(dots.get_attribute('data-quarter'),quarter)

    def geometry(self):
        return self.chart().evaluate("""svg=>({
          dots:[...svg.querySelectorAll('.story-dot')].map(n=>[n.dataset.program,n.dataset.quarter,Number(n.getAttribute('cx')),Number(n.getAttribute('cy'))]),
          branches:[...svg.querySelectorAll('.story-quarter-branch,.story-year-branch')].map(n=>n.getAttribute('d'))
        })""")

    def assert_geometry_equal(self,actual,expected):
        # Whole-pixel document scroll can stop infinitesimally before a phase
        # boundary. Allow SVG's 0.001px path rounding, never visible movement.
        self.assertEqual(len(actual['dots']),len(expected['dots']))
        for point,reference in zip(actual['dots'],expected['dots']):
            self.assertEqual(point[:2],reference[:2])
            for value,target in zip(point[2:],reference[2:]):
                self.assertAlmostEqual(value,target,delta=.002)
        number=r'[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?'
        self.assertEqual(len(actual['branches']),len(expected['branches']))
        for path,reference in zip(actual['branches'],expected['branches']):
            self.assertEqual(re.sub(number,'#',path),re.sub(number,'#',reference))
            for value,target in zip(re.findall(number,path),re.findall(number,reference)):
                self.assertAlmostEqual(float(value),float(target),delta=.002)

    def remember_nodes(self):
        self.page.evaluate("window.__qaDots=[...document.querySelectorAll('.story-dot')]")

    def same_nodes(self):
        self.assertTrue(self.page.evaluate("""()=>{const nodes=[...document.querySelectorAll('.story-dot')];
          return nodes.length===64&&nodes.every((node,index)=>node===window.__qaDots[index]);}"""))

    def counts(self, expected_ow, expected_odsp):
        self.assertEqual(self.page.locator('.story-dot').count(), 64)
        for program, expected in [('OW',expected_ow),('ODSP',expected_odsp)]:
            self.assertEqual(self.page.locator(f'.story-dot[data-program="{program}"][data-visible="true"]').count(), expected)

    def scatter_values(self):
        """Recover scale from rendered tick marks, independently of layout code."""
        self.counts(32,32)
        svg=self.chart()
        self.assertEqual(svg.get_attribute('data-x-domain'), '-4,8')
        self.assertEqual(svg.get_attribute('data-y-domain'), '-24,24')
        self.assertEqual(svg.locator('.story-x-tick-label').all_text_contents(), ['−4','0','+4','+8']*2)
        self.assertEqual(svg.locator('.story-y-tick-label').all_text_contents(), ['−24','−12','0','+12','+24']*2)
        xticks=svg.locator('.story-x-tick').evaluate_all("nodes=>nodes.map(n=>n.getAttribute('d'))")
        yticks=svg.locator('.story-y-tick').evaluate_all("nodes=>nodes.map(n=>n.getAttribute('d'))")
        def xy(path):
            match=re.match(r'M([-+0-9.eE]+),([-+0-9.eE]+)',path)
            self.assertIsNotNone(match,path)
            return tuple(map(float,match.groups()))
        scales=[]
        for index,program in enumerate(['OW','ODSP']):
            left=xy(xticks[index*4])[0]
            right=xy(xticks[index*4+3])[0]
            bottom=xy(yticks[index*5])[1]
            top=xy(yticks[index*5+4])[1]
            scales.append((right-left,bottom-top))
            for row in ROWS:
                point=svg.locator(f'.story-dot[data-program="{program}"][data-quarter="{row["quarter"]}"]')
                expected_x=left+(row['unemploymentYoY']+4)/12*(right-left)
                expected_y=bottom-(row['owYoY' if program=='OW' else 'odspYoY']+24)/48*(bottom-top)
                self.assertAlmostEqual(float(point.get_attribute('cx')),expected_x,delta=.02)
                self.assertAlmostEqual(float(point.get_attribute('cy')),expected_y,delta=.02)
        self.assertAlmostEqual(scales[0][0],scales[1][0],places=3)
        self.assertAlmostEqual(scales[0][1],scales[1][1],places=3)

    def radial_values(self):
        """Measure SVG circles in screen pixels; never use renderer scale metadata."""
        self.counts(32,32)
        evidence=self.chart().evaluate("""svg=>{
          const xy=node=>{const m=node.getScreenCTM();const p=new DOMPoint(Number(node.getAttribute('cx')),Number(node.getAttribute('cy'))).matrixTransform(m);return {x:p.x,y:p.y,scale:Math.hypot(m.a,m.b)}};
          return {
            rings:[...svg.querySelectorAll('.story-zero-ring,.story-radial-ring')].map(n=>({...xy(n),program:n.dataset.program,value:Number(n.dataset.value),r:Number(n.getAttribute('r'))*xy(n).scale})),
            dots:[...svg.querySelectorAll('.story-dot')].map(n=>({...xy(n),program:n.dataset.program,quarter:n.dataset.quarter}))
          };
        }""")
        scales=[]
        for program in ['OW','ODSP']:
            rings={ring['value']:ring for ring in evidence['rings'] if ring['program']==program}
            self.assertTrue({-20,0,20}.issubset(rings))
            center=rings[0]
            for ring in rings.values():
                self.assertAlmostEqual(ring['x'],center['x'],places=5)
                self.assertAlmostEqual(ring['y'],center['y'],places=5)
            positive=(rings[20]['r']-center['r'])/20
            negative=(center['r']-rings[-20]['r'])/20
            self.assertGreater(positive,0)
            self.assertAlmostEqual(positive,negative,places=5)
            scales.append(positive)
            distances={}
            for point in [point for point in evidence['dots'] if point['program']==program]:
                row=next(row for row in ROWS if row['quarter']==point['quarter'])
                value=row['owYoY' if program=='OW' else 'odspYoY']
                distance=math.hypot(point['x']-center['x'],point['y']-center['y'])
                distances[point['quarter']]=distance
                self.assertAlmostEqual(distance,center['r']+positive*value,delta=.025,
                                       msg=f'{program} {point["quarter"]} radial value')
                if value>1e-8:self.assertGreater(distance,center['r'])
                elif value< -1e-8:self.assertLess(distance,center['r'])
            if program=='OW':
                four=[distances[quarter] for quarter in FOUR_ORDER]
                self.assertTrue(all(a>b for a,b in zip(four,four[1:])),four)
        self.assertAlmostEqual(scales[0],scales[1],places=5,
                               msg='OW and ODSP must use the same pixels per percentage point')

    def no_overflow(self,label):
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'),label)
        offenders=self.chart().evaluate("""svg=>[...svg.querySelectorAll('text')].filter(node=>{
          let opacity=1;for(let n=node;n&&n!==svg.parentElement;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden')return false;opacity*=Number(s.opacity);}
          const b=node.getBoundingClientRect();return opacity>.1&&b.width&&(b.left< -1||b.right>innerWidth+1);
        }).map(n=>n.textContent)""")
        self.assertEqual(offenders,[],label+' SVG text overflow')

    def test_01_desktop_scroll_morph_changes_coordinates_and_paths_and_reverses(self):
        self.open()
        self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'scroll')
        self.remember_nodes()
        snapshots={}
        self.assertEqual(self.page.locator('#q1-tree-story .story-step').count(),8)
        for phase,expected in [(0,(1,0)),(1,(1,1)),(2,(4,4)),(3,(32,32)),(4,(32,32)),(5,(32,32)),(6,(32,32)),(7,(32,32))]:
            self.scroll_progress(phase)
            self.counts(*expected)
            self.same_nodes()
            snapshots[phase]=self.geometry()
            if phase==2:
                for program in ['OW','ODSP']:
                    actual=self.page.locator(f'.story-dot[data-program="{program}"][data-visible="true"]').evaluate_all('nodes=>nodes.map(n=>n.dataset.quarter)')
                    self.assertEqual(set(actual),FOUR)
            if phase in (0,3,4,5,6):
                self.page.screenshot(path=str(SHOTS/f'desktop-phase-{phase}.png'))
        # Intermediate geometry exists only while a triggered transition plays.
        # These comparisons ensure an opacity-only swap cannot pass, then
        # verify that every transition completes without further input.
        for value in [.5,1.5,2.5,3.5,5.5,6.5]:
            lo=int(value)
            self.scroll_progress(lo)
            self.page.locator(f'#q1-tree-story .phase-nav button[data-phase="{lo+1}"]').click()
            self.page.wait_for_function("""lo=>{
              const root=document.querySelector('#q1-tree-story'),p=Number(root.dataset.progress);
              return root.dataset.transition==='moving'&&p>lo+.3&&p<lo+.7;
            }""",arg=lo)
            middle=self.geometry()
            for key in ['dots','branches']:
                self.assertNotEqual(middle[key],snapshots[lo][key])
                self.assertNotEqual(middle[key],snapshots[lo+1][key])
            self.same_nodes()
            if value in (3.5,5.5):
                self.page.screenshot(path=str(SHOTS/f'desktop-morph-{value}.png'))
            self.progress(lo+1,tolerance=.0001)
            self.assert_geometry_equal(self.geometry(),snapshots[lo+1])
        self.scroll_progress(4.5)
        self.assert_geometry_equal(self.geometry(),snapshots[4])
        # A real navigation click scrolls to a whole-pixel document position;
        # the numeric keyframe must not keep an intermediate-state caption.
        self.page.locator('.phase-nav button[data-phase="4"]').click()
        self.page.wait_for_function('Number(document.querySelector("#story-viz").dataset.progress)===4')
        self.assertEqual(self.chart().locator('.story-structure-caption').text_content(),
                         'Shared radius · color runs from zero to value')
        self.assert_geometry_equal(self.geometry(),snapshots[4])
        for phase in [7,6,5,4,3,2,1,0]:
            self.scroll_progress(phase)
            self.assertEqual(self.geometry(),snapshots[phase])
            self.same_nodes()

    def test_02_final_scatter_projects_all_64_observations_on_shared_axes(self):
        self.open()
        self.stage(FINAL_PHASE)
        self.scatter_values()
        self.assertEqual(self.chart().get_attribute('data-position-encoding'),'unemployment-yoy,cases-yoy')
        self.page.set_viewport_size({'width':390,'height':844})
        self.page.wait_for_function("document.querySelector('#q1-tree-story').dataset.mode==='manual'")
        self.stage(FINAL_PHASE)
        self.scatter_values()

    def test_03_shared_quarter_true_readouts_pointer_and_pin(self):
        self.page.set_viewport_size({'width':850,'height':1000})
        self.open()
        self.assertTrue(self.page.locator('#selected-quarter').is_disabled())
        self.stage(FINAL_PHASE)
        self.page.locator('#selected-quarter').select_option('2021 Q3')
        self.selected('2021 Q3')
        self.text('#read-u','−2.8')
        self.text('#read-ow','−16.0%')
        self.text('#read-odsp','−1.9%')
        self.assertEqual(self.page.locator('#pin-quarter').get_attribute('aria-pressed'),'true')
        self.page.locator('#pin-quarter').click()
        self.page.wait_for_function("document.querySelector('#pin-quarter').getAttribute('aria-pressed')==='false'")
        point=self.page.locator('.story-dot-hit[data-program="OW"][data-quarter="2020 Q2"]')
        point.hover()
        self.selected('2020 Q2')
        self.text('#read-u','+7.5')
        self.text('#read-ow','−3.3%')
        self.text('#read-odsp','+1.2%')
        point.click()
        self.page.wait_for_function("document.querySelector('#pin-quarter').getAttribute('aria-pressed')==='true'")
        self.page.locator('.story-dot-hit[data-program="OW"][data-quarter="2021 Q2"]').hover()
        self.selected('2020 Q2')
        self.page.locator('#selected-quarter').focus()
        self.page.keyboard.press('End')
        self.selected('2025 Q4')
        self.assertEqual(self.page.locator('#data-rows tr').count(),32)

    def test_04_mobile_phase_navigation_morphs_with_keyboard_and_reduced_motion_snaps(self):
        self.page.set_viewport_size({'width':390,'height':844})
        self.open()
        self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'manual')
        nav=self.page.locator('#q1-tree-story .phase-nav')
        self.assertEqual(nav.locator('button[data-phase]').count(),8)
        self.assertEqual(self.page.locator('#story-progress,.scrub-control').count(),0)
        self.remember_nodes()
        self.stage(5);before=self.geometry()
        self.stage(FINAL_PHASE);after=self.geometry()
        self.stage(5)
        # A real keyboard activation must animate the same nodes through
        # intermediate geometry even though the direct scrubber is gone.
        nav.locator(f'button[data-phase="{FINAL_PHASE}"]').press('Enter')
        self.page.wait_for_function("()=>{const p=Number(document.querySelector('#story-viz').dataset.progress);return p>5.3&&p<5.7}")
        middle=self.geometry()
        self.assertNotEqual(middle['dots'],before['dots'])
        self.assertNotEqual(middle['dots'],after['dots'])
        self.assertNotEqual(middle['branches'],before['branches'])
        self.same_nodes()
        self.progress(FINAL_PHASE)
        self.assertEqual(nav.locator('button[aria-pressed="true"]').get_attribute('data-phase'),str(FINAL_PHASE))
        nav.locator('button[data-phase="5"]').press('Space')
        self.progress(5)
        self.assert_geometry_equal(self.geometry(),before)
        self.page.emulate_media(reduced_motion='reduce')
        self.page.wait_for_function("Number.isInteger(Number(document.querySelector('#story-viz').dataset.progress))")
        self.stage(2);self.counts(4,4)
        for key,phase in [('Home',0),('End',7),('ArrowUp',6),('ArrowDown',7)]:
            nav.locator('button[aria-pressed="true"]').press(key)
            self.progress(phase,tolerance=.0001)
            self.assertEqual(nav.locator('button[aria-pressed="true"]').get_attribute('data-phase'),str(phase))
        self.same_nodes()
        self.page.set_viewport_size({'width':1440,'height':1000})
        self.page.wait_for_function("document.querySelector('#q1-tree-story').dataset.mode==='scroll'")
        self.scroll_progress(2.7,expected=3)
        self.counts(32,32)
        self.scroll_progress(3.3,expected=3)
        self.same_nodes()

    def test_05_responsive_explanation_and_screenshots(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.open()
        for name,width,height in [('desktop',1440,1000),('desktop-900',1440,900),('desktop-short',1440,800),('laptop',1024,768),('tablet',850,1000),('mobile',390,844),('narrow',320,740)]:
            self.page.set_viewport_size({'width':width,'height':height})
            self.page.wait_for_timeout(100)
            for phase in [0,1,2,3,4,5,6,7]:
                self.stage(phase)
                self.no_overflow(f'{name} phase {phase}')
                if phase in (4,5,6,7):
                    if self.page.locator('#q1-tree-story').get_attribute('data-mode')=='scroll':
                        for selector in ['.graphic-shell','#story-viz','.program-legend','#scene-caption','.phase-nav','#point-details']:
                            if not self.page.locator(selector).is_visible():
                                continue
                            bounds=self.page.locator(selector).bounding_box()
                            self.assertGreaterEqual(bounds['y'],-1,f'{name} {selector} above viewport')
                            self.assertLessEqual(bounds['y']+bounds['height'],height+1,f'{name} {selector} below viewport')
                    self.page.locator('.graphic-shell').screenshot(path=str(SHOTS/f'{name}-phase-{phase}.png'))
            if width<1000:
                self.assertTrue(self.page.locator('#compact-copy').is_visible())
                self.assertGreater(len(self.page.locator('#compact-copy').inner_text()),40)
            self.page.locator('#selected-quarter').select_option('2023 Q2')
            self.selected('2023 Q2')
            self.text('#read-u','0.0')

    def test_06_radial_quantities_and_four_quarter_focus_preserve_all_geometry(self):
        self.open()
        self.stage(4)
        self.radial_values()
        fixed=self.geometry()
        self.remember_nodes()
        for index,(quarter,pressure,cases) in enumerate(zip(FOUR_ORDER,['+7.5','+4.9','+4.0','+2.7'],['−3.3%','−10.9%','−14.7%','−20.0%'])):
            self.scroll_progress(4+(index+1)/4)
            self.page.wait_for_function("q=>document.querySelector('#q1-tree-story').dataset.focusQuarter===q",arg=quarter)
            # At the fourth completed highlight, the caption summarizes all
            # four quarters; its active quarter card still shows exact values.
            caption=self.page.locator('#scene-caption' if index<3 else '#focus-sequence .is-current').inner_text()
            self.assertIn(quarter,caption)
            self.assertIn(pressure,caption)
            self.assertIn(cases,caption)
            self.assert_geometry_equal(self.geometry(),fixed)
            self.same_nodes()
            highlighted=self.page.locator('.story-dot[data-program="OW"][data-focused="true"]').evaluate_all('nodes=>nodes.map(n=>n.dataset.quarter)')
            self.assertIn(quarter,highlighted)
            self.assertTrue(set(highlighted).issubset(FOUR))
            self.assertEqual(set(highlighted),set(FOUR_ORDER[:index+1]))
            self.assertTrue(self.page.locator('.story-dot[data-program="OW"][data-focused="true"]')
                            .evaluate_all('nodes=>nodes.every(n=>Number(n.dataset.focusIntensity)===1)'),
                            'A completed quarter stop must finish its highlight')
        self.stage(5)
        self.assert_geometry_equal(self.geometry(),fixed)
        self.counts(32,32)
        self.assertEqual(set(self.page.locator('.story-dot[data-program="OW"][data-focused="true"]').evaluate_all('nodes=>nodes.map(n=>n.dataset.quarter)')),FOUR)
        self.page.screenshot(path=str(SHOTS/'desktop-four-quarter-focus.png'))
        self.page.set_viewport_size({'width':390,'height':844})
        self.page.wait_for_function("document.querySelector('#q1-tree-story').dataset.mode==='manual'")
        self.stage(4)
        self.radial_values()
        self.stage(5)
        self.assertTrue(self.page.locator('#focus-sequence').is_visible())
        for quarter,pressure,cases in zip(FOUR_ORDER,['+7.5','+4.9','+4.0','+2.7'],['−3.3%','−10.9%','−14.7%','−20.0%']):
            item=self.page.locator(f'#focus-sequence [data-focus-quarter="{quarter}"]')
            self.assertTrue(item.is_visible())
            self.assertIn(pressure,item.inner_text())
            self.assertIn(cases,item.inner_text())

    def test_07_direction_scene_holds_under_real_wheel_then_rewinds_and_continues(self):
        self.open()
        self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'),'scroll')
        self.stage(6)
        self.remember_nodes()
        fixed=self.geometry()
        center=self.page.evaluate('scrollY')
        height=self.page.viewport_size['height']
        self.page.mouse.move(self.page.viewport_size['width']-5,height/2)

        def wheel_to(offset):
            target=center+offset*height
            current=self.page.evaluate('scrollY')
            self.page.mouse.wheel(0,target-current)
            self.page.wait_for_function('target=>Math.abs(scrollY-target)<2',arg=target)

        for offset in (.25,-.25,.25):
            wheel_to(offset)
            self.progress(6,tolerance=.0001)
            self.assert_geometry_equal(self.geometry(),fixed)
            self.assertEqual(self.chart().get_attribute('data-interactive'),'true')
            self.assertEqual(self.page.locator('.story-dot-hit[data-visible="true"]').count(),64)
            self.same_nodes()
        wheel_to(1.1)
        self.page.wait_for_function("()=>{const p=Number(document.querySelector('#story-viz').dataset.progress);return p>6&&p<7}")
        self.assertNotEqual(self.geometry()['dots'],fixed['dots'])
        self.progress(7,tolerance=.0001)
        wheel_to(.25)
        self.progress(6,tolerance=.0001)
        self.assert_geometry_equal(self.geometry(),fixed)
        wheel_to(-1.3)
        self.page.wait_for_function("()=>{const p=Number(document.querySelector('#story-viz').dataset.progress);return p>5&&p<6}")
        self.assertNotEqual(self.geometry()['dots'],fixed['dots'])
        self.progress(5,tolerance=.0001)
        wheel_to(-.25)
        self.progress(6,tolerance=.0001)
        self.assert_geometry_equal(self.geometry(),fixed)
        self.same_nodes()
        self.page.screenshot(path=str(SHOTS/'direction-scroll-hold.png'))

        # Direct document scroll and navigation must reach the same positions
        # in both directions; phase 6 goes to the middle of its reading interval.
        positions=[]
        for value,finished in ((5.3,5),(6,6),(6.7,7),(6,6),(5.3,5)):
            self.scroll_progress(value,expected=finished)
            self.page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
            positions.append(self.page.evaluate('scrollY'))
            if value==6:
                self.assertAlmostEqual(positions[-1],center,delta=1)
                self.assert_geometry_equal(self.geometry(),fixed)
            self.same_nodes()
        self.assertLess(positions[0],positions[1])
        self.assertLess(positions[1],positions[2])
        self.assertAlmostEqual(positions[0],positions[4],delta=1)


if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(StoryTests))
    print(json.dumps({'tests':result.testsRun,'passed':result.testsRun-len(result.errors)-len(result.failures),
                      'failures':len(result.failures),'errors':len(result.errors),'screenshots':str(SHOTS)},ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
