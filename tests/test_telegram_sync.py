import datetime
import json
from unittest.mock import AsyncMock, MagicMock

import pytest

from known_events import KnownEvents
from models import CameraEvent
from nest_api import NestDoorbellDevice
from telegram_sync import TelegramEventsSync

START = datetime.datetime(2026, 12, 24, 10, 0, tzinfo=datetime.timezone.utc)
METADATA = {"width": 1920, "height": 1080, "duration": 20, "reliable": True}


async def test_a_clip_is_sent_once_then_edited_when_it_grows(tmp_path, monkeypatch, library):
    monkeypatch.setattr(TelegramEventsSync, "STATE_FILE_PATH", str(tmp_path / "sent.json"))
    monkeypatch.setattr("telegram_sync.get_video_metadata", lambda _video: METADATA)
    camera = NestDoorbellDevice(None, "device", "Cam")
    sync = TelegramEventsSync("1:token", "-1001", "Europe/Paris", [camera], library)
    sync._telegram_bot = MagicMock(
        send_video=AsyncMock(return_value=MagicMock(message_id=9)), edit_message_media=AsyncMock())

    def record(seconds):
        event = CameraEvent(device=camera, start_time=START, duration=datetime.timedelta(seconds=seconds))
        camera.get_events = lambda **_: [event]
        camera.download_camera_event = lambda _event: b"v" * seconds

    record(20)
    await sync.sync()
    await sync.sync()
    sync._telegram_bot.send_video.assert_awaited_once()
    assert sync._telegram_bot.send_video.await_args.kwargs["caption"] == "Cam - 11:00:00 24/12/2026"
    record(30)
    await sync.sync()
    sync._telegram_bot.edit_message_media.assert_awaited_once()
    assert library.last_sync is not None
    clip = library.store.get(9)
    assert (clip.duration_ms, clip.size) == (30_000, 30)
    assert await library.cache.read(clip, 0) == b"v" * 30


async def test_a_clip_is_sent_and_kept_in_the_chosen_quality(tmp_path, monkeypatch, library):
    monkeypatch.setattr(TelegramEventsSync, "STATE_FILE_PATH", str(tmp_path / "sent.json"))
    monkeypatch.setattr("telegram_sync.get_video_metadata", lambda _video: METADATA)
    monkeypatch.setattr("telegram_sync.compress", lambda video, quality: f"{quality} of ".encode() + video)
    library.settings.change(quality="720p")
    camera = NestDoorbellDevice(None, "device", "Cam")
    camera.get_events = lambda **_: [CameraEvent(device=camera, start_time=START, duration=datetime.timedelta(seconds=20))]
    camera.download_camera_event = lambda _event: b"video"
    sync = TelegramEventsSync("1:token", "-1001", "Europe/Paris", [camera], library)
    sync._telegram_bot = MagicMock(send_video=AsyncMock(return_value=MagicMock(message_id=9)))
    await sync.sync()
    assert sync._telegram_bot.send_video.await_args.kwargs["video"].getvalue() == b"720p of video"
    assert await library.cache.read(library.store.get(9), 0) == b"720p of video"


async def test_a_deleted_clip_is_not_fetched_again_even_when_it_grows_or_the_state_is_lost(tmp_path, monkeypatch, library):
    monkeypatch.setattr(TelegramEventsSync, "STATE_FILE_PATH", str(tmp_path / "sent.json"))
    monkeypatch.setattr("telegram_sync.get_video_metadata", lambda _video: METADATA)
    camera = NestDoorbellDevice(None, "device", "Cam")
    camera.download_camera_event = MagicMock(return_value=b"video")

    def new_sync(seconds, start=START):
        camera.get_events = lambda **_: [CameraEvent(device=camera, start_time=start, duration=datetime.timedelta(seconds=seconds))]
        sync = TelegramEventsSync("1:token", "-1001", "Europe/Paris", [camera], library)
        sync._telegram_bot = MagicMock(send_video=AsyncMock(return_value=MagicMock(message_id=9)), edit_message_media=AsyncMock())
        return sync

    await new_sync(20).sync()
    await library.delete(library.store.get(9))
    camera.download_camera_event.reset_mock()
    await new_sync(30).sync()
    (tmp_path / "sent.json").unlink(missing_ok=True)
    await new_sync(30).sync()
    camera.download_camera_event.assert_not_called()
    await new_sync(20, START + datetime.timedelta(seconds=40)).sync()
    camera.download_camera_event.assert_called_once()


async def test_the_cameras_state_is_noted_and_never_holds_up_its_clips(tmp_path, monkeypatch, library):
    monkeypatch.setattr(TelegramEventsSync, "STATE_FILE_PATH", str(tmp_path / "sent.json"))
    camera = NestDoorbellDevice(None, "device", "Cam")
    camera.get_events = MagicMock(return_value=[])
    sync = TelegramEventsSync("1:token", "-1001", "Europe/Paris", [camera], library)
    noted = []
    library.note_camera = lambda *state: noted.append(state)
    for camera.get_state in (lambda: "off", lambda: None, MagicMock(side_effect=OSError())):
        await sync.sync()
    assert noted == [("Cam", "off")]
    assert camera.get_events.call_count == 3


class FakeCamera(NestDoorbellDevice):
    """Lists one event the way Google does: cut 3 seconds before the last 3 hours."""

    def __init__(self, seconds):
        super().__init__(None, "device", "Cam")
        self.end = START + datetime.timedelta(seconds=seconds)
        self.now = self.end
        self.downloads = []

    def get_events(self, **_):
        end = min(self.end, self.now)
        start = max(START, self.now - datetime.timedelta(hours=3, seconds=3))
        return [CameraEvent(device=self, start_time=start, duration=end - start)] if start < end else []

    def download_camera_event(self, event):
        self.downloads.append(((event.start_time - START).total_seconds(), (event.end_time - START).total_seconds()))
        return b"video"


