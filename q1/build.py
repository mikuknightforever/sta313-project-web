#!/usr/bin/env python3
"""Compose the three selected charts into one dependency-free Q1 chapter."""
from pathlib import Path
import base64
import re

ROOT = Path(__file__).resolve().parent
parts = ['page-head.html','trend.html','tree.html','adequacy.html','page-foot.html']
document = '\n'.join((ROOT/name).read_text() for name in parts)
(ROOT/'index.html').write_text(document)
def inline_styles(match):
    stylesheet = ROOT / match[1]
    css = stylesheet.read_text()
    def embed_font(font):
        data = base64.b64encode((stylesheet.parent / font[2]).read_bytes()).decode('ascii')
        return f'url("data:font/woff2;base64,{data}")'
    css = re.sub(r'''url\((["']?)([^)"']+\.woff2)\1\)''', embed_font, css)
    return '<style>\n' + css + '\n</style>'

standalone = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_styles, document)
licenses = '\n'.join(
    '<!-- Bundled font license: ' + path.name + '\n' + path.read_text().replace('--', '—') + '\n-->'
    for path in sorted((ROOT / 'assets/fonts').glob('*-OFL.txt'))
)
standalone = standalone.replace('</head>', licenses + '\n</head>')
scripts = re.findall(r'<script defer src="([^"]+)"></script>',standalone)
standalone = re.sub(r'  <script defer src="[^"]+"></script>\n','',standalone)
code = '\n'.join((ROOT/name).read_text().replace('</script','<\\/script') for name in scripts)
standalone = standalone.replace('</body>','<script>\n'+code+'\n</script>\n</body>')
# A downloaded chapter has no sibling film directory. Its navigation stays
# inside the chapter; the integrated /q1/ page still returns to the film.
standalone = re.sub(r'<a href="\.\./teddy-door/"([^>]*)data-close-q1[^>]*>[^<]+</a>', '<a href="#q1-title" class="back-to-opening">Back to the opening</a>', standalone)
(ROOT/'standalone.html').write_text(standalone)
print(f'Built Q1: {len(document.encode())} bytes; standalone: {len(standalone.encode())} bytes')
