import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet,jwtVerify } from "npm:jose@6";
import { createClient } from "npm:@supabase/supabase-js@2";
const supabase=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CRON_SECRET=Deno.env.get("BUFFER_CRON_SECRET")||""; const SERVICE_ROLE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GITHUB_OIDC_ISSUER="https://token.actions.githubusercontent.com",GITHUB_OIDC_AUDIENCE="chatb2k-story-automation",GITHUB_OIDC_REPOSITORY="EliteFitness101/chatb2k-f9d8a04d",GITHUB_OIDC_WORKFLOW=`EliteFitness101/chatb2k-f9d8a04d/.github/workflows/coach-buchi-story-automation.yml@refs/heads/main`,GITHUB_OIDC_JWKS=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));
async function githubWorkflowAuthorized(req:Request){const h=req.headers.get("authorization")??"";if(!h.startsWith("Bearer "))return false;try{const {payload}=await jwtVerify(h.slice(7).trim(),GITHUB_OIDC_JWKS,{issuer:GITHUB_OIDC_ISSUER,audience:GITHUB_OIDC_AUDIENCE});return payload.repository===GITHUB_OIDC_REPOSITORY&&payload.workflow_ref===GITHUB_OIDC_WORKFLOW&&payload.ref==="refs/heads/main"}catch{return false}}

function sanitizePublicText(value:string, metadata:any={}){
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
 const invite=metadata?.campaign==="resonance_ng_daily_bigo_invite"&&metadata?.fanout_to_telegram===true&&metadata?.invite_url==="https://slink.bigovideo.tv/dpQ6ls?new_source=5"?"https://slink.bigovideo.tv/dpQ6ls?new_source=5":"";return (out.replace(/\s{2,}/g," ").replace(/\s+([,.;!?])/g,"$1").trim()+(invite?"\n\nJoin Resonance NG on BIGO: "+invite:"")).slice(0,1024);
}

