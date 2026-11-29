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
SECONDS = 8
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


def room_art(width, height):
    image = Image.new("RGB", (width, height), PAPER)
    d = ImageDraw.Draw(image)
    # Flat geometric set: enough motion context to test the player, not a
    # substitute for the Blender scene. Keep the top clear for HTML headings.
    floor = int(height * .73)
    d.rectangle((0, floor, width, height), fill="#dfc9ae")
    d.line((0, floor, width, floor), fill="#c6ab8b", width=3)
    sofa = (width * .19, height * .48, width * .81, height * .76)
    d.rounded_rectangle(sofa, radius=int(width * .035), fill="#919d75")
    d.rounded_rectangle((width * .24, height * .46, width * .76, height * .64), radius=int(width * .032), fill="#a4af86")
    for x in (.29, .52):
        d.rounded_rectangle((width * x, height * .60, width * (x + .19), height * .71), radius=int(width * .018), fill="#b4bd97")
    for x in (.19, .74):
        d.rounded_rectangle((width * x, height * .58, width * (x + .07), height * .76), radius=int(width * .023), fill="#9aa57e")
    for x in (.25, .72):
        d.rounded_rectangle((width * x, height * .75, width * (x + .025), height * .81), radius=3, fill="#87684e")
    # Side lamp and framed abstract view.
    d.line((width * .11, height * .50, width * .11, height * .77), fill="#96754d", width=max(3, int(width * .008)))
    d.ellipse((width * .065, height * .76, width * .155, height * .79), fill="#96754d")
    d.polygon([(width * .075, height * .39), (width * .145, height * .39), (width * .17, height * .53), (width * .05, height * .53)], fill="#f4d7a4")
    d.rounded_rectangle((width * .73, height * .23, width * .9, height * .41), radius=4, fill="#b99e76")
    d.rectangle((width * .745, height * .245, width * .885, height * .395), fill="#c6cbb0")
    d.polygon([(width * .745, height * .395), (width * .79, height * .31), (width * .83, height * .365), (width * .86, height * .32), (width * .885, height * .395)], fill="#99a47c")
    return image


def frame(width, height, progress, artwork, room):
    approach = smooth(0, .39, progress)
    unfold = smooth(.43, .80, progress)
    focus = smooth(.72, .96, progress)
    # Zoom the set slightly during the first chapter, then fade it away.
    scale = mix(1, 1.10, approach)
    enlarged = room.resize((round(width * scale), round(height * scale)), RESAMPLE)
    left, top = (enlarged.width - width) // 2, (enlarged.height - height) // 2
    room_frame = enlarged.crop((left, top, left + width, top + height))
    image = Image.blend(room_frame, Image.new("RGB", (width, height), PAPER), focus)

    # This is the same contain box as .map-view in the webpage.
    max_width = width * .89
    max_height = min(height * .89, max(height * .46, height - 90))
    final_width = min(max_width, max_height * 1.5)
    card_width = mix(mix(final_width * .48, final_width * .70, approach), final_width, focus)
    card_height = round(card_width / 1.5)
    fold = mix(.28, 1, unfold)
    projected_width = round(card_width * fold)
    center_y = mix(height * .64, height * .50, focus)
    left = round((width - projected_width) / 2)
    top = round(center_y - card_height / 2)

    if focus < 1:
        shadow = ImageDraw.Draw(image)
        shadow.rounded_rectangle((left + 5, top + 8, left + projected_width + 5, top + card_height + 8), radius=3, fill="#c5af91")
    # Compress four strips, with alternating shading, to suggest folded paper.
    # The fully unfolded final image is exactly the external map image.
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
    for label, p in [("start", 0), ("room", .39), ("unfold", .74), ("end", 1)]:
        frame(width, height, p, artwork, room).save(OUT / f"placeholder-{name}-{label}.jpg", quality=90, optimize=True)

    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", f"{width}x{height}",
        "-framerate", str(FPS), "-i", "pipe:0", "-an", "-c:v", "libx264",
        "-profile:v", "main", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "23",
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
