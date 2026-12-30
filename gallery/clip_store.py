import os
import sqlite3
from dataclasses import dataclass
from typing import Optional

SCHEMA = """
CREATE TABLE IF NOT EXISTS clips (
    message_id INTEGER PRIMARY KEY,
    camera TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER
);
CREATE INDEX IF NOT EXISTS clips_by_time ON clips (started_at, message_id);
CREATE TABLE IF NOT EXISTS bookmarks (
    message_id INTEGER NOT NULL,
    position_ms INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (message_id, position_ms)
);
CREATE TABLE IF NOT EXISTS deleted_clips (
    message_id INTEGER PRIMARY KEY,
    camera TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    deleted_at INTEGER NOT NULL
);
"""

COLUMNS = "message_id, camera, started_at, duration_ms, size, width, height"
# Google splits what happens in front of a camera into several events. Closer together than this, they are one visit.
VISIT_GAP_MS = 2 * 60 * 1000
# Google lists the events of the last 3 hours, so this is far longer than a deleted clip can come back.
REMEMBER_DELETED_MS = 7 * 24 * 60 * 60 * 1000


@dataclass(frozen=True)
class Clip:
    """A video in the Telegram channel. `started_at` is in epoch milliseconds."""
    message_id: int
    camera: str
    started_at: int
    duration_ms: int
    size: int
    width: Optional[int] = None
    height: Optional[int] = None

    @property
    def version(self) -> str:
        """Changes when the message is edited with a longer recording of the same event."""
        return f"{self.duration_ms}-{self.size}"

    @property
    def cursor(self) -> tuple[int, int]:
        return self.started_at, self.message_id


