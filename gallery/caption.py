import datetime
from typing import Optional

import pytz

CAPTION_TIME_FORMAT = "%H:%M:%S %d/%m/%Y"
SEPARATOR = " - "


def clip_caption(camera: str, start_time: datetime.datetime, timezone: str) -> str:
    local = start_time.astimezone(pytz.timezone(timezone))
    return f"{camera}{SEPARATOR}{local.strftime(CAPTION_TIME_FORMAT)}"


def parse_caption(caption: str, timezone: str) -> Optional[tuple[str, datetime.datetime]]:
    """The camera and start time written by `clip_caption`, or None for any other text."""
    camera, separator, time = caption.strip().rpartition(SEPARATOR)
    if not separator:
        return None
    try:
        local = datetime.datetime.strptime(time, CAPTION_TIME_FORMAT)
    except ValueError:
        return None
    return camera, pytz.timezone(timezone).localize(local)