async function cronSecret(){if(CRON_SECRET)return CRON_SECRET;const {data,error}=await supabase.rpc("get_buffer_cron_secret");if(error||!data)throw Error("BUFFER_CRON_SECRET unavailable");return String(data);}
async function activeDistributionRoute(){
 const {data,error}=await supabase.from("chatb2k_provider_routes").select("route_id,provider,status,config").eq("service_type","social_distribution").eq("provider","Buffer").eq("status","active").maybeSingle();
 if(error) throw error;
 if(!data||String(data.provider||"").toLowerCase()!=="buffer"||data.config?.enabled!==true||data.config?.approved!==true) throw Error("No CEO-approved active social distribution route");
 return data;
}
async function sameSecret(a:string,b:string){const e=new TextEncoder();const[x,y]=await Promise.all([crypto.subtle.digest("SHA-256",e.encode(a)),crypto.subtle.digest("SHA-256",e.encode(b))]);const aa=new Uint8Array(x),bb=new Uint8Array(y);let d=aa.length^bb.length;for(let i=0;i<aa.length;i++)d|=aa[i]^bb[i];return d===0}
async function authorized(req:Request){if(await githubWorkflowAuthorized(req))return true;const c=req.headers.get("x-buffer-cron-secret")??"";if(c){try{const expected=await cronSecret();if(expected&&await sameSecret(c,expected))return true}catch{/* fall through to service-role authorization */}}const a=req.headers.get("authorization")??"";const b=a.startsWith("Bearer ")?a.slice(7):"";return Boolean(SERVICE_ROLE&&b&&await sameSecret(b,SERVICE_ROLE))}
async function bufferKey(){const {data,error}=await supabase.rpc("get_buffer_access_token");if(error||!data)throw Error("Buffer credential unavailable");return String(data)}
async function bufferCredentialSource(){const {data,error}=await supabase.rpc("get_buffer_access_token_source");if(error||!data)throw Error("Buffer credential source unavailable");return String(data)}
async function gql(query:string,variables:Record<string,unknown>){const token=await bufferKey();const r=await fetch("https://api.buffer.com",{method:"POST",headers:{"content-type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({query,variables})});const t=await r.text();let j:any;try{j=JSON.parse(t)}catch{throw Error(`Buffer non-JSON HTTP ${r.status}`)}if(!r.ok||j.errors?.length)throw Error(JSON.stringify(j.errors??j));return j.data}
async function discoverChannels(){
 const route=await activeDistributionRoute();
 const {data:settings,error:se}=await supabase.from("content_automation_settings").select("organization_id").eq("id",true).single();
 if(se) throw se;
 const organizationId=String(route.config?.organization_id||settings?.organization_id||"").trim();
 if(!organizationId) throw Error("Approved provider route has no configured organization_id");
 const a=await gql(`query{account{organizations{id name}}}`,{});
 const orgs=Array.isArray(a?.account?.organizations)?a.account.organizations:[];
 if(!orgs.some((o:any)=>String(o?.id)===organizationId)) throw Error("Configured organization is not accessible to the connected provider token");
 const c=await gql(`query($organizationId:OrganizationId!){channels(input:{organizationId:$organizationId}){id name displayName service type hasActiveMemberDevice isQueuePaused isDisconnected isLocked}}`,{organizationId});
 return {organizationId,channels:Array.isArray(c?.channels)?c.channels:[],routeConfig:route.config||{}};
}
async function resolveChannel(platform:string,item:any){
 const {organizationId,channels,routeConfig}=await discoverChannels();
 const registryPlatform=platform==="tiktok_recruit"?"tiktok":platform;
 const services:Record<string,string>={tiktok:"tiktok",youtube:"youtube",instagram:"instagram",google_business:"googlebusiness",linkedin:"linkedin",pinterest:"pinterest"};
 const service=services[registryPlatform];
 if(!service)return {organizationId,channel:null,reason:"no_provider_adapter_for_platform"};
 const {data:rows,error}=await supabase.from("buffer_channels").select("channel_id,platform,name,active,verified_at,organization_id,publishing_enabled").eq("organization_id",organizationId).eq("platform",registryPlatform).eq("active",true).eq("publishing_enabled",true).not("verified_at","is",null);
 if(error) throw error;
 const registry=Array.isArray(rows)?rows:[];
 const candidates=channels.filter((c:any)=>String(c.service).toLowerCase()===service&&!c.isDisconnected&&!c.isLocked&&!c.isQueuePaused&&registry.some((r:any)=>String(r.channel_id)===String(c.id)));
 const requestedId=String(item?.metadata?.buffer_channel_id||item?.metadata?.destination_channel_id||item?.metadata?.channel_id||"").trim();
 let selected:any[]=[];
 if(requestedId) selected=candidates.filter((c:any)=>String(c.id)===requestedId);
 else if(platform==="tiktok_recruit"){
  const selector=String(item?.metadata?.channel_selector||routeConfig?.destination_selectors?.[platform]||"").trim().toLowerCase();
  if(selector) selected=candidates.filter((c:any)=>{const r=registry.find((x:any)=>String(x.channel_id)===String(c.id));return String(r?.name||c.name||c.displayName||"").toLowerCase().includes(selector)});
  else if(candidates.length===1) selected=candidates;
 } else if(candidates.length===1) selected=candidates;
 if(selected.length!==1)return {organizationId,channel:null,reason:selected.length>1?"destination_registry_ambiguous":"no_unique_verified_destination_registry_match"};
 return {organizationId,channel:selected[0],reason:"active_verified_destination_registry"};
}
const BLOB_HOST_SUFFIX=".public.blob.vercel-storage.com";
const isPublicMedia=(u:string)=>{try{const x=new URL(u);if(x.protocol!=="https:"||x.username||x.password)return false;const blob=x.hostname.endsWith(BLOB_HOST_SUFFIX)&&x.hostname.length>BLOB_HOST_SUFFIX.length&&x.pathname.length>1;const dropbox=(x.hostname==="www.dropbox.com"||x.hostname==="dl.dropboxusercontent.com")&&/^\/scl\/fi\/[A-Za-z0-9_-]+\/[^/]+$/.test(x.pathname)&&/^[A-Za-z0-9_-]+$/.test(x.searchParams.get("rlkey")||"")&&x.searchParams.get("dl")==="1";const supabaseMedia=x.hostname==="vbqjvmnhdtdhmeeudqnn.supabase.co"&&x.pathname.startsWith("/storage/v1/object/public/resofit-social-media/")&&/\.(mp4|mov)$/.test(x.pathname.toLowerCase());const r2Media=x.hostname==="media.resofit.fit"&&(x.pathname.startsWith("/public/")||x.pathname.startsWith("/chatb2k/flow/")||x.pathname.startsWith("/chatb2k/bigo-highlights/"))&&/\.(mp4|mov|webm|jpg|jpeg|png|webp|avif|gif|pdf)$/i.test(x.pathname);return blob||dropbox||supabaseMedia||r2Media}catch{return false}};
const isVideo=(u:string)=>/^https?:\/\//i.test(u)&&/(?:\.mp4(?:$|[?#])|\.mov(?:$|[?#])|\/video\/)/i.test(u);
const isImage=(u:string)=>/^https?:\/\//i.test(u)&&/(?:\.jpg(?:$|[?#])|\.jpeg(?:$|[?#])|\.png(?:$|[?#])|\.webp(?:$|[?#])|\.heic(?:$|[?#]))/i.test(u);
function platformQa(item:any,platform:string){const qaPlatform=platform==="tiktok_recruit"?"tiktok":platform; const q=item?.metadata?.platform_qa?.[qaPlatform];if(q&&q.status&&q.status!=="pass")return {ok:false,reason:String(q.reason||"platform QA not passed")};return {ok:true};}
Deno.serve(async req=>{if(req.method!=="POST")return Response.json({error:"POST required"},{status:405});if(!(await authorized(req)))return Response.json({error:"Unauthorized"},{status:401});const b=await req.json().catch(()=>({}));if(b?.diagnostic===true){try{const account=await gql(`query{account{organizations{id name}}}`,{});const orgs=Array.isArray(account?.account?.organizations)?account.account.organizations:[];const {data:settings}=await supabase.from("content_automation_settings").select("organization_id").eq("id",true).single();const {data:route}=await supabase.from("chatb2k_provider_routes").select("config").eq("service_type","social_distribution").eq("provider","Buffer").eq("status","active").maybeSingle();const configured=String(route?.config?.organization_id||settings?.organization_id||"").trim();const match=orgs.find((o:any)=>String(o.id)===configured);const accessible:any[]=[];for(const o of orgs){const c=await gql(`query($organizationId:OrganizationId!){channels(input:{organizationId:$organizationId}){id name displayName service type hasActiveMemberDevice isQueuePaused isDisconnected isLocked}}`,{organizationId:o.id});accessible.push({organization_id:o.id,organization_name:o.name,channels:Array.isArray(c?.channels)?c.channels:[]});}return Response.json({ok:true,credential_source:"XBANG_BUFFER_API_KEY prioritized by get_buffer_access_token",configured_organization_id:configured,configured_org_accessible:!!match,accessible_organizations:accessible,source:"buffer-live-xbang-discovery"});}catch(e){return Response.json({ok:false,error:e instanceof Error?e.message:String(e)},{status:502})}}let credentialSource="unknown";try{const {data:item,error}=await supabase.from("content_queue").select("*").eq("id",b.id).eq("status","approved").single();if(error)throw error;if(!item)return Response.json({ok:true,message:"Queue item not approved"});const platform=String(item.platform||item.platforms?.[0]||"").trim();if(!platform)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"platform_missing"});const {data:settings,error:settingsError}=await supabase.from("content_automation_settings").select("paused,scheduler_enabled").eq("id",true).single();if(settingsError)throw settingsError;if(settings?.paused||settings?.scheduler_enabled===false)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:settings?.paused?"automation_paused":"scheduler_disabled"});const qa=platformQa(item,platform);if(!qa.ok)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:qa.reason});const isBigoHighlight=String(item.campaign_key||"")==="live_stream_highlights"||String(item.metadata?.source_type||"").toLowerCase()==="bigo_live"||String(item.metadata?.campaign||"")==="live_stream_highlights";
let assetId="";let asset:any=null;let assetEvidence:any={};
if(isBigoHighlight){
 const evidence=item.metadata?.rights_evidence&&typeof item.metadata.rights_evidence==="object"?item.metadata.rights_evidence:{};const eligibility=item.metadata?.publication_eligibility&&typeof item.metadata.publication_eligibility==="object"?item.metadata.publication_eligibility:{};
 const registryVerifiedHost=item.metadata?.bigo_verified_host_id===true||(eligibility.verified_host===true&&eligibility.rights_allowlisted===true&&evidence.verified_registry===true&&evidence.allowlist_member===true);
 if(!registryVerifiedHost)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"host_not_in_verified_host_allowlist"});
 const explicitAttestation=evidence.status==="user_attested"&&typeof evidence.statement==="string"&&evidence.statement.trim().length>0&&Boolean(evidence.attested_at)&&evidence.allowlist_member===true&&evidence.source_registry_active===true&&evidence.source_registry_capture_enabled===true&&evidence.ownership_verified===false&&evidence.independent_rights_verified===false&&eligibility.eligible===true&&eligibility.verified_host===true&&eligibility.rights_allowlisted===true&&eligibility.source_registry_active===true&&eligibility.source_capture_enabled===true&&eligibility.source_identity_matches===true&&eligibility.technical_qa_passed===true&&eligibility.commercial_republication_attested===true;
 const rightsVerified=item.metadata?.rights_verified===true||evidence.rights_verified===true;
 const originalityVerified=item.metadata?.originality_verified===true||(evidence.verified_registry===true&&evidence.ownership_verified===true&&evidence.independent_rights_verified===true);
 const independentlyVerified=rightsVerified&&originalityVerified;
 if(!independentlyVerified)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"rights_or_originality_not_independently_verified"});
 assetId=String(item.metadata?.content_asset_id||"").trim();
 if(!assetId) return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"content_asset_registry_reference_missing"});
 const {data:assetRow,error:assetError}=await supabase.from("content_asset_registry").select("canonical_url,duration_seconds,youtube_made_for_kids,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers,intelligence,platform_qa,cover_qa").eq("id",assetId).maybeSingle();
 if(assetError) throw assetError;
 asset=assetRow;
 assetEvidence=asset?.rights_evidence&&typeof asset.rights_evidence==="object"?asset.rights_evidence:{};const assetEligibility=asset?.intelligence?.publication_eligibility||{};const assetAttested=asset?.rights_status==="attested"&&assetEvidence.status==="user_attested"&&typeof assetEvidence.statement==="string"&&assetEvidence.statement.trim().length>0&&Boolean(assetEvidence.attested_at)&&assetEvidence.allowlist_member===true&&assetEvidence.source_registry_active===true&&assetEvidence.source_registry_capture_enabled===true&&assetEvidence.ownership_verified===false&&assetEvidence.independent_rights_verified===false&&assetEligibility.eligible===true&&assetEligibility.verified_host===true&&assetEligibility.rights_allowlisted===true&&assetEligibility.source_registry_active===true&&assetEligibility.source_capture_enabled===true&&assetEligibility.source_identity_matches===true&&assetEligibility.technical_qa_passed===true&&assetEligibility.commercial_republication_attested===true;const assetIndependentlyVerified=asset?.rights_status==="verified"&&assetEvidence.rights_verified===true&&assetEvidence.verified_registry===true&&assetEvidence.ownership_verified===true&&assetEvidence.independent_rights_verified===true;if(!asset||!assetIndependentlyVerified||asset.commercial_status!=="authorized"||asset.qa_status!=="approved"||asset.origin_review_status!=="approved"||!asset.rights_evidence||Object.keys(asset.rights_evidence).length===0||(Array.isArray(asset.publish_blockers)&&asset.publish_blockers.length>0)) return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"content_asset_registry_rights_origin_or_qa_not_approved"});
}// Persist Telegram fan-out independently of Buffer discovery/submission. Delivery remains owned by the existing social-publisher schedule.
const telegramFanout:any[]=[];
const telegramFanoutErrors:any[]=[];
if(item?.metadata?.fanout_to_telegram===true){
  let tds:any[]=[];
  const noCappnScope=item?.metadata?.no_cappn===true||Boolean(item?.metadata?.no_cappn_agency_id);
  if(noCappnScope){
    const agencyId=String(item?.metadata?.no_cappn_agency_id||"");
    if(/^[0-9a-f-]{36}$/i.test(agencyId)){
      const{data:agency,error:agencyError}=await supabase.from("no_cappn_agencies").select("id").eq("id",agencyId).eq("status","active").maybeSingle();
      if(agencyError) throw agencyError;
      if(agency){
        const{data:mappings,error:mappingError}=await supabase.from("no_cappn_telegram_destinations")
          .select("social_destination_id,managed_bot_registry_id").eq("agency_id",agencyId).eq("status","active");
        if(mappingError) throw mappingError;
        const registryIds=[...new Set((mappings||[]).map((m:any)=>m.managed_bot_registry_id).filter(Boolean))];
        const{data:registries,error:registryError}=registryIds.length
          ?await supabase.from("client_bot_registry").select("id,agency_id,lifecycle_status,managed_by_master").in("id",registryIds)
          :{data:[],error:null};
        if(registryError) throw registryError;
        const validRegistryIds=new Set((registries||[]).filter((r:any)=>r.agency_id===agencyId&&r.lifecycle_status==="active"&&r.managed_by_master===true).map((r:any)=>r.id));
        const destinationIds=[...new Set((mappings||[]).filter((m:any)=>m.managed_bot_registry_id&&validRegistryIds.has(m.managed_bot_registry_id)).map((m:any)=>m.social_destination_id))];
        if(destinationIds.length){
          const{data:scopedDestinations,error:destinationError}=await supabase.from("social_destinations")
            .select("id,provider,platform,external_channel_id,active,metadata,capabilities")
            .in("id",destinationIds).eq("provider","telegram").eq("active",true);
          if(destinationError) throw destinationError;
          tds=scopedDestinations||[];
        }
      }
    }
  }else{
    const{data:globalDestinations,error:te}=await supabase.from("social_destinations").select("id,provider,platform,external_channel_id,active,metadata,capabilities").eq("provider","telegram").eq("active",true);
    if(te) throw te;
    tds=(globalDestinations||[]).filter((d:any)=>!d.metadata?.agency_id&&!d.metadata?.managed_bot_registry_id);
  }
  for(const d of tds.filter((d:any)=>d.provider==="telegram"&&d.metadata?.verification_state==="verified"&&d.capabilities?.image===true)){
    const idem=`fanout:${item.id}:${d.id}`;
    const{data:existing,error:ee}=await supabase.from("social_publish_attempts").select("id,queue_id,status").eq("idempotency_key",idem).maybeSingle();
    if(ee){telegramFanoutErrors.push({destination_id:d.id,error:String(ee.message||ee)});continue;}
    let childId=existing?.queue_id;
    if(!childId){
      const{data:orphan,error:oe}=await supabase.from("content_queue").select("id")
        .contains("metadata",{source_queue_id:item.id,social_destination_id:d.id})
        .eq("metadata->>distribution_fanout","true").maybeSingle();
      if(oe){telegramFanoutErrors.push({destination_id:d.id,error:String(oe.message||oe)});continue;}
      childId=orphan?.id;
    }
    if(!childId){
      const{data:child,error:ce}=await supabase.from("content_queue").insert({
        sku:item.sku,title:item.title,asset_url:item.asset_url,public_id:item.public_id,caption:item.caption,
        platform:d.platform||"telegram",destination:d.external_channel_id,status:"approved",scheduled_at:item.scheduled_at,
        metadata:{...(item.metadata||{}),source_queue_id:item.id,social_destination_id:d.id,distribution_fanout:true,source_platform:platform}
      }).select("id").single();
      if(ce){telegramFanoutErrors.push({destination_id:d.id,error:String(ce.message||ce)});continue;}
      childId=child.id;
    }
    if(!existing){
      const{error:ae}=await supabase.from("social_publish_attempts").insert({
        queue_id:childId,provider:"telegram",platform:d.platform||"telegram",destination_id:d.id,
        idempotency_key:idem,status:"queued",attempt_count:0,response_metadata:{source_queue_id:item.id}
      });
      if(ae){
        const{data:recovered,error:re}=await supabase.from("social_publish_attempts").select("id,queue_id,status").eq("idempotency_key",idem).maybeSingle();
        if(re||String(recovered?.queue_id||"")!==String(childId)){
          telegramFanoutErrors.push({destination_id:d.id,queue_id:childId,error:String(ae.message||ae)});
          continue;
        }
      }
    }else if(String(existing.queue_id||"")!==String(childId)){
      telegramFanoutErrors.push({destination_id:d.id,queue_id:childId,error:"idempotency_queue_mismatch"});
      continue;
    }
    telegramFanout.push({destination_id:d.id,queue_id:childId,status:"persisted_for_social_publisher"});
  }
}

