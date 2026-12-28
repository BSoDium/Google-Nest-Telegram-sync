import datetime
from contextlib import contextmanager
from itertools import groupby
from pathlib import Path
from typing import Optional

import pytz
from aiohttp import web

from gallery.block_cache import BLOCK_SIZE
from gallery.clip_store import Clip
from gallery.library import Library
from gallery.telegram_archive import ArchiveUnavailable, ClipDeleted
from tools import logger

IDENTITY_HEADER = "Tailscale-User-Login"
DEFAULT_PAGE = 40
MAX_PAGE = 200
PREFETCHED_BLOCKS = 3
IMMUTABLE = "private, max-age=31536000, immutable"
REVALIDATE = "no-cache"

LIBRARY = web.AppKey("library", Library)


def _identity_check(allowed_logins: frozenset[str]):
    @web.middleware
    async def check(request: web.Request, handler):
        login = request.headers.get(IDENTITY_HEADER, "")
        if login.lower() not in allowed_logins:
            logger.warning(f"Rejected a request without an allowed Tailscale identity: {login or 'none'}")
            raise web.HTTPForbidden(text="This app is only available to its owner, through Tailscale.")
        return await handler(request)
    return check


def _clip_json(clip: Clip) -> dict:
    return {
        "id": clip.message_id,
        "camera": clip.camera,
        "startedAt": clip.started_at,
        "durationMs": clip.duration_ms,
        "size": clip.size,
        "version": clip.version,
        "cursor": f"{clip.started_at}:{clip.message_id}",
    }


def _cursor(value: Optional[str]) -> Optional[tuple[int, int]]:
    if value is None:
        return None
    try:
        started_at, message_id = map(int, value.split(":"))
    except ValueError:
        raise web.HTTPBadRequest(text="malformed cursor")
    return started_at, message_id


async def list_clips(request: web.Request) -> web.Response:
    """A page of clips, newest first: `before` or `after` a cursor, or from the end of `day`."""
    store = request.app[LIBRARY].store
    query = request.query
    try:
        limit = min(max(int(query.get("limit", DEFAULT_PAGE)), 1), MAX_PAGE)
    except ValueError:
        raise web.HTTPBadRequest(text="malformed limit")
    after = _cursor(query.get("after"))
    if after:
        found = store.newer_than(after, limit + 1)
        clips = found[-limit:]
    else:
        before = _end_of_day(query["day"], request.app[LIBRARY].timezone) if "day" in query else _cursor(query.get("before"))
        found = store.older_than(before, limit + 1)
        clips = found[:limit]
    return web.json_response(
        {"clips": [_clip_json(clip) for clip in clips], "more": len(found) > limit},
        headers={"Cache-Control": REVALIDATE})


def _end_of_day(day: str, timezone: str) -> tuple[int, int]:
    try:
        next_day = datetime.datetime.strptime(day, "%Y-%m-%d") + datetime.timedelta(days=1)
    except (ValueError, OverflowError):
        raise web.HTTPBadRequest(text="malformed day")
    return int(pytz.timezone(timezone).localize(next_day).timestamp() * 1000), 0


async def overview(request: web.Request) -> web.Response:
    """Every day that has clips, with the minute of the day at which each one starts."""
    library = request.app[LIBRARY]
    timezone = pytz.timezone(library.timezone)
    times = (datetime.datetime.fromtimestamp(ms / 1000, timezone) for ms in library.store.start_times())
    days = [
        {"date": day.isoformat(), "minutes": [time.hour * 60 + time.minute for time in group]}
        for day, group in groupby(times, key=lambda time: time.date())
    ]
    return web.json_response(
        {"timezone": library.timezone, "archiveConnected": library.archive_connected, "days": days},
        headers={"Cache-Control": REVALIDATE})


def _requested_clip(request: web.Request) -> Clip:
    clip = request.app[LIBRARY].store.get(int(request.match_info["id"]))
    if clip is None:
        raise web.HTTPNotFound(text="no such clip")
    return clip


