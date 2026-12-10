// V31.1: identity linking never changes record ownership. Staging writes only.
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
  if(response.error){store.removeItem('msj-identity-pending-v1');return response.error.code==='identity_already_exists'?'identity_in_use':'link_failed';}
  return 'redirect_started';
 }catch{store.removeItem('msj-identity-pending-v1');return 'link_failed';}
}

export function mountIdentityLinks(root,{db,uid,native,projectUrl,isCurrent}){
 if(!root||!root.isConnected)return;
 const stageOnly=projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co';
 const panel=document.createElement('details');panel.id='msjIdentityLinks';panel.className='account-security';panel.open=true;
 const summary=document.createElement('summary');summary.textContent='登入方式與帳號連動';panel.append(summary);
 const intro=document.createElement('p');intro.textContent='先登入保有原始紀錄的會員，再新增登入方式。連動成功後使用同一會員資料，不搬移或覆蓋紀錄。';panel.append(intro);
 const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const rows=new Map();let busy=false;
 for(const [provider,label] of [['email','Email 原始登入'],['google','Google / Gmail'],['apple','Apple 帳號 / iCloud']]){
  const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;flex-wrap:wrap';
  const title=document.createElement('span');title.textContent=label;const state=document.createElement('span');state.textContent='讀取中';state.style.fontSize='0.86em';row.append(title,state);
  let button=null;if(provider!=='email'){button=document.createElement('button');button.type='button';button.textContent='連動';button.disabled=true;row.append(button);}
  rows.set(provider,{state,button});panel.append(row);
 }
 const help=document.createElement('p');help.textContent=native?'原生測試版先顯示連動狀態；請在連到相同資料庫的網頁版登入原帳號後完成連動。':stageOnly?'測試環境：需啟用 Supabase Allow manual linking；Apple 另需完成 Provider 設定。若社群帳號已屬於另一會員，請勿刪除原帳號。':'目前正式環境僅顯示登入方式；待測試通過後再開放連動。';
 panel.append(status,help);root.append(panel);
 const live=()=>panel.isConnected&&isCurrent();
 const msg={account_changed:'目前會員與原帳號不一致。請登出並用原 Email 登入，請勿刪除帳號。',already_linked:'此登入方式已連動。',verify_email:'請先驗證原帳號的 Email。',identity_in_use:'此社群帳號已屬於其他會員。尚未合併或刪除任何紀錄。',link_failed:'連動未完成。請確認 Provider 與手動連動設定，或稍後重試。',read_failed:'暫時無法確認會員，請重新整理。',redirect_started:'正在前往授權頁面…',unconfirmed:'尚未確認連動成功，請重新整理或再次連動。',linked:'已確認連動成功，會員 ID 不變。'};
 let pending=null;try{pending=JSON.parse(sessionStorage.getItem('msj-identity-pending-v1')||'null');}catch{}
 async function load(){
  const {data,error}=await db.auth.getUser();if(!live())return;
  const user=data?.user, methods=classifyIdentities(user);
  if(error||user?.id!==uid||!methods){status.textContent=msg.read_failed;for(const row of rows.values())row.state.textContent='無法確認';return;}
  for(const [provider,row] of rows){row.state.textContent=methods[provider]?'已連動':'尚未連動';if(row.button){row.button.hidden=methods[provider];row.button.disabled=busy||native||!stageOnly||methods[provider]||!user.email_confirmed_at;}}
  if(pending){const result=linkResult(user,pending);if(result!=='expired')status.textContent=msg[result]||msg.unconfirmed;try{sessionStorage.removeItem('msj-identity-pending-v1');}catch{}pending=null;}
 }
 for(const [provider,row] of rows){if(!row.button)continue;row.button.onclick=async()=>{
  if(!live()||busy||row.button.disabled||native||!stageOnly)return;
  if(!confirm('確認將此登入方式連動到目前會員？請確定目前帳號包含你原有的紀錄。'))return;
  busy=true;for(const item of rows.values())if(item.button)item.button.disabled=true;
  let redirecting=false;
  status.textContent='正在確認原會員身分…';
  try{
   const result=await startIdentityLink({auth:db.auth,uid,provider,redirectTo:location.origin+location.pathname,isCurrent:live,store:sessionStorage});
   if(live())status.textContent=msg[result]||msg.link_failed;
   if(result==='redirect_started'){redirecting=true;return;}
  }catch{if(live())status.textContent=msg.link_failed;}
  finally{if(!redirecting){busy=false;if(live())void load().catch(()=>{if(live())status.textContent=msg.read_failed;});}}
 };}
 window.addEventListener('pageshow',event=>{if(event.persisted&&live()){busy=false;try{pending=JSON.parse(sessionStorage.getItem('msj-identity-pending-v1')||'null');}catch{}void load().catch(()=>{if(live())status.textContent=msg.read_failed;});}},{once:true});
 void load().catch(()=>{if(live())status.textContent=msg.read_failed;});
}
