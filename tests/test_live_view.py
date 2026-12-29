import pytest
from aiohttp import web

from gallery.live_view import Credentials, LiveView, LiveViewFailed
from gallery.server import IDENTITY_HEADER, create_app

OWNER = {IDENTITY_HEADER: "owner@github"}
CAMERA = "enterprises/project/devices/camera"
CREDENTIALS = Credentials("project", "client", "secret", "refresh")


class FakeGoogle:
    """Google's sign-in and device API. `refusal` is what every command gets instead of its answer."""

    def __init__(self) -> None:
        self.commands: list[tuple[str, dict]] = []
        self.tokens = 0
        self.refusal: tuple[int, str, str] | None = None
        self.signed_out = False
        self.protocols = ["WEB_RTC"]

    async def token(self, request):
        form = await request.post()
        assert (form["refresh_token"], form["client_secret"]) == ("refresh", "secret")
        if self.signed_out:
            return web.json_response({"error": "invalid_grant"}, status=400)
        self.tokens += 1
        return web.json_response({"access_token": f"token-{self.tokens}", "expires_in": 3599})

    async def devices(self, request):
        assert request.headers["Authorization"] == f"Bearer token-{self.tokens}"
        return web.json_response({"devices": [
            {"name": "enterprises/project/devices/thermostat", "traits": {}},
            {"name": CAMERA, "traits": {
                "sdm.devices.traits.Info": {"customName": ""},
                "sdm.devices.traits.CameraLiveStream": {"supportedProtocols": self.protocols},
            }, "parentRelations": [{"displayName": "Living Room"}]},
        ]})

    async def command(self, request):
        assert request.path == f"/v1/{CAMERA}:executeCommand"
        body = await request.json()
        self.commands.append((body["command"].rpartition(".")[2], body["params"]))
        if self.refusal:
            status, code, message = self.refusal
            return web.json_response({"error": {"status": code, "message": message}}, status=status)
        if body["command"].endswith("StopWebRtcStream"):
            return web.json_response({})
        return web.json_response({"results": {"answerSdp": "answer", "mediaSessionId": "s1", "expiresAt": "2026-12-29T15:00:00Z"}})


@pytest.fixture
def google():
    return FakeGoogle()


@pytest.fixture
async def live(aiohttp_server, google):
    app = web.Application()
    app.add_routes([
        web.post("/token", google.token),
        web.get("/v1/enterprises/project/devices", google.devices),
        web.post("/v1/{path:.*}", google.command),
    ])
    server = await aiohttp_server(app)
    view = LiveView(CREDENTIALS, str(server.make_url("/token")), str(server.make_url("/v1")))
    yield view
    await view.close()


@pytest.fixture
async def client(aiohttp_client, library, tmp_path, live):
    return await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path), live), headers=OWNER)


async def test_a_live_view_is_started_extended_and_stopped(client, google):
    started = await client.post("/api/live", json={"offer": "offer\r\n"})
    assert await started.json() == {"camera": "Living Room", "answer": "answer", "session": "s1", "expiresAt": "2026-12-29T15:00:00Z"}
    extended = await client.post("/api/live/extend", json={"session": "s1"})
    assert await extended.json() == {"session": "s1", "expiresAt": "2026-12-29T15:00:00Z"}
    assert (await client.post("/api/live/stop", json={"session": "s1"})).status == 200
    assert google.commands == [
        ("GenerateWebRtcStream", {"offerSdp": "offer\r\n"}),
        ("ExtendWebRtcStream", {"mediaSessionId": "s1"}),
        ("StopWebRtcStream", {"mediaSessionId": "s1"}),
    ]
    assert google.tokens == 1


async def test_a_check_closes_the_live_view_it_opened(live, google):
    [camera] = await live.find_cameras()
    assert await live.is_on(camera)
    assert [name for name, _ in google.commands] == ["GenerateWebRtcStream", "StopWebRtcStream"]
    google.refusal = (400, "FAILED_PRECONDITION", "The camera is not available for streaming.")
    assert not await live.is_on(camera)


async def test_a_failure_does_not_count_as_off(live, google):
    [camera] = await live.find_cameras()
    google.refusal = (500, "INTERNAL", "Try again.")
    with pytest.raises(LiveViewFailed):
        await live.is_on(camera)


async def test_a_camera_that_is_being_watched_is_not_checked(client, live, google):
    await client.post("/api/live", json={"offer": "offer"})
    [camera] = await live.find_cameras()
    assert await live.is_on(camera)
    assert len(google.commands) == 1
    await client.post("/api/live/stop", json={"session": "s1"})
    google.refusal = (400, "FAILED_PRECONDITION", "The camera is not available for streaming.")
    assert not await live.is_on(camera)


@pytest.mark.parametrize("refusal, status, reason", [
    ((400, "FAILED_PRECONDITION", "The camera is not available for streaming."), 409, "camera-unavailable"),
    ((400, "FAILED_PRECONDITION", "Command is not supported for doorbell."), 424, "failed"),
    ((403, "PERMISSION_DENIED", "Permission denied."), 424, "failed"),
    ((401, "UNAUTHENTICATED", "Expired."), 409, "access-expired"),
])
async def test_the_app_learns_why_there_is_no_live_view(client, google, refusal, status, reason):
    google.refusal = refusal
    response = await client.post("/api/live", json={"offer": "offer"})
    assert (response.status, await response.json()) == (status, {"reason": reason})


async def test_a_withdrawn_access_is_told_apart(client, google):
    google.signed_out = True
    response = await client.post("/api/live", json={"offer": "offer"})
    assert (response.status, await response.json()) == (409, {"reason": "access-expired"})


async def test_a_camera_without_webrtc_is_not_used(client, google):
    google.protocols = ["RTSP"]
    response = await client.post("/api/live", json={"offer": "offer"})
    assert (response.status, google.commands) == (424, [])


async def test_without_credentials_the_app_is_told_so(aiohttp_client, library, tmp_path):
    client = await aiohttp_client(create_app(library, ["owner@github"], str(tmp_path)), headers=OWNER)
    response = await client.post("/api/live", json={"offer": "offer"})
    assert (response.status, await response.json()) == (409, {"reason": "not-set-up"})


@pytest.mark.parametrize("body", [[], {}, {"offer": 1}])
async def test_malformed_requests_never_reach_google(client, google, body):
    assert (await client.post("/api/live", json=body)).status == 400
    assert google.commands == []


async def test_nobody_else_can_watch(client, google):
    assert (await client.post("/api/live", json={"offer": "x"}, headers={IDENTITY_HEADER: "other@github"})).status == 403
    assert (await client.post("/api/live", json={"offer": "x"}, headers={"Sec-Fetch-Site": "cross-site"})).status == 403
    assert google.commands == []


def test_incomplete_credentials_turn_live_view_off(monkeypatch):
    monkeypatch.setenv("GOOGLE_DEVICE_ACCESS_PROJECT", "project")
    assert Credentials.from_environment() is None
