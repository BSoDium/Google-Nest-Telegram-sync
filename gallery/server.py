import asyncio
import datetime
import shutil
from contextlib import contextmanager
from dataclasses import replace
from itertools import groupby
from pathlib import Path
from typing import Awaitable, Callable, Optional

import pytz
from aiohttp import web

from gallery.block_cache import BLOCK_SIZE
from gallery.camera_switch import CameraOffline, CameraSwitch, SwitchFailed
from gallery.clip_store import Clip
from gallery.identity import IDENTITY_HEADER, signed_in_user
from gallery.home_live_view import HomeLiveView
from gallery.library import DELETE_BATCH, Library, NotDeleted
from gallery.live_view import AccessExpired, CameraUnavailable, LiveView, LiveViewFailed
from gallery.settings import InvalidSetting
from gallery.telegram_archive import ArchiveUnavailable, ClipDeleted
from tools import logger

DEFAULT_PAGE = 40
MAX_PAGE = 200
# In clips. A page that ends in an even longer visit cuts it in two.
LONGEST_VISIT = 500
PREFETCHED_BLOCKS = 3
# Not longer, so that a deleted clip doesn't stay on the devices that played it.
IMMUTABLE = "private, max-age=604800, immutable"
REVALIDATE = "no-cache"
TELEGRAM_ANSWER_SECONDS = 5
MAX_CURSOR = 2 ** 63 - 1
# The length of a video is not exactly that of its event.
BOOKMARK_SLACK_MS = 5000
MAX_LABEL_LENGTH = 60
SECURITY_HEADERS = {
    "Content-Security-Policy": "; ".join((
        "default-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        # The profile picture is on the identity provider's server.
        "img-src 'self' https: data: blob:",
        "media-src 'self' blob:",
        "font-src 'self' data:",
        # Asked to tell a missing internet connection from a missing tailnet.
        "connect-src 'self' https://controlplane.tailscale.com",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    )),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}
SETTING_NAMES = {"keepDays": "keep_days", "quality": "quality", "cacheGb": "cache_gb"}

LIBRARY = web.AppKey("library", Library)
BACKGROUND = web.AppKey("background", set)
AnyLiveView = LiveView | HomeLiveView
LIVE = web.AppKey("live", AnyLiveView)
SWITCH = web.AppKey("switch", CameraSwitch)


def _may_come_from_its_site(request: web.Request) -> bool:
    """The identity comes from the network, not from a cookie, so another site open in the owner's browser
    could otherwise use the app in the owner's name. Such a site may only link to it."""
    site = request.headers.get("Sec-Fetch-Site", "same-origin")
    if site == "same-origin":
        return True
    if request.method not in ("GET", "HEAD"):
        return False
    # "none": the owner opened the address themselves.
    if site == "none":
        return True
    # A link that goes through the app's service worker loses its "document" on the way.
    is_link = (request.headers.get("Sec-Fetch-Mode") == "navigate"
               and request.headers.get("Sec-Fetch-Dest") in ("document", "empty"))
    return is_link and not request.path.startswith("/api/")


async def _add_security_headers(_request: web.Request, response: web.StreamResponse) -> None:
    response.headers.update(SECURITY_HEADERS)


def _identity_check(allowed_logins: frozenset[str]):
    @web.middleware
    async def check(request: web.Request, handler):
        login = request.headers.get(IDENTITY_HEADER, "")
        if login.lower() not in allowed_logins:
            logger.warning(f"Rejected a request without an allowed Tailscale identity: {login or 'none'}")
            raise web.HTTPForbidden(text="This app is only available to its owner, through Tailscale.")
        if not _may_come_from_its_site(request):
            raise web.HTTPForbidden(text="This request came from another site.")
        return await handler(request)
    return check


