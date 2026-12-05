# Q1 local typefaces

The three Latin WOFF2 files are copied byte-for-byte from this repository's
`q2-final/assets/fonts/` bundle, which reuses the normal faces from
`q3-final/assets/fonts/`. All three are distributed under the accompanying
SIL Open Font License 1.1 texts.

- Fraunces: variable weight 100–900; display headings explicitly use 400.
  The bundled font has a default weight of 900, so its CSS face range must
  remain declared even though the chapter uses Regular 400.
- DM Serif Display: static weight 400, for subheadings and controls.
- Lora: variable weight 400–700, for body text, chart labels and data values.

`q1/build.py` embeds these files and their license notices in `standalone.html`.
No external font service is required by either the website or the download.
