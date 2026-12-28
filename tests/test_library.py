import datetime
from types import SimpleNamespace

from gallery.caption import clip_caption, parse_caption
from tests.conftest import VIDEO, make_clip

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
