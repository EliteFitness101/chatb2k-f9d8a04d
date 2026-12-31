import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function hmacSha512(body:string,secret:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body));return Array.from(new Uint8Array(sig)).map(b=>b.toString(16).padStart(2,"0")).join("");}
async function sha256(value:string){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");}
function constantTimeEqual(a:string,b:string){if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
async function sendTikTokPurchase(args:{reference:string;email:string;ttclid?:string|null;amount:number;currency:string;sku:string;productName:string},pixelId:string){
  const token=Deno.env.get("TIKTOK_EVENTS_API_ACCESS_TOKEN")??Deno.env.get("TIKTOK_EVENTS_API_TOKEN")??"";
  const eventId=`paystack:${args.reference}`;
  const user:Record<string,unknown>={email:await sha256(args.email.trim().toLowerCase())};
  if(args.ttclid)user.ttclid=args.ttclid;
  const payload={event_source:"web",event_source_id:pixelId,data:[{event:"Purchase",event_time:Math.floor(Date.now()/1000),event_id:eventId,user,page:{url:"https://www.resofit.fit/shop"},properties:{currency:args.currency,value:args.amount,content_type:"product",content_ids:[args.sku],contents:[{content_id:args.sku,content_name:args.productName,quantity:1,price:args.amount}]}}]};
  if(!token){console.error("TikTok Events API: missing TIKTOK_EVENTS_API_ACCESS_TOKEN");return{sent:false,reason:"missing_token",payload};}
  if(!pixelId){console.error("TikTok Events API: missing canonical TIKTOK_PIXEL_ID");return{sent:false,reason:"missing_pixel_id",payload};}
  try{
    const response=await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/",{method:"POST",headers:{"Content-Type":"application/json","Access-Token":token},body:JSON.stringify(payload)});
    const responseBody=await response.text();let parsed:any=null;try{parsed=JSON.parse(responseBody)}catch{}
    if(!response.ok||!parsed||parsed.code!==0){console.error("TikTok Events API rejected Purchase",{httpStatus:response.status,code:parsed?.code??null,message:parsed?.message??null,reference:args.reference});return{sent:false,reason:"tiktok_rejected",httpStatus:response.status,code:parsed?.code??null,payload};}
    console.info("TikTok Events API accepted Purchase",{httpStatus:response.status,code:parsed.code,requestId:parsed.request_id??null,eventId,reference:args.reference});return{sent:true,eventId};
  }catch(error){console.error("TikTok Events API request failed",{reference:args.reference,error:String(error)});return{sent:false,reason:"request_failed",payload};}
}

function agencyFromHex(value:string){
  if(!/^[0-9a-f]{64}$/i.test(value))throw new Error("invalid_encryption_key");
  return new Uint8Array(value.match(/.{2}/g)!.map(v=>parseInt(v,16)));
}
function agencyToBase64(value:Uint8Array){
  let binary="";for(const byte of value)binary+=String.fromCharCode(byte);return btoa(binary);
}
function agencyFromBase64(value:string){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
async function agencyEncryptionKey(admin:any){
  const {data,error}=await admin.rpc("chatb2k_get_runtime_secret",{p_name:"PAYSTACK_AUTH_ENCRYPTION_KEY"});
  if(error||typeof data!=="string"||!data)throw new Error("authorization_encryption_key_unavailable");
  return crypto.subtle.importKey("raw",agencyFromHex(data),"AES-GCM",false,["encrypt","decrypt"]);
}
async function agencyEncryptAuthorization(code:string,admin:any){
  const key=await agencyEncryptionKey(admin),iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(code));
  return {authorization_ciphertext:agencyToBase64(new Uint8Array(ciphertext)),authorization_iv:agencyToBase64(iv)};
}
async function agencyDecryptAuthorization(ciphertext:string,iv:string,admin:any){
  const key=await agencyEncryptionKey(admin);
  const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:agencyFromBase64(iv)},key,agencyFromBase64(ciphertext));
  return new TextDecoder().decode(clear);
}
async function agencyPaystack(path:string,method:string,body?:unknown){
  const secret=Deno.env.get("PAYSTACK_SECRET_KEY")??"";
  if(!secret.startsWith("sk_live_"))throw new Error("live_paystack_not_configured");
  const response=await fetch("https://api.paystack.co"+path,{
    method,headers:{authorization:"Bearer "+secret,"content-type":"application/json"},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)
  });
  const payload=await response.json().catch(()=>null);
  if(!response.ok||payload?.status!==true){
    console.error("Paystack agency lifecycle request rejected",{path,status:response.status,message:payload?.message??null});
    throw new Error("paystack_request_failed");
  }
  return payload.data;
}
async function agencyCreateSubscriptionForRefundedAuthorization(row:any,admin:any){
  if(row.reusable!==true){
    const {error}=await admin.from("elite_paystack_authorizations").update({subscription_status:"failed",updated_at:new Date().toISOString()}).eq("id",row.id);
    if(error)throw error;
    return {subscription_created:false,authorization_usable:false};
  }
  const {data:claim,error:claimError}=await admin.from("elite_paystack_authorizations")
    .update({subscription_status:"creating",updated_at:new Date().toISOString()})
    .eq("id",row.id).eq("refund_status","processed").eq("subscription_status","pending")
    .select("id,checkout_reference,customer_email,authorization_ciphertext,authorization_iv").maybeSingle();
  if(claimError)throw claimError;
  if(!claim)return {skipped:true};
  try{
    const {data:checkout,error:checkoutError}=await admin.from("elite_media_checkouts")
      .select("reference,email,offer_slug,offer_name,amount_ngn,paystack_plan_code,auth_user_id,metadata")
      .eq("reference",claim.checkout_reference).maybeSingle();
    if(checkoutError||!checkout?.paystack_plan_code)throw new Error("agency_checkout_plan_missing");
    const authorizationCode=await agencyDecryptAuthorization(claim.authorization_ciphertext,claim.authorization_iv,admin);
    const trialStartedAt=new Date(),firstChargeAt=new Date(trialStartedAt.getTime()+7*24*60*60*1000);
    const subscription=await agencyPaystack("/subscription","POST",{
      customer:claim.customer_email,plan:checkout.paystack_plan_code,authorization:authorizationCode,start_date:firstChargeAt.toISOString()
    });
    const subscriptionCode=String(subscription?.subscription_code??"");
    if(!subscriptionCode)throw new Error("paystack_subscription_code_missing");
    const now=new Date().toISOString();
    const {error:authUpdateError}=await admin.from("elite_paystack_authorizations").update({
      subscription_code:subscriptionCode,subscription_status:"active",
      trial_started_at:trialStartedAt.toISOString(),trial_ends_at:firstChargeAt.toISOString(),
      first_charge_at:firstChargeAt.toISOString(),updated_at:now
    }).eq("id",claim.id);
    if(authUpdateError)throw authUpdateError;
    const checkoutMetadata={...(checkout.metadata??{}),authorization_refunded:true,
      trial_started_at:trialStartedAt.toISOString(),trial_ends_at:firstChargeAt.toISOString(),
      first_charge_at:firstChargeAt.toISOString(),paystack_subscription_code:subscriptionCode,subscription_status:"trialing"};
    const {error:checkoutUpdateError}=await admin.from("elite_media_checkouts").update({
      status:"trialing",paystack_subscription_code:subscriptionCode,metadata:checkoutMetadata,updated_at:now
    }).eq("reference",checkout.reference);
    if(checkoutUpdateError)throw checkoutUpdateError;
    const {data:subscriber,error:subscriberLookupError}=await admin.from("resoflex_subscribers")
      .select("id,metadata,user_id").eq("reference",checkout.reference).maybeSingle();
    if(subscriberLookupError)throw subscriberLookupError;
    if(subscriber){
      const {error}=await admin.from("resoflex_subscribers").update({metadata:{...(subscriber.metadata??{}),
        paystack_subscription_code:subscriptionCode,subscription_status:"trialing",
        trial_started_at:trialStartedAt.toISOString(),trial_ends_at:firstChargeAt.toISOString()},updated_at:now}).eq("id",subscriber.id);
      if(error)throw error;
    }
    const userId=checkout.auth_user_id??subscriber?.user_id;
    if(userId){
      const {error}=await admin.from("elite_media_requests").update({
        status:"in_progress",subscription_status:"trialing",
        trial_starts_at:trialStartedAt.toISOString(),trial_ends_at:firstChargeAt.toISOString(),
        subscription_plan:checkout.offer_slug,billing_reference:checkout.reference,updated_at:now
      }).eq("user_id",userId).eq("intent","elite-"+checkout.offer_slug).in("status",["pending","approved","in_progress"]);
      if(error)throw error;
    }
    return {subscription_created:true,trial_started_at:trialStartedAt.toISOString(),first_charge_at:firstChargeAt.toISOString()};
  }catch(error){
    await admin.from("elite_paystack_authorizations").update({subscription_status:"pending",updated_at:new Date().toISOString()}).eq("id",claim.id);
    throw error;
  }
}
async function handleAgencyAuthorizationEvent(event:any,admin:any){
  const data=event?.data??{};
  if(event?.event==="charge.failed"&&data?.metadata?.checkout_channel==="elite_agency_card_auth"){
    const reference=String(data.reference??""),checkoutReference=String(data.metadata?.checkout_reference??"");
    const email=String(data.customer?.email??"").trim().toLowerCase();
    if(!reference||!checkoutReference)return {status:422,body:{error:"authorization_failure_reference_missing"}};
    const {data:checkout,error:checkoutError}=await admin.from("elite_media_checkouts")
      .select("reference,email,metadata,status").eq("reference",checkoutReference).maybeSingle();
    if(checkoutError)throw checkoutError;
    if(!checkout||(email&&checkout.email!==email))return {status:404,body:{error:"agency_checkout_not_found"}};
    if(checkout.status!=="authorization_pending")return {status:200,body:{received:true,ignored:true}};
    const now=new Date().toISOString();
    const {data:updatedCheckout,error:checkoutUpdateError}=await admin.from("elite_media_checkouts").update({
      status:"authorization_failed",
      metadata:{...(checkout.metadata??{}),authorization_failed_at:now,authorization_failure_reference:reference},
      updated_at:now
    }).eq("reference",checkoutReference).eq("status","authorization_pending").select("reference").maybeSingle();
    if(checkoutUpdateError)throw checkoutUpdateError;
    if(!updatedCheckout)return {status:200,body:{received:true,ignored:true}};
    const {error:subscriberUpdateError}=await admin.from("resoflex_subscribers")
      .update({payment_status:"failed",updated_at:now}).eq("reference",checkoutReference);
    if(subscriberUpdateError)throw subscriberUpdateError;
    const {error:paymentUpdateError}=await admin.from("payments").update({
      status:"failed",reconciled:true,reconciled_at:now,
      metadata:{checkout_channel:"elite_agency_card_auth",checkout_reference:checkoutReference,authorization_failed:true}
    }).eq("paystack_ref",reference).eq("status","pending");
    if(paymentUpdateError)throw paymentUpdateError;
    return {status:200,body:{received:true,authorization_status:"failed"}};
  }
  if(event?.event==="charge.success"&&data?.metadata?.checkout_channel==="elite_agency_card_auth"){
    const reference=String(data.reference??""),checkoutReference=String(data.metadata?.checkout_reference??"");
    const email=String(data.customer?.email??"").trim().toLowerCase();
    const expectedAmount=Number(data.metadata?.authorization_amount_kobo);
    if(!reference||!checkoutReference||!email||data.status!=="success"||data.currency!=="NGN"||
       !Number.isSafeInteger(expectedAmount)||expectedAmount<5000||Number(data.amount)!==expectedAmount)
      return {status:422,body:{error:"authorization_charge_mismatch"}};
    const verified=await agencyPaystack("/transaction/verify/"+encodeURIComponent(reference),"GET");
    if(verified?.status!=="success"||String(verified?.reference??"")!==reference||verified?.currency!=="NGN"||
       Number(verified?.amount)!==expectedAmount||String(verified?.customer?.email??"").trim().toLowerCase()!==email)
      return {status:422,body:{error:"authorization_charge_verification_mismatch"}};
    const {data:checkout,error:checkoutError}=await admin.from("elite_media_checkouts")
      .select("reference,email,offer_slug,status,metadata").eq("reference",checkoutReference).maybeSingle();
    if(checkoutError)throw checkoutError;
    if(!checkout||checkout.email!==email||!String(checkout.offer_slug).startsWith("agency-")||
       checkout.metadata?.recurring_consent!==true||checkout.metadata?.recurring_consent_version!=="elite-agency-recurring-v1")
      return {status:404,body:{error:"agency_checkout_not_found_or_consent_missing"}};
    const reusable=verified.authorization?.reusable===true&&Boolean(verified.authorization?.authorization_code);
    const encrypted=await agencyEncryptAuthorization(reusable?String(verified.authorization.authorization_code):"",admin);
    const now=new Date().toISOString();
    const {error:insertError}=await admin.from("elite_paystack_authorizations").upsert({
      checkout_reference:checkoutReference,customer_email:email,...encrypted,reusable,
      card_type:verified.authorization?.card_type??null,last4:verified.authorization?.last4??null,
      exp_month:verified.authorization?.exp_month??null,exp_year:verified.authorization?.exp_year??null,
      bank:verified.authorization?.bank??null,country_code:verified.authorization?.country_code??null,
      signature_hash:verified.authorization?.signature?await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(verified.authorization.signature))).then(d=>Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,"0")).join("")):null,
      verification_transaction_reference:reference,refund_status:"pending",
      subscription_status:reusable?"pending":"failed",
      recurring_consent_at:checkout.metadata?.recurring_consent_at??now,
      recurring_consent_version:"elite-agency-recurring-v1",verified_at:now,updated_at:now
    },{onConflict:"checkout_reference",ignoreDuplicates:true});
    if(insertError)throw insertError;
    const {data:authorizationRow,error:authorizationLookupError}=await admin.from("elite_paystack_authorizations")
      .select("id,refund_reference,refund_status").eq("checkout_reference",checkoutReference).maybeSingle();
    if(authorizationLookupError||!authorizationRow)throw new Error("agency_authorization_record_missing");
    if(authorizationRow.refund_reference||["processing","processed"].includes(String(authorizationRow.refund_status)))
      return {status:200,body:{received:true,duplicate:true,refund_status:authorizationRow.refund_status}};
    const {data:refundClaim,error:refundClaimError}=await admin.from("elite_paystack_authorizations")
      .update({refund_status:"processing",updated_at:new Date().toISOString()})
      .eq("id",authorizationRow.id).eq("refund_status","pending").is("refund_reference",null).select("id").maybeSingle();
    if(refundClaimError)throw refundClaimError;
    if(!refundClaim)return {status:200,body:{received:true,duplicate:true,refund_status:"processing"}};
    let refund:any;
    try{
      refund=await agencyPaystack("/refund","POST",{transaction:reference,amount:expectedAmount,
        customer_note:"Elite NG refundable card authorization verification",merchant_note:"Agency recurring authorization verification"});
    }catch(error){
      await admin.from("elite_paystack_authorizations").update({refund_status:"pending",updated_at:new Date().toISOString()}).eq("id",authorizationRow.id);
      throw error;
    }
    const refundReference=String(refund?.refund_reference??refund?.id??refund?.reference??"");
    const refundState=String(refund?.status??"processing").toLowerCase();
    const {error:authUpdateError}=await admin.from("elite_paystack_authorizations").update({
      refund_reference:refundReference||null,
      refund_status:refundReference&&["pending","processing","processed","failed"].includes(refundState)?refundState:"processing",
      updated_at:new Date().toISOString()
    }).eq("id",authorizationRow.id);
    if(authUpdateError)throw authUpdateError;
    const {error:checkoutUpdateError}=await admin.from("elite_media_checkouts").update({
      status:"refund_pending",
      metadata:{...(checkout.metadata??{}),authorization_transaction_reference:reference,
        authorization_amount_ngn:expectedAmount/100,refund_reference:refundReference||null},
      updated_at:new Date().toISOString()
    }).eq("reference",checkoutReference);
    if(checkoutUpdateError)throw checkoutUpdateError;
    const {error:paymentUpdateError}=await admin.from("payments").update({
      status:"success",paid_at:verified.paid_at??new Date().toISOString(),
      gateway_response:verified.gateway_response??null,
      metadata:{checkout_channel:"elite_agency_card_auth",checkout_reference:checkoutReference,refund_pending:true}
    }).eq("paystack_ref",reference);
    if(paymentUpdateError)throw paymentUpdateError;
    return {status:200,body:{received:true,refund_status:refund?.status??"processing",reusable_authorization:reusable}};
  }
  if(typeof event?.event==="string"&&event.event.startsWith("refund.")){
    const transactionReference=String(data.transaction_reference??"");
    if(!transactionReference)return {status:200,body:{received:true,ignored:true}};
    const {data:auth,error:authError}=await admin.from("elite_paystack_authorizations")
      .select("*").eq("verification_transaction_reference",transactionReference).maybeSingle();
    if(authError)throw authError;
    if(!auth)return {status:200,body:{received:true,ignored:true}};
    const refundStatus=String(data.status??event.event.slice("refund.".length)).toLowerCase();
    if(["pending","processing","processed","failed"].includes(refundStatus)){
      const {error}=await admin.from("elite_paystack_authorizations").update({
        refund_status:refundStatus,refund_reference:data.refund_reference??auth.refund_reference,updated_at:new Date().toISOString()
      }).eq("id",auth.id);
      if(error)throw error;
    }
    if(refundStatus==="processed"){
      const result=await agencyCreateSubscriptionForRefundedAuthorization({...auth,refund_status:"processed"},admin);
      const {data:freshAuth,error:freshAuthError}=await admin.from("elite_paystack_authorizations")
        .select("subscription_status").eq("id",auth.id).maybeSingle();
      if(freshAuthError)throw freshAuthError;
      const {error:checkoutError}=await admin.from("elite_media_checkouts").update({
        status:freshAuth?.subscription_status==="active"?"trialing":freshAuth?.subscription_status==="failed"?"authorization_failed":"refund_processed",
        updated_at:new Date().toISOString()
      }).eq("reference",auth.checkout_reference);
      if(checkoutError)throw checkoutError;
      const {error:paymentError}=await admin.from("payments").update({
        status:"refunded",reconciled:true,reconciled_at:new Date().toISOString(),
        metadata:{checkout_channel:"elite_agency_card_auth",checkout_reference:auth.checkout_reference,refund_status:"processed"}
      }).eq("paystack_ref",transactionReference);
      if(paymentError)throw paymentError;
      return {status:200,body:{received:true,refund_status:"processed",...result}};
    }
    if(refundStatus==="failed"||refundStatus==="needs-attention"){
      const {error:checkoutError}=await admin.from("elite_media_checkouts")
        .update({status:"authorization_refund_failed",updated_at:new Date().toISOString()}).eq("reference",auth.checkout_reference);
      if(checkoutError)throw checkoutError;
      const {error:paymentError}=await admin.from("payments").update({
        status:"refund_failed",metadata:{checkout_channel:"elite_agency_card_auth",checkout_reference:auth.checkout_reference,refund_status:refundStatus}
      }).eq("paystack_ref",transactionReference);
      if(paymentError)throw paymentError;
    }
    return {status:200,body:{received:true,refund_status:refundStatus}};
  }
  return {status:200,body:{received:true,ignored:true}};
}


