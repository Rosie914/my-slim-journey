import {accountEnvironment,canLinkOnWeb,readProviderAvailability} from "./account-environment.mjs";
// V40.4: identity linking never changes record ownership. Explicit production origin opt-in.
export function classifyIdentities(user){
 if(!user||typeof user.id!=='string'||!Array.isArray(user.identities))return null;
 const providers=new Set(user.identities.filter(x=>x?.user_id===user.id).map(x=>x.provider));
 return {email:providers.has('email'),google:providers.has('google'),apple:providers.has('apple')};
}

export function evaluateLink(user,uid,provider){
 const methods=classifyIdentities(user);
 if(!methods||user.id!==uid)return 'account_changed';
 if(!['google','apple'].includes(provider))return 'invalid_provider';
 if(methods[provider])return 'already_linked';
 if(!user.email_confirmed_at)return 'verify_email';
 return 'ready';
}

export function linkResult(user,pending,now=Date.now()){
 if(!pending||!['google','apple'].includes(pending.provider)||!Number.isFinite(pending.at)||now<pending.at||now-pending.at>15*60*1000)return 'expired';
 if(user?.id!==pending.uid)return 'account_changed';
 return classifyIdentities(user)?.[pending.provider]===true?'linked':'unconfirmed';
}

export async function startIdentityLink({auth,uid,provider,redirectTo,isCurrent,store,now=Date.now}){
 if(!isCurrent())return 'account_changed';
 const {data,error}=await auth.getUser();
 if(error)return 'read_failed';
 if(!isCurrent())return 'account_changed';
 const state=evaluateLink(data?.user,uid,provider);
 if(state!=='ready')return state;
 // Session-storage marker is for UI confirmation only; Supabase authenticates the link.
 store.setItem('msj-identity-pending-v1',JSON.stringify({uid,provider,at:now()}));
 try{
  if(!isCurrent()){store.removeItem('msj-identity-pending-v1');return 'account_changed';}
  const response=await auth.linkIdentity({provider,options:{redirectTo}});
  if(response.error){store.removeItem('msj-identity-pending-v1');return classifyLinkFailure(response.error.code);}
  return 'redirect_started';
 }catch{store.removeItem('msj-identity-pending-v1');return 'link_failed';}
}

