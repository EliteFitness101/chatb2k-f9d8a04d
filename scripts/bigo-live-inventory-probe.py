#!/usr/bin/env python3
"""Full-inventory BIGO live probe. Read-only: no capture, archive, registry or publish writes."""
import base64, json, os, re, secrets, sys, time
from pathlib import Path
import requests
from streamlink.utils.crypto import encrypt_openssl

TOKEN_T="https://sec.bigo.sg/v1/webjs/t"
TOKEN_STATUS="https://sec.bigo.sg/v1/webjs/status"
ROOM_API="https://ta.bigo.tv/official_website/studio/getInternalStudioInfo"
KEY=b"undefinedval0x01"
HEADERS={"User-Agent":"Mozilla/5.0","Accept":"*/*"}

def cb():
    return f"jsonpcallback_{int(time.time()*1000)}_{secrets.randbelow(1000001)}"

def jsonp(text):
    m=re.match(r"jsonp\w+\((?P<json>.+?)\);",text,re.S)
    if not m: raise ValueError("invalid BIGO token JSONP")
    return json.loads(m.group("json"))

def truth(v):
    if isinstance(v,bool): return v
    if isinstance(v,(int,float)): return v != 0
    return str(v or "").strip().lower() in {"1","true","yes","online","alive","live"}

def get_token(session):
    r=session.get(TOKEN_T,params={"callback":cb()},timeout=15); r.raise_for_status()
    server_time=jsonp(r.text)["time"]
    payload={"dr":secrets.token_hex(16),"business":"bigolive-video","scene":"","at_time":server_time,"ver":"2.0"}
    encrypted=encrypt_openssl(json.dumps(payload,separators=(",",":")).encode(),KEY)
    r=session.get(TOKEN_STATUS,params={"callback":cb(),"data":base64.b64encode(encrypted).decode()},timeout=15)
    r.raise_for_status()
    token=jsonp(r.text).get("token")
    if not token: raise RuntimeError("BIGO token not issued")
    return token

def main():
    hosts=[x.strip() for x in Path(sys.argv[1]).read_text().splitlines() if x.strip()]
    cookie=os.environ.get("BIGO_COOKIE_HEADER","").strip()
    session=requests.Session(); session.headers.update(HEADERS)
    if cookie: session.headers["Cookie"]=cookie
    token=None
    token_error=None
    try:
        token=get_token(session)
    except Exception as exc:
        # Token service failures must not suppress the established unauthenticated
        # per-room fallback. No cookie, proxy, or egress settings are changed here.
        token_error=type(exc).__name__
    results=[]
    for i,host in enumerate(dict.fromkeys(hosts)):
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}",host): continue
        data={}
        method="legacy_api"
        errors=[]
        if token:
            try:
                r=session.post(ROOM_API,params={"siteId":host,"verify":"","token":token},timeout=15)
                r.raise_for_status()
                data=(r.json() or {}).get("data") or {}
                method="tokenized_api"
            except Exception as exc:
                status=getattr(getattr(exc,"response",None),"status_code",None)
                errors.append(f"HTTP{status}" if status else type(exc).__name__)
        hls=data.get("hls_src") or data.get("hlsSrc") or data.get("hls") or ""
        if not hls:
            try:
                r=session.post(ROOM_API,data={"siteId":host},timeout=12)
                r.raise_for_status()
                legacy=(r.json() or {}).get("data") or {}
                if legacy:
                    data=legacy
                    method="legacy_api"
                elif not data:
                    errors.append("LegacyResponseMissingRoomData")
            except Exception as exc:
                status=getattr(getattr(exc,"response",None),"status_code",None)
                errors.append(f"HTTP{status}" if status else type(exc).__name__)
        hls=data.get("hls_src") or data.get("hlsSrc") or data.get("hls") or ""
        live=truth(data.get("alive")) or bool(hls)
        if data:
            alive_value=data.get("alive")
            if live:
                probe_status="live"
            elif any(str(data.get(key) or "").strip().lower() in {"offline","ended","closed","not_live"}
                     for key in ("status","room_status","live_status","channel_status")):
                # Require an explicit room-status marker before excluding a host.
                # alive=false alone is not authoritative: BIGO may omit HLS for a
                # live room or return a stale alive flag.
                probe_status="offline"
            else:
                probe_status="unknown"
            results.append({"bigo_id":host,"display_name":data.get("nick_name") or host,
                            "is_live":live,"hls_available":bool(hls),
                            "probe_status":probe_status,
                            "discovery_method":method})
        else:
            # Missing optional cookies do not prove authentication is required.
            # Classify auth only when the upstream explicitly rejects the request.
            auth_rejected=any(str(e) in {"HTTP401","HTTP403"} for e in errors)
            results.append({"bigo_id":host,"display_name":host,"is_live":False,
                            "hls_available":False,
                            "probe_status":"auth_required" if auth_rejected else "probe_error",
                            "error_type":errors[-1] if errors else (token_error or "RoomDataUnavailable")})
        if i < len(hosts)-1: time.sleep(0.6)
    report={"status":"complete","tested":len(results),
            "token_available":bool(token),"token_error_type":token_error,
            "live_count":sum(x["is_live"] for x in results),
            "offline_count":sum(x["probe_status"]=="offline" for x in results),
            "unknown_count":sum(x["probe_status"]=="unknown" for x in results),
            "auth_required_count":sum(x["probe_status"]=="auth_required" for x in results),
            "error_count":sum(x["probe_status"]=="probe_error" for x in results),
            "results":results}
    print(json.dumps(report))
    if (report["error_count"] or report["unknown_count"] or report["auth_required_count"]) and report["live_count"]==0: raise SystemExit(2)

if __name__=="__main__":
    main()
