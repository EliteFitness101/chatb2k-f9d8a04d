#!/usr/bin/env bash
set -euo pipefail
for BIN in python3 curl ffmpeg streamlink; do
  command -v "$BIN" >/dev/null 2>&1 || { echo "::error::Missing required capture binary: $BIN" >&2; exit 127; }
done
: "${BLOB_READ_WRITE_TOKEN:?BLOB_READ_WRITE_TOKEN is required for Vercel Blob media delivery}"

HOST_INPUT="${1:-}"
SOURCE_OVERRIDE="${2:-}"
if [ -z "$HOST_INPUT" ]; then exit 2; fi

# Normalize a host identifier before using it in filesystem paths. Registry inputs may
# contain a full BIGO URL (for example https://www.bigo.tv/snow254); keep that URL as
# source provenance, but use only its final path segment as the room identifier.
HOST="$(python3 - "$HOST_INPUT" <<'PYHOST'
import re,sys
from urllib.parse import urlparse
value=sys.argv[1].strip()
if value.startswith(("https://","http://")):
    parsed=urlparse(value)
    value=parsed.path.rstrip("/").split("/")[-1]
value=value.strip()
if not value or value in {".",".."} or not re.fullmatch(r"[A-Za-z0-9_.-]{1,128}",value):
    raise SystemExit("Invalid BIGO host identifier")
print(value)
PYHOST
)"
SAFE_HOST="$(printf '%s' "$HOST" | tr -c 'A-Za-z0-9._-' '_')"

# Vercel Blob is the primary media-delivery store; Dropbox is the verified durable archive. Google Drive remains secondary.
HOST_ROOT="/ResoFit/BIGO/hosts/${SAFE_HOST}"
# Recover a source URL that the workflow fallback accidentally double-prefixed.
# Preserve the BIGO page URL; a bare room ID is not a valid Streamlink URL.

RESULT="/tmp/bigo-results/${SAFE_HOST}.json"
RAW="/tmp/bigo-${SAFE_HOST}-raw.mp4"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="/tmp/bigo-${SAFE_HOST}-${TS}.mp4"
COVER="/tmp/bigo-${SAFE_HOST}-${TS}.jpg"
GBP_FILE="/tmp/bigo-${SAFE_HOST}-${TS}-google-business.mp4"
LOG="/tmp/streamlink-${SAFE_HOST}.log"
rm -f "$RESULT" "$RAW" "$FILE" "$COVER" "$GBP_FILE"


# Secondary Google Drive archive. Blob + Dropbox remain primary; Drive errors are reported
# without suppressing an otherwise verified Blob/Dropbox capture or changing publish policy.
drive_put() {
  local SRC="$1" CLASS="$2" MIME="$3" NAME="$4"
  local SESSION UPLOAD_URL UPLOAD_RESULT FILE_ID SIZE MD5 VERIFY
  SESSION="$(python3 -c 'import json,sys; print(json.dumps({"action":"session","name":sys.argv[1],"mimeType":sys.argv[2],"archiveClass":sys.argv[3],"hostId":sys.argv[4]}))' "$NAME" "$MIME" "$CLASS" "$HOST")"
  if ! SESSION="$(curl --fail --silent --show-error --retry 2 --retry-delay 1 -X POST "$DRIVE_UPLOAD_URL" -H "Authorization: Bearer $CHATB2K_LIVE_INGEST_KEY" -H "Content-Type: application/json" --data "$SESSION")"; then
    echo "Drive upload-session request failed; retaining verified Dropbox archive." >&2
    return 1
  fi
  UPLOAD_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("uploadUrl",""))' <<< "$SESSION")" || {
    echo "Drive upload-session response was not valid JSON; retaining verified Dropbox archive." >&2
    return 1
  }
  if [[ "$UPLOAD_URL" != https://www.googleapis.com/upload/drive/* ]]; then
    echo "Drive upload-session response did not contain a valid Google resumable-upload URL; retaining verified Dropbox archive." >&2
    return 1
  fi
  if ! UPLOAD_RESULT="$(curl --fail --silent --show-error --retry 2 --retry-delay 1 -X PUT "$UPLOAD_URL" -H "Content-Type: $MIME" --data-binary "@$SRC")"; then
    echo "Drive media upload failed; retaining verified Dropbox archive." >&2
    return 1
  fi
  FILE_ID="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("id",""))' <<< "$UPLOAD_RESULT")" || {
    echo "Drive media upload response was not valid JSON; retaining verified Dropbox archive." >&2
    return 1
  }
  [ -n "$FILE_ID" ] || { echo "Drive upload response did not include a file ID" >&2; return 1; }
  SIZE="$(stat -c '%s' "$SRC")"
  MD5="$(md5sum "$SRC" | awk '{print $1}')"
  VERIFY="$(python3 -c 'import json,sys; print(json.dumps({"action":"verify","fileId":sys.argv[1],"expectedSize":int(sys.argv[2]),"expectedMd5":sys.argv[3]}))' "$FILE_ID" "$SIZE" "$MD5")"
  VERIFY="$(curl --fail --silent --show-error --retry 2 --retry-delay 1 -X POST "$DRIVE_UPLOAD_URL" -H "Authorization: Bearer $CHATB2K_LIVE_INGEST_KEY" -H "Content-Type: application/json" --data "$VERIFY")"
  python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("checksumVerified") is True; print(d.get("fileId","") + chr(9) + d.get("webViewLink",""))' <<< "$VERIFY"
}

BIGO_ROOM_URL="https://www.bigo.tv/${HOST}"
SOURCE_URL="${BIGO_ROOM_URL}"
# Resolve BIGO room state through the authenticated production Supabase Edge Function.
# The function's region is selected explicitly.
: "${OIDC_TOKEN:?OIDC_TOKEN is required for BIGO room discovery}"
: "${PIPELINE_URL:?PIPELINE_URL is required for BIGO room discovery}"
# Restore the historically working direct BIGO web-token + room-info resolver first.
# This path is cookie-optional and does not depend on the regional Supabase resolver.
TOKEN_INFO="$(python3 - "$HOST" "${BIGO_COOKIE_HEADER:-}" <<'PYTOKEN'
import base64,json,secrets,sys,time,re,requests
host=sys.argv[1].strip()
cookie=sys.argv[2].strip()
API="https://ta.bigo.tv/official_website/studio/getInternalStudioInfo"
TOKEN_T="https://sec.bigo.sg/v1/webjs/t"
TOKEN_STATUS="https://sec.bigo.sg/v1/webjs/status"
KEY=b"undefinedval0x01"
token_headers={"User-Agent":"Mozilla/5.0","Accept":"*/*"}
api_headers={"User-Agent":"Mozilla/5.0","Accept":"application/json"}
if cookie:
    token_headers["Cookie"]=cookie
    api_headers["Cookie"]=cookie
def callback():
    return f"jsonpcallback_{int(time.time()*1000)}_{secrets.randbelow(1000001)}"
def jsonp(raw):
    match=re.match(r"jsonp\w+\((?P<json>.+?)\);",raw,re.S)
    if not match:
        raise ValueError("invalid BIGO JSONP response")
    return json.loads(match.group("json"))
def build(data,method):
    return {"alive":bool(data.get("alive") or data.get("hls_src") or data.get("hlsSrc") or data.get("hls")),
      "name":data.get("nick_name") or data.get("clientBigoId") or host,
      "title":data.get("roomTopic") or data.get("gameTitle") or "BIGO Live Highlight",
      "room_id":data.get("roomId") or host,
      "hls_src":data.get("hls_src") or data.get("hlsSrc") or data.get("hls") or "",
      "discovery_method":method}
try:
    tr=requests.get(TOKEN_T,params={"callback":callback()},headers=token_headers,timeout=12)
    tr.raise_for_status()
    token_time=jsonp(tr.text)["time"]
    payload={"dr":secrets.token_hex(16),"business":"bigolive-video","scene":"","at_time":token_time,"ver":"2.0"}
    from streamlink.utils.crypto import encrypt_openssl
    encrypted=encrypt_openssl(json.dumps(payload,separators=(",",":")).encode(),KEY)
    sr=requests.get(TOKEN_STATUS,params={"callback":callback(),"data":base64.b64encode(encrypted).decode()},headers=token_headers,timeout=12)
    sr.raise_for_status()
    token=jsonp(sr.text)["token"]
    response=requests.post(API,params={"siteId":host,"verify":"","token":token},headers=api_headers,timeout=15)
    response.raise_for_status()
    result=build(response.json().get("data") or {},"bigo_tokenized_api")
    if result["hls_src"]:
        print(json.dumps(result)); raise SystemExit(0)
except Exception:
    pass
try:
    response=requests.post(API,data={"siteId":host},headers=api_headers,timeout=12)
    response.raise_for_status()
    print(json.dumps(build(response.json().get("data") or {},"bigo_legacy_api")))
except Exception:
    print("{}")
PYTOKEN
)"
TOKEN_INFO_HLS="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("hls_src",""))' "$TOKEN_INFO" 2>/dev/null || true)"
if [ -n "$TOKEN_INFO_HLS" ]; then
  INFO="$TOKEN_INFO"
  INFO_STATUS="200"
  echo "::notice::BIGO host $HOST resolved through historical cookie-optional tokenized room-info API"
