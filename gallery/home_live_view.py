import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional, Protocol

from camera_state import OFF, OFFLINE
from gallery.live_view import CameraUnavailable, LiveView, LiveViewFailed
from tools import logger

# The Google Home app's own rhythm.
EXTEND_EVERY = timedelta(seconds=30)
# The app extends a minute before the end that it is told.
LASTS = EXTEND_EVERY + timedelta(minutes=1)
# Tells the two kinds of session apart when one comes back from the app.
PREFIX = "home:"


class Camera(Protocol):
    device_name: str

    def get_state(self) -> Optional[str]: ...

    def open_stream(self, offer: str) -> tuple[str, str]: ...

    def extend_stream(self, stream: str) -> None: ...

    def end_stream(self, stream: str) -> None: ...

    def set_talking(self, stream: str, on: bool) -> None: ...


class HomeLiveView:
    """Opens live views the way the Google Home app does, which can also talk through the camera.

    Google may change that without notice, so its official live view, which can't talk, takes over when this fails.
    """

    def __init__(self, camera: Camera, official: Optional[LiveView] = None) -> None:
        self._camera = camera
        self._official = official

    async def close(self) -> None:
        if self._official:
            await self._official.close()

    async def start(self, offer: str) -> dict:
        try:
            # A camera that is off could get a stream without a picture, and the viewer would wait for it.
            if await asyncio.to_thread(self._camera.get_state) in (OFF, OFFLINE):
                raise CameraUnavailable("The camera is off or offline")
            answer, stream = await asyncio.to_thread(self._camera.open_stream, offer)
        except CameraUnavailable:
            raise
        except Exception as error:
            if self._official is None:
                raise LiveViewFailed(f"Google Home gave no live view: {error!r}") from error
            logger.warning(f"Google Home gave no live view, so the official one is used: {error!r}")
            # It refuses an offer that would also send sound.
            return await self._official.start(offer.replace("a=sendrecv", "a=recvonly"))
        return {"camera": self._camera.device_name, "answer": answer, "canTalk": True, **_session(stream)}

    async def extend(self, session: str) -> dict:
        stream = _stream(session)
        if stream is None:
            return await self._require_official().extend(session)
        await self._do(self._camera.extend_stream, stream)
        return _session(stream)

    async def stop(self, session: str) -> dict:
        stream = _stream(session)
        if stream is None:
            return await self._require_official().stop(session)
        await self._do(self._camera.end_stream, stream)
        return {}

    async def talk(self, session: str, on: bool) -> dict:
        stream = _stream(session)
        if stream is None:
            raise LiveViewFailed("The official live view can't talk")
        await self._do(self._camera.set_talking, stream, on)
        return {"talking": on}

    def _require_official(self) -> LiveView:
        if self._official is None:
            raise LiveViewFailed("There is no such live view")
        return self._official

    async def _do(self, act, *args) -> None:
        try:
            await asyncio.to_thread(act, *args)
        except Exception as error:
            raise LiveViewFailed(f"Google Home refused: {error!r}") from error


def _session(stream: str) -> dict:
    return {"session": PREFIX + stream, "expiresAt": (datetime.now(timezone.utc) + LASTS).isoformat(timespec="seconds")}


def _stream(session: str) -> Optional[str]:
    return session.removeprefix(PREFIX) if session.startswith(PREFIX) else None
