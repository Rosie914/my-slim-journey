import { calculateNutrition } from "./nutrition.js";
import { loadNutritionTrend } from "./journey-next.js";
import { loadRangeDeficit, renderCoachRangeDetails } from "./deficit-insights.js";
import "./coach-history.css";

const numbers = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 });
const taiwanDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const safeDate = value => {
  // Home deep-link may be null when Coach is opened directly from the tab bar.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return taiwanDate();
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : taiwanDate();
};
const fmt = value => Number.isFinite(Number(value)) ? numbers.format(Math.round(Number(value))) : "—";
const escape = value => String(value ?? "").replace(/[&<>"']/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x]));
// Date navigation lives only in Coach; Home continues using the original weekly loader.
const shiftDay = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86400000).toISOString().slice(0,10);
const startWeek = day => shiftDay(day, -((new Date(`${day}T00:00:00Z`).getUTCDay()+6)%7));
const monthStart = day => day.slice(0,7)+'-01';
const monthEnd = day => new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).toISOString().slice(0,10);
const moveMonth = (day, change) => { const d=new Date(`${monthStart(day)}T00:00:00Z`);d.setUTCMonth(d.getUTCMonth()+change);return d.toISOString().slice(0,10); };
const daysApart = (start,end) => Math.round((Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000);
function bounds(state) {
  if(state.mode==='month'){const start=monthStart(state.anchor);return {start,end:monthEnd(start)};}
  if(state.mode==='custom')return {start:state.customStart,end:state.customEnd};
  const start=startWeek(state.anchor);return {start,end:shiftDay(start,6)};
}
function labelRange(start,end,mode) {
  if(mode==='month')return start.slice(0,4)+' 年 '+Number(start.slice(5,7))+' 月';
  return start.replaceAll('-','/')+' – '+end.replaceAll('-','/');
}
function historyControls(state) {
  const now=taiwanDate();const {start,end}=bounds(state);
  const current=state.mode==='month'?monthStart(now)===start:state.mode==='week'?startWeek(now)===start:end===now;
  const tabs=[['week','週'],['month','月'],['custom','自訂']].map(([mode,title])=>
    `<button type="button" class="msj-history-tab" data-msj-mode="${mode}" aria-pressed="${mode===state.mode}">${title}</button>`).join('');
  const nav=state.mode==='custom'?`<div class="msj-history-custom-fields"><label>開始日期<input type="date" id="msjHistoryFrom" value="${state.customStart}" max="${now}" /></label>
    <label>結束日期<input type="date" id="msjHistoryTo" value="${state.customEnd}" max="${now}" /></label>
    <button type="button" class="msj-history-apply" data-msj-apply="1">查詢紀錄</button></div>`:
    `<div class="msj-history-navigator"><button type="button" data-msj-nav="prev" aria-label="上一${state.mode==='month'?'月':'週'}">‹</button>
    <strong>${escape(labelRange(start,end,state.mode))}</strong>
    <button type="button" data-msj-nav="next" aria-label="下一${state.mode==='month'?'月':'週'}" ${current?'disabled':''}>›</button></div>`;
  return `<div class="msj-history-controls"><div class="msj-history-switch" role="group" aria-label="赤字紀錄查看區間">${tabs}</div>
    ${nav}<div class="msj-history-controls-foot"><span>歷史記錄 · 台灣時間</span><button type="button" data-msj-today="1">${state.mode==='month'?'本月':state.mode==='week'?'本週':'最近 14 天'}</button></div></div>`;
}
const planHeader = date => `<div class="coach-deficit-head"><div><span class="coach-deficit-eyebrow">減脂計畫 · ${date === taiwanDate() ? "本週" : escape(date) + " 所在週"}</span><h3>熱量赤字分析</h3></div><span class="coach-deficit-tag">計畫與紀錄</span></div>`;

function renderDeficitPlan(goal) {
  const daily = goal.goalMode === "lose" ? Math.max(0, Math.round(goal.plannedDeficit)) : 0;
  const optional = Math.max(0, Math.round(goal.plannedExtraActivity || 0));
  const stage = goal.targetWeight != null && goal.targetDate
    ? `<p class="coach-deficit-note"><strong>目前階段：</strong>${escape(goal.targetWeight)} kg · ${escape(goal.targetDate)}；依期限需每週約 ${Number(goal.requiredWeekly || 0).toFixed(2)} kg，計畫採用每週約 ${Number(goal.weeklyChange || 0).toFixed(2)} kg。</p>`
    : '<p class="coach-deficit-note">目前沒有進行中的減重階段，請至設定確認目標與期限。</p>';
  return `<div class="coach-deficit-grid" aria-label="依減脂階段計算的計畫熱量赤字">
    <div><span>每日計畫總赤字</span><strong>${fmt(daily)} <small>kcal</small></strong></div>
    <div><span>每週計畫總赤字</span><strong>${fmt(daily * 7)} <small>kcal</small></strong></div>
  </div>
  ${stage}
  <details class="msj-coach-plan-details"><summary>查看 TDEE 與目標計算依據</summary>
  <div class="coach-deficit-details">
    <div><span>原計畫 TDEE（依活動程度）</span><b>${fmt(goal.tdee)} kcal</b></div>
    <div><span>未同步 Apple TOTAL 時的備用 TDEE</span><b>${fmt(Math.round(goal.bmr * 1.2))} kcal</b></div>
    <div><span>每日攝取目標</span><b>${fmt(goal.calorieTarget)} kcal</b></div>
    <div><span>原計畫額外活動部分（選擇性）</span><b>${fmt(optional)} kcal</b></div>
  </div>
  <p class="coach-deficit-note">上方沿用原本減重階段的<strong>計畫值</strong>。下方優先使用 Apple Fitness 全天 TOTAL 減飲食；尚無 TOTAL 時才用久坐基準 TDEE＋已記錄運動。Apple TOTAL 已含運動，不再重複加計；額外運動不是硬性任務。</p>
  </details>`;
}

export async function mountCoachDeficit(db, uid, profile, latestWeight, referenceDate) {
  const anchor = document.querySelector("#anCoach");
  if (!anchor) return;
  anchor.querySelector(".coach-deficit")?.remove();
  const date = safeDate(referenceDate);
  const section = document.createElement("section");
  section.className = "coach-deficit";
  section.innerHTML = planHeader(date) + '<p class="coach-deficit-loading">正在讀取減脂計畫…</p>';
  anchor.prepend(section);
  // Existing Coach guidance also repeats the entire nutrition formula and weight/activity
  // reports. Keep it accessible, but secondary to the deficit chart and AI coaching.
  const aiPanel=[...anchor.children].find(node=>node.classList?.contains('coach-ai'));
  if(aiPanel){
    const extra=document.createElement('details');extra.className='msj-coach-additional';
    const summary=document.createElement('summary');summary.textContent='展開營養、體重與近期紀錄分析';
    extra.append(summary);
    for(const node of [...anchor.childNodes]){
      if(node===section||node===aiPanel)continue;
      extra.append(node);
    }
    anchor.insertBefore(extra,aiPanel);
  }

  let goal;
  try {
    const planDate = taiwanDate();
    const trend = await loadNutritionTrend(db, uid, planDate).catch(() => null);
    if (!section.isConnected) return;
    goal = calculateNutrition({ ...profile, _weightTrend: trend }, Number(latestWeight?.weight_kg) || null, planDate);
  } catch (error) {
    console.warn("[Coach] plan calculation failed", error?.name || "UnknownError");
    if (section.isConnected) section.innerHTML = planHeader(date) + '<p class="coach-deficit-note">目標計算目前無法完成。請檢查個人資料與目標階段設定。</p>';
    return;
  }
  if (!goal.ready) {
    const reason = goal.reason || (goal.missing?.length ? `尚缺少：${goal.missing.join("、")}` : "個人資料尚未完整");
    section.innerHTML = planHeader(date) + `<p class="coach-deficit-note">${escape(reason)}。補齊後即可顯示計畫赤字。</p>`;
    return;
  }

  // Render the target FIRST. Reading meal logs must not erase the target on failure.
  section.innerHTML = planHeader(date) + renderDeficitPlan(goal)
    + '<div class="coach-deficit-records" aria-live="polite"><p class="coach-deficit-loading">正在讀取每日飲食與運動紀錄…</p></div>';
  const records = section.querySelector(".coach-deficit-records");
  const todayDate=taiwanDate();
  const state={mode:'week',anchor:date,customStart:shiftDay(date,-13),customEnd:date,selectedBucket:null};
  let report=null, request=0;
  const paint=()=>{
    if(!records.isConnected)return;
    records.innerHTML=historyControls(state)+(report
      ?renderCoachRangeDetails(report,{mode:state.mode,selectedBucket:state.selectedBucket})
      :'<p class="coach-deficit-loading">查詢歷史熱量資料中…</p>');
  };
  async function refreshRecords(){
    const revision=++request;
    report=null;paint();
    try{
      const {start,end}=bounds(state);
      const result=await loadRangeDeficit(db,uid,goal,start,end);
      if(revision!==request||!records.isConnected)return;
      report=result;paint();
    }catch(error){
      console.warn('[Coach] history query failed',error?.code||error?.name||'UnknownError');
      if(revision!==request||!records.isConnected)return;
      records.innerHTML=historyControls(state)+`<p class="coach-deficit-note" role="status">${escape(error?.message||'歷史熱量紀錄讀取失敗，請稍後重試。')}</p><button type="button" class="coach-deficit-retry" data-msj-retry="1">重新查詢</button>`;
    }
  }
  records.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || !records.contains(button))return;
    if(button.dataset.msjBucket){state.selectedBucket=button.dataset.msjBucket;paint();return;}
    if(button.dataset.msjMode){
      const mode=button.dataset.msjMode;
      if(mode===state.mode)return;
      state.mode=mode;state.selectedBucket=null;
      if(mode==='custom'){
        const end=state.anchor>taiwanDate()?taiwanDate():state.anchor;
        state.customEnd=end;state.customStart=shiftDay(end,-13);
      }
      void refreshRecords();return;
    }
    if(button.dataset.msjNav){
      state.anchor=state.mode==='month'?moveMonth(state.anchor,button.dataset.msjNav==='prev'?-1:1):
        shiftDay(state.anchor,button.dataset.msjNav==='prev'?-7:7);
      if(state.anchor>taiwanDate())state.anchor=taiwanDate();
      state.selectedBucket=null;void refreshRecords();return;
    }
    if(button.dataset.msjToday){
      state.anchor=taiwanDate();state.customEnd=state.anchor;state.customStart=shiftDay(state.anchor,-13);
      state.selectedBucket=null;void refreshRecords();return;
    }
    if(button.dataset.msjRetry){void refreshRecords();return;}
    if(button.dataset.msjApply){
      const from=records.querySelector('#msjHistoryFrom')?.value;
      const to=records.querySelector('#msjHistoryTo')?.value;
      const now=taiwanDate();
      const warning=records.querySelector('.msj-history-input-error');warning?.remove();
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||
        from>to||to>now||daysApart(from,to)>365){
        const note=document.createElement('p');note.className='msj-history-input-error';note.setAttribute('role','alert');
        note.textContent='請選擇有效的開始與結束日期（最長 366 天，不能超過今天）。';
        button.closest('.msj-history-controls')?.append(note);return;
      }
      state.customStart=from;state.customEnd=to;state.anchor=to;state.selectedBucket=null;
      void refreshRecords();
    }
  });
  await refreshRecords();
}

export const __test = { safeDate, renderDeficitPlan };
