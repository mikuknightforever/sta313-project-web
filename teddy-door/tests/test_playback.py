#!/usr/bin/env python3
"""Browser regressions for the scroll-controlled video page.

Run a static server at the repository root, then:
  python3 teddy-door/tests/test_playback.py
Optional: TEDDY_BASE_URL, CHROMIUM_PATH, TEDDY_SCREENSHOTS.
Requires Python Playwright and a Chromium executable; does not install either.
"""
import json
import os
from pathlib import Path
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("TEDDY_BASE_URL", "http://127.0.0.1:8765/teddy-door/")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
SHOTS = Path(os.environ.get("TEDDY_SCREENSHOTS", "/tmp/teddy-playback-qa"))
LAST_FRAME = 8 - 1 / 24


class PlaybackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS.mkdir(parents=True, exist_ok=True)
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=CHROMIUM, headless=True, args=["--no-sandbox"])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 900})
        self.page = self.context.new_page()
        self.page.set_default_timeout(10000)
        self.errors = []
        self.requests = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", lambda request: self.requests.append(request.url))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "Unexpected JavaScript errors")

    def open(self, ready=True):
        response = self.page.goto(BASE, wait_until="load")
        self.assertEqual(response.status, 200)
        if ready:
            self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'ready'")

    def scroll(self, fraction, wait=True, start=0, end=LAST_FRAME):
        self.page.evaluate("""p => {
          const story = document.querySelector('#journey');
          const stage = document.querySelector('#stage');
          window.scrollTo({top: story.offsetTop + p * (story.offsetHeight - stage.offsetHeight), behavior: 'instant'});
        }""", fraction)
        if wait:
            self.at_time(start + fraction * (end - start))

    def at_time(self, seconds):
        self.page.wait_for_function("""expected => {
          const video = document.querySelector('video');
          return video.readyState >= 2 && !video.seeking && !video.hidden &&
            document.querySelector('#stage').dataset.mediaState === 'ready' &&
            Math.abs(video.currentTime - expected) < 0.045;
        }""", arg=seconds)
        self.assertTrue(self.page.locator('video').evaluate('(video) => video.paused'))

    def chapter(self, name):
        self.page.wait_for_function("expected => document.querySelector('#chapter').textContent === expected", arg=name)

    def config(self, extra):
        def change(route):
            response = route.fetch()
            route.fulfill(response=response, body=response.text() + "\n" + extra)
        self.page.route("**/playback-config.js", change)

    def test_01_video_loads_without_realtime_renderer(self):
        self.open()
        self.assertEqual(self.page.locator("canvas").count(), 0)
        self.assertFalse(any(urlparse(url).path.endswith(("/scene.js", "/renderer.js")) for url in self.requests))
        self.assertAlmostEqual(self.page.locator("video").evaluate("v => v.duration"), 8, places=3)
        self.assertEqual(self.page.locator("video").evaluate("v => [v.videoWidth, v.videoHeight]"), [960, 540])
        self.assertTrue(self.page.locator("#placeholder-label").is_visible())
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.page.screenshot(path=str(SHOTS / "desktop-start.png"))

    def test_02_forward_reverse_scroll_and_buttons(self):
        self.open()
        for fraction, label in [(0, "客厅"), (.39, "客厅"), (.6, "展开地图"), (1, "旅程"), (.75, "展开地图"), (.1, "客厅"), (0, "客厅")]:
            self.scroll(fraction)
            self.chapter(label)
            self.assertEqual(self.page.locator("#map-view").is_visible(), fraction == 1)
        self.page.get_by_role("button", name="走进客厅", exact=True).click()
        self.at_time(.39 * LAST_FRAME)
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.at_time(0)
        self.assertTrue(self.page.get_by_role("button", name="走进客厅", exact=True).is_visible())
        self.page.keyboard.press("End")
        self.at_time(LAST_FRAME)
        self.page.screenshot(path=str(SHOTS / "desktop-map.png"))
        self.page.keyboard.press("Home")
        self.at_time(0)

    def test_03_fast_scroll_keeps_latest_target(self):
        self.open()
        targets = [1, .1, .9, .25, .8, .4, .99, .02, .6, .15, .95, .68]
        self.page.evaluate("""async values => {
          const story = document.querySelector('#journey');
          const distance = story.offsetHeight - document.querySelector('#stage').offsetHeight;
          for (const value of values) {
            scrollTo({top: story.offsetTop + distance * value, behavior: 'instant'});
            await new Promise(resolve => setTimeout(resolve, 15));
          }
        }""", targets)
        self.at_time(.68 * LAST_FRAME)
        self.chapter("展开地图")
        self.scroll(.68)  # repeated seek to the same point must not stall
        self.scroll(0)
        self.scroll(1)

    def test_04_portrait_switch_preserves_story_position(self):
        self.open()
        self.scroll(.6)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.wait_for_function("document.querySelector('video').videoHeight === 960")
        self.at_time(.6 * LAST_FRAME)
        self.chapter("展开地图")
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
        self.page.screenshot(path=str(SHOTS / "mobile-unfold.png"))
        self.scroll(1)
        self.assertTrue(self.page.locator("#map-view").is_visible())
        self.page.screenshot(path=str(SHOTS / "mobile-map.png"))
        self.page.set_viewport_size({"width": 1440, "height": 900})
        self.page.wait_for_function("document.querySelector('video').videoWidth === 960")
        self.at_time(LAST_FRAME)

    def test_05_initial_reduced_motion_needs_no_video(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'static'")
        self.assertFalse(any(urlparse(url).path.endswith(".mp4") for url in self.requests))
        self.assertIsNone(self.page.locator("video").get_attribute("src"))
        self.page.get_by_role("button", name="走进客厅", exact=True).click()
        self.page.wait_for_function("document.querySelector('#story-still').src.endsWith('-room.jpg')")
        self.scroll(1, wait=False)
        self.chapter("旅程")
        self.assertTrue(self.page.locator("#map-view").is_visible())
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.page.wait_for_function("document.querySelector('#story-still').src.endsWith('-start.jpg')")
        self.chapter("客厅")

    def test_06_motion_preference_can_change_during_seek(self):
        self.open()
        self.scroll(.74, wait=False)
        self.page.emulate_media(reduced_motion="reduce")
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'static'")
        self.page.wait_for_function("document.querySelector('#story-still').src.endsWith('-unfold.jpg')")
        self.assertTrue(self.page.locator("video").is_hidden())
        self.assertIsNone(self.page.locator("video").get_attribute("src"))
        self.page.emulate_media(reduced_motion="no-preference")
        self.at_time(.74 * LAST_FRAME)
        self.chapter("展开地图")

    def test_07_failed_media_has_static_navigation_and_retry(self):
        self.page.route("**/*.mp4", lambda route: route.fulfill(status=404, body="Not found"))
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'error'")
        self.assertTrue(self.page.get_by_role("button", name="重试动画").is_visible())
        self.scroll(.6, wait=False)
        self.page.wait_for_function("document.querySelector('#story-still').src.endsWith('-unfold.jpg')")
        self.chapter("展开地图")
        self.scroll(1, wait=False)
        self.chapter("旅程")
        self.assertTrue(self.page.locator("#map-view").is_visible())
        self.page.unroute("**/*.mp4")
        self.page.get_by_role("button", name="重试动画").click()
        self.at_time(LAST_FRAME)
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.at_time(0)

    def test_08_configurable_clip_single_source_and_no_end_overlay(self):
        self.config("""
          window.storyPlayback.clip.startSeconds = 1;
          window.storyPlayback.clip.endSeconds = 6;
          window.storyPlayback.media.portrait = null;
          window.storyPlayback.endImage = null;
          window.storyPlayback.placeholder = false;
        """)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.open()
        self.at_time(1)
        self.assertEqual(self.page.locator("video").evaluate("v => v.videoWidth"), 960)
        self.assertTrue(self.page.locator("#placeholder-label").is_hidden())
        self.scroll(.6, start=1, end=6)
        self.chapter("展开地图")
        self.scroll(1, start=1, end=6)
        self.chapter("旅程")
        self.assertTrue(self.page.locator("#map-view").is_hidden())

    def test_09_without_video_frame_callback(self):
        self.page.add_init_script("""
          HTMLVideoElement.prototype.requestVideoFrameCallback = undefined;
          HTMLVideoElement.prototype.cancelVideoFrameCallback = undefined;
        """)
        self.open()
        for position in [.8, .1, 1, 0]:
            self.scroll(position)
        self.chapter("客厅")


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(PlaybackTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests": result.testsRun, "passed": result.testsRun - len(result.failures) - len(result.errors),
                      "failures": len(result.failures), "errors": len(result.errors),
                      "browser": "Chromium", "screenshots": str(SHOTS)}, ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
