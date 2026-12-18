const FACTORS={sedentary:1.2,light:1.375,moderate:1.55,active:1.725,very_active:1.9};
const LABELS={sedentary:"久坐，幾乎沒有運動",light:"輕量活動，每週約 1–3 天",moderate:"中度活動，每週約 3–5 天",active:"高度活動，每週約 6–7 天",very_active:"非常高活動量"};
const num=v=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DAY_MS = 86400000;
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
 timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit"
});
const day = () => dateFormatter.format(new Date());
const date = value => {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
 const timestamp = Date.parse(value + "T00:00:00Z");
 return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
  ? timestamp : null;
};
const ageOf = (birth, today) => {
 if (date(birth) === null) return null;
 const age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4))
  - Number(today.slice(5) < birth.slice(5));
 return age > 0 && age < 120 ? age : null;
};

// Use the measurement available on the selected day, even if the profile
// is missing demographic fields needed for the nutrition estimate.
export function selectGoalStage(profile, currentWeight, today = day()) {
 const measured = num(currentWeight);
 const latest = measured > 0 ? measured : num(profile?.start_weight_kg);
 const upcoming = (profile?._stages || [])
  .filter(stage => date(stage?.target_date) !== null && stage.target_date >= today && num(stage.target_weight_kg) > 0)
  .sort((a, b) => a.target_date.localeCompare(b.target_date));
 if (!(latest > 0) || (profile?.goal_mode || "lose") !== "lose") return upcoming[0] ?? null;
 // Retain the final milestone for the completed state.
 return upcoming.find(stage => latest > num(stage.target_weight_kg)) ?? upcoming.at(-1) ?? null;
}

