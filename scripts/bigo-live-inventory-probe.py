#!/usr/bin/env python3
"""Full-inventory BIGO live probe. Read-only: no capture, archive, registry or publish writes."""
import json, os, re, sys, time
from pathlib import Path
import requests

ROOM_API="https://ta.bigo.tv/official_website/studio/getInternalStudioInfo"
HEADERS={"User-Agent":"Mozilla/5.0","Accept":"*/*"}

def truth(v):
    if isinstance(v,bool): return v
    if isinstance(v,(int,float)): return v != 0
    return str(v or "").strip().lower() in {"1","true","yes","online","alive","live"}

def main():
    hosts=[x.strip() for x in Path(sys.argv[1]).read_text().splitlines() if x.strip()]
    cookie=os.environ.get("BIGO_COOKIE_HEADER","").strip()
    session=requests.Session(); session.headers.update(HEADERS)
    if cookie: session.headers["Cookie"]=cookie
    results=[]
    for i,host in enumerate(dict.fromkeys(hosts)):
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}",host): continue
        data={}
        method="legacy_api"
        errors=[]
        try:
            r=session.post(ROOM_API,data={"siteId":host},timeout=12)
            r.raise_for_status()
            data=(r.json() or {}).get("data") or {}
            if not data:
                errors.append("LegacyResponseMissingRoomData")
        except Exception as exc:
            status=getattr(getattr(exc,"response",None),"status_code",None)
            errors.append(f"HTTP{status}" if status else type(exc).__name__)
        hls=data.get("hls_src") or data.get("hlsSrc") or data.get("hls") or ""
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
                            "error_type":errors[-1] if errors else "RoomDataUnavailable"})
        if i < len(hosts)-1: time.sleep(0.6)
    report={"status":"complete","tested":len(results),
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
