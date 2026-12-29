from dotenv import load_dotenv

load_dotenv()  # take environment variables from .env.

from tools import logger
from google_auth_wrapper import GoogleConnection
from telegram_sync import TelegramEventsSync
from gallery.service import start_gallery

import os
import sys
import datetime
import asyncio
import requests
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from glocaltokens.exceptions import AuthenticationError, HomegraphError


GOOGLE_MASTER_TOKEN = os.getenv("GOOGLE_MASTER_TOKEN")
GOOGLE_USERNAME = os.getenv("GOOGLE_USERNAME")

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHANNEL_ID = os.getenv("TELEGRAM_CHANNEL_ID")

TIMEZONE = os.getenv("TIMEZONE") or "Europe/Paris"

SETUP_COMMAND = "docker compose run --rm setup"

REFRESH_EVERY_X_MINUTES=2


def missing_settings() -> list[str]:
    required = ("GOOGLE_MASTER_TOKEN", "GOOGLE_USERNAME", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID")
    return [name for name in required if not os.getenv(name)]


def find_cameras() -> list:
    try:
        cameras = GoogleConnection(GOOGLE_MASTER_TOKEN, GOOGLE_USERNAME).get_nest_camera_devices()
    except ValueError:
        sys.exit(f"GOOGLE_MASTER_TOKEN is not a valid token. Get one with: {SETUP_COMMAND}")
    except AuthenticationError as error:
        sys.exit(f"Google refused the sign-in ({error.error}). Sign in again with: {SETUP_COMMAND}")
    except (HomegraphError, requests.RequestException) as error:
        sys.exit(f"The list of cameras could not be read from Google: {error}")
    if cameras:
        logger.info(f"Cameras found: {', '.join(camera.device_name for camera in cameras)}")
    else:
        logger.warning(f"No Nest camera found for {GOOGLE_USERNAME}. Check that this account sees one in the Google Home app.")
    return cameras


async def main():
    if missing := missing_settings():
        sys.exit(f"Not set up yet, {', '.join(missing)} missing. Run: {SETUP_COMMAND}")

    logger.info("Welcome to the Google Nest Doorbell <-> Telegram Syncer")

    nest_camera_devices = find_cameras()

    library, _gallery = await start_gallery(TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, TIMEZONE, nest_camera_devices)

    tes = TelegramEventsSync(
        telegram_bot_token=TELEGRAM_BOT_TOKEN, 
        telegram_channel_id=TELEGRAM_CHANNEL_ID, 
        timezone=TIMEZONE,
        nest_camera_devices=nest_camera_devices,
        library=library
    )

    logger.info("Initialized a Telegram Syncer")

    # Schedule the job to run every x minutes
    scheduler = AsyncIOScheduler()
    scheduler.add_job(
        tes.sync, 
        'interval', 
        minutes=REFRESH_EVERY_X_MINUTES, 
        next_run_time=datetime.datetime.now() + datetime.timedelta(seconds=10)
    )
    scheduler.start()

    try:
        await asyncio.get_event_loop().create_future()  # keep the loop running forever
    except (KeyboardInterrupt, SystemExit):
        pass

if __name__ == "__main__":
    asyncio.run(main())
