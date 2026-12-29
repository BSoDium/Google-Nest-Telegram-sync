"""Reads whether a camera is on, and switches it, the way the Google Home app does."""
from typing import Any, Optional

import requests

SERVICES_URL = "https://googlehomefoyer-pa.googleapis.com/$rpc/google.internal.home.foyer.v1."
STATE_URL = SERVICES_URL + "HomeControlService/GetTraits"
SWITCH_URL = SERVICES_URL + "CameraService/UpdateCameraProperty"
TIMEOUT_SECONDS = 20
ON, OFF, OFFLINE = "on", "off", "offline"
# Where a value has its true or false. The other places are for numbers, texts and so on.
BOOLEAN = 3


def read_camera_state(token: str, home_id: str) -> Optional[str]:
    """None if Google answered without saying. `home_id` is the camera's ID in Google Home."""
    return parse_camera_state(_ask(STATE_URL, token, [[[home_id]]]).json(), home_id)


def switch_camera(token: str, home_id: str, on: bool) -> None:
    """Google answers before the camera has followed, and says nothing about whether it will."""
    # By position: the camera, nothing, and its properties, of which the first is whether it is on.
    _ask(SWITCH_URL, token, [home_id, None, [[on]]])


def _ask(url: str, token: str, message: list) -> requests.Response:
    response = requests.post(url, json=message, timeout=TIMEOUT_SECONDS, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json+protobuf"})
    response.raise_for_status()
    return response


def parse_camera_state(answer: Any, home_id: str) -> Optional[str]:
    """This format isn't documented, so anything unexpected counts as not known.

    A device is [[id], traits, ...], and a trait [name, [[field, value], ...]], in any order.
    """
    try:
        traits = next(device[1] for device in answer[0] if device[0][0] == home_id)
        states = {trait[0]: {field[0]: field[1] for field in trait[1]} for trait in traits}
        online, is_on = states["deviceStatus"]["online"][BOOLEAN], states["onOff"]["onOff"][BOOLEAN]
    except (LookupError, TypeError, StopIteration):
        return None
    if online not in (0, 1) or is_on not in (0, 1):
        return None
    return (ON if is_on else OFF) if online else OFFLINE
