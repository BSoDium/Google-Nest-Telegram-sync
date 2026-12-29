"""Asks for each credential, checks it, and writes .env. Run it with `docker compose run --rm setup`."""
import asyncio
import logging
import os
import re
import signal
import sys
from getpass import getpass
from pathlib import Path
from typing import Awaitable, Callable, Optional
from urllib.parse import parse_qs, urlencode, urlsplit

import pytz
import requests
from aiohttp import ClientError, ClientSession
from glocaltokens.client import GLocalAuthenticationTokens
from glocaltokens.exceptions import AuthenticationError, GLocalTokensError
from telegram import Bot, Chat
from telegram.error import InvalidToken, TelegramError

from env_file import EnvFile
from gallery.live_view import GOOGLE_TOKEN_URL, TIMEOUT, Credentials, LiveView, LiveViewFailed
from google_auth_wrapper import GoogleConnection

SETUP_DIR = Path(os.getenv("SETUP_DIR", "."))
TEMPLATE = Path(__file__).with_name(".env.example")
GOOGLE_SIGN_IN = "https://accounts.google.com/EmbeddedSetup"
REDIRECT_URI = "https://www.google.com"
CHANNEL_WAIT_SECONDS = 5 * 60
POLL_SECONDS = 20


class TryAgain(Exception):
    """An answer didn't work. The message is shown, and must not hold a secret."""


def ask(question: str, default: str = "") -> str:
    while True:
        answer = input(f"{question}{f' [{default}]' if default else ''}: ").strip() or default
        if answer:
            return answer


def ask_secret(question: str) -> str:
    while True:
        answer = getpass(f"{question} (hidden while you paste): ").strip()
        if answer:
            return answer


def confirm(question: str, default: bool) -> bool:
    answer = input(f"{question} [{'Y/n' if default else 'y/N'}]: ").strip().lower()
    return answer.startswith("y") if answer else default


# Google account

def sign_in_to_google() -> dict[str, str]:
    print(f"""
  1. Open {GOOGLE_SIGN_IN} in a browser, sign in and press "I agree".
     The page may then load forever. That's expected.
  2. Open the developer tools (F12) on that page, then Application > Cookies >
     https://accounts.google.com (in Firefox: Storage > Cookies).
  3. Copy the value of the cookie "oauth_token". It works once, for a few minutes.
""")
    client = GLocalAuthenticationTokens(oauth_token=ask_secret("Paste the cookie's value"))
    try:
        master_token = client.get_master_token()
        username = client.get_email()
    except AuthenticationError as error:
        raise TryAgain(f"Google refused it ({error.error or 'no reason given'}). Sign in again to get a new cookie.")
    except requests.RequestException:
        raise TryAgain("Google could not be reached.")
    username = username or ask("Your Google email address")
    print(f"  Signed in as {username}.")
    list_cameras(master_token, username)
    return {"GOOGLE_MASTER_TOKEN": master_token, "GOOGLE_USERNAME": username}


def list_cameras(master_token: str, username: str) -> None:
    # The sign-in already worked and its cookie can't be used twice, so nothing here is a reason to ask again.
    try:
        cameras = GoogleConnection(master_token, username).get_nest_camera_devices()
    except (GLocalTokensError, requests.RequestException):
        print("  The cameras could not be listed right now. The app tries again when it starts.")
        return
    if cameras:
        print(f"  Cameras found: {', '.join(camera.device_name for camera in cameras)}.")
    else:
        print("  No Nest camera found. Check that this account sees one in the Google Home app.")


# Telegram

async def set_up_telegram() -> dict[str, str]:
    print("""
  In Telegram, open https://t.me/BotFather, send /newbot and follow its questions.
  It ends with a token that looks like 123456789:AAE...
""")
    token = ask_secret("Paste the bot's token")
    try:
        async with Bot(token) as bot:
            print(f"""  Connected to @{bot.username}.

  Create a private channel for the clips, or open one you have. In its settings,
  add @{bot.username} as an administrator that can post, edit and delete messages.
""")
            channel = await find_channel(bot)
            await check_rights(bot, channel)
    except InvalidToken:
        raise TryAgain("Telegram doesn't know that token.")
    except TelegramError as error:
        # Not the error itself: the address it can hold has the token in it.
        raise TryAgain(f"Telegram did not answer as expected ({type(error).__name__}).")
    return {"TELEGRAM_BOT_TOKEN": token, "TELEGRAM_CHANNEL_ID": str(channel.id)}