else
  # Retain the production regional resolver as a secondary source, never as the
  # sole resolver or a prerequisite for the historical direct BIGO path.
  INFO_REQUEST="$(python3 - "$HOST" "${BIGO_COOKIE_HEADER:-}" <<'PYINFO'
import json,sys
print(json.dumps({"action":"resolve_bigo_room","host_id":sys.argv[1],"cookie_header":sys.argv[2]}))
PYINFO
)"
  INFO_RESPONSE_FILE="$(mktemp)"
  INFO_STATUS="$(curl --silent --show-error --retry 2 --retry-delay 1 \
    -o "${INFO_RESPONSE_FILE}" -w "%{http_code}" \
    -X POST "${PIPELINE_URL}" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer ${OIDC_TOKEN}" \
    -H "x-region: ap-southeast-1" \
    --data-binary "${INFO_REQUEST}")"
  INFO="$(cat "${INFO_RESPONSE_FILE}")"
  rm -f "${INFO_RESPONSE_FILE}"
  if [ "${INFO_STATUS}" != "200" ]; then
    INFO_DIAGNOSTIC="$(python3 - "${INFO}" <<'PYDIAG'
import json, re, sys
raw = sys.argv[1]
try:
    data = json.loads(raw)
    print(json.dumps({k: data.get(k) for k in ("error", "detail", "region", "upstream_code", "upstream_info") if data.get(k) is not None}))
except Exception:
    print("non_json_response=" + re.sub(r"\\s+", " ", raw)[:160])
PYDIAG
)"
    echo "::warning::BIGO regional resolver HTTP ${INFO_STATUS}: ${INFO_DIAGNOSTIC}; continuing with cookie-optional Streamlink BIGO discovery and identity-matched source fallback."
    INFO='{}'
  fi
fi
echo "::notice::Historical cookie-optional BIGO room-info fallback enabled for this host"
# Restore the historical unauthenticated room-info fallback. The token endpoint can
# reject token issuance while the legacy public room-info endpoint still returns HLS.
# Cookies remain optional; this fallback never requires BIGO_SESSION_COOKIE.
if [ -z "$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("hls_src",""))' "$INFO")" ]; then
  LEGACY_INFO="$(python3 - "$HOST" "${BIGO_COOKIE_HEADER:-}" <<'PYLEGACY'
import json,sys
import requests
host=sys.argv[1].strip()
cookie=sys.argv[2].strip()
headers={"User-Agent":"Mozilla/5.0","Accept":"application/json"}
if cookie:
    headers["Cookie"]=cookie
try:
    response=requests.post(
        "https://ta.bigo.tv/official_website/studio/getInternalStudioInfo",
        data={"siteId":host},
        headers=headers,
        timeout=12,
    )
    response.raise_for_status()
    data=response.json().get("data") or {}
    result={
        "alive":bool(data.get("alive") or data.get("hls_src") or data.get("hlsSrc") or data.get("hls")),
        "name":data.get("nick_name") or data.get("clientBigoId") or host,
        "title":data.get("roomTopic") or data.get("gameTitle") or "BIGO Live Highlight",
        "room_id":data.get("roomId") or host,
        "hls_src":data.get("hls_src") or data.get("hlsSrc") or data.get("hls") or "",
        "discovery_method":"bigo_legacy_api",
    }
    print(json.dumps(result))
except Exception as exc:
    print(json.dumps({"alive":False,"name":host,"title":"BIGO Live Highlight","room_id":host,"hls_src":"","discovery_method":"bigo_legacy_api","discovery_error":type(exc).__name__}))
PYLEGACY
  )"
  LEGACY_HLS="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("hls_src",""))' "$LEGACY_INFO")"
  if [ -n "$LEGACY_HLS" ]; then
    INFO="$LEGACY_INFO"
    echo "::notice::BIGO host $HOST resolved through historical cookie-optional legacy room-info fallback"
  else
    echo "::notice::BIGO host $HOST legacy room-info fallback returned no HLS manifest"
  fi
fi

NAME="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("name","BIGO Host"))' "$INFO")"
TITLE="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("title","BIGO Live Highlight"))' "$INFO")"
STREAM_URL="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("hls_src",""))' "$INFO")"
# Prefer freshly discovered HLS over a cached/expiring registry source URL.
# Keep the registry URL as fallback provenance, but do not let it block current
# room discovery when BIGO rotates its signed playback URL.
if [ -n "$STREAM_URL" ]; then
  SOURCE_URL="$STREAM_URL"
  echo "::notice::BIGO host $HOST using freshly discovered HLS source"
fi
CAPTURE_OK=0
# Capture up to the pipeline's verified 180-second master limit. The default is
# three minutes per host; the enclosing 60-minute workflow can process the full
# 85-host inventory in bounded batches at the established eight-worker setting.
CAPTURE_DURATION_SECONDS="${BIGO_CAPTURE_DURATION_SECONDS:-180}"
if ! [[ "${CAPTURE_DURATION_SECONDS}" =~ ^[1-9][0-9]*$ ]] || [ "${CAPTURE_DURATION_SECONDS}" -gt 180 ]; then
  echo "::error::BIGO capture duration must be an integer from 1 to 180 seconds."
  exit 1
