import stat

import pytest
from dotenv import dotenv_values

from env_file import EnvFile


@pytest.fixture
def env(tmp_path):
    template = tmp_path / "example"
    template.write_text('# The bot\nTOKEN=""\n\nZONE="Europe/Paris"\n')
    return EnvFile(tmp_path / ".env", template)


def test_starts_from_the_template_and_is_private(env, tmp_path):
    assert env.values() == {}
    env.save({"TOKEN": "a$b#c", "OTHER": "1"})
    path = tmp_path / ".env"
    assert path.read_text() == "# The bot\nTOKEN='a$b#c'\n\nZONE=\"Europe/Paris\"\nOTHER='1'\n"
    assert dotenv_values(path)["TOKEN"] == "a$b#c"
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert sorted(p.name for p in tmp_path.iterdir()) == [".env", "example"]


def test_keeps_what_it_does_not_know(env, tmp_path):
    path = tmp_path / ".env"
    path.write_text("MINE=x # note\nTOKEN=old\nTOKEN_2=keep\nexport TOKEN=older\n")
    env.save({"TOKEN": "new"})
    assert path.read_text() == "MINE=x # note\nTOKEN='new'\nTOKEN_2=keep\n"


def test_refuses_a_value_that_would_break_the_file(env, tmp_path):
    with pytest.raises(ValueError):
        env.save({"TOKEN": "a'\nOTHER=b"})
    assert not (tmp_path / ".env").exists()
