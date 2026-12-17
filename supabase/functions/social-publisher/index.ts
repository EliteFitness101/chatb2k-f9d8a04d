import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import jpeg from "npm:jpeg-js@0.4.4";

const compressTelegramThumbnail=async(blob:Blob):Promise<Blob>=>{
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(bytes.length<3||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error("video_cover_not_jpeg");
 let decoded:any;
 try{decoded=jpeg.decode(bytes,{useTArray:true});}catch{throw Error("video_cover_decode_failed");}
 if(!decoded?.data||!decoded.width||!decoded.height)throw Error("video_cover_decode_failed");
 const scale=Math.min(1,320/Math.max(decoded.width,decoded.height));
 const width=Math.max(1,Math.round(decoded.width*scale));
 const height=Math.max(1,Math.round(decoded.height*scale));
 const data=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++){
  const sy=Math.min(decoded.height-1,Math.floor(y*decoded.height/height));
  for(let x=0;x<width;x++){
   const sx=Math.min(decoded.width-1,Math.floor(x*decoded.width/width));
   const si=(sy*decoded.width+sx)*4,di=(y*width+x)*4;
   data[di]=decoded.data[si];data[di+1]=decoded.data[si+1];data[di+2]=decoded.data[si+2];data[di+3]=decoded.data[si+3];
  }
 }
 for(const quality of [85,75,65,55]){
  const encoded=jpeg.encode({data,width,height},quality);
  if(encoded.data.length<=200*1024)return new Blob([encoded.data],{type:"image/jpeg"});
 }
 throw Error("video_cover_compression_failed");
};


const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cron=Deno.env.get("BUFFER_CRON_SECRET")||"";
const same=async(a:string,b:string)=>{const e=new TextEncoder();const[x,y]=await Promise.all([crypto.subtle.digest("SHA-256",e.encode(a)),crypto.subtle.digest("SHA-256",e.encode(b))]);const A=new Uint8Array(x),B=new Uint8Array(y);let d=0;for(let i=0;i<A.length;i++)d|=A[i]^B[i];return d===0};
const serviceRole=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const auth=async(r:Request)=>{const h=r.headers.get("x-social-cron-secret")||r.headers.get("x-buffer-cron-secret")||"";if(!!cron&&await same(h,cron))return true;const a=r.headers.get("authorization")||"";const bearer=a.startsWith("Bearer ")?a.slice(7):"";return !!serviceRole&&!!bearer&&await same(bearer,serviceRole)};
const vault=async(name:string)=>{const {data,error}=await db.rpc("get_social_secret",{p_name:name});if(error||!data)throw Error("secret_unavailable:"+name);return String(data)};
const tg=async(token:string,method:string,body:any)=>{const r=await fetch("https://api.telegram.org/bot"+token+"/"+method,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Error("telegram_"+method+":"+String(j.description||r.status));return j.result};

const trustedPublicMediaUrl=(value:string)=>{
 try{
  const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)return false;
  const host=u.hostname.toLowerCase(),path=u.pathname;
  const blob=host.endsWith(".public.blob.vercel-storage.com")&&host.length>".public.blob.vercel-storage.com".length&&path.length>1;
  const dropbox=(host==="www.dropbox.com"||host==="dl.dropboxusercontent.com")&&/^\/scl\/fi\/[A-Za-z0-9_-]+\/[^/]+$/.test(path)&&/^[A-Za-z0-9_-]+$/.test(u.searchParams.get("rlkey")||"")&&u.searchParams.get("dl")==="1";
  const supabase=host==="vbqjvmnhdtdhmeeudqnn.supabase.co"&&path.startsWith("/storage/v1/object/public/resofit-social-media/")&&/\.(mp4|mov|m4v|jpg|jpeg|png|webp)$/i.test(path);
  const r2=host==="media.resofit.fit"&&(path.startsWith("/public/")||path.startsWith("/chatb2k/"))&&/\.(mp4|mov|m4v|jpg|jpeg|png|webp|avif|gif)$/i.test(path);
  return blob||dropbox||supabase||r2;
 }catch{return false}
};
const tgUpload=async(token:string,method:string,chatId:string,url:string,caption:string,field:string,thumbnailUrl?:string)=>{
 if(!trustedPublicMediaUrl(url))throw Error("media_url_not_approved");
 const asset=await fetch(url,{redirect:"follow"});
 if(!asset.ok)throw Error("asset_fetch_http_"+asset.status);
 const blob=await asset.blob();
 if(blob.size===0)throw Error("asset_fetch_empty");
 const path=new URL(url).pathname;
 const filename=field==="photo"?"resofit-photo.jpg":field==="video"?"resofit-video.mp4":"resofit-media.bin";
 const form=new FormData();
 form.set("chat_id",chatId);
 form.set(field,blob,filename);
 if(field==="video"){if(!thumbnailUrl)throw Error("video_cover_url_required");if(!trustedPublicMediaUrl(thumbnailUrl)||!/\.(jpg|jpeg)(?:\?|$)/i.test(thumbnailUrl))throw Error("video_cover_url_not_approved");const cr=await fetch(thumbnailUrl,{redirect:"follow"});if(!cr.ok)throw Error("video_cover_fetch_http_"+cr.status);const cb=await cr.blob();if(cb.size===0)throw Error("video_cover_empty");const compressedCover=await compressTelegramThumbnail(cb);form.set("thumbnail",compressedCover,"resofit-cover.jpg");}
 if(caption)form.set("caption",caption.slice(0,1024));
 const r=await fetch("https://api.telegram.org/bot"+token+"/"+method,{method:"POST",body:form});
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)throw Error("telegram_"+method+":"+String(j.description||r.status));
 return j.result;
};

