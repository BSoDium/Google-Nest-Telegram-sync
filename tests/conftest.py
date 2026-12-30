import pytest

from gallery.block_cache import BLOCK_SIZE
from gallery.clip_store import Clip
from gallery.library import Library
from gallery.server import IDENTITY_HEADER, create_app
from gallery.settings import Settings

VIDEO = bytes(i * 7 % 251 for i in range(BLOCK_SIZE)) * 2 + b"the end"
MINUTE_MS = 60_000
OWNER = {IDENTITY_HEADER: "Owner@github"}


def make_clip(message_id: int, started_at: int = 0, size: int = len(VIDEO), duration_ms: int = 20_000,
              camera: str = "Living Room camera") -> Clip:
    return Clip(message_id, camera, started_at, duration_ms, size, 1920, 1080)


class FakeArchive:
    """Stands in for Telegram: `videos` by message ID, and the messages the channel lists."""

    def __init__(self) -> None:
        self.videos: dict[int, bytes] = {}
        self.listed: dict[int, object] = {}
        self.reads: list[tuple[int, int]] = []
        self.connected = True
        self.deleted: list[int] = []
        self.undeletable: set[int] = set()

    async def read(self, clip, offset, length):
        self.reads.append((clip.message_id, offset))
        return self.videos[clip.message_id][offset:offset + length]

    async def messages(self, ids):
        return {i: self.listed[i] for i in ids if i in self.listed}

    async def delete(self, ids):
        self.deleted += ids
        for i in ids:
            if i not in self.undeletable:
                self.listed.pop(i, None)

    async def auto_delete_days(self):
        return 93

    async def thumbnail(self, _message):
        return b"jpeg"


@pytest.fixture
def archive():
    return FakeArchive()


@pytest.fixture
def library(tmp_path, archive):
    return Library(str(tmp_path), "Europe/Paris", Settings(), archive)


@pytest.fixture
async def client(aiohttp_client, library, tmp_path):
    (tmp_path / "index.html").write_text("app")
    return await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path)), headers=OWNER)
