import datetime
import sqlite3
from itertools import count
from typing import Iterator

SCHEMA = """
CREATE TABLE IF NOT EXISTS camera_watch (
    camera TEXT NOT NULL,
    state TEXT NOT NULL,
    since INTEGER NOT NULL,
    until INTEGER NOT NULL,
    PRIMARY KEY (camera, since)
);
"""
# Checks come every few minutes. After more than this without one, nobody knows what the camera did in between.
LONGEST_GAP_MS = 10 * 60 * 1000


class WatchLog:
    """When each camera was on, off or offline, as seen by regular checks. Times are in epoch milliseconds."""

    def __init__(self, path: str) -> None:
        self._db = sqlite3.connect(path)
        self._db.executescript(SCHEMA)

    def note(self, camera: str, state: str, now: int) -> None:
        with self._db:
            last = self._db.execute(
                "SELECT state, since, until FROM camera_watch WHERE camera = ? ORDER BY since DESC LIMIT 1", (camera,)).fetchone()
            follows = last is not None and 0 <= now - last[2] <= LONGEST_GAP_MS
            if follows:
                self._db.execute("UPDATE camera_watch SET until = ? WHERE camera = ? AND since = ?", (now, camera, last[1]))
            if not follows or last[0] != state:
                self._db.execute("INSERT OR REPLACE INTO camera_watch VALUES (?, ?, ?, ?)", (camera, state, now, now))

    def forget_before(self, time: int) -> None:
        with self._db:
            self._db.execute("DELETE FROM camera_watch WHERE until < ?", (time,))

    def by_day(self, timezone: datetime.tzinfo) -> list[dict]:
        """For each camera and day, the spells [first minute, last minute, state]. Times without one are unknown."""
        cameras: dict[str, dict[str, list]] = {}
        for camera, state, since, until in self._db.execute(
                "SELECT camera, state, since, until FROM camera_watch ORDER BY camera, since"):
            days = cameras.setdefault(camera, {})
            for day, first, last in _split_by_day(since, until, timezone):
                if first < last:
                    days.setdefault(day, []).append([first, last, state])
        return [{"name": name, "days": days} for name, days in cameras.items()]


def _split_by_day(since: int, until: int, timezone: datetime.tzinfo) -> Iterator[tuple[str, int, int]]:
    start, end = (datetime.datetime.fromtimestamp(ms / 1000, timezone) for ms in (since, until))
    for offset in count():
        day = start.date() + datetime.timedelta(days=offset)
        if day > end.date():
            return
        yield (day.isoformat(), start.hour * 60 + start.minute if offset == 0 else 0,
               end.hour * 60 + end.minute if day == end.date() else 24 * 60)