fi
FFMPEG_DURATION_ARGS=(-t "${CAPTURE_DURATION_SECONDS}")
CAPTURE_TIMEOUT_SECONDS=$((CAPTURE_DURATION_SECONDS + 30))
# BIGO began requiring authenticated sessions for some rooms. Read a private session cookie
# from GitHub Actions secrets; never log it or store it in capture metadata.
CURL_COOKIE_ARGS=()
STREAMLINK_COOKIE_ARGS=()
FFMPEG_COOKIE_ARGS=()
if [ -n "${BIGO_COOKIE_HEADER:-}" ]; then
  STREAMLINK_COOKIE_ARGS=(--http-header "Cookie=${BIGO_COOKIE_HEADER}")
  CURL_COOKIE_ARGS=(-H "Cookie: ${BIGO_COOKIE_HEADER}")
  FFMPEG_COOKIE_ARGS=(-headers "Cookie: ${BIGO_COOKIE_HEADER}"$'\r\n')
fi
# Bounded retries: isolate transient room/network failures to this host.
for ATTEMPT in 1 2; do
  rm -f "$RAW"
  echo "::notice::BIGO host $HOST capture attempt $ATTEMPT/2 (Streamlink)"
  set +e
  timeout "${CAPTURE_TIMEOUT_SECONDS}s" python3 scripts/bigo-streamlink-capture.py "$HOST" "$STREAM_URL" 2>"$LOG" | ffmpeg -hide_banner -loglevel error -i pipe:0 "${FFMPEG_DURATION_ARGS[@]}" -map 0:v:0 -map 0:a:0? -af aresample=async=1:first_pts=0 -c:v libx264 -preset veryfast -crf 23 -r 30 -fps_mode cfr -pix_fmt yuv420p -c:a aac -ar 48000 -movflags +faststart "$RAW"
  PIPE_RC=("${PIPESTATUS[@]}")
  CAPTURE_RC="${PIPE_RC[0]:-1}"
  FFMPEG_RC="${PIPE_RC[1]:-1}"
  set -e
  if [ "$FFMPEG_RC" -eq 0 ] && [ -s "$RAW" ]; then CAPTURE_OK=1; break; fi
  sleep "$ATTEMPT"
done
# A signed /sid/ URL is session-scoped and may point at a different room than HOST.
# Never capture from it as a fallback: that can misattribute another host's live stream.
# Keep the shortlink fallback only; canonical room/HLS discovery remains the source of truth.
if [ "$CAPTURE_OK" -ne 1 ] && [ -n "$SOURCE_OVERRIDE" ] && [[ "$SOURCE_OVERRIDE" == https://slink.bigovideo.tv/* ]]; then
  echo "::notice::BIGO host $HOST trying supplied source URL directly"
  for ATTEMPT in 1 2; do
    rm -f "$RAW"
    set +e
    timeout "${CAPTURE_TIMEOUT_SECONDS}s" curl "${CURL_COOKIE_ARGS[@]}" -L --fail --silent --show-error --retry 2 --retry-delay 1 "$SOURCE_OVERRIDE" | ffmpeg -hide_banner -loglevel error -i pipe:0 "${FFMPEG_DURATION_ARGS[@]}" -map 0:v:0 -map 0:a:0? -af aresample=async=1:first_pts=0 -c:v libx264 -preset veryfast -crf 23 -r 30 -fps_mode cfr -pix_fmt yuv420p -c:a aac -ar 48000 -movflags +faststart "$RAW"
    PIPE_RC=("${PIPESTATUS[@]}")
    CURL_RC="${PIPE_RC[0]:-1}"
    FFMPEG_RC="${PIPE_RC[1]:-1}"
    set -e
    if [ "$FFMPEG_RC" -eq 0 ] && [ -s "$RAW" ]; then CAPTURE_OK=1; break; fi
    sleep "$ATTEMPT"
  done
fi
# Direct HLS is the fallback when Streamlink cannot resolve or capture the room.
# Signed BIGO /sid/ pages and room pages may embed a current HLS manifest even when
# the tokenized room-info API omits its token field.
PAGE_URL=""
PAGE_KIND=""
if [ "$CAPTURE_OK" -ne 1 ] && [[ "$BIGO_ROOM_URL" == https://www.bigo.tv/* ]]; then
  # Signed /sid/ registry URLs expire and Streamlink cannot treat them as room pages.
  # Always inspect the canonical room URL for fresh HLS; retain the signed URL only
  # as a secondary direct-capture attempt and provenance input.
  PAGE_URL="$BIGO_ROOM_URL"
  PAGE_KIND="canonical room page"
fi
if [ -n "$PAGE_URL" ]; then
  PAGE="/tmp/bigo-${HOST}-page.html"
  rm -f "$PAGE"
  if curl -A "Mozilla/5.0" "${CURL_COOKIE_ARGS[@]}" -L --fail --silent --show-error --retry 2 --retry-delay 1 "$PAGE_URL" -o "$PAGE"; then
    DISCOVERED_HLS="$(python3 - "$PAGE" <<'PY'
import re,sys
p=sys.argv[1]
try:
    s=open(p,errors="replace").read()
except Exception:
    s=""
s=s.replace("\\\\/","/").replace("\\u0026","&")
urls=re.findall(r"""https?://[^\s"'<>]+m3u8[^\s"'<>]*""",s,re.I)
urls=[u for u in urls if u.startswith("https://")]
print(urls[0] if urls else "")
PY
    )"
    if [ -n "$DISCOVERED_HLS" ]; then
      STREAM_URL="$DISCOVERED_HLS"
      echo "::notice::BIGO host $HOST discovered HLS manifest from $PAGE_KIND"
    else
      echo "::notice::BIGO host $HOST $PAGE_KIND contained no discoverable HLS manifest"
    fi
  fi
  rm -f "$PAGE"
fi
# A supplied BIGO /sid/ page is only a playback-discovery fallback when its h= identity
# exactly matches the requested host. Never treat the signed URL as canonical provenance.
if [ "$CAPTURE_OK" -ne 1 ] && [ -n "$SOURCE_OVERRIDE" ]; then
  SID_MATCH="$(python3 - "$SOURCE_OVERRIDE" "$HOST" <<'PYSID'
import sys
from urllib.parse import urlparse,parse_qs
try:
 u=urlparse(sys.argv[1]); q=parse_qs(u.query)
 ok=(u.scheme=="https" and u.hostname=="www.bigo.tv" and u.path.startswith("/sid/") and q.get("h",[""])[0].strip().lower()==sys.argv[2].strip().lower())
 print("yes" if ok else "no")
except Exception:
 print("no")
PYSID
)"
  if [ "$SID_MATCH" = "yes" ]; then
    SID_PAGE="/tmp/bigo-${HOST}-sid-page.html"
    if curl -A "Mozilla/5.0" "${CURL_COOKIE_ARGS[@]}" -L --fail --silent --show-error --retry 1 --retry-delay 1 "$SOURCE_OVERRIDE" -o "$SID_PAGE"; then
      DISCOVERED_HLS="$(python3 - "$SID_PAGE" <<'PYSIDHLS'
import re,sys
try: s=open(sys.argv[1],errors="replace").read()
except Exception: s=""
s=s.replace("\\\\/","/").replace("\\u0026","&")
urls=re.findall(r"""https?://[^\\"'<>\s]+m3u8[^\\"'<>\s]*""",s,re.I)
urls=[u for u in urls if u.startswith("https://")]
print(urls[0] if urls else "")
PYSIDHLS
)"
      if [ -n "$DISCOVERED_HLS" ]; then
        STREAM_URL="$DISCOVERED_HLS"
        echo "::notice::BIGO host $HOST discovered HLS from identity-matched sid page"
      fi
    fi
    rm -f "$SID_PAGE"
  fi
fi
if [ "$CAPTURE_OK" -ne 1 ] && [ -n "$STREAM_URL" ]; then
  echo "::notice::BIGO host $HOST trying direct HLS fallback (FFmpeg opens manifest URL directly)"
  # HLS manifests reference separate media segments. Do not pipe the downloaded .m3u8
  # text into FFmpeg stdin: that removes the manifest's base URL and breaks segment
  # resolution. FFmpeg must open the signed manifest URL itself.
  for ATTEMPT in 1 2; do
    rm -f "$RAW"
    set +e
    timeout "${CAPTURE_TIMEOUT_SECONDS}s" ffmpeg -hide_banner -loglevel error -user_agent "Mozilla/5.0" -rw_timeout 15000000 "${FFMPEG_COOKIE_ARGS[@]}" -i "$STREAM_URL" "${FFMPEG_DURATION_ARGS[@]}" -map 0:v:0 -map 0:a:0? -af aresample=async=1:first_pts=0 -c:v libx264 -preset veryfast -crf 23 -r 30 -fps_mode cfr -pix_fmt yuv420p -c:a aac -ar 48000 -movflags +faststart "$RAW"
    FFMPEG_RC="$?"
    set -e
    if [ "$FFMPEG_RC" -eq 0 ] && [ -s "$RAW" ]; then CAPTURE_OK=1; break; fi
    sleep "$ATTEMPT"
  done
fi
if [ "$CAPTURE_OK" -ne 1 ] || [ ! -s "$RAW" ]; then
  REASON="$(python3 - "$INFO" "$LOG" <<'PY'
import json,sys,os
d=json.loads(sys.argv[1]); p=sys.argv[2]
try: tail=' '.join(open(p,errors='replace').read().splitlines()[-3:])
except Exception: tail=''
discovery=str(d.get('discovery_error') or '')
reason=tail or discovery or 'stream unavailable'
lower=reason.lower()
status='offline' if ('channel is offline' in lower or 'no playable streams found' in lower) else 'capture_failed'
print(json.dumps({'status':status,'reason':reason,'discovery_error':discovery or None}))
PY
)"
  echo "::warning::BIGO host $HOST capture failed after bounded retries: $REASON"
  printf '%s\n' "$REASON" > "/tmp/bigo-results/${HOST}.failure.json"
  rm -f "$RAW" "$LOG"
  exit 0
