import {accountReadDeadline} from "./candidate-ux.mjs";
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

// Distinguish a user's deadline requirement from the more conservative plan
// adopted by calculateNutrition. Both derive from the same active goal stage.
// This helper does not mutate targets or bypass meal-calorie safeguards.
function goalDeadlineComparison(goal) {
  const current = Number(goal?.currentWeight);
  const desired = Number(goal?.targetWeight);
  const days = Number(goal?.daysRemaining);
  const valid = goal?.goalMode === "lose" && goal?.targetDate &&
    Number.isFinite(current) && Number.isFinite(desired) &&
    Number.isFinite(days) && days > 0 && current > desired;
  const daily = valid ? Math.max(0, Math.round((current - desired) * 7700 / days)) : 0;
  return { valid: Boolean(valid), daily, weekly: daily * 7,
    weightGap: valid ? current - desired : 0,
    execution: Math.max(0, Math.round(Number(goal?.executionDeficit) || 0)) };
}

function renderDeficitPlan(goal, loggedAt) {
  const recorded = Date.parse(loggedAt);
  const measuredDate = Number.isFinite(recorded)
    ? new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit'}).format(recorded)
    : '';
  const basis = goal.usingStartWeight ? '起始體重' : ('最新量測 ' + measuredDate).trim();
  const target = goalDeadlineComparison(goal);
  const daily = goal.goalMode === "lose" ? Math.max(0, Math.round(goal.plannedDeficit)) : 0;
  const optional = Math.max(0, Math.round(goal.plannedExtraActivity || 0));
  const intakeGap = Math.max(0, Math.round(Number(goal.tdee || 0) - Number(goal.calorieTarget || 0)));
  const intakeBasisLabel = goal.manual ? '手動設定' : goal.intakeBasis === 'bmr' ? 'BMR 基準' : goal.intakeBasis === 'gain' ? 'TDEE＋增肌參考' : 'TDEE 維持參考';
  const intakeBasisExplanation = goal.manual ? '目前使用手動熱量；想改回 BMR 自動參考，可在 Coach 的「調整飲食計畫」清空「自訂熱量」並儲存。'
    : goal.intakeBasis === 'bmr' ? `依 BMR ${fmt(goal.bmr)} kcal 計算${goal.bmr < goal.calorieFloor ? `；採用 ${fmt(goal.calorieFloor)} kcal 攝取參考下限` : ''}。`
    : goal.intakeBasis === 'gain' ? '增肌模式依 TDEE 加上活動量參考估算。'
    : '維持模式或沒有進行中的減脂階段時，以 TDEE 作為飲食參考。';
  const stage = target.valid
    ? `<section class="msj-goal-deadline-panel" aria-label="依設定的體重與日期追蹤熱量赤字">
         <div class="msj-goal-deadline-head"><div><span>你的階段目標</span><strong>${escape(goal.targetWeight)} kg · ${escape(goal.targetDate)}</strong></div>
           <small>剩 ${goal.daysRemaining} 天 · 約差 ${target.weightGap.toFixed(2)} kg</small></div>
         <p class="msj-goal-deadline-message">${basis} · ${goal.currentWeight} kg<br>期限換算值僅供追蹤，無須刻意補足赤字。</p>
         ${daily > target.execution + 50 ? `<p class="msj-goal-deadline-caution">目前飲食與選擇性活動安排估算約 ${fmt(target.execution)} kcal／日，與期限追蹤值不同。實際成果請看下方紀錄。</p>` : ''}
       </section>`
    : goal.targetWeight != null && goal.targetDate
      ? `<p class="coach-deficit-note">階段目標 ${escape(goal.targetWeight)} kg · ${escape(goal.targetDate)}；已到期限或體重已達標，可調整下一階段。</p>`
      : '<p class="coach-deficit-note">請先在 Coach 的「減重目標階段」建立目標體重及期限，App 才能推算個人赤字追蹤基準。</p>';
  return `${stage}
    <div class="coach-deficit-grid" aria-label="依體重與目標期限計算的追蹤赤字">
      <div><span>每日目標赤字 · 依期限</span><strong>${fmt(daily)} <small>kcal</small></strong></div>
      <div><span>每週目標赤字 · 依期限</span><strong>${fmt(daily * 7)} <small>kcal</small></strong></div>
    </div>
    <section class="msj-coach-energy-summary" aria-label="基礎代謝、日常總消耗與飲食參考">
      <div class="msj-coach-energy-duo">
        <div><span>基礎代謝 <abbr title="Basal Metabolic Rate">BMR</abbr></span><strong>${fmt(goal.bmr)} <small>kcal</small></strong><small>靜息狀態的估算需求</small></div>
        <div><span>日常總消耗 <abbr title="Total Daily Energy Expenditure">TDEE</abbr></span><strong>${fmt(goal.tdee)} <small>kcal</small></strong><small>含日常活動的消耗估算</small></div>
      </div>
      <div class="msj-coach-intake-line"><div><span>每日飲食參考 <em>${escape(intakeBasisLabel)}</em></span><strong>${fmt(goal.calorieTarget)} <small>kcal</small></strong></div>
        <p>${escape(intakeBasisExplanation)}</p></div>
      <p class="msj-coach-macro-note">營養參考：蛋白質 ${fmt(goal.protein)} g · 碳水 ${fmt(goal.carbs)} g · 脂肪 ${fmt(goal.fat)} g</p>
    </section>
    <details class="msj-coach-plan-details"><summary>查看代謝與赤字計算依據</summary>
      <div class="coach-deficit-details">
        <div><span>BMR 公式（依目前體重、身高、年齡與生理性別）</span><b>${fmt(goal.bmr)} kcal</b></div>
        <div><span>活動係數</span><b>× ${goal.activityFactor}</b></div>
        <div><span>未同步 Apple TOTAL 時的久坐基準 TDEE</span><b>${fmt(Math.round(goal.bmr * 1.2))} kcal</b></div>
        <div><span>飲食參考與 TDEE 的估算差</span><b>${fmt(intakeGap)} kcal</b></div>
        <div><span>選擇性額外活動（未視為已完成）</span><b>${fmt(optional)} kcal</b></div>
        <div><span>飲食＋活動安排估計可產生</span><b>${fmt(target.execution)} kcal／日</b></div>
      </div>
      <p class="coach-deficit-note">BMR 是靜息代謝的公式估計，並非 Apple Fitness 靜態能量；TDEE 是整天的消耗估計。兩者都不是實際攝取量。飲食目標是參考值，不能單靠 BMR 保證期限達標。實際赤字以 Apple Fitness 全日 TOTAL 減已記錄飲食為優先；Apple TOTAL 已包含活動與運動，不會重複相加。</p>
      <p class="coach-deficit-note">期限赤字依「目前體重 − 目標體重」× 7,700 ÷ 剩餘天數估算；每週為每日乘 7，不套用固定週減重上限。此為數學追蹤基準，非必須每天做到的飲食或運動指示。</p>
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
    const summary=document.createElement('summary');summary.textContent='展開體重與近期紀錄分析';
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
  section.innerHTML = planHeader(date) + renderDeficitPlan(goal, latestWeight?.logged_at)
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
      const result=await accountReadDeadline(()=>loadRangeDeficit(db,uid,goal,start,end),20000);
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

export const __test = { safeDate, renderDeficitPlan, goalDeadlineComparison };