export function mountIdentityLinks(root,{db,uid,native,projectUrl,publicKey,productionEnabled=false,isCurrent}){
 if(!root||!root.isConnected||root.querySelector('#msjIdentityLinks'))return;
 const env=accountEnvironment(projectUrl),stageOnly=env==='staging';
 const linkingAllowed=canLinkOnWeb({projectUrl,origin:location.origin,native,productionEnabled});
 const panel=document.createElement('details');panel.id='msjIdentityLinks';panel.className='account-security msj-identity-panel';panel.open=true;
 const summary=document.createElement('summary');summary.textContent='登入方式與帳號連動';panel.append(summary);
 const intro=document.createElement('p');intro.textContent='連動其他登入方式，保留同一份歷史紀錄。';panel.append(intro);
 const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const rows=new Map();let busy=false;let loadSeq=0;let providerStates={google:'unknown',apple:'unknown'};
 for(const [provider,label] of [['email','Email 原始登入'],['google','Google / Gmail'],['apple','Apple 帳號 / iCloud']]){
  const row=document.createElement('div');row.className='msj-identity-row';
  const info=document.createElement('div');info.className='msj-identity-info';const title=document.createElement('strong');title.textContent=label;const state=document.createElement('small');state.textContent='讀取中';info.append(title,state);row.append(info);
  let button=null;if(provider!=='email'){button=document.createElement('button');button.type='button';button.className='msj-identity-action';button.textContent='連動';button.disabled=true;row.append(button);}
  rows.set(provider,{state,button});panel.append(row);
 }
 const help=document.createElement('p');help.textContent=native?'原生版先顯示連動狀態；請在使用同一正式資料庫的網頁版完成連動。':stageOnly?'測試環境：需啟用 Supabase Allow manual linking；Apple 另需完成 Provider 設定。若社群帳號已屬於另一會員，請勿刪除原帳號。':linkingAllowed?'若帳號已屬於其他會員，不會自動合併。':'目前僅顯示登入方式；正式連動須完成驗收後開放。';
 const retry=document.createElement('button');retry.type='button';retry.textContent='重新檢查登入設定';panel.append(status,help,retry);
 if(!linkingAllowed&&!native&&env==='production'){const a=document.createElement('a');a.href='https://my-slim-journey-git-qa-production-member-v403-nora-tseng.vercel.app/';a.textContent='開啟正式會員連動網址';panel.append(a);}
 if(native&&env==='production'){const a=document.createElement('a');a.href='https://my-slim-journey-git-qa-production-member-v403-nora-tseng.vercel.app/';a.textContent='前往網頁會員連動';panel.append(a);}
 const recordButton=document.createElement('button');recordButton.type='button';recordButton.textContent='核對目前帳號的紀錄數';
 const records=document.createElement('p');records.setAttribute('role','status');records.setAttribute('aria-live','polite');
 const environment=document.createElement('p');environment.textContent=stageOnly?'目前是獨立測試資料庫，不包含原本正式帳號的歷史紀錄。':env==='production'?'正式會員資料庫：使用原有會員身分。':'無法辨識目前資料庫，連動已停用。';
 panel.append(environment,recordButton,records);root.append(panel);
 const live=()=>panel.isConnected&&isCurrent();
 recordButton.onclick=async()=>{if(!live()||recordButton.disabled)return;recordButton.disabled=true;records.textContent='核對中…';try{const counts=await countOwnedRecords({db,uid,isCurrent:live});if(!live())return;if(!counts){records.textContent='無法確認目前會員，請重新登入。';return;}records.textContent=[['meals','飲食'],['weight_logs','體重體脂'],['activity_logs','活動'],['goal_stages','目標階段']].map(([k,label])=>label+'：'+(counts[k]===null?'無法讀取':counts[k]+' 筆')).join('｜')+'。僅供核對，不代表其他帳號沒有資料。';}catch{if(live())records.textContent='暫時無法核對紀錄。';}finally{if(live())recordButton.disabled=false;}};
 const msg={redirect_mismatch:'授權回呼網址不符，請由開發者確認 Google Cloud 與 Supabase 設定。',provider_configuration:'登入服務設定尚未完整，請保留原 Email 帳號。',manual_disabled:'尚未開啟手動帳號連動，原有紀錄不受影響。',provider_disabled:'此登入服務尚未設定，請保留原 Email 登入。',cancelled:'已取消授權，未確認任何變更。',account_changed:'目前會員與原帳號不一致。請登出並用原 Email 登入，請勿刪除帳號。',already_linked:'此登入方式已連動。',verify_email:'請先驗證原帳號的 Email。',identity_in_use:'此社群帳號已屬於其他會員。尚未合併或刪除任何紀錄。',link_failed:'連動未完成。請確認 Provider 與手動連動設定，或稍後重試。',read_failed:'暫時無法確認會員，請重新整理。',redirect_started:'正在前往授權頁面…',unconfirmed:'尚未確認連動成功，請重新整理或再次連動。',linked:'已確認連動成功，會員 ID 不變。'};
 let pending=null;try{pending=JSON.parse(sessionStorage.getItem('msj-identity-pending-v1')||'null');}catch{}
 async function load(){
  const seq=++loadSeq;
  const {data,error}=await db.auth.getUser();if(!live()||seq!==loadSeq)return;
  const user=data?.user, methods=classifyIdentities(user);
  if(error||user?.id!==uid||!methods){status.textContent=msg.read_failed;for(const row of rows.values()){row.state.textContent='無法確認';if(row.button)row.button.disabled=true;}return;}
  if(linkingAllowed){const values=await Promise.all(['google','apple'].map(provider=>readProviderAvailability({projectUrl,key:publicKey,provider})));if(!live()||seq!==loadSeq)return;providerStates={google:values[0],apple:values[1]};}
  for(const [provider,row] of rows){if(!row.button){row.state.textContent=methods[provider]?'已連動':'尚未連動';continue;}const ui=linkControl({linked:methods[provider],allowed:linkingAllowed,confirmed:!!user.email_confirmed_at,availability:providerStates[provider],busy});row.state.textContent=ui.label;row.button.textContent=ui.button;row.button.hidden=ui.hidden;row.button.disabled=ui.disabled;}
  if(pending){const result=linkResult(user,pending),failure=result==='unconfirmed'?linkCallbackFailure(location.href):null;const decision=pendingLinkDecision(result,failure);if(decision.message)status.textContent=msg[decision.message]||msg.unconfirmed;if(decision.clear){try{sessionStorage.removeItem('msj-identity-pending-v1');}catch{}pending=null;}}
 }
 for(const [provider,row] of rows){if(!row.button)continue;row.button.onclick=async()=>{
  if(!live()||busy||row.button.disabled||!linkingAllowed)return;
  if(!confirm('確認將此登入方式連動到目前會員？請確定目前帳號包含你原有的紀錄。'))return;
  busy=true;loadSeq++;retry.disabled=true;for(const item of rows.values())if(item.button)item.button.disabled=true;
  let redirecting=false;
  status.textContent='正在確認原會員身分…';
  try{
   const availability=await readProviderAvailability({projectUrl,key:publicKey,provider});
   if(!live())return;
   // Readiness is informational. The authenticated linkIdentity endpoint is authoritative.
   // Never fall back to guest sign-in, and startIdentityLink rechecks the verified owner.
   if(availability!=='enabled')status.textContent='正在由後端確認連動服務…';
   const result=await startIdentityLink({auth:db.auth,uid,provider,redirectTo:location.origin+location.pathname,isCurrent:live,store:sessionStorage});
   if(live())status.textContent=msg[result]||msg.link_failed;
   if(result==='redirect_started'){redirecting=true;return;}
  }catch{if(live())status.textContent=msg.link_failed;}
  finally{if(!redirecting){busy=false;retry.disabled=false;if(live())void load().catch(()=>{if(live())status.textContent=msg.read_failed;});}}
 };}
 retry.onclick=async()=>{if(!live()||busy||retry.disabled)return;retry.disabled=true;status.textContent='正在重新確認會員與登入服務…';try{await load();if(live()&&status.textContent==='正在重新確認會員與登入服務…')status.textContent='檢查完成，請依各登入方式的狀態操作。';}catch{if(live())status.textContent=msg.read_failed;}finally{if(live())retry.disabled=false;}};
 const onPageShow=event=>{if(event.persisted&&live()){busy=false;retry.disabled=false;try{pending=JSON.parse(sessionStorage.getItem('msj-identity-pending-v1')||'null');}catch{}void load().catch(()=>{if(live())status.textContent=msg.read_failed;});}};
 window.addEventListener('pageshow',onPageShow);
 const detach=new MutationObserver(()=>{if(!panel.isConnected){window.removeEventListener('pageshow',onPageShow);detach.disconnect();}});detach.observe(root.ownerDocument.body,{childList:true,subtree:true});
 void load().catch(()=>{if(live())status.textContent=msg.read_failed;});
}

