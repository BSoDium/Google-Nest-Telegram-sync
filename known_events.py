import datetime
from dataclasses import dataclass
from typing import Optional

from models import CameraEvent


@dataclass
class _Span:
    start: datetime.datetime
    end: datetime.datetime


class KnownEvents:
    """From when to when each event lasted, as far as Google has said.

    Google only lists the last 3 hours, and cuts an event that began before that: with every request,
    the same event then starts a little later. Without its real start it would look like a new one.
    """

    def __init__(self, saved: Optional[dict] = None, ended_after: Optional[datetime.datetime] = None) -> None:
        self._spans: dict[str, list[_Span]] = {}
        for device_id, spans in (saved or {}).items():
            loaded = [_Span(*map(datetime.datetime.fromisoformat, span)) for span in spans]
            self._spans[device_id] = [span for span in loaded if ended_after is None or span.end > ended_after]

    def whole(self, listed: CameraEvent) -> CameraEvent:
        """The event with its real start, and the latest end known. Remembers both."""
        spans = self._spans.setdefault(listed.device.device_id, [])
        span = next((s for s in spans if s.start == listed.start_time or s.start < listed.start_time < s.end), None)
        if span is None:
            span = _Span(listed.start_time, listed.end_time)
            spans.append(span)
        span.end = max(span.end, listed.end_time)
        return CameraEvent(device=listed.device, start_time=span.start, duration=span.end - span.start)

    def to_json(self) -> dict:
        return {device_id: [[span.start.isoformat(), span.end.isoformat()] for span in spans]
                for device_id, spans in self._spans.items()}
