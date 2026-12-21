const when=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const known=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const md=date=>date.slice(5).replace('-','/');

const shiftDay=(d,n)=>new Date(Date.parse(d+'T00:00Z')+86400000*n).toISOString().slice(0,10);
const available=v=>known(v)?v:null;
export function healthDay(activity,date,weights,fats){
  const fields=activity==null?[null,null,null,null]:[
    available(activity.dailySteps),available(activity.activeCalories),
    available(activity.dailyResting)??available(activity.totalResting),available(activity.totalCalories)
  ];
  const status=fields.map((v,i)=>activity==null?null:v!==null||i===2&&activity.hasResting===true);
  const measurements=[weights,fats].map(map=>map==null?null:available(map.get(date)));
  const count=status.filter(Boolean).length;
  return {values:[...fields,...measurements],count,read:activity!=null,
    status:[...status,weights==null?null:measurements[0]!==null,fats==null?null:measurements[1]!==null]};
}

const dayTW=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const clockTW=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function activityStatus(activity,date,today=dayTW.format(new Date())){
  if(activity==null)return {kind:'error',label:'讀取失敗',hint:'請點更新重試'};
  const {count,values,status}=healthDay(activity,date);
  const [,active,resting,total]=values;
  const conflict=total!==null&&((active!==null&&active>total+1)||(resting!==null&&resting>total+1)||
    (active!==null&&resting!==null&&Math.abs(active+resting-total)>1));
  if(conflict)return {kind:'check',label:'熱量待核對',hint:'活動與靜態熱量和總消耗不一致，請在手機同步後再更新。'};
  if(!count)return date>today?{kind:'future',label:'尚未到期',hint:''}:
    {kind:'empty',label:'尚無活動摘要',hint:activity.workouts?.length?'已有運動紀錄，尚未收到 Apple 全天摘要。':'手機同步後，點更新讀取雲端紀錄。'};
  if(count<4){
    const missing=['步數','活動熱量','靜態熱量','總消耗'].filter((_,i)=>!status[i]);
    return {kind:'partial',label:count+'/4 項',hint:'待同步 · '+missing.join('、')};
  }
  return {kind:'ready',label:date===today?'今日累計 4/4':'已取得 4/4 項',hint:''};
}

export function healthPanel(activity,date,weights,fats){
  const {values,status}=healthDay(activity,date,weights,fats);
  const names=['步數','活動熱量','靜態熱量','總消耗','體重','體脂'];
  const units=[' 步',' kcal',' kcal',' kcal',' kg','%'];
  const {kind,label,hint}=activityStatus(activity,date);
  const cells=names.map((name,i)=>{
    const v=values[i],ok=status[i];
    const desc=ok==null?'無法讀取':!ok?'尚無紀錄':v===null?'有紀錄':fmt.format(v)+units[i];
    return `<span class="${ok?'has-value':''}">${name}<b>${desc}</b></span>`;
  }).join('');
  const dates=Array.from({length:7},(_,i)=>shiftDay(date,i-6));
  const coverage=activity?.days instanceof Map?`<section class="sync-week" aria-label="近七天活動資料">
    <strong>近 7 天 · 活動資料</strong>
    <div>${dates.map(d=>{
      const day=healthDay(d===date?activity:activity.days.get(d)||{},d,weights,fats);
      const check=activityStatus(d===date?activity:activity.days.get(d)||{},d).kind==='check';
      return `<button type="button" data-health-day="${d}" aria-pressed="${d===date}"
        aria-label="${md(d)}，4 項活動資料中有 ${day.count} 項${check?"，熱量待核對":""}"><small>${Number(d.slice(8))}</small>
        <span aria-hidden="true">${day.status.slice(0,4).map(x=>`<i class="${x?'received':''}"></i>`).join('')}</span>
        <b>${check?"核對":day.count+"/4"}</b></button>`;
    }).join('')}</div>
    <small>點日期查看。依序為步數、活動熱量、靜態熱量和總消耗。</small>
  </section>`:'';
  return `<details class="journey-sync" data-state="${kind}"><summary><span>Apple 健康 · ${md(date)} ${label}</span>
    ${hint?`<small class="health-gaps">${hint}</small>`:''}<small id="homeHealthStatus" role="status">讀取帳號同步時間…</small></summary>
    <div>${cells}</div>${coverage}
    <p>體重與體脂包含手動紀錄。同步時間適用於整個帳號。</p>
    <p>使用 Conduit 時，先在手機同步，再點「更新」。</p>
    <button type="button" id="homeHealthShortcut">執行 Apple Fitness 捷徑</button>
  </details>`;
}