async def find_channel(bot: Bot) -> Chat:
    print("Waiting for the bot to be added. If it already was, post any message in the channel.")
    refused: set[int] = set()
    async for channel in channels_seen(bot):
        if channel.id in refused:
            continue
        if confirm(f'Send clips to "{channel.title}"?', True):
            return channel
        refused.add(channel.id)
    while True:
        answer = ask("No channel seen. Its ID (starts with -100) or public @name")
        try:
            return await bot.get_chat(answer)
        except InvalidToken:
            raise
        except TelegramError:
            print("  The bot can't see that channel. Add it there as an administrator first.")


async def channels_seen(bot: Bot):
    """The channels the bot is added to, or that get a message, until the wait is over."""
    offset = None
    ends = asyncio.get_running_loop().time() + CHANNEL_WAIT_SECONDS
    while asyncio.get_running_loop().time() < ends:
        updates = await bot.get_updates(offset=offset, timeout=POLL_SECONDS, allowed_updates=["my_chat_member", "channel_post"])
        for update in updates:
            offset = update.update_id + 1
            chat = update.effective_chat
            added = update.channel_post or update.my_chat_member.new_chat_member.status == "administrator"
            if chat and chat.type == "channel" and added:
                yield chat


async def check_rights(bot: Bot, channel: Chat) -> None:
    while True:
        try:
            member = await bot.get_chat_member(channel.id, bot.id)
        except InvalidToken:
            raise
        except TelegramError:
            member = None
        if getattr(member, "can_post_messages", False):
            break
        input(f"The bot can't post in \"{channel.title}\". Allow it in the channel's settings, then press Enter. ")
    if not getattr(member, "can_delete_messages", False):
        print("  It can't delete messages, so the app won't be able to remove old clips.")


# Time zone

def ask_timezone() -> dict[str, str]:
    while True:
        answer = ask("Your time zone, or a large city in it (such as Paris or New York)")
        found = matching_timezones(answer)
        if len(found) == 1:
            print(f"  {found[0]}")
            return {"TIMEZONE": found[0]}
        print(f"  Which one? {', '.join(found[:8])}" if found else "  Not found. Try another city.")


def matching_timezones(text: str) -> list[str]:
    wanted = re.sub(r"\s+", "_", text.strip()).lower()
    exact = [name for name in pytz.all_timezones if wanted == name.lower()]
    city = [name for name in pytz.common_timezones if wanted == name.lower().rpartition("/")[2]]
    return exact or city or [name for name in pytz.common_timezones if wanted in name.lower()]


# Web app

def set_up_web_app() -> dict[str, str]:
    print("""
  The app is only reachable by your own devices, through Tailscale (free for personal use).
  Install it on this machine and on your phone: https://tailscale.com/download
""")
    login = ask("The login you use for Tailscale, usually an email address")
    print("""
  Playing older clips needs a Telegram API ID. Sign in to https://my.telegram.org, open
  "API development tools" and create an app. Any name will do.
""")
    while not (api_id := ask("api_id")).isdigit():
        print("  It only has digits.")
    while not re.fullmatch(r"[0-9a-f]{32}", api_hash := ask_secret("api_hash")):
        print("  It has 32 characters, from 0 to 9 and a to f.")
    return {"ALLOWED_TAILSCALE_LOGIN": login, "TELEGRAM_API_ID": api_id, "TELEGRAM_API_HASH": api_hash}


# Live view

