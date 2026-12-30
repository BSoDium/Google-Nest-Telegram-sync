import subprocess
from pathlib import Path
from typing import NamedTuple

TIMEOUT_SECONDS = 600


class JoiningFailed(Exception):
    """The clips could not be made into one video."""


class Part(NamedTuple):
    """A clip in a folder that is shared by all parts. In milliseconds."""
    path: Path
    started_at: int
    duration: int


def _run(*command) -> str:
    try:
        result = subprocess.run(["nice", *command], capture_output=True, check=True, timeout=TIMEOUT_SECONDS, text=True, errors="replace")
    except (OSError, subprocess.SubprocessError) as error:
        raise JoiningFailed(f"{error!r} {getattr(error, 'stderr', '')}") from error
    # ffmpeg goes on without the clip, and calls that a success.
    if "Impossible to open" in result.stderr:
        raise JoiningFailed(result.stderr)
    return result.stdout


def _lead_in(path: Path) -> int:
    """How much earlier the picture starts than the clip, in milliseconds.

    A copy can only start at a keyframe, so Google includes what comes before the clip back to one, and hides it.
    """
    first = _run("ffprobe", "-v", "error", "-select_streams", "v:0", "-read_intervals", "%+#1",
                 "-show_entries", "packet=pts_time", "-of", "csv=p=0", path).strip().strip(",")
    try:
        return max(0, round(-float(first) * 1000))
    except ValueError:
        raise JoiningFailed(f"no picture in {path.name}")


def join(parts: list[Part], target: Path) -> None:
    """Makes one video of the clips, oldest first, without encoding them again, so nothing is lost. What two of them show is left out once."""
    pictures, sounds = [], []
    for part, following in zip(parts, [*parts[1:], None]):
        for playlist in (pictures, sounds):
            playlist.append(f"file '{part.path.name}'")
        if following is None:
            break
        # The hidden start of the next clip would show in the joined video, so the picture of this one ends where that begins.
        hidden = _lead_in(following.path)
        apart = following.started_at - part.started_at
        picture = max(1, min(part.duration, apart - hidden))
        pictures += [f"outpoint {picture / 1000:.3f}", f"duration {(picture + hidden) / 1000:.3f}"]
        sounds += [f"outpoint {min(part.duration, apart) / 1000:.3f}", f"duration {(picture + hidden) / 1000:.3f}"]
    folder = parts[0].path.parent
    (folder / "pictures.txt").write_text("\n".join(pictures))
    (folder / "sounds.txt").write_text("\n".join(sounds))
    _run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-i", folder / "pictures.txt", "-f", "concat", "-i", folder / "sounds.txt",
         "-map", "0:v:0", "-map", "1:a?", "-c", "copy", "-movflags", "+faststart", "-f", "mp4", target)
