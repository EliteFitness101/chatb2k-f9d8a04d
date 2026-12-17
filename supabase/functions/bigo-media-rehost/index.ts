import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "resofit-social-media";
const PUBLIC_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/bigo-highlights/`;
const db = createClient(SUPABASE_URL, SERVICE_ROLE);
const out = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
function same(a: string, b: string) { if (!a || !b || a.length !== b.length) return false; let d=0; for(let i=0;i<a.length;i++) d|=a.charCodeAt(i)^b.charCodeAt(i); return d===0; }
async function expectedSecret() { const env=Deno.env.get("BUFFER_CRON_SECRET")||""; if(env)return env; const {data,error}=await db.rpc("get_buffer_cron_secret"); if(error||!data)throw new Error("Buffer cron secret unavailable"); return String(data); }
type R2Config = { accountId:string; bucket:string; accessKeyId:string; secretAccessKey:string; publicBaseUrl:string };
function r2Config(): R2Config | null {
  const accountId=(Deno.env.get("R2_ACCOUNT_ID")||"").trim();
  const bucket=(Deno.env.get("R2_BUCKET_NAME")||Deno.env.get("R2_BUCKET")||"").trim();
  const accessKeyId=(Deno.env.get("R2_ACCESS_KEY_ID")||"").trim();
  const secretAccessKey=(Deno.env.get("R2_SECRET_ACCESS_KEY")||"").trim();
  const publicBaseUrl=(Deno.env.get("R2_PUBLIC_BASE_URL")||"https://media.resofit.fit").trim().replace(/\/+$/,"");
  if(!accountId||!bucket||!accessKeyId||!secretAccessKey)return null;
  const u=new URL(publicBaseUrl);
  if(u.protocol!=="https:"||u.hostname!=="media.resofit.fit")throw new Error("R2_PUBLIC_BASE_URL must be https://media.resofit.fit");
  return {accountId,bucket,accessKeyId,secretAccessKey,publicBaseUrl};
}
function awsEncode(v:string){return encodeURIComponent(v).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());}
function hex(b:ArrayBuffer){return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");}
async function sha256Hex(v:ArrayBuffer|string){return hex(await crypto.subtle.digest("SHA-256",typeof v==="string"?new TextEncoder().encode(v):v));}
async function hmac(k:Uint8Array,v:string){const keyBytes=new Uint8Array(k.byteLength);keyBytes.set(k);const key=await crypto.subtle.importKey("raw",keyBytes.buffer,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(v)));}
async function signedR2(cfg:R2Config,method:"PUT"|"HEAD",key:string,data?:ArrayBuffer,mime?:string){
  const host=cfg.accountId+".r2.cloudflarestorage.com";
  const uri="/"+awsEncode(cfg.bucket)+"/"+key.split("/").map(awsEncode).join("/");
  const now=new Date();
  const amz=now.toISOString().replace(/[:-]|\.\d{3}/g,"");
  const day=amz.slice(0,8);
  const payload=await sha256Hex(data||new ArrayBuffer(0));
  const h:Record<string,string>={host,"x-amz-content-sha256":payload,"x-amz-date":amz};
  if(method==="PUT")h["content-type"]=mime||"application/octet-stream";
  const names=Object.keys(h).sort();
  const signed=names.join(";");
  const canonicalHeaders=names.map(n=>n+":"+h[n].trim()+"\n").join("");
  const scope=day+"/auto/s3/aws4_request";
  const canonical=[method,uri,"",canonicalHeaders,signed,payload].join("\n");
  const toSign=["AWS4-HMAC-SHA256",amz,scope,await sha256Hex(canonical)].join("\n");
  const kd=await hmac(new TextEncoder().encode("AWS4"+cfg.secretAccessKey),day);
  const kr=await hmac(kd,"auto");
  const ks=await hmac(kr,"s3");
  const signing=await hmac(ks,"aws4_request");
  const keyObj=await crypto.subtle.importKey("raw",signing,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=hex(await crypto.subtle.sign("HMAC",keyObj,new TextEncoder().encode(toSign)));
  const headers=new Headers({"x-amz-content-sha256":payload,"x-amz-date":amz,"authorization":"AWS4-HMAC-SHA256 Credential="+cfg.accessKeyId+"/"+scope+", SignedHeaders="+signed+", Signature="+sig});
  if(method==="PUT")headers.set("content-type",mime||"application/octet-stream");
  return await fetch("https://"+host+uri,{method,headers,body:method==="PUT"?data:undefined,signal:AbortSignal.timeout(60000)});
}
async function uploadR2Object(key:string,data:ArrayBuffer,mime:string,cfg:R2Config,kind:"video"|"image"){
  const put=await signedR2(cfg,"PUT",key,data,mime);
  if(!put.ok)throw new Error("R2 S3 PUT HTTP "+put.status+" "+(await put.text()).slice(0,250));
  const head=await signedR2(cfg,"HEAD",key);
  if(!head.ok)throw new Error("R2 S3 HEAD HTTP "+head.status);
  const url=cfg.publicBaseUrl+"/"+key.split("/").map(awsEncode).join("/");
  const check=await fetch(url,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(15000)});
  const ct=(check.headers.get("content-type")||"").toLowerCase();
  if(!check.ok||!ct.startsWith(kind+"/"))throw new Error("R2 public CDN HEAD HTTP "+check.status);
  return url;
}
async function uploadSupabaseObject(path: string, data: ArrayBuffer, mime: string, kind: "video" | "image") {
  const { error } = await db.storage.from(BUCKET).upload(path, data, { contentType: mime, upsert: true, cacheControl: "31536000" });
  if (error) throw new Error(`Supabase Storage upload failed: ${JSON.stringify(error)}`);
  const { data: publicData } = db.storage.from(BUCKET).getPublicUrl(path);
  const url = String(publicData?.publicUrl || "");
  if (!url.startsWith(PUBLIC_PREFIX)) throw new Error("Supabase Storage public URL verification failed");
  const check = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(10000) });
  const contentType = (check.headers.get("content-type") || "").toLowerCase();
  if (!check.ok || !contentType.startsWith(kind + "/")) throw new Error(`Supabase Storage ${kind} readback failed: HTTP ${check.status}`);
  return url;
}
function allowedDropbox(url: string) { try { const u=new URL(url); return u.protocol==="https:"&&(u.hostname==="www.dropbox.com"||u.hostname==="dl.dropboxusercontent.com")&&/^\/scl\/fi\/[A-Za-z0-9_-]+\/[^/]+$/.test(u.pathname)&&Boolean(u.searchParams.get("rlkey"))&&u.searchParams.get("dl")==="1"; } catch { return false; } }
function allowedBlob(url: string) { try { const u=new URL(url); const allowedPath=/^\/buffer\/assets\/bigo_highlights\//.test(u.pathname)||/^\/bigo_highlights\//.test(u.pathname)||/^\/bigo\/hosts\/[A-Za-z0-9_.-]+\/(processed|metadata)\/[^/]+$/.test(u.pathname); return u.protocol==="https:"&&u.hostname==="ab2ttlkn9no0tuoa.public.blob.vercel-storage.com"&&allowedPath&&/\.(mp4|mov|jpg|jpeg|png|webp)$/i.test(u.pathname); } catch { return false; } }
function allowedR2Media(url:string,kind:"video"|"image"){try{const u=new URL(url);if(u.protocol!=="https:"||u.hostname!=="media.resofit.fit"||u.username||u.password)return false;const p=u.pathname;if(!(p.startsWith("/public/bigo/")||p.startsWith("/chatb2k/bigo-highlights/")))return false;return kind==="video"?/\.(mp4|mov)$/i.test(p):/\.(jpg|jpeg|png|webp)$/i.test(p);}catch{return false;}}
function detectImageMime(data:ArrayBuffer):"image/jpeg"|"image/png"|"image/webp"|null{
 const b=new Uint8Array(data);
 if(b.length>=3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return "image/jpeg";
 if(b.length>=8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47&&b[4]===0x0d&&b[5]===0x0a&&b[6]===0x1a&&b[7]===0x0a)return "image/png";
 if(b.length>=12&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP")return "image/webp";
 return null;
}

Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return out({error:"POST required"},405);
 let expected=""; try{expected=await expectedSecret()}catch{return out({error:"Auth configuration unavailable"},503)}
 if(!same(req.headers.get("x-buffer-cron-secret")||"",expected))return out({error:"Unauthorized"},401);
 try{
  const body=await req.json().catch(()=>({})); const queueId=String(body?.queue_id||"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(queueId))return out({error:"Valid queue_id required"},400);
  const {data:item,error:itemError}=await db.from("content_queue").select("id,status,platform,asset_url,metadata,title").eq("id",queueId).maybeSingle();
  if(itemError)throw itemError; if(!item)return out({error:"Queue item not found"},404);
  if(!["tiktok","tiktok_recruit","instagram"].includes(String(item.platform))||!["approved","failed","scheduled"].includes(String(item.status)))return out({error:"Only approved/failed TikTok items may be rehosted"},409);
  const assetId=String(item.metadata?.content_asset_id||""); if(!/^[0-9a-f-]{36}$/i.test(assetId))return out({error:"Missing content_asset_id"},409);
  const {data:asset,error:assetError}=await db.from("content_asset_registry").select("id,canonical_url,asset_type,mime_type,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers").eq("id",assetId).maybeSingle();
  if(assetError)throw assetError;
  const evidence=asset?.rights_evidence||{}; const rightsGate=asset?.rights_status==="verified"||(asset?.rights_status==="attested"&&evidence.rights_verified===true&&evidence.configured_republication_authorized===true&&evidence.allowlist_member===true&&evidence.source_registry_active===true&&evidence.source_registry_capture_enabled===true); if(!asset||asset.asset_type!=="video"||!rightsGate||asset.commercial_status!=="authorized"||asset.qa_status!=="approved"||asset.origin_review_status!=="approved"||!asset.rights_evidence||Object.keys(asset.rights_evidence).length===0||(Array.isArray(asset.publish_blockers)&&asset.publish_blockers.length>0))return out({error:"Rights/origin/QA gate did not pass"},409);
  let publicUrl=String(asset.canonical_url||""); let bytes=0; let mime=String(asset.mime_type||"video/mp4").toLowerCase();
  const r2:R2Config|null=null; // BIGO publication media is served from the verified Supabase public bucket; no Cloudflare dependency.
  const sourceUrl=allowedDropbox(String(item.metadata?.blob_url||""))?String(item.metadata.blob_url):String(item.asset_url||"");
  let alreadyR2=false; if(allowedR2Media(publicUrl,"video"))publicUrl=sourceUrl; const alreadySupabase=publicUrl.startsWith(PUBLIC_PREFIX)&&/^[0-9a-f-]{36}[.](mp4|mov)$/.test(publicUrl.slice(PUBLIC_PREFIX.length)); const alreadyRehosted=false; let storageBackend="unknown"; let r2FallbackReason="";
  if(alreadyR2){
    const check=await fetch(publicUrl,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(check.ok&&(check.headers.get("content-type")||"").toLowerCase().startsWith("video/")){bytes=Number(check.headers.get("content-length")||"0");storageBackend="cloudflare-r2";}
    else { publicUrl=sourceUrl; alreadyR2=false; r2FallbackReason="existing_r2_public_readback_failed; rehosted_to_supabase_storage"; }
  }else if(alreadySupabase){
    const check=await fetch(publicUrl,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(!check.ok||!(check.headers.get("content-type")||"").toLowerCase().startsWith("video/"))return out({error:"Existing Supabase Storage media failed HEAD verification",status:check.status},502);
    bytes=Number(check.headers.get("content-length")||"0");storageBackend="supabase-storage";
  }else if(alreadyRehosted){
    // Idempotent recovery: storage upload succeeded on a prior attempt; only the queue-row update remained.
    const check=await fetch(publicUrl,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(!check.ok||!(check.headers.get("content-type")||"").toLowerCase().startsWith("video/"))return out({error:"Existing public media object failed HEAD verification",status:check.status},502);
    bytes=Number(check.headers.get("content-length")||"0"); storageBackend="supabase-storage";
  }else{
    if(!allowedDropbox(publicUrl)&&!allowedBlob(publicUrl)&&!alreadySupabase)return out({error:"Source must be an allowlisted Dropbox, Vercel Blob, or same-project Supabase Storage video URL"},400);
    const source=await fetch(publicUrl,{redirect:"follow",signal:AbortSignal.timeout(30000)});
    if(!source.ok||!source.body)return out({error:"Source download failed",source_status:source.status},502);
    mime=(source.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    const length=Number(source.headers.get("content-length")||"0");
    const binaryMime=mime==="application/binary"||mime==="application/octet-stream";
    if(mime!=="video/mp4"&&mime!=="video/quicktime"&&!binaryMime){await source.body.cancel();return out({error:"Unsupported source MIME type",mime},415);}
    if(length>50*1024*1024){await source.body.cancel();return out({error:"Source exceeds 50 MB rehost limit",length},413);}
    const data=await source.arrayBuffer(); bytes=data.byteLength;
    if(bytes<1024||bytes>50*1024*1024)return out({error:"Downloaded media size outside allowed range",bytes},413);
    const isFtyp=data.byteLength>12&&String.fromCharCode(...new Uint8Array(data.slice(4,8)))==="ftyp";
    if(binaryMime&&!isFtyp)return out({error:"Binary source failed MP4/QuickTime signature verification",mime},415);
    if(binaryMime)mime=new URL(publicUrl).pathname.toLowerCase().endsWith(".mov")?"video/quicktime":"video/mp4";
    const ext=mime==="video/quicktime"?"mov":"mp4"; const path=`bigo-highlights/${assetId}.${ext}`; const r2Key=`chatb2k/bigo-highlights/${assetId}.${ext}`;
    publicUrl=await uploadSupabaseObject(path,data,mime,"video");
    storageBackend="supabase-storage";
    const {error:registryUpdateError}=await db.from("content_asset_registry").update({canonical_url:publicUrl,mime_type:mime,updated_at:new Date().toISOString()}).eq("id",assetId);
    if(registryUpdateError)throw new Error(`Registry update failed: ${JSON.stringify(registryUpdateError)}`);
  }
  let coverUrl=String(item.metadata?.cover_url||""); let coverStorageBackend="none";
  const coverAlreadyR2=!!coverUrl&&allowedR2Media(coverUrl,"image");
  const coverAlreadySupabase=!!coverUrl&&coverUrl.startsWith(PUBLIC_PREFIX);
  if(coverAlreadyR2){
    const coverHead=await fetch(coverUrl,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(!coverHead.ok||!(coverHead.headers.get("content-type")||"").toLowerCase().startsWith("image/"))throw new Error(`Existing R2/CDN cover failed HEAD verification: HTTP ${coverHead.status}`);
    coverStorageBackend="cloudflare-r2";
  }else if(coverAlreadySupabase&&!r2){
    const coverHead=await fetch(coverUrl,{method:"HEAD",redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(!coverHead.ok||!(coverHead.headers.get("content-type")||"").toLowerCase().startsWith("image/"))throw new Error(`Existing Supabase cover failed HEAD verification: HTTP ${coverHead.status}`);
    coverStorageBackend="supabase-storage";
  }else if(coverUrl){
    if(!allowedDropbox(coverUrl)&&!allowedBlob(coverUrl)&&!coverAlreadySupabase)throw new Error("Cover source must be an allowlisted Dropbox, Vercel Blob, or same-project Supabase Storage URL");
    const coverResponse=await fetch(coverUrl,{redirect:"follow",signal:AbortSignal.timeout(30000)});
    if(!coverResponse.ok)throw new Error(`Cover download failed: HTTP ${coverResponse.status}`);
    const coverHeaderMime=(coverResponse.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    const coverData=await coverResponse.arrayBuffer();
    if(coverData.byteLength<256||coverData.byteLength>5*1024*1024)throw new Error("Cover image size outside allowed range");
    const coverMime=detectImageMime(coverData);
    if(!coverMime)throw new Error("Cover bytes are not a supported JPEG, PNG, or WebP image");
    const normalizedHeaderMime=coverHeaderMime==="image/jpg"?"image/jpeg":coverHeaderMime;
    if(normalizedHeaderMime&&normalizedHeaderMime!==coverMime&&!["application/octet-stream","application/binary","binary/octet-stream"].includes(normalizedHeaderMime))throw new Error("Cover MIME header does not match verified image bytes");
    const coverExt=coverMime==="image/png"?"png":coverMime==="image/webp"?"webp":"jpg";
    const coverPath=`bigo-highlights/${assetId}-cover.${coverExt}`;
    const coverR2Key=`chatb2k/bigo-highlights/${assetId}-cover.${coverExt}`;
    coverUrl=await uploadSupabaseObject(coverPath,coverData,coverMime,"image");
    coverStorageBackend="supabase-storage";
  }
  const {error:queueUpdateError}=await db.from("content_queue").update({asset_url:publicUrl,status:item.status==="scheduled"?"scheduled":"approved",error_message:null,updated_at:new Date().toISOString(),metadata:{...(item.metadata||{}),cover_url:coverUrl||item.metadata?.cover_url,rehosted_from:String(item.asset_url||""),rehosted_at:new Date().toISOString(),rehost_bucket:storageBackend,cover_rehost_bucket:coverStorageBackend,r2_fallback_reason:r2FallbackReason||null}}).eq("id",queueId);
  if(queueUpdateError)throw new Error(`Queue update failed: ${JSON.stringify(queueUpdateError)}`);
  const {error:queueSyncError}=await db.from("content_queue").update({asset_url:publicUrl,updated_at:new Date().toISOString()}).or(`metadata->>content_asset_id.eq.${assetId},metadata->>source_asset_id.eq.${assetId}`);
  if(queueSyncError)throw new Error(`Related queue URL sync failed: ${JSON.stringify(queueSyncError)}`);
  return out({ok:true,queue_id:queueId,content_asset_id:assetId,public_url:publicUrl,cover_url:coverUrl||null,bytes,mime,rights_gate:asset.rights_status==="verified"?"verified":"user_attested_authorized",storage_backend:storageBackend,cover_storage_backend:coverStorageBackend,recovery:alreadyRehosted||alreadyR2});
 }catch(e){return out({ok:false,error:e instanceof Error?e.message:JSON.stringify(e)},500);}
});
