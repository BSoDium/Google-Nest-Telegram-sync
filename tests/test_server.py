import asyncio
import datetime
import logging
import socket
import struct

import pytest
from aiohttp import ClientPayloadError, web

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


@pytest.mark.parametrize("path", ["/api/me", "/api/clips", "/api/clips/1/video", "/api/clips/1/thumbnail"])
@pytest.mark.parametrize("site", ["cross-site", "same-site"])
async def test_other_sites_cannot_use_the_api(client, library, archive, path, site):
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    for destination in ("video", "image", "empty", "iframe", "document"):
        response = await client.get(path, headers={
            "Sec-Fetch-Site": site, "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": destination})
        assert response.status == 403


async def test_other_sites_can_link_to_the_app_but_not_show_it(client):
    # "empty" is what a link becomes when the service worker passes it on.
    for destination in ("document", "empty"):
        linked = await client.get("/", headers={
            "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": destination})
        assert linked.status == 200
    assert "frame-ancestors 'none'" in linked.headers["Content-Security-Policy"]
    framed = await client.get("/", headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe"})
    assert framed.status == 403


async def test_every_answer_is_closed_to_other_sites(client, library, archive):
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    for path in ("/", "/api/me", "/api/clips/1/video", "/nothing"):
        assert (await client.get(path)).headers["Cross-Origin-Resource-Policy"] == "same-origin"


async def test_a_cursor_too_large_for_the_index_is_refused(client):
    assert (await client.get(f"/api/clips?before={2 ** 63}:1")).status == 400


async def test_paging_goes_both_ways_without_losing_clips_that_start_together(client, library):
    for i in range(1, 6):
        library.store.save(make_clip(i, started_at=i // 2 * 60 * MINUTE_MS, camera=f"Camera {i}"))

    async def page(query):
        body = await (await client.get(f"/api/clips?limit=2&{query}")).json()
        return [clip["id"] for clip in body["clips"]], body["more"], body["clips"]

    ids, more, clips = await page("")
    assert (ids, more) == ([5, 4], True)
    assert (clips[0]["width"], clips[0]["height"]) == (1920, 1080)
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
    assert body["days"] == [{"date": "2026-12-25", "minutes": [30], "visits": [30]}, {"date": "2026-12-24", "minutes": [23 * 60 + 30], "visits": [23 * 60 + 30]}]
    on_the_24th = await (await client.get("/api/clips?day=2026-12-24")).json()
    assert [clip["id"] for clip in on_the_24th["clips"]] == [1]


async def test_clips_less_than_two_minutes_apart_are_one_visit(client, library):
    start = int(datetime.datetime(2026, 12, 24, 12, tzinfo=datetime.timezone.utc).timestamp() * 1000)
    seconds = [(1, 0, 60), (2, 60, 30), (3, 209, 60), (4, 389, 60)]
    for clip_id, at, length in seconds:
        library.store.save(make_clip(clip_id, started_at=start + at * 1000, duration_ms=length * 1000))
    library.store.save(make_clip(5, started_at=start + 65_000, camera="Garden"))
    # A page doesn't end in the middle of a visit.
    for limit, expected in [(1, {4: 4}), (2, {4: 4, 3: 1, 5: 5, 2: 1, 1: 1})]:
        body = await (await client.get(f"/api/clips?limit={limit}")).json()
        assert {clip["id"]: clip["visit"] for clip in body["clips"]} == expected
        assert body["more"] == (limit == 1)
    [day] = (await (await client.get("/api/overview")).json())["days"]
    assert len(day["minutes"]) == 5 and len(day["visits"]) == 3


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


async def test_leaving_mid_download_is_not_an_error(library, archive, caplog, tmp_path):
    (tmp_path / "index.html").write_text("app")
    video = bytes(BLOCK_SIZE) * 40
    library.store.save(make_clip(1, size=len(video)))
    archive.videos[1] = video
    caplog.set_level(logging.DEBUG, "tools")
    # The real runner: aiohttp's test server cancels the requests of clients that leave, which hides the error.
    runner = web.AppRunner(create_app(library, ["owner@github"], str(tmp_path)), access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        reader, writer = await asyncio.open_connection(*runner.addresses[0], limit=1024)
        writer.write(f"GET /api/clips/1/video HTTP/1.1\r\nHost: clips\r\n{IDENTITY_HEADER}: Owner@github\r\n\r\n".encode())
        await reader.readuntil(b"\r\n\r\n")
        blocks = -1
        while blocks != len(archive.reads):  # until the server waits for the client to take more
            blocks = len(archive.reads)
            await asyncio.sleep(0.2)
        assert blocks < 40
        # Closing without lingering resets the connection.
        writer.get_extra_info("socket").setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
        writer.transport.abort()
        await asyncio.sleep(0.2)
    finally:
        await runner.cleanup()
    assert [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING] == []
    assert "The viewer left while message 1 was playing" in caplog.messages


@pytest.mark.parametrize("error", [ConnectionError, ConnectionResetError])
async def test_losing_telegram_mid_download_is_still_an_error(client, library, archive, caplog, monkeypatch, error):
    library.store.save(make_clip(1))
    archive.videos[1] = VIDEO
    read = archive.read

    async def read_only_the_start(clip, offset, length):
        if offset:
            raise error("Telegram went away")
        return await read(clip, offset, length)

    monkeypatch.setattr(library.cache, "_fetch", read_only_the_start)
    response = await client.get("/api/clips/1/video")
    with pytest.raises(ClientPayloadError):
        await asyncio.wait_for(response.read(), 5)
    assert any(r.exc_info and "Telegram went away" in str(r.exc_info[1]) for r in caplog.records)


async def test_deleting_a_clip(client, library, archive):
    library.store.save(make_clip(1))
    archive.listed[1] = object()
    assert (await (await client.get("/api/overview")).json())["lastDeletedAt"] is None
    assert (await client.delete("/api/clips/1")).status == 204
    assert archive.deleted == [1]
    assert (await client.get("/api/clips/1/video")).status == 404
    assert (await (await client.get("/api/overview")).json())["lastDeletedAt"] > 0
    assert (await client.delete("/api/clips/1")).status == 204
    assert (await client.delete("/api/device-cache")).headers["Clear-Site-Data"] == '"cache"'


@pytest.mark.parametrize("error, status", [(ArchiveUnavailable(), 409), (OSError(), 424), (None, 424)])
async def test_a_clip_that_could_not_be_deleted_stays(client, library, archive, error, status):
    async def fail(_ids):
        if error:
            raise error

    archive.delete = fail
    archive.listed[1] = object()
    library.store.save(make_clip(1))
    assert (await client.delete("/api/clips/1")).status == status
    assert library.store.get(1)


async def test_several_clips_are_deleted_at_once_except_those_that_telegram_keeps(client, library, archive):
    for i in (1, 2, 3, 4):
        library.store.save(make_clip(i))
        archive.listed[i] = object()
    archive.undeletable = {2}
    answer = await client.post("/api/clips/delete", json={"ids": [1, 2, 3, 3, 99]})
    assert (answer.status, await answer.json()) == (200, {"kept": [2]})
    assert (archive.deleted, library.store.message_ids()) == ([1, 2, 3], {2, 4})


@pytest.mark.parametrize("body", [{}, [], {"ids": 1}, {"ids": ["1"]}, {"ids": [True]}, {"ids": [2 ** 63]}, {"ids": list(range(1, 102))}])
async def test_an_unclear_deletion_deletes_nothing(client, library, archive, body):
    library.store.save(make_clip(1))
    assert (await client.post("/api/clips/delete", json=body)).status == 400
    assert library.store.get(1) and not archive.deleted


async def test_several_clips_stay_without_telegram(client, library, archive):
    async def fail(_ids):
        raise ArchiveUnavailable()

    archive.delete = fail
    library.store.save(make_clip(1))
    assert (await client.post("/api/clips/delete", json={"ids": [1]})).status == 409
    assert library.store.get(1)


async def test_other_sites_cannot_delete(client, library):
    library.store.save(make_clip(1))
    assert (await client.delete("/api/clips/1", headers={"Sec-Fetch-Site": "cross-site"})).status == 403
    assert library.store.get(1)


async def test_bookmarks(client, library):
    for i in (1, 2):
        library.store.save(make_clip(i, started_at=i))

    async def marks(method, path):
        body = await (await client.request(method, path)).json()
        return [(clip["id"], clip["bookmarks"]) for clip in body["clips"]]

    await marks("PUT", "/api/clips/1/bookmarks/4000")
    await marks("PUT", "/api/clips/1/bookmarks/1500")
    assert await marks("PUT", "/api/clips/2/bookmarks/0") == [(2, [0]), (1, [1500, 4000])]
    assert await marks("DELETE", "/api/clips/2/bookmarks/0") == [(1, [1500, 4000])]
    # A longer version of the event keeps them.
    library.store.save(make_clip(1, started_at=1, size=5))
    assert await marks("GET", "/api/bookmarks") == [(1, [1500, 4000])]
    assert (await client.put("/api/clips/1/bookmarks/90000")).status == 400
    assert (await client.put("/api/clips/3/bookmarks/0")).status == 404


async def test_a_bookmark_can_have_a_name(client, library):
    library.store.save(make_clip(1, started_at=1))

    async def labels(**body):
        answer = await (await client.put("/api/clips/1/bookmarks/1500", **body)).json()
        return answer["clips"][0]["labels"]

    assert await labels() == {}
    assert await labels(json={"label": "  The cat\n jumps "}) == {"1500": "The cat jumps"}
    # Marking it once more is not renaming it.
    assert await labels() == {"1500": "The cat jumps"}
    assert await labels(json={"label": ""}) == {}
    for body in ({"label": "x" * 61}, {"label": 5}, {}, []):
        assert (await client.put("/api/clips/1/bookmarks/1500", json=body)).status == 400
