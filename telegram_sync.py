from nest_api import NestDoorbellDevice
from tools import logger, get_video_metadata
from known_events import KnownEvents
from models import CameraEvent

from gallery.caption import clip_caption
from gallery.compression import compress
from gallery.library import Library

from io import BytesIO
from typing import Optional
import asyncio
import datetime
import json
import os

from telegram import Bot, InputMediaVideo


# Google lists the last 3 hours, and an event can have begun long before.
REMEMBER_FOR = datetime.timedelta(hours=24)
# Beside the sent clips in the state file, whose other keys are event ids.
KNOWN_EVENTS_KEY = "known_events"


class TelegramEventsSync(object):

    STATE_FILE_PATH = os.getenv("STATE_FILE_PATH", "/data/sent_events.json")

    def __init__(self, telegram_bot_token, telegram_channel_id, timezone, nest_camera_devices, library: Optional[Library] = None) -> None:
        self._telegram_bot = Bot(token=telegram_bot_token)
        self._telegram_channel_id = telegram_channel_id
        self._timezone = timezone
        self._nest_camera_devices = nest_camera_devices
        self._library = library

        # Dict: event_id -> {"message_id": int, "duration_seconds": float, "timestamp": str}
        self._known_events = KnownEvents()
        self._sent_events = self._load_state()

    def _load_state(self) -> dict:
        """Load persisted dedup state from JSON file, pruning old entries."""
        if not os.path.exists(self.STATE_FILE_PATH):
            logger.info(
                f"No state file found at {self.STATE_FILE_PATH}, starting fresh")
            return {}
        try:
            with open(self.STATE_FILE_PATH, "r") as f:
                state = json.load(f)
            oldest = datetime.datetime.now(datetime.timezone.utc) - REMEMBER_FOR
            self._known_events = KnownEvents(state.pop(KNOWN_EVENTS_KEY, None), ended_after=oldest)
            cutoff = oldest.isoformat()
            pruned = {k: v for k, v in state.items() if v.get(
                "timestamp", "") > cutoff}
            removed = len(state) - len(pruned)
            if removed:
                logger.info(
                    f"Pruned {removed} expired entries from state file")
            logger.info(
                f"Loaded {len(pruned)} tracked events from {self.STATE_FILE_PATH}")
            return pruned
        except Exception as e:
            logger.warning(f"Failed to load state file: {e}, starting fresh")
            return {}

    def _save_state(self):
        """Persist dedup state to JSON file."""
        try:
            os.makedirs(os.path.dirname(self.STATE_FILE_PATH), exist_ok=True)
            # Replaced in one go: half a file would be read as none, and everything sent again.
            unfinished = f"{self.STATE_FILE_PATH}.new"
            with open(unfinished, "w") as f:
                json.dump({**self._sent_events, KNOWN_EVENTS_KEY: self._known_events.to_json()}, f, indent=2)
            os.replace(unfinished, self.STATE_FILE_PATH)
        except Exception as e:
            logger.warning(f"Failed to save state file: {e}")

    async def sync_single_nest_camera(self, nest_device: NestDoorbellDevice):

        logger.info(f"Syncing: {nest_device.device_id}")
        all_recent_camera_events: list[CameraEvent] = await asyncio.to_thread(
            nest_device.get_events,
            end_time=datetime.datetime.now(datetime.timezone.utc),
            # Maximum saved events is 3 hours (free plan)
            duration_minutes=3 * 60
        )

        logger.info(
            f"[{nest_device.device_id}] Received {len(all_recent_camera_events)} camera events")

        sent_new = 0
        edited = 0
        skipped = 0
        skipped_metadata = 0

        clips = [(clip, listed.start_time) for listed in all_recent_camera_events
                 for clip in self._known_events.whole(listed).clips()
                 if clip.end_time > listed.start_time]
        self._save_state()

        for camera_event_obj, available_from in clips:
            event_id = camera_event_obj.event_id
            partly_gone = camera_event_obj.start_time < available_from
            new_duration = camera_event_obj.duration_seconds
            existing = self._sent_events.get(event_id)

            if existing and (partly_gone or new_duration <= existing["duration_seconds"]):
                # Same or shorter duration, or Google no longer has all of it — nothing to do
                skipped += 1
                continue

            if self._library and self._library.was_deleted(nest_device.device_name, camera_event_obj.start_time):
                # Google still has it, but it must not be downloaded or sent again
                skipped += 1
                continue

            if partly_gone:
                camera_event_obj = CameraEvent(device=nest_device, start_time=available_from,
                                               duration=camera_event_obj.end_time - available_from)

            # Either a new event or an existing one with a longer duration
            is_update = existing is not None

            logger.debug(
                f"{'Updating' if is_update else 'Downloading'} camera event: {camera_event_obj}")
            # In a thread, like the other blocking calls: the web app shares this event loop.
            video_data = await asyncio.to_thread(
                nest_device.download_camera_event, camera_event_obj)
            if self._library:
                video_data = await asyncio.to_thread(compress, video_data, self._library.settings.current.quality)
            video_io = BytesIO(video_data)

            metadata = await asyncio.to_thread(get_video_metadata, video_data)
            logger.debug(f"Video metadata: {metadata}")
            caption = clip_caption(
                nest_device.device_name, camera_event_obj.start_time, self._timezone)

            # Guard against unreliable metadata — skip video, send text alert
            if not metadata["reliable"]:
                warning_msg = (
                    f"⚠️ {caption}: "
                    f"Video skipped (unreliable metadata — dimensions could not be determined)"
                )
                logger.warning(warning_msg)
                if not is_update:
                    # Only send a text alert for new events, not for updates of already-sent ones
                    await self._telegram_bot.send_message(
                        chat_id=self._telegram_channel_id,
                        text=warning_msg,
                        disable_notification=True,
                    )
                skipped_metadata += 1
                continue

            if is_update:
                # Edit existing message with updated (longer) video
                try:
                    video_media = InputMediaVideo(
                        media=video_io,
                        caption=caption,
                        width=metadata["width"],
                        height=metadata["height"],
                        duration=metadata["duration"],
                    )
                    await self._telegram_bot.edit_message_media(
                        media=video_media,
                        chat_id=self._telegram_channel_id,
                        message_id=existing["message_id"],
                    )
                    self._sent_events[event_id] = {
                        "message_id": existing["message_id"],
                        "duration_seconds": new_duration,
                        "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    }
                    self._save_state()
                    await self._add_to_library(existing["message_id"], nest_device, camera_event_obj, video_data, metadata)
                    edited += 1
                    logger.info(f"Edited message {existing['message_id']} with updated clip "
                                f"(duration {existing['duration_seconds']}s -> {new_duration}s)")
                except Exception as e:
                    logger.warning(
                        f"Failed to edit message {existing['message_id']}: {e}")
            else:
                # Send new video
                msg = await self._telegram_bot.send_video(
                    chat_id=self._telegram_channel_id,
                    video=video_io,
                    caption=caption,
                    width=metadata["width"],
                    height=metadata["height"],
                    duration=metadata["duration"],
                    disable_notification=True,
                )
                self._sent_events[event_id] = {
                    "message_id": msg.message_id,
                    "duration_seconds": new_duration,
                    "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                }
                self._save_state()
                await self._add_to_library(msg.message_id, nest_device, camera_event_obj, video_data, metadata)
                sent_new += 1
                logger.debug("Sent clip successfully")

        logger.info(
            f"[{nest_device.device_id}] Sent new: {sent_new}, edited: {edited}, "
            f"skipped (already sent): {skipped}, skipped (bad metadata): {skipped_metadata}"
        )

    async def _add_to_library(self, message_id, nest_device, camera_event, video_data, metadata):
        if self._library:
            await self._library.add(message_id, nest_device.device_name, camera_event.start_time,
                                    camera_event.duration, video_data, metadata)

    async def _note_state(self, nest_device):
        if not self._library:
            return
        try:
            state = await asyncio.to_thread(nest_device.get_state)
            if state:
                self._library.note_camera(nest_device.device_name, state)
        except Exception as e:
            # Its clips matter more, and that time then counts as not known.
            logger.warning(f"Could not read whether {nest_device.device_name} is on: {e!r}")

    async def sync(self):
        logger.info("Syncing all camera devices")
        for nest_device in self._nest_camera_devices:
            await self._note_state(nest_device)
            await self.sync_single_nest_camera(nest_device)
        if self._library:
            self._library.last_sync = datetime.datetime.now(datetime.timezone.utc)