async function handleNoCappnAuthorizationEvent(event:any,admin:any){
 const data=event?.data??{};
 if((event?.event==="charge.success"||event?.event==="charge.failed")&&data?.metadata?.checkout_channel==="no_cappn_card_auth"){
  const reference=String(data.reference??""),checkoutReference=String(data.metadata?.checkout_reference??"");
  const email=String(data.customer?.email??"").trim().toLowerCase();
  if(!reference||!checkoutReference)return {status:422,body:{error:"no_cappn_authorization_reference_missing"}};
  const {data:checkout,error:checkoutError}=await admin.from("no_cappn_billing_checkouts").select("*").eq("reference",checkoutReference).maybeSingle();
  if(checkoutError)throw checkoutError;
  if(!checkout||checkout.email!==email||checkout.verification_transaction_reference!==reference||
     checkout.recurring_consent!==true||checkout.recurring_consent_version!=="no-cappn-recurring-v1"||
     String(data.metadata?.auth_user_id??"")!==checkout.auth_user_id)
   return {status:404,body:{error:"no_cappn_checkout_not_found_or_consent_invalid"}};
  if(event.event==="charge.failed"){
   await admin.from("no_cappn_billing_checkouts").update({status:"authorization_failed",updated_at:new Date().toISOString()}).eq("reference",checkoutReference).eq("status","authorization_pending");
   return {status:200,body:{received:true,no_cappn_authorization:"failed"}};
  }
  if(data.status!=="success"||data.currency!=="NGN"||Number(data.amount)!==Number(checkout.authorization_amount_kobo))
   return {status:422,body:{error:"no_cappn_authorization_amount_mismatch"}};
  const verified=await agencyPaystack("/transaction/verify/"+encodeURIComponent(reference),"GET");
  if(verified?.status!=="success"||String(verified?.reference??"")!==reference||verified?.currency!=="NGN"||
     Number(verified?.amount)!==Number(checkout.authorization_amount_kobo)||
     String(verified?.customer?.email??"").trim().toLowerCase()!==checkout.email)
   return {status:422,body:{error:"no_cappn_paystack_verification_mismatch"}};
  const reusable=verified.authorization?.reusable===true&&Boolean(verified.authorization?.authorization_code);
  const encrypted=await agencyEncryptAuthorization(reusable?String(verified.authorization.authorization_code):"",admin);
  const now=new Date().toISOString();
  const {error:insertError}=await admin.from("no_cappn_billing_authorizations").upsert({
   checkout_reference:checkoutReference,customer_email:checkout.email,...encrypted,reusable,
   card_type:verified.authorization?.card_type??null,last4:verified.authorization?.last4??null,
   exp_month:verified.authorization?.exp_month??null,exp_year:verified.authorization?.exp_year??null,
   bank:verified.authorization?.bank??null,country_code:verified.authorization?.country_code??null,
   signature_hash:verified.authorization?.signature?await sha256(String(verified.authorization.signature)):null,
   verification_transaction_reference:reference,refund_status:"pending",subscription_status:reusable?"pending":"failed",
   recurring_consent_at:checkout.recurring_consent_at,recurring_consent_version:"no-cappn-recurring-v1",
   verified_at:now,updated_at:now
  },{onConflict:"checkout_reference",ignoreDuplicates:true});
  if(insertError)throw insertError;
  const {data:auth,error:authError}=await admin.from("no_cappn_billing_authorizations").select("id,refund_reference,refund_status").eq("checkout_reference",checkoutReference).maybeSingle();
  if(authError||!auth)throw authError??new Error("no_cappn_authorization_record_missing");
  if(auth.refund_reference||["processing","processed"].includes(String(auth.refund_status)))
   return {status:200,body:{received:true,duplicate:true,refund_status:auth.refund_status}};
  const {data:claim,error:claimError}=await admin.from("no_cappn_billing_authorizations").update({refund_status:"processing",updated_at:new Date().toISOString()})
   .eq("id",auth.id).eq("refund_status","pending").is("refund_reference",null).select("id").maybeSingle();
  if(claimError)throw claimError;
  if(!claim)return {status:200,body:{received:true,duplicate:true,refund_status:"processing"}};
  try{
   const refund=await agencyPaystack("/refund","POST",{transaction:reference,amount:Number(checkout.authorization_amount_kobo),
    customer_note:"No Cappn refundable card-verification authorization",
    merchant_note:"No Cappn recurring-card authorization verification"});
   const refundStatus=String(refund?.status??"processing").toLowerCase();
   const {error:authUpdateError}=await admin.from("no_cappn_billing_authorizations").update({
    refund_status:["pending","processing","processed","failed","needs-attention"].includes(refundStatus)?refundStatus:"processing",
    refund_reference:String(refund?.refund_reference??refund?.id??"")||null,updated_at:new Date().toISOString()
   }).eq("id",auth.id).eq("refund_status","processing");
   if(authUpdateError)throw authUpdateError;
   const {error:checkoutUpdateError}=await admin.from("no_cappn_billing_checkouts").update({status:refundStatus==="processed"?"refund_processed":"refund_pending",updated_at:new Date().toISOString()}).eq("reference",checkoutReference).eq("status","authorization_pending");
   if(checkoutUpdateError)throw checkoutUpdateError;
   if(refundStatus==="processed"){
    if(!reusable){await admin.from("no_cappn_billing_checkouts").update({status:"authorization_failed",updated_at:new Date().toISOString()}).eq("reference",checkoutReference);return {status:200,body:{received:true,no_cappn_authorization:"not_reusable_refunded"}};}
    return await activateNoCappnTrial(checkoutReference,admin);
   }
   return {status:200,body:{received:true,refund_status:refundStatus,reusable_authorization:reusable}};
  }catch(error){
   await admin.from("no_cappn_billing_authorizations").update({refund_status:"failed",updated_at:new Date().toISOString()}).eq("id",auth.id);
   await admin.from("no_cappn_billing_checkouts").update({status:"refund_failed",updated_at:new Date().toISOString()}).eq("reference",checkoutReference);
   throw error;
  }
 }
 if(typeof event?.event==="string"&&event.event.startsWith("refund.")){
  const transactionReference=String(data.transaction_reference??data.transaction?.reference??"").trim();
  if(!transactionReference)return {status:200,body:{received:true,ignored:true}};
  const {data:auth,error}=await admin.from("no_cappn_billing_authorizations").select("id,checkout_reference,refund_reference,refund_status,reusable").eq("verification_transaction_reference",transactionReference).maybeSingle();
  if(error)throw error;if(!auth)return {status:200,body:{received:true,ignored:true}};
  const refundStatus=String(data.status??event.event.slice("refund.".length)).toLowerCase();
  if(auth.refund_status==="processed"&&refundStatus!=="processed")return {status:200,body:{received:true,duplicate:true,refund_status:"processed"}};
  if(["pending","processing","processed","failed","needs-attention"].includes(refundStatus)){
   const {error:updateError}=await admin.from("no_cappn_billing_authorizations").update({refund_status:refundStatus,refund_reference:data.refund_reference??auth.refund_reference,updated_at:new Date().toISOString()}).eq("id",auth.id);
   if(updateError)throw updateError;
  }
  if(refundStatus==="processed"){
   if(auth.reusable!==true){
    await admin.from("no_cappn_billing_checkouts").update({status:"authorization_failed",updated_at:new Date().toISOString()}).eq("reference",auth.checkout_reference);
    await admin.from("no_cappn_billing_authorizations").update({subscription_status:"failed",updated_at:new Date().toISOString()}).eq("id",auth.id);
    return {status:200,body:{received:true,no_cappn_authorization:"not_reusable_refunded"}};
   }
   await admin.from("no_cappn_billing_checkouts").update({status:"refund_processed",updated_at:new Date().toISOString()}).eq("reference",auth.checkout_reference);
   return await activateNoCappnTrial(auth.checkout_reference,admin);
  }
  if(refundStatus==="failed"||refundStatus==="needs-attention"){
   await admin.from("no_cappn_billing_checkouts").update({status:"refund_failed",updated_at:new Date().toISOString()}).eq("reference",auth.checkout_reference);
   await admin.from("no_cappn_billing_authorizations").update({subscription_status:"failed",updated_at:new Date().toISOString()}).eq("id",auth.id);
  }
  return {status:200,body:{received:true,no_cappn_refund_status:refundStatus}};
 }
 return {status:200,body:{received:true,ignored:true}};
}
async function activateNoCappnTrial(checkoutReference:string,admin:any){
 const {data:launchGate,error:launchGateError}=await admin.from("no_cappn_launch_readiness")
  .select("status,trial_activation_enabled").eq("id",true).maybeSingle();
 if(launchGateError)throw launchGateError;
 if(launchGate?.status!=="verified"||launchGate?.trial_activation_enabled!==true){
  // Card verification and its refund are complete; leave the trial pending for the
  // operator-led onboarding gate. A later Paystack webhook replay can activate it.
  return {status:200,body:{received:true,no_cappn_trial:"awaiting_manual_onboarding",message:"Card authorization is verified and refunded. Trial activation awaits the approved manual onboarding sequence."}};
 }
 const {data:checkout,error:checkoutError}=await admin.from("no_cappn_billing_checkouts").select("reference,email,paystack_plan_code,status").eq("reference",checkoutReference).maybeSingle();
 if(checkoutError)throw checkoutError;if(!checkout)throw new Error("no_cappn_checkout_missing");
 const {data:auth,error:authError}=await admin.from("no_cappn_billing_authorizations").select("*").eq("checkout_reference",checkoutReference).maybeSingle();
 if(authError)throw authError;if(!auth||auth.reusable!==true||auth.refund_status!=="processed")throw new Error("no_cappn_refund_not_verified");
 if(auth.subscription_code){
  const trialStartedAt=String(auth.trial_started_at??""),firstChargeAt=String(auth.first_charge_at??"");
  if(!trialStartedAt||!firstChargeAt)throw new Error("no_cappn_trial_timestamps_missing");
  const {data:agencyId,error:activationError}=await admin.rpc("no_cappn_activate_paid_trial",{p_checkout_reference:checkoutReference,p_subscription_code:auth.subscription_code,p_trial_started_at:trialStartedAt,p_first_charge_at:firstChargeAt});
  if(activationError)throw activationError;
  return {status:200,body:{received:true,no_cappn_trial:"activated",agency_id:agencyId,first_charge_at:firstChargeAt}};
 }
 const trialStart=new Date(),firstCharge=new Date(trialStart.getTime()+7*24*60*60*1000);
 const trialStartedAt=trialStart.toISOString(),firstChargeAt=firstCharge.toISOString();
 const {data:claim,error:claimError}=await admin.from("no_cappn_billing_authorizations").update({subscription_status:"creating",trial_started_at:trialStartedAt,trial_ends_at:firstChargeAt,first_charge_at:firstChargeAt,updated_at:new Date().toISOString()})
  .eq("id",auth.id).eq("subscription_status","pending").is("subscription_code",null).select("id").maybeSingle();
 if(claimError)throw claimError;
 if(!claim)return {status:200,body:{received:true,no_cappn_trial:"subscription_creation_in_progress"}};
 try{
  const authorizationCode=await agencyDecryptAuthorization(auth.authorization_ciphertext,auth.authorization_iv,admin);
  const subscription=await agencyPaystack("/subscription","POST",{customer:checkout.email,plan:checkout.paystack_plan_code,authorization:authorizationCode,start_date:firstChargeAt});
  const subscriptionCode=String(subscription?.subscription_code??"");if(!subscriptionCode)throw new Error("no_cappn_subscription_code_missing");
  const emailToken=String(subscription?.email_token??"");
  const encryptedEmailToken=emailToken?await agencyEncryptAuthorization(emailToken,admin):null;
  const authPatch:any={subscription_code:subscriptionCode,updated_at:new Date().toISOString()};
  if(encryptedEmailToken){authPatch.paystack_email_token_ciphertext=encryptedEmailToken.authorization_ciphertext;authPatch.paystack_email_token_iv=encryptedEmailToken.authorization_iv;}
  const {error:saveError}=await admin.from("no_cappn_billing_authorizations").update(authPatch).eq("id",auth.id);
  if(saveError)throw saveError;
  const {data:agencyId,error:activationError}=await admin.rpc("no_cappn_activate_paid_trial",{p_checkout_reference:checkoutReference,p_subscription_code:subscriptionCode,p_trial_started_at:trialStartedAt,p_first_charge_at:firstChargeAt});
  if(activationError)throw activationError;
  return {status:200,body:{received:true,no_cappn_trial:"activated",agency_id:agencyId,first_charge_at:firstChargeAt}};
 }catch(error){
  await admin.from("no_cappn_billing_authorizations").update({subscription_status:"pending",updated_at:new Date().toISOString()}).eq("id",auth.id).is("subscription_code",null);
  throw error;
 }
}

