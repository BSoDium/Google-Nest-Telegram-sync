import asyncio
import os
import time
from dataclasses import dataclass
from typing import Optional

from aiohttp import ClientError, ClientSession, ClientTimeout

from tools import logger

GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_DEVICES_URL = "https://smartdevicemanagement.googleapis.com/v1"
TIMEOUT = ClientTimeout(total=20)
# Renewed this long before Google stops accepting it.
TOKEN_MARGIN_SECONDS = 60
LIVE_STREAM = "sdm.devices.traits.CameraLiveStream"
INFO = "sdm.devices.traits.Info"
COMMAND = "sdm.devices.commands.CameraLiveStream."


class LiveViewFailed(Exception):
    """Google did not do what was asked."""


class CameraUnavailable(LiveViewFailed):
    """The camera is off or offline. Google doesn't say which."""


class AccessExpired(LiveViewFailed):
    """The owner has to give this app access to the camera again."""


@dataclass(frozen=True)
class Credentials:
    project_id: str
    client_id: str
    client_secret: str
    refresh_token: str

    @classmethod
    def from_environment(cls) -> Optional["Credentials"]:
        names = ("GOOGLE_DEVICE_ACCESS_PROJECT", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN")
        values = [os.getenv(name, "") for name in names]
        if all(values):
            return cls(*values)
        missing = [name for name, value in zip(names, values) if not value]
        # None at all is a choice, but only some is a mistake.
        if len(missing) < len(names):
            logger.warning(f"Live view is off, as these are not set: {', '.join(missing)}")
        return None


@dataclass(frozen=True)
class Camera:
    path: str
    name: str


class LiveView:
    """Opens live views through Google's Smart Device Management API.

    Only the setup goes through this server. The video goes from Google to the browser.
    """

    def __init__(self, credentials: Credentials, token_url: str = GOOGLE_TOKEN_URL, devices_url: str = GOOGLE_DEVICES_URL) -> None:
        self._credentials = credentials
        self._token_url = token_url
        self._devices_url = devices_url
        self._session: Optional[ClientSession] = None
        self._token = ""
        self._token_ends = 0.0
        self._token_lock = asyncio.Lock()
        self._camera: Optional[Camera] = None

    async def close(self) -> None:
        if self._session:
            await self._session.close()

    async def start(self, offer: str) -> dict:
        camera = await self.find_camera()
        results = await self._command(camera, "GenerateWebRtcStream", {"offerSdp": offer})
        return {"camera": camera.name, "answer": results["answerSdp"], "session": results["mediaSessionId"], "expiresAt": results["expiresAt"], "canTalk": False}

    async def extend(self, session: str) -> dict:
        results = await self._command(await self.find_camera(), "ExtendWebRtcStream", {"mediaSessionId": session})
        return {"session": results["mediaSessionId"], "expiresAt": results["expiresAt"]}

    async def stop(self, session: str) -> dict:
        return await self._command(await self.find_camera(), "StopWebRtcStream", {"mediaSessionId": session})

    async def talk(self, session: str, on: bool) -> dict:
        raise LiveViewFailed("The official live view can't talk")

    async def find_camera(self) -> Camera:
        """The first camera that can be watched in a browser."""
        if self._camera is None:
            listed = await self._call("GET", f"enterprises/{self._credentials.project_id}/devices")
            for device in listed.get("devices", []):
                traits = device.get("traits", {})
                if "WEB_RTC" in traits.get(LIVE_STREAM, {}).get("supportedProtocols", []):
                    rooms = [parent.get("displayName") for parent in device.get("parentRelations", [])]
                    name = traits.get(INFO, {}).get("customName") or next(filter(None, rooms), "Camera")
                    self._camera = Camera(device["name"], name)
                    break
            else:
                raise LiveViewFailed("Google lists no camera with a WebRTC live view")
        return self._camera

    async def _command(self, camera: Camera, name: str, params: dict) -> dict:
        answer = await self._call("POST", f"{camera.path}:executeCommand", {"command": COMMAND + name, "params": params})
        return answer.get("results", {})

    async def _call(self, method: str, path: str, body: Optional[dict] = None) -> dict:
        headers = {"Authorization": f"Bearer {await self._access_token()}"}
        status, answer = await self._request(method, f"{self._devices_url}/{path}", json=body, headers=headers)
        if status == 200:
            return answer
        error = answer.get("error", {})
        reason = f"{status} {error.get('status')}: {error.get('message')}"
        if status == 401:
            self._token_ends = 0.0
            raise AccessExpired(reason)
        if error.get("status") == "FAILED_PRECONDITION" and "not available for streaming" in error.get("message", ""):
            raise CameraUnavailable(reason)
        raise LiveViewFailed(reason)

    async def _access_token(self) -> str:
        async with self._token_lock:
            if time.monotonic() >= self._token_ends:
                status, answer = await self._request("POST", self._token_url, data={
                    "grant_type": "refresh_token",
                    "refresh_token": self._credentials.refresh_token,
                    "client_id": self._credentials.client_id,
                    "client_secret": self._credentials.client_secret,
                })
                if answer.get("error") == "invalid_grant":
                    raise AccessExpired("Google no longer accepts the refresh token")
                if status != 200:
                    raise LiveViewFailed(f"Google gave no access token: {status} {answer.get('error')}")
                self._token = answer["access_token"]
                self._token_ends = time.monotonic() + answer["expires_in"] - TOKEN_MARGIN_SECONDS
            return self._token

    async def _request(self, method: str, url: str, **options) -> tuple[int, dict]:
        if self._session is None:
            self._session = ClientSession(timeout=TIMEOUT)
        try:
            async with self._session.request(method, url, **options) as response:
                return response.status, await response.json()
        except (ClientError, TimeoutError, ValueError) as error:
            raise LiveViewFailed(f"Google could not be reached: {error!r}") from error
