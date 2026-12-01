"""Serve local demos with byte-range support for seekable video playback.

The standard library's simple server sends whole files even for Range requests.
This handler adds single-range GET/HEAD responses while retaining its path
translation, directory redirects/listings, MIME detection, and cache handling.
"""

from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import datetime
import email.utils
import os
import re


ROOT = Path(__file__).resolve().parent


class RangeRequestHandler(SimpleHTTPRequestHandler):
    # Make video types independent of the machine's MIME database.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
    }

    def end_headers(self):
        if getattr(self, '_range_supported', False):
            self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    @staticmethod
    def parse_range(value, size):
        """Return inclusive offsets, False for unsatisfiable, None to ignore.

        Unsupported units, malformed syntax, and multipart ranges are ignored,
        as permitted by HTTP. Valid ranges outside the representation get 416.
        """
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', value.strip(), re.IGNORECASE)
        if not match or not any(match.groups()):
            return None
        first, last = match.groups()
        try:
            if first:
                start = int(first)
                end = int(last) if last else size - 1
                if size == 0 or start >= size or start > end:
                    return False
                return start, min(end, size - 1)
            suffix = int(last)
            if not suffix or not size:
                return False
            return max(0, size - suffix), size - 1
        except ValueError:
            # Python also rejects pathologically long integer strings.
            return None

    @staticmethod
    def if_range_matches(value, modified):
        # No ETags are emitted by SimpleHTTPRequestHandler, so an entity-tag
        # validator cannot match. Dates must match the emitted Last-Modified.
        try:
            date = email.utils.parsedate_to_datetime(value)
            if date.tzinfo is None:
                date = date.replace(tzinfo=datetime.timezone.utc)
            return int(date.timestamp()) == int(modified)
        except (TypeError, IndexError, OverflowError, ValueError):
            return False

    def send_head(self):
        self._range_remaining = None
        path = self.translate_path(self.path)
        self._range_supported = os.path.isfile(path)
        requested = self.headers.get('Range')
        # Keep stdlib directory/index behavior and conditional GET semantics.
        # Ignoring a range for a conditional request is valid; a fresh cache
        # still receives the stdlib's 304 rather than an unnecessary body.
        if (not requested or not self._range_supported
                or 'If-Modified-Since' in self.headers
                or 'If-None-Match' in self.headers):
            return super().send_head()

        try:
            source = open(path, 'rb')
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, 'File not found')
            return None
        try:
            stat = os.fstat(source.fileno())
            selected = self.parse_range(requested, stat.st_size)
            validator = self.headers.get('If-Range')
            if validator and not self.if_range_matches(validator, stat.st_mtime):
                selected = None
            if selected is None:
                source.close()
                return super().send_head()
            if selected is False:
                source.close()
                self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                self.send_header('Content-Range', f'bytes */{stat.st_size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return None

            start, end = selected
            self._range_remaining = end - start + 1
            source.seek(start)
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header('Content-Type', self.guess_type(path))
            self.send_header('Content-Length', str(self._range_remaining))
            self.send_header('Content-Range', f'bytes {start}-{end}/{stat.st_size}')
            self.send_header('Last-Modified', self.date_time_string(stat.st_mtime))
            self.end_headers()
            return source
        except BaseException:
            source.close()
            raise

    def copyfile(self, source, outputfile):
        if self._range_remaining is None:
            return super().copyfile(source, outputfile)
        remaining = self._range_remaining
        while remaining:
            data = source.read(min(64 * 1024, remaining))
            if not data:
                break
            outputfile.write(data)
            remaining -= len(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('port', type=int, nargs='?', default=8765)
    parser.add_argument('--bind', default='127.0.0.1')
    parser.add_argument('--directory', type=Path, default=ROOT)
    args = parser.parse_args()
    handler = partial(RangeRequestHandler, directory=str(args.directory.resolve()))
    with ThreadingHTTPServer((args.bind, args.port), handler) as server:
        print(f'Serving {args.directory.resolve()} at http://{args.bind}:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
