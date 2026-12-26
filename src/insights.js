import {loadNutritionTrend,summarizeCoachWeights} from './journey-next.js';
import {mealBreakdown} from './meal-recall.mjs';
import {periodFood} from './journey-review.mjs';
// Read-only insights for My Slim Journey. All date boundaries are Asia/Taipei.
import { calculateNutrition } from './nutrition.js';
import { reportRange, aggregatePeriod } from './period-report.mjs';
import { summarizeDailyMap } from './activity-dedupe.js';
import { trendLineChart, bindTrendSteps } from './trend-charts.js';
const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const val = x => Number.isFinite(Number(x)) ? Number(x) : 0;
const dateTW = (value=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const datePlus = (s,days) => new Date(Date.parse(`${s}T00:00:00Z`)+days*86400000).toISOString().slice(0,10);
const monday = s => {const d=new Date(`${s}T00:00:00Z`);return datePlus(s,-((d.getUTCDay()+6)%7))};
const bounds = (s,days=1) => [new Date(`${s}T00:00:00+08:00`).toISOString(),new Date(`${datePlus(s,days)}T00:00:00+08:00`).toISOString()];
async function all(q){let result=[];for(let page=0;page<20;page++){const {data,error}=await q.range(page*500,page*500+499);if(error)throw error;result.push(...(data||[]));if(!data||data.length<500)return result}throw Error('紀錄過多，請縮短查詢日期範圍')}
const sumItems = meals => {const r={calories:0,protein:0,carbs:0,fat:0};for(const m of meals)for(const x of m.meal_items||[]){r.calories+=val(x.calories);r.protein+=val(x.protein_g);r.carbs+=val(x.carbs_g);r.fat+=val(x.fat_g)}return r};
const actual = rows => rows.filter(x=>x.source!=='planned');
const avg = arr => arr.length?arr.reduce((s,x)=>s+x,0)/arr.length:null;
const fmt = (x,d=1) => x==null?'—':Number(x).toFixed(d);
function delta(now, previous, unit = '', digits = 1) {
 if (now == null || previous == null) return '—';
 const change = Number((now - previous).toFixed(digits));
 return `${change > 0 ? '+' : ''}${fmt(change, digits)}${unit}`;
}
function card(title,html){return `<section class="card insight-card"><h3>${esc(title)}</h3>${html}</section>`}
function insertAfter(anchor,html,id){document.getElementById(id)?.remove();const div=document.createElement('div');div.id=id;div.innerHTML=html;anchor?.insertAdjacentElement('afterend',div)}
function weeklyWeight(logs) {
 const grouped = new Map();
 for (const log of logs) {
  const weight = Number(log.weight_kg);
  if (!Number.isFinite(weight) || weight <= 0) continue;
  const day = dateTW(log.logged_at), week = monday(day);
  if (!grouped.has(week)) grouped.set(week, new Map());
  const days = grouped.get(week);
  const previous = days.get(day);
  if (!previous || Date.parse(log.logged_at)>Date.parse(previous.logged_at) ||
    Date.parse(log.logged_at)===Date.parse(previous.logged_at)&&String(log.id??'').localeCompare(String(previous.id??''))>0)days.set(day,log);
 }
 return new Map([...grouped].map(([week, days]) => [
  week, { weight: avg([...days.values()].map(log => Number(log.weight_kg))), days: days.size }
 ]));
}

function weekSeries(logs, lastMonday, count) {
 const grouped = weeklyWeight(logs);
 return Array.from({ length: count }, (_, index) => {
  const week = datePlus(lastMonday, 7 * (index - count + 1));
  return { week, ...(grouped.get(week) ?? { weight: null, days: 0 }) };
 });
}

const shortDate = day => day.slice(5).replace('-', '/');
const stat = (value, label) => `<div><b>${value}</b><small>${label}</small></div>`;
const summary = (...cells) => `<div class="insight-summary">${cells.join('')}</div>`;
const kg = value => value === null ? '—' : `${fmt(value, 2)} kg`;
const displaySteps = value => value === null ? '—' : value.toLocaleString('zh-TW');

function weightChart(weeks) {
 const recorded = weeks.filter(week => week.weight !== null);
 if (!recorded.length) return '<p class="muted">這段期間沒有體重紀錄。</p>';
 const weights = recorded.map(week => week.weight);
 const low = Math.floor((Math.min(...weights) - 0.15) * 2) / 2;
 const high = Math.ceil((Math.max(...weights) + 0.15) * 2) / 2;
 const points = weeks.map((week, index) => ({
  ...week, x: 42 + 244 * index / (weeks.length - 1),
  y: week.weight === null ? null : 100 - 80 * (week.weight - low) / (high - low)
 }));
 const lines = points.slice(1).map((point, index) => {
  const prior = points[index];
  return point.y === null || prior.y === null ? '' : `<line x1="${prior.x}" y1="${prior.y}" x2="${point.x}" y2="${point.y}" stroke="#886991" stroke-width="2"/>`;
 }).join('');
 const dots = points.map(point => point.y === null ? '' : `<circle cx="${point.x}" cy="${point.y}" r="3.2" fill="#886991">
  <title>${point.week} · ${kg(point.weight)} · ${point.days} 天</title></circle>`).join('');
 return `<svg viewBox="0 0 310 125" width="100%" role="img" aria-label="週平均體重折線圖，詳細數值見下方表格">
  <g fill="#65585a" font-size="10">
  <text x="2" y="24">${fmt(high)}</text><text x="2" y="103">${fmt(low)}</text>
  <text x="42" y="119">${shortDate(weeks[0].week)}</text>
  <text x="286" y="119" text-anchor="end">${shortDate(weeks.at(-1).week)}</text></g>
  <path d="M42 20H286 M42 60H286 M42 100H286" stroke="#e8e0e4"/>${lines}${dots}
 </svg>`;
}

function stageReview(weeks, today, profile) {
 const stage = [...(profile?._stages || [])]
  .filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.target_date) && entry.target_date >= today && Number(entry.target_weight_kg) > 0)
  .sort((a, b) => a.target_date.localeCompare(b.target_date))[0];
 if (!stage) return '<p class="muted">目前沒有進行中的階段，可在 Coach 新增。</p>';
 const finished = weeks.slice(0, -1);
 const latest = [...weeks].reverse().find(week => week.days >= 3);
 const comparison = latest
  ? `<p>最近一個至少記錄 3 天的週平均為 <b>${kg(latest.weight)}</b>（${shortDate(latest.week)} 起）。與階段目標相差 ${kg(Math.abs(latest.weight - Number(stage.target_weight_kg)))}。</p>`
  : '<p class="muted">累積同一週至少 3 天的紀錄後，會用週平均與階段目標比較。</p>';
 const recent = finished.slice(-3);
 let observed = '<p class="muted">最近 3 個完整週各有至少 3 天紀錄後，會顯示觀察到的每週變化。</p>';
 if (recent.length === 3 && recent.every(week => week.days >= 3)) {
  const perWeek = (recent[2].weight - recent[0].weight) / 2;
  observed = `<p>最近 3 個完整週觀察到的平均變化為 <b>${delta(perWeek, 0, ' kg／週', 2)}</b>。</p>`;
 }
 return `<p><b>${esc(stage.stage_name || '目前階段')}</b> · ${Number(stage.target_weight_kg)} kg · ${esc(stage.target_date)}</p>${comparison}${observed}`;
}

