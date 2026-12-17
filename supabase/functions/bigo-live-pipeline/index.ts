import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Buffer } from "node:buffer";
import { createCipheriv, createHash, randomBytes, randomInt } from "node:crypto";
import { createRemoteJWKSet,jwtVerify } from "npm:jose@6"; import { createClient } from "npm:@supabase/supabase-js@2";
const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,db=createClient(url,key);const legacy=Deno.env.get("CHATB2K_LIVE_INGEST_KEY")||"",ENV_CRON=Deno.env.get("BUFFER_CRON_SECRET")||Deno.env.get("CONTENT_CRON_SECRET")||"";
async function cronSecret(){if(ENV_CRON)return ENV_CRON;const {data,error}=await db.rpc("get_buffer_cron_secret");if(error||!data)throw Error("BUFFER_CRON_SECRET unavailable");return String(data);}const issuer="https://token.actions.githubusercontent.com",aud="chatb2k-live-pipeline",repo="EliteFitness101/chatb2k-f9d8a04d",jwks=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));const out=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{"cache-control":"no-store"}});
async function githubWorkflowAuth(r:Request){const h=r.headers.get("authorization")||"";if(!h.startsWith("Bearer "))return false;try{const {payload}=await jwtVerify(h.slice(7),jwks,{issuer,audience:aud});return payload.repository===repo&&payload.ref==="refs/heads/main"&&[`${repo}/.github/workflows/bigo-live-automation.yml@refs/heads/main`,`${repo}/.github/workflows/bigo-noble-proof.yml@refs/heads/main`].includes(String(payload.workflow_ref||""))}catch{return false}}async function auth(r:Request){return await githubWorkflowAuth(r)||!!legacy&&r.headers.get("x-chatb2k-live-key")===legacy}
function canonicalBigoRoomUrl(value:unknown,hostId:string){if(typeof value!=="string")return false;try{const u=new URL(value);if(!["www.bigo.tv","bigo.tv"].includes(u.hostname.toLowerCase())||u.protocol!=="https:")return false;const parts=u.pathname.split("/").filter(Boolean);return parts.length===1&&decodeURIComponent(parts[0]).toLowerCase()===String(hostId||"").trim().toLowerCase()}catch{return false}}function trustedMediaUrl(value:unknown){if(typeof value!=="string")return false;try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)return false;const host=u.hostname.toLowerCase();return ["ab2ttlkn9no0tuoa.public.blob.vercel-storage.com","www.dropbox.com","dl.dropboxusercontent.com"].includes(host)||(host==="media.resofit.fit"&&(u.pathname.startsWith("/public/")||u.pathname.startsWith("/chatb2k/bigo-highlights/")))}catch{return false}}function valid(h:any){const m=h?.metadata||{},fps=Number(m.fps),avg=Number(m.avg_fps),w=Number(m.width),ht=Number(m.height),d=Number(m.duration_seconds),ratio=w&&ht?w/ht:0;const reasons:string[]=[];if(!trustedMediaUrl(h.blob_url))reasons.push("trusted_public_media_https_url_required");if(!trustedMediaUrl(m.cover_url))reasons.push("trusted_public_cover_https_url_required");if(!Number.isFinite(fps)||fps<23||fps>60)reasons.push("fps_23_60_required");if(!Number.isFinite(avg)||avg<23||avg>60)reasons.push("avg_fps_23_60_required");if(m.cfr!==true)reasons.push("cfr_required");if(m.codec&&String(m.codec).toLowerCase()!=="h264")reasons.push("h264_required");if(m.pixel_format&&m.pixel_format!=="yuv420p")reasons.push("yuv420p_required");if(!w||!ht||ratio<0.55||ratio>0.75)reasons.push("vertical_aspect_required");if(!Number.isFinite(d)||d<1||d>180)reasons.push("duration_required");return {ok:!reasons.length,reasons}}

