#!/usr/bin/env python3
"""Make one offline HTML file from the cinematic Q1 page; no runtime dependencies."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]


def build():
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    css = (ROOT / 'styles.css').read_text(encoding='utf-8')
    html, count = re.subn(r'<link rel="stylesheet" href="styles\.css">', lambda _: '<style>\n' + css + '\n</style>', html)
    assert count == 1, 'Expected the page stylesheet'
    scripts = []
    for name in ('data.js', 'charts.js', 'app.js'):
        code = (ROOT / name).read_text(encoding='utf-8')
        # Inlined scripts run at the end of the body, after the document exists.
        code = re.sub(r'</script', r'<\\/script', code, flags=re.I)
        scripts.append('<script>\n' + code + '\n</script>')
        tag = f'  <script defer src="{name}"></script>\n'
        assert tag in html, f'Missing script {name}'
        html = html.replace(tag, '')
    assert '</body>' in html
    html = html.replace('</body>', '\n'.join(scripts) + '\n</body>')
    destination = ROOT / 'standalone.html'
    destination.write_text(html, encoding='utf-8')
    print(f'{destination}: {destination.stat().st_size:,} bytes; self-contained HTML')


if __name__ == '__main__':
    build()
