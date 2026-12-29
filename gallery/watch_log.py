import datetime
import sqlite3
from bisect import bisect_right
from itertools import count, groupby
from typing import Iterator

SCHEMA = """
CREATE TABLE IF NOT EXISTS camera_watch (
    camera TEXT NOT NULL,
    is_on INTEGER NOT NULL,
    since INTEGER NOT NULL,
    until INTEGER NOT NULL,
    PRIMARY KEY (camera, since)
);
"""
CHECK_EVERY_MS = 10 * 60 * 1000
# Long enough for one failed check. After more than this, nobody knows what the camera did in between.
LONGEST_GAP_MS = 25 * 60 * 1000


class WatchLog:
    """When each camera was on and when it was off, as seen by regular checks. Times are in epoch milliseconds."""

    def __init__(self, path: str) -> None:
        self._db = sqlite3.connect(path)
        self._db.executescript(SCHEMA)

    def note(self, camera: str, is_on: bool, now: int) -> None:
        with self._db:
            last = self._db.execute(
                "SELECT is_on, since, until FROM camera_watch WHERE camera = ? ORDER BY since DESC LIMIT 1", (camera,)).fetchone()
            follows = last is not None and 0 <= now - last[2] <= LONGEST_GAP_MS
            if follows:
                self._db.execute("UPDATE camera_watch SET until = ? WHERE camera = ? AND since = ?", (now, camera, last[1]))
            if not follows or last[0] != is_on:
                self._db.execute("INSERT OR REPLACE INTO camera_watch VALUES (?, ?, ?, ?)", (camera, is_on, now, now))

    def forget_before(self, time: int) -> None:
        with self._db:
            self._db.execute("DELETE FROM camera_watch WHERE until < ?", (time,))

    def by_day(self, timezone: datetime.tzinfo, clip_starts: dict[str, list[int]]) -> list[dict]:
        """For each camera and day, the spells [first minute, last minute, whether it was on]. Times without one are unknown.

        `clip_starts` are the times of each camera's clips, in order.
        """
        found = self._db.execute("SELECT camera, is_on, since, until FROM camera_watch ORDER BY camera, since")
        cameras = []
        for camera, rows in groupby(found, key=lambda row: row[0]):
            days: dict[str, list] = {}
            for is_on, since, until in _begin_with_clips([row[1:] for row in rows], clip_starts.get(camera, [])):
                for day, first, last in _split_by_day(since, until, timezone):
                    if first < last:
                        days.setdefault(day, []).append([first, last, bool(is_on)])
            cameras.append({"name": camera, "days": days})
        return cameras


def _begin_with_clips(spells: list[tuple[int, int, int]], clip_starts: list[int]) -> list[tuple[int, int, int]]:
    """A camera is only seen to be on at the next check, but a clip from just before that shows it was on already."""
    spells = list(spells)
    for i in range(1, len(spells)):
        (was_on, off_since, off_until), (is_on, since, until) = spells[i - 1], spells[i]
        if was_on or not is_on or off_until != since:
            continue
        clip = bisect_right(clip_starts, max(off_since, since - CHECK_EVERY_MS))
        if clip < len(clip_starts) and clip_starts[clip] < since:
            spells[i - 1] = (was_on, off_since, clip_starts[clip])
            spells[i] = (is_on, clip_starts[clip], until)
    return spells


def _split_by_day(since: int, until: int, timezone: datetime.tzinfo) -> Iterator[tuple[str, int, int]]:
    start, end = (datetime.datetime.fromtimestamp(ms / 1000, timezone) for ms in (since, until))
    for offset in count():
        day = start.date() + datetime.timedelta(days=offset)
        if day > end.date():
            return
        yield (day.isoformat(), start.hour * 60 + start.minute if offset == 0 else 0,
               end.hour * 60 + end.minute if day == end.date() else 24 * 60)