const BIGO_TOKEN_KEY = "undefinedval0x01";
const BIGO_TOKEN_TIME_URL = "https://sec.bigo.sg/v1/webjs/t";
const BIGO_TOKEN_STATUS_URL = "https://sec.bigo.sg/v1/webjs/status";
const BIGO_ROOM_INFO_URL = "https://ta.bigo.tv/official_website/studio/getInternalStudioInfo";
function parseBigoJsonp(text: string): Record<string, any> {
  const match = String(text).match(/jsonp\w+\(([\s\S]+?)\);?/);
  if (!match) throw new Error("BIGO token endpoint returned invalid JSONP");
  return JSON.parse(match[1]);
}
function encryptBigoPayload(payload: Record<string, unknown>): string {
  const salt = randomBytes(8);
  let digest = Buffer.alloc(0);
  let previous = Buffer.alloc(0);
  while (digest.length < 48) {
    previous = createHash("md5").update(Buffer.concat([previous, Buffer.from(BIGO_TOKEN_KEY, "utf8"), salt])).digest();
    digest = Buffer.concat([digest, previous]);
  }
  const cipher = createCipheriv("aes-256-cbc", digest.subarray(0, 32), digest.subarray(32, 48));
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(payload), "utf8")), cipher.final()]);
  return Buffer.concat([Buffer.from("Salted__", "ascii"), salt, encrypted]).toString("base64");
}
function bigoCallback(): string {
  return "jsonpcallback_" + Date.now() + "_" + randomInt(0, 1000001);
}
async function fetchBigoJsonp(url: URL, cookie: string): Promise<Record<string, any>> {
  const response = await fetch(url, {
    headers: { "User-Agent": "python-requests/2.32.5", "Accept": "*/*", ...(cookie ? { "Cookie": cookie } : {}) },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("BIGO token endpoint HTTP " + response.status);
  const raw = await response.text();
  try {
    return parseBigoJsonp(raw);
  } catch {
    try {
      const data = JSON.parse(raw);
      throw new Error("BIGO token endpoint returned JSON instead of JSONP (code=" + String(data.code ?? "none") + ", info=" + String(data.info || data.msg || "").slice(0, 80) + ")");
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("BIGO token endpoint returned JSON instead of JSONP")) throw error;
      throw new Error("BIGO token endpoint returned non-JSONP text (content-type=" + String(response.headers.get("content-type") || "unknown") + ")");
    }
  }
}
async function resolveBigoRoom(hostId: string, cookie: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const region = Deno.env.get("SB_REGION") || "unknown";
  const timeUrl = new URL(BIGO_TOKEN_TIME_URL);
  timeUrl.searchParams.set("callback", bigoCallback());
  const timeData = await fetchBigoJsonp(timeUrl, cookie);
  if (!timeData.time) return { status: 502, body: { ok: false, error: "BIGO_TOKEN_TIME_UNAVAILABLE", upstream_code: timeData.code ?? null, upstream_info: String(timeData.info || "").slice(0, 80), region } };
  const payload = { dr: randomBytes(16).toString("hex"), business: "bigolive-video", scene: "", at_time: timeData.time, ver: "2.0" };
  const statusUrl = new URL(BIGO_TOKEN_STATUS_URL);
  statusUrl.searchParams.set("callback", bigoCallback());
  statusUrl.searchParams.set("data", encryptBigoPayload(payload));
  const tokenData = await fetchBigoJsonp(statusUrl, cookie);
  const token = String(tokenData.token || "");
  if (!token) return { status: 502, body: { ok: false, error: "BIGO_TOKEN_NOT_ISSUED", upstream_code: tokenData.code ?? null, upstream_info: String(tokenData.info || "").slice(0, 80), region } };
  const roomUrl = new URL(BIGO_ROOM_INFO_URL);
  roomUrl.searchParams.set("siteId", hostId);
  roomUrl.searchParams.set("verify", "");
  roomUrl.searchParams.set("token", token);
  const roomResponse = await fetch(roomUrl, {
    method: "POST",
    headers: { "User-Agent": "python-requests/2.32.5", "Accept": "*/*", ...(cookie ? { "Cookie": cookie } : {}) },
    signal: AbortSignal.timeout(15000),
  });
  if (!roomResponse.ok) throw new Error("BIGO room-info endpoint HTTP " + roomResponse.status);
  const roomPayload = await roomResponse.json();
  if (roomPayload.code !== 0) return { status: 502, body: { ok: false, error: "BIGO_ROOM_INFO_REJECTED", upstream_code: roomPayload.code ?? null, upstream_info: String(roomPayload.msg || "").slice(0, 80), token_issued: true, region } };
  const data = roomPayload.data || {};
  const hls = String(data.hls_src || "");
  if (hls && new URL(hls).protocol !== "https:") throw new Error("BIGO returned a non-HTTPS HLS URL");
  return { status: 200, body: { ok: true, token_issued: true, room_info_ok: true, alive: Boolean(hls), name: data.nick_name || data.clientBigoId || hostId, title: data.roomTopic || data.gameTitle || "BIGO Live Highlight", room_id: data.roomId || hostId, hls_src: hls, region } };
}

async function resolveBigoRights(hostId:string,allowlist:Set<string>){const id=String(hostId||"").trim();const {data:source,error}=await db.from("bigo_sources").select("bigo_id,source_url,display_name,active,capture_enabled,metadata,updated_at").eq("bigo_id",id).eq("active",true).eq("capture_enabled",true).order("updated_at",{ascending:false}).limit(1).maybeSingle();if(error)throw error;const md:any=source?.metadata||{},att:any=md.commercial_republication_attestation||{},explicit=att.status==="user_authorized"&&typeof att.statement==="string"&&!!att.attested_at,manifestRights=md.rights_manifest_verified===true&&md.rights_assertion==="GLOBAL_CERT_READY"&&md.publish_rights===true,verifiedRegistry=md.bigo_verified_host===true,allowlisted=verifiedRegistry||(md.bigo_verified_host!==false&&allowlist.has(id)),active=source?.active===true&&source?.capture_enabled===true,ownershipVerified=md.ownership_verified===true,independentRightsVerified=md.rights_independently_verified===true,allowed=!!source&&active&&allowlisted&&(manifestRights||explicit)&&ownershipVerified&&independentRightsVerified,now=new Date().toISOString();const evidence={status:manifestRights&&allowed?"manifest_verified":explicit&&allowed?"user_attested":"not_publish_approved",basis:manifestRights?"devops_provenance_manifest":explicit?"per_host_user_attestation":"persisted_host_registry",host_id:id,authorization_source:manifestRights?(md.rights_source||"/ResoFit/BIGO/provenance_manifest.json"):explicit?(att.attestation_source||"bigo_sources.commercial_republication_attestation"):"persisted_host_registry",authorization_scope:"ResoFit commercial republishing of captures from this configured BIGO host",statement:manifestRights?"GLOBAL_CERT_READY and publish_rights=true persisted from the DevOps-managed BIGO provenance manifest.":explicit?att.statement:"Host has no active manifest rights assertion.",attested_at:manifestRights?(md.rights_manifest_modified_at||null):explicit?att.attested_at:null,authorization_checked_at:now,allowlist_member:allowlisted,source_registry_active:source?.active===true,source_registry_capture_enabled:source?.capture_enabled===true,rights_manifest_verified:md.rights_manifest_verified===true,publish_rights:md.publish_rights===true,rights_assertion:md.rights_assertion||null,verified_registry:verifiedRegistry,rights_verified:(manifestRights||explicit)&&allowed,configured_republication_authorized:allowed,ownership_verified:ownershipVerified&&allowed,independent_rights_verified:independentRightsVerified&&allowed,originality_basis:manifestRights?"DevOps-managed provenance manifest marks GLOBAL_CERT_READY with publish_rights=true; host publication approval remains controlled separately by the persisted verified-host registry.":"Host does not have a persisted, approved provenance-manifest rights assertion.",rights_scope:"Publish eligibility requires registry-verified host approval, active capture registry, manifest or host attestation, independent rights verification, and ownership verification."};return {allowed,source,evidence,explicit:manifestRights&&allowed||explicit&&allowed,now};}
async function ingest(h:any,verifiedHostIds:Set<string>){
 if(!h||typeof h.host_id!=="string"||typeof h.original_url!=="string")throw Error("Invalid highlight payload");
 const hostId=String(h.host_id).trim(),v=valid(h);
 const requestedPlatforms=Array.isArray(h.target_channels)?h.target_channels:[],platforms=requestedPlatforms.filter((p:any)=>["tiktok","youtube"].includes(String(p).toLowerCase()));
 const fp=h.fingerprint||`${h.host_id}:${h.original_url}:${h.blob_url}`;
 let {data:old,error}=await db.from("resofit_live_highlights").select("*").eq("fingerprint",fp).maybeSingle();
 if(error)throw error;
 if(old?.status==="posted"&&old.content_queue_id)return {duplicate:true,id:old.id,queue_id:old.content_queue_id,valid:v};
 const rights=await resolveBigoRights(hostId,verifiedHostIds),verifiedHost=rights.evidence.allowlist_member===true,canonicalRoomMatch=canonicalBigoRoomUrl(h.original_url,hostId),now=new Date().toISOString();
 const publicationEligibility={verified_host:verifiedHost,source_registry_active:rights.source?.active===true,source_capture_enabled:rights.source?.capture_enabled===true,source_identity_matches:canonicalRoomMatch,manifest_rights_verified:rights.evidence.rights_manifest_verified===true,commercial_republication_attested:rights.explicit&&rights.allowed===true,commercial_republication_authorized:rights.allowed===true,configured_republication_authorized:rights.allowed===true,rights_allowlisted:rights.allowed===true,technical_qa_passed:v.ok,eligible:verifiedHost&&rights.allowed&&canonicalRoomMatch&&v.ok};
 const captureMetadata={...(h.metadata||{}),blob_url:h.blob_url,cover_url:h.metadata?.cover_url,source_identity:{canonical_room_url_matches_host:canonicalRoomMatch},technical_qa:{passed:v.ok,reasons:v.reasons},publication_eligibility:publicationEligibility,rights_evidence:rights.evidence};
 const row={host_id:hostId,host_name:h.host_name||rights.source?.display_name||"BIGO Live Host",original_url:h.original_url,imagekit_url:h.imagekit_url||h.blob_url,title:h.title||"BIGO Live Highlight",caption:h.caption||"",target_channels:platforms,fingerprint:fp,source_asset_id:h.source_asset_id||fp,metadata:captureMetadata,status:"processing",processing_started_at:now};
 if(old){const x=await db.from("resofit_live_highlights").update(row).eq("id",old.id).select("*").single();if(x.error)throw x.error;old=x.data}else{const x=await db.from("resofit_live_highlights").insert(row).select("*").single();if(x.error)throw x.error;old=x.data}
 const asset={source_provider:"bigo_live",source_asset_id:h.source_asset_id||fp,source_url:h.original_url,canonical_url:h.blob_url,brand:"Resonance Fitness",campaign:"live_stream_highlights",asset_type:"video",mime_type:"video/mp4",width:Number(h.metadata?.width),height:Number(h.metadata?.height),duration_seconds:Number(h.metadata?.duration_seconds),aspect_ratio:String(h.metadata?.aspect_ratio||""),audio_present:typeof h.metadata?.audio_present==="boolean"?h.metadata.audio_present:null,tiktok_eligible:platforms.includes("tiktok"),rights_status:rights.allowed?"verified":"unverified",commercial_status:rights.allowed?"authorized":"unverified",rights_evidence:rights.evidence,origin_review_status:canonicalRoomMatch?"approved":"pending",origin_reviewed_at:canonicalRoomMatch?now:null,content_origin:{host_id:hostId,room_id:h.metadata?.room_id||null,source_page_url:h.original_url,source_stream_url:h.metadata?.source_stream_url||null,captured_at:h.metadata?.captured_at||null,source_provider:"bigo_live",source_asset_id:h.source_asset_id||fp,fingerprint:fp,asset_origin:"bigo_live_live_capture",verified:canonicalRoomMatch,reviewed:canonicalRoomMatch,reviewed_at:canonicalRoomMatch?now:null,review_basis:canonicalRoomMatch?"canonical_room_url_and_host_id_match":"capture_metadata",rights_evidence:rights.evidence,originality_basis:rights.evidence.originality_basis},countries_allowed:["NG"],qa_status:v.ok?"pending":"review_required",alt_text:h.title||h.host_name||"ResoFit live-stream highlight",content_pillar:"live_stream",fingerprint:fp,intelligence:{...(h.metadata||{}),host_id:hostId,bigo_verified_host_id:verifiedHost,rights_verified:rights.explicit&&rights.allowed,configured_republication_authorized:rights.allowed,originality_verified:rights.evidence.ownership_verified===true,ownership_verified:rights.evidence.ownership_verified===true,rights_independently_verified:rights.evidence.independent_rights_verified===true,rights_evidence:rights.evidence,publication_eligibility:publicationEligibility,media_qa:{passed:v.ok,reasons:v.reasons,fps:h.metadata?.fps,avg_fps:h.metadata?.avg_fps,cfr:h.metadata?.cfr,codec:h.metadata?.codec||"h264",pixel_format:h.metadata?.pixel_format||"yuv420p",cover_url:h.metadata?.cover_url,blob_url:h.blob_url}}};
 const x=await db.from("content_asset_registry").upsert(asset,{onConflict:"source_provider,source_asset_id"}).select("id").single();if(x.error)throw x.error;
 const q=await db.from("content_queue").select("id").eq("campaign_key","live_stream_highlights").contains("metadata",{live_highlight_id:old.id}).maybeSingle();if(q.error)throw q.error;
 let qid=q.data?.id;
 if(!qid){const z=await db.from("content_queue").insert({title:h.title||`ResoFit Live Highlight — ${h.host_name||hostId}`,asset_url:h.blob_url,public_id:h.source_asset_id||fp,caption:h.caption||h.title||"Live from the ResoFit movement.",platforms,status:"draft",metadata:{source:"bigo_live",source_type:"bigo_live",campaign:"live_stream_highlights",fanout_to_telegram:true,live_highlight_id:old.id,content_asset_id:x.data.id,host_id:hostId,host_name:h.host_name||null,bigo_verified_host_id:verifiedHost,rights_verified:rights.explicit&&rights.allowed,ownership_verified:rights.evidence.ownership_verified===true,rights_independently_verified:rights.evidence.independent_rights_verified===true,rights_evidence:rights.evidence,publication_eligibility:publicationEligibility,original_url:h.original_url,blob_url:h.blob_url,cover_url:h.metadata?.cover_url,fingerprint:fp,technical_qa:{passed:v.ok,reasons:v.reasons}},campaign_key:"live_stream_highlights",platform:platforms[0]||null,destination:"https://resofit.fit",safety_checked:false}).select("id").single();if(z.error)throw z.error;qid=z.data.id}
 await db.from("resofit_live_highlights").update({status:"pending",content_asset_id:x.data.id,content_queue_id:qid,error_message:null,processed_at:now,updated_at:now}).eq("id",old.id);
 return {accepted:true,highlight_id:old.id,content_asset_id:x.data.id,content_queue_id:qid,publication_eligibility:publicationEligibility};
}
function parseAllowlist(value:any):Set<string>{
 const values=Array.isArray(value)?value:(typeof value==="string"?value.split(/[\\s,;]+/):[]);
 return new Set(values.map((x:any)=>String(x).trim()).filter(Boolean));
}
Deno.serve(async r=>{if(!(await auth(r)))return out({error:"Unauthorized"},401);if(r.method==="GET"){const {data,error}=await db.from("bigo_sources").select("bigo_id,source_url,display_name,active,capture_enabled,updated_at,metadata").eq("active",true).eq("capture_enabled",true).order("bigo_id").order("updated_at",{ascending:false});if(error)return out({error:error.message},500);const byHost=new Map();for(const row of data||[]){const prior=byHost.get(row.bigo_id);const score=(row.metadata?.bigo_verified_host===true?4:0)+(canonicalBigoRoomUrl(row.source_url,row.bigo_id)?2:0)+(row.metadata?.rights_manifest_verified===true?1:0);if(!prior||score>prior.score)byHost.set(row.bigo_id,{score,row});}const hosts=[...byHost.values()].map(x=>x.row);return out({ok:true,source:"supabase.bigo_sources",count:hosts.length,hosts})}if(r.method!=="POST")return out({error:"POST required"},405);try{const b:any=await r.json().catch(()=>({}));
if (b.action === "resolve_bigo_room") {
  const hostId = typeof b.host_id === "string" ? b.host_id.trim() : "";
  const cookie = typeof b.cookie_header === "string" ? b.cookie_header.trim() : "";
  if (!/^[A-Za-z0-9_.-]{1,128}$/.test(hostId) || cookie.length > 8192 || /[\\r\\n]/.test(cookie)) return out({ ok: false, error: "INVALID_BIGO_ROOM_REQUEST" }, 400);
  const { data: source, error: sourceError } = await db.from("bigo_sources").select("bigo_id,display_name,active,capture_enabled").eq("bigo_id", hostId).eq("active", true).eq("capture_enabled", true).maybeSingle();
  if (sourceError) return out({ ok: false, error: "SOURCE_REGISTRY_LOOKUP_FAILED" }, 500);
  if (!source) return out({ ok: false, error: "HOST_NOT_ACTIVE_FOR_CAPTURE" }, 403);
  try {
    const result = await resolveBigoRoom(hostId, cookie);
    return out({ ...result.body, name: result.body.name || source.display_name || hostId }, result.status);
  } catch (error) {
    return out({ ok: false, error: "BIGO_REGIONAL_RESOLUTION_FAILED", detail: String(error instanceof Error ? error.message : "BIGO resolution failed").slice(0, 160), region: Deno.env.get("SB_REGION") || "unknown" }, 502);
  }
}

if(b.action==="publish_approved_queue"){
 if(!(await githubWorkflowAuth(r)))return out({error:"Trusted GitHub Actions identity required."},403);
 if(b.publish_authorized!==true||b.no_publish===true)return out({error:"Explicit publish_authorized:true required."},403);
 const verifiedHostIds=parseAllowlist(b.verified_host_ids);
 const lookbackHours=Math.min(Math.max(Number(b.lookback_hours||24),1),24);
 const limit=Math.min(Math.max(Number(b.limit||10),1),10);
 const cutoff=new Date(Date.now()-lookbackHours*60*60*1000).toISOString();
 const {data:items,error:itemsError}=await db.from("content_queue").select("id,platform,metadata,created_at").eq("campaign_key","live_stream_highlights").eq("status","approved").gte("created_at",cutoff).order("created_at",{ascending:true}).limit(50);
 if(itemsError)return out({error:"Approved BIGO queue lookup failed."},500);
 const candidateIds=(items||[]).map((x:any)=>String(x.id));
 const {data:priorLogs,error:priorLogError}=candidateIds.length?await db.from("content_publish_log").select("queue_id,status").in("queue_id",candidateIds):{data:[],error:null};
 if(priorLogError)return out({error:"Existing BIGO publish receipts could not be checked."},500);
 const alreadyPublished=new Set((priorLogs||[]).filter((x:any)=>["scheduled","published","success"].includes(String(x.status||"").toLowerCase())).map((x:any)=>String(x.queue_id)));
 const published:any[]=[];
 let attempted=0;
 for(const item of items||[]){
  if(attempted>=limit)break;
  const queueId=String(item.id),meta:any=item.metadata||{},platform=String(item.platform||"").toLowerCase(),hostId=String(meta.host_id||"").trim(),assetId=String(meta.content_asset_id||meta.source_asset_id||"").trim();
  if(alreadyPublished.has(queueId)){published.push({queue_id:queueId,platform,skipped:true,reason:"publish_receipt_already_exists"});continue;}
  const eligibility=meta.publication_eligibility||{},platformQA=meta.platform_qa?.[platform]||{};
  const rights=hostId?await resolveBigoRights(hostId,verifiedHostIds):{allowed:false,explicit:false,evidence:{allowlist_member:false}};
  if(!hostId||!assetId||!["tiktok","youtube","google_business"].includes(platform)||!rights.evidence.allowlist_member||!rights.allowed||!rights.explicit||eligibility.eligible!==true||eligibility.source_identity_matches!==true||eligibility.technical_qa_passed!==true||platformQA.eligible!==true){
   published.push({queue_id:queueId,platform,skipped:true,reason:"publication_requirements_not_met"});continue;
  }
  const {data:asset,error:assetError}=await db.from("content_asset_registry").select("id,qa_status,tiktok_eligible,youtube_eligible,google_business_eligible").eq("id",assetId).maybeSingle();
  if(assetError||!asset||asset.qa_status!=="approved"||(platform==="tiktok"&&asset.tiktok_eligible!==true)||(platform==="youtube"&&asset.youtube_eligible!==true)||(platform==="google_business"&&asset.google_business_eligible!==true)){
   published.push({queue_id:queueId,platform,skipped:true,reason:"content_asset_registry_qa_or_platform_eligibility_failed"});continue;
  }
  attempted++;
  const br=await fetch(`${url}/functions/v1/chatb2k-publishing-router`,{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${key}`},body:JSON.stringify({id:queueId})});
  const bt=await br.text();let bd:any;try{bd=JSON.parse(bt)}catch{bd={raw:bt}};
  published.push({queue_id:queueId,platform,ok:br.ok,status:br.status,data:bd});
  if(br.ok&&bd?.status==="scheduled")await db.from("resofit_live_highlights").update({status:"posted",content_queue_id:queueId,updated_at:new Date().toISOString()}).eq("content_asset_id",assetId);
 }
 const failed=published.filter((x:any)=>x.ok===false);
 return out({ok:true,action:"publish_approved_queue",lookback_hours:lookbackHours,approved_candidates:(items||[]).length,attempted,published,fallback:failed.length?{status:"deferred_to_social_fanout_cron",failed_queue_ids:failed.map((x:any)=>x.queue_id)}:null,publishing:true});
}
if(b.action==="record_workflow_run"){
 if(!(await githubWorkflowAuth(r)))return out({error:"Trusted GitHub Actions identity required."},403);
 const runId=Number(b.github_run_id),attempt=Number(b.run_attempt||1),status=String(b.status||"");
 if(!Number.isSafeInteger(runId)||runId<=0||!Number.isSafeInteger(attempt)||attempt<=0||!["running","success","failure","cancelled"].includes(status))return out({error:"Invalid workflow receipt."},400);
 const startedAt=b.started_at||new Date().toISOString();
 let publishReceiptCount=0;
 if(status!=="running"){
  const {count,error:publishCountError}=await db.from("content_publish_log").select("id",{count:"exact",head:true}).eq("status","published").gte("created_at",startedAt);
  if(publishCountError)return out({error:"Published receipt count could not be verified."},500);
  publishReceiptCount=count||0;
 }
 const receipt={workflow_name:"BIGO Live -> Vercel Blob + Dropbox -> ChatB2K QA/Enrich",status,started_at:startedAt,completed_at:status==="running"?null:new Date().toISOString(),captured_count:Math.max(0,Number(b.captured_count)||0),capture_failure_count:Math.max(0,Number(b.capture_failure_count)||0),archive_verified_count:Math.max(0,Number(b.archive_verified_count)||0),publish_receipt_count:publishReceiptCount,error_summary:typeof b.error_summary==="string"?b.error_summary.slice(0,500):null,receipt:{source:"github_actions_oidc",run_url:typeof b.run_url==="string"?b.run_url.slice(0,500):null,archive_provider:"vercel_blob_primary_dropbox_archive",publish_receipt_source:"content_publish_log",reported_at:new Date().toISOString()}};
 const {data,error}=await db.from("no_cappn_workflow_runs").upsert({github_run_id:runId,run_attempt:attempt,...receipt,updated_at:new Date().toISOString()},{onConflict:"github_run_id,run_attempt"}).select("id,status,github_run_id,run_attempt").single();
 if(error)return out({error:"Workflow receipt persistence failed."},500);
 return out({ok:true,workflow_run:data});
}
if(b.storage_only!==true&&!(await githubWorkflowAuth(r)))return out({error:"Publishing ingestion requires the trusted BIGO GitHub workflow identity; legacy ingest keys are storage-only."},403);const requestedHighlights=Array.isArray(b.highlights)?b.highlights:[];if(requestedHighlights.length>1)return out({ok:false,error:"Single-host production verification required before batch ingestion.",max_highlights:1,received_highlights:requestedHighlights.length},409);const verifiedHostIds=parseAllowlist(b.verified_host_ids);const results=[];for(const h of Array.isArray(b.highlights)?b.highlights:[])results.push(await ingest(h,verifiedHostIds));if(b.storage_only===true){return out({ok:true,storage_only:true,results,stored:results.filter((x:any)=>x?.accepted||x?.duplicate).length,publishing:false,reason:"This batch was explicitly marked storage_only"})}const cron=await cronSecret();const er=await fetch(`${url}/functions/v1/content-intelligence-enricher`,{method:"POST",headers:{"content-type":"application/json","x-content-cron-secret":cron},body:JSON.stringify({limit:Math.min(Math.max(Number(b.limit||10),1),10),campaign:"live_stream_highlights"})});const et=await er.text();let ed:any;try{ed=JSON.parse(et)}catch{ed={raw:et}}if(!er.ok)return out({ok:false,results,enrichment_status:er.status,enrichment:ed},502);const archiveResults:any[]=[]; if (b.archive_drive === true) { for(const r of results||[]){ if(r?.accepted && r?.content_asset_id){ try{ const ar=await fetch(url+"/functions/v1/drive-asset-archiver",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},body:JSON.stringify({content_asset_id:r.content_asset_id,source_asset_id:r.content_asset_id,archive_class:"CAPTURED",metadata:{pipeline:"bigo-live-pipeline"}})}); const at=await ar.text(); let aj:any; try{aj=JSON.parse(at)}catch{aj={raw:at.slice(0,300)}} archiveResults.push({content_asset_id:r.content_asset_id,http_status:ar.status,ok:ar.ok,result:aj}); }catch(e){archiveResults.push({content_asset_id:r.content_asset_id,ok:false,error:e instanceof Error?e.message:String(e)});} } }
} // Google Drive archival is opt-in; Dropbox remains the BIGO capture archive by default.
const submittedAssetIds=(results||[]).map((x:any)=>x?.content_asset_id).filter(Boolean);
const approved:any[]=[];
if(submittedAssetIds.length){
 const base=()=>db.from("content_queue").select("id,platform,metadata").eq("campaign_key","live_stream_highlights").eq("status","approved");
 const [byContentAsset,bySourceAsset]=await Promise.all([
  base().in("metadata->>content_asset_id",submittedAssetIds),
  base().in("metadata->>source_asset_id",submittedAssetIds)
 ]);
 if(byContentAsset.error)throw byContentAsset.error;
 if(bySourceAsset.error)throw bySourceAsset.error;
 const uniqueApproved=new Map<string,any>();
 for(const row of [...(byContentAsset.data||[]),...(bySourceAsset.data||[])])uniqueApproved.set(String(row.id),row);
 approved.push(...uniqueApproved.values());
}
if(b.no_publish===true){return out({ok:true,no_publish:true,results,enrichment_status:er.status,enrichment:ed,approved_live:approved?.length||0,published:[],fallback:null,archiveResults,archive_failures:archiveResults.filter((x:any)=>!x.ok||x.http_status>=400).length,publishing:false})}
if(b.publish_authorized!==true){return out({ok:true,no_publish:true,results,enrichment_status:er.status,enrichment:ed,approved_live:approved?.length||0,published:[],fallback:null,archiveResults,archive_failures:archiveResults.filter((x:any)=>!x.ok||x.http_status>=400).length,publishing:false,reason:"Explicit publish_authorized:true required for external distribution"})}
const published=[];
for(const item of approved||[]){
 const hostId=String(item?.metadata?.host_id||"").trim();
 const rights=hostId?await resolveBigoRights(hostId,verifiedHostIds):{allowed:false,explicit:false,evidence:{allowlist_member:false}};
 if(!rights.evidence.allowlist_member||!rights.allowed||!rights.explicit||item?.metadata?.publication_eligibility?.source_identity_matches!==true||item?.metadata?.publication_eligibility?.technical_qa_passed!==true){published.push({queue_id:item.id,platform:item.platform,skipped:true,reason:"publication_requirements_not_met"});continue;}
 const br=await fetch(`${url}/functions/v1/chatb2k-publishing-router`,{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${key}`},body:JSON.stringify({id:item.id})});
 const bt=await br.text();let bd:any;try{bd=JSON.parse(bt)}catch{bd={raw:bt}}
 published.push({queue_id:item.id,platform:item.platform,ok:br.ok,status:br.status,data:bd});
 if(br.ok&&bd?.status==="scheduled"){
   await db.from("resofit_live_highlights").update({status:"posted",content_queue_id:item.id,updated_at:new Date().toISOString()}).eq("content_asset_id",item?.metadata?.content_asset_id || item?.metadata?.source_asset_id || "");
 }
}
const bufferFailed=(published||[]).some((p:any)=>!p.ok);
let fallback:any=null;
if(bufferFailed){
 fallback={
   status:"deferred_to_social_fanout_cron",
   reason:"ChatB2K publishing router did not accept the approved queue item; review the selected provider route and adapter response.",
   failed_buffer_queue_ids:(published||[]).filter((p:any)=>!p.ok).map((p:any)=>p.queue_id)
 };
}
return out({ok:true,results,enrichment_status:er.status,enrichment:ed,approved_live:approved?.length||0,published,fallback,archiveResults,archive_failures:archiveResults.filter((x:any)=>!x.ok||x.http_status>=400).length})}catch(e){return out({ok:false,error:e instanceof Error?e.message:String(e)},500)}});
