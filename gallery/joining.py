import subprocess
from pathlib import Path
from typing import Optional

TIMEOUT_SECONDS = 600


class JoiningFailed(Exception):
    """The clips could not be made into one video."""


def join(parts: list[tuple[Path, Optional[float]]], target: Path) -> None:
    """Makes one video of the clips without encoding them again, so nothing is lost. Each comes with how many seconds of it to use, or None for all."""
    lines = []
    for path, seconds in parts:
        lines.append(f"file '{path.name}'")
        if seconds is not None:
            lines.append(f"outpoint {seconds:.3f}")
    playlist = parts[0][0].with_name("playlist.txt")
    playlist.write_text("\n".join(lines))
    try:
        result = subprocess.run(
            ["nice", "ffmpeg", "-v", "error", "-y", "-f", "concat", "-i", playlist, "-map", "0:v:0", "-map", "0:a?",
             "-c", "copy", "-movflags", "+faststart", "-f", "mp4", target],
            capture_output=True, check=True, timeout=TIMEOUT_SECONDS)
    except (OSError, subprocess.SubprocessError) as error:
        raise JoiningFailed(repr(error)) from error
    # ffmpeg goes on without the clip, and calls that a success.
    if b"Impossible to open" in result.stderr:
        raise JoiningFailed(result.stderr.decode(errors="replace"))
