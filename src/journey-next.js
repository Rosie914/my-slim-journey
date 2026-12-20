import {coachWeek,sourceReview,bindSources} from './coach-week.mjs';
import {mealBreakdown,aiMealSample,aiMealPreview} from './meal-recall.mjs';
import { invokeAiWithDeadline } from "./ai-request.mjs";
import { mountLongTrend } from './coach-long-trend.mjs';
import { summarizeDailyMap } from './activity-dedupe.js';
import { completeMealField, summarizeCoachCoverage, renderCoachCoverage } from './daily-insight-v80.mjs';
// Batch 3: read-only, Taiwan-local wellness insights. No database writes.
import { calculateNutrition, renderNutritionBasis } from './nutrition.js';
const tw = (d=new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
const add=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const range=(day,n=1)=>[new Date(day+'T00:00:00+08:00').toISOString(),new Date(add(day,n)+'T00:00:00+08:00').toISOString()];
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
async function fetchAll(q){const out=[];for(let p=0;p<12;p++){const {data,error}=await q.range(p*500,p*500+499);if(error)throw error;out.push(...(data||[]));if((data||[]).length<500)return out;}throw Error('紀錄量超過本頁讀取上限');}
const actual=m=>m.filter(x=>x.source!=='planned');
function totals(meals){const t={calories:0,protein:0,carbs:0,fat:0};for(const m of meals)for(const x of m.meal_items||[]){t.calories+=num(x.calories);t.protein+=num(x.protein_g);t.carbs+=num(x.carbs_g);t.fat+=num(x.fat_g);}return t;}
async function mealsBetween(db,uid,start,days){const [a,b]=range(start,days);return actual(await fetchAll(db.from('meals').select('meal_type,source,eaten_at,meal_items(food_name,quantity,calories,protein_g,carbs_g,fat_g)').eq('user_id',uid).gte('eaten_at',a).lt('eaten_at',b).order('eaten_at',{ascending:false}).order('id',{ascending:false})));}
function summarizeCoachWeights(logs, start, split, end) {
  const latestByDay = new Map();
  for (const log of logs) {
    const timestamp = Date.parse(log.logged_at);
    const weight = Number(log.weight_kg);
    if (!Number.isFinite(timestamp) || !Number.isFinite(weight) || weight <= 0) continue;
    const day = tw(timestamp);
    if (day < start || day >= end) continue;
    const existing = latestByDay.get(day);
    if (!existing || timestamp > existing.timestamp) latestByDay.set(day, { timestamp, weight });
  }

  const previous = [];
  const recent = [];
  for (const [day, record] of latestByDay) {
    (day < split ? previous : recent).push(record.weight);
  }
  const summarize = weights => ({
    days: weights.length,
    average: weights.length ? weights.reduce((sum, weight) => sum + weight, 0) / weights.length : null
  });
  return { previous: summarize(previous), recent: summarize(recent) };
}

export async function loadNutritionTrend(db, uid, end = tw()) {
  const split = add(end, -7);
  const start = add(end, -14);
  const [from, to] = range(start, 14);
  const logs = await fetchAll(db.from("weight_logs").select("weight_kg,logged_at").eq("user_id", uid)
    .gte("logged_at", from).lt("logged_at", to).order("logged_at").order("id"));
  return summarizeCoachWeights(logs, start, split, end);
}

function coachStat(value, label) {
  return `<div><strong>${value}</strong><small>${label}</small></div>`;
}

function mondayOf(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return add(day, -((weekday + 6) % 7));
}

function summarizeActivities(activities) {
  const days=[...summarizeDailyMap(activities.filter(row=>Number.isFinite(Date.parse(row.logged_at)))).values()];
  const workoutRows=days.flatMap(day=>day.workouts);
  const knownCalories=days.map(day=>day.activeCalories ?? (day.workouts.length&&day.workouts.every(row=>row.calories_burned!=null&&row.calories_burned!==''&&Number.isFinite(Number(row.calories_burned))&&Number(row.calories_burned)>=0)?day.workoutCalories:null)).filter(v=>v!==null);
  const stepTotals=days.map(day=>day.steps).filter(v=>v!==null);
  return {entries:workoutRows.length,minutes:days.reduce((sum,d)=>sum+d.minutes,0),caloriesPartial:knownCalories.reduce((sum,v)=>sum+v,0),calories:days.length&&knownCalories.length===days.length?knownCalories.reduce((sum,v)=>sum+v,0):null,steps:stepTotals.length?stepTotals.reduce((sum,v)=>sum+v,0):null};
}

function makeReviewSnapshot(weightTrend, meals, activities) {
  const items = meals.flatMap(meal => meal.meal_items || []);
  const daysWithMeals = new Set(meals.map(meal => tw(meal.eaten_at))).size;
  const caloriesComplete = completeMealField(meals,"calories");
  const proteinComplete = completeMealField(meals,"protein_g");
  const mealTotals = totals(meals);
  const activitySummary = summarizeActivities(activities);
  const recentWeight = weightTrend?.recent;
  return {
    weightAverageKg: recentWeight?.days >= 3 && Number.isFinite(Number(recentWeight.average))
      ? Number(recentWeight.average.toFixed(2)) : null,
    weightDays: recentWeight?.days || 0,
    daysWithMeals,
    averageCaloriesOnLoggedDays: caloriesComplete && daysWithMeals ? Math.round(mealTotals.calories / daysWithMeals) : null,
    averageProteinOnLoggedDaysG: proteinComplete && daysWithMeals ? Math.round(mealTotals.protein / daysWithMeals) : null,
    activityEntries: activitySummary.entries,
    activityMinutes: activitySummary.minutes,
    recordedActivityCalories: activitySummary.calories === null ? null : Math.round(activitySummary.calories),
  };
}

function renderPlanComparison(before, current) {
  if (!before || !current) return '<p class="muted">目前資料不足以比較這份建議前後的紀錄。</p>';
  const rows = [];
  if (before.weightAverageKg != null && current.weightAverageKg != null) {
    const change = current.weightAverageKg - before.weightAverageKg;
    rows.push(`體重週平均：${before.weightAverageKg.toFixed(2)} → ${current.weightAverageKg.toFixed(2)} kg（${change > 0 ? "+" : ""}${change.toFixed(2)} kg）`);
  }
  if (before.daysWithMeals && current.daysWithMeals) {
    const oldCalories = before.averageCaloriesOnLoggedDays == null ? "熱量資料不完整" : `${before.averageCaloriesOnLoggedDays} kcal/有記錄日`;
    const newCalories = current.averageCaloriesOnLoggedDays == null ? "熱量資料不完整" : `${current.averageCaloriesOnLoggedDays} kcal/有記錄日`;
    const oldProtein = before.averageProteinOnLoggedDaysG == null ? "蛋白質資料不完整" : `${before.averageProteinOnLoggedDaysG} g/有記錄日`;
    const newProtein = current.averageProteinOnLoggedDaysG == null ? "蛋白質資料不完整" : `${current.averageProteinOnLoggedDaysG} g/有記錄日`;
    rows.push(`飲食紀錄：${before.daysWithMeals} → ${current.daysWithMeals} 天；平均攝取 ${oldCalories} → ${newCalories}，蛋白質 ${oldProtein} → ${newProtein}`);
  }
  if (before.activityEntries || current.activityEntries) {
    const oldCalories = before.recordedActivityCalories == null ? "消耗未完整" : `${before.recordedActivityCalories} kcal`;
    const newCalories = current.recordedActivityCalories == null ? "消耗未完整" : `${current.recordedActivityCalories} kcal`;
    rows.push(`活動紀錄：${before.activityEntries || 0} → ${current.activityEntries || 0} 筆、${before.activityMinutes || 0} → ${current.activityMinutes || 0} 分鐘；消耗 ${oldCalories} → ${newCalories}`);
  }
  return rows.length
    ? `<div class="coach-plan-comparison"><h4>與生成當時相比</h4><ul>${rows.map(row => `<li>${safe(row)}</li>`).join("")}</ul><p class="muted">對照目前近 7 天紀錄；體重比較使用最近兩段週平均資料。</p></div>`
    : '<p class="muted">目前紀錄不足以比較這份建議前後的變化。</p>';
}

function planGeneratedLabel(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date)
    : "時間未記錄";
}

