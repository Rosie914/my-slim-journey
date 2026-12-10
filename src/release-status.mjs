import {inspectMealQueue} from './meal-sync-state.mjs';
import {accountReadDeadline} from './candidate-ux.mjs';
export function shortcutStatus(rows,now=Date.now()){
 if(!Array.isArray(rows)||!Number.isFinite(now))return {state:'unknown',last:null};
 const active=rows.filter(r=>r&&r.revoked_at===null);
 if(!active.length)return {state:'not_configured',last:null};
 const times=active.map(r=>typeof r.last_sync_at==='string'?Date.parse(r.last_sync_at):NaN).filter(t=>Number.isFinite(t)&&t<=now);
 if(!times.length)return {state:'not_synced',last:null};
 const last=Math.max(...times);return {state:now-last>36*3600000?'stale':'recent',last};
}

export function queueSummary(state,online){
 if(!state?.available)return {label:'無法確認佇列',detail:'請勿清除裝置資料。'};
 const n=state.jobs.length,u=state.unreadable;
 return {label:n?`${n} 筆待同步`:u?'有待檢查資料':'無待同步餐點',detail:(online===false?'離線 · ':'')+(u?`${u} 筆無法讀取，已保留。`:'本裝置目前帳號的飲食佇列。')};
}

export function releaseGate(evidence={}){
 const required=['webBuild','webOAuth','identityLink','appleOAuth','nativeBuild','nativeDevice','healthSync','aiQuality','offlineSync','privacyDeletion','storeReview'];
 const pending=required.filter(k=>evidence[k]!==true);return {ready:pending.length===0,pending};
}

export function sameQueuedSnapshot(a,b){return !!a&&!!b&&a.id===b.id&&a.owner===b.owner&&a.createdAt===b.createdAt&&JSON.stringify(a.meals)===JSON.stringify(b.meals);}
export function mountReleaseStatus(root,{db,uid,native,projectUrl,isCurrent}){
 if(!root||root.querySelector('#msjReleaseStatus'))return;
 const d=root.ownerDocument,panel=d.createElement('details');panel.id='msjReleaseStatus';panel.className='msj-release-info';
 panel.innerHTML='<summary>同步與使用狀態</summary><div><p data-env></p><p data-network role="status"></p><p data-queue></p><p data-health></p><button type="button" data-refresh>重新檢查</button><p>僅查詢狀態，不會自動上傳健康資料、重新送出 AI 或啟用付款。</p></div>';
 root.prepend(panel);const q=s=>panel.querySelector(s);
 q('[data-env]').textContent=(native?'iOS 原生預覽':'網頁版')+' · '+(projectUrl==='https://fgnsogxpljsgyjwvkysb.supabase.co'?'獨立測試環境':'非 staging 環境');
 let seq=0;const live=()=>panel.isConnected&&isCurrent()&&panel.open;
 async function refresh(){
  if(!live())return;const gen=++seq,valid=()=>live()&&gen===seq;
  q('[data-network]').textContent=navigator.onLine===false?'裝置離線':'裝置有網路（不代表伺服器可用）';
  let storage=null;try{storage=localStorage;}catch{}
  const local=queueSummary(inspectMealQueue(storage,uid),navigator.onLine);q('[data-queue]').textContent=local.label+' · '+local.detail;
  q('[data-health]').textContent=native?'原生健康權限與匯入：請至下方裝置設定核對。':'正在核對捷徑同步…';
  if(native||navigator.onLine===false){if(!native)q('[data-health]').textContent='離線，無法確認雲端同步。';return;}
  try{
   const before=await accountReadDeadline(()=>db.auth.getUser());if(!valid()||before.error||before.data?.user?.id!==uid)throw Error();
   const result=await accountReadDeadline(()=>db.from('health_sync_tokens').select('revoked_at,last_sync_at').eq('user_id',uid));
   const after=await accountReadDeadline(()=>db.auth.getUser());if(!valid()||result.error||after.error||after.data?.user?.id!==uid)throw Error();
   const h=shortcutStatus(result.data);
   const labels={unknown:'無法確認',not_configured:'尚未建立有效金鑰',not_synced:'尚無成功同步紀錄',stale:'超過 36 小時未同步',recent:'最近 36 小時有成功同步'};
   q('[data-health]').textContent='Apple Fitness：'+labels[h.state]+(h.last===null?'':' · '+new Date(h.last).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}));
  }catch{if(valid())q('[data-health]').textContent='暫時無法確認雲端同步；不是資料遺失。';}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)void refresh();else seq++;});q('[data-refresh]').onclick=()=>void refresh();
}
