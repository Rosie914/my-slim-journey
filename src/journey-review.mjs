const when=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const known=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const md=date=>date.slice(5).replace('-','/');

export function healthPanel(activity,date,weights,fats){
  const metric=key=>activity==null?null:known(activity[key]);
  const fields=[['步數',metric('dailySteps')],['活動熱量',metric('activeCalories')],['靜態熱量',activity?.hasResting||metric('totalResting')],['總消耗',metric('totalCalories')],['體重',weights?.has(date)],['體脂',fats?.has(date)]];
  const label=activity==null?'讀取失敗':fields.slice(0,4).every(([,v])=>v)?'活動資料齊全':fields.slice(0,4).some(([,v])=>v)?'部分活動資料':'尚無活動摘要';
  return `<details class="journey-sync"><summary><span>Apple 健康 · ${md(date)} ${label}</span><small id="homeHealthStatus" role="status">讀取最近同步時間…</small></summary>
    <div>${fields.map(([name,v])=>`<span class="${v?'has-value':''}">${name}<b>${v==null?'無法讀取':v?'有紀錄':'尚無紀錄'}</b></span>`).join('')}</div>
    <p>上方時間是帳號最近收到同步資料的時間。所選日的體重與體脂也包含手動紀錄。</p>
    <p>「更新」會重新讀取雲端資料。使用 Conduit 時，請在手機完成同步後再更新。</p>
    <button type="button" id="homeHealthShortcut">執行 Apple Fitness 捷徑</button>
  </details>`;
}
export async function refreshSyncStamp(db,uid,el){
  if(!el)return;
  try{
    const {data,error}=await db.from('health_sync_tokens').select('last_sync_at')
      .eq('user_id',uid).is('revoked_at',null).not('last_sync_at','is',null).order('last_sync_at',{ascending:false}).limit(1);
    if(error)throw error;
    const stamp=Date.parse(data?.[0]?.last_sync_at);
    if(el.isConnected)el.textContent=Number.isFinite(stamp)?'帳號最近同步 '+when.format(stamp):'尚無有效連線的同步時間';
  }catch{if(el.isConnected)el.textContent='暫時無法讀取同步時間';}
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
  const rows=daily.map(d=>{
    const planned=pending.get(d.day)||0;
    const day='日一二三四五六'[new Date(d.day+'T00:00:00Z').getUTCDay()];
    const intake=known(d.calories)?fmt.format(d.calories)+' kcal':d.meals?'熱量待補':'未記錄';
    const status=(d.meals?d.meals+' 筆已吃':'')+(planned?(d.meals?' · ':'')+planned+' 筆未吃':'');
    return `<button type="button" data-review-date="${d.day}"><span>${md(d.day)} 週${day}<small>${status||'新增飲食'}</small></span><span>${intake}<small>${known(d.protein)?'蛋白質 '+fmt.format(d.protein)+' g':d.meals?'蛋白質待補':'查看當天'}</small></span><i aria-hidden="true">›</i></button>`;
  }).join('');
  return `<section class="period-food"><h3>飲食回顧 · ${period.mealDays}／${period.days} 天有記錄</h3>
  <p>每日平均只計入已吃且有數值的日期</p><div>${chips}</div>
  <details><summary>逐日查看與補登${count?' · '+count+' 天未記錄':''}${outstanding?' · '+outstanding+' 筆未吃':''}</summary>${rows}</details></section>`;
}
