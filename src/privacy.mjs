import { privacyInventory, clearOwnDiagnostics } from "./privacy-inventory.mjs";
import { localDeletionInventory } from "./local-deletion.mjs";
import { readQuality } from "./ai-quality.mjs";
// No service credentials, no permanent deletion. Backend feature flag defaults closed.
const ownedTables = Object.freeze({profiles:'id',goal_stages:'user_id',meals:'user_id',meal_items:'user_id',weight_logs:'user_id',activity_logs:'user_id',user_favorite_foods:'user_id',profile_goal_history:'user_id',coach_weekly_plans:'user_id',msj_memberships:'user_id',meal_combos:'user_id',msj_deletion_requests:'user_id'});
const fields = Object.freeze({msj_memberships:'user_id,plan,valid_until,updated_at',meal_combos:'user_id,id,name,items,deleted,created_at',msj_deletion_requests:'user_id,requested_at'});
export function ownLocalKey(key,uid){
 if(typeof uid!=='string'||!uid||typeof key!=='string')return false;
 const exact=['msj:meal-combos:v1:','msj:combo-state:v1:','msj:combo-cloud:v1:','msj-meal-draft-v2:','msj:ai-diagnostics:v1:','msj-ai-issues-v1:','msj:ai-quality:v1:','msj:workout-favorites:v1:'];
 const prefixes=['msj:meal-draft:v1:','msj:offline-meal:v1:','msj:meal-outbox:v1:','msj:ai-local:','msj:meal-trash:v1:'];
 return exact.some(p=>key===p+uid)||prefixes.some(p=>key.startsWith(p+uid+':'));
}
export async function verifyOwn(db,uid){const {data,error}=await db.auth.getUser();if(error||!uid||data?.user?.id!==uid)throw Error('帳號已切換或登入已失效，請重新開啟設定。');return data.user;}
export async function exportPrivacyData(db,uid,{stores=[['local',localStorage],['session',sessionStorage]],pageSize=500,onProgress=()=>{},isCurrent=()=>true}={}){
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>500)throw Error("無效的備份分頁設定");
 const current=()=>{if(!isCurrent())throw Error("已離開資料管理，未產生備份。");};
 current();await verifyOwn(db,uid);current();
 const result={schema_version:3,app:'My Slim Journey',exported_at:new Date().toISOString(),records:{},device_records:{},warnings:['匯出期間請暫停編輯；不是跨表交易快照。','未包含照片原檔、登入憑證、健康同步權杖、伺服器 AI 營運明細、登入工作階段識別資訊及同意狀態或第三方付款資料。','裝置資料只包含此瀏覽器已知的帳號專屬鍵；非其他裝置的完整備份。']};
 for(const [table,owner] of Object.entries(ownedTables)){
  current();onProgress(table);await verifyOwn(db,uid);current();let rows=[],seen=new Set();const pk=['msj_memberships','msj_deletion_requests'].includes(table)?'user_id':'id';
  for(let offset=0;;offset+=pageSize){
   current();if(offset>=100000)throw Error("備份資料量超過此版本單表處理範圍，未產生不完整檔案。");
   const {data,error}=await db.from(table).select(fields[table]||'*').eq(owner,uid).order(pk,{ascending:true}).range(offset,offset+pageSize-1);
   current();if(error||!Array.isArray(data)||data.some(x=>x?.[owner]!==uid||x[pk]==null))throw Error('無法完整匯出 '+table+'；未產生檔案。');
   for(const row of data){if(seen.has(row[pk]))throw Error('資料正在變動，請稍後重試。');seen.add(row[pk]);rows.push(row);}
   if(data.length<pageSize)break;
  }
  result.records[table]=rows;
 }
 // Export both cloud and local versions; local pending changes may not yet be synchronized.
 current();for(const [name,store] of stores){const out={};for(const key of Array.from({length:store.length},(_,i)=>store.key(i))){if(!ownLocalKey(key,uid))continue;const raw=store.getItem(key);try{out[key]=key===`msj:ai-quality:v1:${uid}`?readQuality(uid,{store}):JSON.parse(raw);}catch{throw Error('本機紀錄格式異常，未產生不完整備份。');}}result.device_records[name]=out;}
 await verifyOwn(db,uid);current();return result;
}
export async function downloadPrivacyData(db,uid,options){const data=await exportPrivacyData(db,uid,options);if(options?.isCurrent&&!options.isCurrent())throw Error("已離開資料管理，未產生備份。");const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='my-slim-journey-private-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export async function privacyAction(db,uid,action,confirmation){await verifyOwn(db,uid);let result;if(action==='status')result=await db.rpc('msj_privacy_status');else if(action==='request'&&confirmation==='DELETE')result=await db.rpc('msj_request_deletion',{p_confirmation:confirmation});else if(action==='cancel')result=await db.rpc('msj_cancel_deletion');else throw Error('請先確認申請內容。');if(result.error)throw Error('無法完成操作，請重新整理狀態。');await verifyOwn(db,uid);const d=result.data;if(d?.schema_version!==1||typeof d.requests_open!=='boolean'||d.automatic_deletion!==false||(d.requested_at!==null&&!Number.isFinite(Date.parse(d.requested_at))))throw Error('無法確認刪除申請狀態。');return d;}
export function mountPrivacy(db,uid,root=document.querySelector('.app-account')){
 if(!root||!uid||root.querySelector('#msjPrivacy'))return;
 const panel=document.createElement('details');panel.id='msjPrivacy';panel.className='msj-privacy-panel';panel.innerHTML=`<summary>隱私與資料管理</summary><div class="msj-privacy-body"><h4>我的資料</h4><p>備份飲食、體重、活動、目標、Coach 紀錄、會員方案，以及雲端常吃組合、刪除申請狀態與此裝置的待同步草稿。備份含私人健康資訊，請妥善保存。</p><button type="button" data-privacy-export>下載個人資料（JSON）</button><h4>AI 與健康資料</h4><p>使用 AI 辨識或 Coach 時，相關輸入、照片或健康紀錄摘要會傳送至 Gemini 進行處理。一般手動記錄與本地份量換算不需呼叫 Gemini。照片檔案與健康同步金鑰不包含在備份中。</p><div class="msj-privacy-danger"><h4>刪除帳號</h4><button type="button" data-privacy-inventory>檢查刪除涉及的資料（唯讀）</button><div data-privacy-inventory-result aria-live="polite"></div><p>永久刪除將涉及帳號、飲食、體重、運動、照片與同步金鑰。請先備份。刪除申請不是立即刪除；目前仍在開發測試，未開放永久刪除。</p><div data-privacy-state aria-live="polite">展開後讀取狀態。</div><form data-privacy-form hidden><label><input type="checkbox" required> 我理解這只是刪除申請，尚未完成永久刪除。</label><label>輸入 DELETE 確認<input type="text" autocomplete="off" required data-privacy-confirm></label><button type="submit">送出刪除申請</button></form><button type="button" data-privacy-cancel hidden>撤回刪除申請</button></div><h4>本裝置診斷資料</h4><p>可清除 AI 品質與診斷計數，不會移除待同步飲食、常吃組合、登入或雲端資料。</p><button type="button" data-privacy-clear>清除本裝置 AI 診斷</button><button type="button" data-privacy-refresh>重新整理狀態</button><p data-privacy-message role="status" aria-live="polite"></p></div>`;
 root.append(panel);const q=s=>panel.querySelector(s),state=q('[data-privacy-state]'),form=q('[data-privacy-form]'),cancel=q('[data-privacy-cancel]'),message=q('[data-privacy-message]');let busy=false,gen=0;const inventory=q("[data-privacy-inventory-result]");
 const line=(t)=>{const p=document.createElement("p");p.textContent=t;inventory.append(p);};
 q("[data-privacy-inventory]").onclick=async()=>{if(busy||!panel.open)return;busy=true;const seq=++gen;inventory.textContent="讀取影響範圍…";try{const rows=await privacyInventory(db,uid,verifyOwn);if(!panel.isConnected||!panel.open||seq!==gen)return;const d=localDeletionInventory(uid,[localStorage,sessionStorage]);inventory.replaceChildren();for(const r of rows)line(`${r.label}：${r.count===null?"無法確認":r.count+" 筆"}`);line(`本機草稿：${d.drafts}；待同步餐點：${d.pendingWrites}；常吃組合：${d.combinations}；AI 診斷：${d.diagnostics}；健康連結偏好：${d.healthPreferences}；運動收藏：${d.workoutFavorites}；最近刪除：${d.mealTrash}（儲存鍵數，非紀錄筆數）`);line("此清單不是完整刪除證明。照片原檔、登入憑證、伺服器 AI 紀錄、訂閱、其他裝置與匯出備份需另行處理；未刪除任何資料。");}catch{if(panel.isConnected&&panel.open&&seq===gen)inventory.textContent="無法確認資料範圍，請重新整理。";}finally{busy=false;}};
 q("[data-privacy-clear]").onclick=async()=>{if(busy||!panel.open||!confirm("清除此帳號的本裝置 AI 診斷？不影響雲端資料或飲食草稿。"))return;busy=true;const seq=++gen;try{const n=await clearOwnDiagnostics(db,uid,[localStorage,sessionStorage],verifyOwn,true);if(panel.isConnected&&panel.open&&seq===gen)message.textContent=`已清除 ${n} 個診斷資料鍵。`;}catch{if(panel.isConnected&&panel.open&&seq===gen)message.textContent="無法確認全部診斷已清除。";}finally{busy=false;}};
 const show=d=>{state.textContent=d.requested_at?'已提出申請，尚未刪除帳號。':d.requests_open?'可提出刪除申請；不是立即刪除。':'尚未開放刪除申請。';form.hidden=!d.requests_open||!!d.requested_at;cancel.hidden=!d.requested_at;};
 async function run(action,confirmation){if(busy||!panel.open)return;busy=true;const seq=++gen;form.hidden=true;cancel.hidden=true;state.textContent='正在確認狀態…';message.textContent='';try{const d=await privacyAction(db,uid,action,confirmation);if(panel.isConnected&&panel.open&&seq===gen)show(d);}catch(e){if(panel.isConnected&&panel.open&&seq===gen){state.textContent='無法確認狀態，請重新整理。';message.textContent=e.message;}}finally{busy=false;}}
 panel.addEventListener('toggle',()=>{if(panel.open)void run('status');else{gen++;form.reset();form.hidden=true;cancel.hidden=true;state.textContent='';message.textContent='';inventory.replaceChildren();}});q('[data-privacy-refresh]').onclick=()=>void run('status');form.onsubmit=e=>{e.preventDefault();if(q('[data-privacy-confirm]').value!=='DELETE'){message.textContent='請輸入 DELETE 確認。';return;}form.reset();void run('request','DELETE');};cancel.onclick=()=>void run('cancel');
 q('[data-privacy-export]').onclick=async()=>{if(busy||!panel.open)return;busy=true;const btn=q('[data-privacy-export]');btn.disabled=true;message.textContent='正在整理個人資料…';try{const seq=++gen,live=()=>panel.isConnected&&panel.open&&gen===seq;let processed=0;await downloadPrivacyData(db,uid,{isCurrent:live,onProgress:()=>{if(live())message.textContent=`正在整理個人資料（${++processed}/${Object.keys(ownedTables).length} 個資料類別）…`;}});if(live())message.textContent='已產生下載檔案，請妥善保存。';}catch(e){if(panel.isConnected&&panel.open)message.textContent=e.message;}finally{busy=false;btn.disabled=false;}};
}