export function calculateNutrition(profile, currentWeight, today = day()) {
 const height = num(profile?.height_cm);
 const measured = num(currentWeight);
 const latest = measured > 0 ? measured : num(profile?.start_weight_kg);
 const age = ageOf(profile?.birth_date, today);
 const sex = profile?.sex;
 const missing = [];
 if (!(height > 0)) missing.push("身高");
 if (!(latest > 0)) missing.push("目前體重（或起始體重）");
 if (!age) missing.push("出生日期");
 if (!["female", "male"].includes(sex)) missing.push("生理性別");
 if (missing.length) return { ready: false, missing };
 if (age < 20) return { ready: false, missing: [], reason: "此營養估算適用於 20 歲以上的成人。" };

 const weightTrend = profile?._weightTrend;
 const recent = weightTrend?.recent;
 const previous = weightTrend?.previous;
 const trendWeight = recent?.days >= 3 && num(recent.average) > 0 ? recent.average : null;
 const weight = trendWeight ?? latest;
 const previousWeight = previous?.days >= 3 && num(previous.average) > 0 ? previous.average : null;
 const observedChange = trendWeight !== null && previousWeight !== null
  ? Math.round((trendWeight - previousWeight) * 100) / 100 : null;
 const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161));
 const activityFactor = FACTORS[profile?.activity_level] || FACTORS.sedentary;
 const tdee = Math.round(bmr * activityFactor);
 const goalMode = profile?.goal_mode || "lose";
 const active = selectGoalStage(profile, latest, today);
 const targetWeight = num(active?.target_weight_kg);
 const daysRemaining = active ? Math.round((date(active.target_date) - date(today)) / DAY_MS) : null;
 // The stage gap follows the latest measurement. Only metabolic estimates use the smoothed weight.
 const desiredChange = targetWeight === null ? 0 : latest - targetWeight;
 const requiredWeekly = goalMode === "lose" && daysRemaining > 0 ? Math.max(0, desiredChange * 7 / daysRemaining) : 0;
 // User's stage weight + deadline is the REAL progress target, without a 0.38/0.5 kg/week cap.
 // This is an energy-equivalence tracking benchmark, NOT a calorie intake or workout prescription.
 const requiredDailyDeficit = goalMode === "lose" && active && desiredChange > 0 && daysRemaining > 0
  ? Math.round(desiredChange * 7700 / daysRemaining) : 0;
 const rateLimit = Math.min(0.5, weight * 0.0075);
 const floor = sex === "female" ? 1200 : 1500;
 const dueToday = goalMode === "lose" && daysRemaining === 0 && desiredChange > 0;
 const reached = goalMode === "lose" && active && desiredChange <= 0;
 const fastLoss = goalMode === "lose" && observedChange !== null && -observedChange > rateLimit;
 const flatOrRising = goalMode === "lose" && observedChange !== null && observedChange >= -0.1;
 const paused = dueToday || fastLoss || reached;
 // The user's configured deadline determines the progress goal. It must NOT
 // silently change the food reference to TDEE if the conservative activity plan
 // pauses (the old behavior made a 1,417 kcal TDEE appear as the intake goal).
 // While an active weight-loss stage remains, use estimated BMR as the *reference*
 // for the food target, subject to the existing intake minimum. This is an
 // estimate to review, not a medical prescription nor a way to force the deadline.
 // Maintenance / gain have different needs and still use TDEE-based references.
 const plannedRate = goalMode === "lose" && !paused ? Math.min(requiredWeekly, rateLimit) : 0;
 const earlierRate = flatOrRising && daysRemaining !== null && targetWeight !== null
  ? Math.max(0, (previousWeight - targetWeight) * 7 / (daysRemaining + 7)) : plannedRate;
 const rate = Math.min(plannedRate, earlierRate);
 const deficit = Math.min(500, rate * 7700 / 7);
 const intakeBasis = goalMode === "lose" && active && desiredChange > 0 ? "bmr"
  : goalMode === "gain" ? "gain" : "tdee";
 const automaticTarget = Math.max(floor, Math.round(
  intakeBasis === "bmr" ? bmr : intakeBasis === "gain" ? tdee + 150 : tdee
 ));
 const override = num(profile?.calorie_target_override);
 const manual = override !== null && override >= floor;
 const calorieTarget = manual ? Math.round(override) : automaticTarget;
 const protein = Math.round(Math.max(0, num(profile?.protein_target_g) ?? weight * 1.4));
 const fat = Math.round(Math.max(0, num(profile?.fat_target_g) ?? weight * 0.8));
 const carbs = Math.round(Math.max(0, num(profile?.carbs_target_g) ?? (calorieTarget - protein * 4 - fat * 9) / 4));
 const macroCalories = protein * 4 + carbs * 4 + fat * 9;
 const energyDifference = calorieTarget - tdee;
 const plannedExtraActivity = goalMode === "lose" && active && !paused
  ? Math.min(200, Math.max(0, Math.round(deficit + energyDifference))) : 0;
 // An optional, NOT-guaranteed, illustration of the current diet/activity arrangement.
 const executionDeficit = Math.max(0, plannedExtraActivity - energyDifference);
 // Progress bars in Home/Coach use the deadline-derived benchmark, not executionDeficit.
 const plannedDeficit = requiredDailyDeficit;
 const weeklyChange = requiredWeekly;
 const warnings = [];
 if (!manual && fastLoss) {
  warnings.push("近兩段週平均下降較快，建議檢視飲食與活動安排；階段目標赤字仍依設定期限計算。");
 } else if (!manual && dueToday) {
  warnings.push("階段期限是今天，請確認是否要延長期限；不會為了期限而突然減少飲食。");
 } else if (!manual && reached) {
  warnings.push("已達此階段體重目標，飲食建議改為維持估算。");
 } else if (!manual && goalMode === "lose" && !active) {
  warnings.push("目前沒有進行中的階段，飲食建議以維持熱量估算。");
 }
 if (requiredDailyDeficit > executionDeficit + 50) {
  warnings.push(`你設定的期限所需赤字約 ${requiredDailyDeficit} kcal／日，已用於進度追蹤；目前飲食與選擇性活動的安排估計約 ${Math.round(executionDeficit)} kcal／日，兩者有差距。App 不會藉此要求極低熱量飲食或過量運動。`);
 }
 if (rate < plannedRate && !manual) warnings.push("目前的飲食安排參考近期體重變化，但不影響你設定的期限目標。");
 if (override !== null && !manual) warnings.push("自訂攝取熱量低於建議下限，已採用較高的自動估算值。");
 if (!manual && intakeBasis === "bmr" && bmr < floor) warnings.push(`估算 BMR 為 ${bmr} kcal；目前每日飲食參考採用 ${floor} kcal，不會直接把較低的 BMR 當成必須攝取的數字。`);
 if (height > 0 && targetWeight !== null && targetWeight / (height / 100) ** 2 < 18.5) warnings.push("這個體重目標低於一般成人 BMI 18.5 的參考範圍，建議與醫療專業人員確認適合的目標。");

 return {
  ready: true, age, sex, height, bmr, tdee, calorieTarget, protein, carbs, fat, macroCalories,
  goalMode, goalLabel: ({ lose: "減脂", maintain: "維持體重", gain: "增肌" })[goalMode] || "自訂",
  activityLabel: LABELS[profile?.activity_level] || LABELS.sedentary,
  targetDate: active?.target_date ?? null, daysRemaining, currentWeight: latest, metabolicWeight: weight, usingStartWeight: !(measured > 0), targetWeight,
  targetBodyFat: num(profile?.target_body_fat_pct), stageName: active?.stage_name ?? null,
  weeklyChange, requiredWeekly, requiredDailyDeficit, executionDeficit, observedChange, energyDifference,
  plannedExtraActivity, plannedDeficit, activityFactor, rateLimit, plannedRate, appliedRate: rate,
  dailyIntakeDeficit: Math.max(0, tdee - calorieTarget), calorieFloor: floor,
  intakeBasis, automaticTarget, trendWeight, manual, warnings
 };
}