async def set_up_live_view() -> dict[str, str]:
    print("""
  Create the project and the OAuth client first, as described in docs/live-view.md.
""")
    project = ask("Project ID from the Device Access Console")
    client_id = ask("OAuth client ID")
    client_secret = ask_secret("OAuth client secret")
    print(f"""
  Open this address, allow access to your camera, and continue to the end:

{live_view_sign_in(project, client_id)}

  You land on Google's home page. Copy its whole address from the address bar.
""")
    code = code_from(ask_secret("Paste the address"))
    refresh_token = await exchange_code(client_id, client_secret, code)
    live = LiveView(Credentials(project, client_id, client_secret, refresh_token))
    try:
        # Google also waits for this first request before it considers the access given.
        print(f"  Camera found: {(await live.find_camera()).name}.")
    except LiveViewFailed as error:
        raise TryAgain(f"{error}.")
    finally:
        await live.close()
    return {
        "GOOGLE_DEVICE_ACCESS_PROJECT": project,
        "GOOGLE_OAUTH_CLIENT_ID": client_id,
        "GOOGLE_OAUTH_CLIENT_SECRET": client_secret,
        "GOOGLE_OAUTH_REFRESH_TOKEN": refresh_token,
    }


def live_view_sign_in(project: str, client_id: str) -> str:
    return f"https://nestservices.google.com/partnerconnections/{project}/auth?" + urlencode({
        "redirect_uri": REDIRECT_URI,
        "access_type": "offline",
        "prompt": "consent",
        "client_id": client_id,
        "response_type": "code",
        "scope": "https://www.googleapis.com/auth/sdm.service",
    })


def code_from(address: str) -> str:
    codes = parse_qs(urlsplit(address).query).get("code")
    if not codes:
        raise TryAgain('That address has no "code=" in it. Copy it right after Google sends you to its home page.')
    return codes[0]


async def exchange_code(client_id: str, client_secret: str, code: str) -> str:
    try:
        async with ClientSession(timeout=TIMEOUT, trust_env=True) as session:
            async with session.post(GOOGLE_TOKEN_URL, data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": REDIRECT_URI,
            }) as response:
                answer = await response.json()
    except (ClientError, TimeoutError, ValueError):
        raise TryAgain("Google could not be reached.")
    if "refresh_token" not in answer:
        raise TryAgain(f"Google refused it ({answer.get('error', 'no reason given')}).")
    return answer["refresh_token"]


# The whole setup

async def step(env: EnvFile, title: str, names: tuple[str, ...], run: Callable, offer: Optional[str] = None) -> bool:
    """Runs one part of the setup and saves it at once. Returns whether that part is set up."""
    print(f"\n== {title}")
    if all(env.values().get(name) for name in names):
        if not confirm("Already set up. Change it?", False):
            return True
    elif offer and not confirm(offer, False):
        return False
    while True:
        try:
            result = run()
            env.save(await result if isinstance(result, Awaitable) else result)
            return True
        except TryAgain as error:
            print(f"\n  {error}")
            if offer and not confirm("Try again?", True):
                return False


async def main() -> None:
    env = EnvFile(SETUP_DIR / ".env", TEMPLATE)
    print("This writes your settings to .env in this folder. Each part is saved once it works,\n"
          "so you can stop with Ctrl+C and run this again.")
    await step(env, "Google account", ("GOOGLE_MASTER_TOKEN", "GOOGLE_USERNAME"), sign_in_to_google)
    await step(env, "Telegram", ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID"), set_up_telegram)
    await step(env, "Time zone", ("TIMEZONE",), ask_timezone)
    web_app = await step(env, "Web app (optional)", ("ALLOWED_TAILSCALE_LOGIN", "TELEGRAM_API_ID", "TELEGRAM_API_HASH"),
                         set_up_web_app, "Set up the web app, to browse clips on your phone?")
    if web_app:
        await step(env, "Live view (optional)",
                   ("GOOGLE_DEVICE_ACCESS_PROJECT", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN"),
                   set_up_live_view, "Set up live view? Google charges US$5 once for it.")

    print("\nDone. Start it with:\n\n  docker compose up -d")
    if web_app:
        print(f"  tailscale serve --bg {env.values().get('WEB_HOST_PORT', '4757')}\n\n"
              "The second command prints the app's address.")


def stop(*_) -> None:
    raise KeyboardInterrupt


if __name__ == "__main__":
    # asyncio's own Ctrl+C handling waits for the current question to be answered. With this, it leaves it alone.
    signal.signal(signal.SIGINT, stop)
    # These log addresses and answers, which can hold a token.
    for name in ("httpx", "httpcore", "telegram", "glocaltokens", "tools"):
        logging.getLogger(name).setLevel(logging.CRITICAL)
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, EOFError):
        sys.exit("\nStopped. The parts that were finished are saved. Run this again to continue.")
