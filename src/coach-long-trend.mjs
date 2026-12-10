import {accountReadDeadline} from "./candidate-ux.mjs";
// Read-only 28 completed Taiwan calendar days. No automatic calorie or target changes.
const dateFmt = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const dateOf = x => dateFmt.format(new Date(x));
const shift = (d,n) => new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const midnight = d => new Date(d+'T00:00:00+08:00').toISOString();
const finite = x => x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x));
const mean = a => a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const esc = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (x,n=1) => x===null?'—':x.toFixed(n);
export function summarizeLongTrend({weights=[],meals=[],activities=[],end=dateOf(new Date())}={}) {
  const start=shift(end,-28), days=Array.from({length:28},(_,i)=>({date:shift(start,i),weight:null,weightAt:-Infinity,meals:0,items:0,calories:0,complete:true,activity:false}));
  const byDate=new Map(days.map(d=>[d.date,d]));
  function find(ts){if(!ts||!Number.isFinite(Date.parse(ts)))return null;return byDate.get(dateOf(ts));}
  for(const row of weights){const d=find(row.logged_at),t=Date.parse(row.logged_at);if(d&&finite(row.weight_kg)&&Number(row.weight_kg)>0&&t>d.weightAt){d.weight=Number(row.weight_kg);d.weightAt=t;}}
  for(const m of meals){if(m.source==='planned')continue;const d=find(m.eaten_at);if(!d)continue;d.meals++;const items=Array.isArray(m.meal_items)?m.meal_items:[];d.items+=items.length;if(!items.length)d.complete=false;for(const x of items){if(!finite(x.calories)||Number(x.calories)<0)d.complete=false;else d.calories+=Number(x.calories);}}
  for(const row of activities){const d=find(row.logged_at);if(d)d.activity=true;}
  const weeks=Array.from({length:4},(_,i)=>{const w=days.slice(i*7,i*7+7),kg=w.filter(d=>d.weight!==null).map(d=>d.weight);const logged=w.filter(d=>d.meals>0),complete=logged.filter(d=>d.complete&&d.items>0);return {from:w[0].date,to:w[6].date,weightDays:kg.length,averageKg:mean(kg),loggedDays:logged.length,knownCalorieDays:complete.length,recordedCalories:mean(complete.map(d=>d.calories)),activityDays:w.filter(d=>d.activity).length};});
  const early=days.slice(0,14).filter(d=>d.weight!==null).map(d=>d.weight),recent=days.slice(14).filter(d=>d.weight!==null).map(d=>d.weight);
  const enough=weeks.every(w=>w.weightDays>=4),changeKg=enough?mean(recent)-mean(early):null;
  return {start,end:shift(end,-1),weeks,changeKg,weightDays:early.length+recent.length,loggedDays:days.filter(d=>d.meals).length,activityDays:days.filter(d=>d.activity).length,knownCalorieDays:days.filter(d=>d.meals&&d.complete&&d.items).length};
}
async function readPages(q){const rows=[];for(let i=0;i<20;i++){const {data,error}=await accountReadDeadline(()=>q.range(i*250,i*250+249),12000);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<250)return rows;}throw Error('紀錄超過讀取上限');}
export async function loadLongTrend(db,uid,end=dateOf(new Date())){
 const start=shift(end,-28),from=midnight(start),to=midnight(end);
 const [weights,meals,activities]=await Promise.all([
  readPages(db.from('weight_logs').select('weight_kg,logged_at').eq('user_id',uid).gte('logged_at',from).lt('logged_at',to).order('id')),
  readPages(db.from('meals').select('eaten_at,source,meal_items(calories)').eq('user_id',uid).gte('eaten_at',from).lt('eaten_at',to).order('id')),
  readPages(db.from('activity_logs').select('logged_at').eq('user_id',uid).gte('logged_at',from).lt('logged_at',to).order('id'))]);
 return summarizeLongTrend({weights,meals,activities,end});
}
export function renderLongTrend(data){
 const d=data.changeKg, direction=d===null?'體重紀錄不足，先觀察趨勢。':Math.abs(d)<0.15?'前後兩段平均體重相近；短期水分與量測差異可能影響結果，不據此減少攝取。':`後 14 天平均較前 14 天${d<0?'下降':'上升'} ${fmt(Math.abs(d),2)} kg；不等同脂肪變化。`;
 const values=data.weeks.filter(w=>w.weightDays>=4).map(w=>w.averageKg).filter(x=>x!==null),lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):0;
 const points=data.weeks.map((w,i)=>w.averageKg===null||w.weightDays<4?null:[45+i*90,95-(w.averageKg-lo)/Math.max(hi-lo,.5)*65]);
 const segments=points.slice(1).map((p,i)=>p&&points[i]?`<line x1="${points[i][0]}" y1="${points[i][1]}" x2="${p[0]}" y2="${p[1]}" stroke="#94749d" stroke-width="3"/>`:'').join('');
 const dots=points.map((p,i)=>p?`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#94749d"/><text x="${p[0]}" y="${p[1]-10}" font-size="11" text-anchor="middle" fill="currentColor">${fmt(data.weeks[i].averageKg,2)}</text>`:'').join('');
 return `<section class="msj-long-trend" style="border:1px solid #e9dfe7;border-radius:14px;padding:12px;margin:12px 0"><h3>近 28 天長期趨勢</h3><p class="muted">${esc(data.start)} ～ ${esc(data.end)} · 不含今天</p><p>${esc(direction)}</p><svg viewBox="0 0 360 125" width="100%" role="img" aria-label="四週平均體重趨勢；每週至少四天量測才繪製">${segments}${dots}${data.weeks.map((_,i)=>`<text x="${45+i*90}" y="118" text-anchor="middle" font-size="11" fill="currentColor">第 ${i+1} 週</text>`).join('')}</svg><div style="overflow-x:auto"><table style="width:100%;font-size:12px;text-align:right;border-collapse:collapse"><thead><tr><th scope="col" style="text-align:left">週別</th><th scope="col">平均體重 kg</th><th scope="col">飲食天數</th><th scope="col">活動天數</th></tr></thead><tbody>${data.weeks.map((w,i)=>`<tr><th scope="row" style="text-align:left;padding:7px 0">第 ${i+1} 週</th><td>${w.weightDays>=4?fmt(w.averageKg,2):'不足'} (${w.weightDays}/7)</td><td>${w.loggedDays}/7</td><td>${w.activityDays}/7</td></tr>`).join('')}</tbody></table></div><p class="muted">有飲食紀錄 ${data.loggedDays}/28 天；其中 ${data.knownCalorieDays} 天已記錄餐點的熱量欄位完整。未記錄不等於沒吃，欄位完整也不代表全日飲食完整。活動天數只代表有紀錄，不代表未記錄的日子沒有活動。</p><p class="muted">本卡為紀錄回顧，不改變 BMR、TDEE、熱量赤字或既有目標。</p></section>`;
}
export async function mountLongTrend(host,db,uid,end){if(!host)return;host.textContent='載入長期趨勢…';try{const before=await accountReadDeadline(()=>db.auth.getUser());if(before.error||before.data?.user?.id!==uid||!host.isConnected)return;const data=await loadLongTrend(db,uid,end);const after=await accountReadDeadline(()=>db.auth.getUser());if(host.isConnected&&!after.error&&after.data?.user?.id===uid)host.innerHTML=renderLongTrend(data);}catch{if(host.isConnected)host.textContent='暫時無法讀取 28 天趨勢，請稍後重新整理。';}}