def sync_for(camera, library, first_id=1):
    ids = iter(range(first_id, first_id + 100))
    sync = TelegramEventsSync("1:token", "-1001", "Europe/Paris", [camera], library)
    sync._telegram_bot = MagicMock(
        send_video=AsyncMock(side_effect=lambda **_: MagicMock(message_id=next(ids))), edit_message_media=AsyncMock())
    return sync


@pytest.fixture
def state_file(tmp_path, monkeypatch):
    path = tmp_path / "sent.json"
    monkeypatch.setattr(TelegramEventsSync, "STATE_FILE_PATH", str(path))
    monkeypatch.setattr("telegram_sync.get_video_metadata", lambda _video: METADATA)
    # The events here are at a fixed time, so by the real clock they'd be too old or too new to load.
    monkeypatch.setattr("telegram_sync.REMEMBER_FOR", datetime.timedelta(days=36500))
    return path


async def poll_until_gone(camera, sync):
    """Every 2 minutes, from before Google starts to cut the event until it no longer lists it."""
    camera.now = START + datetime.timedelta(hours=2, minutes=59)
    while camera.get_events():
        await sync.sync()
        camera.now += datetime.timedelta(minutes=2)


async def test_a_long_event_is_saved_whole_and_only_once(state_file, library):
    camera = FakeCamera(302)
    await sync_for(camera, library).sync()
    assert camera.downloads == [(0, 60), (60, 120), (120, 180), (180, 240), (240, 302)]
    await poll_until_gone(camera, sync_for(camera, library, 50))
    assert len(camera.downloads) == 5
    assert library.store.totals()[0] == 5


async def test_an_event_that_is_still_going_on_is_completed(state_file, library):
    camera = FakeCamera(200)
    sync = sync_for(camera, library)
    for seconds in (62, 90, 200):
        camera.now = START + datetime.timedelta(seconds=seconds)
        await sync.sync()
    assert camera.downloads == [(0, 62), (60, 90), (60, 120), (120, 180), (180, 200)]
    assert sync._telegram_bot.edit_message_media.await_count == 1


async def test_no_part_of_a_deleted_long_clip_comes_back(state_file, library):
    camera = FakeCamera(302)
    await sync_for(camera, library).sync()
    for clip in library.store.older_than(None, 10):
        await library.delete(clip)
    camera.downloads.clear()
    await poll_until_gone(camera, sync_for(camera, library, 50))
    assert camera.downloads == []


async def test_what_is_left_of_an_event_first_seen_late_is_saved_once(state_file, library):
    camera = FakeCamera(302)
    camera.now = START + datetime.timedelta(hours=3, seconds=103)
    sync = sync_for(camera, library)
    await sync.sync()
    assert camera.downloads == [(100, 160), (160, 220), (220, 280), (280, 302)]
    camera.now += datetime.timedelta(minutes=2)
    await sync.sync()
    assert len(camera.downloads) == 4


async def test_a_part_that_failed_is_fetched_from_where_google_still_has_it(state_file, library):
    camera = FakeCamera(120)
    sync = sync_for(camera, library)
    sync._telegram_bot.send_video.side_effect = TimeoutError
    with pytest.raises(TimeoutError):
        await sync.sync()
    sync = sync_for(camera, library)
    camera.downloads.clear()
    camera.now = START + datetime.timedelta(hours=3, seconds=33)
    await sync.sync()
    camera.now += datetime.timedelta(seconds=20)
    await sync.sync()
    assert camera.downloads == [(30, 60), (60, 120)]


async def test_state_written_by_the_previous_version_is_still_used(state_file, library):
    camera = FakeCamera(130)
    state_file.write_text(json.dumps({f"{START.isoformat()}|device": {
        "message_id": 1, "duration_seconds": 60.0, "timestamp": "2026-12-24T10:02:00+00:00"}}))
    await sync_for(camera, library, 2).sync()
    assert camera.downloads == [(60, 120), (120, 130)]


async def test_only_recent_events_are_remembered():
    end = START + datetime.timedelta(minutes=5)
    saved = {"device": [[START.isoformat(), end.isoformat()]]}
    assert KnownEvents(saved, ended_after=START).to_json() == saved
    assert KnownEvents(saved, ended_after=end).to_json() == {"device": []}


async def test_long_events_are_cut_on_whole_seconds():
    start = START + datetime.timedelta(milliseconds=266)
    event = CameraEvent(device=NestDoorbellDevice(None, "device", "Cam"), start_time=start, duration=datetime.timedelta(seconds=150))
    clips = event.clips()
    assert [clip.start_time for clip in clips] == [start, START + datetime.timedelta(seconds=60), START + datetime.timedelta(seconds=120)]
    assert [clip.end_time for clip in clips] == [clip.start_time for clip in clips[1:]] + [event.end_time]


async def test_a_little_more_is_requested_than_the_clip_lasts():
    connection = MagicMock()
    camera = NestDoorbellDevice(connection, "device", "Cam")
    camera.download_camera_event(CameraEvent(device=camera, start_time=START, duration=datetime.timedelta(seconds=60)))
    params = connection.make_nest_get_request.call_args.kwargs["params"]
    assert params["end_time"] - params["start_time"] == 60_100
