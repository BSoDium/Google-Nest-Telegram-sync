import asyncio
import os
import shutil
from collections import OrderedDict
from pathlib import Path
from typing import Awaitable, Callable, Optional

from gallery.clip_store import Clip

BLOCK_SIZE = 1024 * 1024

FetchBlock = Callable[[Clip, int, int], Awaitable[bytes]]


class BlockCache:
    """Keeps recently watched clips on disk, in blocks, up to `max_bytes`.

    Blocks let a player seek in a clip that is only partly downloaded. The clips
    that were read the longest ago are deleted first.
    """

    def __init__(self, root: str, max_bytes: int, fetch: FetchBlock) -> None:
        self._root = Path(root)
        self._root.mkdir(parents=True, exist_ok=True)
        self._max_bytes = max_bytes
        self._fetch = fetch
        self._downloads: dict[tuple[str, int], asyncio.Task[bytes]] = {}
        folders = sorted((f for f in self._root.iterdir() if f.is_dir()), key=lambda f: f.stat().st_mtime)
        self._sizes: OrderedDict[str, int] = OrderedDict(
            (folder.name, sum(f.stat().st_size for f in folder.iterdir())) for folder in folders)

    @staticmethod
    def _name(clip: Clip) -> str:
        return f"{clip.message_id}_{clip.version}"

    async def read(self, clip: Clip, index: int) -> bytes:
        name = self._name(clip)
        try:
            block = (self._root / name / str(index)).read_bytes()
        except FileNotFoundError:
            return await self._download(clip, index)
        self._touch(name)
        return block

    def prefetch(self, clip: Clip, index: int) -> None:
        if index * BLOCK_SIZE < clip.size and not (self._root / self._name(clip) / str(index)).exists():
            self._start_download(clip, index)

    def add_clip(self, clip: Clip, video: bytes) -> None:
        for index, start in enumerate(range(0, len(video), BLOCK_SIZE)):
            self._write(self._name(clip), index, video[start:start + BLOCK_SIZE])

    @property
    def size(self) -> int:
        return sum(self._sizes.values())

    def set_limit(self, max_bytes: int) -> None:
        self._max_bytes = max_bytes
        self._evict()

    def clear(self) -> None:
        for name in list(self._sizes):
            self._delete(name)

    def remove_clip(self, message_id: int) -> None:
        for name in [n for n in self._sizes if n.startswith(f"{message_id}_")]:
            self._delete(name)

    async def _download(self, clip: Clip, index: int) -> bytes:
        # Shielded, so that one viewer leaving doesn't cancel the block for the others.
        return await asyncio.shield(self._start_download(clip, index))

    def _start_download(self, clip: Clip, index: int) -> asyncio.Task[bytes]:
        key = (self._name(clip), index)
        if key not in self._downloads:
            task = asyncio.create_task(self._fetch_and_write(clip, index))
            self._downloads[key] = task
            task.add_done_callback(lambda done: self._finish_download(key, done))
        return self._downloads[key]

    def _finish_download(self, key: tuple[str, int], task: asyncio.Task[bytes]) -> None:
        del self._downloads[key]
        # Marks the error of a prefetch as seen: the read of that block will try again and report it.
        if not task.cancelled():
            task.exception()

    async def _fetch_and_write(self, clip: Clip, index: int) -> bytes:
        start = index * BLOCK_SIZE
        length = min(BLOCK_SIZE, clip.size - start)
        block = await self._fetch(clip, start, length)
        if len(block) != length:
            raise IOError(f"got {len(block)} bytes of message {clip.message_id} instead of {length}")
        self._write(self._name(clip), index, block)
        return block

    def _write(self, name: str, index: int, block: bytes) -> None:
        path = self._root / name / str(index)
        path.parent.mkdir(exist_ok=True)
        replaced = path.stat().st_size if path.exists() else 0
        partial = path.with_suffix(".part")
        partial.write_bytes(block)
        partial.replace(path)
        self._sizes[name] = self._sizes.get(name, 0) + len(block) - replaced
        self._touch(name)
        self._evict(keep=name)

    def _touch(self, name: str) -> None:
        if name in self._sizes:
            self._sizes.move_to_end(name)
            os.utime(self._root / name)

    def _evict(self, keep: Optional[str] = None) -> None:
        while self._sizes and self.size > self._max_bytes:
            oldest = next(iter(self._sizes))
            if oldest == keep:
                return
            self._delete(oldest)

    def _delete(self, name: str) -> None:
        self._sizes.pop(name, None)
        shutil.rmtree(self._root / name, ignore_errors=True)
