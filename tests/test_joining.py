import shutil
import subprocess

import pytest

from gallery.joining import Part, join
from tests.conftest import make_clip

pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")


def film(path, seconds: int, size: str = "320x180") -> bytes:
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s={size}:d={seconds}:r=10", "-f", "lavfi", "-i", f"sine=d={seconds}",
                    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", path], check=True)
    return path.read_bytes()


@pytest.fixture
def visit(library, archive, tmp_path):
    """Three clips of 4, 2 and 2 s, of which the first one goes on for 1 s of the second."""
    for clip_id, start, seconds in ((1, 0, 4), (2, 3, 2), (3, 30, 2)):
        archive.videos[clip_id] = film(tmp_path / f"{clip_id}.mp4", seconds)
        library.store.save(make_clip(clip_id, started_at=start * 1000, duration_ms=seconds * 1000, size=len(archive.videos[clip_id])))


async def test_a_visit_as_one_video_without_what_repeats(client, visit, tmp_path):
    assert (await client.head("/api/visits/1/video")).status == 200
    # By any of its clips, as the first one may have been deleted.
    response = await client.get("/api/visits/2/video")
    assert (response.status, response.content_type) == (200, "video/mp4")
    path = tmp_path / "joined.mp4"
    path.write_bytes(await response.read())
    counted = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_name,nb_read_frames", "-of", "csv=p=0", path],
                             capture_output=True, check=True, text=True).stdout.splitlines()
    video, audio = (line.split(",") for line in counted)
    assert (video[0], audio[0]) == ("h264", "aac")
    assert abs(int(video[1]) - 70) <= 1


async def test_deleting_a_clip_drops_the_joined_video(client, library, archive, visit):
    await client.head("/api/visits/1/video")
    kept = library._joined.glob("*")
    assert len(list(kept)) == 1
    assert (await client.delete("/api/clips/3")).status == 204
    assert list(library._joined.glob("*")) == []


async def test_a_visit_that_cannot_be_joined(client, library, archive, visit):
    archive.videos[2] = bytes(len(archive.videos[2]))
    assert (await client.head("/api/visits/1/video")).status == 424
    assert list(library._joined.glob("*")) == []
    assert (await client.head("/api/visits/9/video")).status == 404


def pictures(path) -> list[str]:
    """What each frame shows, as hashes."""
    lines = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:v", "-fps_mode", "passthrough", "-f", "framemd5", "-"],
                           capture_output=True, check=True, text=True).stdout.splitlines()
    return [line.rsplit(",", 1)[1].strip() for line in lines if not line.startswith("#")]


def times(path, stream: str) -> list[float]:
    shown = subprocess.run(["ffprobe", "-v", "error", "-select_streams", stream, "-show_entries", "packet=pts_time", "-of", "csv=p=0", path],
                           capture_output=True, check=True, text=True).stdout.split()
    return [float(time.strip(",")) for time in shown]


def test_clips_that_hide_what_comes_before_them(tmp_path):
    """Google's clips start at the keyframe before the cut, with an edit list that hides the rest."""
    film = tmp_path / "film.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:d=20:r=10", "-f", "lavfi", "-i", "sine=d=20", "-c:v", "libx264",
                    "-preset", "ultrafast", "-bf", "0", "-g", "40", "-keyint_min", "40", "-sc_threshold", "0", "-pix_fmt", "yuv420p", "-c:a", "aac", film], check=True)
    parts = []
    # The second one goes on for a second of the third.
    for start, seconds in ((0, 6), (6, 6), (11, 7)):
        path = tmp_path / f"{start}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-i", film, "-t", str(seconds), "-c", "copy", path], check=True)
        parts.append(Part(path, start * 1000, seconds * 1000))
    assert times(parts[1].path, "v:0")[0] == pytest.approx(-2, abs=0.1)
    joined = tmp_path / "joined.mp4"
    join(parts, joined)
    assert pictures(joined) == pictures(film)[:len(pictures(joined))]
    assert len(pictures(joined)) == pytest.approx(180, abs=1)
    for stream, longest in (("v:0", 0.11), ("a:0", 0.05)):
        shown = times(joined, stream)
        steps = [later - earlier for earlier, later in zip(shown, shown[1:])]
        assert 0 < min(steps) and max(steps) < longest, stream
