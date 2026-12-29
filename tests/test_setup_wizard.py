import asyncio
from types import SimpleNamespace

import pytest
from telegram.error import BadRequest, InvalidToken, NetworkError

import setup_wizard
from env_file import EnvFile
from setup_wizard import TryAgain

TOKEN = "123456789:secret-token"


class Answers:
    """Stands in for the keyboard, and fails the test when more is asked than expected."""

    def __init__(self, monkeypatch, *answers: str) -> None:
        self.left = list(answers)
        monkeypatch.setattr("builtins.input", self._next)
        monkeypatch.setattr(setup_wizard, "getpass", self._next)

    def _next(self, question: str = "") -> str:
        assert self.left, f"unexpected question: {question}"
        return self.left.pop(0)


def channel_update(number: int, chat_id: int, title: str, status: str = "administrator", kind: str = "channel"):
    return SimpleNamespace(
        update_id=number, channel_post=None, effective_chat=SimpleNamespace(id=chat_id, title=title, type=kind),
        my_chat_member=SimpleNamespace(new_chat_member=SimpleNamespace(status=status)))


class FakeBot:
    id = 7
    username = "clips_bot"
    updates: list = []
    rights: list = []
    error = None

    def __init__(self, token: str) -> None:
        self.offsets = []

    async def __aenter__(self):
        if self.error:
            raise self.error
        return self

    async def __aexit__(self, *_):
        pass

    async def get_updates(self, offset, **_):
        await asyncio.sleep(0)
        self.offsets.append(offset)
        return [update for update in self.updates if update.update_id >= (offset or 0)]

    async def get_chat(self, chat_id):
        if chat_id != "@clips":
            raise BadRequest("Chat not found")
        return SimpleNamespace(id=-1009, title="Typed", type="channel")

    async def get_chat_member(self, _chat_id, _user_id):
        return self.rights.pop(0)


def rights(post: bool, delete: bool = True):
    return SimpleNamespace(can_post_messages=post, can_delete_messages=delete)


@pytest.fixture
def bot(monkeypatch):
    fake = type("Bot", (FakeBot,), {"updates": [], "rights": [rights(True)]})
    monkeypatch.setattr(setup_wizard, "Bot", fake)
    return fake


async def test_finds_the_channel_the_bot_is_added_to(monkeypatch, bot):
    bot.updates = [
        channel_update(1, -1001, "Left", status="left"), channel_update(2, -5, "Family", kind="group"),
        channel_update(3, -1002, "Other"), channel_update(4, -1003, "Clips")]
    answers = Answers(monkeypatch, TOKEN, "n", "y")
    assert await setup_wizard.set_up_telegram() == {"TELEGRAM_BOT_TOKEN": TOKEN, "TELEGRAM_CHANNEL_ID": "-1003"}
    assert not answers.left


async def test_the_channel_can_be_typed_when_none_shows_up(monkeypatch, bot):
    monkeypatch.setattr(setup_wizard, "CHANNEL_WAIT_SECONDS", 0.01)
    Answers(monkeypatch, TOKEN, "@wrong", "@clips")
    assert (await setup_wizard.set_up_telegram())["TELEGRAM_CHANNEL_ID"] == "-1009"


async def test_waits_until_the_bot_may_post(monkeypatch, bot):
    bot.updates = [channel_update(1, -1003, "Clips")]
    bot.rights = [rights(False), rights(True)]
    answers = Answers(monkeypatch, TOKEN, "y", "")
    await setup_wizard.set_up_telegram()
    assert not answers.left


@pytest.mark.parametrize("error", [InvalidToken(f"bad {TOKEN}"), NetworkError(f"https://api.telegram.org/bot{TOKEN}/getMe")])
async def test_never_shows_the_bot_token(monkeypatch, bot, capsys, error):
    bot.error = error
    Answers(monkeypatch, TOKEN)
    with pytest.raises(TryAgain) as raised:
        await setup_wizard.set_up_telegram()
    assert TOKEN not in str(raised.value) + capsys.readouterr().out


@pytest.mark.parametrize("text, found", [
    ("paris", ["Europe/Paris"]), ("new york", ["America/New_York"]), ("US/Central", ["US/Central"]), ("utc", ["UTC"]), ("nowhere", [])])
def test_finds_a_timezone_by_its_city(text, found):
    assert setup_wizard.matching_timezones(text) == found


def test_reads_the_code_from_the_address():
    assert setup_wizard.code_from("https://www.google.com/?code=4/0Ab-c%2Fd&scope=x") == "4/0Ab-c/d"
    with pytest.raises(TryAgain):
        setup_wizard.code_from("https://www.google.com/")


async def test_a_step_is_saved_once_it_works(monkeypatch, tmp_path):
    env = EnvFile(tmp_path / ".env", tmp_path / "none")
    results = [TryAgain("no"), {"NAME": "value"}]

    def run():
        result = results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    Answers(monkeypatch, "y", "y")
    assert await setup_wizard.step(env, "Title", ("NAME",), run, "Do it?")
    assert env.values() == {"NAME": "value"}
    # Set up now, so it is only done again when asked for.
    Answers(monkeypatch, "")
    assert await setup_wizard.step(env, "Title", ("NAME",), run, "Do it?")


async def test_an_optional_step_can_be_skipped(monkeypatch, tmp_path):
    env = EnvFile(tmp_path / ".env", tmp_path / "none")
    Answers(monkeypatch, "")
    assert not await setup_wizard.step(env, "Title", ("NAME",), lambda: {}, "Do it?")