class ClipStore:
    """Index of the clips held by Telegram. The videos themselves are not in here."""

    def __init__(self, path: str) -> None:
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self._db = sqlite3.connect(path)
        self._db.executescript(SCHEMA)
        # Bookmarks had no names at first.
        if "label" not in {row[1] for row in self._db.execute("PRAGMA table_info(bookmarks)")}:
            with self._db:
                self._db.execute("ALTER TABLE bookmarks ADD COLUMN label TEXT NOT NULL DEFAULT ''")

    def save(self, clip: Clip) -> None:
        with self._db:
            self._db.execute(
                f"INSERT OR REPLACE INTO clips ({COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (clip.message_id, clip.camera, clip.started_at, clip.duration_ms,
                 clip.size, clip.width, clip.height),
            )

    def remove(self, message_id: int) -> None:
        with self._db:
            self._remove(message_id)

    def _remove(self, message_id: int) -> None:
        self._db.execute("DELETE FROM clips WHERE message_id = ?", (message_id,))
        self._db.execute("DELETE FROM bookmarks WHERE message_id = ?", (message_id,))

    def remove_for_good(self, clip: Clip, now: int) -> None:
        """Also remembers it for a while, so that the sync doesn't bring it back."""
        with self._db:
            self._remove(clip.message_id)
            # Before adding this one: the time of the last deletion is always kept.
            self._db.execute("DELETE FROM deleted_clips WHERE deleted_at < ?", (now - REMEMBER_DELETED_MS,))
            self._db.execute("INSERT OR REPLACE INTO deleted_clips VALUES (?, ?, ?, ?)",
                             (clip.message_id, clip.camera, clip.started_at, now))

    def is_deleted(self, message_id: int) -> bool:
        return self._db.execute("SELECT 1 FROM deleted_clips WHERE message_id = ?", (message_id,)).fetchone() is not None

    def was_deleted(self, camera: str, started_at: int) -> bool:
        """Compared by the second, as the time of a clip read back from Telegram has no more than that."""
        return self._db.execute("SELECT 1 FROM deleted_clips WHERE camera = ? AND started_at / 1000 = ?",
                                (camera, started_at // 1000)).fetchone() is not None

    def last_deleted_at(self) -> Optional[int]:
        return self._db.execute("SELECT MAX(deleted_at) FROM deleted_clips").fetchone()[0]

    def add_bookmark(self, message_id: int, position_ms: int, label: Optional[str] = None) -> None:
        """Without a `label`, one that is there already keeps its own."""
        with self._db:
            self._db.execute(
                "INSERT INTO bookmarks (message_id, position_ms, label) VALUES (?, ?, COALESCE(?, '')) "
                "ON CONFLICT DO UPDATE SET label = COALESCE(?, label)", (message_id, position_ms, label, label))

    def remove_bookmark(self, message_id: int, position_ms: int) -> None:
        with self._db:
            self._db.execute("DELETE FROM bookmarks WHERE message_id = ? AND position_ms = ?", (message_id, position_ms))

    def bookmarks(self) -> list[tuple[Clip, dict[int, str]]]:
        """The clips with bookmarks, newest first, and the label at each marked position in the clip."""
        labels: dict[int, dict[int, str]] = {}
        for message_id, position, label in self._db.execute(
                "SELECT message_id, position_ms, label FROM bookmarks ORDER BY position_ms"):
            labels.setdefault(message_id, {})[position] = label
        rows = self._db.execute(
            f"SELECT {COLUMNS} FROM clips WHERE message_id IN (SELECT message_id FROM bookmarks) "
            "ORDER BY started_at DESC, message_id DESC")
        return [(clip, labels[clip.message_id]) for clip in (Clip(*row) for row in rows)]

    def get(self, message_id: int) -> Optional[Clip]:
        row = self._db.execute(
            f"SELECT {COLUMNS} FROM clips WHERE message_id = ?", (message_id,)).fetchone()
        return Clip(*row) if row else None

    def message_ids(self) -> set[int]:
        return {row[0] for row in self._db.execute("SELECT message_id FROM clips")}

    def visits(self) -> dict[int, int]:
        """The visit that each clip belongs to, which goes by its first clip."""
        visits: dict[int, int] = {}
        # By camera: the first clip and the end of its last visit.
        last: dict[str, tuple[int, int]] = {}
        for message_id, camera, started_at, duration_ms in self._db.execute(
                "SELECT message_id, camera, started_at, duration_ms FROM clips ORDER BY started_at, message_id"):
            visit, end = last.get(camera, (message_id, started_at))
            if started_at - end >= VISIT_GAP_MS:
                visit = message_id
            visits[message_id] = visit
            last[camera] = visit, max(end, started_at + duration_ms)
        return visits

    def start_times(self) -> list[tuple[int, int]]:
        """The id and start of each clip, newest first."""
        return self._db.execute("SELECT message_id, started_at FROM clips ORDER BY started_at DESC").fetchall()

    def totals(self) -> tuple[int, int]:
        """How many clips there are, and their size in bytes."""
        return self._db.execute("SELECT COUNT(*), COALESCE(SUM(size), 0) FROM clips").fetchone()

    def ids_before(self, started_at: int) -> list[int]:
        """Without the visits that have a bookmark."""
        visits = self.visits()
        kept = {visits.get(row[0]) for row in self._db.execute("SELECT DISTINCT message_id FROM bookmarks")}
        return [row[0] for row in self._db.execute(
            "SELECT message_id FROM clips WHERE started_at < ? ORDER BY started_at", (started_at,)) if visits[row[0]] not in kept]

    def visit(self, message_id: int) -> list[Clip]:
        """All clips of the visit that the clip is a part of, oldest first."""
        visits = self.visits()
        clips = (self.get(i) for i, visit in visits.items() if visit == visits.get(message_id))
        return [clip for clip in clips if clip]

    def older_than(self, cursor: Optional[tuple[int, int]], limit: int) -> list[Clip]:
        """The clips just before `cursor`, or the latest ones without it. Newest first."""
        where, params = ("WHERE (started_at, message_id) < (?, ?)", cursor) if cursor else ("", ())
        rows = self._db.execute(
            f"SELECT {COLUMNS} FROM clips {where} ORDER BY started_at DESC, message_id DESC LIMIT ?",
            (*params, limit))
        return [Clip(*row) for row in rows]

    def newer_than(self, cursor: tuple[int, int], limit: int) -> list[Clip]:
        """The clips just after `cursor`. Newest first, like `older_than`."""
        rows = self._db.execute(
            f"SELECT {COLUMNS} FROM clips WHERE (started_at, message_id) > (?, ?) "
            "ORDER BY started_at, message_id LIMIT ?", (*cursor, limit)).fetchall()
        return [Clip(*row) for row in reversed(rows)]

    def close(self) -> None:
        self._db.close()
