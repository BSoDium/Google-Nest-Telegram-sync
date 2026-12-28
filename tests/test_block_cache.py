import asyncio

import pytest

from gallery.block_cache import BLOCK_SIZE, BlockCache
from tests.conftest import VIDEO, make_clip


async def test_a_block_is_fetched_once_even_by_two_viewers(library, archive):
    archive.videos[1] = VIDEO
    clip = make_clip(1)
    blocks = await asyncio.gather(library.cache.read(clip, 2), library.cache.read(clip, 2))
    assert blocks == [b"the end", b"the end"]
    assert await library.cache.read(clip, 2) == b"the end"
    assert archive.reads == [(1, 2 * BLOCK_SIZE)]


async def test_the_clip_read_longest_ago_is_dropped_first(tmp_path):
    fetched = []

    async def fetch(clip, _offset, length):
        fetched.append(clip.message_id)
        return b"x" * length

    cache = BlockCache(str(tmp_path), 2 * BLOCK_SIZE, fetch)
    one, two, three = (make_clip(i, size=BLOCK_SIZE) for i in (1, 2, 3))
    for clip in (one, two, one, three, one, two):
        await cache.read(clip, 0)
    assert fetched == [1, 2, 3, 2]


async def test_the_cache_survives_a_restart(tmp_path):
    async def fetch(*_):
        raise AssertionError("should be cached")

    clip = make_clip(1)
    BlockCache(str(tmp_path), 9 * BLOCK_SIZE, fetch).add_clip(clip, VIDEO)
    assert await BlockCache(str(tmp_path), 9 * BLOCK_SIZE, fetch).read(clip, 0) == VIDEO[:BLOCK_SIZE]


async def test_a_short_answer_is_not_kept(library, archive):
    archive.videos[1] = VIDEO[:100]
    with pytest.raises(IOError):
        await library.cache.read(make_clip(1), 0)
    archive.videos[1] = VIDEO
    assert await library.cache.read(make_clip(1), 0) == VIDEO[:BLOCK_SIZE]


async def test_an_edited_clip_does_not_reuse_old_blocks(library, archive):
    archive.videos[1] = VIDEO
    library.cache.add_clip(make_clip(1, size=3), b"old")
    assert await library.cache.read(make_clip(1), 0) == VIDEO[:BLOCK_SIZE]