fi

if [ ! -s "$RAW" ]; then
  echo "::notice::BIGO host $HOST produced no media; continuing."
  rm -f "$RAW"
  exit 0
fi

# Fail closed on missing/truncated audio before any enrichment or publishing. Inspect
# packet timestamps as well as stream presence: a valid MP4 container alone is not audio QA.
audio_qa() {
  local MEDIA="$1" LABEL="$2"
  python3 - "$MEDIA" "$LABEL" <<'PYAUDIO'
import json, subprocess, sys
path, label = sys.argv[1:3]
def run(args):
    p=subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if p.returncode:
        raise SystemExit(f"{label}: ffprobe/ffmpeg QA command failed")
    return p.stdout
probe=json.loads(run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",path]))
streams=probe.get("streams",[])
audio=[s for s in streams if s.get("codec_type")=="audio"]
video=[s for s in streams if s.get("codec_type")=="video"]
duration=float((probe.get("format") or {}).get("duration") or 0)
if not video or not audio:
    raise SystemExit(f"{label}: missing video or audio stream")
a=audio[0]
if int(a.get("sample_rate") or 0) < 32000 or int(a.get("channels") or 0) < 1:
    raise SystemExit(f"{label}: invalid audio sample rate/channel layout")
if not (1 <= duration <= 180):
    raise SystemExit(f"{label}: invalid duration {duration:.3f}s")
packets=json.loads(run(["ffprobe","-v","error","-select_streams","a:0","-show_packets","-show_entries","packet=pts_time,duration_time","-of","json",path])).get("packets",[])
points=[]
for packet in packets:
    try:
        pts=float(packet.get("pts_time"))
        span=float(packet.get("duration_time") or 0)
        points.append((pts, span))
    except (TypeError, ValueError):
        continue
points.sort()
if len(points) < 10:
    raise SystemExit(f"{label}: too few audio packets ({len(points)})")
if points[0][0] > 2.0 or points[-1][0] + points[-1][1] < duration - 2.0:
    raise SystemExit(f"{label}: audio does not cover the full video duration")
gaps=[points[i+1][0]-(points[i][0]+points[i][1]) for i in range(len(points)-1)]
max_gap=max(gaps, default=0)
if max_gap > 1.5:
    raise SystemExit(f"{label}: audio packet gap {max_gap:.3f}s")
volproc=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",path,"-vn","-af","volumedetect","-f","null","-"],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
if volproc.returncode:
    raise SystemExit(f"{label}: audio level analysis failed")
mean=None
for line in volproc.stderr.splitlines():
    if "mean_volume:" in line:
        try: mean=float(line.split("mean_volume:",1)[1].strip().split()[0])
        except (ValueError, IndexError): pass
if mean is None or mean <= -60:
    raise SystemExit(f"{label}: audio is silent or volume could not be measured")
print(f"{label}: audio verified; packets={len(points)}, max_gap={max_gap:.3f}s, mean_volume={mean:.1f}dB, duration={duration:.3f}s")
PYAUDIO
}

if ! audio_qa "$RAW" "raw capture"; then
  echo "::warning::BIGO host $HOST held: raw capture failed audio-integrity QA; no upload or enrichment."
  exit 0
fi

NAME="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("name","BIGO Host"))' "$INFO")"
TITLE="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1]).get("title","BIGO Live Highlight"))' "$INFO")"

if ! ffmpeg -hide_banner -loglevel error -i "$RAW" -map 0:v:0 -map 0:a:0? -af aresample=async=1:first_pts=0 -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1" -c:v libx264 -preset veryfast -crf 23 -r 30 -fps_mode cfr -pix_fmt yuv420p -c:a aac -ar 48000 -movflags +faststart "$FILE"; then
  echo "::warning::Normalization failed for $HOST"; exit 0
fi
if ! ffmpeg -hide_banner -loglevel error -i "$FILE" -map 0:v:0 -frames:v 1 -q:v 3 "$COVER"; then
  echo "::warning::Cover generation failed for $HOST"; exit 0
fi

META="$(ffprobe -v error -show_entries stream=width,height,r_frame_rate,avg_frame_rate,pix_fmt,codec_type -show_entries format=duration -of json "$FILE")"
read -r WIDTH HEIGHT FPS AVG_FPS DURATION PIX_FMT AUDIO_STREAMS <<< "$(python3 - "$META" <<'PY'
import json,sys,fractions
d=json.loads(sys.argv[1]); s=(d.get('streams') or [{}])[0]
def rate(x):
 try:return float(fractions.Fraction(x))
 except:return 0.0
print(s.get('width',0),s.get('height',0),rate(s.get('r_frame_rate','0/1')),rate(s.get('avg_frame_rate','0/1')),float((d.get('format') or {}).get('duration') or 0),s.get('pix_fmt',''),sum(1 for x in d.get('streams',[]) if x.get('codec_type')=='audio'))
PY
)"
python3 - "$FPS" "$AVG_FPS" "$WIDTH" "$HEIGHT" "$DURATION" "$PIX_FMT" "$AUDIO_STREAMS" <<'PY'
import sys
fps,avg,w,h,d,p,a=sys.argv[1:]
fps=float(fps); avg=float(avg); w=int(w); h=int(h); d=float(d)
if not (23 <= fps <= 60 and 23 <= avg <= 60): raise SystemExit('QA FPS')
if abs(fps-avg) > 0.5: raise SystemExit('QA CFR')
if w < 720 or h < 1280 or not (0.55 <= w/h <= 0.75): raise SystemExit('QA aspect')
if not (1 <= d <= 180): raise SystemExit('QA duration')
if p != 'yuv420p': raise SystemExit('QA pixel format')
if int(a) < 1: raise SystemExit('QA AUDIO_MISSING')
PY
if ! audio_qa "$FILE" "processed master"; then
  echo "::warning::BIGO host $HOST held: processed master failed audio-integrity QA; no upload or enrichment."
  exit 0