if(isBigoHighlight){
 const {data:bufferBackoff,error:bufferBackoffError}=await supabase.from("chatb2k_provider_routes").select("config").eq("service_type","social_distribution").eq("provider","Buffer").eq("status","active").maybeSingle();
 if(bufferBackoffError) throw bufferBackoffError;
 const bufferConfig=bufferBackoff?.config||{};
 const retryAt=Date.parse(String(bufferConfig.provider_rate_limit_expected_until||""));
 if(bufferConfig.publishing_blocked===true&&(!Number.isFinite(retryAt)||Date.now()<retryAt)){
  return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"buffer_provider_rate_limit_backoff",retry_at:Number.isFinite(retryAt)?new Date(retryAt).toISOString():null,telegramFanout,telegramFanoutErrors});
 }
}

if(isBigoHighlight){
 const hostId=String(item.metadata?.host_id||"");
 const eligibility=item.metadata?.publication_eligibility&&typeof item.metadata.publication_eligibility==="object"?item.metadata.publication_eligibility:{};
 const {data:source,error:sourceError}=await supabase.from("bigo_sources").select("active,capture_enabled,metadata").eq("bigo_id",hostId).maybeSingle();
 const sourceMeta=source?.metadata&&typeof source.metadata==="object"?source.metadata:{};
 if(sourceError||!source||source.active!==true||source.capture_enabled!==true||sourceMeta.verified_registry!==true||sourceMeta.bigo_verified_host!==true||sourceMeta.rights_independently_verified!==true||sourceMeta.ownership_verified!==true||sourceMeta.publish_rights!==true||eligibility.eligible!==true||eligibility.verified_host!==true||eligibility.rights_allowlisted!==true||eligibility.source_registry_active!==true||eligibility.source_capture_enabled!==true||eligibility.source_identity_matches!==true||eligibility.technical_qa_passed!==true)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"verified_active_host_or_publication_eligibility_gate_failed",telegram_fanout:telegramFanout,telegram_fanout_errors:telegramFanoutErrors});
 if(isBigoHighlight){
 credentialSource=await bufferCredentialSource();
 const resolved=await resolveChannel(platform,item);
 if(!resolved.channel)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:resolved.reason,organization_id:resolved.organizationId,credential_source:credentialSource,telegram_fanout:telegramFanout,telegram_fanout_errors:telegramFanoutErrors});
 const channel=resolved.channel;
 const assetId=String(item.metadata?.content_asset_id||"").trim();
 const hostId=String(item.metadata?.host_id||"").trim();
 const idempotencyKey="bigo:"+item.id+":"+platform;
 const {data:prior,error:priorError}=await supabase.from("buffer_publications").select("id,status,buffer_post_id").eq("idempotency_key",idempotencyKey).maybeSingle();
 if(priorError)throw priorError;
 if(prior&&["scheduled","sent","published","processing"].includes(prior.status))return Response.json({ok:true,queue_id:item.id,platform,status:"duplicate",buffer_post_id:prior.buffer_post_id||null,telegram_fanout:telegramFanout});
 const {data:assetForPublish,error:assetForPublishError}=await supabase.from("content_asset_registry").select("canonical_url,duration_seconds,youtube_made_for_kids,rights_status,commercial_status,qa_status,origin_review_status,rights_evidence,publish_blockers,intelligence,platform_qa,cover_qa").eq("id",assetId).maybeSingle();
 if(assetForPublishError)throw assetForPublishError;
 if(!assetForPublish)throw Error("content_asset_registry_reference_missing");
 const {data:publication,error:publicationError}=await supabase.from("buffer_publications").upsert({
  content_id:assetId,channel_id:String(channel.id),platform,idempotency_key:idempotencyKey,status:"processing",
  connection_id:null,organization_id:resolved.organizationId,asset_registry_id:assetId,client_key:null,
  host_id:hostId,target_handle:String(channel.displayName||channel.name||""),
  rights_snapshot:{rights_status:assetForPublish.rights_status,commercial_status:assetForPublish.commercial_status,rights_evidence:assetForPublish.rights_evidence,publication_eligibility:eligibility},
  qa_snapshot:{qa_status:assetForPublish.qa_status,origin_review_status:assetForPublish.origin_review_status,platform_qa:assetForPublish.platform_qa,cover_qa:assetForPublish.cover_qa},
  attempts:Number(prior?.status==="error"?1:0),updated_at:new Date().toISOString()
 },{onConflict:"idempotency_key"}).select("id").single();
 if(publicationError||!publication)throw publicationError||new Error("buffer_publication_ledger_write_failed");
 const mediaUrl=String(item.asset_url||"").trim();
 if(!isPublicMedia(mediaUrl))throw Error("Public allowlisted media URL required");
 const text=sanitizePublicText(String(item.caption||item.text||item.title||""),item.metadata||{});
 if(!text)throw Error("BIGO queue item has no publishable caption");
 const input:any={channelId:String(channel.id),text,schedulingType:"automatic",mode:"addToQueue",source:"resofit-content-engine",aiAssisted:true};
 if(platform==="google_business"){
  input.metadata={google:{type:"whats_new",detailsWhatsNew:{button:"learn_more",link:String(item.destination||"https://www.resofit.fit")}}};
  if(isVideo(mediaUrl))input.assets=[{video:{url:mediaUrl}}];else if(isImage(mediaUrl))input.assets=[{image:{url:mediaUrl}}];
 }else if(isVideo(mediaUrl)){
  input.assets=[{video:{url:mediaUrl,...((platform==="tiktok"||platform==="instagram")?{metadata:{thumbnailOffset:2000}}:{})}}];
  if(platform==="youtube")input.metadata={youtube:{title:sanitizePublicText(String(item.title??text),item.metadata||{}),categoryId:"17",privacy:"public",madeForKids:false,notifySubscribers:true,embeddable:true,isAiGenerated:true}};
  else if(platform==="tiktok"||platform==="tiktok_recruit")input.metadata={tiktok:{isAiGenerated:true}};
  else if(platform==="instagram")input.metadata={instagram:{type:"reel",shouldShareToFeed:true,isAiGenerated:true}};
 }else if(platform==="instagram"&&isImage(mediaUrl)){
  input.assets=[{image:{url:mediaUrl}}];input.metadata={instagram:{type:"post",shouldShareToFeed:true,isAiGenerated:true}};
 }else if(platform==="tiktok_recruit"&&isImage(mediaUrl))return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"tiktok_video_required"});
 else throw Error(platform==="youtube"?"Queue item needs a public video URL":"Queue item needs public video or image media");
 const mutation=`mutation CreatePost($input: CreatePostInput!){createPost(input:$input){... on PostActionSuccess{post{id dueAt status channelId}} ... on MutationError{message}}}`;
 let result:any;
 try{result=await gql(mutation,{input})}catch(e){await supabase.from("buffer_publications").update({status:"error",error_message:(e instanceof Error?e.message:String(e)).slice(0,500),updated_at:new Date().toISOString()}).eq("id",publication.id);throw e;}
 const post=result?.createPost?.post;
 if(!post?.id){const reason=typeof result?.createPost?.message==="string"?result.createPost.message:JSON.stringify(result?.createPost||result);await supabase.from("buffer_publications").update({status:"error",error_message:String(reason).slice(0,500),updated_at:new Date().toISOString()}).eq("id",publication.id);throw Error(reason);}
 const {data:updatedQueue,error:queueUpdateError}=await supabase.from("content_queue").update({status:"scheduled",scheduled_at:post.dueAt||new Date().toISOString(),buffer_post_ids:{...(item.buffer_post_ids||{}),[platform]:post.id},error_message:null,updated_at:new Date().toISOString()}).eq("id",item.id).eq("status","approved").select("id,status,buffer_post_ids").single();
 if(queueUpdateError||!updatedQueue)throw queueUpdateError||new Error("approved_queue_item_changed_before_schedule_commit");
 await supabase.from("buffer_publications").update({status:"scheduled",buffer_post_id:post.id,scheduled_at:post.dueAt||new Date().toISOString(),response:{provider_status:post.status},error_message:null,updated_at:new Date().toISOString()}).eq("id",publication.id);
 await supabase.from("content_publish_log").insert({queue_id:item.id,platform,channel_id:String(channel.id),provider:"buffer",credential_source:credentialSource,provider_post_id:post.id,status:"scheduled"});
 return Response.json({ok:true,queue_id:item.id,platform,buffer_post_id:post.id,status:updatedQueue.status,dueAt:post.dueAt,credential_source:credentialSource,organization_id:resolved.organizationId,channel_id:String(channel.id),telegramFanout,telegramFanoutErrors});
}
const {data:agency,error:agencyError}=await supabase.from("no_cappn_agencies").select("id").eq("slug","no-cappn").eq("status","active").maybeSingle();
 if(agencyError||!agency)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"no_cappn_agency_not_found"});
 const {data:route,error:routeError}=await supabase.from("chatb2k_provider_routes").select("config").eq("service_type","social_distribution").eq("provider","Buffer").eq("status","active").maybeSingle();
 const organizationId=String(route?.config?.organization_id||"");
 if(routeError||!organizationId)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"buffer_target_organization_not_configured"});
 const {data:connection,error:connectionError}=await supabase.from("buffer_oauth_connections").select("id,token_ciphertext,token_iv,token_tag,token_type,scope,expires_at,status").eq("agency_id",agency.id).eq("status","connected").maybeSingle();
 if(connectionError||!connection)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"no_cappn_buffer_oauth_connection_required"});
 const {data:channels,error:channelError}=await supabase.from("buffer_channels").select("id,channel_id,organization_id,platform,name,handle,active,publishing_enabled,is_verified,connection_id").eq("connection_id",connection.id).eq("organization_id",organizationId).eq("platform",platform).eq("active",true).eq("publishing_enabled",true).eq("is_verified",true);
 if(channelError||!channels?.length)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"no_verified_buffer_channel_for_resonance_fitness"});
 const channel=channels[0];const idempotencyKey="bigo:"+item.id+":"+platform;
 const {data:prior,error:priorError}=await supabase.from("buffer_publications").select("id,status,buffer_post_id").eq("idempotency_key",idempotencyKey).maybeSingle();
 if(priorError)throw priorError;
 if(prior&&["scheduled","sent","published","processing"].includes(prior.status))return Response.json({ok:true,queue_id:item.id,platform,status:"duplicate",buffer_post_id:prior.buffer_post_id||null,telegram_fanout:telegramFanout});
 const {data:publication,error:publicationError}=await supabase.from("buffer_publications").upsert({
  content_id:assetId,channel_id:channel.channel_id,platform,idempotency_key:idempotencyKey,status:"processing",
  connection_id:connection.id,organization_id:organizationId,asset_registry_id:assetId,client_key:String(agency.id),
  host_id:hostId,target_handle:channel.handle||channel.name,
  rights_snapshot:{rights_status:assetForPublish.rights_status,commercial_status:assetForPublish.commercial_status,rights_evidence:assetForPublish.rights_evidence,publication_eligibility:eligibility},
  qa_snapshot:{qa_status:assetForPublish.qa_status,origin_review_status:assetForPublish.origin_review_status,platform_qa:assetForPublish.platform_qa,cover_qa:assetForPublish.cover_qa},
  attempts:Number(prior?.status==="error"?1:0),updated_at:new Date().toISOString()
 },{onConflict:"idempotency_key"}).select("id").single();
 if(publicationError||!publication)throw publicationError||new Error("buffer_publication_ledger_write_failed");
 const {data:dispatchSecret,error:dispatchSecretError}=await supabase.rpc("get_buffer_publish_dispatch_secret");
 if(dispatchSecretError||!dispatchSecret)throw Error("No Cappn Buffer dispatch credential unavailable");
 const dispatch=await fetch("https://chatb2k.resofit.fit/api/buffer/publish",{
  method:"POST",headers:{"content-type":"application/json","x-no-cappn-publish-secret":String(dispatchSecret)},
  body:JSON.stringify({queue_id:item.id,platform,asset_url:asset.canonical_url||item.asset_url,title:item.title,caption:item.caption,duration_seconds:asset.duration_seconds,youtube_made_for_kids:asset.youtube_made_for_kids===false,channel:{channel_id:channel.channel_id,organization_id:organizationId,name:channel.name,handle:channel.handle},connection:{token_ciphertext:connection.token_ciphertext,token_iv:connection.token_iv,token_tag:connection.token_tag,expires_at:connection.expires_at,token_type:connection.token_type,scope:connection.scope}}),
  signal:AbortSignal.timeout(60000)
 });
 const dispatchResult=await dispatch.json().catch(()=>({}));
 if(!dispatch.ok||dispatchResult?.ok!==true){
  const reason=String(dispatchResult?.error||"no_cappn_buffer_dispatch_failed");
  await supabase.from("buffer_publications").update({status:"error",error_message:reason.slice(0,500),updated_at:new Date().toISOString()}).eq("id",publication.id);
  if(reason==="BUFFER_REAUTHORIZATION_REQUIRED")await supabase.from("buffer_oauth_connections").update({status:"needs_reauth",last_error:reason,updated_at:new Date().toISOString()}).eq("id",connection.id);
  return Response.json({ok:false,queue_id:item.id,platform,status:"held",reason,dispatch_status:dispatch.status,telegram_fanout:telegramFanout,telegram_fanout_errors:telegramFanoutErrors},{status:dispatch.status===409?409:502});
 }
 if(dispatchResult.token_update){
  const {error:tokenUpdateError}=await supabase.from("buffer_oauth_connections").update({...dispatchResult.token_update,status:"connected",last_error:null,last_verified_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",connection.id);
  if(tokenUpdateError)throw tokenUpdateError;
 }
 const postId=String(dispatchResult.buffer_post_id);const dueAt=dispatchResult.due_at||new Date().toISOString();
 await supabase.from("buffer_publications").update({status:"scheduled",buffer_post_id:postId,scheduled_at:dueAt,response:{provider_status:dispatchResult.provider_status},error_message:null,updated_at:new Date().toISOString()}).eq("id",publication.id);
 const nextIds={...(item.buffer_post_ids||{}),[platform]:postId};
 await supabase.from("content_queue").update({status:"scheduled",scheduled_at:dueAt,buffer_post_ids:nextIds,updated_at:new Date().toISOString()}).eq("id",item.id);
 await supabase.from("content_publish_log").insert({queue_id:item.id,platform,provider:"buffer",provider_post_id:postId,status:"scheduled",channel_id:channel.channel_id,credential_source:"NoCappn Buffer OAuth"});
 await supabase.from("resofit_live_highlights").update({status:"scheduled",updated_at:new Date().toISOString()}).eq("content_asset_id",assetId).eq("host_id",hostId);
 return Response.json({ok:true,queue_id:item.id,platform,status:"scheduled",buffer_post_id:postId,due_at:dueAt,channel:channel.name,telegram_fanout:telegramFanout,telegram_fanout_errors:telegramFanoutErrors});
}
credentialSource=await bufferCredentialSource();const {count:weeklyBufferCount,error:weeklyBufferError}=await supabase.from("content_publish_log").select("id",{count:"exact",head:true}).eq("provider","buffer").in("status",["scheduled","published","queued","success"]).gte("created_at",new Date(Date.now()-7*24*60*60*1000).toISOString());if(weeklyBufferError)throw weeklyBufferError;if(Number(weeklyBufferCount||0)>=100)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"buffer_weekly_cap_reached",weekly_success_count:Number(weeklyBufferCount||0),weekly_limit:100});// Historical provider errors remain in content_publish_log for audit. They are not a live provider state; each new publish is evaluated against the current Buffer response.
const resolved=await resolveChannel(platform,item);const channel=resolved.channel?.id?.trim();if(!channel)return Response.json({ok:true,queue_id:item.id,platform,message:"No eligible Buffer channel",reason:resolved.reason});if(platform==="instagram"){const channelType=String(resolved.channel?.type||"");if(channelType==="profile"&&resolved.channel?.hasActiveMemberDevice!==true)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"instagram_notification_device_not_linked",manual_action:"Link a Buffer mobile device or reconnect Instagram as a Business/Creator account"});if(!["profile","business","account"].includes(channelType))return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"instagram_channel_type_unrecognized"});}if(resolved.channel?.isQueuePaused)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"buffer_queue_paused"});const {data:channelConfig,error:channelConfigError}=await supabase.from("buffer_channels").select("daily_limit,active").eq("channel_id",channel).maybeSingle();if(channelConfigError)throw channelConfigError;if(channelConfig?.active===false)return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"channel_disabled"});const startOfDay=new Date();startOfDay.setHours(0,0,0,0);const {count:dailyCount,error:dailyCountError}=await supabase.from("content_publish_log").select("id",{count:"exact",head:true}).eq("provider","buffer").eq("platform",platform).eq("channel_id",channel).gte("created_at",startOfDay.toISOString());if(dailyCountError)throw dailyCountError;if(channelConfig?.daily_limit!=null&&Number(dailyCount||0)>=Number(channelConfig.daily_limit))return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"daily_limit_reached",daily_count:Number(dailyCount||0),daily_limit:Number(channelConfig.daily_limit)});
// Do not turn historical rate-limit audit rows into a hard-coded time lock; allow the current Buffer API response to determine publishability.
const text=sanitizePublicText(String(item.caption??item.title??""),item.metadata||{});if(!text)throw Error("Queue item has no caption/title");const u=String(item.asset_url??"").trim().replace(/^https:\/\/www\.dropbox\.com\//i,"https://dl.dropboxusercontent.com/");if(!isPublicMedia(u))throw Error("Public allowlisted media URL required (Vercel Blob or Dropbox shared link)");const instagramMode=platform==="instagram"&&resolved.channel?.type==="profile"?"notification":"automatic";const input:any={channelId:channel,text,schedulingType:instagramMode,mode:"addToQueue",source:"resofit-content-engine",aiAssisted:true};if(platform==="google_business"){input.metadata={google:{type:"whats_new",detailsWhatsNew:{button:"learn_more",link:String(item.destination||"https://www.resofit.fit")}}};if(isVideo(u))input.assets=[{video:{url:u}}];else if(isImage(u))input.assets=[{image:{url:u}}];}else if(isVideo(u)){input.assets=[{video:{url:u,...((platform==="tiktok"||platform==="instagram")?{metadata:{thumbnailOffset:2000}}:{})}}];if(platform==="youtube")input.metadata={youtube:{title:sanitizePublicText(String(item.title??text),item.metadata||{}),categoryId:"17",privacy:"public",madeForKids:false,notifySubscribers:true,embeddable:true,isAiGenerated:true}};else if(platform==="tiktok"||platform==="tiktok_recruit")input.metadata={tiktok:{isAiGenerated:true}};else if(platform==="instagram")input.metadata={instagram:{type:"reel",shouldShareToFeed:true,isAiGenerated:true}};}else if(platform==="instagram"&&isImage(u)){input.assets=[{image:{url:u}}];input.metadata={instagram:{type:"post",shouldShareToFeed:true,isAiGenerated:true}};}else if(platform==="tiktok_recruit"&&isImage(u))return Response.json({ok:true,queue_id:item.id,platform,status:"held",reason:"tiktok_video_required"});else throw Error(platform==="youtube"?"Queue item needs a public video URL":"Queue item needs public video or image media");const m=`mutation CreatePost($input: CreatePostInput!){createPost(input:$input){... on PostActionSuccess{post{id dueAt status channelId}} ... on MutationError{message}}}`;const r=await gql(m,{input}),p=r?.createPost?.post;if(!p?.id)throw Error(typeof r?.createPost?.message==="string"?r.createPost.message:JSON.stringify(r?.createPost||r));const{data:up,error:ue}=await supabase.from("content_queue").update({status:"scheduled",buffer_post_ids:{[platform]:p.id},error_message:null}).eq("id",item.id).eq("status","approved").select("id,status,buffer_post_ids").single();if(ue)throw ue;await supabase.from("content_publish_log").insert({queue_id:item.id,platform,channel_id:channel,provider:"buffer",credential_source:credentialSource,provider_post_id:p.id,status:"scheduled"});
return Response.json({ok:true,queue_id:item.id,platform,buffer_post_id:p.id,status:up?.status,dueAt:p.dueAt,telegramFanout,telegramFanoutErrors})}catch(e){
 const message=e instanceof Error?e.message:String(e);
 const scheduledPostsCap=/scheduled posts limit reached/i.test(message);
 const id=b?.id;
 let transient=false;
 if(id){
   const {data:qrow}=await supabase.from("content_queue").select("platform").eq("id",id).maybeSingle();
   const errorText=message.toLowerCase();
   transient =
     errorText.includes("rate_limit") ||
     errorText.includes("rate limit") ||
     errorText.includes("scheduled posts limit") ||
     errorText.includes("too many requests") ||
     errorText.includes("throttl") ||
     errorText.includes("http 429") ||
     errorText.includes("http 500") ||
     errorText.includes("http 502") ||
     errorText.includes("http 503") ||
     errorText.includes("timeout") ||
     errorText.includes("temporarily");
   const logPlatform=String(qrow?.platform||b?.platform||"unknown");
   const logChannel = b?.channel_id || null;
   await supabase.from("content_publish_log").insert({
     queue_id:id,platform:logPlatform,channel_id:logChannel,provider:"buffer",credential_source:credentialSource,
     status:transient?"rate_limited":"failed",error_message:message
   });
   if(!transient){
     await supabase.from("content_queue").update({status:"failed",error_message:message}).eq("id",id).eq("status","approved");
   }
 }
 console.error(e);
 return Response.json({ok:false,error:message,status:transient?"held":"failed",...(scheduledPostsCap?{retry_after_seconds:3600}:{})},{status:scheduledPostsCap?200:transient?429:500});
}})