#!/usr/bin/env python3
"""Compare Q2's first reverse paint with its close/reopen paint.

This targets the reported Safari symptom (a live tooltip over a missing chart),
using Chromium to verify the resulting surface contract. It does not reproduce
or certify native Safari painting. Run with SCROLL_JOURNEY_URL pointing to the
repository Range server. Artifacts are written outside the repository.
"""
from io import BytesIO
import json
from pathlib import Path
import sys
import unittest

from PIL import Image
from test_q2_reentry import Q2ReentryTests

OUT = Path('/tmp/q2-tooltip-surface-qa')


class Q2TooltipSurfaceTests(Q2ReentryTests):
    def setUp(self):
        super().setUp()
        OUT.mkdir(parents=True, exist_ok=True)
        self.cadence = 160

    def surface_state(self, q2):
        state = self.snapshot(q2)
        state['surface'] = self.page.evaluate("""()=>{
          const d=document.querySelector('#chapter-dialog'),w=d.querySelector('.chapter-frames');
          return {modal:d.matches(':modal'),open:d.open,focus:document.activeElement?.id,
            wrapper:{x:w.scrollLeft,y:w.scrollTop,width:w.clientWidth,scrollWidth:w.scrollWidth}};
        }""")
        state['paintLayers'] = q2.evaluate("""()=>{
          const describe=(n,pseudo=null)=>{const s=getComputedStyle(n,pseudo);return {
            selector:n.tagName+'#'+n.id+'.'+n.className,pseudo,
            display:s.display,visibility:s.visibility,opacity:s.opacity,
            transform:s.transform,translate:s.translate,scale:s.scale,
            overflow:s.overflow,isolation:s.isolation,position:s.position,
            rect:n.getBoundingClientRect().toJSON()}};
          const chart=document.querySelector('#scChart'),layers=[];
          for(let n=chart;n;n=n.parentElement)layers.push(describe(n));
          const slide=document.querySelector('.story-slide');
          const tip=document.querySelector('#tip');
          return {layers,story:describe(document.querySelector('#story')),
            before:describe(slide,'::before'),covered:slide.dataset.covered,phase:slide.dataset.coverPhase,
            tip:{...describe(tip),hidden:tip.hidden,text:tip.innerText,bodyChild:tip.parentElement===document.body},
            sameDocument:window.__qaSurfaceRefs?.body===document.body,
            sameStory:window.__qaSurfaceRefs?.story===document.querySelector('#story'),
            entries:window.__qaSurfaceEntries||[]};
        }""")
        return state

    def painted_surface(self, q2, label, tooltip=False):
        # Capture before geometry/style reads, so those reads cannot be the
        # operation that first makes an otherwise missing surface visible.
        raw = self.page.screenshot(path=str(OUT / (label + '.png')))
        state = self.surface_state(q2)
        self.samples[label] = state
        root, child = state['root'], state['child']
        active = next(n for n in root['frames'] if n['id'] == 'chapter-frame-q2')
        self.assertTrue(state['surface']['open'])
        self.assertFalse(state['surface']['modal'], 'Cached reader must stay out of the native modal top layer')
        self.assertEqual(root['hit'], 'chapter-frame-q2')
        self.assertFalse(root['overlay'])
        self.assertFalse(active['inert'])
        self.assertEqual(active['visibility'], 'visible')
        self.assertGreater(float(active['opacity']), .99)
        self.assertAlmostEqual(active['rect']['left'], 0, delta=1)
        self.assertEqual(state['surface']['wrapper']['x'], 0)
        self.assertEqual(state['surface']['wrapper']['y'], 0)
        self.assertEqual(child['scene'], 6)
        self.assertTrue(child['active'])
        self.assertAlmostEqual(child['y'], child['max'], delta=2)
        self.assertEqual(child['viewport'], [2000, round(active['rect']['height'])])
        for sibling in root['frames']:
            if sibling['id'] == active['id']:
                continue
            self.assertTrue(sibling['inert'])
            a, b = active['rect'], sibling['rect']
            overlap = max(0, min(a['right'], b['right']) - max(a['left'], b['left'])) * max(
                0, min(a['bottom'], b['bottom']) - max(a['top'], b['top']))
            self.assertLessEqual(overlap, 1, 'Inactive iframe must not cover the visible reader')
        layers = state['paintLayers']
        self.assertTrue(layers['sameDocument'])
        self.assertTrue(layers['sameStory'])
        self.assertEqual(layers['covered'], 'false')
        self.assertEqual(layers['phase'], 'settled')
        for layer in [layers['story'], layers['before']]:
            for prop in ['transform', 'translate', 'scale']:
                self.assertEqual(layer[prop], 'none', f'Settled {layer["selector"]} {prop}')
        for layer in layers['layers']:
            self.assertEqual(layer['visibility'], 'visible', layer['selector'])
            self.assertNotEqual(layer['display'], 'none', layer['selector'])
            self.assertGreater(float(layer['opacity']), .99, layer['selector'])
        self.assertEqual(layers['tip']['hidden'], not tooltip)
        self.assertTrue(layers['tip']['bodyChild'])
        self.assertEqual(layers['tip']['position'], 'fixed')
        self.assertEqual(q2.locator('#cmaSel').input_value(), '532')
        self.assertEqual(q2.locator('#period').get_by_role('button', name='During', exact=True)
                         .get_attribute('aria-pressed'), 'true')

        image = Image.open(BytesIO(raw)).convert('RGB')
        fr = active['rect']
        def box(rect):
            return (max(0, int(rect['left'] + fr['left'])),
                    max(0, int(rect['top'] + fr['top'])),
                    min(image.width, int(rect['right'] + fr['left'])),
                    min(image.height, int(rect['bottom'] + fr['top'])))
        def colors(bounds, predicate):
            crop = image.crop(bounds)
            return sum(n for n, rgb in crop.getcolors(crop.width * crop.height) if predicate(rgb))
        body = (0, int(fr['top']) + 5, image.width, image.height)
        light = colors(body, lambda rgb: min(rgb) > 230)
        chart = box(next(n['rect'] for n in child['nodes'] if n['selector'] == '#scChart'))
        is_mark = lambda rgb: (rgb[0] > 180 and rgb[0]-rgb[1] > 35 and rgb[0]-rgb[2] > 35) or (rgb[2] > 140 and rgb[2]-rgb[0] > 35)
        marks = colors(chart, is_mark)
        tip_marks = 0
        if tooltip:
            tip = box(layers['tip']['rect'])
            intersection = (max(chart[0], tip[0]), max(chart[1], tip[1]),
                            min(chart[2], tip[2]), min(chart[3], tip[3]))
            if intersection[2] > intersection[0] and intersection[3] > intersection[1]:
                tip_marks = colors(intersection, is_mark)
            self.assertGreater(colors(tip, lambda rgb: max(rgb) < 150), 80,
                               'The tooltip text itself must actually paint')
        marks -= tip_marks
        card = box(next(n['rect'] for n in child['nodes'] if n['selector'] == '.explore-step .step-card'))
        card_ink = colors(card, lambda rgb: max(rgb) < 150)
        card_light = colors(card, lambda rgb: min(rgb) > 230) / ((card[2]-card[0])*(card[3]-card[1]))
        pixels = {'bodyLightFraction': light / ((body[2]-body[0])*(body[3]-body[1])),
                  'chartMarksExcludingTooltip': marks, 'excludedTooltipMarks': tip_marks,
                  'cardInk': card_ink, 'cardLightFraction': card_light}
        state['pixels'] = pixels
        self.assertGreater(pixels['bodyLightFraction'], .65, 'Reader body must paint its light surface')
        self.assertGreater(marks, 150, 'Tooltip swatches cannot substitute for visible chart points')
        self.assertGreater(card_light, .6, 'A missing card exposing the dark parent cannot count as text')
        self.assertGreater(card_ink, 150, 'The narrative card must paint alongside the chart')
        return state

    def hover_quarters(self, q2, label, expected=None):
        # Choose two well-separated real data points. The transparent sc-hit
        # rect owns pointer events; hovering the circle locator is not valid.
        points = q2.evaluate("""()=>{
          const point=n=>{const m=n.getScreenCTM(),p=new DOMPoint(+n.getAttribute('cx'),+n.getAttribute('cy')).matrixTransform(m);
            return {x:p.x,y:p.y,label:n.__data__.r.label,id:n.__data__.e.id,ow:n.classList.contains('ow')}};
          const all=[...document.querySelectorAll('#scChart circle.scd')].map(point);
          return all.filter(p=>p.id==='532'&&p.ow).map(p=>({...p,
            separation:Math.min(...all.filter(q=>q!==p).map(q=>Math.hypot(p.x-q.x,p.y-q.y)))}))
            .sort((a,b)=>b.separation-a.separation).filter((p,i,arr)=>arr.findIndex(q=>q.label===p.label)===i).slice(0,2);
        }""") if expected is None else expected
        self.assertEqual(len(points), 2)
        frame = q2.frame_element().bounding_box()
        titles = []
        for i, point in enumerate(points):
            self.page.mouse.move(15, 20)
            q2.locator('#tip').wait_for(state='hidden')
            self.page.mouse.move(frame['x'] + point['x'], frame['y'] + point['y'])
            q2.locator('#tip:not([hidden]) .t').wait_for()
            title = q2.locator('#tip .t').inner_text()
            self.assertEqual(title, 'Oshawa · ' + point['label'])
            titles.append(title)
            self.painted_surface(q2, f'{label}-hover-{i + 1}', tooltip=True)
        self.assertNotEqual(titles[0], titles[1], 'Two actual pointer positions must update the tooltip')
        self.page.mouse.move(15, 20)
        q2.locator('#tip').wait_for(state='hidden')
        return points

    def test_01_first_reverse_and_close_reopen_paint_chart_and_live_tooltip(self):
        try:
            self.open()
            self.advance(lambda: self.opened('q2'), 900)
            q2 = self.reader('q2')
            q2.evaluate("""()=>{
              window.__qaQ2Document=crypto.randomUUID();
              window.__qaSurfaceRefs={body:document.body,story:document.querySelector('#story')};
              window.__qaSurfaceEntries=[];
              document.addEventListener('chapter:scroll-entry',e=>__qaSurfaceEntries.push({
                ...e.detail,at:performance.now(),y:scrollY,max:document.documentElement.scrollHeight-innerHeight}));
            }""")
            identity = q2.evaluate('window.__qaQ2Document')
            self.advance(lambda: q2.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY<=2'), 1200, q2)
            q2.wait_for_function('window.__scene===6')
            q2.locator('#period').get_by_role('button', name='During', exact=True).click()
            q2.locator('#cmaSel').select_option('532')
            q2.wait_for_function("document.querySelector('#scCard h3').textContent==='Oshawa'")
            self.page.wait_for_timeout(800)
            self.painted_surface(q2, 'initial-q2-end')
            self.advance(self.closed, 500, q2)
            self.advance(lambda: self.opened('q1'), 900)
            q1 = self.reader('q1')
            self.advance(lambda: q1.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY<=2'), 1200, q1)
            self.page.wait_for_timeout(400)
            self.advance(self.closed, -1200, q1)
            self.advance(lambda: self.opened('q2'), -800)
            q2 = self.reader('q2')
            self.painted_surface(q2, 'first-reverse-ready')
            self.page.wait_for_timeout(900)
            first = self.painted_surface(q2, 'first-reverse-settled')
            points = self.hover_quarters(q2, 'first-reverse')
            self.assertEqual(q2.evaluate('window.__qaQ2Document'), identity)

            # Match the reported recovery gesture: close, then reverse from
            # the film again. Both openings use the same natural end entry.
            self.page.locator('#close-chapter').click()
            self.page.wait_for_function("!document.querySelector('#chapter-dialog').open")
            self.advance(lambda: self.opened('q2'), -80)
            q2 = self.reader('q2')
            reopened = self.painted_surface(q2, 'closed-then-reopened-ready')
            self.page.wait_for_timeout(900)
            self.painted_surface(q2, 'closed-then-reopened-settled')
            self.hover_quarters(q2, 'closed-then-reopened', expected=points)
            self.assertEqual(q2.evaluate('window.__qaQ2Document'), identity)
            self.assertEqual(first['child']['viewport'], reopened['child']['viewport'])
            self.assertAlmostEqual(first['child']['max'], reopened['child']['max'], delta=1)
            entries = reopened['paintLayers']['entries'][-2:]
            self.assertEqual([e['edge'] for e in entries], ['end', 'end'])
            for entry in entries:
                self.assertAlmostEqual(entry['y'], entry['max'], delta=2)
            # Upward reading remains available after the comparison.
            previous = q2.evaluate('scrollY')
            self.input(-80, q2)
            q2.wait_for_function('y=>Math.abs(scrollY-y)<2', arg=previous-80)
        finally:
            if 'q2' in locals():
                self.samples['final'] = self.surface_state(q2)
                self.page.screenshot(path=str(OUT / 'final.png'))
            (OUT / 'surface-comparison.json').write_text(json.dumps(self.samples, indent=2))


def load_tests(loader, tests, pattern):
    return loader.loadTestsFromNames([
        'Q2TooltipSurfaceTests.test_01_first_reverse_and_close_reopen_paint_chart_and_live_tooltip'
    ], module=sys.modules[__name__])


if __name__ == '__main__':
    suite = unittest.defaultTestLoader.loadTestsFromNames(sys.argv[1:], module=sys.modules[__name__]) if sys.argv[1:] else load_tests(unittest.defaultTestLoader, None, None)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({'tests': result.testsRun, 'passed': result.testsRun-len(result.failures)-len(result.errors),
                      'failures': len(result.failures), 'errors': len(result.errors),
                      'artifacts': str(OUT), 'engine': 'Chromium; native Safari unavailable'}))
    raise SystemExit(not result.wasSuccessful())