fi

# Google Business video posts are limited to 30 seconds. Preserve the master for
# TikTok/YouTube and create a separate short variant only when required.
GBP_DURATION=0
if [ "$(python3 -c 'import sys; print(float(sys.argv[1]) > 30)' "$DURATION")" = "True" ]; then
  if ffmpeg -hide_banner -loglevel error -i "$FILE" -t 30 -map 0:v:0 -map 0:a:0? -c:v libx264 -preset veryfast -crf 23 -r 30 -fps_mode cfr -pix_fmt yuv420p -c:a aac -ar 48000 -movflags +faststart "$GBP_FILE"; then
    GBP_DURATION=30
  else
    rm -f "$GBP_FILE"
    echo "::warning::Google Business short variant generation failed for $HOST; that channel will remain held."
  fi
fi

# Restored dual-store architecture: Vercel Blob serves verified media; Dropbox is the durable archive.
# Dropbox uploads retain resumable transfer and content-hash/size read-back.
: "${DROPBOX_APP_KEY:?DROPBOX_APP_KEY is required for the durable BIGO archive}"
: "${DROPBOX_APP_SECRET:?DROPBOX_APP_SECRET is required for the durable BIGO archive}"
: "${DROPBOX_REFRESH_TOKEN:?DROPBOX_REFRESH_TOKEN is required for the durable BIGO archive}"
if ! DROPBOX_TOKEN_RESPONSE="$(curl --fail --silent --show-error --retry 2 --retry-delay 2 -u "${DROPBOX_APP_KEY}:${DROPBOX_APP_SECRET}" -d grant_type=refresh_token --data-urlencode "refresh_token=${DROPBOX_REFRESH_TOKEN}" https://api.dropbox.com/oauth2/token)"; then
  echo "::error::Dropbox OAuth refresh failed; refusing an unarchived capture."
  exit 1
fi
DROPBOX_ACCESS_TOKEN="$(python3 -c "import json,sys; print(json.load(sys.stdin).get('access_token',''))" <<< "$DROPBOX_TOKEN_RESPONSE")"
: "${DROPBOX_ACCESS_TOKEN:?Dropbox returned no access token}"
export DROPBOX_ACCESS_TOKEN

dropbox_upload() {
  local SRC="$1" DEST="$2" SHARE="${3:-false}"
  [ -n "${DROPBOX_ACCESS_TOKEN:-}" ] || return 2
  [ -s "$SRC" ] || return 1
  # Upload via a session for large captures; verify both metadata and Dropbox content hash.
  # The Dropbox content hash is SHA-256 over concatenated SHA-256 hashes of 4 MiB blocks.
  python3 - "$SRC" "$DEST" "$SHARE" <<'PYDROP'
import hashlib, json, os, sys, urllib.error, urllib.request

src, dest, share = sys.argv[1:4]
token = os.environ.get("DROPBOX_ACCESS_TOKEN", "")
if not token:
    raise SystemExit("Dropbox access token is unavailable")
CHUNK = 8 * 1024 * 1024
BLOCK = 4 * 1024 * 1024

def request(url, data, headers):
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        # Never print request headers or token; API response may include sensitive details.
        raise RuntimeError(f"Dropbox API request failed (HTTP {exc.code})") from None

def api_headers():
    return {"Authorization": "Bearer " + token, "Content-Type": "application/json"}

def upload_headers(arg):
    return {
        "Authorization": "Bearer " + token,
        "Dropbox-API-Arg": json.dumps(arg, separators=(",", ":")),
        "Content-Type": "application/octet-stream",
    }

def content_hash(path):
    outer = hashlib.sha256()
    with open(path, "rb") as stream:
        while True:
            block = stream.read(BLOCK)
            if not block:
                break
            outer.update(hashlib.sha256(block).digest())
    return outer.hexdigest()

size = os.path.getsize(src)
expected_hash = content_hash(src)
with open(src, "rb") as stream:
    if size <= 150 * 1024 * 1024:
        body = stream.read()
        uploaded = request(
            "https://content.dropboxapi.com/2/files/upload",
            body,
            upload_headers({"path": dest, "mode": "overwrite", "autorename": False, "mute": True}),
        )
    else:
        first = stream.read(CHUNK)
        started = request(
            "https://content.dropboxapi.com/2/files/upload_session/start",
            first,
            upload_headers({"close": False}),
        )
        session_id = started.get("session_id")
        if not session_id:
            raise RuntimeError("Dropbox upload session did not return a session ID")
        offset = len(first)
        while size - offset > CHUNK:
            piece = stream.read(CHUNK)
            if not piece:
                raise RuntimeError("Unexpected end of local file during Dropbox session upload")
            request(
                "https://content.dropboxapi.com/2/files/upload_session/append_v2",
                piece,
                upload_headers({"cursor": {"session_id": session_id, "offset": offset}, "close": False}),
            )
            offset += len(piece)
        final_piece = stream.read()
        uploaded = request(
            "https://content.dropboxapi.com/2/files/upload_session/finish",
            final_piece,
            upload_headers({
                "cursor": {"session_id": session_id, "offset": offset},
                "commit": {"path": dest, "mode": "overwrite", "autorename": False, "mute": True},
            }),
        )

if not uploaded.get("path_display"):
    raise RuntimeError("Dropbox upload response did not confirm a destination path")
metadata = request(
    "https://api.dropboxapi.com/2/files/get_metadata",
    json.dumps({"path": dest}).encode(),
    api_headers(),
)
if metadata.get("path_display") != uploaded.get("path_display"):
    raise RuntimeError("Dropbox read-back path does not match upload response")
if int(metadata.get("size", -1)) != size:
    raise RuntimeError("Dropbox read-back size mismatch")
if metadata.get("content_hash") != expected_hash:
    raise RuntimeError("Dropbox read-back content hash mismatch")
if share.lower() == "true":
    shared = request(
        "https://api.dropboxapi.com/2/sharing/create_shared_link_with_settings",
        json.dumps({"path": dest, "settings": {"requested_visibility": "public", "audience": "public", "access": "viewer"}}).encode(),
        api_headers(),
    )
    url = shared.get("url")
    if not url:
        raise RuntimeError("Dropbox did not return a public media URL")
    if "dl=0" in url:
        url = url.replace("dl=0", "dl=1")
    elif "?" in url:
        url += "&dl=1"
    else:
        url += "?dl=1"
    # Dropbox's dl.dropboxusercontent.com form serves the bytes without the
    # redirect used by www.dropbox.com shared links. This matters to Buffer's
    # media fetcher, which rejected the previous redirecting video URL.
    url = url.replace("https://www.dropbox.com/", "https://dl.dropboxusercontent.com/", 1)
    print(url)
else:
    print(f"Dropbox archive verified: {size} bytes; content hash matched.", file=sys.stderr)
PYDROP
}