export function syncLabel(tokens,now=Date.now()){
  if(!tokens.length)return '查無啟用中的同步連線';
  let success=0,failure=0;
  for(const token of tokens){
    const at=Date.parse(token.last_sync_at),used=Date.parse(token.last_used_at);
    if(Number.isFinite(at)&&at<=now+60000)success=Math.max(success,at);
    if(token.last_sync_error&&Number.isFinite(used)&&used<=now+60000)failure=Math.max(failure,used);
  }
  if(!success)return failure?'最近同步未完成 · 尚無成功紀錄':'已連線 · 尚無成功同步紀錄';
  const today=dayTW.format(now),date=dayTW.format(success);
  const stamp=date===today?'今天 '+clockTW.format(success):
    date===shiftDay(today,-1)?'昨天 '+clockTW.format(success):when.format(success);
  return (failure>success?'同步未完成 · 上次成功 ':'帳號同步 · ')+stamp;
}
const syncReads=new WeakMap();
export async function refreshSyncStamp(db,uid,el){
  if(!el)return;
  const token={};syncReads.set(el,token);
  const current=()=>el.isConnected&&syncReads.get(el)===token;
  try{
    const {data,error}=await db.from('health_sync_tokens').select('last_sync_at,last_used_at,last_sync_error')
      .eq('user_id',uid).is('revoked_at',null).order('last_used_at',{ascending:false,nullsFirst:false}).limit(100);
    if(error)throw error;
    if(current())el.textContent=syncLabel(data||[]);
  }catch{if(current())el.textContent='暫時無法讀取同步時間';}
}
export function periodFood(period,meals){
  if(!period.days)return '<p class="food-empty">本期今天開始，已結束的日期會在這裡顯示。</p>';
  const pending=new Map();
  const tw=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
  for(const m of meals)if(m.source==='planned'&&Number.isFinite(Date.parse(m.eaten_at))){
    const key=tw.format(Date.parse(m.eaten_at));pending.set(key,(pending.get(key)||0)+1);
  }
  const daily=period.daily;
  const metrics=[['protein','蛋白質'],['carbs','碳水'],['fat','脂肪']];
  const count=daily.filter(d=>!d.meals).length;
  const outstanding=daily.reduce((sum,d)=>sum+(pending.get(d.day)||0),0);
  const chips=metrics.map(([key,name])=>{
    const s=period.summary[key];
    return `<span>${name}<b>${known(s.average)?fmt.format(s.average)+' g':'—'}</b><small>${s.days} 天有數值</small></span>`;
  }).join('');
  const gaps=daily.filter(d=>!d.meals||(pending.get(d.day)||0)||['calories','protein','carbs','fat'].some(k=>!known(d[k])));
  const filter=gaps.length&&gaps.length<daily.length?'<button type="button" data-filter-gaps aria-pressed="false">只看待確認</button>':'';
  const rows=daily.map(d=>{
    const planned=pending.get(d.day)||0;
    const day='日一二三四五六'[new Date(d.day+'T00:00:00Z').getUTCDay()];
    const intake=known(d.calories)?fmt.format(d.calories)+' kcal':d.meals?'熱量待補':'未記錄';
    const status=(d.meals?d.meals+' 筆已吃':'')+(planned?(d.meals?' · ':'')+planned+' 筆未吃':'');
    const missing=Object.entries({protein:'蛋白質',carbs:'碳水',fat:'脂肪'}).filter(([k])=>!known(d[k])).map(([,label])=>label);
    const more=!d.meals?'查看當天':(known(d.protein)?'蛋白質 '+fmt.format(d.protein)+' g':'')+
      (missing.length?(known(d.protein)?' · ':'')+missing.join('、')+'待補':'');
    return `<button type="button" data-review-date="${d.day}" ${gaps.includes(d)?'data-review-gap':''}><span>${md(d.day)} 週${day}<small>${status||'新增飲食'}</small></span><span>${intake}<small>${more}</small></span><i aria-hidden="true">›</i></button>`;
  }).join('');
  return `<section class="period-food"><h3>飲食回顧 · ${period.mealDays}／${period.days} 天有記錄</h3>
  <p>每日平均只計入已吃且有數值的日期</p><div>${chips}</div>
  <details><summary>逐日查看與補登${count?' · '+count+' 天未記錄':''}${outstanding?' · '+outstanding+' 筆未吃':''}</summary>
    ${gaps.length?' <div class="review-filter"><small>待確認 '+gaps.length+' 天 · 未記錄、未吃或營養待補</small>'+filter+'</div>':''}
    ${rows}</details></section>`;
}
