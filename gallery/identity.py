from email.header import decode_header, make_header
from typing import Mapping, Optional
from urllib.parse import urlsplit

IDENTITY_HEADER = "Tailscale-User-Login"
NAME_HEADER = "Tailscale-User-Name"
PICTURE_HEADER = "Tailscale-User-Profile-Pic"
TAILNET_SUFFIX = ".ts.net"


def _decoded(value: str) -> str:
    """Tailscale writes non-ASCII names as "=?utf-8?q?=C3=89lodie?="."""
    try:
        return str(make_header(decode_header(value)))
    except (LookupError, ValueError):
        return value


def _https_url(value: Optional[str]) -> Optional[str]:
    try:
        return value if value and urlsplit(value).scheme == "https" else None
    except ValueError:
        return None


def _tailnet(host: Optional[str]) -> Optional[str]:
    """`<service>.<tailnet>.ts.net` without the service."""
    name = (host or "").split(",")[0].strip().split(":")[0].lower()
    tailnet = name.partition(".")[2]
    return tailnet if tailnet.endswith(TAILNET_SUFFIX) else None


def signed_in_user(headers: Mapping[str, str]) -> dict:
    """Who Tailscale Serve says is asking. Only for display, after the login was checked."""
    login = _decoded(headers[IDENTITY_HEADER])
    return {
        "login": login,
        "name": _decoded(headers.get(NAME_HEADER, "")) or login,
        "pictureUrl": _https_url(headers.get(PICTURE_HEADER)),
        "tailnet": _tailnet(headers.get("X-Forwarded-Host")),
    }
