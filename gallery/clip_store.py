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
"""

COLUMNS = "message_id, camera, started_at, duration_ms, size, width, height"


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

    def save(self, clip: Clip) -> None:
        with self._db:
            self._db.execute(
                f"INSERT OR REPLACE INTO clips ({COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (clip.message_id, clip.camera, clip.started_at, clip.duration_ms,
                 clip.size, clip.width, clip.height),
            )

    def remove(self, message_id: int) -> None:
        with self._db:
            self._db.execute("DELETE FROM clips WHERE message_id = ?", (message_id,))

    def get(self, message_id: int) -> Optional[Clip]:
        row = self._db.execute(
            f"SELECT {COLUMNS} FROM clips WHERE message_id = ?", (message_id,)).fetchone()
        return Clip(*row) if row else None

    def message_ids(self) -> set[int]:
        return {row[0] for row in self._db.execute("SELECT message_id FROM clips")}

    def start_times(self) -> list[int]:
        return [row[0] for row in self._db.execute("SELECT started_at FROM clips ORDER BY started_at DESC")]

    def totals(self) -> tuple[int, int]:
        """How many clips there are, and their size in bytes."""
        return self._db.execute("SELECT COUNT(*), COALESCE(SUM(size), 0) FROM clips").fetchone()

    def ids_before(self, started_at: int) -> list[int]:
        return [row[0] for row in self._db.execute(
            "SELECT message_id FROM clips WHERE started_at < ? ORDER BY started_at", (started_at,))]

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
