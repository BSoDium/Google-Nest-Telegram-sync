import asyncio
import os
from typing import Optional

from aiohttp import web

from gallery.library import Library
from gallery.live_view import Credentials, LiveView
from gallery.server import create_app
from gallery.settings import Settings
from gallery.telegram_archive import TelegramArchive
from gallery.watch_log import CHECK_EVERY_MS
from tools import logger

DATA_DIR = os.getenv("DATA_DIR", "/data")
WEB_DIR = os.getenv("WEB_DIR", "web/dist")
WEB_PORT = int(os.getenv("WEB_PORT", "8080"))
# Replaces the port. Only what may open this file can then reach the app, and claim to be its owner.
WEB_SOCKET = os.getenv("WEB_SOCKET", "")
CACHE_GB = float(os.getenv("VIDEO_CACHE_GB", "5"))
RECONCILE_INTERVAL_SECONDS = 24 * 60 * 60
EXPIRE_INTERVAL_SECONDS = 60 * 60
RETRY_SECONDS = 5 * 60


def allowed_logins() -> list[str]:
    return [login.strip() for login in os.getenv("ALLOWED_TAILSCALE_LOGIN", "").split(",") if login.strip()]


def _archive(bot_token: str, channel_id: str) -> Optional[TelegramArchive]:
    api_id, api_hash = os.getenv("TELEGRAM_API_ID"), os.getenv("TELEGRAM_API_HASH")
    if not api_id or not api_hash:
        logger.warning("TELEGRAM_API_ID and TELEGRAM_API_HASH are not set: only clips still in the cache can be played")
        return None
    return TelegramArchive(int(api_id), api_hash, bot_token, channel_id, os.path.join(DATA_DIR, "telegram"))


async def _keep_archive_in_step(archive: TelegramArchive, library: Library) -> None:
    while True:
        try:
            if not archive.connected:
                await archive.connect()
            await library.reconcile()
            await asyncio.sleep(RECONCILE_INTERVAL_SECONDS)
        except Exception as error:
            logger.warning(f"Could not read the Telegram channel, trying again later: {error!r}")
            await asyncio.sleep(RETRY_SECONDS)


async def _expire_regularly(library: Library) -> None:
    while True:
        await asyncio.sleep(EXPIRE_INTERVAL_SECONDS)
        try:
            await library.expire()
        except Exception as error:
            logger.warning(f"Could not delete expired clips, trying again later: {error!r}")


async def _note_cameras_regularly(live: LiveView, library: Library) -> None:
    while True:
        try:
            for camera in await live.find_cameras():
                library.note_camera(camera.name, await live.is_on(camera))
        except Exception as error:
            logger.warning(f"Could not check whether the camera is on, trying again later: {error!r}")
        await asyncio.sleep(CHECK_EVERY_MS / 1000)


def _keep_private(folder: str) -> None:
    """The data holds footage and the bot's session, so no other user of the machine may read it."""
    try:
        os.chmod(folder, 0o700)
    except OSError as error:
        logger.warning(f"Could not make {folder} private: {error!r}")


async def _listen(runner: web.AppRunner) -> None:
    if not WEB_SOCKET:
        await web.TCPSite(runner, port=WEB_PORT).start()
        logger.info(f"Web app listening on port {WEB_PORT}")
        return
    # Created closed to others, rather than closed afterwards.
    previous = os.umask(0o177)
    try:
        await web.UnixSite(runner, WEB_SOCKET).start()
    finally:
        os.umask(previous)
    logger.info(f"Web app listening on {WEB_SOCKET}")


async def start_gallery(bot_token: str, channel_id: str, timezone: str) -> tuple[Optional[Library], list]:
    """Like `_start_gallery`, but a web app that can't start must not stop clips from being sent."""
    try:
        return await _start_gallery(bot_token, channel_id, timezone)
    except Exception:
        logger.exception("The web app could not start; clips are still sent to Telegram")
        return None, []


async def _start_gallery(bot_token: str, channel_id: str, timezone: str) -> tuple[Optional[Library], list]:
    """Starts the web app. Off without ALLOWED_TAILSCALE_LOGIN, as nothing else would protect the footage.

    Returns the library to add clips to, and what the caller must keep a reference to.
    """
    logins = allowed_logins()
    if not logins:
        logger.info("ALLOWED_TAILSCALE_LOGIN is not set: the web app is off")
        return None, []
    archive = _archive(bot_token, channel_id)
    _keep_private(DATA_DIR)
    library = Library(DATA_DIR, timezone, Settings(cache_gb=CACHE_GB), archive)
    credentials = Credentials.from_environment()
    live = LiveView(credentials) if credentials else None
    runner = web.AppRunner(create_app(library, logins, WEB_DIR, live), access_log=None)
    await runner.setup()
    await _listen(runner)
    kept = [runner]
    if live:
        kept.append(asyncio.create_task(_note_cameras_regularly(live, library)))
    if archive:
        kept.append(asyncio.create_task(_keep_archive_in_step(archive, library)))
        kept.append(asyncio.create_task(_expire_regularly(library)))
    return library, kept
