import asyncio
import datetime
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from gallery.block_cache import BLOCK_SIZE, BlockCache
from gallery.caption import parse_caption
from gallery.clip_store import Clip, ClipStore
from gallery.telegram_archive import ArchiveUnavailable, TelegramArchive
from tools import logger

THUMBNAIL_WIDTH = 640
THUMBNAIL_TIMEOUT_SECONDS = 15
THUMBNAILS_AT_ONCE = 3
IMPORT_BATCH = 100
# Message IDs are also used up by deleted messages, so a gap doesn't mean the channel ends there.
EMPTY_BATCHES_AT_END = 5
MAX_REMOVED_SHARE = 0.5
ALWAYS_REMOVABLE = 10


def make_thumbnail(parts: dict[int, bytes]) -> Optional[bytes]:
    """The first frame as a JPEG, or None if it can't be made: a clip is still worth showing without it.

    `parts` holds the video, or enough of it, by position in the file.
    """
    try:
        # A pipe can't be used as input: the index of these files is at their end.
        with tempfile.NamedTemporaryFile(suffix=".mp4") as source:
            for position, data in parts.items():
                source.seek(position)
                source.write(data)
            source.flush()
            result = subprocess.run(
                ["ffmpeg", "-v", "error", "-i", source.name, "-frames:v", "1",
                 "-vf", f"scale={THUMBNAIL_WIDTH}:-2", "-f", "mjpeg", "-q:v", "5", "pipe:1"],
                capture_output=True, check=True, timeout=THUMBNAIL_TIMEOUT_SECONDS)
    except (OSError, subprocess.SubprocessError) as error:
        logger.warning(f"Could not make a thumbnail: {error!r}")
        return None
    return result.stdout or None


class Library:
    """The clips the app shows: an index, thumbnails, and recently watched videos."""

    def __init__(self, data_dir: str, timezone: str, cache_bytes: int, archive: Optional[TelegramArchive]) -> None:
        root = Path(data_dir)
        self.timezone = timezone
        self.store = ClipStore(str(root / "clips.sqlite"))
        self.cache = BlockCache(str(root / "video-cache"), cache_bytes, self._fetch)
        self._thumbnails = root / "thumbnails"
        self._thumbnails.mkdir(exist_ok=True)
        self._archive = archive
        self._thumbnail_slots = asyncio.Semaphore(THUMBNAILS_AT_ONCE)

    @property
    def archive_connected(self) -> bool:
        return self._archive is not None and self._archive.connected

    async def _fetch(self, clip: Clip, offset: int, length: int) -> bytes:
        if self._archive is None:
            raise ArchiveUnavailable()
        return await self._archive.read(clip, offset, length)

    def thumbnail_path(self, message_id: int) -> Path:
        return self._thumbnails / f"{message_id}.jpg"

    async def thumbnail(self, clip: Clip) -> Optional[Path]:
        """The clip's thumbnail, made now if Telegram had none, as is the case for larger videos."""
        path = self.thumbnail_path(clip.message_id)
        async with self._thumbnail_slots:
            if path.exists():
                return path
            # The first frame is at the start of the file, and the index needed to read it at the end.
            last = (clip.size - 1) // BLOCK_SIZE
            parts = {i * BLOCK_SIZE: await self.cache.read(clip, i) for i in sorted({0, 1, last - 1, last}) if 0 <= i <= last}
            image = await asyncio.to_thread(make_thumbnail, parts)
            if image is None or self.store.get(clip.message_id) is None:
                return None
            path.write_bytes(image)
        return path

    async def add(self, message_id: int, camera: str, start_time: datetime.datetime,
                  duration: datetime.timedelta, video: bytes, metadata: dict) -> None:
        """Records a clip that was just sent. Never raises: the clip is already safe in Telegram."""
        try:
            clip = Clip(message_id, camera, int(start_time.timestamp() * 1000),
                        int(duration.total_seconds() * 1000), len(video),
                        metadata["width"], metadata["height"])
            self.cache.remove_clip(message_id)
            self.cache.add_clip(clip, video)
            thumbnail = await asyncio.to_thread(make_thumbnail, {0: video})
            if thumbnail:
                self.thumbnail_path(message_id).write_bytes(thumbnail)
            self.store.save(clip)
        except Exception:
            logger.exception(f"Could not add message {message_id} to the timeline")

    def forget(self, message_id: int) -> None:
        self.store.remove(message_id)
        self.cache.remove_clip(message_id)
        self.thumbnail_path(message_id).unlink(missing_ok=True)

    async def reconcile(self) -> None:
        """Adds the channel's clips that are missing here, and drops those deleted from it."""
        if self._archive is None:
            return
        known = self.store.message_ids()
        last_known = max(known, default=0)
        present: set[int] = set()
        added = empty_batches = 0
        first = 1
        while first <= last_known or empty_batches < EMPTY_BATCHES_AT_END:
            messages = await self._archive.messages(list(range(first, first + IMPORT_BATCH)))
            present |= messages.keys()
            empty_batches = 0 if messages else empty_batches + 1
            for message in messages.values():
                if message.id not in known and await self._import(message):
                    added += 1
            first += IMPORT_BATCH
        removed = self._drop_missing(known, present)
        logger.info(f"Timeline matches Telegram: {added} clips added, {removed} removed")

    async def _import(self, message) -> bool:
        parsed = parse_caption(message.message or "", self.timezone)
        if parsed is None or message.video is None or self.store.get(message.id):
            return False
        camera, start_time = parsed
        info = message.file
        self.store.save(Clip(message.id, camera, int(start_time.timestamp() * 1000),
                             int((info.duration or 0) * 1000), info.size, info.width, info.height))
        thumbnail = await self._archive.thumbnail(message)
        if thumbnail:
            self.thumbnail_path(message.id).write_bytes(thumbnail)
        return True

    def _drop_missing(self, known: set[int], present: set[int]) -> int:
        missing = known - present
        if len(missing) > max(ALWAYS_REMOVABLE, len(known) * MAX_REMOVED_SHARE):
            logger.warning(f"{len(missing)} of {len(known)} clips look deleted from Telegram; keeping them, as this may be an error")
            return 0
        for message_id in missing:
            self.forget(message_id)
        return len(missing)
