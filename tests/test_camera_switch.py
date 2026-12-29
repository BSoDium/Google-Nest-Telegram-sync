from types import SimpleNamespace

import pytest

import camera_state
from gallery import camera_switch
from gallery.camera_switch import CameraOffline, CameraSwitch, SwitchFailed
from gallery.server import IDENTITY_HEADER, create_app
from google_auth_wrapper import GoogleConnection
from nest_api import NestDoorbellDevice

HEADERS = {IDENTITY_HEADER: "owner@github"}


class FakeCamera:
    """Follows after it was asked for its state `slow` times."""
    device_name = "Living Room camera"

    def __init__(self, state="off", slow=0):
        self.now, self.slow, self.asked, self.next = state, slow, [], None

    def get_state(self):
        if self.next and self.slow <= 0:
            self.now, self.next = self.next, None
        self.slow -= 1 if self.next else 0
        return self.now

    def switch(self, on):
        self.asked.append(on)
        self.next = "on" if on else "off"


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(camera_switch, "FOLLOWS_WITHIN_SECONDS", 0.2)
    monkeypatch.setattr(camera_switch, "CHECK_EVERY_SECONDS", 0.01)


@pytest.mark.parametrize("before, on, after", [("off", True, "on"), ("on", False, "off")])
async def test_it_answers_once_the_camera_has_followed(library, before, on, after):
    camera = FakeCamera(before, slow=3)
    assert await CameraSwitch(camera, library).turn(on) == after
    assert (camera.now, camera.asked) == (after, [on])


async def test_nothing_is_sent_when_it_is_already_so(library):
    camera = FakeCamera("on")
    assert await CameraSwitch(camera, library).turn(True) == "on"
    assert camera.asked == []


async def test_an_offline_camera_is_not_switched(library):
    camera = FakeCamera("offline")
    with pytest.raises(CameraOffline):
        await CameraSwitch(camera, library).turn(True)
    assert camera.asked == []


async def test_a_camera_that_does_not_follow_counts_as_failed(library):
    with pytest.raises(SwitchFailed):
        await CameraSwitch(FakeCamera("off", slow=10_000), library).turn(True)


async def test_the_timelines_get_the_new_state(library, monkeypatch):
    noted = []
    monkeypatch.setattr(library, "note_camera", lambda camera, state: noted.append((camera, state)))
    await CameraSwitch(FakeCamera("off"), library).turn(True)
    assert noted == [("Living Room camera", "off"), ("Living Room camera", "on")]


@pytest.fixture
def serve(aiohttp_client, library, tmp_path):
    async def start(camera):
        switch = CameraSwitch(camera, library) if camera else None
        return await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path), switch=switch), headers=HEADERS)
    return start


async def test_the_app_reads_and_switches_the_camera(serve):
    camera = FakeCamera("off")
    client = await serve(camera)
    assert await (await client.get("/api/camera")).json() == {"state": "off", "canSwitch": True}
    assert await (await client.put("/api/camera", json={"on": True})).json() == {"state": "on", "canSwitch": True}


@pytest.mark.parametrize("body", [{}, [], {"on": "yes"}, {"on": 1}, {"on": None}])
async def test_only_a_clear_answer_switches_it(serve, body):
    camera = FakeCamera("off")
    assert (await (await serve(camera)).put("/api/camera", json=body)).status == 400
    assert camera.asked == []


async def test_what_went_wrong_is_named_without_looking_like_a_server_that_is_down(serve):
    offline = await (await serve(FakeCamera("offline"))).put("/api/camera", json={"on": True})
    assert (offline.status, (await offline.json())["reason"]) == (409, "offline")
    stuck = await (await serve(FakeCamera("off", slow=10_000))).put("/api/camera", json={"on": True})
    assert (stuck.status, (await stuck.json())["reason"]) == (424, "failed")


async def test_without_a_switch_the_app_offers_none(serve):
    client = await serve(None)
    assert await (await client.get("/api/camera")).json() == {"state": None, "canSwitch": False}
    assert (await client.put("/api/camera", json={"on": True})).status == 409


async def test_a_state_that_cannot_be_read_is_not_an_error(serve):
    camera = FakeCamera()
    camera.get_state = lambda: 1 / 0
    assert await (await (await serve(camera)).get("/api/camera")).json() == {"state": None, "canSwitch": True}


async def test_nobody_else_and_no_other_site_can_switch_it(serve):
    camera = FakeCamera("off")
    client = await serve(camera)
    assert (await client.put("/api/camera", json={"on": True}, headers={IDENTITY_HEADER: "other@github"})).status == 403
    assert (await client.put("/api/camera", json={"on": True}, headers={"Sec-Fetch-Site": "cross-site"})).status == 403
    assert camera.asked == []


def test_what_is_sent_to_google(monkeypatch):
    """In the form that switched a real camera."""
    sent = []

    class Answer:
        def raise_for_status(self): ...

    monkeypatch.setattr(camera_state.requests, "post", lambda url, json, **_: sent.append((url, json)) or Answer())
    connection = GoogleConnection.__new__(GoogleConnection)
    connection._state_auth = SimpleNamespace(get_access_token=lambda: "token")
    NestDoorbellDevice(connection, "recordings-id", "Camera", "home-id", "agent").switch(False)
    url, message = sent[0]
    assert url.endswith("HomeControlService/UpdateTraits")
    assert message == [[[["home-id", ["agent", "recordings-id"]], [["onOff", [["onOff", [None, None, None, 0]]]]]]]]
