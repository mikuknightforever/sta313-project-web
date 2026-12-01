#!/usr/bin/env python3
"""Compose the three selected charts into one dependency-free Q1 chapter."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
parts = ['page-head.html','trend.html','tree.html','adequacy.html','page-foot.html']
document = '\n'.join((ROOT/name).read_text() for name in parts)
(ROOT/'index.html').write_text(document)
standalone = re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>\n'+(ROOT/m[1]).read_text()+'\n</style>',document)
scripts = re.findall(r'<script defer src="([^"]+)"></script>',standalone)
standalone = re.sub(r'  <script defer src="[^"]+"></script>\n','',standalone)
code = '\n'.join((ROOT/name).read_text().replace('</script','<\\/script') for name in scripts)
standalone = standalone.replace('</body>','<script>\n'+code+'\n</script>\n</body>')
# A downloaded chapter has no sibling film directory. Its navigation stays
# inside the chapter; the integrated /q1/ page still returns to the film.
standalone = re.sub(r'<a href="\.\./teddy-door/"([^>]*)data-close-q1[^>]*>[^<]+</a>', '<a href="#q1-title" class="back-to-opening">Back to the opening</a>', standalone)
(ROOT/'standalone.html').write_text(standalone)
print(f'Built Q1: {len(document.encode())} bytes; standalone: {len(standalone.encode())} bytes')
