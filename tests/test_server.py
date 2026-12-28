import datetime

import pytest

from gallery import library as library_module
from gallery.block_cache import BLOCK_SIZE
from gallery.server import IDENTITY_HEADER, create_app
from gallery.telegram_archive import ArchiveUnavailable, ClipDeleted
from tests.conftest import MINUTE_MS, VIDEO, make_clip

OWNER = {IDENTITY_HEADER: "Owner@github"}


@pytest.fixture
async def client(aiohttp_client, library, tmp_path):
    (tmp_path / "index.html").write_text("app")
    return await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path)), headers=OWNER)


@pytest.mark.parametrize("path", ["/", "/index.html", "/api/clips", "/api/clips/1/video", "/nothing"])
async def test_only_the_owner_gets_in(aiohttp_client, library, tmp_path, path):
    (tmp_path / "index.html").write_text("app")
    anyone = await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path)))
    assert (await anyone.get(path)).status == 403
    assert (await anyone.get(path, headers={IDENTITY_HEADER: "other@github"})).status == 403


async def test_paging_goes_both_ways_without_losing_clips_that_start_together(client, library):
    for i in range(1, 6):
        library.store.save(make_clip(i, started_at=i // 2))

    async def page(query):
        body = await (await client.get(f"/api/clips?limit=2&{query}")).json()
        return [clip["id"] for clip in body["clips"]], body["more"], body["clips"]

    ids, more, clips = await page("")
    assert (ids, more) == ([5, 4], True)
    ids, more, clips = await page(f"before={clips[-1]['cursor']}")
    assert (ids, more) == ([3, 2], True)
    assert (await page(f"before={clips[-1]['cursor']}"))[:2] == ([1], False)
    assert (await page(f"after={clips[0]['cursor']}"))[:2] == ([5, 4], False)
    assert (await page("after=0:1"))[:2] == ([3, 2], True)


async def test_days_follow_the_configured_timezone(client, library):
    late_evening_utc = datetime.datetime(2026, 12, 24, 23, 30, tzinfo=datetime.timezone.utc)
    start = int(late_evening_utc.timestamp() * 1000)
    library.store.save(make_clip(1, started_at=start - 60 * MINUTE_MS))
    library.store.save(make_clip(2, started_at=start))
    body = await (await client.get("/api/overview")).json()
    assert body["days"] == [{"date": "2026-12-25", "minutes": [30]}, {"date": "2026-12-24", "minutes": [23 * 60 + 30]}]
    on_the_24th = await (await client.get("/api/clips?day=2026-12-24")).json()
    assert [clip["id"] for clip in on_the_24th["clips"]] == [1]


@pytest.mark.parametrize("header, expected", [
    ("bytes=0-", VIDEO),
    ("bytes=5-9", VIDEO[5:10]),
    (f"bytes={BLOCK_SIZE - 2}-{BLOCK_SIZE + 1}", VIDEO[BLOCK_SIZE - 2:BLOCK_SIZE + 2]),
    ("bytes=-7", b"the end"),
])
async def test_ranges(client, library, archive, header, expected):
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    response = await client.get("/api/clips/1/video", headers={"Range": header})
    assert response.status == 206
    assert await response.read() == expected
    start = VIDEO.index(expected) if len(expected) > 10 else int(response.headers["Content-Range"][6:].split("-")[0])
    assert response.headers["Content-Range"] == f"bytes {start}-{start + len(expected) - 1}/{len(VIDEO)}"


async def test_the_whole_video_without_a_range(client, library, archive):
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    response = await client.get("/api/clips/1/video")
    assert (response.status, await response.read()) == (200, VIDEO)


async def test_a_range_past_the_end(client, library):
    library.store.save(make_clip(1))
    response = await client.get("/api/clips/1/video", headers={"Range": f"bytes={len(VIDEO)}-"})
    assert response.status == 416


async def test_a_missing_thumbnail_is_made_once_without_reading_the_whole_clip(client, library, archive, monkeypatch):
    video = bytes(BLOCK_SIZE) * 6 + b"index"
    seen = []
    monkeypatch.setattr(library_module, "make_thumbnail", lambda parts: seen.append(parts) or b"jpeg")
    library.store.save(make_clip(1, size=len(video)))
    archive.videos[1] = video
    for _ in range(2):
        response = await client.get("/api/clips/1/thumbnail")
        assert (response.status, await response.read()) == (200, b"jpeg")
    assert len(seen) == 1
    assert {start // BLOCK_SIZE: len(data) for start, data in seen[0].items()} == {
        0: BLOCK_SIZE, 1: BLOCK_SIZE, 5: BLOCK_SIZE, 6: 5}


async def test_a_thumbnail_that_cannot_be_made(client, library, archive, monkeypatch):
    monkeypatch.setattr(library_module, "make_thumbnail", lambda _parts: None)
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    assert (await client.get("/api/clips/1/thumbnail")).status == 404


@pytest.mark.parametrize("error, status", [(ArchiveUnavailable(), 503), (ClipDeleted(), 404), (OSError(), 502)])
@pytest.mark.parametrize("resource", ["video", "thumbnail"])
async def test_telegram_failures(client, library, archive, resource, error, status):
    async def fail(*_):
        raise error

    archive.read = fail
    library.store.save(make_clip(1))
    assert (await client.get(f"/api/clips/1/{resource}")).status == status
    assert (library.store.get(1) is None) == isinstance(error, ClipDeleted)


@pytest.mark.parametrize("path", ["/api/clips?before=x", "/api/clips?limit=x", "/api/clips?day=x"])
async def test_malformed_queries(client, path):
    assert (await client.get(path)).status == 400
