import datetime
from unittest.mock import AsyncMock, MagicMock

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