@contextmanager
def _telegram_errors(library: Library, clip: Clip):
    """Answers with the status that fits when a clip can't be read back."""
    try:
        yield
    except ClipDeleted:
        library.forget(clip.message_id)
        raise web.HTTPNotFound(text="deleted from Telegram")
    except ArchiveUnavailable:
        raise web.HTTPServiceUnavailable(text="Telegram is not connected")
    except Exception as error:
        logger.warning(f"Could not read message {clip.message_id} from Telegram: {error!r}")
        raise web.HTTPBadGateway(text="Telegram did not return the clip")


async def thumbnail(request: web.Request) -> web.StreamResponse:
    clip = _requested_clip(request)
    library = request.app[LIBRARY]
    path = library.thumbnail_path(clip.message_id)
    if not path.exists():
        with _telegram_errors(library, clip):
            path = await library.thumbnail(clip)
    if path is None:
        raise web.HTTPNotFound(text="no thumbnail")
    return web.FileResponse(path, headers={"Cache-Control": IMMUTABLE})


async def video(request: web.Request) -> web.StreamResponse:
    clip = _requested_clip(request)
    library = request.app[LIBRARY]
    start, stop = _byte_range(request, clip.size)
    # Read before answering, so that a failure still gets a proper status.
    with _telegram_errors(library, clip):
        block = await library.cache.read(clip, start // BLOCK_SIZE)

    partial = "Range" in request.headers
    response = web.StreamResponse(status=206 if partial else 200, headers={
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Cache-Control": IMMUTABLE,
        **({"Content-Range": f"bytes {start}-{stop - 1}/{clip.size}"} if partial else {}),
    })
    response.content_length = stop - start
    await response.prepare(request)
    if request.method == "HEAD":
        return response

    try:
        await _send(response, library, clip, start, stop, block)
    except ConnectionResetError:
        logger.debug(f"The viewer left while message {clip.message_id} was playing")
    return response


async def _send(response: web.StreamResponse, library: Library, clip: Clip, start: int, stop: int, block: bytes) -> None:
    position = start
    while True:
        index = position // BLOCK_SIZE
        for ahead in range(1, PREFETCHED_BLOCKS + 1):
            if (index + ahead) * BLOCK_SIZE < stop:
                library.cache.prefetch(clip, index + ahead)
        offset = position - index * BLOCK_SIZE
        data = block[offset:offset + stop - position]
        await response.write(data)
        position += len(data)
        if position >= stop:
            break
        block = await library.cache.read(clip, position // BLOCK_SIZE)
    await response.write_eof()


def _byte_range(request: web.Request, size: int) -> tuple[int, int]:
    unsatisfiable = web.HTTPRequestRangeNotSatisfiable(headers={"Content-Range": f"bytes */{size}"})
    try:
        requested = request.http_range
    except ValueError:
        raise unsatisfiable
    start, stop, _ = requested.indices(size)
    if start >= stop:
        raise unsatisfiable
    return start, stop


def create_app(library: Library, allowed_logins: list[str], web_dir: str) -> web.Application:
    app = web.Application(middlewares=[_identity_check(frozenset(login.lower() for login in allowed_logins))])
    app[LIBRARY] = library
    app.add_routes([
        web.get("/api/clips", list_clips),
        web.get("/api/overview", overview),
        web.get(r"/api/clips/{id:\d{1,15}}/thumbnail", thumbnail),
        web.get(r"/api/clips/{id:\d{1,15}}/video", video),
    ])
    root = Path(web_dir)
    if (root / "index.html").exists():
        async def index(_request: web.Request) -> web.FileResponse:
            return web.FileResponse(root / "index.html", headers={"Cache-Control": REVALIDATE})
        app.router.add_get("/", index)
        app.router.add_static("/", root)
    else:
        logger.warning(f"No web app found in {root}: only the API is available")
    return app