export async function renderWeightInsights(db, uid, profile, windowData) {
 const anchor = $('anWeightChart');
 if (!anchor) return;
 const today = windowData?.date||dateTW(), lastMonday = monday(today);
 const [from] = bounds(datePlus(lastMonday, -105)), [, to] = bounds(today);
 const logs = windowData?.logs??await all(db.from('weight_logs').select('id,weight_kg,logged_at').eq('user_id', uid)
  .gte('logged_at', from).lt('logged_at', to).order('logged_at').order('id'));
 if (!document.contains(anchor)) return;
 const weeks = weekSeries(logs, lastMonday, 16);
 const current = weeks.at(-1), previous = weeks.at(-2);
 const change = current.days >= 3 && previous.days >= 3 ? delta(current.weight, previous.weight, ' kg', 2) : '—';
 const chartId = 'anWeeklyWeightChart';
 const history = weeks.slice().reverse().map(week => `<tr><td>${week.week}</td><td>${kg(week.weight)}</td><td>${week.days}/7</td></tr>`).join('');
 insertAfter(anchor.closest('section'), card('週平均體重 · 截至 '+shortDate(today),
  `${summary(stat(kg(current.weight), '所選週平均'), stat(kg(previous.weight), '前週平均'), stat(change, '與前週差異'))}
  <label>圖表期間<select id="anWeightWeeks"><option value="8">最近 8 週</option><option value="16">最近 16 週</option></select></label>
  <div id="${chartId}">${weightChart(weeks.slice(-8))}</div>
  <p class="muted">週一開始，每天採最新一筆。兩週各至少記錄 3 天才顯示差異。</p>
  <details><summary>查看各週數值</summary><div class="insight-scroll"><table class="insight-table">
  <thead><tr><th>週一日期</th><th>平均體重</th><th>記錄天數</th></tr></thead><tbody>${history}</tbody></table></div></details>`)
  + card('階段進度',stageReview(weeks,today,profile)), 'insightWeight');
 anchor.closest('section').before($('insightWeight'));
 $('anWeightWeeks').onchange = event => { $(chartId).innerHTML = weightChart(weeks.slice(-Number(event.currentTarget.value))); };
}
function activityTotal(logs) {
 const days=[...summarizeDailyMap(logs).values()];const steps=days.map(d=>d.steps).filter(v=>v!==null);
 return {count:days.reduce((s,d)=>s+d.workouts.length,0),minutes:days.reduce((s,d)=>s+d.minutes,0),steps:steps.length?steps.reduce((s,v)=>s+v,0):null};
}