export function renderNutritionBasis(goal) {
 if (!goal.ready) return "";
 const trend = goal.trendWeight === null ? "最新體重或起始體重" : "最近完整 7 天平均";
 const stagePace = goal.targetWeight === null || goal.daysRemaining === null
  ? "目前沒有期限階段速度" : `依階段期限需每週約 ${goal.requiredWeekly.toFixed(2)} kg`;
 const observed = goal.observedChange === null ? "尚無兩段完整體重週平均可比較"
  : `近兩段 7 天平均變化 ${goal.observedChange > 0 ? "+" : ""}${goal.observedChange.toFixed(2)} kg`;
 const targetSource = goal.manual ? "自訂攝取目標"
  : goal.intakeBasis === "bmr" ? "依基礎代謝 BMR 的自動飲食參考" : "依總消耗 TDEE 的自動飲食參考";
 const intakeEquation = goal.manual
  ? `自訂 ${goal.calorieTarget} kcal（目前公式參考值 ${goal.automaticTarget} kcal，手動設定優先）`
  : goal.intakeBasis === "bmr"
    ? `依 BMR ${goal.bmr} kcal 估算${goal.bmr < goal.calorieFloor ? `，採用 ${goal.calorieFloor} kcal 的攝取參考下限` : ""}；TDEE ${goal.tdee} kcal 僅是總消耗估算，不是飲食目標`
    : goal.intakeBasis === "gain"
      ? `依 TDEE ${goal.tdee} kcal 加約 150 kcal 作為增肌參考`
      : `無進行中的減脂階段時，依 TDEE ${goal.tdee} kcal 作為維持參考`;
 return `<div class="nutrition-basis">
  <p class="nutrition-basis-intro">${targetSource} · 代謝估算使用${trend} ${goal.metabolicWeight.toFixed(2)} kg。</p>
  <div class="nutrition-basis-grid">
   <div><span>基礎代謝 BMR</span><b>${goal.bmr} kcal</b><small>10 × ${goal.metabolicWeight.toFixed(2)} + 6.25 × ${goal.height} − 5 × ${goal.age} ${goal.sex === "male" ? "+ 5" : "− 161"}</small></div>
   <div><span>日常總消耗 TDEE</span><b>${goal.tdee} kcal</b><small>${goal.bmr} × 活動係數 ${goal.activityFactor}</small></div>
   <div><span>階段期限目標</span><b>${stagePace}</b><small>${goal.targetWeight === null ? "先設定階段目標" : `目標 ${goal.targetWeight} kg · ${goal.targetDate} · 剩 ${goal.daysRemaining} 天`}</small></div>
   <div><span>期限所需赤字（追蹤基準）</span><b>${goal.plannedDeficit} kcal／日</b><small>${goal.plannedDeficit > 0 ? `（${goal.currentWeight} − ${goal.targetWeight}）× 7,700 ÷ ${goal.daysRemaining} 天` : "依最新體重與階段期限計算"}</small></div>
   <div><span>每日攝取參考</span><b>${goal.calorieTarget} kcal</b><small>${intakeEquation}</small></div>
   <div><span>飲食＋選擇性活動估算</span><b>${Math.round(goal.executionDeficit)} kcal／日</b><small>與期限目標分開，不代表實際達成；實際用 Apple TOTAL 減飲食</small></div>
  </div>
  <p class="nutrition-basis-note">${observed}。活動係數已包含日常活動；額外運動不強制，Apple TOTAL 也不可再重複加上運動。期限赤字是數學追蹤基準，不是飲食或運動處方。</p>
 </div>`;
}
function bar(label,actual,target,unit){
 const a=Math.max(0,num(actual)??0),t=Math.max(0,num(target)??0);
 const pct=t>0?Math.min(100,100*a/t):0;
 return `<div class="nutrition-progress-item"><div class="nutrition-progress-label"><span>${label}</span><b>${a.toFixed(label==="熱量"?0:1)} / ${t.toFixed(0)} ${unit}</b></div><div class="nutrition-progress-track"><div class="nutrition-progress-fill" style="width:${pct}%"></div></div></div>`;
}
export function renderNutritionSummary(profile,currentWeight,totals){
 const g=calculateNutrition(profile,currentWeight);
 if(!g.ready)return `<section class="card nutrition-card"><p class="eyebrow">DAILY NUTRITION PLAN</p><h2>設定你的營養目標</h2><p>${g.reason ? esc(g.reason) : `尚缺少：<strong>${g.missing.map(esc).join("、")}</strong>`}</p><p class="muted">請至「設定」補齊並按「儲存個人設定」。營養目標的進階欄位可以全部留空。</p></section>`;
 const a=totals||{calories:0,protein:0,carbs:0,fat:0};
 const remaining=g.calorieTarget-(num(a.calories)??0);
 return `<section class="card nutrition-card">
 <p class="eyebrow">DAILY NUTRITION PLAN</p>
 <div class="nutrition-heading"><div><h2>${g.calorieTarget.toLocaleString("zh-TW")} kcal</h2><p class="muted">每日攝取參考 · ${esc(g.manual ? "手動設定" : g.intakeBasis === "bmr" ? "BMR 基準" : "TDEE 基準")}${g.stageName?" · "+esc(g.stageName):""}</p></div><span class="nutrition-goal-tag">${esc(g.goalLabel)}</span></div>
 <div class="nutrition-energy"><div><span>已攝取</span><b>${Math.round(num(a.calories)??0)} kcal</b></div><div><span>${remaining>=0?"剩餘":"超出"}</span><b>${Math.abs(Math.round(remaining))} kcal</b></div></div>
 ${bar("熱量",a.calories,g.calorieTarget,"kcal")}${bar("蛋白質",a.protein,g.protein,"g")}${bar("碳水",a.carbs,g.carbs,"g")}${bar("脂肪",a.fat,g.fat,"g")}
 <div class="nutrition-detail-grid"><div><span>BMR 基礎代謝</span><b>${g.bmr} kcal</b></div><div><span>TDEE 每日總消耗</span><b>${g.tdee} kcal</b></div><div><span>蛋白質目標</span><b>${g.protein} g</b></div><div><span>脂肪目標</span><b>${g.fat} g</b></div></div>
 <p class="muted">${esc(g.activityLabel)}</p>
 <p class="muted">${g.stageName?`階段目標：${esc(g.stageName)} · ${g.targetWeight} kg · ${g.targetDate}（剩餘 ${g.daysRemaining} 天）`:"目前無進行中的階段"}</p>
 <p class="muted">依階段期限所需每週約 ${g.weeklyChange.toFixed(2)} kg；每日目標赤字 ${g.plannedDeficit} kcal（追蹤基準，不是建議攝取赤字）。</p>
 ${g.warnings.map(w=>`<p class="muted" role="status">${esc(w)}</p>`).join("")}
 ${Math.abs(g.macroCalories-g.calorieTarget)>5?`<p class="muted">三大營養素換算熱量 ${g.macroCalories} kcal，與熱量目標不同；若使用手動設定，請檢查數值。</p>`:""}
 <p class="nutrition-disclaimer">以上為公式估算及規則式建議，非 AI 醫療判斷；需依實際體重趨勢與健康狀況調整。</p>
 </section>`;
}
