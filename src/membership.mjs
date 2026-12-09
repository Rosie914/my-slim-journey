import {stagingBudgetEnabled,readBudgetPreview,drawBudgetPreview} from "./budget-preview.mjs";
// The server is authoritative. This module does not gate features or purchase subscriptions.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const providerNames={email:'Email',google:'Google',apple:'Apple'};
const dateLabel=s=>{if(!s)return '';const d=new Date(s);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
export function membershipView(data){
 if(data?.schema_version!==1||data.access_mode!=='preview'||data.billing_enabled!==false||!['free','premium'].includes(data.plan)||!['active','expired','none'].includes(data.premium_state)||(data.plan==='premium')!==(data.premium_state==='active'))throw Error('會員狀態暫時無法確認');
 const active=data.premium_state==='active',expired=data.premium_state==='expired';
 const until=dateLabel(data.valid_until);if((active||expired)&&!until)throw Error('會員期限暫時無法確認');
 return `<div class="msj-membership-hero"><small>目前會員方案</small><strong>${active?'Premium':'Free'}</strong><span>開發預覽期間 · 不收費</span>${active?`<small>方案有效至 ${esc(until)}（台灣時間）</small>`:expired?`<small>Premium 測試資格已到期（${esc(until)}）</small>`:''}</div><p class="msj-member-note">目前所有既有功能仍可使用，尚未啟用付費訂閱或強制 AI 額度。</p><div class="msj-member-plans"><div><h4>Free</h4><p>飲食、運動、體重、歷史紀錄與基本分析。</p></div><div><h4>Premium <small>規劃中</small></h4><p>更高 AI 額度、進階分析與個人化教練。</p></div></div><p class="msj-member-note">規劃：基本紀錄及健康同步免費，Premium 提供更多 AI 使用額度與進階分析。正式權限、額度與價格尚未定案；目前所有既有功能照常使用。此處不提供付款，不會自動扣款。</p>`;
}
export function identityView(identities,enabled={}){
 if(!Array.isArray(identities))throw Error('無法確認登入方式');
 const providers=new Set(identities.map(x=>x?.provider));
 return ['email','google','apple'].map(p=>{const linked=providers.has(p);return `<div class="msj-member-provider"><span>${providerNames[p]}</span><span class="${linked?'msj-linked':'msj-member-muted'}">${linked?'已連結':p==='email'?'未連結':enabled[p]===true?'未連結':'尚未連結'}</span>${!linked&&p!=='email'&&enabled[p]===true?`<button type="button" data-msj-link="${p}">連結</button>`:''}</div>`;}).join('');
}
// Explicit opt-in only after the owner enables the provider AND manual identity linking in Supabase.
export const identityLinkingConfig=Object.freeze({google:false,apple:false});
export async function linkOwnIdentity(db,provider,expectedUid,enabled=identityLinkingConfig,locationLike=window.location){
 if(!['google','apple'].includes(provider)||enabled[provider]!==true)throw Error('此登入方式尚未開放連結');
 const {data,error}=await db.auth.getUser();if(error||!data?.user?.id||data.user.id!==expectedUid)throw Error('帳號已切換，請重新開啟設定');
 const ids=await db.auth.getUserIdentities();if(ids.error||!Array.isArray(ids.data?.identities))throw Error('無法確認目前登入方式');
 if(ids.data.identities.some(x=>x.provider===provider))throw Error('此登入方式已連結');
 const redirectTo=new URL(locationLike.pathname,locationLike.origin);if(redirectTo.origin!==locationLike.origin||redirectTo.protocol!=='https:'||redirectTo.username||redirectTo.password)throw Error('無效的登入回呼');
 const check=await db.auth.getUser();if(check.error||check.data?.user?.id!==expectedUid)throw Error('帳號已切換，請重新開啟設定');
 const result=await db.auth.linkIdentity({provider,options:{redirectTo:redirectTo.href}});
 if(result.error)throw Error('無法開始連結，請確認登入服務設定後再試');return result.data;
}
export function mountMembership(db,uid,root=document.querySelector('.app-account'),enabled=identityLinkingConfig){
 if(!root||!uid||root.querySelector('#msjMembership'))return;
 const panel=document.createElement('details');panel.id='msjMembership';panel.className='msj-member-panel';
 panel.innerHTML='<summary>會員方案與登入方式</summary><div class="msj-member-body"><div data-member-plan aria-live="polite"></div><h4>已連結的登入方式</h4><div data-member-identities aria-live="polite"></div><p class="msj-member-note">請從原帳號連結新的登入方式，避免另建帳號。Apple 隱藏電子郵件可能與原信箱不同。尚未開放的連結需先完成供應商授權。</p><p data-member-message role="status" aria-live="polite"></p><button type="button" data-member-refresh>重新整理狀態</button></div>';
 root.append(panel);const plan=panel.querySelector('[data-member-plan]'),ids=panel.querySelector('[data-member-identities]'),message=panel.querySelector('[data-member-message]'),refreshButton=panel.querySelector('[data-member-refresh]');let seq=0,linkBusy=false,budgetController=null;const budgetEnabled=stagingBudgetEnabled(import.meta.env??{});let budget=null;
 if(budgetEnabled){budget=document.createElement('section');budget.className='msj-member-budget';plan.after(budget);}
 async function refreshBudget(gen){if(!budget)return;budgetController?.abort();const controller=new AbortController();budgetController=controller;const live=()=>panel.isConnected&&panel.open&&gen===seq&&!controller.signal.aborted;budget.textContent='讀取 AI 測試額度…';const timer=setTimeout(()=>controller.abort(),10000);try{const status=await Promise.race([readBudgetPreview(db,uid,controller.signal),new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error('Budget canceled')),{once:true}))]);if(live())drawBudgetPreview(budget,status);}catch{if(panel.isConnected&&panel.open&&gen===seq)budget.textContent='無法確認測試額度。既有手動記錄不受影響。';}finally{clearTimeout(timer);}}

 async function refresh(){const gen=++seq;budgetController?.abort();budget?.replaceChildren();plan.textContent='讀取會員狀態…';ids.textContent='讀取登入方式…';message.textContent='';
  const live=()=>panel.isConnected&&seq===gen&&panel.open;
  try{const {data,error}=await db.auth.getUser();if(!live())return;if(error||data?.user?.id!==uid)throw Error('登入狀態已改變');}catch{if(live()){plan.textContent='請重新登入後查詢';ids.textContent='無法確認登入方式';}return;}
  void refreshBudget(gen);
  await Promise.all([Promise.resolve().then(()=>db.rpc('msj_membership_status')).then(({data,error})=>{if(!live())return;if(error)throw Error();plan.innerHTML=membershipView(data);if(budgetEnabled){const note=plan.querySelector('.msj-member-note');if(note)note.textContent='隔離測試版可能啟用伺服器 AI 額度，請以額度區塊為準。手動記錄仍可使用；不收費。';const notes=plan.querySelectorAll('.msj-member-note');if(notes.length>1)notes[1].textContent='此處不提供付款、不會扣款，測試資格與額度並非正式方案。';}}).catch(()=>{if(live())plan.textContent='會員狀態暫時無法讀取，請重新整理。既有記錄功能不受影響。';}),Promise.resolve().then(()=>db.auth.getUserIdentities()).then(({data,error})=>{if(!live())return;if(error)throw Error();ids.innerHTML=identityView(data?.identities,enabled);}).catch(()=>{if(live())ids.textContent='暫時無法確認登入方式，請重新整理。';})]);
 }
 panel.addEventListener('toggle',()=>{if(panel.open)void refresh();else{seq++;budgetController?.abort();budget?.replaceChildren();plan.textContent='';ids.textContent='';message.textContent='';}});refreshButton.onclick=()=>{if(!linkBusy)void refresh();};
 ids.addEventListener('click',async event=>{const button=event.target.closest('[data-msj-link]');if(!button||linkBusy||!panel.open)return;linkBusy=true;const gen=++seq;button.disabled=true;refreshButton.disabled=true;message.textContent='正在開啟授權頁面…';try{await linkOwnIdentity(db,button.dataset.msjLink,uid,enabled);if(panel.isConnected&&panel.open&&gen===seq)message.textContent='請在授權頁面完成連結，返回後重新整理。';}catch(e){if(panel.isConnected&&panel.open&&gen===seq)message.textContent=e.message;}finally{linkBusy=false;button.disabled=false;refreshButton.disabled=false;}});
}
