#!/usr/bin/env python3
"""Real input and source-value checks for Q1's linked quarter details.

Serve the repository with ``python3 static_server.py 8768`` first. These
checks use Chromium, not native Safari. Expected values come from the pinned
CSV files rather than the generated data.js or SVG data attributes.
"""
from collections import Counter, defaultdict
import csv
from decimal import Decimal, ROUND_HALF_UP
import json
import os
from pathlib import Path
import re
import sys
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


BASE = os.environ.get('Q1_TREE_STORY_URL', 'http://127.0.0.1:8768/q1/')
OUT = Path(os.environ.get('Q1_POINT_DETAILS_SCREENSHOTS', '/tmp/q1-point-details-qa'))
DATA = Path(__file__).resolve().parents[1] / 'data'
FOUR = ['2020 Q2', '2020 Q3', '2020 Q4', '2021 Q1']


def source_records():
    cases = {}
    for program in ('OW', 'ODSP'):
        with (DATA / (program.lower() + '.csv')).open(newline='', encoding='utf-8-sig') as handle:
            cases[program] = {(int(row['year']), int(row['quarter'])): float(row['cases'])
                              for row in csv.DictReader(handle)}
    months = defaultdict(list)
    with (DATA / 'unemployment.csv').open(newline='', encoding='utf-8-sig') as handle:
        for row in csv.DictReader(handle):
            key = (int(row['year']), (int(row['month']) - 1) // 3 + 1)
            months[key].append(float(row['ont_unemployment_rate_pct']))
    assert all(len(values) == 3 for values in months.values())
    rates = {key: sum(values) / 3 for key, values in months.items()}
    records = {}
    for year in range(2018, 2026):
        for quarter in range(1, 5):
            key, previous = (year, quarter), (year - 1, quarter)
            row = {'quarter': f'{year} Q{quarter}', 'previous': f'{year - 1} Q{quarter}',
                   'rate': rates[key], 'rate_change': rates[key] - rates[previous],
                   'period': 'pre' if year < 2020 else 'during' if key <= (2023, 1) else 'post'}
            for program in cases:
                current, prior = cases[program][key], cases[program][previous]
                row[program] = {'current': current, 'previous': prior, 'change': current - prior,
                                'yoy': 100 * (current / prior - 1)}
            records[row['quarter']] = row
    return records


ROWS = source_records()


def numeric(value, digits=0, signed=False):
    # Match human-facing decimal rounding without deriving one rounded field
    # from another: the underlying source precision must be retained.
    absolute = Decimal(str(abs(value))).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    prefix = '' if abs(value) < 1e-8 or not signed else '+' if value > 0 else '−'
    return prefix + format(absolute, f',.{digits}f')


def direction(value):
    return 0 if abs(value) < 1e-8 else 1 if value > 0 else -1


class PointDetailsTests(unittest.TestCase):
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
        self.errors, self.bad_http, self.requests = [], [], []
        self.context = None
        self.make_page(1440, 1000)

    def make_page(self, width, height, mobile=False):
        if self.context is not None:
            self.context.close()
        self.context = self.browser.new_context(viewport={'width': width, 'height': height},
                                                has_touch=mobile, is_mobile=mobile)
        # Keep exact label/branch checks deterministic while the real
        # scrolling, stage morphs and point interactions remain active.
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
        self.page.set_default_timeout(10000)
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.context.on('request', lambda request: self.requests.append(request.url))
        self.context.on('response', lambda response: self.bad_http.append((response.status, response.url))
                        if response.status >= 400 else None)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'JavaScript errors')
        self.assertEqual(self.bad_http, [], 'Missing page resources')
        self.assertEqual([url for url in self.requests if urlparse(url).scheme in ('http', 'https')
                          and urlparse(url).netloc != urlparse(BASE).netloc], [], 'External runtime requests')

    def open(self):
        self.page.goto(BASE, wait_until='load')
        self.page.locator('#q1-tree-story[data-ready="true"]').wait_for()

    def progress(self, value):
        self.page.wait_for_function("""v=>document.querySelector('#q1-tree-story').dataset.transition==='settled'
          && Number(document.querySelector('#story-viz').dataset.progress)===v""", arg=value)

    def stage(self, value):
        # Whole phases use navigation. Fractional 4..5 values are completed
        # quarter highlights triggered by measured document positions.
        if float(value).is_integer():
            self.page.locator(f'#q1-tree-story .phase-nav button[data-phase="{int(value)}"]').click()
        else:
            self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-mode'), 'scroll')
            self.page.evaluate("""value=>{
              const centers=[...document.querySelectorAll('#q1-tree-story .story-step')]
                .map(step=>scrollY+step.getBoundingClientRect().top+step.offsetHeight/2-innerHeight/2);
              const hold=Math.min(innerHeight*.35,(centers[6]-centers[5])*.45,(centers[7]-centers[6])*.45);
              const lower=Math.floor(value),upper=Math.ceil(value);
              const start=centers[lower]+(lower===6 ? hold : 0);
              const end=centers[upper]-(upper===6 ? hold : 0);
              scrollTo({top:start+(end-start)*(value-lower),behavior:'instant'});
            }""", value)
        self.progress(value)
        if float(value).is_integer():
            self.page.wait_for_function("v=>Number(document.querySelector('#story-viz').dataset.progress)===v",arg=value)
        if self.page.locator('#q1-tree-story').get_attribute('data-mode') == 'scroll':
            self.page.evaluate("""()=>new Promise(resolve=>{
              let last=scrollY,stable=0;
              function check(){stable=scrollY===last?stable+1:0;last=scrollY;
                if(stable>=4)resolve();else requestAnimationFrame(check);}
              requestAnimationFrame(check);
            })""")
        self.progress(value)

    def text(self, selector, expected):
        self.page.wait_for_function("([s,v])=>document.querySelector(s).textContent.trim()===v",
                                    arg=[selector, expected])

    def selected(self, quarter, source=None):
        self.text('#selected-label', quarter)
        self.page.wait_for_function("q=>document.querySelector('#q1-tree-story').dataset.quarter===q", arg=quarter)
        for program in ('OW', 'ODSP'):
            dots = self.page.locator(f'.story-dot[data-program="{program}"][data-selected="true"]')
            self.assertEqual(dots.count(), 1)
            self.assertEqual(dots.get_attribute('data-quarter'), quarter)
        if source:
            self.assertEqual(self.page.locator('#q1-tree-story').get_attribute('data-selection-source'), source)

    def detail_values(self, quarter):
        row = ROWS[quarter]
        self.selected(quarter)
        self.text('#previous-quarter', row['previous'])
        self.text('#detail-unemployment', numeric(row['rate'], 2) + '%')
        self.text('#read-u', numeric(row['rate_change'], 1, signed=True))
        for program in ('OW', 'ODSP'):
            prefix = '#detail-' + program.lower()
            for field in ('current', 'previous', 'change'):
                self.text(prefix + '-' + field, numeric(row[program][field], signed=field == 'change'))
            self.text('#read-' + program.lower(), numeric(row[program]['yoy'], 1, signed=True) + '%')

    def hit(self, program, quarter):
        return self.page.locator(f'.story-dot-hit[data-program="{program}"][data-quarter="{quarter}"]')

    def same_nodes(self):
        self.assertTrue(self.page.evaluate("""()=>{
          const now=[...document.querySelectorAll('#story-viz .story-dot')];
          return now.length===64&&now.every((node,i)=>node===window.__detailTestNodes[i]);
        }"""), 'Regrouping must preserve each of the 64 observations')

    def test_01_tree_details_show_source_values_and_previous_year_boundary(self):
        self.make_page(850, 1000)
        self.page.emulate_media(reduced_motion='reduce')
        self.open()
        self.stage(3)
        self.assertTrue(self.page.locator('#point-details').is_visible())
        for quarter in ('2020 Q2', '2018 Q1', '2023 Q2'):
            with self.subTest(quarter=quarter):
                self.page.locator('#selected-quarter').select_option(quarter)
                self.detail_values(quarter)
                self.assertEqual(self.page.locator('#pin-quarter').get_attribute('aria-pressed'), 'true')
        self.page.locator('#selected-quarter').select_option('2020 Q2')
        self.detail_values('2020 Q2')
        self.page.locator('#point-details').screenshot(path=str(OUT / 'quarter-values-2020-q2.png'))

    def test_02_keyboard_hover_pin_and_linked_tree_labels(self):
        self.make_page(850, 1000)
        self.open()
        self.stage(3)
        point = self.hit('OW', '2020 Q2')
        self.assertEqual(point.get_attribute('role'), 'button')
        point.focus()
        self.selected('2020 Q2', 'focus')
        self.page.keyboard.press('ArrowRight')
        self.selected('2020 Q3', 'focus')
        self.page.keyboard.press('Space')
        self.page.wait_for_function("document.querySelector('#pin-quarter').getAttribute('aria-pressed')==='true'")
        self.selected('2020 Q3', 'pinned')
        self.hit('OW', '2018 Q1').hover()
        self.detail_values('2020 Q3')
        self.page.locator('#follow-story').click()
        self.selected('2020 Q2', 'story')
        self.hit('ODSP', '2018 Q1').click()
        self.selected('2018 Q1', 'pinned')
        self.detail_values('2018 Q1')
        for program in ('OW', 'ODSP'):
            label = self.page.locator(f'.story-selection-label[data-program="{program}"]')
            self.assertIn('2018 Q1', label.text_content())
            self.assertIn(numeric(ROWS['2018 Q1'][program]['yoy'], 1, signed=True) + '%', label.text_content())
            self.assertGreater(float(label.get_attribute('opacity')), .9)

    def test_03_scroll_updates_values_and_regrouping_preserves_observations(self):
        self.open()
        self.page.evaluate("window.__detailTestNodes=[...document.querySelectorAll('#story-viz .story-dot')]")
        for index, quarter in enumerate(FOUR):
            self.stage(4 + (index + 1) / 4)
            self.selected(quarter, 'story')
            self.detail_values(quarter)
            self.same_nodes()
        self.stage(5)
        before = self.page.locator('#story-viz .story-dot').evaluate_all(
            "nodes=>nodes.map(n=>[n.getAttribute('cx'),n.getAttribute('cy')])")
        for phase, kind in ((6, 'relation'),):
            self.stage(phase)
            self.same_nodes()
            self.assertEqual(self.page.locator('.story-dot[data-visible="true"]').count(), 64)
            after = self.page.locator('#story-viz .story-dot').evaluate_all(
                "nodes=>nodes.map(n=>[n.getAttribute('cx'),n.getAttribute('cy')])")
            for program in ('OW', 'ODSP'):
                expected = Counter()
                for row in ROWS.values():
                    u, cases = direction(row['rate_change']), direction(row[program]['yoy'])
                    key = 'zero' if not u or not cases else ('up' if u > 0 else 'down') + '-' + ('up' if cases > 0 else 'down')
                    expected[key] += 1
                labels = self.page.locator(f'.story-group-label[data-group-kind="{kind}"][data-program="{program}"]')
                actual = {}
                for label in labels.all():
                    key = label.get_attribute('data-group-key')
                    count = int(label.get_attribute('data-count'))
                    actual[key] = count
                    self.assertEqual(label.get_attribute('data-denominator'), '32')
                    self.assertGreater(float(label.get_attribute('opacity')), .9)
                    self.assertRegex(label.text_content(), rf'(?<!\d){count}\s*/\s*32(?!\d)')
                self.assertEqual({key: count for key, count in actual.items() if count}, dict(expected))
                self.assertEqual(sum(actual.values()), 32)
                if kind == 'relation':
                    self.assertEqual(actual['zero'], 1, '2023 Q2 unemployment change must not enter a directional bin')
            self.page.locator('.graphic-shell').screenshot(path=str(OUT / f'grouping-{kind}.png'))
        self.assertNotEqual(before, after, 'The same observations must visibly regroup')
        self.assertNotIn('By period', self.page.locator('#q1-tree-story .phase-nav').inner_text())
        self.assertEqual(self.page.locator('#q1-tree-story .story-step').count(), 8)
        self.page.locator('#selected-quarter').select_option('2018 Q1')
        self.stage(6)
        self.selected('2018 Q1', 'pinned')
        self.stage(1)
        self.selected('2020 Q2', 'story')
        self.assertEqual(self.page.locator('#pin-quarter').get_attribute('aria-pressed'), 'false')
        self.same_nodes()

    def test_04_mobile_touch_selection_and_card_fit(self):
        self.make_page(375, 812, mobile=True)
        self.page.emulate_media(reduced_motion='reduce')
        self.open()
        self.stage(3)
        self.hit('OW', '2021 Q3').tap()
        self.selected('2021 Q3', 'pinned')
        self.detail_values('2021 Q3')
        self.page.locator('#point-details').scroll_into_view_if_needed()
        self.assertFalse(self.page.evaluate('document.documentElement.scrollWidth>innerWidth+1'))
        offenders = self.page.locator('#point-details').evaluate("""card=>{
          return [card,...card.querySelectorAll('button,select,th,td,strong,b')].filter(n=>{
            const r=n.getBoundingClientRect();return r.width&&(r.left< -1||r.right>innerWidth+1);
          }).map(n=>n.id||n.textContent.trim());
        }""")
        self.assertEqual(offenders, [], 'Mobile details must remain within the viewport')
        self.assertEqual(self.page.locator('.story-dot').count(), 64)
        self.page.locator('#point-details').screenshot(path=str(OUT / 'mobile-quarter-details.png'))

    def inspect_point(self, program, quarter, keyboard=False):
        point = self.hit(program, quarter)
        # Playwright hover scrolls clipped targets first. Finish that scroll
        # before entering, because scrolling deliberately dismisses a card.
        point.scroll_into_view_if_needed()
        self.page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
        if keyboard:
            point.focus()
        else:
            point.hover()

    def tooltip_values(self, program, quarter):
        tooltip = self.page.locator('#point-tooltip')
        tooltip.wait_for(state='visible')
        self.assertEqual(tooltip.get_attribute('role'), 'tooltip')
        self.assertEqual(tooltip.get_attribute('data-quarter'), quarter)
        self.assertEqual(tooltip.get_attribute('data-program'), program)
        contents = tooltip.inner_text()
        row = ROWS[quarter]
        for value in (quarter, program, numeric(row[program]['current']),
                      numeric(row[program]['previous']), numeric(row[program]['change'], signed=True),
                      numeric(row[program]['yoy'], 1, signed=True) + '%'):
            self.assertIn(value, contents)
        bounds = tooltip.bounding_box()
        viewport = self.page.viewport_size
        self.assertGreaterEqual(bounds['x'], 0)
        self.assertGreaterEqual(bounds['y'], 0)
        self.assertLessEqual(bounds['x'] + bounds['width'], viewport['width'])
        self.assertLessEqual(bounds['y'] + bounds['height'], viewport['height'])

    def test_05_custom_tooltip_values_keyboard_dismissal_and_viewport_fit(self):
        self.make_page(850, 1000)
        self.page.emulate_media(reduced_motion='reduce')
        self.open()
        self.stage(3)
        self.assertEqual(self.page.locator('#story-viz title, #story-viz [title]').count(), 0,
                         'Native tooltips must not reappear over the custom card')
        self.page.evaluate('document.activeElement.blur()')
        self.inspect_point('OW', '2020 Q2')
        self.tooltip_values('OW', '2020 Q2')
        self.assertEqual(self.page.evaluate('document.activeElement.tagName'), 'BODY')
        self.page.screenshot(path=str(OUT / 'custom-tooltip-ow.png'))
        self.page.keyboard.press('Escape')
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.inspect_point('ODSP', '2020 Q2')
        self.tooltip_values('ODSP', '2020 Q2')
        self.page.locator('#q1-tree-story .phase-nav').hover()
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.inspect_point('ODSP', '2018 Q3', keyboard=True)
        self.tooltip_values('ODSP', '2018 Q3')
        self.page.keyboard.press('Escape')
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.inspect_point('OW', '2025 Q4')
        self.tooltip_values('OW', '2025 Q4')
        self.stage(6)
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.inspect_point('ODSP', '2020 Q2')
        self.tooltip_values('ODSP', '2020 Q2')
        self.stage(7)
        self.page.locator('#point-tooltip').wait_for(state='hidden')
        self.page.set_viewport_size({'width': 320, 'height': 740})
        self.stage(3)
        self.inspect_point('OW', '2018 Q1', keyboard=True)
        self.tooltip_values('OW', '2018 Q1')
        self.page.screenshot(path=str(OUT / 'custom-tooltip-narrow.png'))

    def test_06_selected_labels_stay_local_without_crossing_the_tree(self):
        self.page.emulate_media(reduced_motion='reduce')
        self.open()
        for width, height in ((1440, 1000), (375, 812)):
            self.page.set_viewport_size({'width': width, 'height': height})
            for phase in (3, 4, 6, 7):
                self.stage(phase)
                for quarter in ('2018 Q1', '2020 Q2', '2022 Q1', '2025 Q4'):
                    self.page.locator('#selected-quarter').select_option(quarter)
                    self.selected(quarter, 'pinned')
                    geometry = self.page.locator('#story-viz').evaluate("""svg=>{
                      const bounds=svg.getBoundingClientRect();
                      return {
                        leaders:[...svg.querySelectorAll('.story-selection-leader')]
                          .filter(n=>Number(n.getAttribute('opacity'))>.1)
                          .map(n=>n.getTotalLength()),
                        labels:[...svg.querySelectorAll('.story-selection-label')]
                          .filter(n=>Number(n.getAttribute('opacity'))>.1)
                          .map(n=>{const b=n.getBoundingClientRect();return {
                            text:n.textContent,left:b.left-bounds.left,right:b.right-bounds.left,
                            top:b.top-bounds.top,bottom:b.bottom-bounds.top};}),
                        width:bounds.width,height:bounds.height
                      };
                    }""")
                    self.assertEqual(len(geometry['labels']), 2)
                    for length in geometry['leaders']:
                        self.assertLessEqual(length, 60,
                            f'{width}px phase {phase} {quarter}: the callout leader must stay beside its point')
                    for label in geometry['labels']:
                        self.assertGreaterEqual(label['left'], -1)
                        self.assertLessEqual(label['right'], geometry['width'] + 1)
                        self.assertGreaterEqual(label['top'], -1)
                        self.assertLessEqual(label['bottom'], geometry['height'] + 1)
                self.page.locator('.graphic-shell').screenshot(path=str(OUT / f'local-labels-{width}-{phase}.png'))

    def test_07_four_quarter_cohort_survives_direction_morph_and_scatter_restores_context(self):
        self.open()
        self.page.mouse.move(1, 1)
        self.page.evaluate("window.__detailTestNodes=[...document.querySelectorAll('#story-viz .story-dot')]")
        self.stage(5)
        snapshot = """()=>({
          progress:Number(document.querySelector('#story-viz').dataset.progress),
          sameNodes:[...document.querySelectorAll('#story-viz .story-dot')]
            .every((node,index)=>node===window.__detailTestNodes[index]),
          programs:Object.fromEntries(['OW','ODSP'].map(program=>[program,{
            points:[...document.querySelectorAll('.story-dot[data-program="'+program+'"]')]
              .map(n=>({quarter:n.dataset.quarter,focused:n.dataset.focused==='true',opacity:Number(n.getAttribute('opacity'))})),
            halos:[...document.querySelectorAll('.story-focus-halo[data-program="'+program+'"]')]
              .map(n=>({quarter:n.dataset.quarter,opacity:Number(n.getAttribute('opacity'))}))
          }]))
        })"""
        samples=[self.page.evaluate(snapshot)]
        # Capture DOM evidence on animation frames while the real navigation
        # transition plays; intermediate states can no longer be parked by scroll.
        self.page.evaluate("""()=>{
          const snapshot=SNAPSHOT, targets=[5.25,5.5,5.75], samples=[];
          window.__qaCohortFrames=new Promise(resolve=>{
            const started=performance.now();
            function tick(){
              const p=Number(document.querySelector('#story-viz').dataset.progress);
              if(targets.length&&p>=targets[0]&&p<6){samples.push(snapshot());targets.shift();}
              if(!targets.length)resolve({samples});
              else if(performance.now()-started>4000)resolve({samples,error:'Missing timed morph samples'});
              else requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          });
        }""".replace('SNAPSHOT',snapshot))
        self.page.locator('#q1-tree-story .phase-nav button[data-phase="6"]').click()
        moving=self.page.evaluate('window.__qaCohortFrames')
        self.assertNotIn('error',moving,moving)
        self.assertEqual(len(moving['samples']),3)
        samples.extend(moving['samples'])
        self.progress(6)
        samples.append(self.page.evaluate(snapshot))
        for sample in samples:
            progress=sample['progress']
            self.assertTrue(sample['sameNodes'])
            for program in ('OW', 'ODSP'):
                evidence = sample['programs'][program]['points']
                self.assertEqual(len(evidence),32)
                focus = [point for point in evidence if point['focused']]
                context = [point for point in evidence if not point['focused']]
                self.assertEqual({point['quarter'] for point in focus}, set(FOUR),
                                 f'{program} must keep the same four quarters highlighted at {progress}')
                self.assertEqual(len(context), 28)
                self.assertGreater(min(point['opacity'] for point in focus),
                                   max(point['opacity'] for point in context))
                halos={halo['quarter']:halo['opacity'] for halo in sample['programs'][program]['halos']}
                for quarter in FOUR:
                    self.assertGreater(halos[quarter], .9)
        self.assertEqual(self.page.locator('#story-viz').get_attribute('data-interactive'), 'true')
        self.assertEqual(self.page.locator('.story-dot-hit[data-visible="true"]').count(), 64)
        for program in ('OW', 'ODSP'):
            expected = Counter()
            for quarter in FOUR:
                row = ROWS[quarter]
                u, cases = direction(row['rate_change']), direction(row[program]['yoy'])
                key = 'zero' if not u or not cases else ('up' if u > 0 else 'down') + '-' + ('up' if cases > 0 else 'down')
                expected[key] += 1
                point = self.page.locator(f'.story-dot[data-program="{program}"][data-quarter="{quarter}"]')
                self.assertEqual(point.get_attribute('data-relation'), key)
            actual = {}
            labels = self.page.locator(f'.story-group-label[data-program="{program}"]')
            for label in labels.all():
                key = label.get_attribute('data-group-key')
                focused = int(label.get_attribute('data-focus-count'))
                self.assertEqual(label.get_attribute('data-focus-denominator'), '4')
                actual[key] = focused
                if focused:
                    self.assertRegex(label.locator('.story-group-focus-count').text_content(),
                                     rf'(?<!\d){focused}\s*/\s*4(?!\d)')
            self.assertEqual({key: count for key, count in actual.items() if count}, dict(expected))
            self.assertEqual(sum(actual.values()), 4)
        # A subdued observation remains inspectable, without becoming part
        # of the four-quarter cohort used in the comparison above.
        self.inspect_point('ODSP', '2018 Q1')
        self.hit('ODSP', '2018 Q1').click()
        self.selected('2018 Q1', 'pinned')
        self.detail_values('2018 Q1')
        self.assertEqual(self.page.locator('.story-dot[data-focused="true"]').count(), 8)
        self.page.locator('.graphic-shell').screenshot(path=str(OUT / 'four-quarter-direction-cohort.png'))
        self.stage(7)
        self.same_nodes()
        self.assertEqual(self.page.locator('.story-dot[data-focused="true"]').count(), 0)
        self.assertEqual(self.page.locator('.story-dot[data-visible="true"]').count(), 64)
        opacities = self.page.locator('.story-dot').evaluate_all(
            "nodes=>nodes.map(n=>Number(n.getAttribute('opacity')))")
        self.assertTrue(all(opacity > .99 for opacity in opacities), 'The final scatter restores all observations')


if __name__ == '__main__':
    names = sys.argv[1:] or [f'PointDetailsTests.{name}' for name in sorted(PointDetailsTests.__dict__)
                            if name.startswith('test_')]
    suite = unittest.defaultTestLoader.loadTestsFromNames(names, module=sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests': result.testsRun, 'passed': result.testsRun - len(result.failures) - len(result.errors),
                      'failures': len(result.failures), 'errors': len(result.errors), 'artifacts': str(OUT),
                      'engine': 'Chromium; native Safari unavailable'}))
    raise SystemExit(not result.wasSuccessful())
