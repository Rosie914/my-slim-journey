// Only intercept actual calls to our known Supabase AI Edge Functions.
// Session consent is scoped to the authenticated user and disclosure version.
const AI=new Set(['parse-meal-text','analyze-food','correct-meal-items','read-nutrition-label','scan-food-package','personalized-weight-plan']);
export const DISCLOSURE_VERSION='2026-12-08-v1';
export const disclosure='使用此 AI 功能會將相關飲食描述、照片或健康紀錄摘要傳送至 Google Gemini 進行辨識／建議。AI 結果是估算，可能有誤。你可以取消，改用手動記錄或本地計算。是否同意本次登入期間的 AI 資料傳輸？';
export function isAIRequest(input,projectUrl){try{const raw=typeof input==='string'?input:input instanceof URL?input.href:input.url;const a=new URL(raw),base=new URL(projectUrl);return a.origin===base.origin&&a.pathname.startsWith('/functions/v1/')&&AI.has(a.pathname.slice('/functions/v1/'.length).replace(/\/$/,''));}catch{return false;}}
export function createConsentGuard({projectUrl,getUid,fetchImpl=globalThis.fetch.bind(globalThis),ask=()=>globalThis.confirm(disclosure)}){
 let approvedUid=null,pending=null,epoch=0;
 const clear=()=>{approvedUid=null;pending=null;epoch++;};
 const guarded=async(input,init)=>{
  if(!isAIRequest(input,projectUrl))return fetchImpl(input,init);
  const uid=getUid();const requestEpoch=epoch;if(!uid) return new Response(JSON.stringify({success:false,error:'請先登入再使用 AI。'}),{status:401,headers:{'Content-Type':'application/json'}});
  if(approvedUid!==uid){
   if(!pending||pending.uid!==uid){const gen=epoch;const task=Promise.resolve().then(()=>ask()).then(v=>v===true&&gen===epoch&&uid===getUid()).catch(()=>false);pending={uid,task};}
   const decision=pending;const ok=await decision.task;if(pending===decision)pending=null;
   if(!ok||uid!==getUid()||requestEpoch!==epoch)return new Response(JSON.stringify({success:false,code:'AI_CONSENT_DECLINED',error:'未同意 AI 資料傳輸，未送出資料。可使用手動記錄。'}),{status:403,headers:{'Content-Type':'application/json'}});
   approvedUid=uid;
  }
  if(uid!==getUid()||requestEpoch!==epoch)return new Response(JSON.stringify({success:false,error:'登入狀態已變更，未送出資料。'}),{status:401,headers:{'Content-Type':'application/json'}});
  const signal=init?.signal ?? (typeof input==='object' ? input?.signal : undefined);
  if(signal?.aborted)throw new DOMException("Request aborted", "AbortError");
  return fetchImpl(input,init);
 };
 return {fetch:guarded,clear};
}
export function mountConsentControl(root=document.querySelector('.app-account'),clear){if(!root||root.querySelector('#msjAiConsent'))return;const panel=document.createElement('details');panel.id='msjAiConsent';panel.className='msj-native-preview';const title=document.createElement('summary');title.textContent='AI 資料傳輸設定';const body=document.createElement('div');body.className='msj-native-body';const p=document.createElement('p');p.textContent=disclosure;const b=document.createElement('button');b.type='button';b.textContent='撤回本次登入的 AI 傳輸同意';const s=document.createElement('p');s.setAttribute('role','status');b.onclick=()=>{clear();s.textContent='已撤回；下次 AI 請求前將再次詢問。已送出的請求無法撤回。';};body.append(p,b,s);panel.append(title,body);root.append(panel);}