const publicText=(value:string, metadata:any={})=>{
 let out=String(value||"");
 out=out.replace(/https?:\/\/[^\s<>()]+/gi,"").replace(/(?:www\.)?dropbox(?:usercontent)?\.com\/[^\s<>()]+/gi,"");
 const sensitive:string[]=[];
 const visit=(v:any,k="")=>{
  if(v&&typeof v==="object"){for(const [key,val] of Object.entries(v))visit(val,key);return;}
  if(typeof v!=="string")return;
  if(/host|streamer|creator|nickname|bigo.*name|display.*name/i.test(k)&&v.trim().length>1)sensitive.push(v.trim());
  if(/host.?id|streamer.?id|bigo.?id/i.test(k)&&v.trim())sensitive.push(v.trim());
 };
 visit(metadata);
 for(const s of [...new Set(sensitive)].sort((a,b)=>b.length-a.length)){
  let at=out.toLowerCase().indexOf(s.toLowerCase());
  while(at>=0){out=out.slice(0,at)+out.slice(at+s.length);at=out.toLowerCase().indexOf(s.toLowerCase());}
 }
 out=out.replace(/\b(?:BIGO\s*)?(?:host|streamer|creator)\s*(?:id|#|:)\s*[A-Za-z0-9_-]{3,}\b/gi,"");
 out=out.replace(/\b\d{8,15}\b/g,"");
 out=out.replace(/\s{2,}/g," ").replace(/\s+([,.;!?])/g,"$1").trim();
 const invite=metadata?.campaign==="resonance_ng_daily_bigo_invite"&&metadata?.fanout_to_telegram===true&&metadata?.invite_url==="https://slink.bigovideo.tv/dpQ6ls?new_source=5"?"https://slink.bigovideo.tv/dpQ6ls?new_source=5":"";return (out+(invite?"\n\nJoin Resonance NG on BIGO: "+invite:"")).slice(0,1024);
};

const mediaType=(u:string)=>{if(/\.(mp4|mov|m4v)(\?|$)/i.test(u))return "video";if(/\.(jpg|jpeg|png|webp|heic)(\?|$)/i.test(u))return "photo";return "document"};

Deno.serve(async req=>{
 if(req.method!=="POST")return Response.json({error:"POST required"},{status:405});
 if(!(await auth(req)))return Response.json({error:"Unauthorized"},{status:401});
 const b=await req.json().catch(()=>({}));
 try{
  const {data:settings}=await db.from("content_automation_settings").select("paused,scheduler_enabled").eq("id",true).single();
  if(settings?.paused||settings?.scheduler_enabled===false)return Response.json({ok:true,status:"paused"});
  // Additive bot-identity reconciliation: verify protected Telegram bot tokens without activating unresolved destinations.
  try{
   const {data:botRows}=await db.from("social_destinations").select("id,auth_secret_ref,metadata,last_verified_at,active").eq("provider","telegram");
   for(const d of (botRows||[]).filter((x:any)=>x.metadata?.target_type==="bot_identity")){
    const stale=!d.last_verified_at || (Date.now()-new Date(d.last_verified_at).getTime()>6*60*60*1000);
    if(!stale)continue;
    try{const token=await vault(d.auth_secret_ref);const me=await tg(token,"getMe",{});const expected=String(d.metadata?.bot_username||"").toLowerCase();const actual=String(me.username||"").toLowerCase();const state=expected&&expected===actual?"bot_identity_verified":"bot_identity_mismatch";await db.from("social_destinations").update({last_verified_at:new Date().toISOString(),metadata:{...(d.metadata||{}),bot_username:me.username,bot_id:me.id,verification_state:state}}).eq("id",d.id)}catch(e){await db.from("social_destinations").update({last_verified_at:new Date().toISOString(),metadata:{...(d.metadata||{}),verification_state:"bot_identity_check_failed",verification_error:e instanceof Error?e.message:String(e)}}).eq("id",d.id)}
   }
  }catch(_e){}
  if(b.diagnostic){
   const {data:ds}=await db.from("social_destinations").select("id,provider,platform,external_channel_id,display_name,active,auth_secret_ref,last_verified_at,capabilities");
   const out:any[]=[];
   for(const d of ds||[]){
    let state="not_checked";
    if(d.provider==="telegram"&&d.auth_secret_ref){
     try{const token=await vault(d.auth_secret_ref);const me=await tg(token,"getMe",{});const botTarget=d.metadata?.target_type==="bot_identity";
       if(botTarget){state=(String(me.username||"").toLowerCase()===String(d.metadata?.bot_username||"").toLowerCase())?"bot_identity_verified":"bot_identity_mismatch";await db.from("social_destinations").update({last_verified_at:new Date().toISOString(),metadata:{...(d.metadata||{}),bot_username:me.username,bot_id:me.id,verification_state:state}}).eq("id",d.id)}
       else {const chat=await tg(token,"getChat",{chat_id:d.external_channel_id});const admins=await tg(token,"getChatMember",{chat_id:d.external_channel_id,user_id:me.id});state=(admins?.status==="administrator"&&admins?.can_post_messages!==false)?"verified":"bot_not_authorized_to_post";await db.from("social_destinations").update({last_verified_at:new Date().toISOString(),metadata:{...(d.metadata||{}),bot_username:me.username,chat_title:chat.title,verification_state:state}}).eq("id",d.id)}
     }catch(e){state=e instanceof Error?e.message:"verification_failed"}
    } else if(d.provider==="whatsapp") state="native_or_business_api_requires_supported_provider";
    out.push({id:d.id,provider:d.provider,platform:d.platform,display_name:d.display_name,active:d.active,state});
   }
   return Response.json({ok:true,destinations:out});
  }
  if(b.fanout){
   const {data:destinations}=await db.from("social_destinations").select("*").eq("active",true);
   const targets=(destinations||[]).filter((d:any)=>(d.provider==="telegram"&&!d.metadata?.agency_id&&!d.metadata?.managed_bot_registry_id&&d.metadata?.verification_state==="verified")||(d.provider==="whatsapp"&&d.active===true&&d.capabilities?.automation_mode==="native_queue"));
   const {data:src,error:se}=await db.from("content_queue").select("*").eq("status","approved").eq("safety_checked",true).eq("platform","tiktok").not("caption","is",null).neq("caption","").order("created_at",{ascending:false}).limit(100);
   if(se)throw se;
   let created=0;
   let selected:any=null;
   for(const candidate of (src||[]).filter((x:any)=>{const md=x.metadata||{};const st=String(md.source_type||md.source||"").toLowerCase();const bigo=st==="bigo_live"||md.campaign==="live_stream_highlights"||x.campaign_key==="live_stream_highlights";if(bigo){const re=md.rights_evidence||{};const el=md.publication_eligibility||{};const media=String(x.asset_url||"");const cover=String(md.cover_url||"");const evidenceOk=(re.status==="user_attested"&&Boolean(re.attested_at)&&re.rights_verified===true)||(re.status==="manifest_verified"&&re.rights_verified===true&&re.configured_republication_authorized===true);return x.platform==="tiktok"&&md.fanout_to_telegram===true&&md.external_distribution_authorized===true&&md.distribution_fanout===true&&String(x.caption||"").trim()&&trustedPublicMediaUrl(media)&&trustedPublicMediaUrl(cover)&&/\.(jpg|jpeg)(?:\?|$)/i.test(cover)&&el.eligible===true&&el.verified_host===true&&el.rights_allowlisted===true&&el.source_registry_active===true&&el.source_capture_enabled===true&&el.source_identity_matches===true&&el.technical_qa_passed===true&&el.commercial_republication_authorized===true&&evidenceOk&&re.allowlist_member===true&&re.source_registry_active===true&&re.source_registry_capture_enabled===true;}return false;}).sort((a:any,b:any)=>Number(!!b.asset_url)-Number(!!a.asset_url)||new Date(b.created_at).getTime()-new Date(a.created_at).getTime())){
    const md=candidate.metadata||{};
    const assetId=String(md.content_asset_id||md.source_asset_id||"");
    if(!assetId)continue;
    const {data:asset,error:assetError}=await db.from("content_asset_registry").select("id,qa_status,asset_type,mime_type,canonical_url,rights_status,commercial_status,origin_review_status,rights_evidence,publish_blockers,cover_qa").eq("id",assetId).maybeSingle();
    if(assetError||!asset||asset.qa_status!=="approved"||asset.asset_type!=="video"||!String(asset.mime_type||"").toLowerCase().startsWith("video/")||!String(asset.canonical_url||"").startsWith("https://")||asset.rights_status!=="verified"||asset.commercial_status!=="authorized"||asset.origin_review_status!=="approved"||!asset.rights_evidence||Object.keys(asset.rights_evidence).length===0||(Array.isArray(asset.publish_blockers)&&asset.publish_blockers.length>0)||!["true",true].includes(asset.cover_qa?.cover_verified))continue;
    selected=candidate;break;
   }
   let selectedTargets=targets;
   const selectedMetadata=selected?.metadata||{};
   const noCappnScope=selectedMetadata.no_cappn===true||Boolean(selectedMetadata.no_cappn_agency_id)||selectedMetadata.service_scope==="no_cappn";
   if(selected&&noCappnScope){
    selectedTargets=[];
    const agencyId=String(selectedMetadata.no_cappn_agency_id||"");
    if(/^[0-9a-f-]{36}$/i.test(agencyId)){
     const {data:agency,error:agencyError}=await db.from("no_cappn_agencies").select("id").eq("id",agencyId).eq("status","active").maybeSingle();
     if(agencyError)throw agencyError;
     if(agency){
      const {data:mappings,error:mappingError}=await db.from("no_cappn_telegram_destinations").select("social_destination_id,managed_bot_registry_id").eq("agency_id",agencyId).eq("status","active");
      if(mappingError)throw mappingError;
      const registryIds=[...new Set((mappings||[]).map((m:any)=>m.managed_bot_registry_id).filter(Boolean))];
      const {data:registries,error:registryError}=registryIds.length
       ?await db.from("client_bot_registry").select("id,agency_id,lifecycle_status,managed_by_master").in("id",registryIds)
       :{data:[],error:null};
      if(registryError)throw registryError;
      const validRegistryIds=new Set((registries||[]).filter((r:any)=>r.agency_id===agencyId&&r.lifecycle_status==="active"&&r.managed_by_master===true).map((r:any)=>r.id));
      const destinationIds=[...new Set((mappings||[]).filter((m:any)=>m.managed_bot_registry_id&&validRegistryIds.has(m.managed_bot_registry_id)).map((m:any)=>m.social_destination_id))];
      if(destinationIds.length){
       const {data:scopedDestinations,error:destinationError}=await db.from("social_destinations").select("*").in("id",destinationIds).eq("provider","telegram").eq("active",true);
       if(destinationError)throw destinationError;
       selectedTargets=(scopedDestinations||[]).filter((d:any)=>d.metadata?.agency_id===agencyId&&d.metadata?.verification_state==="verified"&&d.capabilities?.video===true);
      }
     }
    }
   }
   for(const item of (selected?[selected]:[])){
    for(const d of selectedTargets){
     const idem="fanout:"+item.id+":"+d.id;
     const {data:exists}=await db.from("social_publish_attempts").select("id").eq("idempotency_key",idem).maybeSingle();
     if(exists)continue;
     const {data:newItem,error}=await db.from("content_queue").insert({sku:item.sku,title:item.title,asset_url:item.asset_url||"",public_id:item.public_id||null,caption:publicText(String(item.caption||"").trim(),item.metadata||{}),platform:d.provider==="whatsapp"?"whatsapp":(d.platform||d.provider),destination:d.external_channel_id,status:"approved",safety_checked:item.safety_checked===true,scheduled_at:new Date().toISOString(),metadata:{...(item.metadata||{}),source_queue_id:item.id,social_destination_id:d.id,distribution_fanout:true,source_platform:item.platform,media_omitted_for_telegram_text_fallback:!item.asset_url}}).select("id").single();
     if(error)throw error;
     await db.from("social_publish_attempts").insert({queue_id:newItem.id,provider:d.provider,platform:d.platform||d.provider,destination_id:d.id,idempotency_key:idem,status:"queued",attempt_count:0,response_metadata:{source_queue_id:item.id}});
     created++;
    }
   }
   return Response.json({ok:true,created});
  }
  if(!b.id)return Response.json({ok:false,error:"id required"},{status:400});
  const {data:item,error}=await db.from("content_queue").select("*").eq("id",b.id).eq("status","approved").single(); if(error)throw error;
  const did=item.metadata?.social_destination_id;if(!did)throw Error("social_destination_id missing");
  const {data:d,error:de}=await db.from("social_destinations").select("*").eq("id",did).eq("active",true).single();if(de)throw de;
  const sourceType=String(item.metadata?.source_type||item.metadata?.source||"").toLowerCase();
  const noCappnScope=item.metadata?.no_cappn===true||Boolean(item.metadata?.no_cappn_agency_id)||item.metadata?.service_scope==="no_cappn";
  const agencyScopedDestination=Boolean(d.metadata?.agency_id||d.metadata?.managed_bot_registry_id);
  if(agencyScopedDestination&&!noCappnScope)throw Error("agency_scoped_destination_requires_matching_campaign_scope");
  if(noCappnScope){
   const agencyId=String(item.metadata?.no_cappn_agency_id||"");
   if(!/^[0-9a-f-]{36}$/i.test(agencyId)||d.metadata?.agency_id!==agencyId||!d.metadata?.managed_bot_registry_id)throw Error("no_cappn_agency_destination_required");
   const {data:mapping,error:mappingError}=await db.from("no_cappn_telegram_destinations").select("managed_bot_registry_id")
    .eq("agency_id",agencyId).eq("social_destination_id",d.id).eq("status","active").maybeSingle();
   if(mappingError||!mapping?.managed_bot_registry_id)throw Error("no_cappn_telegram_destination_not_authorized");
   const {data:registry,error:registryError}=await db.from("client_bot_registry").select("id,agency_id,lifecycle_status,managed_by_master")
    .eq("id",mapping.managed_bot_registry_id).eq("agency_id",agencyId).maybeSingle();
   if(registryError||!registry||registry.lifecycle_status!=="active"||registry.managed_by_master!==true)throw Error("no_cappn_managed_bot_not_active");
  }
  if(sourceType==="bigo_live"||item.metadata?.campaign==="live_stream_highlights"){
   if(item.metadata?.external_distribution_authorized!==true||item.metadata?.distribution_fanout!==true){
    await db.from("social_publish_attempts").upsert({queue_id:item.id,provider:d.provider,platform:d.platform||d.provider,destination_id:d.id,idempotency_key:"bigo-distribution-hold:"+item.id+":"+d.id,status:"blocked_distribution_authorization",attempt_count:0,last_error:"BIGO external distribution requires separate authorization and an explicit per-asset fan-out grant.",response_metadata:{source_type:"bigo_live",external_distribution_authorized:item.metadata?.external_distribution_authorized===true,distribution_fanout:item.metadata?.distribution_fanout===true}},{onConflict:"idempotency_key"});
    return Response.json({ok:false,status:"blocked_distribution_authorization",reason:"explicit_distribution_authorization_required"},{status:403});
   }
   const re=item.metadata?.rights_evidence||{};const eligibility=item.metadata?.publication_eligibility||{};const assetId=String(item.metadata?.content_asset_id||item.metadata?.source_asset_id||"");const {data:asset}=assetId?await db.from("content_asset_registry").select("qa_status,asset_type,mime_type,rights_status,commercial_status,origin_review_status,rights_evidence,publish_blockers,cover_qa").eq("id",assetId).maybeSingle():{data:null};if(!asset||asset.qa_status!=="approved"||asset.asset_type!=="video"||!String(asset.mime_type||"").toLowerCase().startsWith("video/"))throw Error("bigo_asset_not_approved_video");
   const eliteOnly=d.provider==="telegram"&&(String(d.external_channel_id||"")==="@resonanceelite"||/elite ng recruitment/i.test(String(d.display_name||"")));const configuredAuthorization=re.configured_republication_authorized===true;const explicitAttestation=re.status==="user_attested"&&typeof re.statement==="string"&&Boolean(re.attested_at)&&re.rights_verified===true;const manifestAuthorization=re.status==="manifest_verified"&&re.rights_verified===true&&configuredAuthorization;const authorizedFanout=item.metadata?.distribution_fanout===true&&eligibility.eligible===true&&eligibility.verified_host===true&&eligibility.rights_allowlisted===true&&eligibility.source_registry_active===true&&eligibility.source_capture_enabled===true&&eligibility.source_identity_matches===true&&eligibility.technical_qa_passed===true&&eligibility.commercial_republication_authorized===true&&(explicitAttestation||manifestAuthorization)&&re.allowlist_member===true&&re.source_registry_active===true&&re.source_registry_capture_enabled===true&&asset.rights_status==="verified"&&asset.commercial_status==="authorized"&&asset.origin_review_status==="approved"&&asset.rights_evidence&&Object.keys(asset.rights_evidence).length>0&&!(Array.isArray(asset.publish_blockers)&&asset.publish_blockers.length>0)&&["true",true].includes(asset.cover_qa?.cover_verified);
    if(!eliteOnly&&!authorizedFanout){
    await db.from("social_publish_attempts").upsert({queue_id:item.id,provider:d.provider,platform:d.platform||d.provider,destination_id:d.id,idempotency_key:"rights-block:"+item.id+":"+d.id,status:"blocked_destination_policy",attempt_count:0,last_error:"BIGO highlights are routed to the configured Elite NG destination only.",response_metadata:{source_type:"bigo_live",host_id:item.metadata?.host_id||re.host_id||null,required_destination:"@resonanceelite"}},{onConflict:"idempotency_key"});
    return Response.json({ok:false,status:"blocked_destination_policy",reason:"elite_ng_destination_only"},{status:403});
   }
  }
  const idem="publish:"+item.id+":"+d.id;
  const {data:attempt}=await db.from("social_publish_attempts").select("*").eq("idempotency_key",idem).maybeSingle();
  if(attempt?.status==="published")return Response.json({ok:true,status:"already_published",external_post_id:attempt.external_post_id});
  if(d.provider==="whatsapp"){
    await db.from("social_publish_attempts").upsert({queue_id:item.id,provider:"whatsapp",platform:d.platform||"whatsapp",destination_id:d.id,idempotency_key:idem,status:"manual_required",attempt_count:Number(attempt?.attempt_count||0),last_error:"Official WhatsApp channel/status publishing API not configured; asset queued for native/business-supported publishing.",response_metadata:{asset_url:item.asset_url,caption:item.caption}},{onConflict:"idempotency_key"});
    return Response.json({ok:true,status:"manual_required",provider:"whatsapp"});
  }
  if(d.provider!=="telegram")throw Error("unsupported_provider:"+d.provider);
  const token=await vault(d.auth_secret_ref);
  const caption=publicText(String(item.caption||item.title||""),item.metadata||{});
  const u=String(item.asset_url||"");const type=mediaType(u);
  let result:any;let textFallback=false;
  if(!u){
   result=await tg(token,"sendMessage",{chat_id:d.external_channel_id,text:caption,disable_web_page_preview:true});
  }else{
   try {
    if(type==="video")result=await tgUpload(token,"sendVideo",d.external_channel_id,u,caption,"video",String(item.metadata?.cover_url||"")||undefined);
    else if(type==="photo")result=await tgUpload(token,"sendPhoto",d.external_channel_id,u,caption,"photo");
    else result=await tgUpload(token,"sendDocument",d.external_channel_id,u,caption,"document");
   } catch(mediaError) {
    const mediaMessage=mediaError instanceof Error?mediaError.message:String(mediaError);
    if(type==="video"&&/not enough rights to send videos to the chat/i.test(mediaMessage)){
     result=await tg(token,"sendMessage",{chat_id:d.external_channel_id,text:caption,disable_web_page_preview:true});
     textFallback=true;
    }else throw mediaError;
   }
  }
  const mediaConfirmed=(!u||textFallback)?Number.isFinite(Number(result?.message_id)):type==="video"?!!result?.video:type==="photo"?(Array.isArray(result?.photo)&&result.photo.length>0):!!result?.document;
  if(!mediaConfirmed)throw Error("telegram_delivery_not_confirmed");
  await db.from("social_publish_attempts").upsert({queue_id:item.id,provider:"telegram",platform:d.platform||"telegram",destination_id:d.id,idempotency_key:idem,status:"published",attempt_count:Number(attempt?.attempt_count||0)+1,external_post_id:String(result?.message_id||""),response_metadata:{chat_id:d.external_channel_id,message_id:result?.message_id,message_date:result?.date,delivery_mode:textFallback?"text_fallback":"media"}},{onConflict:"idempotency_key"});
  if(item.metadata?.distribution_fanout===true){const {error:fanoutAttemptUpdateError}=await db.from("social_publish_attempts").update({status:"published",attempt_count:Number(attempt?.attempt_count||0)+1,external_post_id:String(result?.message_id||""),last_error:null}).eq("queue_id",item.id).like("idempotency_key","fanout:%").eq("status","queued");if(fanoutAttemptUpdateError)console.warn("fanout_attempt_reconcile_failed",fanoutAttemptUpdateError.message);}
  await db.from("content_publish_log").insert({queue_id:item.id,platform:d.platform||"telegram",provider:"telegram",provider_post_id:String(result?.message_id||""),status:"published",published_at:new Date().toISOString(),channel_id:d.external_channel_id,metrics:{destination_id:d.id}});
  await db.from("content_queue").update({status:"published",published_at:new Date().toISOString(),error_message:null}).eq("id",item.id).eq("status","approved");
  return Response.json({ok:true,status:"published",provider:"telegram",message_id:result?.message_id});
 }catch(e){
  const msg=e instanceof Error?e.message:String(e);
  const permanentMediaFailure=/^(asset_fetch_http_404|asset_fetch_empty|media_url_not_approved|video_cover_fetch_http_404|video_cover_empty|video_cover_url_not_approved)$/.test(msg);
  if(b.id&&permanentMediaFailure){
   const {error:queueFailureError}=await db.from("content_queue").update({status:"failed",error_message:msg}).eq("id",b.id).eq("status","approved");
   if(queueFailureError){
    console.error("failed to close permanently unavailable media queue item",queueFailureError);
    return Response.json({ok:false,error:"queue_failure_persist_failed"},{status:500});
   }
  }
  if(b.id){try{await db.from("social_publish_attempts").upsert({queue_id:b.id,provider:"unknown",platform:"social",destination_id:b.destination_id||null,idempotency_key:"error:"+b.id,status:"failed",attempt_count:1,last_error:msg,response_metadata:{permanent_media_failure:permanentMediaFailure}},{onConflict:"idempotency_key"});}catch(_persistError){console.error("failed to persist social publish error",_persistError);}}
  return Response.json({ok:false,error:msg,status:permanentMediaFailure?"failed_permanent":"retryable"},{status:permanentMediaFailure?200:500});
 }
});