dropbox_ensure_host_dirs() {
  python3 - "${HOST_ROOT}" <<'PYDIR'
import json, os, urllib.error, urllib.request, sys, time
token=os.environ.get("DROPBOX_ACCESS_TOKEN","")
root=sys.argv[1].rstrip("/")
def call(endpoint,payload):
    # Dropbox may return 429 during parallel host-folder creation. Honor Retry-After
    # and retry transient rate limits/server errors instead of failing the host capture.
    body=json.dumps(payload).encode()
    headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"}
    for attempt in range(5):
        req=urllib.request.Request("https://api.dropboxapi.com/2/"+endpoint,data=body,headers=headers,method="POST")
        try:
            with urllib.request.urlopen(req,timeout=30) as r: return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            if e.code==409 and endpoint=="files/create_folder_v2":
                meta=call("files/get_metadata",{"path":payload["path"]})
                if meta.get(".tag")=="folder": return meta
            if e.code in (429,500,502,503,504) and attempt<4:
                try: delay=float(e.headers.get("Retry-After",""))
                except (TypeError,ValueError): delay=min(2**(attempt+1),30)
                time.sleep(max(1,min(delay,60)))
                continue
            raise RuntimeError("Dropbox folder preparation failed: "+payload["path"]+" (HTTP "+str(e.code)+")") from None
        except urllib.error.URLError:
            if attempt>=4: raise RuntimeError("Dropbox folder preparation failed after transient network retries: "+payload["path"]) from None
            time.sleep(min(2**(attempt+1),30))
    raise RuntimeError("Dropbox folder preparation failed after retries: "+payload["path"])
for path in [root,root+"/raw-captures",root+"/processed",root+"/processed/google-business",root+"/metadata",root+"/logs"]:
    call("files/create_folder_v2",{"path":path,"autorename":False})
    print("Ensured Dropbox folder: "+path)
PYDIR
}

export FILE COVER RAW
# Restore the established Vercel Blob media path and retain Dropbox as a full,
# content-hash-verified archive. Blob list read-back confirms exact stored bytes.
blob_upload() {
  local SRC="$1" DEST="$2" MIME="$3"
  BLOB_SRC="$SRC" BLOB_DEST="$DEST" BLOB_MIME="$MIME" node --input-type=module <<'JSBLOB'
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/tmp/bigo-blob-sdk/package.json');
const { put, list } = require('@vercel/blob');
const source = process.env.BLOB_SRC;
const pathname = process.env.BLOB_DEST;
const body = fs.readFileSync(source);
const uploaded = await put(pathname, body, {
  access: 'public',
  addRandomSuffix: false,
  allowOverwrite: true,
  contentType: process.env.BLOB_MIME,
});
const page = await list({ prefix: uploaded.pathname, limit: 1000 });
const stored = (page.blobs ?? []).find((item) => item.pathname === uploaded.pathname);
if (!stored || Number(stored.size) !== body.length) {
  throw new Error(`Vercel Blob read-back mismatch for ${uploaded.pathname}: expected ${body.length} bytes`);
}
console.log(JSON.stringify({
  url: uploaded.url,
  pathname: stored.pathname,
  size: Number(stored.size),
  etag: stored.etag ?? uploaded.etag ?? ''
}));
JSBLOB
}

BLOB_VIDEO_JSON="$(blob_upload "$FILE" "bigo/hosts/${SAFE_HOST}/processed/${HOST}-${TS}.mp4" "video/mp4")" || {
  echo "::error::Vercel Blob master upload/read-back failed; refusing ChatB2K ingestion."
  exit 1
}
BLOB_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])' <<< "$BLOB_VIDEO_JSON")"
BLOB_VIDEO_SIZE="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["size"])' <<< "$BLOB_VIDEO_JSON")"
BLOB_VIDEO_ETAG="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["etag"])' <<< "$BLOB_VIDEO_JSON")"
BLOB_VIDEO_PATHNAME="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["pathname"])' <<< "$BLOB_VIDEO_JSON")"
echo "::notice::Vercel Blob master verified: ${BLOB_VIDEO_PATHNAME} — ${BLOB_VIDEO_SIZE} bytes"

BLOB_COVER_JSON="$(blob_upload "$COVER" "bigo/hosts/${SAFE_HOST}/metadata/${HOST}-${TS}-cover.jpg" "image/jpeg")" || {
  echo "::error::Vercel Blob cover upload/read-back failed; refusing ChatB2K ingestion."
  exit 1
}
COVER_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])' <<< "$BLOB_COVER_JSON")"
BLOB_COVER_SIZE="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["size"])' <<< "$BLOB_COVER_JSON")"
BLOB_COVER_ETAG="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["etag"])' <<< "$BLOB_COVER_JSON")"
BLOB_COVER_PATHNAME="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["pathname"])' <<< "$BLOB_COVER_JSON")"
echo "::notice::Vercel Blob cover verified: ${BLOB_COVER_PATHNAME} — ${BLOB_COVER_SIZE} bytes"

BLOB_RAW_JSON="$(blob_upload "$RAW" "bigo/hosts/${SAFE_HOST}/raw-captures/${HOST}-${TS}-raw.mp4" "video/mp4")" || {
  echo "::error::Vercel Blob raw-capture upload/read-back failed; refusing ChatB2K ingestion."
  exit 1
}
BLOB_RAW_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])' <<< "$BLOB_RAW_JSON")"
BLOB_RAW_SIZE="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["size"])' <<< "$BLOB_RAW_JSON")"
BLOB_RAW_ETAG="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["etag"])' <<< "$BLOB_RAW_JSON")"
BLOB_RAW_PATHNAME="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["pathname"])' <<< "$BLOB_RAW_JSON")"
echo "::notice::Vercel Blob raw capture verified: ${BLOB_RAW_PATHNAME} — ${BLOB_RAW_SIZE} bytes"

VIDEO_PROVIDER="vercel_blob"
COVER_PROVIDER="vercel_blob"
dropbox_ensure_host_dirs || { echo "::error::Dropbox host archive folders could not be prepared."; exit 1; }
DROPBOX_PROCESSED_URL="$(dropbox_upload "$FILE" "${HOST_ROOT}/processed/${HOST}-${TS}.mp4" true)" || {
  echo "::error::Dropbox processed master archive failed; refusing ChatB2K ingestion."
  exit 1
}
DROPBOX_COVER_URL="$(dropbox_upload "$COVER" "${HOST_ROOT}/metadata/${HOST}-${TS}-cover.jpg" true)" || {
  echo "::error::Dropbox cover archive failed; refusing ChatB2K ingestion."
  exit 1
}
DROPBOX_RAW_ARCHIVE_PATH="${HOST_ROOT}/raw-captures/${HOST}-${TS}-raw.mp4"
DROPBOX_RAW_URL="$(dropbox_upload "$RAW" "$DROPBOX_RAW_ARCHIVE_PATH")" || {
  echo "::error::Dropbox raw-source archive failed; refusing ChatB2K ingestion."
  exit 1
}
DROPBOX_RAW_ARCHIVE_VERIFIED="true"
echo "::notice::Dropbox raw, processed and cover objects verified by metadata size/content-hash read-back"

