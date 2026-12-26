"""Optional offline export from two existing ONZE recordings, never run by the site.

Python standard library and FFmpeg only. Nothing is downloaded. Allowlist the
licensed videos by fingerprint and export numeric measurements, not job files,
paths, manually entered names, browser logs or model weights.
"""
import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "demo"
CAMPUS = "e586df4354a2c9850498857af9bbe154bad804047acc1c43ce646d563159e749"
PILOT = "af716d60ba5fd036b398e4a93fb468b207b79da58ed080aebdddf2dd0dda5636"
CLIPS = [
    ("plan-large", "Plan large", CAMPUS, 213.04, 16),
    ("surface", "Devant le but", PILOT, 0.40, 9.60),
    ("relance", "Relance", CAMPUS, 131.44, 14),
]
SHAPE = ("players", "block_height_m", "block_width_m", "compactness_m",
         "occupied_area_m2", "centroid_x_m", "centroid_y_m")
ROLES = {"player": 0, "goalkeeper": 1, "referee": 2}


def read(file):
    return json.loads(file.read_text(encoding="utf-8"))


def recording(video, folder, expected):
    with video.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    cfg, summary = read(folder / "config.json"), read(folder / "summary.json")
    if digest != expected or digest != cfg["media"]["sha256"] or cfg["kind"] != "simulation":
        raise ValueError("Expected the original SoccerTrack clip and its matching ONZE simulation")
    if (summary["width"], summary["height"], summary["fps"]) != (1280, 720, 25):
        raise ValueError("Unexpected recording dimensions or timing")
    return video, folder, summary


def point(xy, digits=1):
    return [round(v, digits) for v in xy] if xy else None


def matrix(cal):
    h = cal["H"]
    # Normalise homogeneous coordinates before rounding.
    return [round(x / h[2][2], 9) for row in h for x in row]


def player(p):
    return [p["id"], p["team"], ROLES[p["class"]], p["segment"], int(p["safe"]),
            point(p["bbox"]), point(p.get("world"), 3), p.get("speed"),
            round(p["confidence"], 3), int(p.get("provisional_role", False))]


def ball(b):
    if not b:
        return None
    kind = 0 if b.get("predicted") else 1 if b.get("source") == "mouvement" else 2
    return [kind, point(b["xy"]), point(b.get("world"), 3)]