export function classifyLinkFailure(code){
 if(['identity_already_exists','identity_already_linked'].includes(code))return 'identity_in_use';
 if(code==='manual_linking_disabled'||code==='identity_linking_disabled')return 'manual_disabled';
 if(code==='provider_disabled'||code==='oauth_provider_not_supported'||code==='provider_not_enabled')return 'provider_disabled';
 if(code==='access_denied'||code==='user_cancelled')return 'cancelled';
 if(code==='redirect_uri_mismatch')return 'redirect_mismatch';
 if(code==='validation_failed')return 'provider_configuration';
 return 'link_failed';
}

export function linkCallbackFailure(href){
 try{
  const u=new URL(href),h=new URLSearchParams(u.hash.slice(1));
  if(u.searchParams.has('code')||h.has('access_token')||h.has('refresh_token'))return null;
  for(const p of [u.searchParams,h]){const code=p.get('error_code')||p.get('error');if(code)return classifyLinkFailure(code);}
 }catch{}
 return null;
}

export async function countOwnedRecords({db,uid,isCurrent,timeoutMs=8000,makeController=()=>new AbortController()}){
 const tables=['meals','weight_logs','activity_logs','goal_stages'];
 if(typeof uid!=='string'||!uid||!isCurrent())return null;
 const before=await db.auth.getUser();
 if(before.error||before.data?.user?.id!==uid||!isCurrent())return null;
 const controller=makeController();let timer;
 try{
  const work=Promise.all(tables.map(async table=>{
   try{const {count,error}=await db.from(table).select('id',{head:true,count:'exact'}).eq('user_id',uid).abortSignal(controller.signal);
    return [table,!error&&Number.isSafeInteger(count)&&count>=0?count:null];
   }catch{return [table,null];}
  }));
  const rows=await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(tables.map(table=>[table,null]));},timeoutMs);})]);
  if(!isCurrent())return null;
  const after=await db.auth.getUser();
  if(after.error||after.data?.user?.id!==uid||!isCurrent())return null;
  return Object.fromEntries(rows);
 }finally{clearTimeout(timer);controller.abort();}
}

export function linkControl({linked,allowed,confirmed,availability,busy}){
 if(linked)return {label:'已連動',button:'連動',hidden:true,disabled:true};
 if(!allowed)return {label:'此網址尚未開放連動',button:'連動',hidden:false,disabled:true};
 if(!confirmed)return {label:'請先完成 Email 驗證',button:'連動',hidden:false,disabled:true};
 return {label:availability==='enabled'?'可連動':availability==='disabled'?'服務尚未確認開通':'待確認登入服務',button:availability==='enabled'?'連動':'檢查並連動',hidden:false,disabled:!!busy};
}

export function pendingLinkDecision(result,callbackFailure){
 if(result==='expired')return {clear:true,message:null};
 if(result==='unconfirmed'&&!callbackFailure)return {clear:false,message:'unconfirmed'};
 return {clear:true,message:callbackFailure||result};
}
