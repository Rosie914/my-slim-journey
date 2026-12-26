import {weekMarkup,metricPreference,metrics,calendarValues,calendarMarkup,mondayIndex} from './value-calendar.mjs';
import {summarizeDay} from './activity-dedupe.js';
import {dateToolbar,paintDateToolbar,measurementDrafts} from './date-toolbar.mjs';
import {lastWorkout,workoutDrafts} from './workout-draft.mjs';
import {refreshSyncStamp,activityStatus} from './journey-review.mjs';
import {readWorkoutFavorites,saveWorkoutFavorite,removeWorkoutFavorite,favoriteWorkoutChoices} from "./workout-favorites.mjs";
import {durationWheelMarkup,mountDurationWheel} from "./duration-wheel.mjs";
import "./duration-wheel.css";
import {workoutChoices,similarWorkout} from "./quick-entry.mjs";
import "./quick-entry.css";
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDate = (date=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
const n=v=>Number(v||0);
const fmt=(v,digits=1)=>n(v).toFixed(digits);
const weekStart=date=>{const d=new Date(`${date}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};
const dateTime=date=>new Date(`${date}T12:00:00+08:00`).toISOString();
const dateStart=date=>new Date(`${date}T00:00:00+08:00`).toISOString();
const shiftDay=(date,offset)=>{const d=new Date(`${date}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
const shiftMonth=(month,offset)=>{const d=new Date(`${month}-01T00:00:00Z`);d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,7)};
async function rows(db,table,uid,column,from,to){
 const recent=!from&&!to, result=[]; const pageSize=recent?30:500;
 for(let page=0;page<(recent?1:20);page++){
  let q=db.from(table).select('*').eq('user_id',uid).order(column,{ascending:false}).order('id',{ascending:false});if(from)q=q.gte(column,from);if(to)q=q.lt(column,to);
  if(recent&&table==='activity_logs')q=q.neq('activity_type','Apple 健康每日摘要').neq('activity_type','Apple 健康');
  const {data,error}=await q.range(page*pageSize,(page+1)*pageSize-1);if(error)throw error;result.push(...(data||[]));
  if(recent||!data||data.length<pageSize)return result.sort((a,b)=>Date.parse(b[column])-Date.parse(a[column])||String(b.id).localeCompare(String(a.id)));
 }throw Error('紀錄過多，請縮短查詢日期範圍');
}
export function renderAnalytics(tab){
 if(tab==='weight')return `<section class="card an-activity-calendar-card">${dateToolbar('anWeight')}<div id="anWeightCalendar" class="an-calendar-grid" aria-label="選擇體重紀錄日期"></div><div class="an-calendar-footer"><span id="anWeightSelected" aria-live="polite"></span></div><p class="muted an-calendar-legend">● 有體重紀錄</p></section><section class="card an-day-card an-weight-day-card"><div id="anWeightEditor">
 <header class="measure-heading"><h2 id="anWeightDayTitle">體重紀錄</h2><time id="measureDate"></time></header>
 <form id="anWeightForm" class="an-form an-weight-form">
  <input name="logged_at" type="hidden">
  <label>體重<span><input name="weight_kg" type="number" inputmode="decimal" min="25" max="250" step="0.1" required placeholder="—"><b>kg</b></span></label>
  <label>體脂率 <small>選填</small><span><input name="body_fat_pct" type="number" inputmode="decimal" min="0.1" max="99.9" step="0.1" placeholder="—"><b>%</b></span></label>
  <button type="submit">儲存體重</button><button type="button" id="anWeightCancel" class="an-secondary" hidden>取消修改</button><p id="anWeightStatus" class="muted" role="status"></p></form></div><div id="anWeightStats" class="an-weight-summary"></div><div id="anWeightHistory" class="an-record-list"></div></section><section class="card"><details id="anWeightTrend"><summary>查看體重折線趨勢</summary><div class="an-section-head"><h3>最近紀錄</h3><span id="anWeightCount" class="muted"></span></div><div id="anWeightChart" class="an-chart-wrap"><p class="muted">讀取中…</p></div></details><p class="muted">單日體重波動不代表脂肪增減，請搭配長期趨勢觀察。</p></section>`;
 if(tab==='activity')return `<section class="card an-activity-calendar-card">${dateToolbar('anActivity')}<div id="anActivityCalendar" class="an-calendar-grid" aria-label="選擇運動日期"></div><div class="an-calendar-footer"><span id="anActivitySelected" aria-live="polite"></span></div><p id="anActivityLoadStatus" class="muted an-activity-load-status" role="status"></p><p class="muted an-calendar-legend">● 有活動紀錄</p><p id="anActivitySyncStatus" class="muted an-activity-sync-status" role="status">讀取 Apple 健康同步狀態…</p></section><section class="card an-day-card an-activity-day-card"><div class="an-section-head"><div><p class="an-eyebrow">每日活動</p><h2 id="anActivityDayTitle">當日運動</h2></div><div class="an-head-actions"><button type="button" id="anActivityRefresh" class="an-refresh-button" aria-label="重新讀取 Apple 健康資料"> 更新</button><details id="anActivityEditor" class="an-activity-editor"><summary><span>＋ 新增</span><span>收合運動表單</span></summary><form id="anActivityForm" class="an-form"><label>活動類型<input name="activity_type" required maxlength="80" placeholder="例如：快走、飛輪、重量訓練"></label><input name="logged_at" type="hidden">${durationWheelMarkup()}<button type="button" class="an-save-favorite" id="anSaveWorkoutFavorite">☆ 收藏此運動及時間</button><details class="workout-details"><summary>熱量、步數與備註（選填）</summary><label>消耗熱量（kcal，選填）<input name="calories_burned" type="number" min="0" step="1"></label><label>步數（選填）<input name="steps" type="number" min="0" step="1"></label><label>備註（選填）<input name="notes" maxlength="300" placeholder="例如：輕鬆強度"></label></details><button type="submit">儲存活動</button><button type="button" id="anActivityCancel" class="an-secondary" hidden>取消修改</button><p id="anActivityStatus" class="muted" role="status"></p></form></details></div></div><div id="anActivityStats" class="an-activity-day-stats"></div><section class="an-quick-workouts" aria-label="快速新增運動"><h3>快速新增運動</h3><div id="anActivityQuick"></div><p id="anWorkoutFavoriteStatus" class="muted an-favorite-status" role="status"></p><p class="muted">左右滑動查看更多 · 收藏保存在此裝置。</p></section><p id="anActivityDataNotice" class="muted an-activity-data-notice" role="status"></p><div id="anActivityHistory" class="an-record-list"></div></section><section class="card an-activity-week-card" aria-labelledby="anActivityWeekTitle"><div class="an-section-head"><div><h2 id="anActivityWeekTitle">本週運動</h2><p id="anActivityWeekRange" class="muted"></p></div></div><div id="anActivityWeekStats" class="an-stats an-activity-week-stats"></div><div id="anActivityWeekDays" class="an-activity-week-days" aria-live="polite"></div><p id="anActivityWeekNotice" class="muted an-activity-data-notice" role="status"></p><p class="muted an-activity-week-note">Apple 健康全天活動熱量含日常活動與運動；「單次運動消耗」來自個別運動紀錄，兩者分開統計避免重複混算。</p></section>`;
 if(tab==='reports')return `<section class="card msj-period-card"><h2>週月回顧</h2><div class="msj-period-tabs" role="group" aria-label="報表期間"><button type="button" data-report-mode="recent" aria-pressed="true">近 7 天</button><button type="button" data-report-mode="week" aria-pressed="false">週報</button><button type="button" data-report-mode="month" aria-pressed="false">月報</button></div><label><span data-report-picker>截至日期</span><input id="anWeekStart" type="date" value="${localDate()}"></label><div id="anReport" class="an-report" aria-live="polite"><p class="muted">讀取中…</p></div></section>`;
 if(tab==='coach')return `<section class="card coach-insights" aria-label="趨勢分析與建議"><div id="anCoach" class="an-coach"><p class="muted">正在整理近期紀錄…</p></div><p class="muted coach-disclaimer">分析依據已儲存的紀錄，僅供參考，無法作為醫療診斷。</p></section>`;
 return '';
}
function lineChart(data){if(!data.length)return '<p class="muted">還沒有體重紀錄。</p>';const ordered=[...data].reverse(),vals=ordered.map(x=>n(x.weight_kg)),min=Math.min(...vals)-.5,max=Math.max(...vals)+.5,span=Math.max(.5,max-min);const pts=vals.map((v,i)=>`${24+i*(252/Math.max(1,vals.length-1))},${116-(v-min)/span*88}`).join(' ');return `<svg class="an-chart" viewBox="0 0 300 145" role="img" aria-label="體重變化折線圖"><line x1="24" y1="116" x2="276" y2="116"/><line x1="24" y1="20" x2="24" y2="116"/><polyline points="${pts}"/><text x="24" y="136">${esc(ordered[0].logged_at.slice(0,10))}</text><text x="276" y="136" text-anchor="end">${esc(ordered.at(-1).logged_at.slice(0,10))}</text><text x="26" y="15">${fmt(max)} kg</text><text x="26" y="108">${fmt(min)} kg</text></svg><p class="an-chart-summary">最新 ${fmt(data[0].weight_kg)} kg${data.length>1?`・較前次 ${n(data[0].weight_kg)-n(data[1].weight_kg)>0?'+':''}${fmt(n(data[0].weight_kg)-n(data[1].weight_kg))} kg`:''}</p>`}
// Browsing a month never retargets a form. Only an explicit selection changes the day.
function mountRecordCalendar({db,uid,table,calendar,toggle,label,today,state,selectDate}) {
 const bar=toggle.parentElement;
 const legend=calendar.parentElement.querySelector('.an-calendar-legend');
 const keys=table==='weight_logs'?['weight_kg','body_fat_pct']:['workoutCalories','activeCalories','steps','minutes'];
 let metric=metricPreference(uid,table,keys);
 const modes=document.createElement('div');
 modes.className='value-modes';modes.setAttribute('role','group');modes.setAttribute('aria-label','月曆顯示數據');
 for(const key of keys){
   const button=document.createElement('button');
   button.type='button';button.dataset.metric=key;button.textContent=metrics[key][0];
   button.onclick=()=>{metric=key;metricPreference(uid,table,keys,key);draw();};
   modes.append(button);
 }
 calendar.before(modes);
 const breakdown=document.createElement('ul');
 breakdown.className='calendar-workouts';
 const comparison=document.createElement('div');
 comparison.className='calendar-pair';
 comparison.setAttribute('aria-live','polite');
 label.parentElement.after(breakdown,comparison);
 label.setAttribute('aria-live','polite');
 let open=false,preview=null;
 function draw(){
  const {month,selected,list}=state();
  const displayMonth=preview?.month||month;
  paintDateToolbar(toggle,selected,today,open,displayMonth);
  calendar.hidden=label.parentElement.hidden=legend.hidden=!open;
  modes.hidden=!open;
  comparison.hidden=true;
  breakdown.hidden=true;
  breakdown.replaceChildren();
  if(!open)return;
  for(const button of modes.children)button.setAttribute('aria-pressed',String(button.dataset.metric===metric));
  const data=calendarValues(preview?.list??list,metric,displayMonth);
  const [name,unit]=metrics[metric];
  const status=preview?preview.status:state().status;
  const value=data.values.get(selected);
  label.parentElement.hidden=!!preview||!!status;
  label.innerHTML=label.parentElement.hidden?'':`<span>${selected.slice(5).replace('-','/')} · ${name}</span><b>${value==null?'無數值':data.format(value)+' '+unit}</b>`;
  if(!preview&&!status&&selected<=today&&selected.startsWith(month+'-')){
    comparison.innerHTML=weekMarkup(list,metric,selected,today);
    comparison.hidden=false;
  }
  if(!preview&&!status&&(metric==='workoutCalories'||metric==='minutes')){
    const {workouts}=summarizeDay(list.filter(row=>localDate(row.logged_at)===selected));
    for(const item of workouts){
      const row=document.createElement('li');
      const energy=item.calories_burned;
      const minutes=Number(item.duration_minutes);
      row.innerHTML=`<span>${esc(item.activity_type||'運動')}${minutes>0?' · '+minutes+' 分':''}</span><b>${energy!=null&&energy!==''&&Number.isFinite(+energy)&&+energy>=0?Math.round(+energy)+' kcal':'—'}</b>`;
      breakdown.append(row);
    }
    breakdown.hidden=!workouts.length;
  }
  legend.textContent=status||(data.avg===null?'本月尚無'+name+'數值':data.values.size+' 天有紀錄 · 平均 '+data.avg+' '+unit);
  calendar.dataset.metric=metric;
  calendar.innerHTML=calendarMarkup(displayMonth,selected,today,metric,data);
 }
 function close(){
  open=false;preview=null;draw();
 }
 function pick(value,focusToggle=false){
  if(state().saving)return;
  void selectDate(value, true);
  if(focusToggle&&!open)toggle.focus({preventScroll:true});
 }
 async function step(offset){
  const {month,selected,saving}=state();
  if(saving)return;
  if(!open){pick(shiftDay(selected,offset));return;}
  const next=shiftMonth(preview?.month||month,offset);
  if(next===month){preview=null;draw();return;}
  const pending={month:next,list:[],status:'讀取紀錄中…'};
  preview=pending;draw();
  try{
   pending.list=await rows(db,table,uid,'logged_at',dateStart(next+'-01'),dateStart(shiftMonth(next,1)+'-01'));
   pending.status='';
  }catch{pending.status='月曆標記暫時無法讀取';}
  if(preview===pending&&calendar.isConnected)draw();
 }
 toggle.onclick=()=>{if(open)close();else{open=true;draw();}};
 const [prev,next]=bar.querySelectorAll('.date-step');
 prev.onclick=()=>void step(-1);
 next.onclick=()=>void step(1);
 bar.querySelector('.date-today').onclick=()=>pick(today,true);
 calendar.onclick=event=>{const date=event.target.closest('[data-date]')?.dataset.date;if(date)void selectDate(date,false,true);};
 const onKey=event=>{
  if(open&&event.key==='Escape'){event.preventDefault();close();toggle.focus({preventScroll:true});}
 };
 bar.onkeydown=onKey;
 calendar.onkeydown=event=>{
  if(event.key==='Escape')return onKey(event);
  const day=event.target.closest('[data-date]');if(!day)return;
  const weekday=mondayIndex(day.dataset.date);
  const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
  if(!Object.hasOwn(offsets,event.key)||state().saving)return;
  event.preventDefault();void selectDate(shiftDay(day.dataset.date,offsets[event.key]),false,true);
 };
 function onSelection(collapse){preview=null;if(collapse)open=false;}
 draw();
 return {draw,onSelection};
}

export async function initAnalytics(db,uid,tab,profile={},config={}){
 const initialDate=/^\d{4}-\d{2}-\d{2}$/.test(config.selectedDate||"")?config.selectedDate:localDate();
 if(tab==='weight'){
  function refreshTrend(){
   if(calendar.isConnected)$('anWeightTrend')?.dispatchEvent(new CustomEvent('measurement-change',{detail:selected}));
  }
  function syncWeightDate(){
   form.elements.logged_at.value=selected;
   const previous=$('measureDate').dateTime;
   $('measureDate').dateTime=selected;
   if(previous!==selected)refreshTrend();
   $('measureDate').textContent=selected.replaceAll('-','/');
   $('anWeightDayTitle').textContent=selected===today?'今日體重':'體重紀錄';
  }
  const calendar=$('anWeightCalendar'),monthButton=$('anWeightMonth'),selectedLabel=$('anWeightSelected');
  const form=$('anWeightForm'),history=$('anWeightHistory'),stats=$('anWeightStats'),status=$('anWeightStatus'),today=localDate();
  let selected=initialDate,month=initialDate.slice(0,7),list=[],request=0,saving=false;
  const timeLabel=value=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  function drawDay(){
   const entries=list.filter(item=>localDate(item.logged_at)===selected);
   const weight=entries.find(row=>Number(row.weight_kg)>0)?.weight_kg;
   stats.innerHTML=entries.length?`<div class="an-weight-value"><span>最新體重</span><strong>${weight==null?'—':fmt(weight)}<small>kg</small></strong></div><span class="an-count-chip">${entries.length} 筆紀錄</span>`:`<div class="an-empty-state"><b>這一天還沒有體重紀錄</b></div>`;
   const fat=entries.find(row=>Number(row.body_fat_pct)>0)?.body_fat_pct;
   stats.insertAdjacentHTML('beforeend',`<p class="an-fat-summary"><span>當日體脂率 <strong>${fat==null?'未記錄':fmt(fat)+'%'}</strong></span><span>目標 <strong>${profile?.target_body_fat_pct==null?'尚未設定':fmt(profile.target_body_fat_pct)+'%'}</strong></span></p>`);
   $('anWeightDayTitle').textContent=selected===today?'今日體重':'體重紀錄';
   history.innerHTML=entries.length?`<h3 class="an-list-title">當日紀錄</h3>${entries.map(item=>`<div class="an-record-row an-weight-record"><div class="an-record-icon" aria-hidden="true">kg</div><div class="an-record-copy"><b>${Number(item.weight_kg)>0?fmt(item.weight_kg)+' kg':'未記錄體重'}</b><small>${item.body_fat_pct==null?"":`體脂 ${fmt(item.body_fat_pct)}% · `}${timeLabel(item.logged_at)}${item.notes?` · ${esc(item.notes)}`:''}</small></div><div class="an-activity-actions"><button type="button" class="an-edit-weight" data-id="${esc(item.id)}">編輯</button><button type="button" class="an-delete-weight" data-id="${esc(item.id)}" aria-label="刪除 ${Number(item.weight_kg)>0?fmt(item.weight_kg)+' 公斤':'體脂'}紀錄">刪除</button></div></div>`).join('')}`:'';
  }
  let readState='loading';
  const dateNav=mountRecordCalendar({db,uid,table:'weight_logs',calendar,toggle:monthButton,label:selectedLabel,today,
   state:()=>({selected,month,list,saving,status:readState==='loading'?'讀取中…':readState==='error'?'本月紀錄讀取失敗':''}),selectDate});
  const weightDrafts=measurementDrafts(form);

  stats.onclick=event=>{if(event.target.closest('[data-reload-weight]')&&!saving)void loadMonth();};
  function drawCalendar(){
   dateNav.draw();
   if(readState==='ready')drawDay();
   else if(readState==='error'){
    history.replaceChildren();
    stats.innerHTML='<div class="an-empty-state" role="alert">暫時無法讀取體重紀錄 <button type="button" class="an-secondary" data-reload-weight>重新載入</button></div>';
   }
  }
  async function loadMonth(focusDate=null){
   readState='loading';dateNav.draw();const version=++request;stats.innerHTML='<p class="muted" role="status">載入體重紀錄…</p>';history.innerHTML='';
   try{
    const [monthRows,trendRows]=await Promise.all([
     rows(db,'weight_logs',uid,'logged_at',dateStart(shiftDay(month+"-01",-14)),dateStart(`${shiftMonth(month,1)}-01`)),
     rows(db,'weight_logs',uid,'logged_at')
    ]);
    if(version!==request||!calendar.isConnected)return;
    readState='ready';list=monthRows;$('anWeightCount').textContent=`${Math.min(trendRows.length,30)} 筆`;$('anWeightChart').innerHTML=lineChart(trendRows.slice(0,30));
    drawCalendar();if(focusDate)calendar.querySelector(`[data-date="${focusDate}"]`)?.focus();
   }catch(error){if(version===request&&calendar.isConnected){readState='error';list=[];drawCalendar()}}
  }
  async function selectDate(value,collapse=true,focusDate=false){
   if(saving)return;
   if(form.dataset.editId&&value!==selected){if(!confirm('離開這一天將取消尚未儲存的修改，確定切換？'))return;$('anWeightCancel').click();}
   if(value!==selected){
    weightDrafts.remember(selected);selected=value;weightDrafts.restore(selected);
   }
   syncWeightDate();
   if(!form.dataset.editId)status.textContent=(form.elements.weight_kg.value||form.elements.body_fat_pct.value)?'這天的數值尚未儲存。':'';
   dateNav.onSelection(collapse);
   const nextMonth=value.slice(0,7);
   if(nextMonth!==month){
    month=nextMonth;list=[];dateNav.draw();
    await loadMonth(focusDate?value:null);return;
   }
   drawCalendar();
   if(focusDate)calendar.querySelector(`[data-date="${selected}"]`)?.focus();
  }
  syncWeightDate();
  const submit=form.querySelector('[type="submit"]'),cancel=$('anWeightCancel');
  function resetEditor(restore){
   form.reset();delete form.dataset.editId;
   if(restore)weightDrafts.restore(selected);
   cancel.hidden=true;submit.textContent='儲存體重';syncWeightDate();
  }
  function lock(active){
   saving=active;form.inert=active;history.inert=active;submit.disabled=active;
   form.setAttribute('aria-busy',String(active));
   if(!active)submit.textContent=form.dataset.editId?'儲存修改':'儲存體重';
  }
  cancel.onclick=()=>{if(!saving){resetEditor(true);status.textContent='';}};
  async function writeRecord(query,original){
   if(original)query=query.eq('id',original.id).eq('user_id',uid).eq('logged_at',original.logged_at);
   const {data,error}=await query.select('id').maybeSingle();
   if(error)throw error;
   if(data?.id==null||(original&&String(data.id)!==String(original.id)))throw Error('伺服器未確認變更，請重新整理後核對紀錄。');
  }
  form.onsubmit=async event=>{
   event.preventDefault();if(saving)return;
   const f=new FormData(form),date=f.get('logged_at'),id=form.dataset.editId;
   const original=id&&list.find(item=>String(item.id)===id);
   if(date!==selected||(id&&(!original||localDate(original.logged_at)!==date))){
    status.textContent='原紀錄或日期已變更，請重新確認。';return;
   }
   const now=new Date(),weight=n(f.get('weight_kg')),fat=f.get('body_fat_pct')?Number(f.get('body_fat_pct')):null;
   const payload={user_id:uid,weight_kg:weight,body_fat_pct:fat,logged_at:original?.logged_at??(date===localDate(now)?now.toISOString():dateTime(date))};
   lock(true);submit.textContent='儲存中…';status.textContent='正在儲存體重紀錄…';
   try{
    if(!id){
     const records=await rows(db,'weight_logs',uid,'logged_at',dateStart(date),dateStart(shiftDay(date,1)));
     if(!form.isConnected)return;
     if(records.some(item=>Number(item.weight_kg)===weight&&(item.body_fat_pct==null?null:Number(item.body_fat_pct))===fat)
       &&!confirm('當天已有相同的體重與體脂紀錄，仍要新增另一筆嗎？')){
      status.textContent='已保留輸入，尚未新增。';return;
     }
    }
    const table=db.from('weight_logs');
    await writeRecord(id?table.update(payload):table.insert(payload),original);
    if(!form.isConnected)return;
    if(!id)weightDrafts.saved(date);
    resetEditor(!!id);status.textContent='體重紀錄已儲存。';refreshTrend();await loadMonth();
   }catch(error){status.textContent=`儲存失敗：${error.message}`;}
   finally{lock(false);}
  };
  history.onclick=async event=>{
   const button=event.target.closest('.an-edit-weight,.an-delete-weight');
   if(!button||saving)return;
   const item=list.find(entry=>String(entry.id)===button.dataset.id);
   if(!item||localDate(item.logged_at)!==selected)return;
   if(button.matches('.an-edit-weight')){
    if(form.dataset.editId===button.dataset.id){form.elements.weight_kg.focus();return;}
    if(form.dataset.editId&&!confirm('取消尚未儲存的修改，改編輯另一筆？'))return;
    weightDrafts.remember(selected);form.dataset.editId=item.id;
    form.elements.weight_kg.value=item.weight_kg??'';form.elements.body_fat_pct.value=item.body_fat_pct??'';
    syncWeightDate();submit.textContent='儲存修改';cancel.hidden=false;
    status.textContent=`正在編輯 ${timeLabel(item.logged_at)} 的紀錄`;form.scrollIntoView({behavior:'smooth',block:'nearest'});return;
   }
   if(!confirm(`確定刪除 ${timeLabel(item.logged_at)} 的量測紀錄？`))return;
   lock(true);status.textContent='刪除中…';
   try{
    await writeRecord(db.from('weight_logs').delete(),item);
    if(!form.isConnected)return;
    if(form.dataset.editId===button.dataset.id)resetEditor(true);
    status.textContent='體重紀錄已刪除。';refreshTrend();await loadMonth();
   }catch(error){status.textContent=`刪除失敗：${error.message}`;}
   finally{lock(false);}
  };
  await loadMonth();
 }
 if(tab==='activity'){
  const calendar=$('anActivityCalendar'),monthButton=$('anActivityMonth'),selectedLabel=$('anActivitySelected');
  const form=$('anActivityForm'),editor=$('anActivityEditor'),history=$('anActivityHistory'),stats=$('anActivityStats');
  const weekRange=$('anActivityWeekRange'),weekStats=$('anActivityWeekStats'),weekDays=$('anActivityWeekDays'),weekNotice=$('anActivityWeekNotice');
  const dayNotice=$('anActivityDataNotice');
  const loadStatus=$('anActivityLoadStatus');
  const status=$('anActivityStatus'),syncStatus=$('anActivitySyncStatus'),today=localDate();
  let selected=initialDate,month=initialDate.slice(0,7),list=[],request=0,weekRequest=0,saving=false;
  let monthState='loading';
  const optional=form.querySelector('.workout-details');
  form.onreset=()=>{optional.open=false;};
  form.addEventListener('invalid',e=>{if(optional.contains(e.target))optional.open=true;},true);
  const durationWheel=mountDurationWheel(form,{isBusy:()=>saving});
  const drafts=workoutDrafts(form,editor,durationWheel,status,()=>saving);
  const quick=$('anActivityQuick'),favoriteStatus=$('anWorkoutFavoriteStatus');let choices=[],recentRecords=[],favorites=[],managing=false;
  function readFavorites(){
   try{favorites=readWorkoutFavorites(localStorage,uid);return true;}catch{favorites=[];favoriteStatus.textContent='無法讀取此裝置的運動收藏；原資料未覆蓋。';return false;}
  }
  function drawQuick(){
   const eligible=recentRecords.filter(r=>Number.isFinite(Date.parse(r.logged_at))&&localDate(r.logged_at)<=selected);
   const latest=lastWorkout([...list,...eligible],selected);
   const base=workoutChoices(eligible),groups=favoriteWorkoutChoices(favorites,base.recent.filter(c=>!latest||c.name!==latest.name||c.minutes!==latest.minutes),base.presets);
   choices=[...groups.favorites,...groups.recent,...groups.presets];
   const chips=(items,offset)=>items.map((r,i)=>`<button type="button" data-quick-workout="${offset+i}"><b>${esc(r.name)}</b><small>${r.minutes} 分鐘</small></button>`).join('');
   const head='<div class="an-favorite-head"><small>我的收藏</small>'+(favorites.length?'<button type="button" data-manage-favorites aria-expanded="'+managing+'">'+(managing?'完成':'管理')+'</button>':'')+'</div>';
   const saved=favorites.length?(managing?'<div class="an-favorite-manage">'+favorites.map((r,i)=>`<div><span>${esc(r.name)} · ${r.minutes} 分鐘</span><button type="button" data-remove-favorite="${i}" aria-label="取消收藏 ${esc(r.name)}">移除</button></div>`).join('')+'</div>':'<div class="an-quick-grid">'+chips(groups.favorites,0)+'</div>'):'<p class="an-favorite-empty">選擇運動並設定時間後，點 ☆ 收藏。</p>';
   const repeat=latest&&!managing?`<button type="button" data-last-workout data-quick-workout="${choices.length}">
     <small>照上次 · ${latest.date.slice(5).replace('-','/')}</small>
     <b>${esc(latest.name)} · ${latest.minutes} 分鐘</b><span aria-hidden="true">＋</span></button>`:'';
   if(latest&&!managing)choices.push(latest);
   quick.innerHTML=repeat+head+saved+(groups.recent.length?'<small>最近常做</small><div class="an-quick-grid">'+chips(groups.recent,groups.favorites.length)+'</div>':'')+(groups.presets.length?'<small>常用運動</small><div class="an-quick-grid">'+chips(groups.presets,groups.favorites.length+groups.recent.length)+'</div>':'');
  }
  let quickRequest=0;
  async function refreshQuick(){const version=++quickRequest;try{const recent=await rows(db,'activity_logs',uid,'logged_at');if(quick.isConnected&&version===quickRequest){recentRecords=recent;drawQuick();}}catch{}}
  readFavorites();drawQuick();void refreshQuick();
  $('anSaveWorkoutFavorite').onclick=()=>{
   if(saving||!quick.isConnected)return;durationWheel.commit();
   try{favorites=saveWorkoutFavorite(localStorage,uid,{name:form.elements.activity_type.value,minutes:Number(form.elements.duration_minutes.value)});managing=false;drawQuick();favoriteStatus.textContent='已收藏此運動及時間（此裝置）。';status.textContent='已收藏，尚未新增運動紀錄。';}
   catch(error){status.textContent=error.message||'收藏失敗，原資料未變更。';}
  };
  quick.onclick=e=>{
   if(saving||!quick.isConnected)return;
   if(e.target.closest('[data-manage-favorites]')){managing=!managing;drawQuick();return;}
   const remove=e.target.closest('[data-remove-favorite]');if(remove){const row=favorites[Number(remove.dataset.removeFavorite)];if(!row)return;try{favorites=removeWorkoutFavorite(localStorage,uid,row.name);if(!favorites.length)managing=false;drawQuick();favoriteStatus.textContent='已取消收藏，原運動紀錄不受影響。';}catch(error){favoriteStatus.textContent=error.message||'無法取消收藏。';}return;}
   const button=e.target.closest('[data-quick-workout]');if(!button)return;
   const choice=choices[Number(button.dataset.quickWorkout)];if(!choice)return;
   if(form.dataset.editId){
    if(!confirm(drafts.has(selected)?'取消編輯並取代當天暫存的新增草稿？':'取消未儲存的修改，改為新增運動？'))return;
   }else if(drafts.changed()&&!confirm('取代目前未儲存的運動輸入？'))return;
   drafts.drop(selected);drafts.reset(selected);
   form.elements.activity_type.value=choice.name;
   durationWheel.set(choice.minutes);form.querySelector('[type="submit"]').textContent='儲存活動';
   status.textContent='已帶入運動和時間，確認後再儲存。';editor.open=true;form.scrollIntoView({block:'nearest'});
  };

  const dateLabel=value=>`${Number(value.slice(5,7))} 月 ${Number(value.slice(8,10))} 日`;
  const summaryName='Apple 健康每日摘要';
  const stepsLabel=value=>value==null?'未記錄':`${Math.round(value).toLocaleString('zh-TW')} 步`;
  const loadSyncStatus=()=>refreshSyncStamp(db,uid,syncStatus);
  function totalsForDay(dayLogs){
   return {...summarizeDay(dayLogs),dailySummaryCount:dayLogs.filter(item=>item.activity_type===summaryName).length};
  }
  async function loadWeek(date){
   const version=++weekRequest,week=weekStart(date),end=shiftDay(week,7),weekdays=['一','二','三','四','五','六','日'];
   weekRange.textContent=`已選 ${date.slice(5).replace('-','/')} · 本週 ${week.slice(5).replace('-','/')}–${shiftDay(week,6).slice(5).replace('-','/')}`;
   weekStats.innerHTML='<p class="muted">讀取本週紀錄…</p>';weekDays.innerHTML='';weekNotice.textContent='';
   try{
    const weekLogs=await rows(db,'activity_logs',uid,'logged_at',dateStart(week),dateStart(end));
    if(version!==weekRequest||!weekStats.isConnected)return;
    const days=Array.from({length:7},(_,index)=>{const day=shiftDay(week,index),logs=weekLogs.filter(item=>localDate(item.logged_at)===day);return {day,...totalsForDay(logs)}});
    const minutes=days.reduce((sum,item)=>sum+item.minutes,0);
    const stepDays=days.filter(item=>item.steps!=null);
    const steps=stepDays.reduce((sum,item)=>sum+item.steps,0);
    const workoutDays=days.filter(item=>item.workouts.length>0).length;
    const activeCalorieDays=days.filter(item=>item.activeCalories!=null);
    const activeCalories=activeCalorieDays.reduce((sum,item)=>sum+n(item.activeCalories),0);
    const workoutCalorieDays=days.filter(item=>item.workoutCalories!=null);
    const workoutCalories=workoutCalorieDays.reduce((sum,item)=>sum+n(item.workoutCalories),0);
    const duplicateDays=days.filter(item=>item.dailySummaryCount>1);
    weekStats.innerHTML=`<div><b>${minutes}</b><small>運動分鐘</small></div><div><b>${stepDays.length?Math.round(steps).toLocaleString('zh-TW'):'—'}</b><small>步數（${stepDays.length} 天有資料）</small></div><div><b>${activeCalorieDays.length?`${Math.round(activeCalories).toLocaleString('zh-TW')} kcal`:'—'}</b><small>Apple 健康全天活動熱量（${activeCalorieDays.length} 天）</small></div><div><b>${workoutCalorieDays.length?`${Math.round(workoutCalories).toLocaleString('zh-TW')} kcal`:'—'}</b><small>單次運動消耗（${workoutCalorieDays.length} 天）</small></div><div><b>${workoutDays}/7</b><small>運動天數</small></div>`;
    const maxMinutes=Math.max(30,...days.map(item=>item.minutes));
    weekDays.innerHTML=days.map((item,index)=>`<button type="button" class="an-activity-week-row${item.day===date?' is-selected':''}" data-week-date="${item.day}" aria-pressed="${item.day===date}" aria-label="選擇 ${item.day}：${item.workouts.length?`${item.minutes} 分鐘運動`:'沒有運動紀錄'}，${stepsLabel(item.steps)}"><span>${weekdays[index]} ${item.day.slice(5).replace('-','/')}</span><span class="an-activity-week-minutes">${item.workouts.length?`${item.minutes} 分`:'—'}<i aria-hidden="true"><b style="width:${Math.min(100,item.minutes/maxMinutes*100)}%"></b></i></span><b>${stepsLabel(item.steps)}</b></button>`).join('');
    weekNotice.textContent=duplicateDays.length?`提醒：${duplicateDays.map(item=>item.day.slice(5).replace('-','/')).join('、')} 有重複的 Apple 健康每日摘要，週總數採每項指標最新有效值。`:'';
   }catch(error){if(version===weekRequest&&weekStats.isConnected)weekStats.innerHTML=`<p class="muted">本週紀錄讀取失敗：${esc(error.message)}</p>`}
  }
  function drawDay(){
   const entries=list.filter(item=>localDate(item.logged_at)===selected);
   const result=totalsForDay(entries);
   const {workouts,minutes,steps,dailySteps,activeCalories,workoutCalories,dailySummaryCount,totalCalories,suppressed}=result;
   const check=activityStatus(result,selected);
   const originals=entries.filter(item=>item.activity_type!==summaryName);
   const overlaps=new Set(suppressed.map(pair=>pair.entry));
   $('anActivityDayTitle').textContent=selected===today?'今日運動':`${dateLabel(selected)}運動`;
   const activeCaloriesLabel=activeCalories==null?(steps!=null?'尚未同步':'未記錄'):`${Math.round(activeCalories).toLocaleString('zh-TW')} kcal`;
   const workoutCaloriesLabel=workoutCalories==null?'—':`${Math.round(workoutCalories).toLocaleString('zh-TW')} kcal`;
   stats.innerHTML=`<div class="an-step-hero"><div><span>當日步數</span><strong>${steps==null?'—':Math.round(steps).toLocaleString('zh-TW')}<small>${steps==null?'':'步'}</small></strong></div><span class="an-health-badge">${dailySteps==null&&steps!=null?'運動紀錄':'Apple 健康'}</span></div>
    <div class="msj-activity-day-total"><span><b>${selected===today?'今日目前累積總消耗':'Apple Fitness 全天總消耗'}</b><small>Apple TOTAL · 靜態＋活動</small></span><strong>${totalCalories==null?'尚未同步':Math.round(totalCalories).toLocaleString('zh-TW')+' <small>kcal</small>'}</strong></div>
    <div class="an-activity-metrics"><div><small>運動次數</small><b>${workouts.length}</b></div><div><small>運動分鐘</small><b>${minutes} 分</b></div><div><small>全天活動熱量</small><b>${activeCaloriesLabel}</b></div><div><small>單次運動消耗</small><b>${workoutCaloriesLabel}</b></div></div>`;
   dayNotice.textContent=['partial','check'].includes(check.kind)?check.hint:'';
   if(dayNotice.textContent&&(dailySummaryCount>1||overlaps.size))dayNotice.textContent+=' · ';
   dayNotice.textContent+=dailySummaryCount>1?`提醒：這天有 ${dailySummaryCount} 筆 Apple 健康每日摘要，步數與活動熱量採各自最新的有效值。`:'';
   dayNotice.textContent+=overlaps.size?`有 ${overlaps.size} 筆疑似重複，日報和週報只計一次。`:'';
   history.innerHTML=originals.length?`<h3 class="an-list-title">運動項目</h3>${originals.map((item,index)=>`<div class="an-record-row an-workout-record"><div class="an-record-icon" aria-hidden="true">${index+1}</div><div class="an-record-copy"><b>${esc(item.activity_type)}</b><small>${overlaps.has(item)?"疑似重複 · 未計入統計 · ":""}${n(item.duration_minutes)} 分鐘${item.calories_burned==null?'':` · ${n(item.calories_burned)} kcal`}${item.steps==null?'':` · ${n(item.steps).toLocaleString('zh-TW')} 步`}${item.notes?` · ${esc(item.notes)}`:''}</small></div><div class="an-activity-actions"><button type="button" class="an-edit-activity" data-id="${esc(item.id)}">編輯</button><button type="button" class="an-delete-activity" data-id="${esc(item.id)}" aria-label="刪除 ${esc(item.activity_type)}">刪除</button></div></div>`).join('')}`:`<div class="an-empty-state an-workout-empty"><span aria-hidden="true">◇</span><b>這一天沒有運動項目</b><small>步數仍會在 Apple 健康同步後顯示</small></div>`;
  }
  const dateNav=mountRecordCalendar({db,uid,table:'activity_logs',calendar,toggle:monthButton,label:selectedLabel,today,
   state:()=>({selected,month,list,saving,status:monthState==='loading'?'讀取中…':monthState==='error'?'本月紀錄讀取失敗':''}),selectDate});
  function drawCalendar(){
   dateNav.draw();
   if(monthState==='ready'){
    drawDay();
   }else{
    $('anActivityDayTitle').textContent=dateLabel(selected)+'運動';
    stats.textContent=monthState==='loading'?'讀取當日運動中…':'無法讀取當日紀錄';
    history.textContent='';
    dayNotice.textContent='';
   }
  }
  async function loadMonth(focusDate=null){
   const version=++request;
   loadStatus.textContent='正在讀取本月活動紀錄…';
   monthState='loading';
   drawCalendar();
   void loadWeek(selected);
   try{
    const records=await rows(db,'activity_logs',uid,'logged_at',dateStart(shiftDay(month+"-01",-14)),dateStart(`${shiftMonth(month,1)}-01`));
    if(version!==request||!calendar.isConnected)return;
    list=records;drawQuick();
    monthState='ready';
    loadStatus.textContent='';
    drawCalendar();
    if(focusDate)calendar.querySelector(`[data-date="${focusDate}"]`)?.focus();
   }catch(error){
    if(version!==request||!calendar.isConnected)return;
    monthState='error';
    loadStatus.textContent=`本月活動紀錄載入失敗：${error.message}`;
    drawCalendar();
   }
  }
  async function selectDate(value,collapse=false,focusDate=false){
   if(saving)return;
   if(value!==selected){
    if(form.dataset.editId&&!confirm('離開這一天將取消尚未儲存的修改，確定切換？'))return;
    drafts.remember(selected);selected=value;
    drafts.restore(selected);drawQuick();
   }
   dateNav.onSelection(collapse);
   const nextMonth=value.slice(0,7);
   if(nextMonth!==month){
    month=nextMonth;list=[];dateNav.draw();
    await loadMonth(focusDate?value:null);return;
   }
   void loadWeek(selected);
   drawCalendar();
   if(focusDate)calendar.querySelector(`[data-date="${selected}"]`)?.focus();
  }
  weekDays.onclick=event=>{const day=event.target.closest('[data-week-date]');if(day)void selectDate(day.dataset.weekDate,true)};
  form.elements.logged_at.value=selected;
  void loadSyncStatus();
  $('anActivityRefresh').onclick=async()=>{
   const button=$('anActivityRefresh');
   if(button.disabled)return;
   button.disabled=true;button.classList.add('is-loading');button.textContent='更新中';
   loadStatus.textContent='正在讀取雲端的 Apple 健康資料…';
   try{
    await Promise.all([loadMonth(),loadSyncStatus(),refreshQuick()]);if(monthState!=='ready')return;
    if(!button.isConnected)return;
    loadStatus.textContent='已重新讀取雲端紀錄';
   }catch(error){loadStatus.textContent=`更新失敗：${error.message}`}
   finally{button.disabled=false;button.classList.remove('is-loading');button.textContent='更新'}
  };
  $('anActivityCancel').onclick=()=>{if(!saving)editor.open=drafts.restore(selected)};
  form.onsubmit=async event=>{
   event.preventDefault();if(saving)return;
   durationWheel.commit();
   const f=new FormData(form),date=f.get('logged_at');
   if(date!==selected){status.textContent='日期已切換，請核對後再儲存。';return;}
   const payload={user_id:uid,activity_type:String(f.get('activity_type')).trim(),duration_minutes:n(f.get('duration_minutes')),calories_burned:f.get('calories_burned')?n(f.get('calories_burned')):null,steps:f.get('steps')?n(f.get('steps')):null,logged_at:date===localDate()?new Date().toISOString():dateTime(date),notes:String(f.get('notes')||'').trim()||null};
   if(!payload.activity_type||payload.activity_type==='Apple 健康每日摘要'||payload.activity_type==='Apple 健康'){status.textContent='請輸入有效運動名稱；Apple 健康摘要由同步產生。';return;}
   const editId=form.dataset.editId;
   if(editId){const original=list.find(row=>String(row.id)===editId);if(!original||localDate(original.logged_at)!==date){status.textContent='找不到原運動，請重新整理。';return;}payload.logged_at=original.logged_at;}
   saving=true;form.inert=true;form.setAttribute('aria-busy','true');
   const submit=form.querySelector('[type="submit"]');submit.disabled=true;submit.textContent='儲存中…';status.textContent='正在儲存運動紀錄…';
   try{
    if(!editId){
     const dayEntries=await rows(db,'activity_logs',uid,'logged_at',dateStart(date),dateStart(shiftDay(date,1)));
     if(!form.isConnected)return;
     if(similarWorkout(dayEntries,payload)&&!confirm('這天已有類似的運動，可能來自 Apple 健康。確定是另一次運動嗎？')){
       status.textContent='已保留這次輸入，尚未新增。';return;
     }
    }
    const query=editId?db.from('activity_logs').update(payload).eq('id',editId).eq('user_id',uid):db.from('activity_logs').insert(payload);
    const {data,error}=await query.select('id').maybeSingle();if(error)throw error;if(!data?.id||(editId&&String(data.id)!==editId))throw Error('伺服器尚未確認儲存，請重新整理紀錄再操作。');
    if(!form.isConnected)return;
    if(!editId)drafts.drop(date);
    editor.open=drafts.restore(date);
    await loadMonth();if(!form.isConnected)return;
    void refreshQuick();
    if(monthState==='ready')loadStatus.textContent='已儲存「'+payload.activity_type+'」 · '+payload.duration_minutes+' 分鐘';
   }catch(error){status.textContent=`儲存失敗：${error.message}`}
   finally{
    saving=false;form.inert=false;form.removeAttribute('aria-busy');
    submit.disabled=false;submit.textContent=form.dataset.editId?'儲存修改':'儲存活動';
   }
  };
  history.onclick=async event=>{
   if(saving)return;
   const edit=event.target.closest('.an-edit-activity'),remove=event.target.closest('.an-delete-activity');
   if(edit){const item=list.find(entry=>String(entry.id)===edit.dataset.id);if(!item)return;
    if(form.dataset.editId){
     if(form.dataset.editId===String(item.id)){editor.open=true;return;}
     if(!confirm('取消未儲存的修改，編輯另一筆運動？'))return;
    }else drafts.remember(selected);
    form.dataset.editId=item.id;form.elements.activity_type.value=item.activity_type;form.elements.logged_at.value=selected;
    optional.open=!!item.notes||item.steps!=null||item.calories_burned!=null;durationWheel.set(item.duration_minutes??30);form.elements.calories_burned.value=item.calories_burned??'';form.elements.steps.value=item.steps??'';form.elements.notes.value=item.notes??'';form.querySelector('[type="submit"]').textContent='儲存修改';$('anActivityCancel').hidden=false;status.textContent=`正在編輯 ${item.activity_type}`;editor.open=true;form.scrollIntoView({behavior:'smooth',block:'nearest'});return}
   if(remove){if(!confirm('確定刪除這筆運動紀錄？'))return;saving=true;remove.disabled=true;try{const {data,error}=await db.from('activity_logs').delete().eq('id',remove.dataset.id).eq('user_id',uid).select('id').maybeSingle();if(error||String(data?.id)!==remove.dataset.id)throw Error('伺服器尚未確認刪除，請重新整理紀錄。');if(!form.isConnected)return;
    if(form.dataset.editId===remove.dataset.id)editor.open=drafts.restore(selected);
    await loadMonth();void refreshQuick();
    if(monthState==='ready')loadStatus.textContent='運動紀錄已刪除。';}catch(error){loadStatus.textContent=`刪除失敗：${error.message}`}finally{saving=false;remove.disabled=false}}
  };
  await loadMonth();
 }
}
