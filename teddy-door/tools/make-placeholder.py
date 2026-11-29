#!/usr/bin/env python3
"""Build small, temporary video assets for the scroll player (not final artwork).

Requires Python with Pillow and ffmpeg with libx264. Run from any directory:
    python3 teddy-door/tools/make-placeholder.py

All animation happens here, offline. The website only displays the resulting
MP4s/JPEGs; it does not run this renderer or calculate a 3D scene.
"""

from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageEnhance


OUT = Path(__file__).resolve().parents[1] / "media"
FPS = 24
SECONDS = 24
PAPER = "#f0e0cb"
RESAMPLE = Image.Resampling.LANCZOS


def smooth(start, end, value):
    t = min(1, max(0, (value - start) / (end - start)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def curve(points, steps=100):
    """Sample a cubic Bezier, so Pillow and ffmpeg are the only dependencies."""
    result = []
    for i in range(steps + 1):
        t = i / steps
        weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
        result.append(tuple(sum(p[j] * v for p, v in zip(points, weights)) for j in (0, 1)))
    return result


def map_art():
    """An intentionally simple, original route card, replaceable with final art."""
    image = Image.new("RGB", (900, 600), "#f7ecd7")
    d = ImageDraw.Draw(image)
    d.rectangle((13, 13, 886, 586), outline="#c5ad87", width=3)
    d.rounded_rectangle((33, 33, 866, 566), radius=18, outline="#e4d4b5", width=2)
    d.polygon([(38, 348), (163, 272), (253, 330), (349, 274), (453, 331), (538, 297), (657, 352), (863, 296), (863, 565), (38, 565)], fill="#e2dfbe")
    river = curve([(379, 36), (600, 190), (192, 358), (487, 565)])
    d.line(river, fill="#adc5bf", width=52, joint="curve")
    d.line(river, fill="#c6d6cf", width=21, joint="curve")

    def tree(x, y, size):
        d.line((x, y - size, x, y + size * .25), fill="#807d55", width=4)
        d.polygon([(x, y - size * 1.5), (x - size * .66, y), (x + size * .66, y)], fill="#8d9c75")
        d.polygon([(x, y - size * 1.95), (x - size * .51, y - size * .52), (x + size * .51, y - size * .52)], fill="#9da87d")

    for x, y, size in [(136, 197, 31), (193, 218, 38), (247, 172, 26), (693, 431, 39), (755, 448, 32), (799, 409, 27), (575, 482, 24), (115, 480, 26)]:
        tree(x, y, size)
    for x, y, size in [(664, 160, 61), (742, 181, 48), (603, 188, 39)]:
        d.polygon([(x, y - size), (x - size, y + size * .5), (x + size, y + size * .5)], fill="#a8a98b")
        d.polygon([(x, y - size), (x - size * .33, y - size * .5), (x + size * .33, y - size * .5)], fill="#f7ecd7")

    route = curve([(208, 399), (218, 196), (531, 425), (692, 274)])
    for i in range(0, 100, 4):
        d.line(route[i:i + 3], fill="#a45e45", width=7, joint="curve")
    d.rounded_rectangle((169, 366, 238, 418), radius=4, fill="#c19769", outline="#8c684a", width=3)
    d.polygon([(158, 369), (202, 331), (250, 369)], fill="#a46149")
    d.rectangle((198, 387, 213, 418), fill="#775d42")
    d.ellipse((682, 264, 702, 284), fill="#a45e45")
    d.ellipse((670, 252, 714, 296), outline="#a45e45", width=3)
    return image


def family_art():
    """Two larger bears and one smaller bear, in a simple family photograph."""
    image = Image.new("RGB", (900, 660), "#a98255")
    d = ImageDraw.Draw(image)
    d.rectangle((17, 17, 882, 642), fill="#e8d0a7")
    d.rectangle((40, 40, 859, 619), fill="#cbd0ac")
    d.ellipse((95, 100, 804, 725), fill="#e4bb88")

    def bear(x, y, scale, fur, shirt):
        def oval(box, color):
            coords = tuple((x if i % 2 == 0 else y) + v * scale for i, v in enumerate(box))
            d.ellipse(coords, fill=color)
        oval((-105, 72, 105, 295), shirt)
        oval((-105, -100, -35, -25), fur)
        oval((35, -100, 105, -25), fur)
        oval((-91, -88, -48, -41), "#dca08a")
        oval((48, -88, 91, -41), "#dca08a")
        oval((-105, -74, 105, 111), fur)
        oval((-58, 30, 58, 99), "#f1d3a0")
        oval((-50, 2, -29, 29), "#553a2e")
        oval((29, 2, 50, 29), "#553a2e")
        oval((-19, 39, 19, 61), "#704632")
        d.line([(x, y + 61 * scale), (x, y + 78 * scale)], fill="#704632", width=max(2, round(4 * scale)))

    bear(276, 280, 1.31, "#bb8456", "#91a17c")
    bear(628, 270, 1.38, "#ce9864", "#af7360")
    bear(455, 444, .98, "#dfab6d", "#cca06d")
    d.rectangle((40, 40, 859, 619), outline="#bfa478", width=6)
    return image


def window_art():
    image = Image.new("RGB", (600, 800), "#a7855a")
    d = ImageDraw.Draw(image)
    d.rectangle((28, 28, 571, 771), fill="#c5d6ca")
    d.ellipse((374, 102, 474, 202), fill="#f1ddb0")
    d.polygon([(28, 410), (170, 273), (274, 365), (408, 250), (571, 395), (571, 771), (28, 771)], fill="#a4b69a")
    d.polygon([(28, 553), (152, 430), (318, 518), (475, 411), (571, 510), (571, 771), (28, 771)], fill="#8b9d7e")
    d.polygon([(28, 673), (169, 569), (310, 632), (439, 543), (571, 629), (571, 771), (28, 771)], fill="#6e8669")
    for x, y, size in [(120, 676, 64), (456, 682, 83), (514, 706, 55), (229, 736, 47)]:
        d.line((x, y - size, x, y + size * .4), fill="#6a7150", width=8)
        d.polygon([(x, y - size * 2), (x - size * .62, y), (x + size * .62, y)], fill="#536f57")
    # Crossbars stay in the image during the final close-up.
    d.rectangle((282, 28, 318, 771), fill="#ac8b61")
    d.rectangle((28, 387, 571, 423), fill="#ac8b61")
    d.line((291, 31, 291, 769), fill="#ddc196", width=5)
    d.line((31, 395, 569, 395), fill="#ddc196", width=5)
    d.rectangle((12, 12, 587, 787), outline="#d8bc91", width=10)
    return image


def room_art(width, height):
    """Draw one room at 2x resolution, padded for continuous camera movement."""
    sw, sh = width * 2, height * 2
    ox, oy = sw // 2, sh // 2
    image = Image.new("RGB", (sw * 2, sh * 2), PAPER)
    d = ImageDraw.Draw(image)

    def box(coords):
        return tuple((ox if i % 2 == 0 else oy) + v * (sw if i % 2 == 0 else sh)
                     for i, v in enumerate(coords))

    def points(coords):
        return [(ox + x * sw, oy + y * sh) for x, y in coords]

    # The right-wall corner is visible, giving the window a distinct location.
    d.rectangle((ox + sw * .72, 0, image.width, image.height), fill="#e6d1b5")
    d.polygon(points([(-.5, .74), (.72, .74), (1.5, .94), (1.5, 1.5), (-.5, 1.5)]), fill="#dfc9ae")
    d.line(points([(-.5, .74), (.72, .74), (1.5, .94)]), fill="#c3a586", width=5)
    d.line(points([(.72, -.5), (.72, .74)]), fill="#d7bc9c", width=4)

    # Sofa and lamp retain their world positions during every camera move.
    d.rounded_rectangle(box((.15, .49, .69, .76)), radius=round(sw * .035), fill="#919d75")
    d.rounded_rectangle(box((.20, .47, .64, .63)), radius=round(sw * .032), fill="#a4af86")
    for x in (.23, .44):
        d.rounded_rectangle(box((x, .61, x + .18, .71)), radius=round(sw * .018), fill="#b4bd97")
    for x in (.15, .63):
        d.rounded_rectangle(box((x, .59, x + .06, .76)), radius=round(sw * .023), fill="#9aa57e")
    for x in (.21, .60):
        d.rounded_rectangle(box((x, .75, x + .025, .81)), radius=5, fill="#87684e")
    d.line(points([(.075, .49), (.075, .77)]), fill="#96754d", width=max(4, round(sw * .006)))
    d.ellipse(box((.035, .76, .115, .79)), fill="#96754d")
    d.polygon(points([(.045, .40), (.105, .40), (.13, .53), (.02, .53)]), fill="#f4d7a4")

    portrait_width = round(sw * .23)
    portrait = family_art().resize((portrait_width, round(portrait_width * 660 / 900)), RESAMPLE)
    portrait_center = (sw * .32, sh * .29)
    image.paste(portrait, (round(ox + portrait_center[0] - portrait.width / 2),
                          round(oy + portrait_center[1] - portrait.height / 2)))
    window_width = round(sw * .18)
    window = window_art().resize((window_width, round(window_width * 800 / 600)), RESAMPLE)
    window_center = (sw * .85, sh * .36)
    image.paste(window, (round(ox + window_center[0] - window.width / 2),
                        round(oy + window_center[1] - window.height / 2)))
    # Sill on the right wall.
    d.rounded_rectangle((ox + window_center[0] - window.width * .56,
                        oy + window_center[1] + window.height * .5,
                        ox + window_center[0] + window.width * .56,
                        oy + window_center[1] + window.height * .5 + sw * .015),
                       radius=3, fill="#ab8659")
    return image


def camera(width, height, progress):
    # One shared room camera guarantees identical compositions after both
    # zoom-outs. Only the map's fold state changes after the first visit.
    room = (width * .49, height * .53, 1.08)
    max_height = min(height * .89, max(height * .46, height - 90))
    map_width = min(width * .89, max_height * 1.5)
    map_close = (width * .43, height * .64, map_width / (width * .34))
    portrait_width = min(width * .82, height * .75 * 900 / 660)
    portrait = (width * .32, height * .29, portrait_width / (width * .23))
    window_width = min(width * .80, height * .78 * 600 / 800)
    window = (width * .85, height * .36, window_width / (width * .18))
    poses = [
        (0, (width * .5, height * .5, 1)), (.12, room),
        (.28, map_close), (.34, map_close), (.46, room),
        (.58, portrait), (.66, portrait), (.78, room),
        (.94, window), (1, window),
    ]
    for (start, a), (end, b) in zip(poses, poses[1:]):
        if progress <= end:
            t = smooth(start, end, progress)
            return tuple(mix(x, y, t) for x, y in zip(a, b))
    return poses[-1][1]


def frame(width, height, progress, artwork, room):
    cx, cy, zoom = camera(width, height, progress)
    # room_art uses 2x coordinates and half-canvas padding on each side.
    crop = (width + 2 * (cx - width / (2 * zoom)),
            height + 2 * (cy - height / (2 * zoom)),
            width + 2 * (cx + width / (2 * zoom)),
            height + 2 * (cy + height / (2 * zoom)))
    image = room.transform((width, height), Image.Transform.EXTENT, crop,
                           resample=Image.Resampling.BICUBIC, fillcolor=PAPER)
    unfold = smooth(.12, .28, progress)
    card_width = width * .34 * zoom
    card_height = round(card_width / 1.5)
    projected_width = round(card_width * mix(.28, 1, unfold))
    center_x = width / 2 + (width * .43 - cx) * zoom
    center_y = height / 2 + (height * .64 - cy) * zoom
    left = round(center_x - projected_width / 2)
    top = round(center_y - card_height / 2)
    # Map stays unfolded after .28, including both return-to-room views.
    if left > width or left + projected_width < 0 or top > height or top + card_height < 0:
        return image
    d = ImageDraw.Draw(image)
    d.rectangle((left + 4, top + 6, left + projected_width + 4, top + card_height + 6), fill="#bca689")
    if unfold >= 1:
        image.paste(artwork.resize((projected_width, card_height), RESAMPLE), (left, top))
    else:
        for panel in range(4):
            x0 = round(projected_width * panel / 4)
            x1 = round(projected_width * (panel + 1) / 4)
            piece = artwork.crop((225 * panel, 0, 225 * (panel + 1), 600))
            piece = piece.resize((max(1, x1 - x0), card_height), RESAMPLE)
            shade = mix(.76 if panel % 2 else .98, 1, unfold)
            piece = ImageEnhance.Brightness(piece).enhance(shade)
            image.paste(piece, (left + x0, top))
    return image


def build_variant(name, width, height, artwork):
    room = room_art(width, height)
    for label, p in [("start", 0), ("room", .12), ("unfold", .22), ("map", .30),
                     ("return-map", .46), ("portrait", .62),
                     ("return-portrait", .78), ("window", 1)]:
        frame(width, height, p, artwork, room).save(OUT / f"placeholder-{name}-{label}.jpg", quality=90, optimize=True)
    (OUT / f"placeholder-{name}-end.jpg").unlink(missing_ok=True)

    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", f"{width}x{height}",
        "-framerate", str(FPS), "-i", "pipe:0", "-an", "-c:v", "libx264",
        "-profile:v", "main", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "24",
        "-g", "6", "-keyint_min", "6", "-sc_threshold", "0", "-bf", "0",
        "-movflags", "+faststart", str(OUT / f"placeholder-{name}.mp4"),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    try:
        for i in range(FPS * SECONDS):
            process.stdin.write(frame(width, height, i / (FPS * SECONDS - 1), artwork, room).tobytes())
    finally:
        process.stdin.close()
    if process.wait():
        raise SystemExit(f"ffmpeg failed for {name}")
    print(f"Built {name}: {width}x{height}, {SECONDS}s, {FPS} fps", flush=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    artwork = map_art()
    artwork.save(OUT / "placeholder-map.png", optimize=True)
    build_variant("wide", 960, 540, artwork)
    build_variant("tall", 540, 960, artwork)
    print(f"Assets: {sum(p.stat().st_size for p in OUT.glob('placeholder-*')):,} bytes")


if __name__ == "__main__":
    main()