GBP_URL=""
GBP_PROVIDER=""
DROPBOX_GBP_URL=""
BLOB_GBP_SIZE=0
BLOB_GBP_ETAG=""
BLOB_GBP_PATHNAME=""
if [ -s "$GBP_FILE" ]; then
  if audio_qa "$GBP_FILE" "Google Business derivative"; then
    BLOB_GBP_JSON="$(blob_upload "$GBP_FILE" "bigo/hosts/${SAFE_HOST}/processed/google-business/${HOST}-${TS}-30s.mp4" "video/mp4")" || {
      echo "::error::Vercel Blob Google Business derivative upload/read-back failed."
      exit 1
    }
    GBP_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])' <<< "$BLOB_GBP_JSON")"
    BLOB_GBP_SIZE="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["size"])' <<< "$BLOB_GBP_JSON")"
    BLOB_GBP_ETAG="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["etag"])' <<< "$BLOB_GBP_JSON")"
    BLOB_GBP_PATHNAME="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["pathname"])' <<< "$BLOB_GBP_JSON")"
    DROPBOX_GBP_URL="$(dropbox_upload "$GBP_FILE" "${HOST_ROOT}/processed/google-business/${HOST}-${TS}-30s.mp4" true)" || {
      echo "::error::Dropbox Google Business derivative archive failed."
      exit 1
    }
    GBP_PROVIDER="vercel_blob"
  else
    echo "::warning::Google Business derivative failed audio QA for $HOST; suppressing derivative upload."
    rm -f "$GBP_FILE"
  fi
fi

DRIVE_RAW=""
DRIVE_VIDEO=""
DRIVE_COVER=""
DRIVE_SYNC_STATUS="pending"
if [ -n "${DRIVE_UPLOAD_URL:-}" ] && [ -n "${CHATB2K_LIVE_INGEST_KEY:-}" ]; then
  if DRIVE_RAW="$(drive_put "$RAW" "raw-captures" "video/mp4" "BIGO-$HOST-$TS-raw.mp4")" &&
     DRIVE_VIDEO="$(drive_put "$FILE" "processed" "video/mp4" "BIGO-$HOST-$TS.mp4")" &&
     DRIVE_COVER="$(drive_put "$COVER" "metadata" "image/jpeg" "BIGO-$HOST-$TS-cover.jpg")"; then
    DRIVE_SYNC_STATUS="media_verified_metadata_pending"
    if [ -s "$GBP_FILE" ]; then
      if DRIVE_GBP="$(drive_put "$GBP_FILE" "google-business" "video/mp4" "BIGO-$HOST-$TS-google-business-30s.mp4")"; then
        echo "::notice::Google Drive Google Business short variant read-back check passed for $HOST"
      else
        DRIVE_SYNC_STATUS="partial"
        echo "::warning::Google Drive Google Business variant archive failed for $HOST."
      fi
    fi
    echo "::notice::Google Drive raw, processed video and cover read-back checks passed for $HOST; metadata read-back is still pending"
  else
    DRIVE_SYNC_STATUS="partial"
    echo "::warning::Google Drive archive is partial for $HOST; verified Blob delivery and Dropbox archive remain available."
  fi
else
  DRIVE_SYNC_STATUS="not_configured"
  echo "::warning::Google Drive upload endpoint or shared ingest credential is missing; verified Blob delivery remains available."
fi

python3 - "$INFO" "$HOST" "$NAME" "$TITLE" "$BLOB_URL" "$COVER_URL" "$WIDTH" "$HEIGHT" "$DURATION" "$FPS" "$AVG_FPS" "$PIX_FMT" "$TS" "$SOURCE_URL" "$BIGO_ROOM_URL" "$AUDIO_STREAMS" "$DRIVE_RAW" "$DRIVE_VIDEO" "$DRIVE_COVER" "$DRIVE_SYNC_STATUS" "$GBP_URL" "$GBP_DURATION" "$VIDEO_PROVIDER" "$COVER_PROVIDER" "$GBP_PROVIDER" "$BLOB_VIDEO_SIZE" "$BLOB_VIDEO_ETAG" "$BLOB_VIDEO_PATHNAME" "$BLOB_COVER_SIZE" "$BLOB_COVER_ETAG" "$BLOB_COVER_PATHNAME" "$BLOB_RAW_URL" "$BLOB_RAW_SIZE" "$BLOB_RAW_ETAG" "$BLOB_RAW_PATHNAME" "$BLOB_GBP_SIZE" "$BLOB_GBP_ETAG" "$BLOB_GBP_PATHNAME" "$DROPBOX_GBP_URL" "$DROPBOX_PROCESSED_URL" "$DROPBOX_COVER_URL" "$DROPBOX_RAW_URL" "$DROPBOX_RAW_ARCHIVE_PATH" "$DROPBOX_RAW_ARCHIVE_VERIFIED" "${BIGO_TARGET_CHANNELS:-tiktok}" <<'PY' > "$RESULT"
import json,sys
info=json.loads(sys.argv[1])
host,name,title,blob,cover=sys.argv[2:7]
w,h,d,fps,avg,pix,ts,source_stream_url,room_url,audio_streams,drive_raw,drive_video,drive_cover,drive_status,gbp_url,gbp_duration,video_provider,cover_provider,gbp_provider,blob_video_size,blob_video_etag,blob_video_pathname,blob_cover_size,blob_cover_etag,blob_cover_pathname,blob_raw_url,blob_raw_size,blob_raw_etag,blob_raw_pathname,blob_gbp_size,blob_gbp_etag,blob_gbp_pathname,dropbox_gbp_url,dropbox_video_url,dropbox_cover_url,dropbox_raw_url,dropbox_raw_path,dropbox_raw_verified,target_channels=sys.argv[7:]
def drive_ref(value):
    parts=value.split(chr(9),1)
    return {'file_id':parts[0], 'url':parts[1] if len(parts)>1 else ''} if parts[0] else None
audio_present=int(audio_streams)>0
hitem={'host_id':host,'host_name':name,'original_url':room_url,'blob_url':blob,'title':title,'caption':f'{title} — live highlight from {name}.','target_channels':[x.strip() for x in target_channels.split(',') if x.strip()],'fingerprint':f'{host}:{ts}:{blob}','source_asset_id':f'{host}:{ts}:{blob}','metadata':{'source':'bigo_live_auto_capture','room_id':info.get('room_id'),'width':int(w),'height':int(h),'duration_seconds':float(d),'aspect_ratio':float(w)/float(h),'audio_present':audio_present,'fps':float(fps),'avg_fps':float(avg),'frame_rate_verified':True,'codec':'h264','pixel_format':pix,'cfr':True,'captured_at':ts,'source_stream_url':source_stream_url,'source_page_url':room_url,'blob_url':blob,'cover_url':cover,'google_drive_archive':{'status':drive_status,'raw':drive_ref(drive_raw),'processed':drive_ref(drive_video),'cover':drive_ref(drive_cover)},'google_business_video_url':gbp_url or None,'google_business_duration_seconds':float(gbp_duration) if gbp_url else None,'media_delivery_provider':video_provider,'media_delivery_mode':'vercel_blob_primary_dropbox_archive','media_store':'vercel_blob','blob_store':'vercel_blob','blob_readback_verified':True,'blob_video_size_bytes':int(blob_video_size),'blob_video_etag':blob_video_etag,'blob_video_pathname':blob_video_pathname,'blob_cover_size_bytes':int(blob_cover_size),'blob_cover_etag':blob_cover_etag,'blob_cover_pathname':blob_cover_pathname,'raw_capture_url':blob_raw_url,'blob_raw_size_bytes':int(blob_raw_size),'blob_raw_etag':blob_raw_etag,'blob_raw_pathname':blob_raw_pathname,'blob_google_business_size_bytes':int(blob_gbp_size) if blob_gbp_pathname else None,'blob_google_business_etag':blob_gbp_etag or None,'blob_google_business_pathname':blob_gbp_pathname or None,'dropbox_google_business_url':dropbox_gbp_url or None,'media_readback_verified':True,'dropbox_object_readback_verified':True,'dropbox_processed_video_url':dropbox_video_url,'dropbox_cover_url':dropbox_cover_url,'dropbox_raw_archive_url':dropbox_raw_url,'dropbox_raw_archive_path':dropbox_raw_path,'dropbox_raw_archive_verified':dropbox_raw_verified=='true','archive_verification':'Vercel Blob list size read-back for raw, processed and cover + Dropbox API metadata and content-hash read-back','r2_object_readback_verified':False,'r2_public_cdn_readback_verified':False,'cover_delivery_provider':cover_provider,'google_business_delivery_provider':gbp_provider or None}}
print(json.dumps({'highlight':hitem}))
PY

