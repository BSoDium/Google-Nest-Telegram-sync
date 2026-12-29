import secrets
import string


def empty_offer() -> str:
    """A WebRTC offer that Google accepts but that nobody is behind, so no video ever follows.

    Google wants audio, video and application parts, in this order.
    """
    def letters(count: int) -> str:
        return "".join(secrets.choice(string.ascii_letters) for _ in range(count))

    transport = [
        "c=IN IP4 0.0.0.0",
        f"a=ice-ufrag:{letters(4)}",
        f"a=ice-pwd:{letters(24)}",
        "a=ice-options:trickle",
        f"a=fingerprint:sha-256 {secrets.token_bytes(32).hex(':').upper()}",
        "a=setup:actpass",
    ]
    media = ["a=rtcp:9 IN IP4 0.0.0.0", "a=recvonly", "a=rtcp-mux"]
    lines = [
        "v=0", f"o=- {secrets.randbits(62)} 2 IN IP4 127.0.0.1", "s=-", "t=0 0",
        "a=group:BUNDLE 0 1 2", "a=msid-semantic: WMS",
        "m=audio 9 UDP/TLS/RTP/SAVPF 111", *transport, "a=mid:0", *media,
        "a=rtpmap:111 opus/48000/2", "a=fmtp:111 minptime=10;useinbandfec=1",
        "m=video 9 UDP/TLS/RTP/SAVPF 102", *transport, "a=mid:1", *media,
        "a=rtcp-rsize", "a=rtpmap:102 H264/90000", "a=rtcp-fb:102 nack", "a=rtcp-fb:102 nack pli",
        "a=rtcp-fb:102 ccm fir", "a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
        "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", *transport, "a=mid:2",
        "a=sctp-port:5000", "a=max-message-size:262144",
    ]
    return "".join(f"{line}\r\n" for line in lines)
