"""Start the local video preview and open it specifically in macOS Safari."""

from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import argparse
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
# The .command launcher uses Python isolated mode; import only this checkout's
# known handler, without relying on the working directory or PYTHONPATH.
sys.path.insert(0, str(ROOT))
from static_server import RangeRequestHandler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser', action='store_true', help='Serve only (for local checks).')
    args = parser.parse_args()
    if not args.no_browser and sys.platform != 'darwin':
        print('Safari 预览启动器需要在你的 Mac 上运行。', file=sys.stderr)
        return 1
    if not (ROOT / 'teddy-door/index.html').is_file():
        print('找不到预览页面。请解压整个文件夹，不要只移动启动文件。', file=sys.stderr)
        return 1
    handler = partial(RangeRequestHandler, directory=str(ROOT / 'teddy-door'))
    try:
        # An OS-selected port avoids collisions with already running demos.
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            url = f'http://127.0.0.1:{server.server_port}/'
            print(f'预览地址：{url}', flush=True)
            print('保持此窗口开启；按 Control+C 停止预览。', flush=True)
            if not args.no_browser:
                try:
                    subprocess.run(['/usr/bin/open', '-a', 'Safari', url], check=True)
                except (OSError, subprocess.CalledProcessError):
                    print('未能自动打开 Safari，请在 Safari 中打开上方地址。', flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                print('\n预览已停止。', flush=True)
    except OSError as error:
        print(f'无法启动本地预览：{error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