# Persist the full provenance manifest in Blob first, then the durable Dropbox archive.
BLOB_METADATA_JSON="$(blob_upload "$RESULT" "bigo/hosts/${SAFE_HOST}/metadata/${HOST}-${TS}.json" "application/json")" || {
  echo "::error::Vercel Blob provenance metadata upload/read-back failed."
  exit 1
}
BLOB_METADATA_URL="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["url"])' <<< "$BLOB_METADATA_JSON")"
BLOB_METADATA_SIZE="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["size"])' <<< "$BLOB_METADATA_JSON")"
BLOB_METADATA_ETAG="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["etag"])' <<< "$BLOB_METADATA_JSON")"
BLOB_METADATA_PATHNAME="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["pathname"])' <<< "$BLOB_METADATA_JSON")"
echo "::notice::Vercel Blob provenance metadata verified: ${BLOB_METADATA_PATHNAME} — ${BLOB_METADATA_SIZE} bytes"

# Save capture provenance metadata in the canonical Dropbox archive after primary media read-back succeeds.
if ! dropbox_upload "$RESULT" "${HOST_ROOT}/metadata/${HOST}-${TS}.json"; then
  echo "::error::Dropbox provenance metadata archive failed for $HOST."
  exit 1
fi
if [ "${DRIVE_SYNC_STATUS}" = "media_verified_metadata_pending" ] || [ "${DRIVE_SYNC_STATUS}" = "partial" ]; then
  if drive_put "$RESULT" "metadata" "application/json" "BIGO-$HOST-$TS.json" >/dev/null; then
    if [ "${DRIVE_SYNC_STATUS}" = "media_verified_metadata_pending" ]; then DRIVE_SYNC_STATUS="verified"; fi
    echo "::notice::Google Drive metadata archive verified for $HOST."
  else
    DRIVE_SYNC_STATUS="partial"
    echo "::warning::Google Drive metadata archive failed for $HOST; Blob and Dropbox archives remain verified."
  fi
fi

# Save a per-host verification receipt after Dropbox metadata and content-hash read-back checks.
ARCHIVE_STATUS="/tmp/bigo-${SAFE_HOST}-archive-status.json"
python3 - "${HOST}" "${TS}" "${HOST_ROOT}" "${BLOB_URL}" "${COVER_URL}" "${VIDEO_PROVIDER}" "$BLOB_VIDEO_SIZE" "$BLOB_COVER_SIZE" "$BLOB_VIDEO_PATHNAME" "$BLOB_COVER_PATHNAME" "$DROPBOX_PROCESSED_URL" "$DROPBOX_COVER_URL" "$DROPBOX_RAW_URL" "$DROPBOX_RAW_ARCHIVE_PATH" "$DROPBOX_RAW_ARCHIVE_VERIFIED" "$BLOB_RAW_SIZE" "$BLOB_RAW_PATHNAME" "$BLOB_METADATA_URL" "$BLOB_METADATA_SIZE" "$BLOB_METADATA_ETAG" "$BLOB_METADATA_PATHNAME" "$DRIVE_SYNC_STATUS" <<'PYSTATUS' > "${ARCHIVE_STATUS}"
import json,sys,os
host,ts,root,video,cover,provider,video_size,cover_size,video_pathname,cover_pathname,dropbox_video,dropbox_cover,dropbox_raw,dropbox_raw_path,dropbox_raw_verified,blob_raw_size,blob_raw_pathname,blob_metadata_url,blob_metadata_size,blob_metadata_etag,blob_metadata_pathname,drive_status=sys.argv[1:]
blob_verified=provider=="vercel_blob"
dropbox_verified=bool(dropbox_video and dropbox_cover and dropbox_raw_verified=="true")
print(json.dumps({"host_id":host,"captured_at":ts,"status":"archive_verified" if blob_verified and dropbox_verified else "archive_partial","dropbox_root":root,"video_url":video,"cover_url":cover,"archive_verification":"Vercel Blob list size read-back + Dropbox API metadata and content-hash read-back","media_delivery_provider":provider,"media_readback_verified":blob_verified,"blob_object_readback_verified":blob_verified,"blob_video_size_bytes":int(video_size),"blob_video_pathname":video_pathname,"blob_cover_size_bytes":int(cover_size),"blob_cover_pathname":cover_pathname,"blob_raw_size_bytes":int(blob_raw_size),"blob_raw_pathname":blob_raw_pathname,"blob_metadata_url":blob_metadata_url,"blob_metadata_size_bytes":int(blob_metadata_size),"blob_metadata_etag":blob_metadata_etag,"blob_metadata_pathname":blob_metadata_pathname,"blob_archive_status_pathname":"bigo/hosts/"+host+"/logs/"+host+"-"+ts+"-archive-status.json","google_drive_archive_status":drive_status,"dropbox_object_readback_verified":dropbox_verified,"dropbox_processed_video_url":dropbox_video,"dropbox_cover_url":dropbox_cover,"dropbox_raw_archive_url":dropbox_raw,"dropbox_raw_archive_path":dropbox_raw_path,"r2_object_readback_verified":False,"r2_public_cdn_readback_verified":False,"secondary_dropbox_archive_configured":bool(os.environ.get("DROPBOX_ACCESS_TOKEN"))}))
PYSTATUS
BLOB_ARCHIVE_STATUS_PATHNAME="bigo/hosts/${SAFE_HOST}/logs/${HOST}-${TS}-archive-status.json"
BLOB_ARCHIVE_STATUS_JSON="$(blob_upload "${ARCHIVE_STATUS}" "${BLOB_ARCHIVE_STATUS_PATHNAME}" "application/json")" || {
  echo "::error::Vercel Blob archive-status receipt upload/read-back failed."
  exit 1
}
echo "::notice::Vercel Blob archive-status receipt verified: ${BLOB_ARCHIVE_STATUS_PATHNAME}"
if ! dropbox_upload "${ARCHIVE_STATUS}" "${HOST_ROOT}/logs/${HOST}-${TS}-archive-status.json"; then
  echo "::error::Dropbox archive verification receipt could not be persisted for $HOST."
  exit 1
fi
echo "Captured and archive-verified $HOST at ${HOST_ROOT}"
rm -f "$RAW" "$FILE" "$COVER" "$LOG" "$ARCHIVE_STATUS"
