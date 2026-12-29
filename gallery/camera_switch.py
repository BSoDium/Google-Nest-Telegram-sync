import asyncio
import time
from typing import Optional, Protocol

from camera_state import OFF, OFFLINE, ON
from gallery.library import Library
from tools import logger

# A camera takes a few seconds to follow.
FOLLOWS_WITHIN_SECONDS = 15
CHECK_EVERY_SECONDS = 1


class SwitchFailed(Exception):
    """The camera is not known to have done what was asked."""


class CameraOffline(SwitchFailed):
    """Nothing reaches the camera."""


class Camera(Protocol):
    device_name: str

    def get_state(self) -> Optional[str]: ...

    def switch(self, on: bool) -> None: ...


class CameraSwitch:
    """Switches a camera on and off, and notes it for the timelines."""

    def __init__(self, camera: Camera, library: Library) -> None:
        self._camera = camera
        self._library = library
        self._turning = asyncio.Lock()

    async def state(self) -> Optional[str]:
        """"on", "off" or "offline", or None if Google doesn't say."""
        state = await asyncio.to_thread(self._camera.get_state)
        if state:
            self._library.note_camera(self._camera.device_name, state)
        return state

    async def _state_if_readable(self) -> Optional[str]:
        try:
            return await self.state()
        except Exception as error:
            logger.warning(f"Could not read whether the camera has followed: {error!r}")
            return None

    async def turn(self, on: bool) -> str:
        """Returns once Google says that the camera has followed."""
        wanted = ON if on else OFF
        # One after the other, so that the last one asked for is the one that stays.
        async with self._turning:
            try:
                state = await self.state()
                if state == OFFLINE:
                    raise CameraOffline("The camera is offline")
                if state == wanted:
                    return wanted
                await asyncio.to_thread(self._camera.switch, on)
                deadline = time.monotonic() + FOLLOWS_WITHIN_SECONDS
                while time.monotonic() < deadline:
                    if await self._state_if_readable() == wanted:
                        return wanted
                    await asyncio.sleep(CHECK_EVERY_SECONDS)
            except SwitchFailed:
                raise
            except Exception as error:
                raise SwitchFailed(f"Google did not take it: {error!r}") from error
        raise SwitchFailed(f"Google took it, but the camera was still not {wanted} after {FOLLOWS_WITHIN_SECONDS} s")
