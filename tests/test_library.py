import asyncio
import datetime
import sqlite3
from types import SimpleNamespace

import pytest

from gallery.caption import clip_caption, parse_caption
from gallery.clip_store import REMEMBER_DELETED_MS, ClipStore
from gallery.library import NotDeleted
from gallery.telegram_archive import ClipDeleted
from tests.conftest import MINUTE_MS, VIDEO, make_clip

START = datetime.datetime(2026, 7, 1, 21, 30, 5, tzinfo=datetime.timezone.utc)


def message(message_id, caption):
    file = SimpleNamespace(duration=12.5, size=1000, width=1920, height=1080)
    return SimpleNamespace(id=message_id, message=caption, video=object(), file=file)


def test_a_caption_is_read_back():
    caption = clip_caption("Back - door", START, "Europe/Paris")
    assert caption == "Back - door - 23:30:05 01/07/2026"
    assert parse_caption(caption, "Europe/Paris") == ("Back - door", START)


def test_other_messages_are_not_clips():
    for text in ("", "hello", "a - b", "cam - 25:00:00 01/07/2026"):
        assert parse_caption(text, "Europe/Paris") is None


async def test_reconcile_imports_across_gaps_and_drops_deleted_clips(library, archive):
    library.store.save(make_clip(950))
    library.store.save(make_clip(951))
    for i in (3, 420, 950):
        archive.listed[i] = message(i, clip_caption("Cam", START, "Europe/Paris"))
    archive.listed[4] = message(4, "just chatting")
    await library.reconcile()
    assert library.store.message_ids() == {3, 420, 950}
    imported = library.store.get(3)
    assert (imported.started_at, imported.duration_ms) == (int(START.timestamp() * 1000), 12500)
    assert library.thumbnail_path(3).read_bytes() == b"jpeg"
    assert library.store.get(950) == make_clip(950)


async def test_reconcile_keeps_everything_when_telegram_lists_nothing(library):
    for i in range(1, 31):
        library.store.save(make_clip(i))
    await library.reconcile()
    assert len(library.store.message_ids()) == 30


async def test_a_sent_clip_plays_from_the_cache_even_without_a_thumbnail(library, archive):
    await library.add(7, "Cam", START, datetime.timedelta(seconds=20), VIDEO, {"width": 1, "height": 1})
    assert await library.cache.read(library.store.get(7), 2) == b"the end"
    assert archive.reads == []


async def test_a_failure_to_record_never_reaches_the_sync(library):
    await library.add(7, "Cam", START, datetime.timedelta(seconds=20), VIDEO, {})
    assert library.store.get(7) is None


async def test_a_deleted_clip_is_gone_from_telegram_and_from_the_disk(library, archive, tmp_path):
    await library.add(7, "Cam", START, datetime.timedelta(seconds=20), VIDEO, {"width": 1, "height": 1})
    library.thumbnail_path(7).write_bytes(b"jpeg")
    library.store.add_bookmark(7, 1000)
    archive.listed[7] = message(7, clip_caption("Cam", START, "Europe/Paris"))
    await library.delete(library.store.get(7))
    assert archive.deleted == [7]
    assert library.store.get(7) is None and library.store.bookmarks() == []
    assert [path.name for path in tmp_path.rglob("*") if path.is_file()] == ["clips.sqlite"]


async def test_a_clip_that_telegram_keeps_is_not_dropped(library, archive):
    library.store.save(make_clip(7))
    archive.listed[7] = object()
    archive.undeletable = {7}
    with pytest.raises(NotDeleted):
        await library.delete(library.store.get(7))
    assert library.store.get(7) and library.store.last_deleted_at() is None


async def test_nothing_that_was_under_way_brings_a_deleted_clip_back(library, archive, tmp_path):
    clip = make_clip(7)
    library.store.save(clip)
    archive.videos[7] = VIDEO
    read, reading, deleted = archive.read, asyncio.Event(), asyncio.Event()

    async def slow_read(*args):
        reading.set()
        await deleted.wait()
        return await read(*args)

    archive.read = slow_read
    viewer = asyncio.create_task(library.cache.read(clip, 0))
    await reading.wait()
    await library.delete(clip)
    deleted.set()
    with pytest.raises(ClipDeleted):
        await viewer
    # The longer version of the same event, and a list of messages read before it was deleted.
    await library.add(7, "Cam", START, datetime.timedelta(seconds=30), VIDEO, {"width": 1, "height": 1})
    assert not await library._import(message(7, clip_caption("Cam", START, "Europe/Paris")))
    assert library.store.get(7) is None
    assert [path.name for path in tmp_path.rglob("*") if path.is_file()] == ["clips.sqlite"]


async def test_a_bookmark_keeps_a_clip_past_its_age(library, archive):
    # The first two are one visit, which is kept as a whole.
    for i, minutes in ((1, 0), (2, 1), (3, 60)):
        library.store.save(make_clip(i, started_at=minutes * MINUTE_MS))
    library.store.add_bookmark(1, 500)
    library.settings.change(keep_days=30)
    assert library.expired(30) == [3]
    await library.expire()
    assert (archive.deleted, library.store.message_ids()) == ([3], {1, 2})


def test_bookmarks_from_before_they_had_names_are_kept(tmp_path):
    path = str(tmp_path / "old.sqlite")
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE bookmarks (message_id INTEGER NOT NULL, position_ms INTEGER NOT NULL, "
                   "PRIMARY KEY (message_id, position_ms))")
        db.execute("INSERT INTO bookmarks VALUES (1, 500)")
    db.close()
    # The second time, there is nothing left to change.
    for label in ("Cat", None):
        store = ClipStore(path)
        store.save(make_clip(1))
        store.add_bookmark(1, 500, label)
        assert [labels for _, labels in store.bookmarks()] == [{500: "Cat"}]
        store.close()


def test_deleted_clips_are_forgotten_after_a_while_except_when_the_last_one_was(library):
    library.store.remove_for_good(make_clip(1), now=1)
    assert (library.store.is_deleted(1), library.store.last_deleted_at()) == (True, 1)
    library.store.remove_for_good(make_clip(2), now=REMEMBER_DELETED_MS + 2)
    assert not library.store.is_deleted(1)
    assert library.store.last_deleted_at() == REMEMBER_DELETED_MS + 2