function renderCoachTrend(weights, goal, start, split, end) {
  const { recent, previous } = weights;
  const minDays = 3;
  const enough = recent.days >= minDays && previous.days >= minDays;
  const change = enough ? Math.round((recent.average - previous.average) * 100) / 100 : null;
  const displayDate = day => day.slice(5).replace("-", "/");
  const metric = week => week.average === null ? "—" : week.average.toFixed(2) + " kg";
  const changeLabel = change === null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(2)} kg`;
  let message = "每段至少需要 3 天體重紀錄才能比較。";
  if (enough) {
    const direction = change < -0.1 ? "下降" : change > 0.1 ? "上升" : "接近持平";
    message = `最近 7 天的平均體重${direction}。持續觀察後續週平均，再回顧原本的計畫。`;
  }
  const windowLabel = (first, last, days) => `${displayDate(first)}–${displayDate(add(last, -1))} · ${days}/7 天`;
  let stage = '<p class="muted">目前無可顯示的階段目標。</p>';
  if (goal.ready && goal.targetDate && goal.targetWeight !== null) {
    stage = `<p>目前階段 <b>${safe(goal.stageName || "階段目標")}</b> · ${goal.targetWeight} kg · ${safe(goal.targetDate.replaceAll("-", "/"))}</p>`;
    if (enough && recent.average <= goal.targetWeight && goal.goalMode === "lose") {
      stage += '<p class="muted">最近 7 天平均已達目前階段的體重目標。</p>';
    } else if (enough && goal.goalMode === "lose") {
      stage += `<p class="muted">以最近 7 天平均計算，距離階段目標還有 ${(recent.average - goal.targetWeight).toFixed(2)} kg。</p>`;
    }
  }
  return `<div class="next-stats">
    ${coachStat(metric(previous), windowLabel(start, split, previous.days))}
    ${coachStat(metric(recent), windowLabel(split, end, recent.days))}
    ${coachStat(changeLabel, "兩段平均差")}
  </div><p>${message}</p>${stage}<p class="muted">以台灣時間計算至昨天。每天採最新一筆體重。</p>`;
}

function renderCoachRecords(week, activities, goal) {
  const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
  const stats=[],notes=[],activity=activities?summarizeActivities(activities):null;
  if(week){
    const {calories,protein}=week.summary;
    const metric=(row,label,unit,target)=>{
      const digits=unit==='g'?1:0;
      const amount=row.days?Number(row.average.toFixed(digits)):null;
      stats.push(coachStat(amount==null?'—':fmt.format(amount)+' '+unit,`日均${label} · ${row.days} 天`));
      if(!goal.ready||row.days<4||!(target>0))return;
      const diff=Number((amount-target).toFixed(digits));
      const delta=diff===0?'相同':(diff>0?'高 ':'低 ')+fmt.format(Math.abs(diff))+' '+unit;
      notes.push(`${label}平均與目標 ${fmt.format(target)} ${unit} ${diff?'相比，':''}${delta}。`);
    };
    metric(calories,'熱量','kcal',goal.calorieTarget);
    metric(protein,'蛋白質','g',goal.protein);
    stats.push(coachStat(week.mealDays+'/7','飲食紀錄天數'));
    if(!goal.ready)notes.push('完成個人設定後，可對照目標。');
    else if(calories.days<4||protein.days<4)notes.push('各項累積 4 天數值齊全的紀錄後，再與目標比較。');
  }else notes.push('暫時無法讀取飲食紀錄。');
  if(activity){
    const energy=activity.calories!=null?fmt.format(activity.calories):activity.caloriesPartial?fmt.format(activity.caloriesPartial)+'*':'—';
    stats.push(coachStat(energy,'活動熱量合計 kcal'));
    if(activity.calories==null&&activity.caloriesPartial)notes.push('* 部分日期缺活動熱量，只顯示已知小計。');
  }else notes.push('暫時無法讀取運動紀錄。');
  return `<div class="next-stats">${stats.join('')}</div>
    ${week?'<p class="muted">截至昨天，熱量與蛋白質各自只計入有記餐且該項數值齊全的日期。漏記的餐點可能影響平均。</p>'+sourceReview(week):''}
    ${notes.length?'<div class="coach-feedback"><ul>'+notes.map(t=>'<li>'+safe(t)+'</li>').join('')+'</ul></div>':''}
    ${activity?`<p>運動 ${activity.entries} 筆 · ${fmt.format(activity.minutes)} 分鐘 · ${activity.steps==null?'步數未記錄':fmt.format(activity.steps)+' 步'}</p>
    <p class="muted">同一天優先採用 Apple 健康的全天活動熱量，包含日常走動和運動。沒有摘要時才採用已記錄的運動消耗。</p>`:''}`;
}

function renderAiPlan(plan) {
  const list = (title, items) => Array.isArray(items) && items.length
    ? `<div><h4>${title}</h4><ul>${items.map(item => `<li>${safe(item)}</li>`).join("")}</ul></div>` : "";
  return `<section class="coach-ai-result" aria-live="polite">
    <h4>${safe(plan.summary)}</h4>
    <p><b>階段速度：</b>${safe(plan.pace)}</p>
    ${list("飲食策略", plan.foodActions)}
    ${list("活動策略", plan.activityActions)}
    <p><b>進度停滯時：</b>${safe(plan.plateauAdvice)}</p>
    <p class="muted">AI 文字建議參考你的階段與近期紀錄；熱量、蛋白質和運動數值仍以 App 顯示的計算值為準。</p>
  </section>`;
}

const coachReads=new WeakMap();
export async function renderCoachGuidance(db, uid, profile, weight, openDay) {
  const anchor = document.getElementById("anCoach");
  if (!anchor) return;
  const read={};coachReads.set(anchor,read);
  const end = tw();
  const split = add(end, -7);
  const start = add(end, -14);
  const currentWeekStart = mondayOf(end);
  const [activityFrom, to] = range(split, 7);
  const [weightResult, mealResult, activityResult, plansResult] = await Promise.allSettled([
    loadNutritionTrend(db, uid, end),
    mealsBetween(db, uid, split, 7),
    fetchAll(db.from("activity_logs").select("id,activity_type,logged_at,created_at,notes,duration_minutes,steps,calories_burned,total_calories,resting_calories").eq("user_id", uid)
      .gte("logged_at", activityFrom).lt("logged_at", to).order("id")),
    db.from("coach_weekly_plans").select("week_start,generated_at,plan,review_snapshot")
      .eq("user_id", uid).order("week_start", { ascending: false }).limit(8)
  ]);
  if (!document.contains(anchor)||coachReads.get(anchor)!==read) return;
  const coverage=summarizeCoachCoverage({meals:mealResult.status==='fulfilled'?mealResult.value:null,activities:activityResult.status==='fulfilled'?activityResult.value:null,weightTrend:weightResult.status==='fulfilled'?weightResult.value:null,end});
  const historyUnavailable = plansResult.status === "rejected" || Boolean(plansResult.value?.error);
  const savedPlans = historyUnavailable ? [] : plansResult.value.data || [];
  const currentPlan = savedPlans.find(item => item.week_start === currentWeekStart) || null;
  const currentReviewSnapshot = makeReviewSnapshot(
    weightResult.status === "fulfilled" ? weightResult.value : null,
    mealResult.status === "fulfilled" ? mealResult.value : [],
    activityResult.status === "fulfilled" ? activityResult.value : []
  );
  const goal = calculateNutrition({ ...profile, _weightTrend: weightResult.value }, weight?.weight_kg, end);
  const unavailable = '<p class="muted">暫時無法讀取這項紀錄。</p>';
  const weightSummary = weightResult.status === "fulfilled"
    ? renderCoachTrend(weightResult.value, goal, start, split, end)
    : unavailable;
  const week=mealResult.status==='fulfilled'?coachWeek(mealResult.value,end):null;
  const recordsSummary=renderCoachRecords(week,activityResult.status==='fulfilled'?activityResult.value:null,goal);
  const plan = goal.ready
    ? renderNutritionBasis(goal) + goal.warnings.map(warning => `<p class="muted">${safe(warning)}</p>`).join("")
    : `<p class="muted">${safe(goal.reason || "請先補齊個人與體重資料。")}</p>`;
  const priorPlans = savedPlans.filter(item => item.week_start !== currentWeekStart);
  const savedPlanHistory = historyUnavailable
    ? '<p class="muted" role="status">暫時無法讀取 AI 建議歷史。</p>'
    : priorPlans.length
      ? `<details class="coach-ai-history"><summary>歷次 AI 建議（${priorPlans.length} 週）</summary>${priorPlans.map(item => `
          <details class="coach-ai-history-item">
            <summary>${safe(String(item.week_start || "").replaceAll("-", "/"))} 週 · ${safe(planGeneratedLabel(item.generated_at))}</summary>
            ${renderPlanComparison(item.review_snapshot, currentReviewSnapshot)}
            ${renderAiPlan(item.plan || {})}
          </details>`).join("")}</details>`
      : '<p class="muted">尚無前週 AI 建議。</p>';
  const currentPlanMarkup = currentPlan
    ? `<p class="muted">本週已保存建議 · 最近更新 ${safe(planGeneratedLabel(currentPlan.generated_at))}</p>${renderAiPlan(currentPlan.plan || {})}`
    : '<p class="muted">尚未產生本週建議。</p>';
  const mealSample=aiMealSample(mealResult.status==='fulfilled'?mealResult.value:[]);
  anchor.innerHTML = `${document.getElementById("coachGoalPreview") ? "" : `<h3>目前營養估算</h3>${plan}`}
    ${renderCoachCoverage(coverage)}
    ${mealResult.status==='fulfilled'?mealBreakdown(mealResult.value,split,end,true):''}
    <h3>近 14 天體重回顧</h3>${weightSummary}
    <h3>近 7 天飲食與活動</h3>${recordsSummary}
    <section class="coach-ai">
      <h3>AI 個人化策略</h3>
      <p class="muted">按下產生後，會傳送年齡、體重、目標、近兩週體重平均、近一週活動與飲食摘要及最多 10 筆已吃餐點給 Google Gemini。每餐最多 6 項，不含照片與備註。建議及週摘要會存到你的 Supabase 帳號。</p>
      ${mealResult.status==='fulfilled'?aiMealPreview(mealSample):''}
      ${goal.ready && coverage.ready && !historyUnavailable
        ? `<button type="button" id="generateAiPlan">${currentPlan ? "重新產生本週建議" : "產生本週建議"}</button>`
        : `<p class="muted">${!goal.ready?'請先補齊個人資料，再產生 AI 建議。':'部分紀錄或歷史建議讀取失敗，請先重新整理，以免覆蓋既有建議。'}</p>`}
      <div id="aiPlanOutput" class="coach-ai-output">${currentPlanMarkup}</div>
      <div id="aiPlanHistory">${savedPlanHistory}</div>
    </section>`;

  bindSources(anchor,openDay);
  for(const button of anchor.querySelectorAll('[data-coach-day]')){
    button.onclick=()=>openDay?.(button.dataset.coachDay);
  }
  const longTrendHost = document.createElement("div");
  const aiSection = anchor.querySelector(".coach-ai");
  if (aiSection) { aiSection.before(longTrendHost); void mountLongTrend(longTrendHost, db, uid, end); }
  const aiButton = anchor.querySelector("#generateAiPlan");
  const aiOutput = anchor.querySelector("#aiPlanOutput");
  if (aiButton && aiOutput) {
    aiButton.onclick = async () => {
      const priorOutput=aiOutput.innerHTML;
      aiButton.disabled = true;
      aiOutput.innerHTML = '<p class="muted">正在整理你的階段與紀錄……</p>';
      try {
        const meals = mealResult.status === "fulfilled" ? mealResult.value : [];
        const activities = activityResult.status === "fulfilled" ? activityResult.value : [];
        const activitySummary = summarizeActivities(activities);
        const daysWithMeals = new Set(meals.map(meal => tw(meal.eaten_at))).size;
        const mealItems = meals.flatMap(meal => meal.meal_items || []);
        const caloriesComplete = completeMealField(meals,"calories");
        const proteinComplete = completeMealField(meals,"protein_g");
        const weightTrend = weightResult.status === "fulfilled" ? weightResult.value : { recent: {}, previous: {} };
        const context = {
          currentWeightKg: goal.currentWeight,
          age: goal.age,
          stage: goal.targetWeight === null ? null : {
            name: goal.stageName,
            targetWeightKg: goal.targetWeight,
            targetDate: goal.targetDate,
            daysRemaining: goal.daysRemaining,
            requiredWeeklyLossKg: Number(goal.requiredWeekly.toFixed(2))
          },
          plan: {
            weeklyLossKg: Number(goal.weeklyChange.toFixed(2)),
            dailyCalories: goal.calorieTarget,
            dailyProteinG: goal.protein,
            dailyExtraActivityKcal: goal.plannedExtraActivity,
            maximumWeeklyLossKg: Number(goal.rateLimit.toFixed(2))
          },
          trend: {
            previousAverageKg: weightTrend.previous?.average == null ? null : Number(weightTrend.previous.average.toFixed(2)),
            previousDays: weightTrend.previous?.days || 0,
            recentAverageKg: weightTrend.recent?.average == null ? null : Number(weightTrend.recent.average.toFixed(2)),
            recentDays: weightTrend.recent?.days || 0
          },
          recentRecords: {
            daysWithMeals,
            averageCaloriesOnLoggedDays: caloriesComplete && daysWithMeals ? Math.round(totals(meals).calories / daysWithMeals) : null,
            averageProteinOnLoggedDaysG: proteinComplete && daysWithMeals ? Math.round(totals(meals).protein / daysWithMeals) : null,
            activityEntries: activitySummary.entries,
            activityMinutes: activitySummary.minutes,
            recordedActivityCalories: activitySummary.calories === null ? null : Math.round(activitySummary.calories),
            recentMeals: mealSample
          }
        };
        const { data } = await invokeAiWithDeadline(db, "personalized-weight-plan", { context }, { timeoutMs:50000, isCurrent:() => aiButton.isConnected, uid });
        if (!data?.success || !data?.plan) throw new Error(data?.error || "AI 暫時無法產生建議，請稍後再試。");
        const verified = await db.auth.getUser();
        if (!aiButton.isConnected || verified.error || verified.data?.user?.id !== uid) return;
        const generatedAt = new Date().toISOString();
        const { error: saveError } = await db.from("coach_weekly_plans").upsert({
          user_id: uid,
          week_start: currentWeekStart,
          generated_at: generatedAt,
          plan: data.plan,
          review_snapshot: currentReviewSnapshot
        }, { onConflict: "user_id,week_start" });
        aiButton.textContent = "重新產生本週建議";
        aiOutput.innerHTML = `${saveError
          ? `<p class="muted" role="status">建議已產生，但儲存失敗：${safe(saveError.message)}</p>`
          : `<p class="muted">本週建議已保存 · ${safe(planGeneratedLabel(generatedAt))}</p>`}${renderAiPlan(data.plan)}`;
      } catch (error) {
        if(aiButton.isConnected)aiOutput.innerHTML = `<p class="muted" role="status">${safe(error.message || "AI 暫時無法產生建議，請稍後再試。")}</p>${priorOutput}`;
      } finally {
        aiButton.disabled = false;
      }
    };
  }
}
