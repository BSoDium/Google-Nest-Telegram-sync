"""Opens a live view of a camera and talks through it, the way the Google Home app does."""
import re
from typing import Any, Optional

import requests

from camera_state import SERVICES_URL

CAMERA_URL = SERVICES_URL + "CameraService/"
# The app falls back to Google's official live view after this, so it can't be long.
TIMEOUT_SECONDS = 10
START, STOP = 1, 2
DEFAULT_CONTEXT, VIEWER_LEFT, FULL_HD, PLAYING = 1, 2, 2, 1
NOT_EXTENDED = 2


class StreamRefused(Exception):
    """Google answered, but not with what was asked for."""


def open_stream(token: str, home_id: str, device_id: str, offer: str) -> tuple[str, str]:
    """Google's answer to a browser's WebRTC offer, and its name for the stream.

    `home_id` is the camera's ID in Google Home, and `device_id` that of its recordings.
    """
    _ask("SendCameraViewIntent", token, [[[[home_id], START]]])
    answer = _ask("JoinStream", token, [offer, device_id, "offer", None, None, DEFAULT_CONTEXT, None, FULL_HD, PLAYING])
    sdp, kind, stream = (_field(answer, number) for number in (1, 2, 3))
    if kind != "answer" or not isinstance(sdp, str) or not isinstance(stream, str) or not sdp or not stream:
        raise StreamRefused(f"No stream, with status {_field(answer, 8)}")
    return complete_candidates(sdp), stream


def extend_stream(token: str, device_id: str, stream: str) -> None:
    if _field(_ask("JoinStream", token, [None, device_id, "extend", stream]), 5) == NOT_EXTENDED:
        raise StreamRefused("The stream was not extended")


def end_stream(token: str, device_id: str, stream: str) -> None:
    _ask("JoinStream", token, [None, device_id, "end", stream, None, None, VIEWER_LEFT])


def set_talking(token: str, home_id: str, stream: str, on: bool) -> None:
    """The camera only plays what the stream sends between these two."""
    _ask("SendTalkback", token, [[home_id], stream, START if on else STOP])


def complete_candidates(sdp: str) -> str:
    """Google leaves out the first word of these lines, without which Firefox doesn't connect."""
    lines = sdp.splitlines(keepends=True)
    return "".join(re.sub(r"^a=candidate:\s+", f"a=candidate:{number} ", line) for number, line in enumerate(lines, 1))


def _ask(method: str, token: str, message: list) -> Any:
    response = requests.post(CAMERA_URL + method, json=message, timeout=TIMEOUT_SECONDS, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json+protobuf"})
    response.raise_for_status()
    return response.json()


def _field(answer: Any, number: int) -> Optional[Any]:
    """This format isn't documented, so a field that isn't there counts as empty."""
    return answer[number - 1] if isinstance(answer, list) and len(answer) >= number else None
