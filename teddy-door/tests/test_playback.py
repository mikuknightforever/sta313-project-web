#!/usr/bin/env python3
"""Browser regressions for the complete, scroll-controlled video journey.

Start the repository's Range-capable static server, then run:
  python3 teddy-door/tests/test_playback.py
Optional: TEDDY_BASE_URL, CHROMIUM_PATH, TEDDY_SCREENSHOTS.
Requires Python Playwright and Chromium. The real 8-second replacement test
also uses ffmpeg (skipped if unavailable); it writes its fixture only to /tmp.
"""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("TEDDY_BASE_URL", "http://127.0.0.1:8765/teddy-door/")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
SHOTS = Path(os.environ.get("TEDDY_SCREENSHOTS", "/tmp/teddy-playback-qa"))
# Sample the interior of every chapter, avoiding frame-quantization boundaries.
JOURNEY = [
    (0, "客厅"),
    (.20, "展开地图"),
    (.30, "森林地图"),
    (.40, "回到客厅"),
    (.51, "靠近全家福"),
    (.61, "全家福"),
    (.71, "回到客厅"),
    (.85, "靠近窗户"),
    (.98, "窗户"),
    (1, "窗户"),
]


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

    def last_frame(self):
        return self.page.locator("video").evaluate("video => video.duration - 1 / 24")

    def scroll(self, fraction, wait=True, start=0, end=None):
        self.page.evaluate("""p => {
          const story = document.querySelector('#journey');
          const stage = document.querySelector('#stage');
          window.scrollTo({top: story.offsetTop + p * (story.offsetHeight - stage.offsetHeight), behavior: 'instant'});
        }""", fraction)
        if wait:
            end = self.last_frame() if end is None else end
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

    def still(self, name):
        self.page.wait_for_function("suffix => document.querySelector('#story-still').src.endsWith(suffix)", arg=f"-{name}.jpg")
        self.assertTrue(self.page.locator("#story-still").is_visible())

    def overlays(self, map_visible=False, complete=False):
        self.assertEqual(self.page.locator("#map-view").is_visible(), map_visible)
        self.assertEqual(self.page.locator("#ending-label").is_visible(), complete)
        self.assertEqual(self.page.locator("#scroll-hint").is_hidden(), complete)

    def config(self, extra):
        def change(route):
            response = route.fetch()
            route.fulfill(response=response, body=response.text() + "\n" + extra)
        self.page.route("**/playback-config.js", change)

    def test_01_video_loads_without_realtime_renderer(self):
        self.open()
        self.assertEqual(self.page.locator("canvas").count(), 0)
        self.assertFalse(any(urlparse(url).path.endswith(("/scene.js", "/renderer.js")) for url in self.requests))
        self.assertAlmostEqual(self.page.locator("video").evaluate("v => v.duration"), 24, places=3)
        self.assertEqual(self.page.locator("video").evaluate("v => [v.videoWidth, v.videoHeight]"), [960, 540])
        self.assertTrue(self.page.locator("#placeholder-label").is_visible())
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.page.screenshot(path=str(SHOTS / "desktop-start.png"))

    def test_02_complete_forward_reverse_journey_and_buttons(self):
        self.open()
        for fraction, label in JOURNEY + list(reversed(JOURNEY[:-1])):
            self.scroll(fraction)
            self.chapter(label)
            self.overlays(map_visible=fraction == .30, complete=fraction >= .94)
            if fraction in (.30, .61, 1):
                name = {.30: "map", .61: "portrait", 1: "window"}[fraction]
                self.page.screenshot(path=str(SHOTS / f"desktop-{name}.png"))
        self.page.get_by_role("button", name="走进客厅", exact=True).click()
        self.at_time(.12 * self.last_frame())
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.at_time(0)
        self.assertTrue(self.page.get_by_role("button", name="走进客厅", exact=True).is_visible())
        self.page.keyboard.press("End")
        self.at_time(self.last_frame())
        self.chapter("窗户")
        self.overlays(complete=True)
        self.page.mouse.wheel(0, 1200)
        self.page.wait_for_timeout(100)
        self.at_time(self.last_frame())
        self.assertTrue(self.page.evaluate("scrollY + innerHeight >= document.documentElement.scrollHeight - 2"))
        self.page.keyboard.press("Home")
        self.at_time(0)
        self.overlays()

    def test_03_fast_scroll_across_photo_and_window_keeps_latest_target(self):
        self.open()
        targets = [1, .1, .96, .30, .61, .4, .99, .02, .62, .15, .95, .61]
        self.page.evaluate("""async values => {
          const story = document.querySelector('#journey');
          const distance = story.offsetHeight - document.querySelector('#stage').offsetHeight;
          for (const value of values) {
            scrollTo({top: story.offsetTop + distance * value, behavior: 'instant'});
            await new Promise(resolve => setTimeout(resolve, 15));
          }
        }""", targets)
        self.at_time(.61 * self.last_frame())
        self.chapter("全家福")
        self.overlays()
        self.scroll(.61)  # A repeated seek must not wait for a nonexistent event.
        self.scroll(1)
        self.chapter("窗户")
        self.overlays(complete=True)
        self.scroll(.30)
        self.chapter("森林地图")
        self.overlays(map_visible=True)

    def test_04_portrait_switch_preserves_position_and_complete_journey(self):
        self.open()
        self.scroll(.61)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.wait_for_function("document.querySelector('video').videoHeight === 960")
        self.at_time(.61 * self.last_frame())
        self.chapter("全家福")
        for fraction, label in JOURNEY:
            self.scroll(fraction)
            self.chapter(label)
            self.overlays(map_visible=fraction == .30, complete=fraction >= .94)
            self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
            if fraction in (.30, .61, 1):
                name = {.30: "map", .61: "portrait", 1: "window"}[fraction]
                self.page.screenshot(path=str(SHOTS / f"mobile-{name}.png"))
        self.page.set_viewport_size({"width": 1440, "height": 900})
        self.page.wait_for_function("document.querySelector('video').videoWidth === 960")
        self.at_time(self.last_frame())
        self.chapter("窗户")
        self.overlays(complete=True)

    def test_05_initial_reduced_motion_includes_map_photo_and_window(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'static'")
        self.assertFalse(any(urlparse(url).path.endswith(".mp4") for url in self.requests))
        self.assertIsNone(self.page.locator("video").get_attribute("src"))
        self.page.get_by_role("button", name="走进客厅", exact=True).click()
        self.page.wait_for_function("scrollY > 0")
        for position, label, image in [(.30, "森林地图", "map"), (.61, "全家福", "portrait"), (1, "窗户", "window")]:
            self.scroll(position, wait=False)
            self.still(image)
            self.chapter(label)
            self.overlays(map_visible=image == "map", complete=image == "window")
        self.scroll(.61, wait=False)
        self.still("portrait")
        self.overlays()
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.still("start")
        self.chapter("客厅")

    def test_06_motion_preference_can_change_during_photo_seek(self):
        self.open()
        self.scroll(.61, wait=False)
        self.page.emulate_media(reduced_motion="reduce")
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'static'")
        self.still("portrait")
        self.assertTrue(self.page.locator("video").is_hidden())
        self.assertIsNone(self.page.locator("video").get_attribute("src"))
        self.scroll(1, wait=False)
        self.still("window")
        self.overlays(complete=True)
        self.page.emulate_media(reduced_motion="no-preference")
        self.at_time(self.last_frame())
        self.chapter("窗户")
        self.scroll(.61)
        self.chapter("全家福")
        self.overlays()

    def test_07_failed_media_can_reach_window_and_retry(self):
        self.page.route("**/*.mp4", lambda route: route.fulfill(status=404, body="Not found"))
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'error'")
        self.assertTrue(self.page.get_by_role("button", name="重试动画").is_visible())
        self.scroll(.30, wait=False)
        self.still("map")
        self.overlays(map_visible=True)
        self.scroll(.61, wait=False)
        self.still("portrait")
        self.chapter("全家福")
        self.overlays()
        self.scroll(1, wait=False)
        self.still("window")
        self.chapter("窗户")
        self.overlays(complete=True)
        self.page.unroute("**/*.mp4")
        self.page.get_by_role("button", name="重试动画").click()
        self.at_time(self.last_frame())
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.page.get_by_role("button", name="回到开场", exact=True).click()
        self.at_time(0)

    def test_08_configurable_clip_single_source_and_no_map_overlay(self):
        self.config("""
          window.storyPlayback.clip.startSeconds = 1;
          window.storyPlayback.clip.endSeconds = 6;
          window.storyPlayback.media.portrait = null;
          window.storyPlayback.mapImage = null;
          window.storyPlayback.placeholder = false;
        """)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.open()
        self.at_time(1)
        self.assertEqual(self.page.locator("video").evaluate("v => v.videoWidth"), 960)
        self.assertTrue(self.page.locator("#placeholder-label").is_hidden())
        self.scroll(.30, start=1, end=6)
        self.chapter("森林地图")
        self.overlays()
        self.scroll(.61, start=1, end=6)
        self.chapter("全家福")
        self.scroll(1, start=1, end=6)
        self.chapter("窗户")
        self.overlays(complete=True)

    def test_09_without_video_frame_callback(self):
        self.page.add_init_script("""
          HTMLVideoElement.prototype.requestVideoFrameCallback = undefined;
          HTMLVideoElement.prototype.cancelVideoFrameCallback = undefined;
        """)
        self.open()
        for position in [.85, .30, .61, 1, 0]:
            self.scroll(position)
        self.chapter("客厅")
        self.overlays()

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg is needed for the replacement-media fixture")
    def test_10_replacing_24_second_clip_with_8_second_video(self):
        source = Path(__file__).resolve().parents[1] / "media" / "placeholder-wide.mp4"
        with tempfile.TemporaryDirectory(prefix="teddy-replacement-", dir="/tmp") as directory:
            fixture = Path(directory) / "eight-seconds.mp4"
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(source),
                            "-t", "8", "-c", "copy", "-movflags", "+faststart", str(fixture)], check=True)
            # A self-contained data URL keeps this fixture out of the repository
            # and exercises a genuinely different media duration, not a mock.
            url = "data:video/mp4;base64," + base64.b64encode(fixture.read_bytes()).decode("ascii")
        self.config("window.storyPlayback.media.portrait = null;\n"
                    "window.storyPlayback.mapImage = null;\n"
                    f"window.storyPlayback.media.landscape.src = {json.dumps(url)};")
        self.open()
        self.assertAlmostEqual(self.page.locator("video").evaluate("v => v.duration"), 8, places=3)
        self.scroll(.61)
        self.at_time(.61 * (8 - 1 / 24))
        self.chapter("全家福")
        self.scroll(1)
        self.at_time(8 - 1 / 24)
        self.chapter("窗户")
        self.overlays(complete=True)
        self.scroll(.30)
        self.chapter("森林地图")
        self.overlays()


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(PlaybackTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests": result.testsRun,
                      "passed": result.testsRun - len(result.failures) - len(result.errors) - len(result.skipped),
                      "failures": len(result.failures), "errors": len(result.errors), "skipped": len(result.skipped),
                      "browser": "Chromium", "screenshots": str(SHOTS)}, ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
