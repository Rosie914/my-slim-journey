// Consent is recorded for this exact verified login session before sending AI data.
// Legacy clients remain compatible; provider-wide enforcement is not yet enabled.
const AI=new Set(['parse-meal-text','analyze-food','correct-meal-items','read-nutrition-label','scan-food-package','personalized-weight-plan']);
export const DISCLOSURE_VERSION='2026-12-09-v2';
export const disclosure='使用此 AI 功能會將相關飲食描述、照片或健康紀錄摘要傳送至 Google Gemini 進行辨識／建議。AI 結果是估算，可能有誤。你可以取消，改用手動記錄或本地計算。同意狀態會記錄於本次登入的伺服器端紀錄；你可隨時在設定撤回後續傳輸同意。是否同意本次登入期間的 AI 資料傳輸？';
export function isAIRequest(input,projectUrl){try{const raw=typeof input==='string'?input:input instanceof URL?input.href:input.url;const a=new URL(raw),base=new URL(projectUrl);return a.origin===base.origin&&a.pathname.startsWith('/functions/v1/')&&AI.has(a.pathname.slice('/functions/v1/'.length).replace(/\/$/,''));}catch{return false;}}
const reply=(status,code,error)=>new Response(JSON.stringify({success:false,code,error}),{status,headers:{'Content-Type':'application/json'}});
export function createConsentGuard({projectUrl,getUid,getSessionId,recordConsent,verifyConsent,fetchImpl=globalThis.fetch.bind(globalThis),ask=()=>globalThis.confirm(disclosure)}){
 let approved=null,pending=null,epoch=0,queue=Promise.resolve(),revoking=false;
 const identity=()=>({uid:getUid(),sid:getSessionId()});
 const same=(a,b)=>a?.uid===b?.uid&&a?.sid===b?.sid;
 const clear=()=>{approved=null;pending=null;epoch++;};
 const save=(who,accepted)=>{const run=queue.then(async()=>{if(!same(who,identity()))throw Error('Session changed');const data=await recordConsent(who,accepted,DISCLOSURE_VERSION);if(data?.accepted!==accepted||data?.version!==DISCLOSURE_VERSION)throw Error('Consent not recorded');});queue=run.catch(()=>{});return run;};
 const revoke=async()=>{const who=identity();clear();revoking=true;try{if(!who.uid||!who.sid)throw Error('Missing session');await save(who,false);if(!same(who,identity()))throw Error('Session changed');}finally{revoking=false;}};
 const guarded=async(input,init)=>{
  if(!isAIRequest(input,projectUrl))return fetchImpl(input,init);
  const who=identity(),gen=epoch;
  const live=()=>same(who,identity())&&gen===epoch&&!revoking;
  const signal=init?.signal??(typeof input==='object'?input?.signal:undefined);
  if(!who.uid||!who.sid)return reply(401,'AI_SESSION_CHANGED','請重新登入再使用 AI。');
  if(revoking)return reply(403,'AI_CONSENT_DECLINED','正在撤回 AI 同意，未送出資料。');
  if(!same(approved,who)){
   if(!pending||!same(pending.who,who)){
    const task=Promise.resolve().then(()=>ask()).then(async ok=>{if(!live())return 'declined';if(ok!==true){try{await save(who,false);}catch{}return 'declined';}try{await save(who,true);}catch{return 'unavailable';}return live()?'accepted':'declined';}).catch(()=> 'declined');
    pending={who,task};
   }
   const decision=pending;const result=await decision.task;if(pending===decision)pending=null;
   if(result==='unavailable')return reply(503,'AI_CONSENT_UNAVAILABLE','無法確認伺服器端 AI 同意，未送出資料。請檢查網路後重試。');
   if(result!=='accepted'||!live())return reply(403,'AI_CONSENT_DECLINED','未同意 AI 資料傳輸，未送出資料。可使用手動記錄。');
   approved=who;
  }
  if(!live())return reply(401,'AI_SESSION_CHANGED','登入狀態已變更，未送出資料。');
  // Re-check the record for this session on every AI request. Another tab may revoke it.
  try{if(await verifyConsent(who,DISCLOSURE_VERSION)!==true){if(live())clear();return reply(403,'AI_CONSENT_DECLINED','伺服器端 AI 同意已撤回，未送出資料。下次使用時請重新確認。');}}catch{return reply(503,'AI_CONSENT_UNAVAILABLE','無法確認伺服器端 AI 同意，未送出資料。請檢查網路後重試。');}
  if(!live())return reply(401,'AI_SESSION_CHANGED','登入狀態已變更，未送出資料。');
  if(signal?.aborted)throw new DOMException('Request aborted','AbortError');
  // Check the actual outgoing access token against the UI identity (not as an authorization decision).
  try{const headers=new Headers(init?.headers??input?.headers);const part=headers.get('Authorization')?.replace(/^Bearer /i,'').split('.')[1];const claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));if(claims.sub!==who.uid||claims.session_id!==who.sid)throw Error();}catch{return reply(401,'AI_SESSION_CHANGED','登入狀態已變更，未送出資料。');}
  return fetchImpl(input,init);
 };
 return {fetch:guarded,clear,revoke};
}
export function mountConsentControl(root=document.querySelector('.app-account'),guard){if(!root||root.querySelector('#msjAiConsent'))return;const panel=document.createElement('details');panel.id='msjAiConsent';panel.className='msj-native-preview';const title=document.createElement('summary');title.textContent='AI 資料傳輸設定';const body=document.createElement('div');body.className='msj-native-body';const p=document.createElement('p');p.textContent=disclosure;const b=document.createElement('button');b.type='button';b.textContent='撤回本次登入的 AI 傳輸同意';const s=document.createElement('p');s.setAttribute('role','status');b.onclick=async()=>{b.disabled=true;s.textContent='正在撤回…';try{await guard.revoke();s.textContent='已撤回本次登入的同意；下次 AI 請求前將再次詢問。已送出的請求無法撤回。';}catch{s.textContent='此頁已停止沿用同意，但伺服器端撤回未確認。請檢查網路後重試。';}finally{b.disabled=false;}};body.append(p,b,s);panel.append(title,body);root.append(panel);}
