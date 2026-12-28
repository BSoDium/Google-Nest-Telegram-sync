import asyncio
import json
import shutil
import subprocess
import time

import pytest

from gallery.block_cache import BLOCK_SIZE
from gallery.compression import compress
from gallery.identity import signed_in_user
from gallery.server import IDENTITY_HEADER, create_app
from gallery.settings import InvalidSetting, Settings, SettingsStore
from tests.conftest import VIDEO, make_clip

OWNER = {IDENTITY_HEADER: "Owner@github"}
DAY_MS = 24 * 60 * 60 * 1000


@pytest.fixture
async def client(aiohttp_client, library, tmp_path):
    return await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path)), headers=OWNER)


def add_clips(library, archive, ages_in_days):
    now = int(time.time() * 1000)
    for message_id, age in enumerate(ages_in_days, start=1):
        library.store.save(make_clip(message_id, started_at=now - age * DAY_MS))
        archive.listed[message_id] = object()


async def settled(library):
    for _ in range(50):
        await asyncio.sleep(0)
    async with library._expiring:
        pass


def test_settings_survive_a_restart_and_only_store_what_was_changed(tmp_path):
    path = str(tmp_path / "settings.json")
    SettingsStore(path, Settings(cache_gb=5)).change(quality="720p", keep_days=30)
    assert SettingsStore(path, Settings(cache_gb=8)).current == Settings(30, "720p", 8)


@pytest.mark.parametrize("content", ["{", "[]", '{"unknown": 1}', '{"keep_days": 0}'])
def test_unreadable_settings_never_delete_clips(tmp_path, content):
    path = tmp_path / "settings.json"
    path.write_text(content)
    assert SettingsStore(str(path), Settings()).current == Settings()


@pytest.mark.parametrize("values", [
    {"keep_days": 0}, {"keep_days": -1}, {"keep_days": True}, {"keep_days": 1.5}, {"quality": "4k"},
    {"cache_gb": 0}, {"cache_gb": "5"}, {"cache_gb": float("nan")}])
def test_invalid_settings(values):
    with pytest.raises(InvalidSetting):
        Settings(**values)


async def test_a_shorter_age_deletes_only_after_confirming_how_many(client, library, archive):
    add_clips(library, archive, [1, 5, 10, 20])
    refused = await client.patch("/api/settings", json={"keepDays": 7})
    assert (refused.status, await refused.json()) == (409, {"deletes": 2})
    assert (await client.patch("/api/settings", json={"keepDays": 7, "confirmedDeletes": 1})).status == 409
    await settled(library)
    assert (archive.deleted, library.settings.current.keep_days) == ([], None)

    accepted = await client.patch("/api/settings", json={"keepDays": 7, "confirmedDeletes": 2})
    assert (accepted.status, (await accepted.json())["keepDays"]) == (200, 7)
    await settled(library)
    assert sorted(archive.deleted) == [3, 4]
    assert library.store.message_ids() == {1, 2}


async def test_keeping_forever_deletes_nothing(client, library, archive):
    add_clips(library, archive, [4000])
    library.settings.change(keep_days=30)
    assert (await client.patch("/api/settings", json={"keepDays": None})).status == 200
    assert await library.expire() == 0
    assert archive.deleted == []


async def test_a_clip_that_telegram_kept_stays_in_the_timeline(library, archive):
    add_clips(library, archive, [10, 10])
    archive.undeletable = {1}
    library.settings.change(keep_days=7)
    assert await library.expire() == 1
    assert library.store.message_ids() == {1}


async def test_expiry_cannot_be_set_without_telegram(client, library, archive):
    archive.connected = False
    assert (await client.patch("/api/settings", json={"keepDays": 7})).status == 503


@pytest.mark.parametrize("body", ["{", "[]", '{"keepDays": "x"}', '{"nope": 1}', '{"keepDays": 7, "confirmedDeletes": "9"}'])
async def test_bad_changes_change_nothing(client, library, body):
    assert (await client.patch("/api/settings", data=body)).status == 400
    assert library.settings.current == Settings()


async def test_other_sites_cannot_change_anything(client, library):
    elsewhere = {"Sec-Fetch-Site": "cross-site"}
    assert (await client.patch("/api/settings", json={"quality": "720p"}, headers=elsewhere)).status == 403
    assert (await client.delete("/api/cache", headers=elsewhere)).status == 403
    assert library.settings.current == Settings()


async def test_cache_size_applies_at_once_and_the_cache_can_be_cleared(client, library):
    for i in (1, 2):
        library.cache.add_clip(make_clip(i), VIDEO)
    limit = 3 * BLOCK_SIZE / 1024 ** 3
    body = await (await client.patch("/api/settings", json={"cacheGb": limit})).json()
    assert (body["cacheBytes"], body["telegramKeepDays"]) == (len(VIDEO), 93)
    assert (await (await client.delete("/api/cache")).json())["cacheBytes"] == 0


async def test_me(client, library):
    library.store.save(make_clip(1))
    body = await (await client.get("/api/me")).json()
    assert (body["user"]["login"], body["clips"], body["clipBytes"], body["lastSyncAt"]) == ("Owner@github", 1, len(VIDEO), None)


def test_the_identity_sent_by_tailscale():
    assert signed_in_user({
        IDENTITY_HEADER: "elodie@github", "Tailscale-User-Name": "=?utf-8?q?=C3=89lodie_D?=",
        "Tailscale-User-Profile-Pic": "https://example.com/a.png", "X-Forwarded-Host": "clips.some-net.ts.net",
    }) == {"login": "elodie@github", "name": "Élodie D", "pictureUrl": "https://example.com/a.png", "tailnet": "some-net.ts.net"}
    assert signed_in_user({IDENTITY_HEADER: "a@b", "Tailscale-User-Profile-Pic": "javascript:x", "X-Forwarded-Host": "localhost"}) == {
        "login": "a@b", "name": "a@b", "pictureUrl": None, "tailnet": None}


def test_a_video_that_cannot_be_compressed_is_kept():
    assert compress(b"not a video", "720p") == b"not a video"


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_compressing(tmp_path):
    source = tmp_path / "source.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:d=1", "-f", "lavfi", "-i", "sine=d=1",
                    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "5", source], check=True)
    video = source.read_bytes()
    assert compress(video, "original") is video
    smaller = compress(video, "720p")
    assert len(smaller) < len(video)
    source.write_bytes(smaller)
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,height", "-of", "csv=p=0", source],
                             capture_output=True, text=True, check=True).stdout.split()
    assert streams == ["h264,720", "aac"]
