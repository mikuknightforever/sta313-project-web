#!/usr/bin/env python3
"""Browser regressions for the complete, scroll-controlled video journey.

Start the repository's Range-capable static server, then run:
  python3 teddy-door/tests/test_playback.py
Optional: TEDDY_BASE_URL, CHROMIUM_PATH, TEDDY_SCREENSHOTS.
Requires Python Playwright and Chromium. The real replacement-video test
also uses ffmpeg (skipped if unavailable); it writes its fixture only to /tmp.
This suite isolates the video/still player. The real map/Q2, portrait/Q1 and window/Q3
handoffs, reversible gates and rapid-scroll behavior run in q1/tests/test_integration.py.
"""
import base64
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("TEDDY_BASE_URL", "http://127.0.0.1:8768/teddy-door/")
CHROMIUM = os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium")
SHOTS = Path(os.environ.get("TEDDY_SCREENSHOTS", "/tmp/teddy-playback-qa"))
# Independent samples from the supplied Blender film, inside each shot.
DURATION = 15
FRAME_RATE = 25
LAST_FRAME = DURATION - 1 / FRAME_RATE
MAP = 3 / LAST_FRAME
PHOTO = 7.8 / LAST_FRAME
WINDOW = 13.8 / LAST_FRAME
COMPLETE = 12.72 / LAST_FRAME
JOURNEY = [
    (0, "Living room", "start"),
    (1.68, "Approaching map", "map-approach"),
    (3, "Tabletop map", "map"),
    (5.4, "Back in room", "return-map"),
    (6.4, "Approaching portrait", "portrait-approach"),
    (7.8, "Family portrait", "portrait"),
    (10.4, "Back in room", "return-portrait"),
    (11.68, "Approaching window", "window-approach"),
    (13.8, "Window", "window"),
    (LAST_FRAME, "Window", "window"),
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
        # Keep raw seek and replacement-film regressions independent of the
        # reader handoff; q1/tests/test_integration.py tests the real reader.
        self.page.route("**/chapter-reader.js", lambda route: route.fulfill(
            status=200, content_type="application/javascript", body=""))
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
        # Capture metadata in the same browser evaluation that checks it: resize
        # can reload the source between a separate wait and duration read.
        value = self.page.wait_for_function("""fps => {
          const video = document.querySelector('video');
          return video.readyState >= 1 && Number.isFinite(video.duration)
            && video.duration > 1 / fps ? video.duration - 1 / fps : false;
        }""", arg=FRAME_RATE)
        return value.json_value()

    def scroll(self, fraction, wait=True, start=0, end=None):
        self.page.evaluate("""p => {
          const story = document.querySelector('#journey');
          // The closing section is outside the film's own scroll range.
          window.scrollTo({top: story.offsetTop + p * (story.offsetHeight - innerHeight), behavior: 'instant'});
        }""", fraction)
        if wait:
            end = self.last_frame() if end is None else end
            self.at_time(start + fraction * (end - start))

    def at_time(self, seconds):
        self.assertTrue(math.isfinite(seconds), f"Expected a finite film time, got {seconds!r}")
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
        self.page.wait_for_function("suffix => document.querySelector('#story-still').src.endsWith(suffix)", arg=f"/toronto-{name}.jpg")
        self.assertTrue(self.page.locator("#story-still").is_visible())
        self.assertTrue(self.page.locator("#story-still").evaluate("image => image.complete && image.naturalWidth > 0"))

    def full_landscape_frame(self):
        frame = self.page.locator("#media-frame").bounding_box()
        viewport = self.page.viewport_size
        self.assertAlmostEqual(frame["width"] / frame["height"], 16 / 9, places=3)
        self.assertGreaterEqual(frame["x"], -1)
        self.assertGreaterEqual(frame["y"], -1)
        self.assertLessEqual(frame["x"] + frame["width"], viewport["width"] + 1)
        self.assertLessEqual(frame["y"] + frame["height"], viewport["height"] + 1)
        self.assertEqual(self.page.locator("video").evaluate("v => getComputedStyle(v).objectFit"), "contain")

    def overlays(self, complete=False):
        self.assertTrue(self.page.locator("#map-view").is_hidden(), "The Blender map must stay visible without placeholder art")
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
        self.assertAlmostEqual(self.page.locator("video").evaluate("v => v.duration"), DURATION, places=3)
        self.assertEqual(self.page.locator("video").evaluate("v => [v.videoWidth, v.videoHeight]"), [1920, 1080])
        self.assertTrue(self.page.locator("#placeholder-label").is_hidden())
        self.assertFalse(any("placeholder-" in url for url in self.requests))
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.full_landscape_frame()
        self.page.screenshot(path=str(SHOTS / "desktop-start.png"))

    def test_02_complete_forward_reverse_journey_and_scroll_opening(self):
        self.open()
        for seconds, label, image in JOURNEY + list(reversed(JOURNEY[:-1])):
            fraction = seconds / LAST_FRAME
            self.scroll(fraction)
            self.chapter(label)
            self.overlays(complete=fraction >= COMPLETE)
            if image in ("map", "portrait", "window"):
                name = image
                self.page.screenshot(path=str(SHOTS / f"desktop-{name}.png"))
        self.page.mouse.move(720, 450)
        distance = self.page.evaluate("(document.querySelector('#journey').offsetHeight-innerHeight)/14.96")
        self.page.mouse.wheel(0, distance)
        self.at_time(1)
        self.page.get_by_role("button", name="Restart the story", exact=True).click()
        self.at_time(0)
        self.assertTrue(self.page.locator('.entry-hint').is_visible())
        self.assertTrue(self.page.locator('#enter').is_hidden())
        self.page.keyboard.press("End")
        self.at_time(self.last_frame())
        self.chapter("Window")
        self.overlays(complete=True)
        self.page.mouse.wheel(0, 1200)
        self.page.wait_for_timeout(100)
        self.at_time(self.last_frame())
        self.assertTrue(self.page.evaluate("scrollY + innerHeight >= document.documentElement.scrollHeight - 2"))
        self.assertTrue(self.page.locator('.journey-ending').evaluate(
            'n=>n.getBoundingClientRect().top<innerHeight&&n.getBoundingClientRect().bottom>0'))
        self.page.keyboard.press("Home")
        self.at_time(0)
        self.overlays()

    def test_03_fast_scroll_across_photo_and_window_keeps_latest_target(self):
        self.open()
        targets = [1, .1, WINDOW, MAP, PHOTO, .4, .99, .02, PHOTO, .15, WINDOW, PHOTO]
        self.page.evaluate("""async values => {
          const story = document.querySelector('#journey');
          const distance = story.offsetHeight - document.querySelector('#stage').offsetHeight;
          for (const value of values) {
            scrollTo({top: story.offsetTop + distance * value, behavior: 'instant'});
            await new Promise(resolve => setTimeout(resolve, 15));
          }
        }""", targets)
        self.at_time(PHOTO * self.last_frame())
        self.chapter("Family portrait")
        self.overlays()
        self.scroll(PHOTO)  # A repeated seek must not wait for a nonexistent event.
        self.scroll(1)
        self.chapter("Window")
        self.overlays(complete=True)
        self.scroll(MAP)
        self.chapter("Tabletop map")
        self.overlays()

    def test_04_phone_keeps_full_landscape_film_and_position_on_resize(self):
        self.open()
        source = self.page.locator("video").evaluate("v => v.currentSrc")
        self.scroll(PHOTO)
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.wait_for_function("document.querySelector('video').videoHeight === 1080")
        self.at_time(PHOTO * self.last_frame())
        self.chapter("Family portrait")
        self.assertEqual(self.page.locator("video").evaluate("v => v.currentSrc"), source)
        for seconds, label, image in JOURNEY + list(reversed(JOURNEY[:-1])):
            fraction = seconds / LAST_FRAME
            self.scroll(fraction)
            self.chapter(label)
            self.overlays(complete=fraction >= COMPLETE)
            self.full_landscape_frame()
            self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
            if image in ("start", "map", "portrait", "window"):
                name = image
                self.page.screenshot(path=str(SHOTS / f"mobile-{name}.png"))
        self.scroll(1)
        self.page.set_viewport_size({"width": 1440, "height": 900})
        self.page.wait_for_function("document.querySelector('video').videoWidth === 1920")
        self.at_time(self.last_frame())
        self.chapter("Window")
        self.overlays(complete=True)

    def test_05_initial_reduced_motion_includes_map_photo_and_window(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.emulate_media(reduced_motion="reduce")
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'static'")
        self.assertFalse(any(urlparse(url).path.endswith(".mp4") for url in self.requests))
        self.assertIsNone(self.page.locator("video").get_attribute("src"))
        self.page.mouse.move(195, 420)
        self.page.mouse.wheel(0, 200)
        self.page.wait_for_function("scrollY > 0")
        for seconds, label, image in JOURNEY:
            self.scroll(seconds / LAST_FRAME, wait=False)
            self.still(image)
            self.chapter(label)
            self.overlays(complete=image == "window")
            self.full_landscape_frame()
            if image in ("map", "portrait", "window"):
                self.page.screenshot(path=str(SHOTS / f"reduced-{image}.png"))
        self.scroll(PHOTO, wait=False)
        self.still("portrait")
        self.overlays()
        self.page.get_by_role("button", name="Restart the story", exact=True).click()
        self.still("start")
        self.chapter("Living room")

    def test_06_motion_preference_can_change_during_photo_seek(self):
        self.open()
        self.scroll(PHOTO, wait=False)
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
        self.chapter("Window")
        self.scroll(PHOTO)
        self.chapter("Family portrait")
        self.overlays()

    def test_07_failed_media_can_reach_window_and_retry(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.route("**/*.mp4", lambda route: route.fulfill(status=404, body="Not found"))
        self.open(ready=False)
        self.page.wait_for_function("document.querySelector('#stage').dataset.mediaState === 'error'")
        self.assertTrue(self.page.get_by_role("button", name="Retry film").is_visible())
        self.scroll(MAP, wait=False)
        self.still("map")
        self.overlays()
        self.scroll(PHOTO, wait=False)
        self.still("portrait")
        self.chapter("Family portrait")
        self.overlays()
        self.scroll(1, wait=False)
        self.still("window")
        self.chapter("Window")
        self.overlays(complete=True)
        self.page.screenshot(path=str(SHOTS / "mobile-fallback.png"))
        self.page.unroute("**/*.mp4")
        self.page.get_by_role("button", name="Retry film").click()
        self.at_time(self.last_frame())
        self.assertTrue(self.page.locator("#media-status").is_hidden())
        self.page.get_by_role("button", name="Restart the story", exact=True).click()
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
        self.assertEqual(self.page.locator("video").evaluate("v => v.videoWidth"), 1920)
        self.assertTrue(self.page.locator("#placeholder-label").is_hidden())
        self.scroll(MAP, start=1, end=6)
        self.chapter("Tabletop map")
        self.overlays()
        self.scroll(PHOTO, start=1, end=6)
        self.chapter("Family portrait")
        self.scroll(1, start=1, end=6)
        self.chapter("Window")
        self.overlays(complete=True)

    def test_09_without_video_frame_callback(self):
        self.page.add_init_script("""
          HTMLVideoElement.prototype.requestVideoFrameCallback = undefined;
          HTMLVideoElement.prototype.cancelVideoFrameCallback = undefined;
        """)
        self.open()
        for position in [WINDOW, MAP, PHOTO, 1, 0]:
            self.scroll(position)
        self.chapter("Living room")
        self.overlays()

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg is needed for the replacement-media fixture")
    def test_10_replacing_15_second_clip_with_8_second_video(self):
        source = Path(__file__).resolve().parents[1] / "media" / "toronto-home-story.mp4"
        with tempfile.TemporaryDirectory(prefix="teddy-replacement-", dir="/tmp") as directory:
            fixture = Path(directory) / "eight-seconds.mp4"
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(source),
                            "-t", "8", "-vf", "scale=480:270", "-an", "-c:v", "libx264",
                            "-preset", "ultrafast", "-crf", "28", "-r", str(FRAME_RATE),
                            "-g", "1", "-bf", "0", "-movflags", "+faststart", str(fixture)], check=True)
            # A self-contained data URL keeps this fixture out of the repository
            # and exercises a genuinely different media duration, not a mock.
            url = "data:video/mp4;base64," + base64.b64encode(fixture.read_bytes()).decode("ascii")
        self.config("window.storyPlayback.media.portrait = null;\n"
                    "window.storyPlayback.mapImage = null;\n"
                    f"window.storyPlayback.media.landscape.src = {json.dumps(url)};")
        self.open()
        self.assertAlmostEqual(self.page.locator("video").evaluate("v => v.duration"), 8, places=3)
        self.scroll(PHOTO)
        self.at_time(PHOTO * (8 - 1 / FRAME_RATE))
        self.chapter("Family portrait")
        self.scroll(1)
        self.at_time(8 - 1 / FRAME_RATE)
        self.chapter("Window")
        self.overlays(complete=True)
        self.scroll(MAP)
        self.chapter("Tabletop map")
        self.overlays()


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(PlaybackTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    print(json.dumps({"tests": result.testsRun,
                      "passed": result.testsRun - len(result.failures) - len(result.errors) - len(result.skipped),
                      "failures": len(result.failures), "errors": len(result.errors), "skipped": len(result.skipped),
                      "browser": "Chromium", "screenshots": str(SHOTS)}, ensure_ascii=False))
    raise SystemExit(not result.wasSuccessful())
