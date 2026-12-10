#!/usr/bin/env python3
"""Resolve a BIGO room using the historically verified tokenized web API flow.

Cookies are optional. This script only discovers room metadata and a signed HLS URL;
it does not capture, archive, publish, or persist credentials.
"""
import base64
import json
import os
import re
import secrets
import sys
import time

import requests

API = "https://ta.bigo.tv/official_website/studio/getInternalStudioInfo"
TOKEN_T = "https://sec.bigo.sg/v1/webjs/t"
TOKEN_STATUS = "https://sec.bigo.sg/v1/webjs/status"
KEY = b"undefinedval0x01"
UA = "Mozilla/5.0"


def headers(accept="*/*"):
    result = {"User-Agent": UA, "Accept": accept}
    cookie = os.environ.get("BIGO_COOKIE_HEADER", "").strip()
    if cookie:
        result["Cookie"] = cookie
    return result


def callback():
    return f"jsonpcallback_{int(time.time() * 1000)}_{secrets.randbelow(1000001)}"


def jsonp(body):
    match = re.match(r"jsonp\w+\((?P<json>.+?)\);", body, re.S)
    if not match:
        raise ValueError("invalid BIGO JSONP response")
    return json.loads(match.group("json"))


def resolve_token():
    response = requests.get(
        TOKEN_T, params={"callback": callback()}, headers=headers(), timeout=12
    )
    response.raise_for_status()
    server_time = jsonp(response.text)["time"]
    payload = {
        "dr": secrets.token_hex(16),
        "business": "bigolive-video",
        "scene": "",
        "at_time": server_time,
        "ver": "2.0",
    }
    from streamlink.utils.crypto import encrypt_openssl

    encrypted = encrypt_openssl(
        json.dumps(payload, separators=(",", ":")).encode(), KEY
    )
    response = requests.get(
        TOKEN_STATUS,
        params={"callback": callback(), "data": base64.b64encode(encrypted).decode()},
        headers=headers(),
        timeout=12,
    )
    response.raise_for_status()
    return jsonp(response.text)["token"]


def build(data, host):
    return {
        "alive": bool(
            data.get("alive")
            or data.get("hls_src")
            or data.get("hlsSrc")
            or data.get("hls")
        ),
        "name": data.get("nick_name") or host,
        "title": data.get("roomTopic")
        or data.get("gameTitle")
        or "BIGO Live Highlight",
        "room_id": data.get("roomId") or host,
        "hls_src": data.get("hls_src")
        or data.get("hlsSrc")
        or data.get("hls")
        or "",
    }


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: bigo-room-resolver.py HOST_ID")
    host = sys.argv[1].strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}", host):
        raise SystemExit("invalid BIGO host ID")
    try:
        token = resolve_token()
        response = requests.post(
            API,
            params={"siteId": host, "verify": "", "token": token},
            headers=headers("application/json"),
            timeout=15,
        )
        response.raise_for_status()
        result = build(response.json().get("data") or {}, host)
        result["discovery_method"] = "bigo_tokenized_api"
        if result["hls_src"]:
            print(json.dumps(result))
            return

        # Keep the historically used unauthenticated endpoint as a bounded fallback.
        response = requests.post(
            API, data={"siteId": host}, headers=headers("application/json"), timeout=12
        )
        response.raise_for_status()
        result = build(response.json().get("data") or {}, host)
        result["discovery_method"] = "bigo_legacy_api"
        print(json.dumps(result))
    except Exception as exc:
        try:
            response = requests.post(
                API,
                data={"siteId": host},
                headers=headers("application/json"),
                timeout=12,
            )
            response.raise_for_status()
            result = build(response.json().get("data") or {}, host)
            result["discovery_method"] = "bigo_legacy_api"
            if result["hls_src"]:
                print(json.dumps(result))
                return
        except Exception:
            pass
        print(
            json.dumps(
                {
                    "alive": False,
                    "name": host,
                    "title": "BIGO Live Highlight",
                    "room_id": host,
                    "hls_src": "",
                    "discovery_error": f"{type(exc).__name__}: {exc}",
                }
            )
        )


if __name__ == "__main__":
    main()