function activityDays(logs, week) {
 return Array.from({ length: 7 }, (_, index) => {
  const day = datePlus(week, index);
  return { day, ...activityTotal(logs.filter(log => dateTW(log.logged_at) === day)) };
 });
}

function dayBars(days, measure, { target = null, unit = '分' } = {}) {
 const max = Math.max(1, ...days.map(day => day[measure] ?? 0));
 const scale = target > 0 ? Math.max(target, ...days.map(day => day[measure] ?? 0)) : max;
 return `<div class="insight-bars">${days.map(day => {
  const value = day[measure], width = value == null ? 0 : Math.min(100, Math.max(0, value / scale * 100));
  const over = value != null && target > 0 && value > target;
  const state = measure === 'calories' ? day.calorieState : measure === 'burnedCalories' ? day.burnState : null;
  const text = value == null ? (state === 'incomplete' ? '資料不完整' : '未記錄') : `${Math.round(value)} ${unit}`;
  const mark = target > 0 ? target / scale * 100 : null;
  return `<div class="insight-bar-row${over ? ' is-over-target' : ''}"><span>${shortDate(day.day)}</span><div class="insight-track" aria-hidden="true"><div class="insight-fill" style="width:${width}%"></div>${mark !== null ? `<i class="insight-target-mark" style="left:${mark}%"></i>` : ''}</div><b>${text}${over ? '<small>超標</small>' : ''}</b></div>`;
 }).join('')}</div>`;
}

const activityQuery = (db, uid, from, to) => db.from('activity_logs').select('activity_type,logged_at,duration_minutes,steps,calories_burned,notes,created_at')
 .eq('user_id', uid).gte('logged_at', from).lt('logged_at', to).order('id');

export async function renderActivityInsights(db, uid) {
 const anchor = $('anActivityStats');
 if (!anchor) return;
 const today = dateTW(), week = monday(today), [from] = bounds(week), [, to] = bounds(today);
 const logs = await all(activityQuery(db, uid, from, to));
 if (!document.contains(anchor)) return;
 const total = activityTotal(logs);
 const days = activityDays(logs, week).map(day => ({ ...day, minutes: day.count ? day.minutes : null }));
 const section = anchor.closest('section');
 insertAfter(section, card(`本週活動 · ${shortDate(week)}–${shortDate(datePlus(week, 6))}`,
  summary(stat(total.count, '活動紀錄'), stat(total.minutes, '累計分鐘'), stat(displaySteps(total.steps), '紀錄步數'))
  + '<h4>每日運動分鐘</h4>' + dayBars(days, 'minutes')
  + '<h4>每日步數</h4>' + dayBars(days, 'steps', { unit: '步' })
  + '<p class="muted">有 Apple 健康每日摘要時，步數以摘要總數為準；否則加總當日有填寫的活動步數。</p>'), 'insightActivity');
 section.before($('insightActivity'));
 anchor.style.display = 'none';
}