def _clip_json(clip: Clip, visits: dict[int, int]) -> dict:
    return {
        "id": clip.message_id,
        "visit": visits.get(clip.message_id, clip.message_id),
        "camera": clip.camera,
        "startedAt": clip.started_at,
        "durationMs": clip.duration_ms,
        "size": clip.size,
        "width": clip.width,
        "height": clip.height,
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
    if max(abs(started_at), abs(message_id)) > MAX_CURSOR:
        raise web.HTTPBadRequest(text="malformed cursor")
    return started_at, message_id


def _up_to_a_visit(clips: list[Clip], limit: int, visits: dict[int, int]) -> list[Clip]:
    """The first `limit` clips, and what is left of the visits that would be cut in two there."""
    begun: set[int] = set()
    for index, clip in enumerate(clips):
        if index >= limit and not begun:
            return clips[:index]
        begun.add(visits[clip.message_id])
        begun.discard(clip.message_id)
    return clips[:limit] if begun else clips


async def list_clips(request: web.Request) -> web.Response:
    """A page of clips, newest first: `before` or `after` a cursor, or from the end of `day`. It ends where a visit starts."""
    store = request.app[LIBRARY].store
    query = request.query
    try:
        limit = min(max(int(query.get("limit", DEFAULT_PAGE)), 1), MAX_PAGE)
    except ValueError:
        raise web.HTTPBadRequest(text="malformed limit")
    visits = store.visits()
    after = _cursor(query.get("after"))
    if after:
        found = store.newer_than(after, limit + 1)
        clips = found[-limit:]
    else:
        before = _end_of_day(query["day"], request.app[LIBRARY].timezone) if "day" in query else _cursor(query.get("before"))
        found = store.older_than(before, limit + LONGEST_VISIT)
        clips = _up_to_a_visit(found, limit, visits)
    return web.json_response(
        {"clips": [_clip_json(clip, visits) for clip in clips], "more": len(found) > len(clips)},
        headers={"Cache-Control": REVALIDATE})


def _end_of_day(day: str, timezone: str) -> tuple[int, int]:
    try:
        next_day = datetime.datetime.strptime(day, "%Y-%m-%d") + datetime.timedelta(days=1)
    except (ValueError, OverflowError):
        raise web.HTTPBadRequest(text="malformed day")
    return int(pytz.timezone(timezone).localize(next_day).timestamp() * 1000), 0


async def overview(request: web.Request) -> web.Response:
    """Every day that has clips, with the minutes of the day at which clips and visits start, and when each camera was on."""
    library = request.app[LIBRARY]
    timezone = pytz.timezone(library.timezone)
    visits = library.store.visits()
    clips = ((clip_id, datetime.datetime.fromtimestamp(ms / 1000, timezone)) for clip_id, ms in library.store.start_times())
    days = []
    for day, group in groupby(clips, key=lambda clip: clip[1].date()):
        starts = [(time.hour * 60 + time.minute, visits[clip_id] == clip_id) for clip_id, time in group]
        days.append({"date": day.isoformat(), "minutes": [minute for minute, _ in starts],
                     "visits": [minute for minute, is_first in starts if is_first]})
    return web.json_response(
        {"timezone": library.timezone, "archiveConnected": library.archive_connected, "days": days,
         "cameras": library.watch.by_day(timezone), "lastDeletedAt": library.store.last_deleted_at()},
        headers={"Cache-Control": REVALIDATE})


def _requested_clip(request: web.Request) -> Clip:
    clip = request.app[LIBRARY].store.get(int(request.match_info["id"]))
    if clip is None:
        raise web.HTTPNotFound(text="no such clip")
    return clip


@contextmanager
def _deletion_errors():
    """Never a 502, 503 or 504: those are how the app recognises that this server itself is down."""
    try:
        yield
    except ArchiveUnavailable:
        raise web.HTTPConflict(text="Telegram is not connected")
    except Exception as error:
        logger.warning(f"Could not delete from Telegram: {error!r}")
        raise web.HTTPFailedDependency(text="Telegram did not delete it")


async def delete_clip(request: web.Request) -> web.Response:
    library = request.app[LIBRARY]
    clip = library.store.get(int(request.match_info["id"]))
    # Already gone is as good as deleted.
    if clip:
        with _deletion_errors():
            await library.delete(clip)
    return web.Response(status=204)


async def delete_clips(request: web.Request) -> web.Response:
    """Answers with the ones that Telegram kept."""
    library = request.app[LIBRARY]
    try:
        ids = (await request.json())["ids"]
        valid = isinstance(ids, list) and len(ids) <= DELETE_BATCH and all(type(i) is int and 0 < i < 2 ** 63 for i in ids)
    except (ValueError, KeyError, TypeError):
        valid = False
    if not valid:
        raise web.HTTPBadRequest(text="the clips to delete could not be read")
    # Already gone is as good as deleted.
    clips = [clip for clip in map(library.store.get, dict.fromkeys(ids)) if clip]
    kept: set[int] = set()
    if clips:
        with _deletion_errors():
            kept = await library.delete_all(clips)
    return web.json_response({"kept": sorted(kept)}, headers={"Cache-Control": "no-store"})


async def forget_footage(_request: web.Request) -> web.Response:
    """Has the browser that asks drop the videos and pictures it keeps, as one of them was deleted."""
    return web.Response(status=204, headers={"Clear-Site-Data": '"cache"', "Cache-Control": "no-store"})


def _bookmarks_json(library: Library) -> web.Response:
    visits = library.store.visits()
    return web.json_response(
        {"clips": [{**_clip_json(clip, visits), "bookmarks": list(labels),
                    "labels": {position: label for position, label in labels.items() if label}}
                   for clip, labels in library.store.bookmarks()]},
        headers={"Cache-Control": REVALIDATE})


async def list_bookmarks(request: web.Request) -> web.Response:
    return _bookmarks_json(request.app[LIBRARY])


async def _bookmark_label(request: web.Request) -> Optional[str]:
    if not request.can_read_body:
        return None
    try:
        label = " ".join((await request.json())["label"].split())
    except (ValueError, KeyError, AttributeError, TypeError):
        raise web.HTTPBadRequest(text="the label could not be read")
    if len(label) > MAX_LABEL_LENGTH:
        raise web.HTTPBadRequest(text="the label is too long")
    return label


async def add_bookmark(request: web.Request) -> web.Response:
    """Also names one, with a `label` in the body."""
    clip = _requested_clip(request)
    position = int(request.match_info["position"])
    if position > clip.duration_ms + BOOKMARK_SLACK_MS:
        raise web.HTTPBadRequest(text="after the end of the clip")
    label = await _bookmark_label(request)
    library = request.app[LIBRARY]
    library.store.add_bookmark(clip.message_id, position, label)
    return _bookmarks_json(library)


async def remove_bookmark(request: web.Request) -> web.Response:
    library = request.app[LIBRARY]
    library.store.remove_bookmark(int(request.match_info["id"]), int(request.match_info["position"]))
    return _bookmarks_json(library)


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
    try:
        with _viewer_connection():
            await response.prepare(request)
        if request.method != "HEAD":
            await _send(response, library, clip, start, stop, block)
    except _ViewerLeft:
        logger.debug(f"The viewer left while message {clip.message_id} was playing")
    return response


async def visit_video(request: web.Request) -> web.StreamResponse:
    """All clips of a visit as one video. Answers once that is made, which a HEAD request can wait for."""
    library = request.app[LIBRARY]
    clips = library.store.visit(int(request.match_info["id"]))
    if not clips:
        raise web.HTTPNotFound(text="no such clip")
    try:
        path = await library.joined(clips)
    except ArchiveUnavailable:
        raise web.HTTPConflict(text="Telegram is not connected")
    except Exception as error:
        logger.warning(f"Could not join the clips of the visit that starts with message {clips[0].message_id}: {error!r}")
        raise web.HTTPFailedDependency(text="the clips could not be joined")
    return web.FileResponse(path, headers={"Cache-Control": "no-store"})


class _ViewerLeft(Exception):
    """The browser closed the connection before the end of its video."""


@contextmanager
def _viewer_connection():
    """Goes around writes to the viewer only: losing Telegram raises a ConnectionError too, and has to be reported."""
    try:
        yield
    except ConnectionError as error:
        raise _ViewerLeft from error


async def _send(response: web.StreamResponse, library: Library, clip: Clip, start: int, stop: int, block: bytes) -> None:
    position = start
    while True:
        index = position // BLOCK_SIZE
        for ahead in range(1, PREFETCHED_BLOCKS + 1):
            if (index + ahead) * BLOCK_SIZE < stop:
                library.cache.prefetch(clip, index + ahead)
        offset = position - index * BLOCK_SIZE
        data = block[offset:offset + stop - position]
        with _viewer_connection():
            await response.write(data)
        position += len(data)
        if position >= stop:
            break
        block = await library.cache.read(clip, position // BLOCK_SIZE)
    with _viewer_connection():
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


async def me(request: web.Request) -> web.Response:
    library = request.app[LIBRARY]
    clips, size = library.store.totals()
    return web.json_response({
        "user": signed_in_user(request.headers),
        "archiveConnected": library.archive_connected,
        "lastSyncAt": int(library.last_sync.timestamp() * 1000) if library.last_sync else None,
        "clips": clips,
        "clipBytes": size,
    }, headers={"Cache-Control": "no-store"})


async def _settings_json(library: Library) -> dict:
    current = library.settings.current
    try:
        telegram_keep_days = await asyncio.wait_for(library.telegram_keep_days(), TELEGRAM_ANSWER_SECONDS)
    except Exception as error:
        logger.warning(f"Could not read the channel's auto-delete timer: {error!r}")
        telegram_keep_days = None
    return {
        **{name: getattr(current, field) for name, field in SETTING_NAMES.items()},
        "telegramKeepDays": telegram_keep_days,
        "canExpire": library.archive_connected,
        "cacheBytes": library.cache.size,
        "diskFreeBytes": shutil.disk_usage(library.data_dir).free,
    }


async def read_settings(request: web.Request) -> web.Response:
    return web.json_response(await _settings_json(request.app[LIBRARY]), headers={"Cache-Control": "no-store"})


async def change_settings(request: web.Request) -> web.Response:
    """Answers 409 with a count when the change would delete clips, until `confirmedDeletes` covers that many."""
    library = request.app[LIBRARY]
    try:
        body = await request.json()
        confirmed = body.pop("confirmedDeletes", 0)
        changes = {SETTING_NAMES[name]: value for name, value in body.items()}
        # Checks the values before anything depends on them.
        wanted = replace(library.settings.current, **changes)
        if not isinstance(confirmed, int):
            raise TypeError("confirmedDeletes")
    except InvalidSetting as error:
        raise web.HTTPBadRequest(text=str(error))
    except (ValueError, KeyError, AttributeError, TypeError):
        raise web.HTTPBadRequest(text="Those settings could not be read.")

    if "keep_days" in changes:
        if not library.archive_connected:
            raise web.HTTPServiceUnavailable(text="Telegram is not connected")
        deletes = len(library.expired(wanted.keep_days))
        if deletes > confirmed:
            return web.json_response({"deletes": deletes}, status=409)

    library.settings.change(**changes)
    library.cache.set_limit(wanted.cache_bytes)
    if "keep_days" in changes:
        _run_in_background(request.app, library.expire())
    return web.json_response(await _settings_json(library))


async def clear_cache(request: web.Request) -> web.Response:
    library = request.app[LIBRARY]
    library.cache.clear()
    return web.json_response(await _settings_json(library))


def _live_error(status: int, reason: str) -> web.Response:
    """Never a 502, 503 or 504: those are how the app recognises that this server itself is down."""
    return web.json_response({"reason": reason}, status=status, headers={"Cache-Control": "no-store"})


def _live_view(act: Callable[..., Awaitable[dict]], **fields: type):
    """Hands `act` these fields of the request, and names what went wrong for the app to explain."""
    async def handler(request: web.Request) -> web.Response:
        live = request.app.get(LIVE)
        if live is None:
            return _live_error(409, "not-set-up")
        try:
            body = await request.json()
            values = [body[field] for field in fields]
        except (ValueError, KeyError, TypeError):
            values = []
        if not values or not all(isinstance(value, kind) for value, kind in zip(values, fields.values())):
            raise web.HTTPBadRequest(text=f"{' or '.join(fields)} is missing")
        try:
            return web.json_response(await act(live, *values), headers={"Cache-Control": "no-store"})
        except CameraUnavailable:
            return _live_error(409, "camera-unavailable")
        except AccessExpired as error:
            logger.warning(f"The live view needs access to the camera again: {error}")
            return _live_error(409, "access-expired")
        except LiveViewFailed as error:
            logger.warning(f"The live view failed: {error}")
            return _live_error(424, "failed")
    return handler


async def read_camera(request: web.Request) -> web.Response:
    """Whether the camera is on, and whether that can be changed here. `state` is null if it isn't known."""
    switch = request.app.get(SWITCH)
    state = None
    if switch:
        try:
            state = await switch.state()
        except Exception as error:
            logger.warning(f"Could not read whether the camera is on: {error!r}")
    return web.json_response({"state": state, "canSwitch": switch is not None}, headers={"Cache-Control": "no-store"})


async def switch_camera(request: web.Request) -> web.Response:
    """Answers once the camera has followed."""
    switch = request.app.get(SWITCH)
    if switch is None:
        return _live_error(409, "not-set-up")
    try:
        on = (await request.json())["on"]
    except (ValueError, KeyError, TypeError):
        on = None
    if not isinstance(on, bool):
        raise web.HTTPBadRequest(text="on is missing")
    logger.info(f"{request.headers[IDENTITY_HEADER]} asked for the camera to be {'on' if on else 'off'}")
    try:
        state = await switch.turn(on)
    except CameraOffline:
        return _live_error(409, "offline")
    except SwitchFailed as error:
        logger.warning(f"The camera was not switched: {error}")
        return _live_error(424, "failed")
    return web.json_response({"state": state, "canSwitch": True}, headers={"Cache-Control": "no-store"})


def _run_in_background(app: web.Application, work) -> None:
    async def run() -> None:
        try:
            await work
        except Exception as error:
            logger.warning(f"Could not delete expired clips, trying again later: {error!r}")

    task = asyncio.create_task(run())
    app[BACKGROUND].add(task)
    task.add_done_callback(app[BACKGROUND].discard)


def create_app(library: Library, allowed_logins: list[str], web_dir: str, live: Optional[AnyLiveView] = None,
               switch: Optional[CameraSwitch] = None) -> web.Application:
    app = web.Application(middlewares=[_identity_check(frozenset(login.lower() for login in allowed_logins))])
    app.on_response_prepare.append(_add_security_headers)
    app[LIBRARY] = library
    app[BACKGROUND] = set()
    if switch:
        app[SWITCH] = switch
    if live:
        app[LIVE] = live

        async def close_live(_app: web.Application) -> None:
            await live.close()
        app.on_cleanup.append(close_live)
    app.add_routes([
        web.get("/api/clips", list_clips),
        web.get("/api/overview", overview),
        web.get("/api/me", me),
        web.get("/api/settings", read_settings),
        web.patch("/api/settings", change_settings),
        web.delete("/api/cache", clear_cache),
        web.post("/api/live", _live_view(lambda live, offer: live.start(offer), offer=str)),
        web.post("/api/live/extend", _live_view(lambda live, session: live.extend(session), session=str)),
        web.post("/api/live/stop", _live_view(lambda live, session: live.stop(session), session=str)),
        web.post("/api/live/talk", _live_view(lambda live, session, on: live.talk(session, on), session=str, on=bool)),
        web.get("/api/camera", read_camera),
        web.put("/api/camera", switch_camera),
        web.delete("/api/device-cache", forget_footage),
        web.get("/api/bookmarks", list_bookmarks),
        web.post("/api/clips/delete", delete_clips),
        web.delete(r"/api/clips/{id:\d{1,15}}", delete_clip),
        web.put(r"/api/clips/{id:\d{1,15}}/bookmarks/{position:\d{1,9}}", add_bookmark),
        web.delete(r"/api/clips/{id:\d{1,15}}/bookmarks/{position:\d{1,9}}", remove_bookmark),
        web.get(r"/api/clips/{id:\d{1,15}}/thumbnail", thumbnail),
        web.get(r"/api/clips/{id:\d{1,15}}/video", video),
        web.get(r"/api/visits/{id:\d{1,15}}/video", visit_video),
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
