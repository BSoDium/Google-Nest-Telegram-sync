import pytest

from camera_state import parse_camera_state


def answer(online, is_on, camera="cam"):
    """As seen from a real camera, with its other traits left out."""
    return [[[["other"], []], [[camera], [
        ["timeline", [["timelineLengthInSeconds", [None, 10800]]]],
        ["onOff", [["onOff", [None, None, None, is_on]], ["onOffReason", [None, 1]]]],
        ["deviceStatus", [["online", [None, None, None, online]]]],
    ], []]]]


@pytest.mark.parametrize("online, is_on, state", [
    (1, 1, "on"), (1, 0, "off"), (0, 1, "offline"), (0, 0, "offline"), (None, 1, None), (1, None, None), (1, "yes", None),
])
def test_the_state_of_a_camera(online, is_on, state):
    assert parse_camera_state(answer(online, is_on), "cam") == state


@pytest.mark.parametrize("unexpected", [[], {}, None, [[]], [None], answer(1, 1, "another"), [[[["cam"], None]]], [[[["cam"], [["onOff", []]]]]]])
def test_an_unexpected_answer_is_not_taken_for_off(unexpected):
    assert parse_camera_state(unexpected, "cam") is None
