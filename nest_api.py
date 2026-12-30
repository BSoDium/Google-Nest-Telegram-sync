import pytz
import datetime
from typing import Optional
from models import CameraEvent

import xml.etree.ElementTree as ET

# Without it, Google also leaves out the last second of a video that ends on a whole one.
DOWNLOAD_MARGIN = datetime.timedelta(milliseconds=100)


class NestDoorbellDevice(object):

    NEST_API_DOMAIN = "https://nest-camera-frontend.googleapis.com"

    EVENTS_URI = NEST_API_DOMAIN + "/dashmanifest/namespace/nest-phoenix-prod/device/{device_id}"
    DOWNLOAD_VIDEO_URI = NEST_API_DOMAIN + "/mp4clip/namespace/nest-phoenix-prod/device/{device_id}"

    def __init__(self, google_auth_connection, device_id, device_name, home_id="", agent=""):
        self._connection = google_auth_connection
        self._device_id = device_id
        self._device_name = device_name
        # Its ID in Google Home, which isn't that of its recordings.
        self._home_id = home_id
        # The service that brings it to Google Home, and knows it by the ID of its recordings.
        self._agent = agent

    def __parse_events(self, events_xml):        
        root = ET.fromstring(events_xml)
        periods = root.findall(".//{urn:mpeg:dash:schema:mpd:2011}Period")
        return [
            CameraEvent.from_attrib(period.attrib, self) for period in periods
        ]

    def __download_event_by_time(self, start_time, end_time):
        params = {
            "start_time" : int(start_time.timestamp()*1000), # 1707368737876
            "end_time" : int(end_time.timestamp()*1000), # 1707368757371
        }
        return self._connection.make_nest_get_request(
            self._device_id,
            NestDoorbellDevice.DOWNLOAD_VIDEO_URI, 
            params=params
        )
    
    @property
    def device_id(self):
        return self._device_id

    @property
    def device_name(self):
        return self._device_name

    def get_state(self) -> Optional[str]:
        """"on", "off" or "offline", or None if Google doesn't say."""
        return self._connection.get_camera_state(self._home_id)

    def switch(self, on: bool) -> None:
        self._connection.switch_camera(self._home_id, self._agent, self._device_id, on)

    def open_stream(self, offer: str) -> tuple[str, str]:
        """Google's answer to a WebRTC offer, and its name for the stream."""
        return self._connection.open_stream(self._home_id, self._device_id, offer)

    def extend_stream(self, stream: str) -> None:
        self._connection.extend_stream(self._device_id, stream)

    def end_stream(self, stream: str) -> None:
        self._connection.end_stream(self._device_id, stream)

    def set_talking(self, stream: str, on: bool) -> None:
        self._connection.set_talking(self._home_id, stream, on)

    def get_events(self, end_time: datetime.datetime, duration_minutes: int):
        start_time = end_time - datetime.timedelta(minutes=duration_minutes)
        params = {
            "start_time" : start_time.astimezone(pytz.timezone("UTC")).isoformat()[:-9]+"Z", # 2024-02-07T19:32:25.250Z
            "end_time" : end_time.astimezone(pytz.timezone("UTC")).isoformat()[:-9]+"Z", # 2024-02-08T19:32:25.250Z
            "types": 4, 
            "variant" : 2,
        }
        return self.__parse_events(
            self._connection.make_nest_get_request(
                self._device_id,
                NestDoorbellDevice.EVENTS_URI, 
                params=params
            )
        )
        
    def download_camera_event(self, camera_event : CameraEvent):
        return self.__download_event_by_time(
            camera_event.start_time,
            camera_event.end_time + DOWNLOAD_MARGIN
        )


# models.py can't import NestDoorbellDevice at runtime (circular import), so pydantic
# has to resolve the CameraEvent.device annotation here, once the class exists.
CameraEvent.model_rebuild()
