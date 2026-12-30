import datetime
from typing import Callable, Optional, TypeVar

import requests
from camera_state import read_camera_state, switch_camera
from camera_stream import end_stream, extend_stream, open_stream, set_talking
from nest_api import NestDoorbellDevice

from tools import logger
import glocaltokens.client
from glocaltokens.const import (
    ACCESS_TOKEN_APP_NAME,
    ACCESS_TOKEN_CLIENT_SIGNATURE,
    ACCESS_TOKEN_DURATION,
    ACCESS_TOKEN_SERVICE,
)
from glocaltokens.exceptions import AuthenticationError
from glocaltokens.utils.logs import censor
from gpsoauth import perform_oauth

T = TypeVar("T")


class GLocalAuthenticationTokensMultiService(
    glocaltokens.client.GLocalAuthenticationTokens
):
    def __init__(self, *args, **kwargs) -> None:
        super(GLocalAuthenticationTokensMultiService, self).__init__(*args, **kwargs)

        self._last_access_token_service = None

    def get_access_token(self, service=ACCESS_TOKEN_SERVICE) -> str:
        """Return existing or fetch access_token"""
        if (
            self.access_token is None
            or self.access_token_date is None
            or self._has_expired(self.access_token_date, ACCESS_TOKEN_DURATION)
            or self._last_access_token_service != service
        ):
            logger.debug(
                "There is no access_token stored, "
                "or it has expired, getting a new one..."
            )
            master_token = self.get_master_token()
            res = perform_oauth(
                self._escape_username(self.username),
                master_token,
                self.get_android_id(),
                app=ACCESS_TOKEN_APP_NAME,
                service=service,
                client_sig=ACCESS_TOKEN_CLIENT_SIGNATURE,
            )
            if "Auth" not in res:
                raise AuthenticationError("Google gave no access token", res.get("Error"))
            self.access_token = res["Auth"]
            self.access_token_date = datetime.datetime.now()
            self._last_access_token_service = service
        logger.debug(
            "Access token: %s, datetime %s",
            censor(self.access_token),
            self.access_token_date,
        )
        return self.access_token


class GoogleConnection(object):

    NEST_SCOPE = "oauth2:https://www.googleapis.com/auth/nest-account"

    def __init__(self, master_token, username, password="FAKE_PASSWORD"):
        self._google_auth = GLocalAuthenticationTokensMultiService(
            master_token=master_token,
            username=username,
            password=password,
        )
        # Apart from the one above, which keeps a single access token, and would need a new one at each turn.
        self._state_auth = glocaltokens.client.GLocalAuthenticationTokens(
            master_token=master_token,
            username=username,
            password=password,
            android_id=self._google_auth.get_android_id(),
        )

    def get_camera_state(self, home_id: str) -> Optional[str]:
        return self._ask_home(lambda token: read_camera_state(token, home_id))

    def switch_camera(self, home_id: str, agent: str, agent_id: str, on: bool) -> None:
        self._ask_home(lambda token: switch_camera(token, home_id, agent, agent_id, on))

    def open_stream(self, home_id: str, device_id: str, offer: str) -> tuple[str, str]:
        return self._ask_camera(lambda token: open_stream(token, home_id, device_id, offer))

    def extend_stream(self, device_id: str, stream: str) -> None:
        self._ask_camera(lambda token: extend_stream(token, device_id, stream))

    def end_stream(self, device_id: str, stream: str) -> None:
        self._ask_camera(lambda token: end_stream(token, device_id, stream))

    def set_talking(self, home_id: str, stream: str, on: bool) -> None:
        self._ask_camera(lambda token: set_talking(token, home_id, stream, on))

    def _ask_camera(self, ask: Callable[[str], T]) -> T:
        """Unlike the camera's state, its picture and sound need the token for recordings."""
        try:
            return ask(self._google_auth.get_access_token(service=GoogleConnection.NEST_SCOPE))
        except requests.HTTPError as error:
            if error.response.status_code == 401:
                self._google_auth.invalidate_access_token()
            raise

    def _ask_home(self, ask: Callable[[str], T]) -> T:
        try:
            return ask(self._state_auth.get_access_token())
        except requests.HTTPError as error:
            if error.response.status_code == 401:
                self._state_auth.invalidate_access_token()
            raise

    def make_nest_get_request(self, device_id: str, url: str, params={}):
        url = url.format(device_id=device_id)
        logger.debug(f"Sending request to: '{url}' with params: '{params}'")

        access_token = self._google_auth.get_access_token(
            service=GoogleConnection.NEST_SCOPE
        )

        res = requests.get(
            url=url, params=params, headers={"Authorization": f"Bearer {access_token}"}
        )
        res.raise_for_status()
        return res.content

    def get_nest_camera_devices(self):

        homegraph_response = self._google_auth.get_homegraph()

        # This one will list all your home devices
        # One of them would be your Nest Camera, let's find it
        return [
            NestDoorbellDevice(
                self, device.device_info.agent_info.unique_id, device.device_name, device.device_info.device_id,
                device.device_info.agent_info.api_project_id
            )
            for device in homegraph_response.home.devices
            if "action.devices.traits.CameraStream" in device.traits
            and "Nest" in device.hardware.model
        ]