Deno.serve(async(req)=>{
if(req.method==="OPTIONS")return new Response(null,{status:204});
if(req.method==="GET"){
 try{
  const secret=Deno.env.get("PAYSTACK_SECRET_KEY")??"";
  const base=Deno.env.get("SUPABASE_URL")??"";
  const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
  const healthAdmin=createClient(base,serviceKey,{auth:{persistSession:false}});
  const [{data:encryptionKey,error:encryptionError},{error:databaseError}]=await Promise.all([
   healthAdmin.rpc("chatb2k_get_runtime_secret",{p_name:"PAYSTACK_AUTH_ENCRYPTION_KEY"}),
   healthAdmin.from("elite_paystack_authorizations").select("id").limit(1)
  ]);
  let paystackApiReachable=false;
  if(secret.startsWith("sk_live_")){
   const response=await fetch("https://api.paystack.co/bank?country=nigeria&perPage=1",{headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(12000)});
   const payload=await response.json().catch(()=>null);
   paystackApiReachable=response.ok&&payload?.status===true;
  }
  const checks={live_key_configured:secret.startsWith("sk_live_"),paystack_api_reachable:paystackApiReachable,
   encryption_key_configured:!encryptionError&&typeof encryptionKey==="string"&&/^[0-9a-f]{64}$/i.test(encryptionKey),
   database_connected:!databaseError};
  const ok=Object.values(checks).every(Boolean);
  return json({ok,service:"paystack-webhook",checks,checked_at:new Date().toISOString()},ok?200:503);
 }catch(error){return json({ok:false,service:"paystack-webhook",error:"health_check_failed",checked_at:new Date().toISOString()},503);}
}
if(req.method!=="POST")return json({error:"Method not allowed"},405);
if(req.headers.has("x-tiktok-purchase-cron-secret")){
 try{
  const retryAdmin=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:expectedSecret,error:secretError}=await retryAdmin.rpc("chatb2k_get_runtime_secret",{p_name:"tiktok_purchase_cron_secret"});
  const suppliedSecret=req.headers.get("x-tiktok-purchase-cron-secret")??"";
  if(secretError||typeof expectedSecret!=="string"||!expectedSecret||!constantTimeEqual(suppliedSecret,expectedSecret))return json({error:"Unauthorized"},401);
  const token=Deno.env.get("TIKTOK_EVENTS_API_ACCESS_TOKEN")??Deno.env.get("TIKTOK_EVENTS_API_TOKEN")??"";
  const {data:vaultPixelId,error:pixelError}=await retryAdmin.rpc("chatb2k_get_runtime_secret",{p_name:"TIKTOK_PIXEL_ID"});
  const pixelId=Deno.env.get("TIKTOK_PIXEL_ID")??String(vaultPixelId??"");
  if(pixelError||!token||!pixelId)return json({error:"TikTok Events API configuration missing",token_configured:Boolean(token),pixel_configured:Boolean(pixelId)},503);
  const {data:jobs,error:claimError}=await retryAdmin.rpc("claim_tiktok_purchase_jobs",{p_limit:10});
  if(claimError){console.error("TikTok Purchase queue claim failed",{message:claimError.message});return json({error:"Queue claim failed"},500);}
  let accepted=0,retried=0,exhausted=0;
  for(const job of jobs??[]){
   try{
    let payload:any=job.payload;
    if(typeof payload==="string")payload=JSON.parse(payload);
    if(!payload||typeof payload!=="object"||!Array.isArray(payload.data)||payload.data.length!==1||payload.data[0]?.event!=="Purchase")throw new Error("invalid_purchase_payload");
    payload.event_source="web";
    payload.event_source_id=pixelId;
    payload.data[0].event_id=`paystack:${String(job.paystack_reference)}`;
    const response=await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/",{
     method:"POST",headers:{"Content-Type":"application/json","Access-Token":token},
     body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)
    });
    const responseText=await response.text();let result:any=null;try{result=JSON.parse(responseText)}catch{}
    if(!response.ok||!result||result.code!==0){
     const reason=`tiktok_http_${response.status}_code_${String(result?.code??"unknown")}`;
     const terminal=Number(job.attempts??0)>=5;
     const {error:updateError}=await retryAdmin.from("payment_event_queue").update({
      status:terminal?"failed":"pending",last_error:reason,processed_at:new Date().toISOString()
     }).eq("id",job.id);
     if(updateError)throw updateError;
     if(terminal)exhausted++;else retried++;
     console.warn("TikTok Purchase delivery rejected",{reference:job.paystack_reference,attempt:job.attempts,reason});
     continue;
    }
    const {error:completeError}=await retryAdmin.from("payment_event_queue").update({
     status:"completed",last_error:null,processed_at:new Date().toISOString()
    }).eq("id",job.id);
    if(completeError)throw completeError;
    accepted++;
    console.info("TikTok Purchase retry accepted",{reference:job.paystack_reference,eventId:payload.data[0].event_id,requestId:result.request_id??null});
   }catch(error){
    const terminal=Number(job.attempts??0)>=5;
    const reason=error instanceof Error?error.message.slice(0,240):"unknown_worker_error";
    const {error:updateError}=await retryAdmin.from("payment_event_queue").update({
     status:terminal?"failed":"pending",last_error:reason,processed_at:new Date().toISOString()
    }).eq("id",job.id);
    if(updateError)console.error("TikTok Purchase retry state update failed",{reference:job.paystack_reference,message:updateError.message});
    if(terminal)exhausted++;else retried++;
    console.error("TikTok Purchase retry attempt failed",{reference:job.paystack_reference,attempt:job.attempts,reason});
   }
  }
  return json({processed:(jobs??[]).length,accepted,rescheduled:retried,exhausted});
 }catch(error){
  console.error("TikTok Purchase retry route failed",error);
  return json({error:"TikTok Purchase retry route failed"},500);
 }
}
const bodyText=await req.text();try{const signature=req.headers.get("x-paystack-signature")??"";const secret=Deno.env.get("PAYSTACK_SECRET_KEY")??"";if(!secret||!secret.startsWith("sk_live_"))return json({error:"Production Paystack live secret is required"},500);const expected=await hmacSha512(bodyText,secret);if(!constantTimeEqual(signature,expected))return json({error:"Invalid signature"},401);const event=JSON.parse(bodyText);
const eliteAdmin=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"",{auth:{persistSession:false}});
const eliteData=event?.data??{};
 if(((event.event==="charge.success"||event.event==="charge.failed")&&eliteData?.metadata?.checkout_channel==="no_cappn_card_auth")||(typeof event.event==="string"&&event.event.startsWith("refund."))){
  const noCappnResult:any=await handleNoCappnAuthorizationEvent(event,eliteAdmin);
  if(noCappnResult.body?.ignored!==true)return json(noCappnResult.body,noCappnResult.status);
 }

