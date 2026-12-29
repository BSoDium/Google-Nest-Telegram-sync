import stat

from aiohttp import ClientSession, UnixConnector, web

from gallery import service


async def test_the_app_can_listen_on_a_socket_only_its_user_can_open(tmp_path, monkeypatch):
    path = tmp_path / "app.sock"
    monkeypatch.setattr(service, "WEB_SOCKET", str(path))

    async def hello(_request):
        return web.Response(text="hello")

    app = web.Application()
    app.router.add_get("/", hello)
    for _start in range(2):
        runner = web.AppRunner(app)
        await runner.setup()
        await service._listen(runner)
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
        async with ClientSession(connector=UnixConnector(str(path))) as session:
            assert await (await session.get("http://localhost/")).text() == "hello"
        await runner.cleanup()


def test_the_data_folder_is_closed_to_other_users(tmp_path):
    tmp_path.chmod(0o755)
    service._keep_private(str(tmp_path))
    assert stat.S_IMODE(tmp_path.stat().st_mode) == 0o700
