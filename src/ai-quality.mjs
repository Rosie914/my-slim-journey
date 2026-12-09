// Device-only operational diagnostics. No prompts, photos, food names, JWTs,
// provider messages, or individual health measurements are retained or uploaded.
const PREFIX='msj:ai-quality:v1:';
const TTL=7*86400000, MAX=100;
const FEATURES=Object.freeze({'parse-meal-text':'文字辨識','analyze-food':'照片辨識','correct-meal-items':'餐點修正','read-nutrition-label':'營養標示','menu':'菜單辨識','scan-food-package':'包裝條碼','personalized-weight-plan':'AI Coach'});
const OUTCOMES=Object.freeze({ready:'回傳格式通過',incomplete:'營養欄位待補',invalid_response:'回傳格式異常',timeout:'逾時',rate_limited:'服務限流',authorization:'登入權限',network:'網路連線',service_busy:'服務忙碌',other:'其他失敗',not_sent:'同意未取得／未送出',view_changed:'頁面或帳號變更'});
const own=(o,k)=>Object.hasOwn(o,k), obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x), str=x=>typeof x==='string'&&x.trim().length>0;
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const keys=['calories','protein_g','carbs_g','fat_g'];
export const qualityFeature=(name,body)=>name==='read-nutrition-label'&&body?.mode==='menu'?'menu':name;
function itemState(items){if(!Array.isArray(items)||items.length<1||items.length>100||items.some(i=>!obj(i)||!str(i.food_name)))return 'invalid_response';return items.some(i=>keys.some(k=>!finite(i[k])))?'incomplete':'ready';}
export function responseQuality(feature,data){
 if(!obj(data)||data.success===false)return 'invalid_response';
 if(feature==='parse-meal-text'||feature==='menu')return data.success===true?itemState(data.items):'invalid_response';
 if(feature==='analyze-food')return itemState(data.analysis?.items);
 if(feature==='read-nutrition-label')return data.success===true?itemState([data.item]):'invalid_response';
 if(feature==='scan-food-package'){
  const s=String(data.barcode??'');if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(s))return 'invalid_response';
  const sum=[...s.slice(0,-1)].reverse().reduce((n,c,i)=>n+Number(c)*(i%2===0?3:1),0);return (10-sum%10)%10===Number(s.at(-1))?'ready':'invalid_response';
 }
 if(feature==='correct-meal-items'){
  const ops=data.operations;if(!Array.isArray(ops)||ops.length<1||ops.length>15||ops.some(o=>!obj(o)||!['add','update','remove'].includes(o.op)||o.op!=='add'&&(!Number.isInteger(Number(o.index))||Number(o.index)<1)))return 'invalid_response';
  const changed=ops.filter(o=>o.op!=='remove').map(o=>o.item);return changed.length?itemState(changed):'ready';
 }
 if(feature==='personalized-weight-plan'){
  const p=data.plan;return data.success===true&&obj(p)&&['summary','pace','plateauAdvice'].every(k=>str(p[k]))&&['foodActions','activityActions'].every(k=>Array.isArray(p[k])&&p[k].length>0&&p[k].every(str))?'ready':'invalid_response';
 }
 return null;
}
export function errorQuality(e){const code=e?.code,status=Number(e?.status??e?.context?.status),m=String(e?.message??'').toLowerCase();if(['consent_declined','consent_unavailable'].includes(code))return 'not_sent';if(code==='view_changed')return 'view_changed';if(['invalid_response','rate_limited','service_busy'].includes(code))return code;if(['daily_limit','global_limit'].includes(code))return 'rate_limited';if(code==='gate_unavailable')return 'not_sent';if(code==='timeout'||e?.name==='AbortError'||/逾時|timeout/.test(m))return 'timeout';if(status===429)return 'rate_limited';if(status===401||status===403)return 'authorization';if(status>=500&&status<600)return 'service_busy';if(e?.name==='TypeError'||/network|failed to fetch|網路|連線/.test(m))return 'network';return 'other';}
const storeDefault=()=>{try{return globalThis.localStorage;}catch{return null;}};
function cleanRows(raw,now){return (Array.isArray(raw)?raw:[]).filter(r=>obj(r)&&Number.isSafeInteger(r.at)&&r.at>now-TTL&&r.at<=now&&own(FEATURES,r.feature)&&own(OUTCOMES,r.outcome)&&Number.isSafeInteger(r.ms)&&r.ms>=0&&r.ms<=120000).map(({at,feature,outcome,ms})=>({at,feature,outcome,ms})).sort((a,b)=>a.at-b.at).slice(-MAX);}
export function readQuality(uid,{store=storeDefault(),now=Date.now()}={}){if(!str(uid)||!store)return [];try{const raw=store.getItem(PREFIX+uid);const rows=cleanRows(JSON.parse(raw||'[]'),now);try{if(raw!==null&&raw!==JSON.stringify(rows)){if(rows.length)store.setItem(PREFIX+uid,JSON.stringify(rows));else store.removeItem(PREFIX+uid);}}catch{}return rows;}catch{return [];}}
export function recordQuality(uid,feature,outcome,ms,{store=storeDefault(),now=Date.now()}={}){if(!str(uid)||!store||!own(FEATURES,feature)||!own(OUTCOMES,outcome))return false;try{const row={at:now,feature,outcome,ms:Math.min(120000,Math.max(0,Math.round(ms)))};const rows=cleanRows([...readQuality(uid,{store,now}),row],now);store.setItem(PREFIX+uid,JSON.stringify(rows));return true;}catch{return false;}}
export function clearQuality(uid,store=storeDefault()){if(!str(uid)||!store)return false;try{store.removeItem(PREFIX+uid);return true;}catch{return false;}}
export function summarizeQuality(rows){const counts={};const features={};for(const r of rows){counts[r.outcome]=(counts[r.outcome]||0)+1;const f=features[r.feature]??={count:0,ready:0,incomplete:0};f.count++;if(r.outcome==='ready')f.ready++;if(r.outcome==='incomplete')f.incomplete++;}return {count:rows.length,counts,features};}
// End-to-end observed AI request time, including consent checks; not provider latency.
// Only usable responses (including incomplete nutrition) contribute to latency.
export function summarizeLatency(rows){
 const groups={};for(const r of rows){if(!own(FEATURES,r?.feature)||!['ready','incomplete'].includes(r.outcome)||!Number.isFinite(r.ms)||r.ms<0||r.ms>120000)continue;(groups[r.feature]??=[]).push(r.ms);}
 return Object.fromEntries(Object.entries(groups).map(([feature,values])=>{values.sort((a,b)=>a-b);const pick=p=>values[Math.max(0,Math.ceil(p*values.length)-1)];return [feature,{samples:values.length,p50:pick(.5),p95:values.length>=20?pick(.95):null}];}));
}
export function mountQuality(root,uid){if(!root||!uid)return;const h=document.createElement('h4');h.textContent='本裝置辨識品質';const desc=document.createElement('p');desc.className='msj-ops-note';desc.textContent='最近 7 天，最多 100 筆。格式通過不代表營養正確；不含餐點、照片或健康數值，不上傳。此處不是 API 帳單或全部裝置用量。';const results=document.createElement('div');const button=document.createElement('button');button.type='button';button.textContent='清除本裝置品質紀錄';const msg=document.createElement('p');msg.setAttribute('role','status');function draw(){const rows=readQuality(uid),s=summarizeQuality(rows),latency=summarizeLatency(rows);results.replaceChildren();if(!s.count){results.textContent='尚無本裝置紀錄。';return;}const grid=document.createElement('div');grid.className='msj-ops-quality';for(const [key,label] of Object.entries(OUTCOMES)){if(!s.counts[key]&&!['ready','incomplete','invalid_response'].includes(key))continue;const box=document.createElement('div');const small=document.createElement('small');small.textContent=label;const strong=document.createElement('strong');strong.textContent=String(s.counts[key]||0)+' 次';box.append(small,strong);grid.append(box);}results.append(grid);for(const [key,f] of Object.entries(s.features)){const row=document.createElement('p');row.className='msj-ops-note';row.textContent=`${FEATURES[key]}：${f.count} 次 · 格式通過 ${f.ready} · 欄位待補 ${f.incomplete}`;results.append(row);const timing=latency[key];if(timing){const p=document.createElement('p');p.className='msj-ops-note';p.textContent=`可用回應 ${timing.samples} 筆 · P50 ${(timing.p50/1000).toFixed(1)} 秒${timing.p95===null?' · P95 樣本不足':` · P95 ${(timing.p95/1000).toFixed(1)} 秒`}`;results.append(p);}}const note=document.createElement('p');note.className='msj-ops-note';note.textContent='計時含同意確認及網路等待，不含照片前處理；P95 至少 20 筆才顯示。此為裝置觀測，不代表服務保證。';results.append(note);}
 button.onclick=()=>{if(!globalThis.confirm('清除此帳號在本裝置的品質紀錄？不影響飲食紀錄或伺服器 Token 報表。'))return;msg.textContent=clearQuality(uid)?'已清除。':'無法清除，請檢查瀏覽器設定。';draw();};root.append(h,desc,results,button,msg);draw();}
