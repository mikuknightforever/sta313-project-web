#!/usr/bin/env python3
"""Prepare the supplied Toronto home film for scroll-controlled browser seeking.

Usage:
    python3 teddy-door/tools/prepare-toronto-video.py /path/to/original.mp4

Requires ffmpeg and ffprobe with libx264. The input is never modified. Output is
limited to media/toronto-* (or --output-directory). Resolution, frame order,
frame rate, framing, and color metadata are retained. CRF 18 is a high-quality
lossy re-encode; a ten-frame GOP and no B-frames improve random access.
"""

from fractions import Fraction
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import struct
import subprocess
import tempfile


OUT = Path(__file__).resolve().parents[1] / "media"
STILLS = {
    "start": 0.00,
    "room": 1.00,
    "map-approach": 1.68,
    "map": 3.00,
    "return-map": 5.40,
    "portrait-approach": 6.40,
    "portrait": 7.80,
    "return-portrait": 10.40,
    "window-approach": 11.68,
    "window": 14.96,
}
# Visually assigned, frame-aligned chapter boundaries, not authored Blender
# keyframes. The supplied map is already open; the shot approaches the map.
CHAPTERS = [
    {"at_seconds": 0.00, "id": "room", "label": "客厅"},
    {"at_seconds": 1.00, "id": "map-approach", "label": "靠近地图"},
    {"at_seconds": 2.16, "id": "map", "label": "桌面地图"},
    {"at_seconds": 3.84, "id": "return-map", "label": "回到客厅"},
    {"at_seconds": 5.84, "id": "portrait-approach", "label": "靠近全家福"},
    {"at_seconds": 7.04, "id": "portrait", "label": "全家福"},
    {"at_seconds": 8.80, "id": "return-portrait", "label": "回到客厅"},
    {"at_seconds": 10.96, "id": "window-approach", "label": "靠近窗户"},
    {"at_seconds": 12.72, "id": "window", "label": "窗户"},
]


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def has_faststart(path):
    boxes = []
    with path.open("rb") as source:
        while True:
            header = source.read(8)
            if len(header) < 8:
                break
            size, kind = struct.unpack(">I4s", header)
            header_size = 8
            if size == 1:
                size = struct.unpack(">Q", source.read(8))[0]
                header_size = 16
            boxes.append(kind)
            if size == 0:
                break
            if size < header_size:
                raise ValueError("Invalid MP4 box")
            source.seek(size - header_size, 1)
    return b"moov" in boxes and b"mdat" in boxes and boxes.index(b"moov") < boxes.index(b"mdat")


def inspect(path):
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path),
    ]))
    stream = next(s for s in info["streams"] if s["codec_type"] == "video")
    frames = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
        "-show_entries", "frame=key_frame,best_effort_timestamp_time,pict_type",
        "-of", "json", str(path),
    ]))["frames"]
    keys = [float(f["best_effort_timestamp_time"]) for f in frames if f["key_frame"]]
    return {
        "filename": path.name,
        "sha256": sha256(path),
        "size_bytes": path.stat().st_size,
        "duration_seconds": float(info["format"]["duration"]),
        "width": stream["width"],
        "height": stream["height"],
        "frame_rate": stream["avg_frame_rate"],
        "frame_count": len(frames),
        "codec": stream["codec_name"],
        "profile": stream.get("profile"),
        "pixel_format": stream["pix_fmt"],
        "color_range": stream.get("color_range"),
        "color_space": stream.get("color_space"),
        "color_transfer": stream.get("color_transfer"),
        "color_primaries": stream.get("color_primaries"),
        "audio_stream_count": sum(s["codec_type"] == "audio" for s in info["streams"]),
        "b_frame_count": sum(f["pict_type"] == "B" for f in frames),
        "keyframe_times_seconds": keys,
        "maximum_keyframe_gap_seconds": round(max((b - a for a, b in zip(keys, keys[1:])), default=0), 6),
        "faststart": has_faststart(path),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--output-directory", type=Path, default=OUT)
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    out = args.output_directory.resolve()
    target = out / "toronto-home-story.mp4"
    if source == target:
        parser.error("The input must not be the output video; the original is preserved.")
    original = inspect(source)
    rate = Fraction(original["frame_rate"])
    if (original["width"], original["height"], rate, original["frame_count"]) != (1920, 1080, Fraction(25), 375):
        parser.error("This film's chapter/still timings expect 1920x1080, 25 fps, 375 frames. Review them for another export.")
    out.mkdir(parents=True, exist_ok=True)
    codec_args = [
        "-map", "0:v:0", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-g", "10", "-keyint_min", "10", "-sc_threshold", "0",
        "-bf", "0", "-fps_mode", "passthrough", "-movflags", "+faststart",
    ]
    for field, option in [("color_range", "-color_range"), ("color_space", "-colorspace"),
                          ("color_transfer", "-color_trc"), ("color_primaries", "-color_primaries")]:
        if original.get(field):
            codec_args += [option, original[field]]
    print("Encoding the original 1080p25 film with a 0.4-second keyframe interval…", flush=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
                    *codec_args, str(target)], check=True)
    processed = inspect(target)
    for field in ("width", "height", "frame_rate", "frame_count", "duration_seconds", "color_range",
                  "color_space", "color_transfer", "color_primaries"):
        if processed[field] != original[field]:
            raise RuntimeError(f"Unexpected changed media property: {field}")
    if not processed["faststart"] or processed["b_frame_count"] or processed["maximum_keyframe_gap_seconds"] > .4:
        raise RuntimeError("Output does not meet the browser-seeking encoding contract")

    stills = {}
    with tempfile.TemporaryDirectory(prefix="toronto-film-stills-") as temporary:
        picks = [round(seconds * rate) for seconds in STILLS.values()]
        expression = "+".join(f"eq(n\\,{index})" for index in picks)
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(target),
            "-vf", f"select={expression}", "-fps_mode", "vfr", "-q:v", "2",
            str(Path(temporary) / "%02d.jpg"),
        ], check=True)
        for index, (name, seconds) in enumerate(STILLS.items(), 1):
            dest = out / f"toronto-{name}.jpg"
            shutil.copy2(Path(temporary, f"{index:02d}.jpg"), dest)
            stills[name] = {"filename": dest.name, "time_seconds": seconds,
                           "frame_index": round(seconds * rate), "size_bytes": dest.stat().st_size,
                           "sha256": sha256(dest)}
    if sha256(source) != original["sha256"]:
        raise RuntimeError("The original changed while preparing assets")
    record = {
        "source": original,
        "browser_video": processed,
        "processing": {
            "encoder": "libx264", "preset": "medium", "crf": 18,
            "keyframe_interval_frames": 10, "b_frames": 0,
            "cropped": False, "resized": False, "color_grading": False,
            "input_preserved": True,
            "note": "High-quality lossy re-encode for seeking; original frame order, dimensions and color metadata retained.",
        },
        "playable_end_seconds": 14.96,
        "markers_basis": "Visually assigned, frame-aligned boundaries. Small camera drift within close-ups is preserved.",
        "chapters": CHAPTERS,
        "stills": stills,
        "display": {"fit": "contain", "portrait_version": None, "map_overlay": None,
                    "note": "The file is landscape 16:9. Portrait in its filename refers to the family photograph. The tabletop map is already open and shown in perspective."},
    }
    (out / "toronto-source.json").write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Prepared {target.name}: {processed['size_bytes']:,} bytes, {processed['frame_count']} frames.", flush=True)
    print(f"Original SHA-256: {original['sha256']}", flush=True)


if __name__ == "__main__":
    main()
