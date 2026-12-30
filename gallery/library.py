import asyncio
import datetime
import hashlib
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from gallery.block_cache import BLOCK_SIZE, BlockCache
from gallery.caption import parse_caption
from gallery.clip_store import Clip, ClipStore
from gallery.joining import JoiningFailed, join
from gallery.settings import Settings, SettingsStore
from gallery.telegram_archive import ArchiveUnavailable, ClipDeleted, TelegramArchive
from gallery.watch_log import WatchLog
from tools import logger

THUMBNAIL_WIDTH = 640
THUMBNAIL_TIMEOUT_SECONDS = 15
THUMBNAILS_AT_ONCE = 3
IMPORT_BATCH = 100
# Message IDs are also used up by deleted messages, so a gap doesn't mean the channel ends there.
EMPTY_BATCHES_AT_END = 5
MAX_REMOVED_SHARE = 0.5
ALWAYS_REMOVABLE = 10
DELETE_BATCH = 100
MS_PER_DAY = 24 * 60 * 60 * 1000
# A joined video is only there for the download that asked for it, and a second try.
KEEP_JOINED_SECONDS = 30 * 60
# The clips and what is made of them are both on the disk for a moment.
ROOM_FOR_JOINING = 3


class NotDeleted(Exception):
    """Telegram still has the clip."""


