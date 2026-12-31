import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { persistedAttributionIdentity } from "./attribution.ts";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL")!; const SERVICE_KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!; const PAYSTACK_SECRET_KEY=Deno.env.get("PAYSTACK_SECRET_KEY")!;
if(!PAYSTACK_SECRET_KEY||!PAYSTACK_SECRET_KEY.startsWith("sk_live_"))throw new Error("Production Paystack live secret is required");
const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});

async function noCappnPaystack(path:string,body:unknown){
 const response=await fetch("https://api.paystack.co"+path,{method:"POST",headers:{Authorization:`Bearer ${PAYSTACK_SECRET_KEY}`,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const payload=await response.json().catch(()=>null);
 if(!response.ok||payload?.status!==true){console.error("No Cappn Paystack request failed",{path,status:response.status,message:payload?.message??null});throw new Error("no_cappn_paystack_request_failed");}
 return payload.data;
}
async function noCappnFxQuote(){
 const response=await fetch("https://open.er-api.com/v6/latest/USD",{signal:AbortSignal.timeout(8000)});
 const payload=await response.json().catch(()=>null),rate=Number(payload?.rates?.NGN),updated=Number(payload?.time_last_update_unix);
 if(!response.ok||payload?.result!=="success"||!Number.isFinite(rate)||rate<=0||!Number.isFinite(updated)||Date.now()-updated*1000>48*60*60*1000)throw new Error("no_cappn_fx_quote_unavailable");
 return {rate,source:"open.er-api.com",updated_at:new Date(updated*1000).toISOString()};
}
function noCappnSlug(value:string){const base=value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"no-cappn-agency";return base+"-"+crypto.randomUUID().replace(/-/g,"").slice(0,8);}

function noCappnFromHex(value:string){if(!/^[0-9a-f]{64}$/i.test(value))throw new Error("authorization_encryption_key_invalid");return new Uint8Array(value.match(/.{2}/g)!.map(v=>parseInt(v,16)));}
function noCappnFromBase64(value:string){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
async function noCappnDecrypt(ciphertext:string,iv:string,admin:any){
 const {data,error}=await admin.rpc("chatb2k_get_runtime_secret",{p_name:"PAYSTACK_AUTH_ENCRYPTION_KEY"});
 if(error||typeof data!=="string"||!data)throw new Error("authorization_encryption_key_unavailable");
 const key=await crypto.subtle.importKey("raw",noCappnFromHex(data),"AES-GCM",false,["decrypt"]);
 const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:noCappnFromBase64(iv)},key,noCappnFromBase64(ciphertext));
 return new TextDecoder().decode(clear);
}

async function handleNoCappnInit(body:any,authUser:any,authUserId:string,admin:any){
 if(!authUser?.email_confirmed_at||!authUser?.email)return json(403,{error:"verified_client_account_required"});
 const action=String(body?.no_cappn_action??"");
 if(action==="quote"){
  const requestedAgencyId=String(body?.agency_id??"").trim();
  let agencyId:string|null=null;
  let agencyName=String(body?.agency_name??"").trim().slice(0,120);
  if(requestedAgencyId){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedAgencyId))return json(400,{error:"valid_agency_id_required"});
   const {data:membership,error:membershipError}=await admin.from("no_cappn_agency_memberships")
    .select("role").eq("agency_id",requestedAgencyId).eq("user_id",authUserId).eq("status","active").maybeSingle();
   if(membershipError)throw membershipError;
   if(!membership||!["owner","admin"].includes(String(membership.role)))return json(403,{error:"agency_owner_authorization_required"});
   const {data:agency,error:agencyError}=await admin.from("no_cappn_agencies")
    .select("id,name").eq("id",requestedAgencyId).eq("status","active").maybeSingle();
   if(agencyError)throw agencyError;
   if(!agency)return json(404,{error:"active_agency_not_found"});
   agencyId=agency.id;
   agencyName=String(agency.name??"").trim().slice(0,120);
  }
  if(agencyName.length<2)return json(400,{error:"agency_name_required"});
  const fx=await noCappnFxQuote(),amountNgn=Math.round(99*fx.rate);
  if(!Number.isSafeInteger(amountNgn)||amountNgn<100)return json(503,{error:"invalid_fx_quote"});
  let {data:plan,error:planLookupError}=await admin.from("no_cappn_billing_plans").select("paystack_plan_code").eq("amount_ngn",amountNgn).maybeSingle();
  if(planLookupError)throw planLookupError;
  if(!plan){
   const created=await noCappnPaystack("/plan",{name:"No Cappn Agency Workspace — USD 99 equivalent",amount:amountNgn*100,interval:"monthly",currency:"NGN"});
   const planCode=String(created?.plan_code??"");if(!planCode)throw new Error("no_cappn_plan_code_missing");
   const {error:insertError}=await admin.from("no_cappn_billing_plans").insert({amount_ngn:amountNgn,usd_monthly:99,fx_rate:fx.rate,fx_source:fx.source,paystack_plan_code:planCode});
   if(insertError&&insertError.code!=="23505")throw insertError;
   const {data:saved,error:savedError}=await admin.from("no_cappn_billing_plans").select("paystack_plan_code").eq("amount_ngn",amountNgn).single();
   if(savedError)throw savedError;plan=saved;
  }
  const reference="NC-"+Date.now()+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
  const expiresAt=new Date(Date.now()+45*60*1000).toISOString();
  const {error}=await admin.from("no_cappn_billing_checkouts").insert({reference,auth_user_id:authUserId,agency_id:agencyId,email:String(authUser.email).trim().toLowerCase(),agency_name:agencyName,agency_slug:noCappnSlug(agencyName),usd_monthly:99,fx_rate:fx.rate,fx_source:fx.source,amount_ngn:amountNgn,currency:"NGN",paystack_plan_code:plan.paystack_plan_code,status:"quote_pending",recurring_consent:false,expires_at:expiresAt,metadata:{fx_updated_at:fx.updated_at,quote_created_at:new Date().toISOString()}});
  if(error)throw error;
  return json(200,{ok:true,reference,usd_monthly:99,amount_ngn:amountNgn,currency:"NGN",fx_rate:fx.rate,fx_source:fx.source,fx_updated_at:fx.updated_at,authorization_amount_ngn:50,authorization_refundable:true,expires_at:expiresAt,expires_in_minutes:45});
 }
 if(action==="status"||action==="cancel"){
  const agencyId=String(body?.agency_id??"").trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(agencyId))return json(400,{error:"valid_agency_id_required"});
  const {data:subscription,error:subscriptionError}=await admin.from("no_cappn_agency_subscriptions")
   .select("agency_id,checkout_reference,status,usd_monthly,amount_ngn,trial_ends_at,first_charge_at,paystack_subscription_code")
   .eq("agency_id",agencyId).eq("user_id",authUserId).maybeSingle();
  if(subscriptionError)throw subscriptionError;
  if(!subscription){
   const {data:pendingCheckout,error:pendingError}=await admin.from("no_cappn_billing_checkouts")
    .select("reference,status,amount_ngn,usd_monthly,fx_rate,fx_source,expires_at,created_at")
    .eq("agency_id",agencyId).eq("auth_user_id",authUserId)
    .in("status",["quote_pending","authorization_pending","authorization_verified","refund_pending","refund_processed"])
    .order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(pendingError)throw pendingError;
   return json(200,{ok:true,subscription:null,pending_checkout:pendingCheckout??null});
  }
  if(action==="status")return json(200,{ok:true,subscription,pending_checkout:null});
  if(!["trialing","active","non_renewing"].includes(String(subscription.status)))return json(409,{error:"subscription_not_cancellable",status:subscription.status});
  if(subscription.status==="non_renewing")return json(200,{ok:true,cancellation_status:"already_non_renewing"});
  const {data:auth,error:authError}=await admin.from("no_cappn_billing_authorizations")
   .select("paystack_email_token_ciphertext,paystack_email_token_iv")
   .eq("checkout_reference",subscription.checkout_reference).maybeSingle();
  if(authError)throw authError;
  if(!auth?.paystack_email_token_ciphertext||!auth?.paystack_email_token_iv)return json(409,{error:"self_service_cancellation_token_unavailable",support_url:"https://t.me/ChatB2K_bot"});
  const emailToken=await noCappnDecrypt(auth.paystack_email_token_ciphertext,auth.paystack_email_token_iv,admin);
  await noCappnPaystack("/subscription/disable",{code:subscription.paystack_subscription_code,token:emailToken});
  const now=new Date().toISOString();
  const {error:updateError}=await admin.from("no_cappn_agency_subscriptions").update({status:"non_renewing",updated_at:now}).eq("agency_id",agencyId).eq("user_id",authUserId);
  if(updateError)throw updateError;
  const {error:checkoutUpdateError}=await admin.from("no_cappn_billing_checkouts").update({status:"non_renewing",updated_at:now}).eq("reference",subscription.checkout_reference);
  if(checkoutUpdateError)throw checkoutUpdateError;
  return json(200,{ok:true,cancellation_status:"non_renewing",message:"Paystack accepted the cancellation request. The next recurring debit is disabled."});
 }
 if(action==="authorize"){
  const reference=String(body?.reference??"").trim();
  if(!/^NC-[A-Z0-9-]{12,80}$/.test(reference)||body?.recurring_consent!==true)return json(400,{error:"explicit_recurring_consent_and_checkout_reference_required"});
  const {data:checkout,error:lookupError}=await admin.from("no_cappn_billing_checkouts").select("reference,auth_user_id,email,amount_ngn,paystack_plan_code,status,expires_at").eq("reference",reference).eq("auth_user_id",authUserId).maybeSingle();
  if(lookupError)throw lookupError;
  if(!checkout||checkout.email!==String(authUser.email).trim().toLowerCase())return json(404,{error:"checkout_not_found"});
  if(checkout.status!=="quote_pending"||new Date(checkout.expires_at).getTime()<=Date.now())return json(409,{error:"quote_expired_or_already_used"});
  const consentAt=new Date().toISOString();
  const {data:claimed,error:claimError}=await admin.from("no_cappn_billing_checkouts").update({recurring_consent:true,recurring_consent_at:consentAt,recurring_consent_version:"no-cappn-recurring-v1",status:"authorization_pending",metadata:{consent_source:"client_enrollment"},updated_at:consentAt}).eq("reference",reference).eq("auth_user_id",authUserId).eq("status","quote_pending").select("reference").maybeSingle();
  if(claimError)throw claimError;if(!claimed)return json(409,{error:"checkout_already_submitted"});
  try{
   const initialized=await noCappnPaystack("/transaction/initialize",{email:checkout.email,amount:5000,currency:"NGN",callback_url:"https://chatb2k.resofit.fit/agency/no-cappn/workspace?authorization=return",channels:["card"],metadata:{checkout_channel:"no_cappn_card_auth",checkout_reference:reference,authorization_amount_kobo:5000,recurring_consent:true,recurring_consent_at:consentAt,recurring_consent_version:"no-cappn-recurring-v1",monthly_amount_ngn:checkout.amount_ngn,monthly_currency:"NGN",monthly_usd_reference:99,paystack_plan_code:checkout.paystack_plan_code,auth_user_id:authUserId}});
   const transactionReference=String(initialized?.reference??""),authorizationUrl=String(initialized?.authorization_url??"");
   if(!transactionReference||!authorizationUrl)throw new Error("no_cappn_authorization_url_missing");
   const {error:updateError}=await admin.from("no_cappn_billing_checkouts").update({verification_transaction_reference:transactionReference,updated_at:new Date().toISOString()}).eq("reference",reference);
   if(updateError)throw updateError;
   return json(200,{ok:true,authorization_url:authorizationUrl,reference,authorization_amount_ngn:50});
  }catch(error){await admin.from("no_cappn_billing_checkouts").update({status:"authorization_failed",updated_at:new Date().toISOString()}).eq("reference",reference).eq("status","authorization_pending");throw error;}
 }
 return json(400,{error:"unsupported_no_cappn_action"});
}

