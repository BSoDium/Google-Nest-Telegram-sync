import subprocess
import tempfile
from pathlib import Path

from tools import logger

ORIGINAL = "original"
# Height and x264 quality (lower is better) of the smaller versions.
_ENCODINGS = {"1080p": (1080, 26), "720p": (720, 23)}
QUALITIES = (ORIGINAL, *_ENCODINGS)

TIMEOUT_SECONDS = 180
# Leaves room for the other services on the machine.
THREADS = "2"


def compress(video: bytes, quality: str) -> bytes:
    """A smaller version of the video, or the video itself if that can't be made: a clip must never be lost over it."""
    if quality not in _ENCODINGS:
        return video
    height, crf = _ENCODINGS[quality]
    try:
        with tempfile.TemporaryDirectory() as folder:
            source, target = Path(folder, "in.mp4"), Path(folder, "out.mp4")
            source.write_bytes(video)
            subprocess.run(
                ["nice", "ffmpeg", "-v", "error", "-i", source, "-map", "0:v:0", "-map", "0:a?",
                 "-vf", f"scale=-2:min({height}\\,ih)", "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf),
                 "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", "-threads", THREADS, target],
                capture_output=True, check=True, timeout=TIMEOUT_SECONDS)
            smaller = target.read_bytes()
    except (OSError, subprocess.SubprocessError) as error:
        logger.warning(f"Could not make a clip smaller, keeping the original: {error!r}")
        return video
    return smaller if 0 < len(smaller) < len(video) else video