const eliteSubscriptionCode=String(eliteData?.subscription_code??eliteData?.subscription?.subscription_code??"").trim();
const elitePlanCode=String(eliteData?.plan?.plan_code||(typeof eliteData?.plan==="string"?eliteData.plan:"")||eliteData?.plan_code||eliteData?.subscription?.plan?.plan_code||"").trim();
const eliteEmail=String(eliteData?.customer?.email??eliteData?.email??eliteData?.subscription?.customer?.email??"").trim().toLowerCase();

const noCappnSubscriptionCode=String(eliteData?.subscription_code??eliteData?.subscription?.subscription_code??"").trim();
if(["subscription.disable","subscription.not_renew","invoice.payment_failed"].includes(String(event.event))&&noCappnSubscriptionCode){
 const {data:ncSub,error:ncSubError}=await eliteAdmin.from("no_cappn_agency_subscriptions").select("id,agency_id,checkout_reference,status").eq("paystack_subscription_code",noCappnSubscriptionCode).maybeSingle();
 if(ncSubError)throw ncSubError;
 if(ncSub){
  const status=event.event==="subscription.disable"?"cancelled":event.event==="subscription.not_renew"?"non_renewing":"past_due";
  const now=new Date().toISOString(),patch:any={status,updated_at:now};if(status==="cancelled")patch.cancelled_at=now;
  const {error:updateError}=await eliteAdmin.from("no_cappn_agency_subscriptions").update(patch).eq("id",ncSub.id);
  if(updateError)throw updateError;
  const {error:checkoutError}=await eliteAdmin.from("no_cappn_billing_checkouts").update({status,updated_at:now}).eq("reference",ncSub.checkout_reference);
  if(checkoutError)throw checkoutError;
  if(status==="cancelled"||status==="past_due"){
   const {error:membershipError}=await eliteAdmin.from("no_cappn_agency_memberships").update({status:"suspended"}).eq("agency_id",ncSub.agency_id);
   if(membershipError)throw membershipError;
   const {error:agencyError}=await eliteAdmin.from("no_cappn_agencies").update({status:"suspended",updated_at:now}).eq("id",ncSub.agency_id);
   if(agencyError)throw agencyError;
  }
  return json({received:true,no_cappn_subscription_status:status});
 }
}
if(event.event==="charge.success"&&noCappnSubscriptionCode){
 const {data:ncSub,error:ncSubError}=await eliteAdmin.from("no_cappn_agency_subscriptions").select("id,agency_id,checkout_reference,user_id,customer_email,amount_ngn,usd_monthly,fx_rate").eq("paystack_subscription_code",noCappnSubscriptionCode).maybeSingle();
 if(ncSubError)throw ncSubError;
 if(ncSub){
  const amount=Number(eliteData.amount),expected=Number(ncSub.amount_ngn)*100;
  if(eliteData.status!=="success"||eliteData.currency!=="NGN"||amount!==expected||String(eliteData.customer?.email??"").trim().toLowerCase()!==ncSub.customer_email)
   return json({error:"No Cappn recurring payment verification mismatch"},422);
  const now=eliteData.paid_at??new Date().toISOString(),updatedAt=new Date().toISOString();
  const gatewayFeeKobo=Math.max(0,Number(eliteData.fees??0)),netKobo=Math.max(0,amount-gatewayFeeKobo);
  const {error:paymentError}=await eliteAdmin.from("payments").upsert({
   user_id:ncSub.user_id,amount:amount/100,currency:"NGN",status:"success",
   plan_type:"No Cappn Agency Starter subscription",paystack_ref:String(eliteData.reference),
   rsid:ncSub.checkout_reference,customer_email:ncSub.customer_email,
   product_sku:"NO-CAPPN-AGENCY-STARTER",funnel_origin:"no_cappn_agency",
   gross_amount:amount,gateway_fee:gatewayFeeKobo,net_amount:netKobo,
   settlement_status:"pending",reconciled:true,reconciled_at:updatedAt,paid_at:now,
   gateway_response:eliteData.gateway_response??null,
   metadata:{checkout_reference:ncSub.checkout_reference,paystack_subscription_code:noCappnSubscriptionCode,
    usd_monthly:ncSub.usd_monthly,fx_rate:ncSub.fx_rate,renewal:true}
  },{onConflict:"paystack_ref"});
  if(paymentError)throw paymentError;
  const {error:subUpdateError}=await eliteAdmin.from("no_cappn_agency_subscriptions").update({status:"active",last_payment_at:now,updated_at:updatedAt}).eq("id",ncSub.id);
  if(subUpdateError)throw subUpdateError;
  const {error:checkoutUpdateError}=await eliteAdmin.from("no_cappn_billing_checkouts").update({status:"active",updated_at:updatedAt}).eq("reference",ncSub.checkout_reference);
  if(checkoutUpdateError)throw checkoutUpdateError;
  const {error:membershipError}=await eliteAdmin.from("no_cappn_agency_memberships").update({status:"active"}).eq("agency_id",ncSub.agency_id);
  if(membershipError)throw membershipError;
  const {error:agencyError}=await eliteAdmin.from("no_cappn_agencies").update({status:"active",updated_at:updatedAt}).eq("id",ncSub.agency_id);
  if(agencyError)throw agencyError;
  return json({received:true,no_cappn_renewal:"recorded"});
 }
}

