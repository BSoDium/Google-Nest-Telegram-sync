from typing import Optional

from telethon import TelegramClient
from telethon.errors import FileReferenceExpiredError
from telethon.tl.functions.channels import GetFullChannelRequest
from telethon.tl.types import Message

from gallery.clip_store import Clip

REQUEST_SIZE = 512 * 1024
SECONDS_PER_DAY = 24 * 60 * 60


class ArchiveUnavailable(Exception):
    """Telegram can't be reached, or no API ID is configured."""


class ClipDeleted(Exception):
    """The message is no longer in the channel."""


class TelegramArchive:
    """Reads videos back from the channel.

    Uses the client API (MTProto) with the bot's own token, since the bot API
    refuses to download files over 20 MB, which is less than a one-minute clip.
    """

    def __init__(self, api_id: int, api_hash: str, bot_token: str, channel_id: str, session_path: str) -> None:
        self._client = TelegramClient(session_path, api_id, api_hash, receive_updates=False)
        self._bot_token = bot_token
        self._channel_id = int(channel_id) if channel_id.lstrip("-").isdigit() else channel_id
        self._channel = None
        self._documents: dict[int, tuple[str, object]] = {}

    async def connect(self) -> None:
        await self._client.start(bot_token=self._bot_token)
        self._channel = await self._client.get_input_entity(self._channel_id)

    async def close(self) -> None:
        await self._client.disconnect()

    @property
    def connected(self) -> bool:
        return self._channel is not None and self._client.is_connected()

    async def messages(self, ids: list[int]) -> dict[int, Message]:
        """The messages that exist among `ids`."""
        await self._ensure_connected()
        found = await self._client.get_messages(self._channel, ids=ids)
        return {message.id: message for message in found if isinstance(message, Message)}

    async def delete(self, ids: list[int]) -> None:
        await self._ensure_connected()
        await self._client.delete_messages(self._channel, ids)
        # What is known of them would still let their videos be read.
        for message_id in ids:
            self._documents.pop(message_id, None)

    async def auto_delete_days(self) -> Optional[int]:
        """The channel's own auto-delete timer. Telegram doesn't let bots change it."""
        await self._ensure_connected()
        channel = await self._client(GetFullChannelRequest(self._channel))
        seconds = channel.full_chat.ttl_period
        return seconds // SECONDS_PER_DAY if seconds else None

    async def thumbnail(self, message: Message) -> Optional[bytes]:
        return await self._client.download_media(message, bytes, thumb=-1)

    async def read(self, clip: Clip, offset: int, length: int) -> bytes:
        try:
            return await self._read(await self._document(clip), offset, length)
        except FileReferenceExpiredError:
            self._documents.pop(clip.message_id, None)
            return await self._read(await self._document(clip), offset, length)

    async def _read(self, document, offset: int, length: int) -> bytes:
        data = bytearray()
        async for chunk in self._client.iter_download(document, offset=offset, request_size=REQUEST_SIZE):
            data += chunk
            if len(data) >= length:
                break
        return bytes(data[:length])

    async def _document(self, clip: Clip):
        await self._ensure_connected()
        version, document = self._documents.get(clip.message_id, (None, None))
        if version != clip.version:
            message = (await self.messages([clip.message_id])).get(clip.message_id)
            if message is None or message.document is None:
                raise ClipDeleted(clip.message_id)
            document = message.document
            self._documents[clip.message_id] = (clip.version, document)
        return document

    async def _ensure_connected(self) -> None:
        if self._channel is None:
            raise ArchiveUnavailable()
        # The client stops trying to reconnect by itself after a long outage.
        if not self._client.is_connected():
            await self._client.connect()
