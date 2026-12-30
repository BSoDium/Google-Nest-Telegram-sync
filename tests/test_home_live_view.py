from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import camera_stream
from camera_stream import StreamRefused, complete_candidates
from gallery.home_live_view import HomeLiveView
from gallery.server import IDENTITY_HEADER, create_app
from google_auth_wrapper import GoogleConnection
from nest_api import NestDoorbellDevice

HEADERS = {IDENTITY_HEADER: "owner@github"}
OFFER = "m=audio\r\na=sendrecv\r\nm=video\r\na=recvonly\r\n"


class FakeCamera:
    device_name = "Living Room camera"

    def __init__(self, state="on", refuses=False):
        self.state, self.refuses, self.calls = state, refuses, []

    def get_state(self):
        return self.state

    def _note(self, *call):
        self.calls.append(call)
        if self.refuses:
            raise StreamRefused("no")

    def open_stream(self, offer):
        self._note("open", offer)
        return "answer", "s1"

    def extend_stream(self, stream):
        self._note("extend", stream)

    def end_stream(self, stream):
        self._note("end", stream)

    def set_talking(self, stream, on):
        self._note("talk", stream, on)


class FakeOfficial:
    def __init__(self):
        self.calls = []

    async def start(self, offer):
        self.calls.append(("start", offer))
        return {"session": "s2", "canTalk": False}

    async def extend(self, session):
        self.calls.append(("extend", session))
        return {"session": session}

    async def stop(self, session):
        self.calls.append(("stop", session))
        return {}

    async def close(self): ...


@pytest.fixture
def serve(aiohttp_client, library, tmp_path):
    async def start(camera, official=None):
        app = create_app(library, ["owner@github"], str(tmp_path), HomeLiveView(camera, official))
        return await aiohttp_client(app, headers=HEADERS)
    return start


async def test_a_live_view_that_talks(serve):
    camera = FakeCamera()
    client = await serve(camera)
    started = await (await client.post("/api/live", json={"offer": OFFER})).json()
    assert (started["camera"], started["answer"], started["canTalk"]) == ("Living Room camera", "answer", True)
    assert 80 < (datetime.fromisoformat(started["expiresAt"]) - datetime.now(timezone.utc)).total_seconds() <= 90
    session = {"session": started["session"]}
    assert (await (await client.post("/api/live/extend", json=session)).json())["session"] == started["session"]
    for on in (True, False):
        assert (await client.post("/api/live/talk", json={**session, "on": on})).status == 200
    assert (await client.post("/api/live/stop", json=session)).status == 200
    assert camera.calls == [("open", OFFER), ("extend", "s1"), ("talk", "s1", True), ("talk", "s1", False), ("end", "s1")]


@pytest.mark.parametrize("state", ["off", "offline"])
async def test_a_camera_that_is_off_is_not_asked_for_a_picture(serve, state):
    camera, official = FakeCamera(state), FakeOfficial()
    response = await (await serve(camera, official)).post("/api/live", json={"offer": OFFER})
    assert (response.status, await response.json()) == (409, {"reason": "camera-unavailable"})
    assert camera.calls == official.calls == []


async def test_the_official_live_view_takes_over_without_sending_sound(serve):
    official = FakeOfficial()
    client = await serve(FakeCamera(refuses=True), official)
    started = await (await client.post("/api/live", json={"offer": OFFER})).json()
    assert started["canTalk"] is False
    session = {"session": started["session"]}
    assert (await client.post("/api/live/extend", json=session)).status == 200
    assert (await client.post("/api/live/talk", json={**session, "on": True})).status == 424
    assert (await client.post("/api/live/stop", json=session)).status == 200
    assert official.calls == [("start", OFFER.replace("sendrecv", "recvonly")), ("extend", "s2"), ("stop", "s2")]


async def test_without_the_official_one_a_refusal_is_a_failure(serve):
    client = await serve(FakeCamera(refuses=True))
    assert (await client.post("/api/live", json={"offer": OFFER})).status == 424
    assert (await client.post("/api/live/extend", json={"session": "s2"})).status == 424


@pytest.mark.parametrize("body", [{}, {"session": "home:s1"}, {"session": "home:s1", "on": 1}, {"session": None, "on": True}, []])
async def test_only_a_clear_request_opens_the_speaker(serve, body):
    camera = FakeCamera()
    assert (await (await serve(camera)).post("/api/live/talk", json=body)).status == 400
    assert camera.calls == []


async def test_nobody_else_and_no_other_site_can_talk(serve):
    camera = FakeCamera()
    client = await serve(camera)
    body = {"session": "home:s1", "on": True}
    assert (await client.post("/api/live/talk", json=body, headers={IDENTITY_HEADER: "other@github"})).status == 403
    assert (await client.post("/api/live/talk", json=body, headers={"Sec-Fetch-Site": "cross-site"})).status == 403
    assert camera.calls == []


@pytest.fixture
def google(monkeypatch):
    """Google's answers by method, and what it was asked, in the form that worked with a real camera."""
    answers = {"SendCameraViewIntent": [], "JoinStream": ["v=0\r\n", "answer", "s1"], "SendTalkback": []}
    sent = []

    def post(url, json, headers, **_):
        assert headers["Authorization"] == "Bearer recordings-token"
        method = url.rpartition("/")[2]
        sent.append((method, json))
        return SimpleNamespace(raise_for_status=lambda: None, json=lambda: answers[method])

    monkeypatch.setattr(camera_stream.requests, "post", post)
    return SimpleNamespace(answers=answers, sent=sent)


@pytest.fixture
def device():
    connection = GoogleConnection.__new__(GoogleConnection)
    tokens = {GoogleConnection.NEST_SCOPE: "recordings-token"}
    connection._google_auth = SimpleNamespace(get_access_token=lambda service: tokens[service])
    return NestDoorbellDevice(connection, "recordings-id", "Camera", "home-id", "agent")


def test_what_is_sent_to_google(google, device):
    assert device.open_stream("offer") == ("v=0\r\n", "s1")
    device.set_talking("s1", True)
    device.set_talking("s1", False)
    device.end_stream("s1")
    assert google.sent == [
        ("SendCameraViewIntent", [[[["home-id"], 1]]]),
        ("JoinStream", ["offer", "recordings-id", "offer", None, None, 1, None, 2, 1]),
        ("SendTalkback", [["home-id"], "s1", 1]),
        ("SendTalkback", [["home-id"], "s1", 2]),
        ("JoinStream", [None, "recordings-id", "end", "s1", None, None, 2]),
    ]


@pytest.mark.parametrize("answer", [[], None, {}, ["v=0", "answer"], ["", "answer", "s1"], ["v=0", "error", "s1"], [None] * 7 + [3]])
def test_an_unexpected_answer_is_a_refusal(google, device, answer):
    google.answers["JoinStream"] = answer
    with pytest.raises(StreamRefused):
        device.open_stream("offer")


def test_a_stream_that_was_not_extended(google, device):
    google.answers["JoinStream"] = [None, "extend", "s1", None, 1]
    device.extend_stream("s1")
    google.answers["JoinStream"][4] = 2
    with pytest.raises(StreamRefused):
        device.extend_stream("s1")


def test_candidates_get_the_word_that_google_leaves_out():
    sdp = "v=0\r\na=candidate: 1 udp 1 1.2.3.4 5 typ host\r\na=candidate:7 1 udp 1 1.2.3.4 5 typ host\r\n"
    assert complete_candidates(sdp) == "v=0\r\na=candidate:2 1 udp 1 1.2.3.4 5 typ host\r\na=candidate:7 1 udp 1 1.2.3.4 5 typ host\r\n"
