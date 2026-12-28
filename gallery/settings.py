import json
import os
from dataclasses import asdict, dataclass, replace
from pathlib import Path
from typing import Optional

from gallery.compression import ORIGINAL, QUALITIES
from tools import logger

MAX_KEEP_DAYS = 3650
MAX_CACHE_GB = 1000


class InvalidSetting(ValueError):
    """The message is shown to the user."""


@dataclass(frozen=True)
class Settings:
    # None: clips are never deleted by this app. Telegram can still have a timer of its own.
    keep_days: Optional[int] = None
    quality: str = ORIGINAL
    cache_gb: float = 5

    def __post_init__(self) -> None:
        if self.keep_days is not None and not (_is_number(self.keep_days, int) and 1 <= self.keep_days <= MAX_KEEP_DAYS):
            raise InvalidSetting("Clips can be kept for 1 day or more.")
        if self.quality not in QUALITIES:
            raise InvalidSetting("That quality doesn't exist.")
        if not (_is_number(self.cache_gb, (int, float)) and 0 < self.cache_gb <= MAX_CACHE_GB):
            raise InvalidSetting("The cache needs a size above 0 GB.")

    @property
    def cache_bytes(self) -> int:
        return int(self.cache_gb * 1024 ** 3)


def _is_number(value, kind) -> bool:
    return isinstance(value, kind) and not isinstance(value, bool)


class SettingsStore:
    """The settings changed in the app, on top of `defaults`."""

    def __init__(self, path: str, defaults: Settings) -> None:
        self._path = Path(path)
        self._defaults = defaults
        self.current = self._load()

    def _load(self) -> Settings:
        try:
            return replace(self._defaults, **json.loads(self._path.read_text()))
        except FileNotFoundError:
            return self._defaults
        except (OSError, ValueError, TypeError) as error:
            # The defaults never delete a clip, so they are safe to fall back to.
            logger.warning(f"Could not read {self._path}, using the default settings: {error!r}")
            return self._defaults

    def change(self, **changes) -> Settings:
        changed = replace(self.current, **changes)
        partial = self._path.with_suffix(".part")
        partial.write_text(json.dumps({key: value for key, value in asdict(changed).items()
                                       if value != getattr(self._defaults, key)}))
        os.replace(partial, self._path)
        self.current = changed
        return changed