if(((event.event==="charge.success"||event.event==="charge.failed")&&eliteData?.metadata?.checkout_channel==="elite_agency_card_auth")||(typeof event.event==="string"&&event.event.startsWith("refund."))){
 const agencyResult=await handleAgencyAuthorizationEvent(event,eliteAdmin);
 if(typeof event.event==="string"&&event.event.startsWith("refund.")&&agencyResult.body?.ignored===true){
  const transactionReference=String(eliteData?.transaction?.reference??eliteData?.transaction_reference??"").trim();
  if(!transactionReference)return json({received:true,ignored:true,reason:"refund_transaction_reference_missing"});
  const refundStatus=String(eliteData?.status??event.event.slice("refund.".length)).toLowerCase();
  const providerEventId=String(eliteData?.id??eliteData?.refund_reference??await sha256(JSON.stringify(event)));
  const amountKobo=Number(eliteData?.deducted_amount??eliteData?.amount??0);
  const originalAmountKobo=Number(eliteData?.transaction?.amount??0);
  const fullyDeducted=eliteData?.fully_deducted===true||(originalAmountKobo>0&&amountKobo>=originalAmountKobo);
  const {data:refundResult,error:refundError}=await eliteAdmin.rpc("chatb2k_record_affiliate_refund",{
   p_transaction_reference:transactionReference,
   p_provider_event_id:providerEventId,
   p_event_type:String(event.event),
   p_refund_reference:String(eliteData?.refund_reference??eliteData?.id??""),
   p_refund_status:refundStatus,
   p_amount_kobo:Number.isFinite(amountKobo)?amountKobo:0,
   p_original_amount_kobo:Number.isFinite(originalAmountKobo)?originalAmountKobo:0,
   p_fully_deducted:fullyDeducted
  });
  if(refundError)throw refundError;
  return json(refundResult??{received:true,refund_status:refundStatus});
 }
 return json(agencyResult.body,agencyResult.status);
}
const syncEliteRequest=async(userId:string|null,offerSlug:string,status:string,reference:string)=>{
 if(!userId||!offerSlug)return;
 const now=new Date().toISOString();
 const entitlementStatus=status==="non_renewing"?"active":status;
 const patch:Record<string,unknown>={subscription_status:entitlementStatus,subscription_plan:offerSlug,billing_reference:reference,updated_at:now};
 if(entitlementStatus==="active")patch.status="in_progress";
 const {error}=await eliteAdmin.from("elite_media_requests").update(patch).eq("user_id",userId).eq("intent",`elite-${offerSlug}`).in("status",["pending","approved","in_progress"]);
 if(error)throw error;
};
if(typeof event.event==="string"&&event.event.startsWith("charge.dispute.")){
 const transactionReference=String(eliteData?.transaction_reference??eliteData?.merchant_transaction_reference??eliteData?.transaction?.reference??eliteData?.reference??"").trim();
 if(!transactionReference)return json({received:true,ignored:true,reason:"dispute_transaction_reference_missing"});
 const providerEventId=String(eliteData?.id??await sha256(JSON.stringify(event)));
 const {data:disputeResult,error:disputeError}=await eliteAdmin.rpc("chatb2k_record_affiliate_dispute",{
  p_transaction_reference:transactionReference,
  p_provider_event_id:providerEventId,
  p_event_type:String(event.event),
  p_dispute_status:String(eliteData?.status??event.event),
  p_resolution:String(eliteData?.resolution??""),
  p_refund_amount_kobo:Number(eliteData?.refund_amount??0)
 });
 if(disputeError)throw disputeError;
 return json(disputeResult??{received:true});
}
if(event.event==="subscription.create"){
 if(eliteSubscriptionCode&&elitePlanCode&&eliteEmail){
  let checkoutReference=String(eliteData?.reference??eliteData?.metadata?.checkout_reference??"").trim();
  const eventRsid=String(eliteData?.metadata?.rsid??"").trim();
  if(!checkoutReference&&eventRsid){
   const {data:s,error}=await eliteAdmin.from("resoflex_subscribers").select("reference").eq("rsid",eventRsid).maybeSingle();
   if(error)throw error;
   checkoutReference=String(s?.reference??"");
  }
  let c:any=null;
  if(checkoutReference){
   const {data,error}=await eliteAdmin.from("elite_media_checkouts").select("reference,metadata,auth_user_id,offer_slug,status").eq("reference",checkoutReference).eq("email",eliteEmail).eq("paystack_plan_code",elitePlanCode).maybeSingle();
   if(error)throw error;
   c=data;
  }else{
   const recentCutoff=new Date(Date.now()-72*60*60*1000).toISOString();
   const {data:candidates,error}=await eliteAdmin.from("elite_media_checkouts").select("reference,metadata,auth_user_id,offer_slug,status").eq("email",eliteEmail).eq("paystack_plan_code",elitePlanCode).in("status",["pending","paid","active","trialing"]).gte("created_at",recentCutoff).order("created_at",{ascending:false}).limit(2);
   if(error)throw error;
   if(candidates?.length===1)c=candidates[0];
   else if((candidates?.length??0)>1)console.warn("Paystack subscription.create not linked: multiple matching Elite checkouts", {planCode:elitePlanCode,email:eliteEmail});
  }
  if(c){
   const alreadyCharged=["paid","active"].includes(String(c.status));
   const isTrialing=String(c.status)==="trialing";
   const subscriptionStatus=alreadyCharged?"active":isTrialing?"trialing":"pending";
   const checkoutStatus=alreadyCharged?"active":isTrialing?"trialing":"pending";
   const now=new Date().toISOString();
   const meta={...(c.metadata??{}),paystack_subscription_code:eliteSubscriptionCode,subscription_status:subscriptionStatus};
   const {error:e}=await eliteAdmin.from("elite_media_checkouts").update({paystack_subscription_code:eliteSubscriptionCode,status:checkoutStatus,metadata:meta,updated_at:now}).eq("reference",c.reference);
   if(e)throw e;
   const {data:s,error:subscriberLookupError}=await eliteAdmin.from("resoflex_subscribers").select("metadata,user_id").eq("reference",c.reference).maybeSingle();
   if(subscriberLookupError)throw subscriberLookupError;
   if(s){
    const {error:subscriberUpdateError}=await eliteAdmin.from("resoflex_subscribers").update({metadata:{...(s.metadata??{}),paystack_subscription_code:eliteSubscriptionCode,subscription_status:subscriptionStatus},updated_at:now}).eq("reference",c.reference);
    if(subscriberUpdateError)throw subscriberUpdateError;
   }
   if(alreadyCharged)await syncEliteRequest(c.auth_user_id??s?.user_id??null,c.offer_slug,"active",c.reference);
  }
 }
 return json({received:true,elite_subscription:"processed"});
}
if(event.event==="subscription.disable"||event.event==="subscription.not_renew"||event.event==="invoice.payment_failed"){
 const status=event.event==="subscription.disable"?"cancelled":event.event==="subscription.not_renew"?"non_renewing":"past_due";
 if(eliteSubscriptionCode){const {data:c,error}=await eliteAdmin.from("elite_media_checkouts").select("reference,metadata,auth_user_id,offer_slug").eq("paystack_subscription_code",eliteSubscriptionCode).maybeSingle();if(error)throw error;if(c){const now=new Date().toISOString();const {error:updateError}=await eliteAdmin.from("elite_media_checkouts").update({status,metadata:{...(c.metadata??{}),subscription_status:status},updated_at:now}).eq("reference",c.reference);if(updateError)throw updateError;const {data:s,error:subscriberLookupError}=await eliteAdmin.from("resoflex_subscribers").select("user_id").eq("reference",c.reference).maybeSingle();if(subscriberLookupError)throw subscriberLookupError;await syncEliteRequest(c.auth_user_id??s?.user_id??null,c.offer_slug,status,c.reference);}}
 return json({received:true,elite_subscription_status:status});
}
if(event.event==="charge.success"&&typeof eliteData?.reference==="string"){
 const {data:initial}=await eliteAdmin.from("resoflex_subscribers").select("reference").eq("reference",eliteData.reference).maybeSingle();
 if(!initial){
  let {data:c,error}=eliteSubscriptionCode?await eliteAdmin.from("elite_media_checkouts").select("reference,email,amount_ngn,offer_name,offer_slug,metadata,status,auth_user_id").eq("paystack_subscription_code",eliteSubscriptionCode).maybeSingle():{data:null,error:null};
  if(error)throw error;
  if(!c&&elitePlanCode&&eliteEmail){const q=await eliteAdmin.from("elite_media_checkouts").select("reference,email,amount_ngn,offer_name,offer_slug,metadata,status,auth_user_id").eq("paystack_plan_code",elitePlanCode).eq("email",eliteEmail).in("status",["active","paid","trialing"]).limit(2);if(q.error)throw q.error;if(q.data?.length===1)c=q.data[0];else if((q.data?.length??0)>1)return json({error:"Ambiguous Elite subscription payment mapping; manual reconciliation required"},409);}
  if(c){const amount=Number(eliteData.amount),expected=Number(c.amount_ngn)*100;if(eliteData.status!=="success"||eliteData.currency!=="NGN"||amount!==expected||String(eliteData.customer?.email??"").trim().toLowerCase()!==c.email)return json({error:"Elite renewal payment verification mismatch"},422);const now=new Date().toISOString();const {data:s}=await eliteAdmin.from("resoflex_subscribers").select("rsid,user_id").eq("reference",c.reference).maybeSingle();const {error:e}=await eliteAdmin.from("payments").upsert({user_id:s?.user_id??null,amount:amount/100,currency:"NGN",status:"success",plan_type:c.offer_name,paystack_ref:String(eliteData.reference),rsid:String(s?.rsid??c.reference),customer_email:c.email,product_sku:"ELITE-"+String(c.offer_slug).toUpperCase(),funnel_origin:"elite_media",gross_amount:amount,gateway_fee:Math.max(0,Number(eliteData.fees??0)),net_amount:Math.max(0,amount-Number(eliteData.fees??0)),settlement_status:"pending",reconciled:false,paid_at:eliteData.paid_at??now,metadata:{...(c.metadata??{}),renewal:true,paystack_subscription_code:eliteSubscriptionCode||c.metadata?.paystack_subscription_code}},{onConflict:"paystack_ref"});if(e)throw e;await eliteAdmin.from("elite_media_checkouts").update({status:"active",paid_at:eliteData.paid_at??now,updated_at:now}).eq("reference",c.reference);await syncEliteRequest(c.auth_user_id??s?.user_id??null,c.offer_slug,"active",c.reference);return json({received:true,elite_renewal:"recorded"});}
 }
}const reference=typeof event?.data?.reference==="string"?event.data.reference.trim():null;if(!reference)return json({received:true});const admin=createClient(Deno.env.get("SUPABASE_URL")??"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"");const eventType=String(event.event??"unknown");const{data:processing,error:processingLookupError}=await admin.from("payment_event_processing").select("id,status,attempt_count").eq("paystack_ref",reference).eq("event_key",eventType).maybeSingle();if(processingLookupError)throw processingLookupError;if(processing?.status==="completed")return json({received:true,duplicate:true});let processingId:string;if(processing){processingId=processing.id;const{error}=await admin.from("payment_event_processing").update({status:"processing",attempt_count:Number(processing.attempt_count??0)+1,last_error:null,updated_at:new Date().toISOString()}).eq("id",processingId);if(error)throw error;}else{const{data:createdProcessing,error:processingInsertError}=await admin.from("payment_event_processing").insert({paystack_ref:reference,event_key:eventType,event_type:eventType,status:"processing",attempt_count:1,updated_at:new Date().toISOString()}).select("id").single();if(processingInsertError){if(processingInsertError.code!=="23505")throw processingInsertError;const{data:raceRow,error:raceError}=await admin.from("payment_event_processing").select("id,status,attempt_count").eq("paystack_ref",reference).eq("event_key",eventType).single();if(raceError)throw raceError;if(raceRow.status==="completed")return json({received:true,duplicate:true});processingId=raceRow.id;const{error}=await admin.from("payment_event_processing").update({status:"processing",attempt_count:Number(raceRow.attempt_count??0)+1,last_error:null,updated_at:new Date().toISOString()}).eq("id",processingId);if(error)throw error;}else processingId=createdProcessing.id;}const{data:existingEvent,error:eventLookupError}=await admin.from("payment_events").select("id").eq("paystack_ref",reference).eq("event",eventType).maybeSingle();if(eventLookupError)throw eventLookupError;if(!existingEvent){const{error:eventInsertError}=await admin.from("payment_events").insert({paystack_ref:reference,event:eventType,payload:event,processed:false,signature_verified:true,source:"paystack"});if(eventInsertError)throw eventInsertError;}if(event.event==="charge.success"){const data=event.data??{},metadata=data.metadata??{};const isResoFitCheckout=metadata.checkout_channel==="paystack_direct"||typeof metadata.sku==="string";if(!isResoFitCheckout){const{error:ignoredCompleteError}=await admin.from("payment_event_processing").update({status:"completed",processed_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:null}).eq("id",processingId);if(ignoredCompleteError)throw ignoredCompleteError;return json({received:true,ignored:true});}const{subscriber,error:subscriberError}=await (async()=>{const r=await admin.from("resoflex_subscribers").select("id,rsid,email,product_id,product_name,amount_paid,payment_status,user_id,metadata").eq("reference",reference).maybeSingle();return{subscriber:r.data,error:r.error}})();if(subscriberError)throw subscriberError;if(!subscriber)return json({error:"Order context not found; retry required"},500);const expectedKobo=Math.round(Number(subscriber.amount_paid)*100),receivedKobo=Number(data.amount),customerEmail=String(data.customer?.email??"").trim().toLowerCase(),emailMatches=!customerEmail||customerEmail===String(subscriber.email).trim().toLowerCase();if(data.status!=="success"||data.currency!=="NGN"||!Number.isFinite(receivedKobo)||receivedKobo!==expectedKobo||!emailMatches)return json({error:"Payment verification mismatch; retry required"},422);const paidAt=data.paid_at??new Date().toISOString(),email=customerEmail||subscriber.email,now=new Date().toISOString(),gatewayFeeKobo=Math.max(0,Number(data.fees??0)),netKobo=Math.max(0,receivedKobo-gatewayFeeKobo);const{subscriberUpdateError}=await (async()=>({subscriberUpdateError:(await admin.from("resoflex_subscribers").update({payment_status:"success",updated_at:now}).eq("id",subscriber.id).neq("payment_status","success")).error}))();if(subscriberUpdateError)throw subscriberUpdateError;const{error:paymentError}=await admin.from("payments").upsert({user_id:subscriber.user_id??null,amount:receivedKobo/100,currency:"NGN",status:"success",plan_type:subscriber.product_name,paystack_ref:reference,rsid:subscriber.rsid,customer_email:email,product_sku:subscriber.product_id,funnel_origin:metadata.funnel_origin??"resoflex_shop",gross_amount:receivedKobo,gateway_fee:gatewayFeeKobo,net_amount:netKobo,paid_at:paidAt,gateway_response:data.gateway_response??null,reconciled:true,reconciled_at:now,settlement_status:"pending",metadata:{...metadata,ledger_units:{amount:"NGN",gross_amount:"kobo",gateway_fee:"kobo",net_amount:"kobo"}}},{onConflict:"paystack_ref"});if(paymentError)throw paymentError;
if(metadata.checkout_channel==="elite_media_paystack"){
 const {data:eliteCheckout,error:eliteCheckoutLookupError}=await admin.from("elite_media_checkouts").select("auth_user_id,offer_slug,status,metadata,paystack_subscription_code").eq("reference",reference).maybeSingle();
 if(eliteCheckoutLookupError)throw eliteCheckoutLookupError;
 const subscriptionCode=eliteSubscriptionCode||eliteCheckout?.paystack_subscription_code||eliteCheckout?.metadata?.paystack_subscription_code||null;
 const checkoutStatus=subscriptionCode?"active":"paid";
 const checkoutMetadata={...(eliteCheckout?.metadata??{}),...(subscriptionCode?{paystack_subscription_code:subscriptionCode,subscription_status:"active"}:{})};
 const checkoutPatch:Record<string,unknown>={status:checkoutStatus,paid_at:paidAt,updated_at:now,metadata:checkoutMetadata};
 if(subscriptionCode)checkoutPatch.paystack_subscription_code=subscriptionCode;
 const {error:eliteCheckoutUpdateError}=await admin.from("elite_media_checkouts").update(checkoutPatch).eq("reference",reference).neq("status","cancelled");
 if(eliteCheckoutUpdateError)throw eliteCheckoutUpdateError;
 if(subscriptionCode){
  const {error:subscriberMetadataError}=await admin.from("resoflex_subscribers").update({metadata:{...(subscriber.metadata??{}),paystack_subscription_code:subscriptionCode,subscription_status:"active"},updated_at:now}).eq("id",subscriber.id);
  if(subscriberMetadataError)throw subscriberMetadataError;
 }
 if(eliteCheckout && eliteCheckout.status!=="cancelled" && ["paid","active"].includes(checkoutStatus))await syncEliteRequest(eliteCheckout.auth_user_id??subscriber.user_id??null,eliteCheckout.offer_slug,"active",reference);
}
const{error:revenueError}=await admin.from("revenue_events").upsert({payment_reference:reference,amount:receivedKobo/100,currency:"NGN",email,product_slug:subscriber.product_id,rsid:subscriber.rsid,status:"success",campaign:metadata.utm_campaign??metadata.campaign??null,utm:{source:metadata.utm_source??null,medium:metadata.utm_medium??null,campaign:metadata.utm_campaign??null,term:metadata.utm_term??null,content:metadata.utm_content??null}},{onConflict:"payment_reference"});if(revenueError)throw revenueError;
// Close the existing attribution chain on verified Paystack success.
const attributionFilter=admin.from("campaign_attribution").update({
  order_id:reference,
  revenue_ngn:receivedKobo/100,
  contribution_margin_ngn:metadata.gross_margin_ngn??null
}).eq("checkout_id",reference);
const {error:attributionUpdateError}=await attributionFilter;
if(attributionUpdateError)throw attributionUpdateError;
const {data:existingConversion,error:conversionLookupError}=await admin.from("conversion_events")
  .select("id").eq("event_name","purchase").eq("order_id",reference).maybeSingle();
if(conversionLookupError)throw conversionLookupError;
if(!existingConversion){
  const {error:conversionError}=await admin.from("conversion_events").insert({
    event_name:"purchase",
    session_id:typeof metadata.session_id==="string"?metadata.session_id:null,
    anonymous_id:null,
    user_id:subscriber.user_id??null,
    recommendation_id:null,
    product_id:subscriber.product_id,
    checkout_id:reference,
    order_id:reference,
    value_ngn:receivedKobo/100,
    metadata:{rsid:subscriber.rsid,utm:{source:metadata.utm_source??null,medium:metadata.utm_medium??null,campaign:metadata.utm_campaign??null,term:metadata.utm_term??null,content:metadata.utm_content??null},funnel_origin:metadata.funnel_origin??"resoflex_shop"},
    occurred_at:paidAt
  });
  if(conversionError)throw conversionError;
}const{error:eventLedgerError}=await admin.from("resofit_events").upsert({event_name:"payment.succeeded",contract_version:"1.0",occurred_at:paidAt,source_system:"paystack-webhook",adapter:"paystack",idempotency_key:`paystack:payment.succeeded:${reference}`,correlation_id:subscriber.rsid??reference,rsid:subscriber.rsid??null,funnel_origin:metadata.funnel_origin??"resoflex_shop",utm:{source:metadata.utm_source??null,medium:metadata.utm_medium??null,campaign:metadata.utm_campaign??null,term:metadata.utm_term??null,content:metadata.utm_content??null},payload:{payment_reference:reference,amount:receivedKobo/100,currency:data.currency,product_sku:subscriber.product_id,product_name:subscriber.product_name,customer_email:email,gateway_response:data.gateway_response??null}},{onConflict:"idempotency_key"});if(eventLedgerError)throw eventLedgerError;if(metadata.upsell===true&&typeof metadata.productId==="string"){const{data:upsellSubscriber,error:upsellLookupError}=await admin.from("resoflex_subscribers").select("id").eq("rsid",metadata.rsid??"").maybeSingle();if(upsellLookupError)throw upsellLookupError;if(upsellSubscriber){const{error:upsellError}=await admin.from("resoflex_upsells").update({payment_status:"success",amount_paid:receivedKobo,paystack_ref:reference}).eq("subscriber_id",upsellSubscriber.id).eq("product_id",metadata.productId).neq("payment_status","success");if(upsellError)throw upsellError;}}const marketingConsent=metadata.marketing_consent===true;
const {data:pixelIdFromVault}=await admin.rpc("chatb2k_get_runtime_secret",{p_name:"TIKTOK_PIXEL_ID"});
const tiktokPixelId=Deno.env.get("TIKTOK_PIXEL_ID")??String(pixelIdFromVault??"");
const tiktokResult=marketingConsent?await sendTikTokPurchase({reference,email,ttclid:typeof metadata.ttclid==="string"?metadata.ttclid:null,amount:receivedKobo/100,currency:String(data.currency??"NGN"),sku:String(subscriber.product_id??""),productName:String(subscriber.product_name??"")},tiktokPixelId):{sent:true,skipped:true,reason:"marketing_consent_not_granted"};
if(marketingConsent&&!tiktokResult.sent){const requestId=`tiktok:purchase:${reference}`;const{error:queueError}=await admin.from("payment_event_queue").upsert({request_id:requestId,event_type:"tiktok_purchase",paystack_reference:reference,payload:"payload" in tiktokResult?tiktokResult.payload:{},status:"pending",attempts:0,last_error:String("reason" in tiktokResult?tiktokResult.reason:"tiktok_delivery_failed")},{onConflict:"request_id",ignoreDuplicates:true});if(queueError){console.error("TikTok retry queue persistence failed",{reference,error:queueError.message});throw queueError;}else console.warn("TikTok Purchase queued for ChatB2K retry",{reference,reason:tiktokResult.reason??"unknown"});}}const{error:processedError}=await admin.from("payment_event_processing").update({status:"completed",processed_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:null}).eq("id",processingId);if(processedError)throw processedError;return json({received:true});}catch(error){console.error("Webhook processing failed",error);return json({error:"Webhook processing failed"},500);}});