Deno.serve(async(req:Request)=>{try{
 let authUserId:string|null=null;
 let authUser:any=null;
 let identity:any=null;
 const bearer=req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]??null;
 if(bearer){
   const {data:{user}}=await admin.auth.getUser(bearer);
   if(user){
     authUserId=user.id;
     authUser=user;
     const {data:identityRow}=await admin.from("resofit_ecosystem_identity")
       .select("email,full_name,phone,rsid")
       .eq("auth_user_id",user.id).maybeSingle();
     identity=identityRow??null;
   }
 }

 if(req.method==="OPTIONS")return new Response("ok",{headers:cors}); if(req.method!=="POST")return json(405,{error:"method_not_allowed"});
 let body:any;try{body=await req.json()}catch{return json(400,{error:"invalid_json"})}
 if(body?.no_cappn_action){if(!authUserId||!authUser)return json(401,{error:"authentication_required"});return await handleNoCappnInit(body,authUser,authUserId,admin)}
 let email=String(body?.email||"").trim().toLowerCase().slice(0,255);
let name=String(body?.name||"").trim().slice(0,120);
let phone=String(body?.phone||"").trim().slice(0,32);
const address=String(body?.address||"").trim().slice(0,255);
const rawCartId=String(body?.cart_id||"").trim();
const cartId=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawCartId)?rawCartId:null;
if(authUserId){
  email=email||String(identity?.email||"").trim().toLowerCase().slice(0,255);
  name=name||String(identity?.full_name||"").trim().slice(0,120);
  phone=phone||String(identity?.phone||"").trim().slice(0,32);
}
if(!email||!name||!phone)return json(400,{error:"missing_checkout_fields"}); if(!/^\S+@\S+\.\S+$/.test(email))return json(400,{error:"invalid_email"});
 const rawItems=Array.isArray(body?.items)?body.items:[{sku:String(body?.sku||"").trim().slice(0,128),quantity:Number(body?.quantity??1)}]; const items=rawItems.map((item:any)=>({sku:String(item?.sku||"").trim().slice(0,128),quantity:Number(item?.quantity??1)}));
 if(!items.length||items.length>50||items.some((item:any)=>!item.sku||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>100))return json(400,{error:"invalid_checkout_items"});
 const merged=new Map<string,number>();for(const item of items)merged.set(item.sku,(merged.get(item.sku)||0)+item.quantity);const normalizedItems=[...merged.entries()].map(([sku,quantity])=>({sku,quantity}));const skus=normalizedItems.map(i=>i.sku);
 const {data:products,error:productErr}=await admin.from("products").select("sku,title,variant_price,published,product_type,tags,variant_inventory_qty,fulfillment_mode").in("sku",skus).eq("published",true); if(productErr)return json(500,{error:"catalog_lookup_failed"});
 const bySku=new Map((products??[]).map((p:any)=>[String(p.sku),p]));if(bySku.size!==skus.length)return json(404,{error:"product_not_found"});
 const offerId=String(body?.commercial_offer_id||"").trim(); const requestedFinalPrice=Number(body?.final_selling_price_ngn);
 if((offerId||Number.isFinite(requestedFinalPrice))&&(!offerId||!Number.isFinite(requestedFinalPrice)))return json(400,{error:"commercial_offer_price_pair_required"});
 if(offerId&&normalizedItems.length!==1)return json(409,{error:"commercial_offer_single_item_only"});
 let amountNgn=0,requiresAddress=false;const lineItems=[] as Array<{sku:string;title:string;quantity:number;unit_price_ngn:number;fulfillment_mode:string}>;
 let commercial:any=null;
 for(const item of normalizedItems){const product=bySku.get(item.sku)!;const mode=String(product.fulfillment_mode||"unknown").toLowerCase();if(!["digital","physical","hybrid","service"].includes(mode))return json(409,{error:"fulfillment_mode_unclassified",sku:item.sku});
  if(mode==="physical"||mode==="hybrid"){const {data:sources,error:sourceErr}=await admin.from("resofit_catalog_inventory_sources").select("quantity,reserved_quantity,availability_status").eq("sku",item.sku).eq("availability_status","available");if(sourceErr)return json(500,{error:"inventory_source_lookup_failed",sku:item.sku});const available=(sources??[]).reduce((sum:any,s:any)=>sum+Math.max(0,Number(s.quantity||0)-Number(s.reserved_quantity||0)),0);if(!Number.isFinite(available)||available<item.quantity)return json(409,{error:"insufficient_catalog_inventory",sku:item.sku,available});}
  let price=Number(product.variant_price);if(!Number.isFinite(price)||price<=0)return json(409,{error:"product_not_sellable",sku:item.sku});
  if(offerId){const {data:v,error:vErr}=await admin.rpc("validate_commercial_offer",{p_offer_id:offerId,p_product_sku:item.sku,p_final_price:requestedFinalPrice});if(vErr)return json(500,{error:"commercial_offer_validation_failed"});if(!v?.ok)return json(409,{error:String(v?.error||"commercial_offer_invalid")});commercial=v;price=Number(v.final_selling_price_ngn);}
  if(mode==="physical"||mode==="hybrid")requiresAddress=true;amountNgn+=price*item.quantity;lineItems.push({sku:item.sku,title:String(product.title),quantity:item.quantity,unit_price_ngn:price,fulfillment_mode:mode});
 }
 if(!Number.isFinite(amountNgn)||amountNgn<=0)return json(409,{error:"product_not_sellable"});if(requiresAddress&&!address)return json(400,{error:"missing_checkout_fields",field:"address"});
 const reference=`RF-${Date.now()}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;const rsid=String(body?.rsid||"").trim().slice(0,128)||String(identity?.rsid||"").trim().slice(0,128)||`RSID-${crypto.randomUUID().slice(0,12).toUpperCase()}`;
 const nested=body?.attribution&&typeof body.attribution==="object"?body.attribution:{};
 const field=(key:string,max=128)=>String(body?.[key]??nested?.[key]??"").trim().slice(0,max)||null;
 const anonymousId=field("anonymous_id",128);
 const attribution={rsid:field("rsid")||rsid,anonymous_id:anonymousId,ref:field("ref"),referral_captured_at:field("ref")?new Date().toISOString():null,ttclid:field("ttclid",255),utm_source:field("utm_source"),utm_medium:field("utm_medium"),utm_campaign:field("utm_campaign"),utm_term:field("utm_term"),utm_content:field("utm_content"),funnel_origin:field("funnel_origin")||"resofit_shop",session_id:field("session_id"),campaign:field("campaign")};
  const attributionIdentity=persistedAttributionIdentity(attribution);
 const primary=lineItems[0];const checkoutMetadata={sku:primary.sku,variant_sku:primary.sku,product_name:primary.title,line_items:lineItems,customer_name:name,phone,delivery_address:requiresAddress?address:null,checkout_channel:"paystack_direct",marketing_consent:body?.marketing_consent===true,auth_user_id:authUserId,cart_id:cartId,commercial_offer_id:commercial?.offer_id??null,canonical_price_ngn:commercial?.canonical_price_ngn??Number(bySku.get(primary.sku)?.variant_price),eligible_cost_base_ngn:commercial?.eligible_cost_base_ngn??null,final_selling_price_ngn:commercial?.final_selling_price_ngn??amountNgn,gross_margin_ngn:commercial?.gross_margin_ngn??null,commission_basis:commercial?.commission_basis??null,commission_rate_bps:commercial?.commission_rate_bps??null,referral_commission_ngn:commercial?.commission_ngn??null,commercial_rule_version:commercial?.rule_version??null,...attribution,custom_fields:[{display_name:"SKU",variable_name:"variant_sku",value:primary.sku},{display_name:"Phone",variable_name:"phone",value:phone},{display_name:"Delivery",variable_name:"delivery_address",value:requiresAddress?address:"digital"},{display_name:"RSID",variable_name:"rsid",value:rsid}]};
 const {error:subscriberErr}=await admin.from("resoflex_subscribers").upsert({rsid,reference,email,full_name:name,phone,product_id:primary.sku,product_name:lineItems.length===1?primary.title:`${primary.title} + ${lineItems.length-1} more`,amount_paid:amountNgn,currency:"NGN",payment_status:"pending",metadata:checkoutMetadata,updated_at:new Date().toISOString()},{onConflict:"reference"});if(subscriberErr)return json(500,{error:"checkout_order_persistence_failed"});
 const {error:paymentPendingErr}=await admin.from("payments").upsert({
   user_id:authUserId, amount:amountNgn, currency:"NGN", status:"pending", plan_type:primary.title,
   paystack_ref:reference, rsid, customer_email:email, product_sku:primary.sku,
   funnel_origin:attribution.funnel_origin, gross_amount:Math.round(amountNgn),
   settlement_status:"pending", reconciled:false, metadata:checkoutMetadata,
   commercial_offer_id:commercial?.offer_id??null,
   canonical_price_ngn:commercial?.canonical_price_ngn??Number(bySku.get(primary.sku)?.variant_price),
   eligible_cost_base_ngn:commercial?.eligible_cost_base_ngn??null,
   final_selling_price_ngn:commercial?.final_selling_price_ngn??amountNgn,
   gross_margin_ngn:commercial?.gross_margin_ngn??null,
   commission_rate_bps:commercial?.commission_rate_bps??null,
   referral_commission_ngn:commercial?.commission_ngn??null,
   commercial_rule_version:commercial?.rule_version??null
 },{onConflict:"paystack_ref"});
 if(paymentPendingErr)return json(500,{error:"payment_ledger_persistence_failed"});
// Additive campaign/conversion attribution: preserve checkout identity and expose write failures.
const {error:conversionAttributionError}=await admin.from("conversion_events").insert({
  event_name:"checkout_started",
  session_id:attribution.session_id,
  anonymous_id:attributionIdentity.anonymous_id,
  user_id:authUserId,
  recommendation_id:null,
  product_id:primary.sku,
  checkout_id:reference,
  order_id:null,
  value_ngn:amountNgn,
  metadata:{rsid:attributionIdentity.rsid,utm:attribution,commercial_offer_id:commercial?.offer_id??null,funnel_origin:attribution.funnel_origin},
  occurred_at:new Date().toISOString()
});
if(conversionAttributionError)console.error("checkout conversion attribution persistence failed",{reference,code:conversionAttributionError.code});
const {error:campaignAttributionError}=await admin.from("campaign_attribution").insert({
  campaign_id:attribution.utm_campaign??attribution.campaign??null,
  platform:attribution.utm_source??null,
  ad_id:null,
  session_id:attribution.session_id,
  anonymous_id:attributionIdentity.anonymous_id,
  rsid:attributionIdentity.rsid,
  utm_source:attribution.utm_source,
  utm_campaign:attribution.utm_campaign,
  utm_content:attribution.utm_content,
  recommendation_id:null,
  product_id:primary.sku,
  checkout_id:reference,
  order_id:null,
  revenue_ngn:null,
  contribution_margin_ngn:null
}); 
if(campaignAttributionError)console.error("checkout campaign attribution persistence failed",{reference,code:campaignAttributionError.code});
if(cartId){
  const now=new Date().toISOString();
  const {error:cartSessionError}=await admin.from("resofit_cart_sessions").upsert({
    id:cartId,cart_token:cartId,user_id:authUserId,anonymous_id:attribution.anonymous_id,
    session_id:attribution.session_id,rsid:attribution.rsid,funnel_origin:attribution.funnel_origin,
    utm:attribution,customer_email:email,customer_name:name,customer_phone:phone,
    currency:"NGN",status:"checkout_started",checkout_started_at:now,
    last_activity_at:now,updated_at:now
  },{onConflict:"id"});
  if(cartSessionError){console.error("cart session persistence failed",{reference,code:cartSessionError.code});return json(500,{error:"cart_persistence_failed"});}
  const {error:clearItemsError}=await admin.from("resofit_cart_items").delete().eq("cart_id",cartId);
  if(clearItemsError){console.error("cart item refresh failed",{reference,code:clearItemsError.code});return json(500,{error:"cart_items_persistence_failed"});}
  const {error:cartItemsError}=await admin.from("resofit_cart_items").insert(lineItems.map((item)=>({
    cart_id:cartId,sku:item.sku,title_snapshot:item.title,quantity:item.quantity,
    unit_price:item.unit_price_ngn,currency:"NGN",
    metadata:{checkout_reference:reference,fulfillment_mode:item.fulfillment_mode,rsid:attribution.rsid}
  })));
  if(cartItemsError){console.error("cart items persistence failed",{reference,code:cartItemsError.code});return json(500,{error:"cart_items_persistence_failed"});}
}
 const paystackRequest=async()=>{const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);try{return await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:`Bearer ${PAYSTACK_SECRET_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({email,amount:Math.round(amountNgn*100),currency:"NGN",reference,callback_url:primary.sku.startsWith("MX-")?"https://martial.resofit.fit/payment/success":"https://www.resofit.fit/payment/callback",metadata:checkoutMetadata,channels:["card","bank","ussd","bank_transfer","mobile_money"]}),signal:controller.signal});}finally{clearTimeout(timeout)}};let response:Response;try{response=await paystackRequest()}catch(firstError){console.error("paystack initialize request failed; retrying",{reference,reason:String(firstError)});try{response=await paystackRequest()}catch(secondError){await admin.from("payments").update({status:"failed",gateway_response:"payment_initialization_request_failed",reconciled:true,reconciled_at:new Date().toISOString()}).eq("paystack_ref",reference).eq("status","pending");return json(502,{error:"payment_initialization_failed"})}}const payload=await response.json().catch(()=>null);if(!response.ok||!payload?.status||!payload?.data?.authorization_url){console.error("paystack initialize failed",{reference,httpStatus:response.status,code:payload?.data?.code??payload?.code??null});await admin.from("payments").update({status:"failed",gateway_response:"payment_initialization_rejected",reconciled:true,reconciled_at:new Date().toISOString()}).eq("paystack_ref",reference).eq("status","pending");return json(502,{error:"payment_initialization_failed"})}
 return json(200,{reference,authorization_url:payload.data.authorization_url,amount_ngn:amountNgn,sku:primary.sku,items:lineItems,rsid,commercial_offer:commercial});
}catch(error){console.error("paystack init failed",String(error));return json(500,{error:"checkout_initialization_failed"})}});