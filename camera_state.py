"""Reads whether a camera is on, the way the Google Home app does."""
from typing import Any, Optional

import requests

STATE_URL = "https://googlehomefoyer-pa.googleapis.com/$rpc/google.internal.home.foyer.v1.HomeControlService/GetTraits"
TIMEOUT_SECONDS = 20
ON, OFF, OFFLINE = "on", "off", "offline"
# Where a value has its true or false. The other places are for numbers, texts and so on.
BOOLEAN = 3


def read_camera_state(token: str, home_id: str) -> Optional[str]:
    """None if Google answered without saying. `home_id` is the camera's ID in Google Home."""
    response = requests.post(STATE_URL, json=[[[home_id]]], timeout=TIMEOUT_SECONDS, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json+protobuf"})
    response.raise_for_status()
    return parse_camera_state(response.json(), home_id)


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