def _now_ms() -> int:
    return int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000)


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

    def __init__(self, data_dir: str, timezone: str, defaults: Settings, archive: Optional[TelegramArchive]) -> None:
        root = Path(data_dir)
        self.data_dir = data_dir
        self.timezone = timezone
        self.store = ClipStore(str(root / "clips.sqlite"))
        self.watch = WatchLog(str(root / "clips.sqlite"))
        self.settings = SettingsStore(str(root / "settings.json"), defaults)
        self.cache = BlockCache(str(root / "video-cache"), self.settings.current.cache_bytes, self._fetch)
        self.last_sync: Optional[datetime.datetime] = None
        self._thumbnails = root / "thumbnails"
        self._thumbnails.mkdir(exist_ok=True)
        self._archive = archive
        self._thumbnail_slots = asyncio.Semaphore(THUMBNAILS_AT_ONCE)
        self._expiring = asyncio.Lock()
        self._joined = root / "joined"
        self._joining = asyncio.Lock()
        self._forget_joined()

    @property
    def archive_connected(self) -> bool:
        return self._archive is not None and self._archive.connected

    async def _fetch(self, clip: Clip, offset: int, length: int) -> bytes:
        if self._archive is None:
            raise ArchiveUnavailable()
        data = await self._archive.read(clip, offset, length)
        # Deleted in the meantime: what is returned here would be written to the cache.
        if self.store.is_deleted(clip.message_id):
            raise ClipDeleted(clip.message_id)
        return data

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
            # An event that was still going on can be deleted while its longer version is on its way here.
            if self.store.is_deleted(message_id):
                self.cache.remove_clip(message_id)
                return
            if thumbnail:
                self.thumbnail_path(message_id).write_bytes(thumbnail)
            self.store.save(clip)
        except Exception:
            logger.exception(f"Could not add message {message_id} to the timeline")

    async def joined(self, clips: list[Clip]) -> Path:
        """One video of the clips of a visit. What the next clip shows too is left out."""
        name = hashlib.sha256(" ".join(f"{clip.message_id}_{clip.version}" for clip in clips).encode()).hexdigest()[:16]
        target = self._joined / f"{name}.mp4"
        async with self._joining:
            if target.exists():
                return target
            self._forget_joined()
            if shutil.disk_usage(self.data_dir).free < ROOM_FOR_JOINING * sum(clip.size for clip in clips):
                raise JoiningFailed("not enough room on the disk")
            self._joined.mkdir()
            with tempfile.TemporaryDirectory(dir=self._joined) as folder:
                parts = []
                for clip, following in zip(clips, [*clips[1:], None]):
                    used = min(clip.duration_ms, following.started_at - clip.started_at) if following else clip.duration_ms
                    if used <= 0:
                        continue
                    path = Path(folder, f"{clip.message_id}.mp4")
                    with path.open("wb") as file:
                        for index in range((clip.size - 1) // BLOCK_SIZE + 1):
                            self.cache.prefetch(clip, index + 1)
                            await asyncio.to_thread(file.write, await self.cache.read(clip, index))
                    parts.append((path, used / 1000 if used < clip.duration_ms else None))
                made = Path(folder, "joined.mp4")
                await asyncio.to_thread(join, parts, made)
                # Deleted in the meantime.
                for clip in clips:
                    if self.store.get(clip.message_id) is None:
                        raise ClipDeleted(clip.message_id)
                made.rename(target)
            asyncio.get_running_loop().call_later(KEEP_JOINED_SECONDS, target.unlink, True)
        return target

    def _forget_joined(self) -> None:
        shutil.rmtree(self._joined, ignore_errors=True)

    def forget(self, message_id: int) -> None:
        self.store.remove(message_id)
        self._remove_files(message_id)

    def _remove_files(self, message_id: int) -> None:
        self.cache.remove_clip(message_id)
        self.thumbnail_path(message_id).unlink(missing_ok=True)
        # It may be in one of them.
        for joined in self._joined.glob("*.mp4"):
            joined.unlink(missing_ok=True)

    async def delete(self, clip: Clip) -> None:
        """Deletes one clip for good, here and on Telegram. Raises if Telegram kept it, and then nothing changes here."""
        if await self.delete_all([clip]):
            raise NotDeleted(clip.message_id)

    async def delete_all(self, clips: list[Clip]) -> set[int]:
        """Deletes up to `DELETE_BATCH` clips for good, here and on Telegram. Returns those that Telegram kept, which stay here too."""
        if self._archive is None:
            raise ArchiveUnavailable()
        ids = [clip.message_id for clip in clips]
        await self._archive.delete(ids)
        # Telegram answers without an error for messages that it kept.
        kept = set(await self._archive.messages(ids))
        for clip in clips:
            if clip.message_id not in kept:
                self.store.remove_for_good(clip, _now_ms())
                self._remove_files(clip.message_id)
                logger.info(f"Deleted message {clip.message_id}, as asked in the app")
        return kept

    def was_deleted(self, camera: str, start_time: datetime.datetime) -> bool:
        return self.store.was_deleted(camera, int(start_time.timestamp() * 1000))

    def note_camera(self, camera: str, state: str) -> None:
        self.watch.note(camera, state, _now_ms())

    def expired(self, keep_days: Optional[int]) -> list[int]:
        """The clips that are older than `keep_days`, oldest first. A bookmark keeps a clip."""
        if keep_days is None:
            return []
        return self.store.ids_before(_now_ms() - keep_days * MS_PER_DAY)

    async def expire(self) -> int:
        """Deletes the clips that are past the chosen age, here and on Telegram."""
        keep_days = self.settings.current.keep_days
        if keep_days is not None:
            self.watch.forget_before(_now_ms() - keep_days * MS_PER_DAY)
        if self._archive is None:
            return 0
        deleted = 0
        async with self._expiring:
            ids = self.expired(self.settings.current.keep_days)
            for start in range(0, len(ids), DELETE_BATCH):
                # The setting may have been changed in the meantime.
                still_expired = set(self.expired(self.settings.current.keep_days))
                batch = [i for i in ids[start:start + DELETE_BATCH] if i in still_expired]
                if not batch:
                    break
                await self._archive.delete(batch)
                # Telegram answers without an error for messages that it kept.
                kept = await self._archive.messages(batch)
                for message_id in batch:
                    if message_id not in kept:
                        self.forget(message_id)
                        deleted += 1
                if kept:
                    logger.warning(f"Telegram did not delete {len(kept)} expired clips")
        if deleted:
            logger.info(f"Deleted {deleted} clips older than {self.settings.current.keep_days} days")
        return deleted

    async def telegram_keep_days(self) -> Optional[int]:
        return await self._archive.auto_delete_days() if self._archive else None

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
        if parsed is None or message.video is None or self.store.get(message.id) or self.store.is_deleted(message.id):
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
