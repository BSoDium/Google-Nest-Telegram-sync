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
    clip = library.store.get(9)
    assert (clip.duration_ms, clip.size) == (30_000, 30)
    assert await library.cache.read(clip, 0) == b"v" * 30
