import datetime

import pytest
import pytz

from gallery.watch_log import WatchLog

PARIS = pytz.timezone("Europe/Paris")


def at(day: int, hour: int, minute: int = 0) -> int:
    return int(PARIS.localize(datetime.datetime(2026, 12, day, hour, minute)).timestamp() * 1000)


@pytest.fixture
def log(tmp_path):
    return WatchLog(str(tmp_path / "log.sqlite"))


def check_regularly(log, camera, state, start, end):
    for time in range(start, end + 1, 10 * 60_000):
        log.note(camera, state, time)


def test_checks_become_spells_that_meet_and_are_split_at_midnight(log):
    check_regularly(log, "Hall", "off", at(24, 22), at(24, 23))
    check_regularly(log, "Hall", "on", at(24, 23, 10), at(25, 1))
    assert log.by_day(PARIS) == [{"name": "Hall", "days": {
        "2026-12-24": [[22 * 60, 23 * 60 + 10, "off"], [23 * 60 + 10, 24 * 60, "on"]],
        "2026-12-25": [[0, 60, "on"]],
    }}]


def test_time_without_checks_is_not_filled_in(log):
    check_regularly(log, "Hall", "on", at(24, 8), at(24, 9))
    check_regularly(log, "Hall", "on", at(24, 12), at(24, 13))
    assert log.by_day(PARIS)[0]["days"]["2026-12-24"] == [[480, 540, "on"], [720, 780, "on"]]


def test_cameras_are_kept_apart_and_old_times_forgotten(log):
    check_regularly(log, "Hall", "on", at(24, 8), at(24, 9))
    check_regularly(log, "Garden", "off", at(25, 8), at(25, 9))
    assert [camera["name"] for camera in log.by_day(PARIS)] == ["Garden", "Hall"]
    log.forget_before(at(25, 0))
    assert [camera["name"] for camera in log.by_day(PARIS)] == ["Garden"]
