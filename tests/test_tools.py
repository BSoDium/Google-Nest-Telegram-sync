import logging
import sys

from tools import TokenlessFormatter

TOKEN = "123456789:AAFakeFakeFakeFakeFakeFakeFakeFake_-0"


def _record(message, exc_info=None):
    return logging.LogRecord("httpx", logging.INFO, "", 0, message, None, exc_info)


def test_a_bot_token_is_kept_out_of_the_log():
    line = TokenlessFormatter().format(_record(f"POST https://api.telegram.org/bot{TOKEN}/sendVideo"))
    assert line == "POST https://api.telegram.org/bot<token>/sendVideo"


def test_a_bot_token_is_kept_out_of_a_traceback():
    try:
        raise ValueError(f"The token `{TOKEN}` was rejected")
    except ValueError:
        text = TokenlessFormatter().format(_record("failed", sys.exc_info()))
    assert "was rejected" in text and TOKEN not in text


def test_requests_to_telegram_are_not_logged_one_by_one():
    assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)
