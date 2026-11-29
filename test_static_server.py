"""HTTP-level regression tests for video byte ranges and ordinary demo pages."""

from functools import partial
from contextlib import closing
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import tempfile
import threading
import unittest

from static_server import RangeRequestHandler


class QuietHandler(RangeRequestHandler):
    def log_message(self, *_):
        pass


class StaticServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='sta313-range-')
        cls.root = Path(cls.temp.name)
        cls.video = bytes(range(256)) * 1024
        (cls.root / 'clip.mp4').write_bytes(cls.video)
        (cls.root / 'empty.mp4').write_bytes(b'')
        (cls.root / 'index.html').write_text('<h1>Home</h1>')
        (cls.root / 'chapter').mkdir()
        (cls.root / 'chapter/index.html').write_text('<h1>Chapter</h1>')
        (cls.root / 'files').mkdir()
        (cls.root / 'files/note.txt').write_text('A file')
        (cls.root / 'space name.mp4').write_bytes(cls.video[:256])
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(cls.root)))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)
        cls.temp.cleanup()

    def request(self, path='/clip.mp4', method='GET', headers=None):
        with closing(HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)) as conn:
            conn.request(method, path, headers=headers or {})
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), response.read()

    def test_full_get_and_head_keep_length_and_video_mime(self):
        for method in ('GET', 'HEAD'):
            with self.subTest(method=method):
                status, headers, body = self.request(method=method)
                self.assertEqual(status, 200)
                self.assertEqual(headers['Content-Type'].lower() if 'Content-Type' in headers else headers['Content-type'].lower(), 'video/mp4')
                self.assertEqual(headers['Accept-Ranges'], 'bytes')
                self.assertEqual(int(headers['Content-Length']), len(self.video))
                self.assertEqual(body, self.video if method == 'GET' else b'')

    def test_single_ranges_return_only_selected_bytes(self):
        cases = [
            ('bytes=0-0', 0, 0),
            ('bytes=20-80', 20, 80),
            ('bytes=65530-131090', 65530, 131090),  # Cross multiple copy buffers.
            ('bytes=262100-', 262100, len(self.video) - 1),
            ('bytes=-17', len(self.video) - 17, len(self.video) - 1),
            ('bytes=-999999', 0, len(self.video) - 1),
            ('bytes=262100-999999', 262100, len(self.video) - 1),
        ]
        for value, first, last in cases:
            with self.subTest(value=value):
                status, headers, body = self.request(headers={'Range': value})
                self.assertEqual(status, 206)
                self.assertEqual(headers['Content-Range'], f'bytes {first}-{last}/{len(self.video)}')
                self.assertEqual(int(headers['Content-Length']), last - first + 1)
                self.assertEqual(headers['Accept-Ranges'], 'bytes')
                self.assertEqual(headers['Content-Type'], 'video/mp4')
                self.assertEqual(body, self.video[first:last + 1])

    def test_range_head_has_get_headers_without_a_body(self):
        status, headers, body = self.request(method='HEAD', headers={'Range': 'bytes=42-1042'})
        self.assertEqual(status, 206)
        self.assertEqual(headers['Content-Range'], f'bytes 42-1042/{len(self.video)}')
        self.assertEqual(headers['Content-Length'], '1001')
        self.assertEqual(body, b'')

    def test_unsatisfiable_ranges_and_empty_file(self):
        for path, value, size in [
            ('/clip.mp4', f'bytes={len(self.video)}-', len(self.video)),
            ('/clip.mp4', 'bytes=50-49', len(self.video)),
            ('/clip.mp4', 'bytes=-0', len(self.video)),
            ('/empty.mp4', 'bytes=0-', 0),
        ]:
            for method in ('GET', 'HEAD'):
                with self.subTest(path=path, value=value, method=method):
                    status, headers, body = self.request(path, method, {'Range': value})
                    self.assertEqual(status, 416)
                    self.assertEqual(headers['Content-Range'], f'bytes */{size}')
                    self.assertEqual(headers['Content-Length'], '0')
                    self.assertEqual(body, b'')

    def test_malformed_and_multiple_ranges_are_ignored(self):
        for value in ('bytes=0-1,10-11', 'bytes=-', 'bytes=nope', 'items=0-1', 'bytes=1-2junk'):
            with self.subTest(value=value):
                status, headers, body = self.request(headers={'Range': value})
                self.assertEqual(status, 200)
                self.assertNotIn('Content-Range', headers)
                self.assertEqual(body, self.video)

    def test_if_range_validation_and_normal_cache_behavior(self):
        _, original, _ = self.request()
        modified = original['Last-Modified']
        status, _, body = self.request(headers={'Range': 'bytes=0-4', 'If-Range': modified})
        self.assertEqual((status, body), (206, self.video[:5]))
        for validator in ('Thu, 01 Jan 1970 00:00:00 GMT', '"unknown-tag"', 'invalid'):
            status, _, body = self.request(headers={'Range': 'bytes=0-4', 'If-Range': validator})
            self.assertEqual((status, body), (200, self.video))
        status, _, body = self.request(headers={'If-Modified-Since': modified, 'Range': 'bytes=0-4'})
        self.assertEqual((status, body), (304, b''))

    def test_directory_redirect_index_listing_and_missing_files(self):
        status, _, body = self.request('/')
        self.assertEqual((status, body), (200, b'<h1>Home</h1>'))
        status, headers, _ = self.request('/chapter?x=1')
        self.assertEqual(status, 301)
        self.assertEqual(headers['Location'], '/chapter/?x=1')
        status, _, body = self.request('/chapter/', headers={'Range': 'bytes=0-2'})
        self.assertEqual((status, body), (200, b'<h1>Chapter</h1>'))
        status, _, body = self.request('/files/')
        self.assertEqual(status, 200)
        self.assertIn(b'note.txt', body)
        for path in ('/missing.mp4', '/clip.mp4/'):
            self.assertEqual(self.request(path, headers={'Range': 'bytes=0-4'})[0], 404)

    def test_url_decoding_and_traversal_use_stdlib_path_translation(self):
        status, headers, body = self.request('/space%20name.mp4?version=2', headers={'Range': 'bytes=5-10'})
        self.assertEqual((status, body), (206, self.video[5:11]))
        self.assertEqual(headers['Content-Range'], 'bytes 5-10/256')
        # Like SimpleHTTPRequestHandler, dot segments are normalized within
        # the configured root rather than resolving against its parent.
        status, _, body = self.request('/%2e%2e/clip.mp4', headers={'Range': 'bytes=7-9'})
        self.assertEqual((status, body), (206, self.video[7:10]))


if __name__ == '__main__':
    unittest.main(verbosity=2)