def cut(item, start, duration):
    _, folder, summary = item
    stop = start + duration
    pages = range(int(start // 10), min(summary["chunk_count"], math.ceil(stop / 10) + 1))
    frames, observations, events = [], [], []
    for page in pages:
        for row in read(folder / f"sample-{page}.json"):
            for b in row.get("observations", []):
                if start <= b["t"] < stop:
                    observations.append([round(b["t"] - start, 3), ball(b)])
            if not start <= row["t"] < stop:
                continue
            if row["pause"] or not row["cal"]["valid"]:
                raise ValueError("Select a continuous, calibrated excerpt")
            shape = [[row["shape"][str(k)].get(f) for f in SHAPE] if str(k) in row["shape"]
                     else None for k in (1, 2)]
            frames.append(dict(t=round(row["t"] - start, 3), epoch=row["epoch"],
                               players=[player(p) for p in row["people"]], shape=shape,
                               score=row["cal"]["score"], h=matrix(row["cal"]), ball=ball(row.get("ball"))))
            event = row.get("event")
            if event and start <= event["t"] < stop:
                s = event["shot"]
                events.append(dict(t=round(event["t"] - start, 3), color=s["color"],
                                   start=point(s["start"]), end=point(s["end"]),
                                   h=matrix(event if event.get("H") else row["cal"]),
                                   speed=s["speed_m_s"]))
    if (not frames or frames[0]["t"] != 0 or len({f["epoch"] for f in frames}) != 1
            or duration - frames[-1]["t"] > .6
            or any(not 0 < b["t"] - a["t"] <= .6 for a, b in zip(frames, frames[1:]))):
        raise ValueError("Recording has a gap or seek")
    perf = summary["performance"]
    session = {name: perf[name] for name in (
        "analysed", "tracked", "dropped", "mean_fps", "elapsed_s", "painted", "browser_skipped",
    )}
    session["median"] = perf["latency_percentiles_ms"]["50"]
    session["p95"] = perf["latency_percentiles_ms"]["95"]
    return dict(frames=frames, observations=sorted(observations, key=lambda b: b[0]),
                events=events, session=session)


def encode(video, slug, start, duration):
    dest = PUBLIC / "media" / slug
    command = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
    subprocess.run([*command, "-ss", str(start), "-i", str(video), "-map", "0:v:0",
                    "-map_metadata", "-1", "-an", "-frames:v", str(round(duration * 25)),
                    "-vf", "scale=960:540:flags=lanczos", "-c:v", "libx264",
                    "-crf", "23", "-maxrate", "1500k", "-bufsize", "1800k",
                    "-preset", "medium", "-threads", "3", "-pix_fmt", "yuv420p",
                    "-g", "32", "-movflags", "+faststart",
                    "-metadata", "title=ONZE - " + slug, "-metadata", "artist=Atom Scott et al.",
                    "-metadata", "comment=SoccerTrack v2, CC BY 4.0, https://atomscott.github.io/SoccerTrack-v2/ "
                    "- rectified, panned, trimmed, silent, re-encoded",
                    str(dest.with_suffix(".mp4"))], check=True)
    subprocess.run([*command, "-i", str(dest.with_suffix(".mp4")), "-frames:v", "1",
                    "-q:v", "5", str(dest.with_suffix(".jpg"))], check=True)


def study(path):
    """Retain the full match-2 review, including misses and false alarms."""
    review = read(path)
    score = review["score"]
    if score["game"] != 2 or score["source"] != "Metrica Sports sample data":
        raise ValueError("Expected Metrica Sports match 2")
    fields = ("matched", "labelled", "false_alarms", "decisive", "correct_direction", "uncertain")
    events = [{key: e.get(key) for key in ("time", "kind", "outcome", "color", "correct",
                                         "end", "probability", "frames")} for e in review["events"]]
    data = dict(score={k: score[k] for k in fields}, events=events)
    content = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (PUBLIC / "shots.js").write_text("const shotStudy = " + content + ";\n", encoding="utf-8")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--campus", type=Path, required=True, help="Original demo_10min.mp4")
    cli.add_argument("--campus-run", type=Path, required=True)
    cli.add_argument("--pilot", type=Path, required=True, help="Original pilot.mp4")
    cli.add_argument("--pilot-run", type=Path, required=True)
    cli.add_argument("--shots", type=Path, required=True, help="ONZE validation/shots/replays.json")
    cli.add_argument("--data-only", action="store_true")
    args = cli.parse_args()
    runs = {CAMPUS: recording(args.campus, args.campus_run, CAMPUS),
            PILOT: recording(args.pilot, args.pilot_run, PILOT)}
    (PUBLIC / "media").mkdir(exist_ok=True, parents=True)
    study(args.shots)
    clips = []
    for slug, title, key, start, duration in CLIPS:
        data = cut(runs[key], start, duration)
        offset = 330 if key == CAMPUS else 574
        clips.append(dict(id=slug, title=title, duration=duration, sourceTime=offset+start, **data))
        print(slug, len(data["frames"]), "samples,", len(data["events"]), "signals", flush=True)
    # Classic script so a checked-out demo also runs directly from file://.
    content = json.dumps(clips, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (PUBLIC / "recordings.js").write_text("const recordings = " + content + ";\n", encoding="utf-8")
    if not args.data_only:
        for slug, _, key, start, duration in CLIPS:
            encode(runs[key][0], slug, start, duration)


if __name__ == "__main__":
    main()
