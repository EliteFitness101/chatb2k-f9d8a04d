import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers={apikey:SERVICE_ROLE_KEY,Authorization:`Bearer ${SERVICE_ROLE_KEY}`,"Content-Type":"application/json"};
async function rpc(name:string,body:Record<string,unknown>={}){const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:"POST",headers,body:JSON.stringify(body)});const t=await r.text();if(!r.ok)throw Error(`${name} failed (${r.status})`);return t?JSON.parse(t):null;}
Deno.serve(async(req:Request)=>{if(req.method!=="POST")return new Response("Method not allowed",{status:405});try{
const body=await req.json().catch(()=>({}));
if(body.action==="connect"){
 const expectedConnect=await rpc("get_buffer_publish_dispatch_secret");
 if(!expectedConnect||req.headers.get("x-no-cappn-publish-secret")!==expectedConnect)return Response.json({ok:false,error:"unauthorized"},{status:401});
 const agencyId=String(body.agency_id||""),userId=String(body.user_id||""),account=body.account||{},tokens=body.encrypted_tokens||{},channels=Array.isArray(body.channels)?body.channels:[];
 if(!/^[0-9a-f-]{36}$/i.test(agencyId)||!/^[0-9a-f-]{36}$/i.test(userId)||!account.id||!tokens.token_ciphertext||!tokens.token_iv||!tokens.token_tag||!body.expires_at)return Response.json({ok:false,error:"invalid_connection_payload"},{status:400});
 const rest=async(path:string,method="GET",payload?:unknown,prefer?:string)=>{const r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});const t=await r.text();if(!r.ok)throw Error("Supabase REST "+method+" "+path+" failed ("+r.status+"): "+t.slice(0,300));return t?JSON.parse(t):null;};
 const agencies=await rest("no_cappn_agencies?id=eq."+agencyId+"&select=id,status");
 if(!agencies?.[0]||agencies[0].status!=="active")return Response.json({ok:false,error:"agency_not_active"},{status:403});
 const memberships=await rest("no_cappn_agency_memberships?agency_id=eq."+agencyId+"&user_id=eq."+userId+"&status=eq.active&select=agency_id");
 if(!memberships?.length)return Response.json({ok:false,error:"agency_membership_not_active"},{status:403});
 const organizations=Array.isArray(account.organizations)?account.organizations:[];
 if(!organizations.length)return Response.json({ok:false,error:"buffer_account_has_no_accessible_organizations"},{status:409});
 const now=new Date().toISOString();
 const connectionRows=await rest("buffer_oauth_connections?on_conflict=agency_id","POST",[{
  owner_user_id:userId,agency_id:agencyId,label:"No Cappn Buffer",account_id:String(account.id),
  account_email:account.email??null,account_name:account.name??null,
  token_ciphertext:String(tokens.token_ciphertext),token_iv:String(tokens.token_iv),token_tag:String(tokens.token_tag),
  token_type:String(body.token_type||"Bearer"),scope:String(body.scope||"posts:read posts:write account:read offline_access"),
  expires_at:String(body.expires_at),status:"connected",last_error:null,last_verified_at:now,
  connected_at:now,refresh_lock_until:null,updated_at:now
 }],"resolution=merge-duplicates,return=representation");
 const connection=connectionRows?.[0];if(!connection?.id)throw Error("buffer_connection_persist_failed");
 await rest("buffer_organizations?connection_id=eq."+connection.id,"PATCH",{active:false,updated_at:now},"return=minimal");
 await rest("buffer_channels?connection_id=eq."+connection.id,"PATCH",{active:false,publishing_enabled:false,updated_at:now},"return=minimal");
 for(const org of organizations){
  const orgId=String(org.id||"");if(!orgId)continue;
  await rest("buffer_organizations?on_conflict=connection_id,organization_id","POST",[{
   connection_id:connection.id,organization_id:orgId,name:String(org.name||"Buffer organization"),
   active:true,last_synced_at:now,updated_at:now
  }],"resolution=merge-duplicates,return=minimal");
 }
 let synced=0;const enabled=new Set(["tiktok","youtube","instagram","facebook"]);
 for(const ch of channels){
  const orgId=String(ch.organization_id||""),platform=String(ch.service||"").toLowerCase();
  const disconnected=ch.isDisconnected===true,locked=ch.isLocked===true,paused=ch.isQueuePaused===true;
  const active=!disconnected&&!locked;
  const publishingEnabled=organizations.some((x:any)=>String(x.id)===orgId)&&enabled.has(platform)&&active&&!paused;
  await rest("buffer_channels?on_conflict=connection_id,channel_id","POST",[{
   organization_id:orgId,channel_id:String(ch.id),platform,name:String(ch.name||platform),
   handle:String(ch.name||platform),channel_type:String(ch.type||platform),connection_id:connection.id,
   owner_user_id:userId,active,is_verified:true,verified_at:now,publishing_enabled:publishingEnabled,
   provider_disconnected:disconnected,provider_locked:locked,last_synced_at:now,updated_at:now
  }],"resolution=merge-duplicates,return=minimal");synced++;
 }
 const enabledPlatforms=[...new Set(channels.filter((ch:any)=>organizations.some((o:any)=>String(o.id)===String(ch.organization_id))&&enabled.has(String(ch.service||"").toLowerCase())&&ch.isDisconnected!==true&&ch.isLocked!==true&&ch.isQueuePaused!==true).map((ch:any)=>String(ch.service).toLowerCase()))];
 return Response.json({ok:true,connection_id:connection.id,organizations_synced:organizations.length,organization_ids:organizations.map((o:any)=>String(o.id)),channels_synced:synced,enabled_platforms:enabledPlatforms});
}
const expected=await rpc("get_buffer_cron_secret");if(!req.headers.get("x-buffer-cron-secret")||req.headers.get("x-buffer-cron-secret")!==expected)return Response.json({ok:false,error:"unauthorized"},{status:401});
const material=await rpc("get_buffer_oauth_refresh_material");if(!material?.client_id||!material?.client_secret||!material?.refresh_token)return Response.json({ok:false,error:"refresh material incomplete"},{status:503});
const form=new URLSearchParams({grant_type:"refresh_token",refresh_token:material.refresh_token,client_id:material.client_id,client_secret:material.client_secret});
const rr=await fetch("https://auth.buffer.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},body:form.toString()});const token=await rr.json();
if(!rr.ok||!token.access_token||!token.refresh_token)return Response.json({ok:false,stage:"buffer_oauth_refresh",status:rr.status,error:token.error_description??token.error??"refresh failed"},{status:502});
await rpc("store_buffer_oauth_tokens",{p_access_token:token.access_token,p_refresh_token:token.refresh_token});
const expiry=new Date(Date.now()+Number(token.expires_in??3600)*1000).toISOString();
const patch=await fetch(`${SUPABASE_URL}/rest/v1/buffer_oauth_connections?id=eq.22f7263c-c705-4576-9ba6-e7c989c5cfda`,{method:"PATCH",headers:{...headers,Prefer:"return=minimal"},body:JSON.stringify({status:"connected",expires_at:expiry,last_verified_at:new Date().toISOString(),last_error:null,refresh_lock_until:null,updated_at:new Date().toISOString()})});
if(!patch.ok)return Response.json({ok:false,stage:"persist_connection_metadata",status:patch.status},{status:502});
return Response.json({ok:true,credential:"BUFFER_ACCESS_TOKEN",connection:"Coach O J Moses",expires_at:expiry,rotated:true});
}catch(e){return Response.json({ok:false,error:String(e).slice(0,300)},{status:500});}});