const reportMetrics={calories:['攝取熱量','kcal',0],protein:['蛋白質','g',1],carbs:['碳水','g',1],fat:['脂肪','g',1],weight:['體重','kg',2],bodyFat:['體脂率','%',1],steps:['步數','步',0],total:['Apple 總消耗','kcal',0],active:['Apple 活動熱量','kcal',0],workoutCalories:['個別運動消耗','kcal',0],minutes:['運動時間','分',0]};
const foodMetrics=['calories','protein','carbs','fat'];
function reportValue(value,k){const [,unit,digits]=reportMetrics[k];return value===null?'—':`${Number(value).toLocaleString('zh-TW',{maximumFractionDigits:digits})} ${unit}`;}
function averageDiff(a,b,k){
 const [,unit,digits]=reportMetrics[k];
 const minimum=['weight','bodyFat'].includes(k)?3:1;
 if(a.days<minimum||b.days<minimum)return '—';
 return delta(a.average,b.average,k==='bodyFat'?' 個百分點':' '+unit,digits);
}
function periodBody(current,prior,range,goal,mode,meals){
 const period=mode==='month'?'月':mode==='recent'?'7 天':'週';
 const dateLabel=(a,b)=>{
   if(a===b)return '本期還沒有完整的一天';
   const last=datePlus(b,-1);
   return a.replaceAll('-','/')+' – '+last.slice(a.slice(0,4)===last.slice(0,4)?5:0).replaceAll('-','/');
 };
 const cells=['calories','total','weight','bodyFat','steps','minutes'].map(k=>{
   const {average,days}=current.summary[k];
   return `<button type="button" data-daily="${k}" aria-controls="anReportDays">
     <span>${reportMetrics[k][0]}</span><b>${reportValue(average,k)}</b>
     <small>${days} / ${current.days} 天有紀錄</small></button>`;
 });
 const comparison=Object.keys(reportMetrics).map(k=>{
   const a=current.summary[k],b=prior.summary[k];
   return `<tr><th scope="row">${reportMetrics[k][0]}</th><td>${reportValue(a.average,k)}<small>${a.days}/${current.days} 天</small></td>
     <td>${reportValue(b.average,k)}<small>${b.days}/${prior.days} 天</small></td><td>${averageDiff(a,b,k)}</td></tr>`;
 }).join('');
 const dates=`<p class="report-dates">${dateLabel(range.start,range.end)}${range.current&&current.days?' · 統計至昨天':''}</p>`;
 if(!current.days)return `<div class="msj-period-results">${dates}<p class="food-empty">今天的紀錄在首頁。切換到近 7 天，查看昨天以前的資料。<button type="button" data-recent-report>查看近 7 天</button></p></div>`;
 return `<div class="msj-period-results">${dates}
   <div class="report-average-title"><h3>每日平均</h3><small>點選卡片看每日變化</small></div>
   <div class="report-averages" role="group" aria-label="選擇每日變化指標">${cells.join('')}</div>
   ${periodFood(current,meals)}
   ${mealBreakdown(meals,range.start,range.end)}
   <div class="report-metric-picker"><h3>每日變化</h3>
    <select id="anReportMetric" aria-label="每日變化指標">${Object.entries(reportMetrics).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('')}</select></div>
   <div data-mean-difference></div><div id="anReportDays"></div>
   <p class="muted" data-reading-hint></p>
   <details><summary>與前${period}比較（日平均）</summary>
     <p class="muted">前期 ${dateLabel(range.prior,range.priorEnd)}${range.current&&mode!=='recent'?' · 只比已結束天數':''}</p>
     <div class="insight-scroll"><table class="insight-table msj-period-table"><thead><tr><th>指標</th><th>本期</th><th>前期</th><th>差異</th></tr></thead><tbody>${comparison}</tbody></table></div>
     <p class="muted">平均只計入有數值的日期。體重與體脂兩期都量滿 3 天才顯示差異。記錄天數不同時，平均差可能受漏記影響。</p>
   </details>
   <details><summary>本期累計 · 飲食 ${current.mealCount} 筆 · 運動 ${current.workouts} 筆</summary>
    ${summary(...['calories','protein','carbs','fat','steps','total','active','minutes'].map(k=>
      stat(reportValue(current.summary[k].sum,k),`${reportMetrics[k][0]}合計 · ${current.summary[k].days}/${current.days} 天`)))}
    <p class="muted">熱量待補 ${current.incompleteDays} 天。Apple 總消耗已包含活動熱量，個別運動不重複加總。</p>
   </details></div>`;
}
export function renderReportInsights(db,uid,profile={},latestWeight=null,openDay){
 const anchor=$('anReport'),picker=$('anWeekStart');if(!anchor||!picker)return;
 const today=dateTW();picker.value=today;
 const toolbar=document.createElement('div');toolbar.className='date-toolbar report-nav';
 toolbar.innerHTML='<button type="button" class="date-step" data-offset="-1" id="anReportBack" aria-label="上一期"></button><button type="button" class="date-step" id="anReportForward" aria-label="下一期"></button><button type="button" class="date-today" id="anReportCurrent">本期</button>';
 const back=toolbar.querySelector('#anReportBack'),currentBtn=toolbar.querySelector('#anReportCurrent'),forward=toolbar.querySelector('#anReportForward');
 const label=picker.closest('label');
 label.before(toolbar);label.classList.add('date-trigger','overview-date');back.after(label);
 const modes=Array.from(anchor.closest('section').querySelectorAll('[data-report-mode]'));
 let mode=modes.some(el=>el.dataset.reportMode==='recent')?'recent':'week',request=0,range,metric='calories';
 async function render(){
  const rev=++request;
  range=reportRange(mode,picker.value,today);
  const chosen=range,recent=mode==='recent';
  picker.max=recent?datePlus(today,-1):today;
  picker.value=recent?datePlus(chosen.end,-1):chosen.start;
  const caption=picker.closest('label').querySelector('[data-report-picker]');
  if(caption){
    const day=picker.value.replaceAll('-','/');
    caption.textContent=recent?'截至 '+day:mode==='month'?day.slice(0,7):day+' 起';
    picker.setAttribute('aria-label',recent?'選擇結束日期':mode==='month'?'選擇月份內任一天':'選擇週內任一天');
  }
  currentBtn.hidden=chosen.current;
  forward.disabled=chosen.current;
  anchor.innerHTML='<p class="muted" role="status">讀取中…</p>';
  const live=()=>rev===request&&anchor.isConnected;
  try{
   const from=bounds(chosen.prior)[0],to=bounds(chosen.end)[0];
   const monthly=mode==='month'&&chosen.days>0;
   const [meals,weights,activities,overview,trend]=await Promise.all([
    all(db.from('meals').select('id,meal_type,source,eaten_at,meal_items(food_name,quantity,calories,protein_g,carbs_g,fat_g)').eq('user_id',uid).gte('eaten_at',from).lt('eaten_at',to).order('id')),
    all(db.from('weight_logs').select('id,weight_kg,body_fat_pct,logged_at').eq('user_id',uid).gte('logged_at',from).lt('logged_at',to).order('id')),
    all(db.from('activity_logs').select('id,activity_type,logged_at,duration_minutes,steps,calories_burned,resting_calories,total_calories,created_at,notes').eq('user_id',uid).gte('logged_at',from).lt('logged_at',to).order('id')),
    monthly?import('./month-overview.mjs'):null,
    monthly&&!chosen.current?loadNutritionTrend(db,uid,today).catch(()=>null):null
   ]);
   if(!live())return;
   const data={meals,weights,activities};
   const a=aggregatePeriod(chosen.start,chosen.end,data),b=aggregatePeriod(chosen.prior,chosen.priorEnd,data);
   const goal=calculateNutrition({...profile,_weightTrend:undefined},latestWeight?.weight_kg);
   const target=goal.ready?goal.calorieTarget:null;
   anchor.innerHTML=periodBody(a,b,chosen,target,mode,meals);
   if(monthly){
     const baseline=chosen.current?summarizeCoachWeights(weights,datePlus(today,-14),datePlus(today,-7),today):trend;
     const plan=calculateNutrition({...profile,_weightTrend:baseline},latestWeight?.weight_kg,today);
     anchor.querySelector('.report-dates').insertAdjacentHTML('afterend',overview.monthOverview(chosen,a.daily,meals,activities,plan,profile,today));
   }
   for(const button of anchor.querySelectorAll('[data-review-date]'))button.onclick=()=>{
     if(live())openDay?.(button.dataset.reviewDate);
   };
   const gaps=anchor.querySelector('[data-filter-gaps]');
   if(gaps)gaps.onclick=()=>{
     const only=gaps.getAttribute('aria-pressed')!=='true';
     gaps.setAttribute('aria-pressed',String(only));
     gaps.textContent=only?'顯示所有日期':'只看待確認';
     for(const row of anchor.querySelectorAll('[data-review-date]'))row.hidden=only&&!row.hasAttribute('data-review-gap');
   };
   const select=anchor.querySelector('#anReportMetric'),host=anchor.querySelector('#anReportDays');
   if(!select){
     const recentButton=anchor.querySelector('[data-recent-report]');
     if(recentButton)recentButton.onclick=()=>modes.find(btn=>btn.dataset.reportMode==='recent')?.click();
     return;
   }
   select.value=metric;
   const shortcuts=anchor.querySelectorAll('[data-daily]');
   for(const btn of shortcuts)btn.onclick=()=>{
     if(!live())return;
     select.value=btn.dataset.daily;
     draw();
     select.focus({preventScroll:true});
     select.closest('.report-metric-picker').scrollIntoView({block:'start'});
   };
   bindTrendSteps(host);
   function draw(){
     const k=metric=select.value,food=foodMetrics.includes(k);
     for(const btn of shortcuts)btn.setAttribute('aria-pressed',String(btn.dataset.daily===k));
     const [name,unit]=reportMetrics[k];
     const x=a.summary[k],y=b.summary[k];
     anchor.querySelector('[data-mean-difference]').innerHTML=`<span>日均 <b>${reportValue(x.average,k)}</b><small>${x.days} 天</small></span>
       <span>比前期 <b>${averageDiff(x,y,k)}</b><small>${y.days} 天</small></span>`;
     anchor.querySelector('[data-reading-hint]').textContent=food?'點日期查看或補登。— 表示未記錄。'+(k==='calories'&&target?'刻度參考目前設定 '+Math.round(target)+' kcal。':''):
       k==='weight'||k==='bodyFat'?'取每天最後一筆有效量測。兩期都量滿 3 天才顯示平均差。':'缺少資料的日期不列入平均。';
     if(k==='weight'||k==='bodyFat'){
       host.innerHTML=trendLineChart(a.daily.map(d=>({date:d.day,value:d[k]})),{unit,label:name,panel:true,color:k==='weight'?'#80564e':'#ae6474'});
       return;
     }
     host.innerHTML=dayBars(a.daily,k,{unit,target:k==='calories'?target:null});
     if(!food)return;
     host.querySelectorAll('.insight-bar-row').forEach((el,i)=>{
       const d=a.daily[i];
       const value=d[k]===null?(d.meals?'待補':'—'):reportValue(d[k],k);
       el.querySelector('b').textContent=value;
       if(!openDay)return;
       const button=document.createElement('button');
       button.type='button';button.className=el.className;button.dataset.reportDay=d.day;
       button.setAttribute('aria-label',d.day+' '+name+' '+(value==='—'?'未記錄':value)+'，查看飲食');
       button.append(...el.childNodes);
       button.onclick=()=>{if(live())openDay(d.day);};
       el.replaceWith(button);
     });
   }
   select.onchange=draw;draw();
  }catch{
   if(live()){
     anchor.innerHTML='<p role="status" class="muted">報表暫時無法載入。</p><button type="button" data-report-retry>重新讀取</button>';
     anchor.querySelector('[data-report-retry]').onclick=render;
   }
  }
 }
 picker.onchange=render;
 back.onclick=()=>{picker.value=range.previous;return render();};
 forward.onclick=()=>{picker.value=range.forward;return render();};
 currentBtn.onclick=()=>{picker.value=today;return render();};
 modes.forEach(btn=>btn.onclick=()=>{
   if(range?.current)picker.value=today;
   mode=btn.dataset.reportMode;
   modes.forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
   return render();
 });
 return render();
}
