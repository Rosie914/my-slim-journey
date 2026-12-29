import {metricPreference} from './value-calendar.mjs';
import {loadBalanceMonth} from './deficit-insights.js';
import {mealPrefix,readOutbox,syncOutbox} from './meal-outbox.mjs';
import {dateToolbar,paintDateToolbar} from './date-toolbar.mjs';
import {priorFoods,waitingMeals,lunchAfter,carryEntry,carryPanel,repeatedIndexes} from './meal-carry.mjs';
import {mountMealAdjust,editSource} from './meal-adjust.mjs';
import {matchesForEstimate,repeatedEstimates,drawComparison} from './meal-compare.mjs';
import {sourcePanel,sourceList} from './daily-review.mjs';
import {entryTime,regularFoods,missingMeals,slotButtons} from './meal-flow.mjs';
import {openDayCopy,guardDayCopy} from './day-copy.mjs';
import {homeQuickMealType} from "./home-quick-route.mjs";
import {calendarColorHint,toneKey,toneDetail,monthDays,monthCaption,dateMark,reverseBatch,applyBatch,batchEditor} from './diary-tools.mjs';
import {comboManagement,rankCombos,uploadCombo,mergeCombos} from './combo-manager.mjs';
import {mountMealSearch} from './meal-recall.mjs';
import {photoChoices,photoCards,requestCorrection,reviewChanges,changesFor} from "./meal-review.mjs";
import {checkPhotoSelection} from "./photo-queue-guard.mjs";
import {mountDrafts} from './meal-drafts.mjs';
import {mealIdeas,findCombos,showBreakfast,mountPrep,rememberRatio} from './meal-prep.mjs';
import {mountRepeat,repeatOverlap} from './meal-repeat.mjs';
import {intakeState,makeBin,rememberDay} from './diary-actions.mjs';
import {attachPortion,editPortions,pickerSuggestions,pantry,basis} from './meal-portion.mjs';
import {createDiaryScrollGuard} from "./diary-day-scroll.mjs";
import { prepareAIPhoto } from "./photo-prep.mjs";
import { reviewNutrition, reviewBasket, reviewText, missingCore, nutritionValueKnown } from "./nutrition-review.mjs";
import { installHomeSwipe } from "./home-swipe.js";
import { manualFood, manualBatch, portionChecks, parseFoodPortion, resolveFoodMemory, memorySelection, rankPersonalFoods } from "./food-memory.mjs";
import { foodRecordDays, foodSignature } from "./daily-insight-v80.mjs";
import { invokeAiWithDeadline } from "./ai-request.mjs";
import { errorQuality } from "./ai-quality.mjs";
import { catalogDeadline } from "./catalog-deadline.mjs";
const $ = s => document.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day = () => dateFormatter.format(new Date());
const num = x => x === '' || x == null ? null : Number(x);
const keys=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg'];
const names=['熱量 kcal','蛋白質 g','碳水 g','脂肪 g','纖維 g','糖 g','鈉 mg'];
const nutritionLabels={calories:'熱量',protein_g:'蛋白質',carbs_g:'碳水',fat_g:'脂肪'};
const types={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'點心',other:'其他'};
const sourceLabels={ai_estimate:'AI 估算',manual:'手動輸入',favorite:'常吃食物',brand_label:'品牌標示',food_database:'食物資料庫'};
const isoDate = date => new Date(date+'T12:00:00+08:00').toISOString();
const future = date => date > day();
const options=(value='breakfast')=>Object.entries(types).map(([k,v])=>`<option value="${k}" ${k===value?'selected':''}>${v}</option>`).join('');
function numericFields(item, keysToShow) {
  return keysToShow.map(key => {
    const index = keys.indexOf(key);
    return `<label>${names[index]}<input data-n="${key}" type="number" min="0" step="any" value="${esc(item[key])}"></label>`;
  }).join("");
}

function catalogPortion(food, grams) {
  const ids = { calories:1008, protein_g:1003, carbs_g:1005, fat_g:1004, fiber_g:1079, sugar_g:2000, sodium_mg:1093 };
  const item = {food_name:food.description, serving_weight_g:grams, quantity:grams + " g", nutrition_source:"food_database", confidence:"high"};
  for (const [key, id] of Object.entries(ids)) {
    const value = food.foodNutrients?.find(n => n.nutrientId === id)?.value;
    item[key] = Number.isFinite(value) ? Math.round(value * grams / 100 * 100) / 100 : null;
  }
  return item;
}

function brandedPortion(food, amount) {
  const factor = amount / 100;
  const nutrients = food.nutrients || {};
  const map = {calories:"calories", protein_g:"protein_g", carbs_g:"carbs_g", fat_g:"fat_g",
    fiber_g:"fiber_g", sugar_g:"sugar_g", sodium_mg:"sodium_g"};
  const item = {
    food_name: [food.brand, food.name].filter(Boolean).join(" · "),
    quantity: `${amount} ${food.unit}`,
    serving_weight_g: food.unit === "g" ? amount : null,
    nutrition_source: "food_database",
    confidence: "medium"
  };
  for (const [key, nutrient] of Object.entries(map)) {
    const value = nutrients[nutrient];
    item[key] = Number.isFinite(value) ? Math.round(value * factor * (key === "sodium_mg" ? 1000 : 1) * 100) / 100 : null;
  }
  return item;
}

function splitRecipe(items, total, eaten) {
  if (![total, eaten].every(n => Number.isFinite(n) && n > 0) || eaten > total) {
    throw Error("請輸入大於零的份數，食用份數不能超過總份數。");
  }
  return items.map(item => {
    const part = { ...item };
    for (const field of ["serving_weight_g", ...keys]) {
      if (item[field] != null) part[field] = Math.round(item[field] * (eaten / total) * 100) / 100;
    }
    const unit = item.quantity?.endsWith(" ml") ? "ml" : "g";
    const originalAmount = Number.parseFloat(item.quantity);
    const amount = unit === "ml" ? originalAmount * eaten / total : part.serving_weight_g;
    if (Number.isFinite(amount)) part.quantity = `${Math.round(amount * 100) / 100} ${unit}`;
    return part;
  });
}

function itemForm(item = {}, index = 0, chooseType = false) {
  const source = item.nutrition_source || "manual";
  const missing = Object.entries(nutritionLabels).filter(([key]) => item[key] == null || item[key] === "").map(([, label]) => label);
  return `<div class="ms-item" data-original-index="${index}" data-source="${esc(source)}" data-confidence="${esc(item.confidence || "medium")}">
    <div class="ms-row"><b>食物</b><button type="button" class="ms-remove diary-link">移除</button></div>
    ${chooseType ? `<label>餐別<select data-n="meal_type">${options(item.meal_type)}</select></label>` : ""}
    <label>食物名稱<input data-n="food_name" required value="${esc(item.food_name)}"></label>
    <label>基準份量<input data-n="quantity" placeholder="例：1 碗" value="${esc(item.quantity)}"></label>
    <p class="ms-nutrition-status" data-nutrition-status>營養來源：${esc(sourceLabels[source] || "未標示")}${source === "ai_estimate" ? " · 請核對估算數值" : ""}${missing.length ? " · 待補 " + missing.join("、") : ""}</p>
    <div class="ms-grid">${numericFields(item, keys.slice(0, 4))}</div>
    <p data-nutrition-review class="msj-nutrition-review" ${reviewNutrition(item).length?"":"hidden"}>${esc(reviewText(reviewNutrition(item)))}</p>
    <details><summary>更多營養欄位</summary>
      <label>重量 g（選填）<input data-n="serving_weight_g" type="number" min="0" step="any" value="${esc(item.serving_weight_g)}"></label>
      <div class="ms-grid">${numericFields(item, keys.slice(4))}</div>
    </details>
  </div>`;
}
function updateNutritionStatus(row) {
  const missing = Object.entries(nutritionLabels).filter(([key]) =>
    row.querySelector(`[data-n="${key}"]`)?.value === "").map(([, label]) => label);
  const source = row.dataset.source || "manual";
  row.querySelector("[data-nutrition-status]").textContent =
    `營養來源：${sourceLabels[source] || "未標示"}${source === "ai_estimate" ? " · 請核對估算數值" : ""}${missing.length ? " · 待補 " + missing.join("、") : ""}`;
  const issue=row.querySelector('[data-nutrition-review]');
  if(issue){const item=Object.fromEntries(['quantity','serving_weight_g',...keys].map(k=>[k,row.querySelector(`[data-n="${k}"]`)?.value]));item.confidence=row.dataset.adjusted==='true'?'medium':row.dataset.confidence;const checks=reviewNutrition(item);issue.textContent=reviewText(checks);issue.hidden=!checks.length;}
}

function bindNutritionStatus(form) {
  form.addEventListener("input", event => {
    const row = event.target.closest(".ms-item");
    if (!row) return;
    if (["quantity", "serving_weight_g", ...keys].includes(event.target.dataset.n)) {
      row.dataset.source = "manual";
      row.dataset.adjusted = "true";
    }
    updateNutritionStatus(row);
  });
}

function readItem(el, original = {}) {
  const value = key => el.querySelector(`[data-n="${key}"]`)?.value;
  const adjusted = el.dataset.adjusted === "true";
  const item = {
    food_name: (value("food_name") || "").trim(),
    quantity: value("quantity") || null,
    serving_weight_g: num(value("serving_weight_g")),
    nutrition_source: adjusted ? "manual" : el.dataset.source || original.nutrition_source || "manual",
    confidence: adjusted ? "medium" : original.confidence || "medium"
  };
  for (const key of keys) item[key] = num(value(key));
  if (!item.food_name) throw Error("請輸入食物名稱");
  for (const key of [...keys, "serving_weight_g"]) {
    if (item[key] != null && (!Number.isFinite(item[key]) || item[key] < 0)) {
      throw Error("營養與重量不能是負數或無效數字");
    }
  }
  return item;
}
const save=async(db,meals)=>{const {data,error}=await db.rpc('save_meals_with_items',{p_meals:meals});if(error)throw error;return data};

const weekdayLabels = ["一", "二", "三", "四", "五", "六", "日"];
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit"
});
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
const number = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 1 });
const methodNames = { menu: "新增飲食", text: "AI 文字記錄", photo: "AI 拍照辨識", manual: "手動輸入",
  favorites: "常吃食物", favoriteEdit: "管理常吃食物", edit: "編輯餐點", review: "確認飲食紀錄" };

function suggestedMealType() {
  const hour = Number(timeFormatter.format(new Date()).slice(0, 2));
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 21) return "dinner";
  return "snack";
}

function shiftDay(value, offset) {
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function shiftMonth(value, offset) {
  const date = new Date(value + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function midnight(value) {
  return new Date(value + "T00:00:00+08:00").toISOString();
}

function visibleDate(value) {
  const [, month, date] = value.split("-");
  return Number(month) + " 月 " + Number(date) + " 日";
}

function calendarGrid(month, selected, today, markers, mode, balances, goals) {
  const first = month + "-01";
  const firstWeekday = (new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7;
  const last = Number(shiftDay(shiftMonth(month, 1) + "-01", -1).slice(-2));
  const labels = weekdayLabels.map(name => `<span class="diary-weekday">${name}</span>`).join("");
  const blanks = '<span aria-hidden="true"></span>'.repeat(firstWeekday);
  const days = Array.from({ length: last }, (_, index) => {
    const date = month + "-" + String(index + 1).padStart(2, "0");
    const marker=mode==='balance'?(balances?.get(date)??{text:'',html:''}):dateMark(markers.get(date),mode,goals?.get(date));
    const context=[date===today?'今天':'',marker.text].filter(Boolean).join('，');
    return `<button type="button" class="diary-day" data-date="${date}" aria-pressed="${date === selected}"
      aria-label="${date}${context ? "，" + context : ""}" ${date === today ? 'aria-current="date"' : ""}>
      ${index + 1}${marker.html}</button>`;
  }).join("");
  return labels + blanks + days;
}

function renderDaySummary(meals, selected, goal) {
  const planned = future(selected);
  const visibleMeals = meals.filter(meal => planned ? meal.source === "planned" : meal.source !== "planned");
  const items = visibleMeals.flatMap(meal => meal.meal_items || []);
  const total = key => {
    if(visibleMeals.some(m=>!m.meal_items?.length))return null;
    if(!items.length)return 0;
    const values=items.map(item=>nutritionValueKnown(item[key])?Number(item[key]):null);
    return values.some(value => value === null) ? null : values.reduce((sum, value) => sum + value, 0);
  };
  const compare = goal?.ready === true;
  const referenceTarget = compare && selected !== day();
  const intake = total("calories");
  const target = Number(goal?.calorieTarget);
  const scale = Math.max(intake ?? 0, target * 1.25);
  const macros = [
    { key: "protein_g", target: goal?.protein, label: "蛋白質", tone: "sage" },
    { key: "carbs_g", target: goal?.carbs, label: "碳水", tone: "lavender" },
    { key: "fat_g", target: goal?.fat, label: "脂肪", tone: "rose" }
  ];
  const missingLabels = [["calories", "熱量"], ...macros.map(({ key, label }) => [key, label])]
    .filter(([key]) => total(key) == null).map(([, label]) => label);
  const incompleteMeals = visibleMeals.map(meal => {
    const mealItems = meal.meal_items || [];
    const missing = missingCore(meal);
    return { meal, missing, foods: mealItems.map(item => item.food_name).filter(Boolean).join("、") };
  }).filter(entry => entry.missing.length);
  return `<div class="diary-calorie-summary">
    <div><small>${planned ? "預計攝取熱量" : "當日攝取熱量"}</small><strong>${intake == null ? "資料不完整" : number.format(intake)}${intake == null ? "" : "<span> kcal</span>"}</strong></div>
    ${compare && target > 0 ? `<small>目標 ${number.format(target)} kcal</small>` : ""}
    ${compare && target > 0 && Number.isFinite(target) ? `
    ${intake == null ? "" : `<div class="diary-energy" aria-hidden="true">
      <span style="width:${100 * Math.min(intake, target) / scale}%"></span>
      <span class="diary-energy-extra" style="width:${100 * Math.max(0, intake - target) / scale}%"></span>
      <i style="left:${100 * target / scale}%"></i>
    </div>
    <p class="diary-note">已記錄 ${number.format(100 * intake / target)}% · ${intake > target ? "超出 " + number.format(intake - target) + " kcal" : intake === target ? "剛好達到目標" : "距目標 " + number.format(target - intake) + " kcal"}</p>`}` : ""}
  </div>
  <div class="diary-macro-list">${macros.map(macro => {
    const actual = total(macro.key);
    const macroTarget = compare && Number.isFinite(Number(macro.target)) && Number(macro.target) > 0 ? Number(macro.target) : null;
    const percent = macroTarget && actual != null ? actual / macroTarget * 100 : 0;
    const barScale = Math.max(125, Math.ceil(percent / 25) * 25);
    const fillWidth = Math.min(percent, 100) * 100 / barScale;
    const extraWidth = Math.max(0, percent - 100) * 100 / barScale;
    return `<div class="diary-macro-row">
      <div><b>${macro.label}</b><span>${actual == null ? "資料不完整" : number.format(actual)}${macroTarget ? ` / ${number.format(macroTarget)}` : ""}${actual == null && macroTarget ? "" : " g"}</span></div>
      ${macroTarget && actual != null ? `<div class="diary-macro-meter ${macro.tone}" role="img" aria-label="${macro.label} ${number.format(actual)} 公克，目標 ${number.format(macroTarget)} 公克，${number.format(percent)}%">
        <span class="diary-macro-fill" style="width:${fillWidth}%"></span>
        ${extraWidth ? `<span class="diary-macro-overflow" style="width:${extraWidth}%"></span>` : ""}
        <i style="left:${10000 / barScale}%" aria-hidden="true"></i>
      </div>` : ""}
    </div>`;
  }).join("")}</div>${referenceTarget?`<p class="diary-note msj-history-target-caption" data-target-reference>${planned?"暫以今天的目標作參考":"依目前設定與截至當日的體重資料回算"}</p>`:""}${goal?.unavailable?'<p class="diary-note" role="status">目標暫時無法讀取，請點更新再試。</p>':""}${missingLabels.length ? `<p class="diary-note">部分食物尚未填寫${missingLabels.join("、")}；未填欄位不會當作 0 計算。</p>` : ""}${incompleteMeals.length ? `<details class="diary-missing-meals"><summary>${incompleteMeals.length} 筆餐點營養資料不完整 · 點選補齊</summary>
    <div>${incompleteMeals.map(({ meal, missing, foods }) => `<button type="button" data-fill-meal="${esc(meal.id)}">
      補齊${types[meal.meal_type] || types.other} · ${esc(foods || "餐點")}<small>缺少${missing.map(key => nutritionLabels[key]).join("、")}</small>
    </button>`).join("")}</div></details>` : ""}`;
}

function renderMeals(meals, canToggle = false, date=day()) {
  const gaps=missingMeals(meals,date);
  const shortcuts=slotButtons(gaps,date,day(),types);
  const groups = new Map(Object.keys(types).map(type => [type, []]));
  for(const meal of meals)groups.get(Object.hasOwn(types,meal.meal_type)?meal.meal_type:'other').push(meal);
  const energy=items=>items.length&&items.every(i=>i.calories!=null&&Number.isFinite(+i.calories))?
    number.format(items.reduce((n,i)=>n+Number(i.calories),0))+' kcal':'熱量待補';
  const emptyTypes=[];
  const sections=[...groups].flatMap(([type,entries])=>{
    if(!entries.length){if(!gaps.includes(type))emptyTypes.push(type);return [];}
    const actual=entries.filter(m=>!canToggle||m.source!=='planned');
    const items=actual.flatMap(m=>m.meal_items||[]);
    const remaining=entries.length-actual.length;
    const overview=actual.length?(canToggle?'':'預計 ')+energy(items)+(remaining?' · '+remaining+' 筆未吃':''):'尚未吃';
    return `<article class="diary-meal-group" data-group="${type}"><div class="diary-meal-heading">
      <div><h3>${types[type]}</h3><small>${overview}</small></div>
      <button type="button" class="diary-icon" data-add-type="${type}" aria-label="新增${types[type]}">＋</button></div>
      <details class="diary-records" open><summary>餐點明細</summary>${entries.map(meal=>{
        const foods=meal.meal_items||[],planned=meal.source==='planned',id=esc(meal.id);
        const title=foods.map(i=>[i.food_name||'食物',i.quantity].filter(Boolean).join(' ')).join('、')||'餐點';
        const incomplete=missingCore({meal_items:foods}).length>0;
        const label=planned?'未吃':'已吃';
        return `<div class="diary-entry${planned?' is-planned':''}" data-record="${id}">
          <button type="button" class="diary-entry-content" data-meal-action="edit" data-id="${id}" aria-label="編輯 ${esc(title)}">
          <b>${esc(title)}</b><small>${esc(timeFormatter.format(new Date(meal.eaten_at)))} · ${energy(foods)}${incomplete?' · 待補營養':''}</small></button>
          ${canToggle?`<button type="button" class="diary-eaten-toggle" data-meal-action="toggle-eaten" aria-label="${esc(title)}，${label}，切換為${planned?'已吃':'未吃'}" aria-pressed="${!planned}" data-id="${id}">${planned?'○ 未吃':'✓ 已吃'}</button>`:'<small class="meal-later">預計</small>'}
          <details class="diary-entry-menu"><summary aria-label="${esc(title)}，餐點選項">•••</summary>
            <div class="entry-options">
            <button type="button" data-meal-action="edit" data-id="${id}">${incomplete?'補齊營養':'編輯餐點'}</button>
            <button type="button" data-meal-action="favorite" data-id="${id}">加入常吃</button>
            ${type==='dinner'&&!planned&&foods.length?`<button type="button" data-meal-action="pack" data-id="${id}">隔天便當</button>`:''}
            <button type="button" data-meal-action="copy" data-id="${id}">複製餐點</button>
            <button type="button" data-meal-action="delete" data-id="${id}">刪除</button>
            </div>
          </details>
        </div>`;
      }).join('')}</details></article>`;
  });
  return shortcuts+sections.join('')+(emptyTypes.length?`<div class="diary-empty-meals" aria-label="新增其他餐別">
    <small>${sections.length||shortcuts?'其他餐別':'選擇餐別開始記錄'}</small><div>${emptyTypes.map(type=>`<button type="button" data-add-type="${type}">＋ ${types[type]}</button>`).join('')}</div>
  </div>`:'');
}

export function renderMealSuite() {
  return `<main class="diary" id="mealDiary">
    <section class="card diary-calendar">
      ${dateToolbar('diary')}
      <div id="diaryModes" role="group" aria-label="月曆顯示內容">
        <button type="button" data-mode="records">紀錄</button>
        <button type="button" data-mode="calories">熱量</button>
        <button type="button" data-mode="carbs_g">碳水</button>
        <button type="button" data-mode="protein_g">蛋白質</button>
        <button type="button" data-mode="balance">赤字</button>
      </div>
      <div id="diaryTones" hidden>${toneKey()}</div>
      <div id="diaryCalendarGrid" class="diary-calendar-grid" aria-label="選擇飲食日期；使用方向鍵切換日期"></div>
      <div class="diary-calendar-footer">
        <span id="diarySelected" aria-live="polite"></span>
      </div>
      <p id="diaryLegend" class="diary-note" role="status"></p>
    </section>
    <section class="card diary-overview">
      <div class="diary-title diary-day-head">
        <div><h2 id="diarySummaryTitle">當日飲食</h2><small id="diaryReadAt" role="status"></small></div>
        <div class="diary-day-actions"><button type="button" id="diaryRefresh">更新</button><button type="button" id="diaryAdd" aria-label="新增飲食">＋ 新增</button></div>
      </div>
      <details id="diaryPending" hidden>
        <summary aria-live="polite"></summary>
        <ul></ul>
        <p>連線後開啟飲食頁會自動同步，無須重複新增。</p>
      </details>
      <p id="diaryMessage" class="diary-note" role="status" hidden></p>
      <button type="button" id="diaryDrafts" hidden></button>
      <div class="meal-shortcuts"><button type="button" id="diaryHistory">找餐點</button><button type="button" id="diaryBin">最近刪除</button></div>
      <div data-meal-toast role="status" aria-live="polite" hidden></div>
      <div id="diarySummary"></div>
      <div id="diaryBatchBar" hidden>
        <button type="button" id="diaryBatchUndo" hidden>↶ 復原上次批次</button>
        <button type="button" id="diaryBatch">批次編輯</button>
      </div>
      <div id="diaryMeals"></div>
      <details data-old-copy><summary>複製餐點</summary>
        <button type="button" id="diaryCopyRecent" class="diary-link">複製最近一餐</button>
        <button type="button" id="diaryCopyYesterday" class="diary-link" hidden>複製整天</button>
      </details>
    </section>
    <dialog id="diaryDialog" aria-labelledby="diaryDialogTitle">
      <div class="diary-dialog-head">
        <div><h2 id="diaryDialogTitle"></h2><p id="diaryDialogDate" class="diary-note"></p></div>
        <button type="button" id="diaryClose" class="diary-icon" aria-label="關閉">×</button>
      </div>
      <div id="diaryDialogBody"></div>
    </dialog>
  </main>`;
}

function addFields(entries = [], type = "breakfast", editing=false) {
  const items = entries.length ? entries : [{}];
  return `<label>餐別<select name="meal_type">${options(type)}</select></label>
    ${editing?"":`<details><summary>用餐時間 · ${timeFormatter.format(new Date())}</summary><input aria-label="用餐時間" name="meal_time" type="time" value="${timeFormatter.format(new Date())}" required></details>`}
    <div data-items>${items.map((item, index) => itemForm(item, index)).join("")}</div>
    <button type="button" data-add-item class="diary-link">＋ 新增食物</button>`;
}

function editItemFields(form, originals, mountPicker) {
  const root = form.querySelector("[data-items]");
  bindNutritionStatus(form);
  const removedRows=[];
  const undo=document.createElement('button');undo.type='button';undo.className='edit-undo';undo.hidden=true;
  root.after(undo);
  const updateRemove=()=>{
    for(const b of root.querySelectorAll('.ms-remove'))b.hidden=root.children.length<2;
    const removed=removedRows.at(-1)?.node.querySelector('[data-n="food_name"]')?.value;
    undo.hidden=!removedRows.length;undo.textContent='↶ 復原移除的'+(removed?'「'+removed+'」':'食物');
    form.dispatchEvent(new Event('edit-items'));
  };
  mountPicker(form,originals,updateRemove);
  undo.onclick=()=>{
    const prev=removedRows.pop();if(!prev)return;
    root.insertBefore(prev.node,root.children[prev.index]||null);updateRemove();
  };
  root.onclick=event=>{
    if(!event.target.closest('.ms-remove')||root.children.length<2)return;
    const node=event.target.closest('.ms-item');
    removedRows.push({node,index:[...root.children].indexOf(node)});node.remove();updateRemove();
  };
  updateRemove();
  return () => [...root.children].map(element => readItem(element, originals[Number(element.dataset.originalIndex)]));
}

function favoriteFields(item={}) {
  const field = (key, label, attrs="") => `<label>${label}<input name="${key}" value="${esc(item[key])}" ${attrs}></label>`;
  return `${field("food_name", "名稱", "required")}${field("brand", "品牌（選填）")}
    ${field("serving_label", "份量（選填）")}${field("serving_weight_g", "重量 g（選填）", 'type="number" min="0" step="0.1"')}
    <div class="ms-grid">${keys.map((key, i) => field(key, names[i], 'type="number" min="0" step="0.1"')).join("")}</div>`;
}

async function mealRows(query) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await query.range(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < 500) return rows;
  }
}

export function initMealSuite(db, uid, config = {}) {
  const diary = $("#mealDiary");
  if (!diary) return;
  const get = id => diary.querySelector("#" + id);
  const grid = get("diaryCalendarGrid");
  const calendarToggle = get("diaryCalendarToggle");
  const dialog = get("diaryDialog");
  const body = get("diaryDialogBody");
  const banner = get("diaryMessage");
  let selected = config.selectedDate || day();
  diary.dataset.msjSelectedDate=selected;
  let month = selected.slice(0, 7);
  let calendarOpen = false;
  let markers = new Map(), meals = [];
  const mealMetrics=['calories','records','carbs_g','protein_g','balance'];
  let monthMode=metricPreference(uid,'meals',mealMetrics),markerStatus='讀取月曆中…';
  const modeButtons=get('diaryModes');
  modeButtons.onclick=event=>{
    const button=event.target.closest('[data-mode]');
    if(!button)return;
    monthMode=button.dataset.mode;
    metricPreference(uid,'meals',mealMetrics,monthMode);
    drawCalendar();
  };
  let photoPreviewUrl = null;
  let dateRequest = 0, markerRequest = 0;
  let busy = false;

  function showMessage(message) {
    banner.hidden = !message;
    banner.textContent = message;
  }

  let monthMeals=null,balance=null;
  function requestBalance(){
    if(!monthMeals||monthMeals.month!==month||balance?.today===day())return;
    const pending={today:day(),summary:'計算熱量收支中…'};
    balance=pending;
    if(navigator.onLine===false){pending.summary='離線中，連線後請按更新';return;}
    loadBalanceMonth(db,uid,month,monthMeals.rows,config.goal,pending.today).then(result=>{
      Object.assign(pending,result);
    }).catch(()=>{pending.summary='無法讀取消耗，請按更新';}).finally(()=>{
      if(!diary.isConnected||balance!==pending||!calendarOpen||monthMode!=='balance')return;
      const focus=grid.contains(document.activeElement)?document.activeElement.dataset.date:null;
      drawCalendar();
      if(focus)grid.querySelector('[data-date="'+focus+'"]')?.focus({preventScroll:true});
    });
  }
  function requestTones(){
    const batch=monthMeals;
    if(!batch||batch.month!==month||batch.started||!config.monthGoals)return;
    const days=[...markers].filter(([,v])=>v.actual).map(([d])=>d).sort();
    if(!days.length)return;
    batch.started=true;
    config.monthGoals(days).then(goals=>{
      batch.goals=goals;
      if(!days.some(d=>goals.get(d)?.ready))batch.issue='尚無個人目標，暫不標色';
    }).catch(()=>{batch.issue='目標讀取失敗，暫不標色';}).finally(()=>{
      if(!diary.isConnected||batch!==monthMeals||!calendarOpen||month!==batch.month)return;
      const focus=grid.contains(document.activeElement)?document.activeElement.dataset.date:null;
      drawCalendar();
      if(focus)grid.querySelector('[data-date="'+focus+'"]')?.focus({preventScroll:true});
    });
  }
  function drawCalendar() {
    paintDateToolbar(calendarToggle,selected,day(),calendarOpen,month);
    get('diarySelected').parentElement.hidden=!calendarOpen;
    grid.hidden = !calendarOpen;
    get("diaryLegend").hidden = !calendarOpen;
    modeButtons.hidden=!calendarOpen;
    const colorMode=calendarOpen&&(monthMode==='calories'||monthMode==='carbs_g');
    if(colorMode)requestTones();
    const batch=monthMeals?.month===month?monthMeals:null;
    get('diaryTones').hidden=!(colorMode&&batch?.goals&&!batch.issue);
    if(calendarOpen){
      for(const button of modeButtons.children)button.setAttribute('aria-pressed',String(monthMode===button.dataset.mode));
      grid.dataset.mode=monthMode;
      const net=monthMode==='balance';
      if(net)requestBalance();
      grid.innerHTML=calendarGrid(month,selected,day(),markers,monthMode,balance?.dates,batch?.goals);
      get('diaryLegend').textContent=net?(balance?.summary||markerStatus||'讀取中…')+(balance?.dates?.size?'．僅計已結束日\n＋ 赤字　− 盈餘　— 資料不足':''):markerStatus||monthCaption(markers,monthMode);
    }
    if(colorMode&&batch?.started){
      get('diaryLegend').textContent+='\n'+(batch.issue||(batch.goals?calendarColorHint+' · 僅計已吃':'讀取當日目標中…'));
    }
    if(monthMode==='balance'){
      const entry=balance?.dates?.get(selected);
      get('diarySelected').parentElement.hidden=!calendarOpen||!entry;
      get('diarySelected').textContent=entry?selected.slice(5).replace('-','/')+' · '+entry.text+(entry.formula?'\n'+entry.formula:''):'';
      return;
    }
    const mark=markers.get(selected);
    const detail=mark?.actual&&Number.isFinite(mark[monthMode])?Math.round(mark[monthMode])+(monthMode==='protein_g'?' g 蛋白質':monthMode==='carbs_g'?' g 碳水':' kcal'):'';
    get('diarySelected').parentElement.hidden=!calendarOpen||!selected.startsWith(month+'-');
    const compare=colorMode&&toneDetail(mark,batch?.goals?.get(selected));
    get('diarySelected').textContent=compare?selected.slice(5).replace('-','/')+' · '+compare:'已選 '+selected.replaceAll('-','/')+(detail?' · '+detail:future(selected)?' · 預計飲食':'');
  }

  async function loadMarkers() {
    const version = ++markerRequest;
    monthMeals=null;balance=null;
    if(calendarOpen&&monthMode==='balance'){markerStatus='讀取中…';drawCalendar();}
    if(navigator.onLine===false){markerStatus='離線中，月曆尚未更新';drawCalendar();return;}
    if(!markers.size)markerStatus='讀取月曆中…';
    const visibleMonth = month;
    try {
      const rows = await mealRows(db.from("meals").select("eaten_at,source,meal_items(calories,protein_g,carbs_g)").eq("user_id", uid)
        .gte("eaten_at", midnight(visibleMonth + "-01")).lt("eaten_at", midnight(shiftMonth(visibleMonth, 1) + "-01"))
        .order("eaten_at").order("id"));
      if (version !== markerRequest || !diary.isConnected) return;
      monthMeals={month:visibleMonth,rows};
      markers=monthDays(rows,day(),dateFormatter);
      markerStatus='';
      // Keep focus on the selected day when markers arrive.
      const focusDate = grid.contains(document.activeElement) ? document.activeElement.dataset.date : null;
      drawCalendar();
      if (focusDate) grid.querySelector('[data-date="' + focusDate + '"]')?.focus();
    } catch {
      if(version===markerRequest&&diary.isConnected){
        markerStatus=markers.size?'月曆未更新，顯示上次資料':'月曆讀取失敗，請按更新';
        drawCalendar();
      }
    }
  }

  const eatenSources=new Map(),undoByDate=new Map();
  function batchBar(){
    const hasUndo=!!undoByDate.get(selected)?.length;
    get('diaryBatchBar').hidden=!hasUndo&&meals.length<2;
    get('diaryBatchUndo').hidden=!hasUndo;
    get('diaryBatch').hidden=meals.length<2;
  }
  const summaryHost=get('diarySummary');
  function paintSummary(date,goal){
    const open=summaryHost.querySelector('.food-sources')?.open;
    const reviewing=summaryHost.querySelector('.diary-missing-meals')?.open;
    const key=summaryHost.querySelector('[data-source-metric]')?.value;
    summaryHost.innerHTML=renderDaySummary(meals,date,goal)+sourcePanel(meals,future(date),key,open);
    const missing=summaryHost.querySelector('.diary-missing-meals');
    if(reviewing&&missing)missing.open=true;
  }
  summaryHost.addEventListener('change',event=>{
    if(!event.target.matches('[data-source-metric]'))return;
    const host=summaryHost.querySelector('[data-food-sources]');
    if(host)host.innerHTML=sourceList(meals,event.target.value,future(selected));
  });
  function paintMeals(){
    const host=get('diaryMeals');
    batchBar();
    rememberDay(host,selected,meals);
    host.innerHTML=renderMeals(meals,!future(selected),selected);
    paintSummary(selected,currentGoal);
  }
  let currentGoal=null,goalRequest=0;
  const bin=makeBin({db,uid,diary,openView,esc,types,
    dayLabel:d=>dateFormatter.format(d),clock:d=>timeFormatter.format(d),
    busy:()=>busy,lock:setBusy,
    redraw:(action,data)=>{
      if(action==='archive'){
        meals=meals.filter(m=>m.id!==data.id);dateRequest++;dayLoading=false;readStatus();
        paintMeals();void loadMarkers();return;
      }
      if(action==='restore'){
        const target=dateFormatter.format(new Date(data.eaten_at));
        queueMicrotask(()=>{if(diary.isConnected){void selectDate(target,true);void loadMarkers();}});
      }else void loadDay();
    }
  });
  get('diaryBin').onclick=()=>void bin.list();
  async function saveBatch(date,edits,undo=false){
    if(busy||dayLoading||!edits?.length||selected!==date)return;
    if(navigator.onLine===false){
      if(dialog.open)body.querySelector('[data-batch-count]').textContent='目前離線，請連線後重試';
      else bin.notice('目前離線，請連線後再復原');
      return;
    }
    const live=()=>diary.isConnected&&date===selected;
    setBusy(true);
    get('diaryBatchUndo').disabled=true;
    try{
      const {done,conflicts,retry}=await applyBatch(db,uid,edits,live);
      if(!live())return;
      for(const e of done){
        if(e.after.source==='planned'&&e.before.source!=='planned')eatenSources.set(e.id,e.before.source);
        const row=meals.find(r=>r.id===e.id);
        if(row)Object.assign(row,e.after);
      }
      if(undo){
        if(retry.length)undoByDate.set(date,retry);
        else undoByDate.delete(date);
      }else if(done.length)undoByDate.set(date,reverseBatch(done));
      if(dialog.open)dialog.close();
      paintMeals();
      const message=[(undo?'已復原 ':'已更新 ')+done.length+' 筆',
        conflicts.length?'另有 '+conflicts.length+' 筆已變動，已略過':'',
        retry.length?retry.length+' 筆未確認，請更新後核對':''].filter(Boolean).join(' · ');
      if(conflicts.length||retry.length)showMessage(message);
      else{showMessage('');bin.notice(message);}
      void loadMarkers();
    }finally{
      setBusy(false);
      get('diaryBatchUndo').disabled=false;
    }
    if(live())void loadDay(true);
  }
  get('diaryBatchUndo').onclick=()=>void saveBatch(selected,undoByDate.get(selected),true);
  get('diaryBatch').onclick=()=>{
    if(busy||dayLoading||meals.length<2||dialog.open)return;
    const date=selected;
    batchEditor({rows:meals,canToggle:!future(date),sources:eatenSources,types,options,esc,
      clock:d=>timeFormatter.format(d),open:markup=>{
        openView('history',markup,date);
        get('diaryDialogTitle').textContent='批次編輯';
        return body;
      },save:edits=>saveBatch(date,edits)});
  };
  get('diaryHistory').onclick=()=>{
    if(busy||dialog.open)return;
    const target=selected;
    openView('history','<section class="recall-history"></section>',target);
    get('diaryDialogTitle').textContent='搜尋餐點';
    get('diaryDialogDate').textContent='點餐點查看原紀錄，或複製到 '+visibleDate(target);
    mountMealSearch(body.querySelector('.recall-history'),{
      today:day(),selected:target,
      read:(from,to)=>mealRows(db.from('meals').select('id,meal_type,source,eaten_at,notes,meal_items(*)')
        .eq('user_id',uid).gte('eaten_at',midnight(from)).lt('eaten_at',midnight(to))
        .order('eaten_at',{ascending:false}).order('id',{ascending:false})),
      copy:meal=>reviewCopy([meal],target),
      visit:async(meal,date)=>{
        dialog.close();
        await selectDate(date,true);
        if(!diary.isConnected||date!==selected)return;
        const row=[...get('diaryMeals').querySelectorAll('[data-record]')].find(r=>r.dataset.record===String(meal.id));
        if(!row)return showMessage('原餐點已變更或暫時無法讀取，請更新後重試。');
        row.closest('details').open=true;
        row.classList.add('recall-highlight');
        row.querySelector('button')?.focus({preventScroll:true});
        row.scrollIntoView({block:'center'});
        setTimeout(()=>row.classList.remove('recall-highlight'),2400);
      }
    });
  };
  get('diaryMeals').addEventListener('toggle',event=>{
    if(!event.target.matches('.diary-entry-menu[open]'))return;
    for(const other of get('diaryMeals').querySelectorAll('.diary-entry-menu[open]'))if(other!==event.target)other.open=false;
    const menu=event.target;
    requestAnimationFrame(()=>{
      if(menu.isConnected&&menu.open)menu.lastElementChild?.scrollIntoView({block:'nearest',inline:'nearest'});
    });
  },true);
  diary.addEventListener('click',event=>{
    for(const menu of diary.querySelectorAll('.diary-entry-menu[open]'))if(!menu.contains(event.target))menu.open=false;
  });
  diary.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||dialog.open)return;
    const menu=diary.querySelector('.diary-entry-menu[open]');
    if(menu){event.preventDefault();menu.open=false;menu.querySelector('summary').focus({preventScroll:true});}
  });

  async function toggleMeal(meal,button){
    const target=intakeState(meal,!future(selected));
    if(!target)return;
    const next=target==='planned'?target:eatenSources.get(meal.id)||target;
    const previous=meal.source,date=selected;
    busy=true;button.disabled=true;
    try{
      const {data,error}=await db.from('meals').update({source:next}).eq('id',meal.id)
        .eq('user_id',uid).eq('source',previous).select('id,source').maybeSingle();
      if(error||data?.id!==meal.id||data?.source!==next)throw Error();
      if(!diary.isConnected||selected!==date)return;
      if(next==='planned')eatenSources.set(meal.id,previous);
      const current=meals.find(m=>m.id===meal.id);
      if(!current){void loadDay();return;}
      const top=button.getBoundingClientRect().top;
      current.source=next;
      paintMeals();
      const replacement=[...get('diaryMeals').querySelectorAll('.diary-eaten-toggle')].find(b=>b.dataset.id===meal.id);
      if(replacement){
        replacement.focus({preventScroll:true});
        requestAnimationFrame(()=>{if(replacement.isConnected)window.scrollBy(0,replacement.getBoundingClientRect().top-top);});
      }
      bin.notice(next==='planned'?'未吃 · 已扣除這餐':'已吃 · 已計入當日攝取');
      void loadMarkers();
    }catch{bin.notice('狀態未確認，已重新讀取餐點');void loadDay();}
    finally{button.disabled=false;busy=false;}
  }

  let lastRead=0,readIssue='',refreshing=false,dayLoading=false;
  function readStatus(){
    if(!diary.isConnected)return;
    const pending=paintOutbox();
    if(pending===null)readIssue='無法讀取本機待同步紀錄';
    const offline=navigator.onLine===false;
    const stamp=lastRead?'雲端讀取 '+timeFormatter.format(new Date(lastRead)):'';
    get('diaryReadAt').textContent=pending===null?readIssue:offline?(pending?'離線 · 已存本機':'離線 · 可手動新增'):readIssue||stamp;
    const button=get('diaryRefresh');
    button.hidden=offline;
    button.textContent=mealSyncRunning?'同步中…':refreshing?'更新中…':pending?'重試同步':'更新';
    button.disabled=offline||mealSyncRunning||refreshing||dayLoading;
  }
  async function loadDay(quiet=false) {
    const version = ++dateRequest;
    const date = selected, goalVersion=++goalRequest;
    if(navigator.onLine===false){
      if(!quiet){
        meals=[];currentGoal=null;lastRead=0;readIssue='';dayLoading=false;
        get('diaryBatchBar').hidden=true;
        get('diarySummaryTitle').textContent=future(date)?'預計飲食':'當日飲食';
        get('diarySummary').replaceChildren();
        get('diaryCopyYesterday').hidden=true;
        get('diaryMeals').innerHTML='<p class="diary-note" data-cloud-paused>連線後會顯示當日雲端紀錄。</p>';
      }
      readStatus();return;
    }
    const target=config.goal?Promise.resolve()
      .then(()=>typeof config.goal==='function'?config.goal(date):config.goal)
      .catch(()=>({unavailable:true})):null;
    if(!quiet){
      get('diaryBatchBar').hidden=true;
      dayLoading=true;lastRead=0;readIssue="";readStatus();
      get("diarySummaryTitle").textContent = future(date) ? "預計飲食" : "當日飲食";
      get("diarySummary").innerHTML = "";
      get("diaryCopyYesterday").hidden = true;
      get("diaryMeals").innerHTML = '<p class="diary-note" role="status">載入餐點中…</p>';
    }
    try {
      const rows = await mealRows(db.from("meals").select("id,meal_type,source,eaten_at,notes,photo_path,meal_items(*)")
        .eq("user_id", uid).gte("eaten_at", midnight(date)).lt("eaten_at", midnight(shiftDay(date, 1)))
        .order("eaten_at").order("id"));
      if (version !== dateRequest || !diary.isConnected) return;
      if(quiet&&(busy||dialog.open))return;
      const next=future(date)?rows.filter(meal=>meal.source==='planned'):rows;
      const unchanged=quiet&&JSON.stringify(meals)===JSON.stringify(next)&&!get('diaryMeals').querySelector('[data-retry],[data-cloud-paused]');
      lastRead=Date.now();readIssue='';readStatus();
      if(!unchanged||!summaryHost.childElementCount){
        const collapsed=quiet?[...get('diaryMeals').querySelectorAll('.diary-records:not([open])')].map(el=>el.closest('[data-group]')?.dataset.group):[];
        meals=next;
        get("diaryCopyYesterday").hidden = false;
        currentGoal=null;
        paintMeals();
        for(const group of get('diaryMeals').querySelectorAll('[data-group]')){
          if(collapsed.includes(group.dataset.group))group.querySelector('.diary-records')?.removeAttribute('open');
        }
      }
      // Meal actions can repaint the list while the weight lookup is pending.
      // Only a new date request may supersede this target.
      if(target)void target.then(goal=>{
        if(goalVersion!==goalRequest||!diary.isConnected||date!==selected)return;
        if(unchanged&&JSON.stringify(currentGoal)===JSON.stringify(goal))return;
        currentGoal=goal;
        paintSummary(date,goal);
      });
    } catch {
      if (version === dateRequest && diary.isConnected) {
        readIssue='更新失敗，請重試';readStatus();
        if(quiet)return;
        meals = [];
        get("diaryMeals").innerHTML = '<p class="diary-note">無法載入當日紀錄。<button type="button" class="diary-link" data-retry>重試</button></p>';
      }
    }finally{
      if(!quiet&&version===dateRequest){dayLoading=false;readStatus();}
    }
  }

  function selectDate(date, collapseCalendar = false) {
    if (busy) return;
    selected = date;
    diary.dataset.msjSelectedDate=date;
    if (collapseCalendar) calendarOpen = false;
    config.onDateChange?.(date);
    const newMonth = date.slice(0, 7);
    if (month !== newMonth) {
      month = newMonth;
      markers = new Map();
      void loadMarkers();
    }
    showMessage("");
    drawCalendar();
    const loading=loadDay();
    return loading;
  }

  function moveMonth(offset) {
    if (busy) return;
    month = shiftMonth(month, offset);
    markerStatus='讀取月曆中…';
    markers = new Map();
    calendarOpen = true;
    drawCalendar();
    void loadMarkers();
  }

  function refresh(message) {
    showMessage(message);
    void loadDay();
    void loadMarkers();
  }

  function setBusy(value) {
    busy = value;
    get("diaryClose").disabled = value;
    const submit = body.querySelector('button[type="submit"]');
    if (submit) submit.disabled = value;
  }

  const queuePreviewUrls=new Set();
  function clearQueuePreview(){for(const url of queuePreviewUrls)URL.revokeObjectURL(url);queuePreviewUrls.clear();}
  function clearPhotoPreview() {
    clearQueuePreview();
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = null;
  }

  function openView(view, markup, date = selected) {
    clearPhotoPreview();
    get("diaryDialogTitle").textContent = view === "history" ? "搜尋吃過的食物" : view === "copyReview" ? "複製餐點" : methodNames[view];
    get("diaryDialogDate").textContent = visibleDate(date) + (future(date) ? " · 預計飲食" : "");
    body.innerHTML = markup;
    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    else body.querySelector("input:not([type=hidden]), textarea, button, select")?.focus();
  }

  function formStatus(message) {
    const status = body.querySelector("[data-status]");
    if (status) status.textContent = message;
  }

  function bindForm(action) {
    const form = body.querySelector("form");
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      formStatus("");
      try {
        await action(new FormData(form));
      } catch (error) {
        formStatus(error.message || "操作失敗，請重試。");
      } finally {
        setBusy(false);
      }
    };
    return form;
  }

  function sourceFor(date, source) {
    return future(date) ? "planned" : source;
  }

  // MSJ V3.1 durable outbox. A queued request is an immutable snapshot.
  const mealOutboxPrefix=mealPrefix(uid);
  let mealSyncRunning=false, resumeWhenClosed=false;
  const mealOutboxJobs=()=>readOutbox(localStorage,uid).jobs;
  function paintOutbox(){
    const panel=get('diaryPending');
    let snapshot;
    try {snapshot=readOutbox(localStorage,uid);}
    catch {panel.hidden=true;return null;}
    const {jobs,unreadable}=snapshot;
    const rows=jobs.flatMap(job=>job.meals);
    panel.hidden=!rows.length&&!unreadable;
    if(panel.hidden){panel.open=false;panel.querySelector('ul').replaceChildren();return 0;}
    panel.querySelector('summary').textContent=[
      rows.length?(mealSyncRunning?'同步中':'待同步')+' · '+rows.length+' 餐':'',
      unreadable?unreadable+' 筆本機資料無法讀取':''
    ].filter(Boolean).join(' · ');
    const list=panel.querySelector('ul');
    list.replaceChildren(...rows.map(meal=>{
      const time=new Date(meal.eaten_at);
      const row=document.createElement('li');
      const label=document.createElement('strong');
      label.textContent=dateFormatter.format(time).replaceAll('-','/')+' · '+timeFormatter.format(time)+' · '+
        (types[meal.meal_type]||'其他')+(meal.source==='planned'?' · 未吃':'');
      const names=document.createElement('span');
      names.textContent=meal.items.map(food=>[food?.food_name,food?.quantity].filter(Boolean).join(' ')).join('、');
      row.append(label,names);return row;
    }));
    return rows.length;
  }
  function enqueueMeal(id, meals) {
    const key=mealOutboxPrefix+id, old=localStorage.getItem(key);
    if(old) {
      const job=JSON.parse(old);
      if(JSON.stringify(job.meals)!==JSON.stringify(meals))throw Error('此筆餐點已排入同步；請先完成原本的同步。');
      return job;
    }
    const job={id,owner:uid,createdAt:Date.now(),meals,lunchId:meals.length===2?crypto.randomUUID():null};
    localStorage.setItem(key,JSON.stringify(job)); // May throw: retain current draft if full.
    return job;
  }
  function drawMealSync(message='') {
    readStatus();
    let count=0;
    try{count=mealOutboxJobs().reduce((n,job)=>n+job.meals.length,0);}
    catch{message='無法讀取本機待同步紀錄';}
    const host=body.querySelector('[data-sync-status]');
    if(host)host.parentElement.hidden=!message&&!count;
    if(host)host.textContent=message|| (count ? `${count} 筆餐點等待同步（此裝置）` : '沒有待同步餐點');
    const retry=body.querySelector('[data-sync-retry]');if(retry)retry.hidden=!count;
  }
  async function flushMealOutbox() {
    if(mealSyncRunning||navigator.onLine===false){readStatus();return;}
    mealSyncRunning=true;readStatus();
    let count=0;
    try {
      if(!mealOutboxJobs().length)return;
      const {saved,issue}=await syncOutbox(db,localStorage,uid);
      if(!diary.isConnected)return;
      let lunchDate=null;
      for(const job of saved) {
        count+=job.meals.length;
        if(job.lunchId&&job.meals.length===2&&job.meals[1].source==='planned'&&
          job.meals[1].meal_type==='lunch'&&Number.isFinite(Date.parse(job.meals[1].eaten_at))){
          lunchDate=dateFormatter.format(new Date(job.meals[1].eaten_at));
        }
      }
      if(issue)throw Error(issue);
      // Another tab may have acknowledged everything while we waited for the lock.
      if(!count&&!mealOutboxJobs().length){
        if(dialog.open)resumeWhenClosed=true;
        else {void loadDay();void loadMarkers();}
      }
      if(count&&body.isConnected){
        refresh(`已同步 ${count} 筆餐點。`);
        if(lunchDate&&selected===shiftDay(lunchDate,-1)){
          const jump=document.createElement('button');
          jump.type='button';jump.className='prep-jump';
          jump.textContent='查看 '+visibleDate(lunchDate)+' 便當 ›';
          jump.onclick=async()=>{
            if(busy||dialog.open||!diary.isConnected)return;
            const target=lunchDate;
            await selectDate(target,true);
            if(!diary.isConnected||selected!==target||dialog.open)return;
            const group=diary.querySelector('[data-group="lunch"]');
            const records=group?.querySelector('details.diary-records');
            if(records)records.open=true;
            (group||banner).scrollIntoView({block:'center'});
          };
          banner.append(jump);
        }
      }
      drawMealSync();
    } catch(e) {
      const message=e.message||'同步暫未完成，請重試。';
      if(body.isConnected)showMessage(message);
      drawMealSync(message);
      if(count&&body.isConnected){void loadDay();void loadMarkers();}
    } finally {mealSyncRunning=false;readStatus();}
  }
  async function updateCloud(manual=false){
    if(!diary.isConnected)return;
    readStatus();
    if(mealSyncRunning||refreshing)return;
    if(navigator.onLine===false||document.visibilityState==='hidden')return;
    if(dialog.open){resumeWhenClosed=true;return;}
    if(busy)return;
    let waiting;
    try{waiting=mealOutboxJobs().length;}catch{return;}
    if(waiting){await flushMealOutbox();return;}
    if(dayLoading||!manual&&Date.now()-lastRead<20000)return;
    refreshing=true;readStatus();
    try{
      if(manual)showMessage('');
      await Promise.all([loadDay(true),loadMarkers()]);
    }finally{refreshing=false;readStatus();}
  }
  get('diaryRefresh').onclick=()=>void updateCloud(true);
  const events=[[window,'online'],[window,'offline'],[window,'focus'],[document,'visibilitychange']];
  function retryMealSyncOnReturn(event){
    if(!diary.isConnected){
      for(const [target,name] of events)target.removeEventListener(name,retryMealSyncOnReturn);
      return;
    }
    if(event.type==='storage' && (!event.key?.startsWith(mealOutboxPrefix)))return;
    void updateCloud(event.type==='online'||event.type==='storage');
  }
  events.push([window,'storage']);
  for(const [target,name] of events)target.addEventListener(name,retryMealSyncOnReturn);
  queueMicrotask(()=>{if(diary.isConnected)void flushMealOutbox();});

  // Dependency-free EAN-13/EAN-8 reader for clear horizontal retail barcodes.
  // Native BarcodeDetector remains preferred; this fallback never sends frames to AI.
  const msjBarcodeL=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const msjBarcodeG=['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
  const msjBarcodeR=msjBarcodeL.map(s=>s.replace(/[01]/g,c=>c==='0'?'1':'0'));
  const msjBarcodeParity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  function msjValidBarcode(code){
    if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(String(code||'')))return false;
    const digits=Array.from(code,Number),check=digits.pop();
    return (10-digits.reverse().reduce((s,d,i)=>s+d*(i%2===0?3:1),0)%10)%10===check;
  }
  function msjDecodeModules(bits){
    if(!bits.startsWith('101')||!bits.endsWith('101'))return null;
    const is13=bits.length===95,leftCount=is13?6:4;
    if(!is13&&bits.length!==67)return null;
    const mid=3+leftCount*7;if(bits.slice(mid,mid+5)!=='01010')return null;
    let left='',right='',parity='';
    for(let i=0;i<leftCount;i++){
      const part=bits.slice(3+i*7,10+i*7);let n=msjBarcodeL.indexOf(part);
      if(n>=0)parity+='L';else if(is13&&(n=msjBarcodeG.indexOf(part))>=0)parity+='G';else return null;
      left+=n;
      const r=msjBarcodeR.indexOf(bits.slice(mid+5+i*7,mid+12+i*7));if(r<0)return null;right+=r;
    }
    const prefix=is13?msjBarcodeParity.indexOf(parity):'';if(prefix===-1)return null;
    const code=String(prefix)+left+right;return msjValidBarcode(code)?code:null;
  }
  function msjDecodeLine(gray){
    let min=255,max=0;for(const v of gray){min=Math.min(min,v);max=Math.max(max,v);}if(max-min<45)return null;
    for(const threshold of [min+(max-min)*.5,min+(max-min)*.38,min+(max-min)*.62]){
      const runs=[];let prev=gray[0]<threshold?1:0,start=0;
      for(let i=1;i<=gray.length;i++){const b=i<gray.length?(gray[i]<threshold?1:0):-1;if(b!==prev){runs.push({b:prev,start,end:i,width:i-start});prev=b;start=i;}}
      // EAN has exactly 59 alternating runs for 13 digits or 43 for 8.
      for(const n of [59,43])for(let i=1;i+n<runs.length;i++){
        if(runs[i].b!==1||runs[i+n-1].b!==1)continue;
        const chunk=runs.slice(i,i+n),modules=n===59?95:67,w=(chunk.at(-1).end-chunk[0].start)/modules;
        if(w<1.1||runs[i-1].width<w*3||runs[i+n].width<w*3)continue;
        let bits='',bad=false;
        for(const run of chunk){const x=run.width/w,k=Math.round(x);if(k<1||k>4||Math.abs(x-k)>.6){bad=true;break;}bits+=String(run.b).repeat(k);}
        if(bad||bits.length!==modules)continue;
        const code=msjDecodeModules(bits)||msjDecodeModules([...bits].reverse().join(''));if(code)return code;
      }
    }
    return null;
  }
  function msjDecodeFrame(canvas,video){
    const vw=video.videoWidth||video.naturalWidth,vh=video.videoHeight||video.naturalHeight;if(!vw||!vh)return null;
    const width=Math.min(vw,960),height=Math.round(vh*width/vw);canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;ctx.drawImage(video,0,0,width,height);
    for(const ratio of [.5,.4,.6,.3,.7]){const row=ctx.getImageData(0,Math.floor(height*ratio),width,1).data,gray=new Uint8Array(width);for(let i=0;i<width;i++)gray[i]=(row[i*4]*3+row[i*4+1]*6+row[i*4+2])/10;const code=msjDecodeLine(gray);if(code)return code;}
    return null;
  }

  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/g,' ');
  const clean = item => Object.fromEntries(['food_name','quantity','serving_weight_g','nutrition_source','confidence',...keys].map(key => [key,item[key] ?? null]));
  function resultRow(entry,index,kind) {
    const item=entry.item;
    return `<button type="button" class="ms-smart-result" data-result="${kind}:${index}"><span><b>${esc(item.food_name)}</b><small>${entry.brand?esc(entry.brand)+' · ':''}${esc(item.quantity || '份量待確認')} · ${esc(entry.label)}${kind==='personal'&&entry.recordDays>=2?' · '+entry.recordDays+' 個紀錄日':''}</small></span><span>${item.calories==null?'待補':number.format(item.calories)+' kcal'} <i aria-hidden="true">＋</i></span></button>`;
  }
  async function lookupFoods(date=day()) {
    if(navigator.onLine===false)return {recent:[],personal:[],personalError:'目前離線，可手動填寫餐點。',historyFailed:true};
    const cutoff=date<day()?midnight(shiftDay(date,1)):new Date().toISOString();
    const bounded=task=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('讀取個人紀錄逾時')),6000);Promise.resolve(task).then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});});
    const outcomes=await Promise.allSettled([bounded(recentMeals(cutoff,140)),bounded(db.from('user_favorite_foods').select('*').eq('user_id',uid).order('updated_at',{ascending:false}).limit(100))]);
    let personal,personalError="";
    const recent=outcomes[0].status==='fulfilled'?outcomes[0].value:[];
    const favorite=outcomes[1].status==='fulfilled'&&!outcomes[1].value.error?outcomes[1].value.data||[]:[];
    if(outcomes[0].status==='rejected'||outcomes[1].status==='rejected'||outcomes[1].value?.error)personalError='部分個人紀錄暫時無法載入，仍可搜尋或辨識。';
    const recentLabel=meal=>Number.isFinite(Date.parse(meal.eaten_at))?'吃過的食物 · '+new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric'}).format(new Date(meal.eaten_at)):'吃過的食物';
    const counts=new Map();
    for(const meal of recent)for(const item of meal.meal_items||[]){const name=normalize(item.food_name);counts.set(name,(counts.get(name)||0)+1);}
    personal=[...favorite.filter(item=>item.food_name).map((item,index)=>({item:clean({...item,quantity:item.serving_label,nutrition_source:'favorite'}),brand:item.brand,favorite:true,label:'常吃',frequency:counts.get(normalize(item.food_name))||0,order:100-index})),...recent.flatMap((meal,index)=>(meal.meal_items||[]).filter(item=>item.food_name).map(item=>({item:clean(item),brand:item.brand,favorite:false,type:meal.meal_type,label:recentLabel(meal),frequency:counts.get(normalize(item.food_name))||0,order:100-index})))];
    const dayCounts=foodRecordDays(recent.map(meal=>({...meal,meal_items:(meal.meal_items||[]).map(item=>({...clean(item),brand:item.brand}))})));
    personal=personal.map(entry=>({...entry,recordDays:dayCounts.get(foodSignature(entry.item,entry.brand))||0}));
    return {recent,personal,personalError,historyFailed:outcomes[0].status!=='fulfilled'};
  }
  function editFoodPicker(form,originals,updateRemove){
    const root=form.querySelector('[data-items]'),add=form.querySelector('[data-add-item]');
    const panel=document.createElement('section');
    panel.className='edit-picker';panel.hidden=true;
    panel.innerHTML=`<div><input type="search" aria-label="補加食物" placeholder="搜尋常吃、最近紀錄或輸入份量" autocomplete="off" maxlength="120" enterkeyhint="search">
      <button type="button" data-dismiss>取消</button></div>
      <div data-picks></div><p role="status"></p><button type="button" data-write>＋ 手動新增</button>`;
    add.before(panel);
    const query=panel.querySelector('input'),results=panel.querySelector('[data-picks]'),note=panel.querySelector('p');
    let foods=[],loading=false,fetched=false,error='';
    function close(){
      panel.hidden=true;add.hidden=false;query.value='';results.replaceChildren();
      query.setCustomValidity('');
    }
    function insert(item){
      if(busy)return;
      const index=item?originals.push(item)-1:-1;
      const name=query.value.trim();
      root.insertAdjacentHTML('beforeend',itemForm(item||manualFood(name),index));
      const row=root.lastElementChild;
      close();
      if(item)editPortions(form,originals,['serving_weight_g',...keys],row);
      else {
        const first=!name?'food_name':manualFood(name).food_name===name?'quantity':'calories';
        row.querySelector('[data-n="'+first+'"]').focus({preventScroll:true});
      }
      updateRemove();row.scrollIntoView({block:'start'});
    }
    function render(){
      if(panel.hidden||!form.isConnected)return;
      const word=query.value.trim();
      query.setCustomValidity(word?'請點選食物、手動新增或取消搜尋':'');
      const scaled=pickerSuggestions(word,foods);
      const recent=rankPersonalFoods(foods,word,form.elements.meal_type.value,'all',6);
      const choices=scaled.length?scaled:recent.length?recent:pantry(word);
      results.innerHTML=choices.map((entry,i)=>resultRow(entry,i,'edit')).join('');
      note.textContent=loading?'載入個人紀錄中…':error||(!choices.length?'沒有符合的紀錄，可以手動新增。':'');
      results.querySelectorAll('button').forEach((button,i)=>{
        button.onclick=()=>{
          const {item,brand}=choices[i];
          const food_name=brand&&!normalize(item.food_name).startsWith(normalize(brand))?(brand+' '+item.food_name).slice(0,120):item.food_name;
          insert({...item,food_name});
        };
      });
    }
    panel.querySelector('[data-dismiss]').onclick=()=>{close();add.focus();};
    panel.querySelector('[data-write]').onclick=()=>insert(null);
    query.oninput=render;
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();query.blur();}};
    add.onclick=async()=>{
      if(busy)return;
      panel.hidden=false;add.hidden=true;
      panel.scrollIntoView({block:'start'});
      if(fetched||loading)return render();
      loading=true;render();
      try{
        const response=await lookupFoods();
        foods=response.personal;error=response.personalError;fetched=!error;
      }catch{error='讀取失敗，仍可手動新增。';}
      finally{loading=false;render();}
    };
  }

  function openMenu(type = "",initialItems=[]) {
    const date = selected;
    const draftKey = `msj:meal-draft:v1:${uid}:${date}:${type || 'auto'}`;
    let draft = {};
    try { draft = JSON.parse(sessionStorage.getItem(draftKey) || '{}') || {}; } catch {}
    let entries = [], personal = [], remote = [], revision = 0, photoFile = null, photoAttached = false, saving = false;
    let personalError = '', catalogNote = '';
    let menuCandidates=[], menuNote='', menuFile=null;const menuAdded=new Set();
    const deviceKey = `msj:meal-combos:v1:${uid}`;
    const offlineKey = `msj:offline-meal:v1:${uid}:${date}:${type || 'auto'}`;
    const readLocal = (key, fallback) => {try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}};
    const offlineDraft = readLocal(offlineKey,null);
    if (!draft.items?.length && !draft.query && offlineDraft) draft=offlineDraft;
    if(draft.requestId && readLocal(mealOutboxPrefix+draft.requestId,null)) {draft={};try{sessionStorage.removeItem(draftKey);localStorage.removeItem(offlineKey);}catch{}}
    const requestId=draft.requestId||crypto.randomUUID();
    let combos=readLocal(deviceKey,[]); if(!Array.isArray(combos))combos=[];
    const covers=photoChoices();
    const selectedFiles=[]; let analyzedFiles=0, cameraStream=null, cameraTimer=null, scannerGeneration=0;
    const closeScanner=()=>{scannerGeneration++;if(cameraTimer)clearTimeout(cameraTimer);cameraTimer=null;cameraStream?.getTracks().forEach(t=>t.stop());cameraStream=null;const panel=body.querySelector('[data-scanner]');if(panel)panel.hidden=true;};
    dialog.addEventListener('close',closeScanner,{once:true});
    const aiTextRule='依台灣常見餐點辨識，保留使用者指定的品名和數量單位。水餃、鍋貼按顆，吐司按片，手搖飲要區分容量、甜度與配料。不要自行加上照片未顯示的配菜或飲料。幾口飯不等於整碗，份量、用油或醬料不明請在 note 註明估算。請以本人實際吃下的份量為基準。多顆多份先換算；桌菜僅在明確平均分食時才均分；若本人份量不明，不得假設吃完整盤或均分，請在 note 提醒確認。已換算本人份量不可再除。';
    const aliases = {雞蛋:'egg',蛋:'egg',雞腿:'chicken thigh',雞胸:'chicken breast',白飯:'white rice cooked',地瓜:'sweet potato',豆腐:'tofu',牛奶:'milk',香蕉:'banana',花椰菜:'broccoli',鮭魚:'salmon',燕麥:'oats',吐司:'bread',杏仁:'almonds'};
    const scale = (item, factor) => {
      const result = clean(item);
      for (const key of ['serving_weight_g',...keys]) if (result[key] != null) result[key] = Math.round(Number(result[key])*factor*100)/100;
      const unitPortion=parseFoodPortion(item.quantity);
      const match = String(item.quantity || '').match(/^\s*(\d+(?:\.\d+)?)\s*(g|ml|克|公克|毫升|顆|個|片|份|碗|盤|杯|支|根|包|塊|串|球)\s*$/i);
      result.quantity = factor === 1 ? item.quantity : unitPortion ?
        Math.round(unitPortion.count*factor*10000)/10000+' '+unitPortion.unit : match ? `${Math.round(Number(match[1])*factor*100)/100} ${match[2]}`.trim() : `${item.quantity || '原份量'} × ${factor}`;
      return result;
    };
    // V6.2: explicit candidate review; never silently choose between conflicting history.
    let memoryReview=null, personalLoading=true, personalReady=Promise.resolve();
    const localParse=text=>resolveFoodMemory(text,personal,{date,today:day(),mealType});
    let undoCorrection=null;
    let isPlanned=future(date)||draft.planned===true;
    const legacyKey=`msj-meal-draft-v2:${uid}`;
    let legacyRaw=null,legacy=null;try{legacyRaw=localStorage.getItem(legacyKey);legacy=JSON.parse(legacyRaw||'null');}catch{}
    const validLegacy=legacy?.version===2&&legacy.date===date&&(!type||!legacy.mealType||legacy.mealType===type)&&(legacy.text||legacy.reviewItems?.length);
    openView('menu', `<section class="ms-smart" data-smart>
      <div class="ms-smart-meals" role="group" aria-label="餐別">${Object.entries(types).map(([key,label])=>`<button type="button" data-meal="${key}" aria-pressed="false">${label}</button>`).join('')}</div>
      <details class="meal-when"><summary>用餐時間 <span data-clock>${esc(draft.time || timeFormatter.format(new Date()))}</span></summary><label class="ms-smart-time">調整時間<input type="time" data-time value="${esc(draft.time || timeFormatter.format(new Date()))}" required></label></details>
      <div data-legacy-recovery class="ms-v43-recovery" ${validLegacy?'':'hidden'}><p>找到這一天的舊版未儲存草稿。</p><button type="button" data-import-legacy>恢復舊版草稿</button></div><div class="ms-smart-input">
        <div class="meal-search"><textarea id="msSmartQuery" aria-label="輸入食物或份量" rows="1" maxlength="2000" placeholder="水餃 6 顆＋半杯拿鐵">${esc(draft.query||'')}</textarea><button type="button" data-search>查資料庫</button></div>
        <div class="meal-tools"><button type="button" data-manual>手動新增</button><button type="button" data-ai>AI 文字</button><label class="ms-smart-photo" for="msSmartPhoto">AI 拍照</label><input id="msSmartPhoto" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></div><details class="ms-v43-secondary-tools"><summary>更多 · 條碼、營養標示、菜單</summary><div class="ms-smart-tools"><button type="button" data-barcode class="diary-link">掃描／輸入條碼</button><label class="ms-smart-photo" for="msLabelPhoto">拍攝營養標示</label><input id="msLabelPhoto" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"><label class="ms-smart-photo" for="msMenuPhoto">拍攝餐廳菜單</label><input id="msMenuPhoto" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"><label class="ms-smart-photo" for="msBarcodePhoto">拍攝條碼照片</label><input id="msBarcodePhoto" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"><button type="button" data-label class="diary-link">營養標示手填</button></div><p data-ai-usage class="diary-note"></p></details><div data-menu-preview hidden class="ms-menu-preview"><small data-menu-file></small><button type="button" data-menu-analyze>辨識菜單</button></div>
        <div data-photo-context hidden><label>照片補充（選填）<input data-photo-hint maxlength="500" value="${esc(draft.photoHint||'')}" placeholder="例：炒飯吃三分之一，水餃吃4顆"></label><p class="diary-note">若已說明實際吃下的份量，辨識後可保留原份。</p></div><section data-scanner hidden><video data-scan-video muted playsinline autoplay></video><button type="button" data-stop-scan class="diary-link">停止掃描</button></section><section data-barcode-photo-panel hidden><small data-barcode-filename></small><p class="diary-note" data-barcode-photo-note>優先在裝置辨識，不會自動傳送照片。</p><button type="button" data-barcode-ai hidden>使用 AI 讀取條碼數字</button><button type="button" data-barcode-confirm hidden>確認條碼並查詢商品</button></section><div data-photo-preview class="msj-photo-queue" aria-live="polite" hidden></div><button type="button" data-photo-analyze hidden>辨識照片</button><button type="button" data-photo-drop-pending class="diary-link" hidden>取消尚未辨識的照片</button><details data-ai-diagnostics hidden><summary>最近辨識問題</summary><div data-ai-issue-list></div></details>
      </div>
      <p data-smart-status class="diary-note" role="status" aria-live="polite"></p><div class="ms-sync-panel"><small data-sync-status role="status"></small><button type="button" data-sync-retry class="diary-link" hidden>重試同步</button></div>
      <button type="button" data-last-dinner hidden><span><b>帶入前一晚的菜</b><small></small></span><i aria-hidden="true">›</i></button>
      <section data-saved-meals hidden aria-label="已存組合"></section><section data-breakfast-ideas hidden aria-label="常吃建議"></section><section data-memory-review class="ms-memory-review" aria-label="確認食物記憶" hidden></section><section data-menu-results aria-label="菜單辨識結果" hidden></section><section data-smart-basket><div class="ms-v43-basket-head"><h3 tabindex="-1" data-basket-title>本餐清單</h3><button type="button" class="diary-link" data-more-food>＋ 加食物</button></div><p data-empty class="diary-note">點選食物右側的 ＋，可以連續新增。</p><button type="button" data-undo-correct hidden>↶ 還原上次修正</button><p data-repeat-note role="status" hidden></p><div data-prep></div><div data-smart-items></div><small data-macros></small>
      <details class="keep-combo"><summary data-combo-save>將本餐存成組合</summary>
        <div><input maxlength="60" data-combo-name aria-label="組合名稱" placeholder="組合名稱"><button type="button" data-keep>儲存組合</button></div>
      </details><small data-keep-message role="status"></small><details class="msj-review-summary" data-basket-review hidden><summary data-basket-review-title>營養核對</summary><p class="diary-note">以下只提醒可能的份量、標示或估算差異，不會自動修改紀錄。</p><div data-basket-review-list></div></details><details class="ms-v43-correction" data-correction-panel><summary>AI 修正餐點</summary><p class="diary-note">只修正你指定的食物；先依目前實際食用量送出，不會再次分攤。</p><textarea data-correction rows="2" maxlength="450" placeholder="例如：雞腿去皮、飯只吃兩口">${esc(draft.correction||'')}</textarea><div class="ms-v43-correction-actions"><button type="button" data-correct>預覽修正</button></div></details></section>
      <div class="ms-v73-filter" role="group" aria-label="篩選個人食物"><button type="button" data-personal-filter="all" aria-pressed="true">全部</button><button type="button" data-personal-filter="favorite" aria-pressed="false">常吃</button><button type="button" data-personal-filter="meal" aria-pressed="false">同餐別</button><button type="button" data-personal-filter="frequent" aria-pressed="false">常記錄</button><button type="button" data-jump-basket class="ms-v73-jump" disabled>本餐 0 項 ↑</button></div><section data-smart-results aria-label="食物搜尋結果"></section>
      <div class="ms-smart-manage"><button type="button" data-yesterday class="diary-link">加入昨天同餐</button><button type="button" data-manage class="diary-link">管理常吃食物</button></div>
      <details class="ms-smart-combos"><summary>管理常吃餐點組合</summary><div data-combos></div><button type="button" data-combo-sync class="diary-link">啟用雲端同步</button><small data-combo-status>未啟用同步時只存於此裝置。置頂順序依裝置保留。</small></details>
      <footer class="ms-smart-footer"><div><small data-count>本餐 0 項</small><strong data-calories>0 kcal</strong></div><div class="ms-v3-save"><button type="button" data-offline class="diary-link">存草稿</button><button type="button" data-save disabled>儲存飲食</button></div></footer>
    </section>`);
    const root = body.querySelector('[data-smart]');
    const q = sel => root.querySelector(sel);
    const input = q('#msSmartQuery'), time = q('[data-time]'), results = q('[data-smart-results]'), list = q('[data-smart-items]');
    let customTime=!!draft.time&&draft.customTime!==false;
    function applyClock(){
      if(!customTime)time.value=entryTime(mealType,date,day(),suggestedMealType(),timeFormatter.format(new Date()));
      q('[data-clock]').textContent=time.value||'請選擇';
    }
    time.oninput=()=>{customTime=true;applyClock();};
    const when=q('.meal-when'),stateBar=document.createElement('div');
    stateBar.className='meal-state-bar';
    stateBar.innerHTML='<div class="meal-switch" role="group" aria-label="餐點狀態"><button type="button" data-eaten-choice="yes">✓ 已吃</button><button type="button" data-eaten-choice="no">○ 未吃</button></div>';
    q('.ms-smart-meals').after(stateBar);stateBar.append(when);
    when.querySelector('summary').firstChild.textContent='時間 ';
    q('.ms-smart-footer').insertAdjacentHTML('afterbegin','<button type="button" data-undo-remove hidden>復原移除</button>');

    const tools=q('.ms-v43-secondary-tools'),toolBox=q('.meal-tools');
    const bar=tools.querySelector('summary');
    const toggle=document.createElement('button');toggle.type='button';toggle.textContent='更多';toggle.setAttribute('aria-expanded','false');
    toolBox.append(toggle);toolBox.after(tools);
    toggle.onclick=()=>{tools.open=!tools.open;};
    tools.addEventListener('toggle',()=>{toggle.textContent=tools.open?'收合':'更多';toggle.setAttribute('aria-expanded',String(tools.open));});
    bar.hidden=true;
    let suggestions=[];
    const meaningfulDraft=draft.items?.length||draft.query||draft.hadPhoto||draft.correction;
    let mealType=meaningfulDraft&&Object.hasOwn(types,draft.mealType)?draft.mealType:type||suggestedMealType();
    if(!draft.time||!meaningfulDraft)applyClock();
    const live = () => root.isConnected && dialog.open && body.contains(root);
    const status = message => { if(live()) q('[data-smart-status]').textContent = message; };
    const removed=[];
    const breakfast=q('[data-breakfast-ideas]');
    const prep=mountPrep({root,list,uid,saved:draft.prep,nextLabel:visibleDate(shiftDay(date,1)),update:updateBasket});
    let ideaHistory=[],ideaType=null,foodView=false;
    let carried=draft.carried===true,dinnerItems=[];
    const dinnerButton=q('[data-last-dinner]');
    q('[data-yesterday]').textContent='挑選前一天的同餐';
    function pickFrom(items,sourceType,button){
      if(!live()||memoryReview||!items.length)return;
      const previous=shiftDay(date,-1),kind=mealType;
      const localRows=()=>[...meals,{meal_type:kind,meal_items:currentItems()}];
      const context=carryPanel({
        dialog,body,root,source:previous,button,localRows,
        heading:sourceType==='dinner'&&kind==='lunch'?'挑選便當菜':'挑選食物',
        subtitle:visibleDate(previous)+' '+types[sourceType]+' → '+visibleDate(date)+' '+types[kind],
        onPick:foods=>{
          carried=true;add(foods,true);
          status('已加入 '+foods.length+' 項，原餐點保留。確認份量後再儲存。');
        }
      });
      context.limit=100-list.children.length;
      reviewCopy([carryEntry(kind,date,items)],date,context);
    }
    const savedMeals=q('[data-saved-meals]'),keep=q('.keep-combo'),comboName=q('[data-combo-name]');
    const keepMessage=q('[data-keep-message]');
    keep.ontoggle=()=>{
      if(!keep.open)return;
      keepMessage.textContent='';
      if(!comboName.value.trim())comboName.value=currentItems().map(i=>i.food_name.trim()).filter(Boolean).join(' ＋ ').slice(0,60);
    };
    comboName.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();q('[data-keep]').click();}};
    function savedChoices(){
      const choices=rankCombos(findCombos(combos,input.value.trim()),comboPins);
      const more=choices.length>2?'<button type="button" data-expand-combos aria-expanded="false">全部 '+choices.length+' 組</button>':'';
      savedMeals.classList.remove('all-combos');
      savedMeals.innerHTML=choices.length?'<header><strong>我的組合</strong>'+more+'<button type="button" data-manage-combos>管理</button></header><div>'+choices.map(({combo:c,index})=>
        '<button type="button" data-combo="'+index+'"><b>'+(comboPins.includes(c.id)?'★ ':'')+esc(c.name)+'</b><small>'+c.items.length+' 項 · '+esc(c.items.map(i=>i.food_name).join('、'))+'</small></button>').join('')+'</div>':'';
      const expand=savedMeals.querySelector('[data-expand-combos]');
      if(expand)expand.onclick=()=>{
        const all=savedMeals.classList.toggle('all-combos');
        expand.setAttribute('aria-expanded',String(all));
        expand.textContent=all?'收合':'全部 '+choices.length+' 組';
      };
      showIdeas();
    }
    function showIdeas(){
      if(ideaType!==mealType){
        ideaType=mealType;
        dinnerItems=mealType==='lunch'?priorFoods(ideaHistory,date,'dinner'):[];
        dinnerButton.querySelector('small').textContent=dinnerItems.map(f=>f.food_name).join('、');
        const history=date===selected?[...ideaHistory,...meals]:ideaHistory;
        const combos=mealIdeas(history,date,day(),mealType);
        const singles=regularFoods(history,date,day(),mealType);
        const distinct=singles.some(s=>!combos.some(c=>c.items.length===1&&c.items[0].food_name===s.items[0].food_name));
        const individual=singles.length&&(foodView||!combos.length);
        showBreakfast(breakfast,individual?singles:combos,items=>{
          if(busy||saving||!live()||breakfast.hidden)return;
          add(items);status('已帶入過去紀錄，確認份量後再儲存。');
        },types[mealType]+(individual?'常吃單品':'常搭配'));
        if(combos.length&&distinct){
          const head=breakfast.querySelector('strong');
          const change=document.createElement('button');
          change.type='button';change.dataset.foodView='';
          change.textContent=individual?'看搭配':'看單品';
          change.onclick=()=>{
            foodView=!individual;ideaType=null;showIdeas();
            breakfast.querySelector('[data-food-view]')?.focus({preventScroll:true});
          };
          head.append(change);
        }
      }
      savedMeals.hidden=!!memoryReview||!savedMeals.childElementCount||!!list.children.length&&!input.value.trim();
      if(!list.children.length){keep.open=false;comboName.value='';keepMessage.textContent='';}
      dinnerButton.hidden=!dinnerItems.length||!!list.children.length||!!input.value.trim()||!!memoryReview;
      breakfast.hidden=!!list.children.length||!!input.value.trim()||!!memoryReview||!breakfast.childElementCount;
      const quick=q('[data-quick-meals]');
      if(quick)quick.hidden=!breakfast.hidden;
    }
    function drawMealState(){
      for(const b of root.querySelectorAll('[data-eaten-choice]')){
        b.setAttribute('aria-pressed',String((b.dataset.eatenChoice==='no')===isPlanned));
        b.disabled=saving||(future(date)&&b.dataset.eatenChoice==='yes');
      }
      q('[data-save]').textContent=isPlanned?'儲存未吃':'儲存飲食';
      q('[data-undo-remove]').hidden=!removed.length;
      if(removed.length)q('[data-undo-remove]').textContent='↶ 復原移除'+(removed.length>1?' ('+removed.length+')':'');
    }
    function setMeal(value) {
      if(mealType!==value)clearMemoryReview();
      mealType = value;applyClock();
      root.querySelectorAll('[data-meal]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.meal===value)));
      updateBasket(); renderResults();
    }
    function snapshot(row, original) {
      const getValue = key => row.querySelector(`[data-n="${key}"]`)?.value;
      const result = {...original,food_name:getValue('food_name') || '',quantity:getValue('quantity') || null,nutrition_source:row.dataset.source || original.nutrition_source || 'manual',confidence:row.dataset.adjusted==='true'?'medium':original.confidence || 'medium'};
      for (const key of ['serving_weight_g',...keys]) result[key]=num(getValue(key));
      return clean(result);
    }
    function currentItems(strict=false) {
      return [...list.querySelectorAll('.ms-item')].map(row=>{
        const original = entries[Number(row.dataset.originalIndex)] || {};
        return strict ? readItem(row,original) : snapshot(row,original);
      });
    }
    const controls = wrapper => ({packLunch:wrapper.dataset.packLunch!=='false',portionReminder:wrapper.querySelector('.meal-portion-check')?.dataset.message,requestedQuantity:wrapper.querySelector('.meal-portion-check')?.dataset.quantity,shared:wrapper.querySelector("[data-share-pot]").checked,...Object.fromEntries(['mode','factor','base-count','eat-count','unit','share-total','share-own','package-size','remaining'].map(k=>[k,wrapper.querySelector(`[data-${k}]`).value]))});
    function positive(value) { const n=Number(value); if (!Number.isFinite(n)||n<=0) throw Error('份量必須大於 0'); return n; }
    function actual(wrapper, strict=false, reference=null) {
      const row=wrapper.querySelector('.ms-item'), original=entries[Number(row.dataset.originalIndex)]||{};
      const item=reference??(strict?readItem(row,original):snapshot(row,original)), c=controls(wrapper);
      let factor=1;
      if(c.mode==='multiple') factor=positive(c.factor);
      if(c.mode==='count') factor=positive(c['eat-count'])/positive(c['base-count']);
      if(c.mode==='remaining'){if(c.remaining.trim()==='')throw Error('請輸入剩餘百分比');const remaining=Number(c.remaining);if(!Number.isFinite(remaining)||remaining<0||remaining>=100)throw Error('剩餘比例須為 0 至小於 100%；完全沒吃請移除食物。');factor=(100-remaining)/100;}
      if(c.mode==='share') {const total=positive(c['share-total']), own=positive(c['share-own']);if(own>total)throw Error('自己的份數不可超過整盤份數');factor=own/total;}
      if(!Number.isFinite(factor)||factor<=0)throw Error('份量比例無效');
      const result=scale(item,factor);
      if(c.mode==='count') {if(!c.unit.trim())throw Error('請填寫份量單位');result.quantity=`${c['eat-count']} ${c.unit.trim()}`;}
      if(c.mode==='share'&&factor!==1&&!parseFoodPortion(item.quantity)&&!/^\s*\d+(?:\.\d+)?\s*(?:g|ml|克|公克|毫升|顆|個|片|份|碗|盤|杯|支|根|包|塊|串|球)\s*$/i.test(item.quantity||'')) result.quantity=`原份量的 ${c['share-own']}/${c['share-total']}`;
      if(factor!==1&&result.nutrition_source!=='ai_estimate') result.confidence=item.confidence||'medium';
      for(const key of ['serving_weight_g',...keys]) if(result[key]!=null&&(!Number.isFinite(result[key])||result[key]<0))throw Error('營養或重量數值無效');
      return result;
    }
    function draftData(){return {version:31,carried,prep:prep.snapshot(),requestId,query:input.value,time:time.value,customTime,mealType,planned:isPlanned,items:currentItems(),portions:[...list.children].map(controls),hadPhoto:photoAttached||selectedFiles.length>0||!!draft.hadPhoto,photoHint:q('[data-photo-hint]')?.value||'',correction:q('[data-correction]')?.value||''};}
    function persist() {try{sessionStorage.setItem(draftKey,JSON.stringify(draftData()));}catch{}}
    // Cloud sync is opt-in, never a whole-list overwrite. Deletes leave tombstones.
    const comboCloudKey=`msj:combo-cloud:v1:${uid}`;
    const comboStateKey=`msj:combo-state:v1:${uid}`;
    let comboCloud=readLocal(comboCloudKey,false)===true, comboSyncing=false;
    let comboState=readLocal(comboStateKey,null);
    const validCombo=c=>c&&typeof c.name==='string'&&c.name.trim()&&Array.isArray(c.items)&&c.items.length>0&&c.items.length<=100&&c.items.every(i=>typeof i?.food_name==='string');
    if(!comboState||!Array.isArray(comboState.records)){
      comboState={records:combos.filter(validCombo).map(c=>({id:crypto.randomUUID(),name:c.name.slice(0,60),items:c.items.map(clean),deleted:false,pending:true}))};
    }
    function visibleCombos(){return comboState.records.filter(c=>validCombo(c)&&!c.deleted);}
    combos=visibleCombos();
    function commitComboState(next){
      localStorage.setItem(comboStateKey,JSON.stringify(next));
      comboState=next;combos=visibleCombos();
      // The previous version's key is a fallback only; the V4.1 state is authoritative.
      try{localStorage.setItem(deviceKey,JSON.stringify(combos));}catch{}
    }
    function setComboMessage(message){const host=q('[data-combo-status]');if(live()&&host)host.textContent=message;}
    const pinsKey=`msj:combo-pins:v1:${uid}`;
    let comboPins=readLocal(pinsKey,[]);
    if(!Array.isArray(comboPins))comboPins=[];
    const manager=comboManagement({host:q('[data-combos]'),esc,normalize,list:()=>combos,
      pins:()=>comboPins,storePins:pins=>{localStorage.setItem(pinsKey,JSON.stringify(pins));comboPins=pins;},
      write:writeCombos,redraw:drawCombos,locked:()=>comboSyncing});
    function drawCombos(){
      combos=visibleCombos();savedChoices();manager.draw();
      q('[data-combo-sync]').textContent=comboCloud?'同步常吃組合':'啟用雲端同步';
    }
    function writeCombos(next){
      const ids=new Set(next.map(c=>c.id).filter(Boolean));
      const deleted=comboState.records.filter(c=>!c.deleted&&!ids.has(c.id)).map(c=>({id:c.id,name:'',items:[],deleted:true,pending:true}));
      const keep=comboState.records.filter(c=>c.deleted);
      const active=next.map(c=>c.id?c:{id:crypto.randomUUID(),name:c.name,items:c.items.map(clean),deleted:false,pending:true});
      commitComboState({records:[...keep,...deleted,...active]});drawCombos();
      if(comboCloud)void syncCombos();
    }
    async function syncCombos(){
      if(!comboCloud||comboSyncing||!live())return;
      if(navigator.onLine===false){setComboMessage('離線中，組合已保存在此裝置。');return;}
      comboSyncing=true;q('[data-combo-sync]').disabled=true;setComboMessage('正在同步組合…');
      try{
        const auth=await db.auth.getUser();if(auth.error||auth.data?.user?.id!==uid)throw Error('請以原帳號登入。');
        // Snapshot pending changes; acknowledge only that exact operation, not later local edits.
        const pending=comboState.records.filter(c=>c.pending).map(c=>({...c}));
        for(const c of pending)await uploadCombo(db,uid,c);
        const rows=[];
        for(let i=0;i<20;i++){
          const {data,error}=await db.from('meal_combos').select('id,name,items,deleted').eq('user_id',uid).order('id').range(i*250,i*250+249);
          if(error)throw error;rows.push(...(data||[]));if((data||[]).length<250)break;if(i===19)throw Error('組合數量過多，無法完成同步。');
        }
        if(!live())return;
        const {records,conflict}=mergeCombos(rows,pending,comboState.records,validCombo);
        commitComboState({records});drawCombos();
        setComboMessage(conflict?'其他裝置已更名或刪除，已保留雲端版本。':
          records.some(c=>c.pending)?'還有本機變更，請再按一次同步。':'已同步至帳號。');
      }catch(e){setComboMessage('雲端同步尚未完成，已保留本機組合。'+(e.message?' '+String(e.message).slice(0,180):''));}
      finally{comboSyncing=false;if(live())q('[data-combo-sync]').disabled=false;}
    }
    const usageKey=`msj:ai-local:${uid}:${new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}`;
    let aiCount=Number(readLocal(usageKey,0))||0;
    // Keep only coarse diagnostic metadata, never food, photos, raw provider messages or tokens.
    const diagnosticKey=`msj:ai-diagnostics:v1:${uid}`;
    const issueLabels={authorization:'登入權限',rate_limited:'使用量限制',service_busy:'服務忙碌',timeout:'逾時',network:'網路連線',invalid_response:'辨識內容不完整',other:'其他失敗'};
    const featureLabels={'parse-meal-text':'文字／單項估算','analyze-food':'照片','correct-meal-items':'一句話修正','read-nutrition-label':'標示／菜單','scan-food-package':'條碼照片'};
    const classify=error=>{const code=errorQuality(error);return Object.hasOwn(issueLabels,code)?code:'other';};
    function diagnostics(){const fresh=Date.now()-7*86400000;const raw=readLocal(diagnosticKey,[]),old=readLocal(`msj-ai-issues-v1:${uid}`,[]);return [...(Array.isArray(raw)?raw:[]),...(Array.isArray(old)?old.map(x=>({at:x?.at,feature:({'照片':'照片','份量重新估算':'單項估算','修正 AI':'一句話修正','文字':'文字'})[x?.stage]||'舊版辨識',code:x?.code})):[])].filter(x=>x&&Number(x.at)>fresh&&Number(x.at)<=Date.now()&&Object.hasOwn(issueLabels,x.code)&&typeof x.feature==='string').sort((a,b)=>b.at-a.at).slice(0,12);}
    function drawDiagnostics(){if(!live())return;const rows=diagnostics(),panel=q('[data-ai-diagnostics]'),host=q('[data-ai-issue-list]');panel.hidden=!rows.length;host.replaceChildren();for(const x of rows){const line=document.createElement('p');line.textContent=`${new Date(x.at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})} · ${x.feature} · ${issueLabels[x.code]}`;host.append(line);}}
    function recordIssue(name,error){const old=readLocal(diagnosticKey,[]),rows=(Array.isArray(old)?old:[]).filter(x=>x&&Number(x.at)>Date.now()-7*86400000).slice(-14);rows.push({at:Date.now(),feature:featureLabels[name]||'辨識',code:classify(error)});try{localStorage.setItem(diagnosticKey,JSON.stringify(rows));}catch{}drawDiagnostics();}
    let barcodePhoto=null,confirmedBarcode=null;
    function displayBarcode(code){if(!msjValidBarcode(code))throw Error('無法可靠辨識完整條碼，請手動輸入。');confirmedBarcode=code;q('[data-barcode-photo-note]').textContent=`讀到 ${code}，請與包裝核對後再查詢。`;q('[data-barcode-ai]').hidden=true;q('[data-barcode-confirm]').hidden=false;}
    async function decodeBarcodePhoto(file){const url=URL.createObjectURL(file);try{const img=await new Promise((resolve,reject)=>{const el=new Image();el.onload=()=>resolve(el);el.onerror=()=>reject(Error('無法讀取照片'));el.src=url;});if(globalThis.BarcodeDetector)try{const formats=await BarcodeDetector.getSupportedFormats();const supported=['ean_13','ean_8','upc_a'].filter(f=>formats.includes(f));if(supported.length){const found=await new BarcodeDetector({formats:supported}).detect(img);const code=found.find(x=>msjValidBarcode(x.rawValue))?.rawValue;if(code)return code;}}catch{}const canvas=document.createElement('canvas');return msjDecodeFrame(canvas,img);}finally{URL.revokeObjectURL(url);}}

    function drawUsage(){q('[data-ai-usage]').textContent=`本裝置今日嘗試 AI ${aiCount} 次（含未送出或失敗；非 Token 或帳單數據）`;}
    async function invokeAI(name, body){
      if(navigator.onLine===false)throw Error('目前離線，請保留草稿，連線後再辨識。');aiCount++;try{localStorage.setItem(usageKey,JSON.stringify(aiCount));}catch{}drawUsage();
      try {
        return await invokeAiWithDeadline(db,name,body,{timeoutMs:26000,isCurrent:live,uid});
      } catch(error) {
        if (!['consent_declined','consent_unavailable','view_changed','local_busy'].includes(error?.code)) recordIssue(name,error);
        throw error;
      }
    }
    const imagePayload=(file,detail=false)=>prepareAIPhoto(file,{detail});
    function drawPhotoQueue(){
      if(!live())return;
      const host=q('[data-photo-preview]'),total=selectedFiles.length,remaining=total-analyzedFiles;
      clearQueuePreview();host.hidden=!total;host.replaceChildren();
      const picker=q('label[for="msSmartPhoto"]');
      picker.textContent=total?'加照片':'拍照辨識';
      if(total){
        const heading=document.createElement('strong');heading.textContent='已辨識 '+analyzedFiles+' / '+total+' 張';
        host.append(heading);photoCards(host,selectedFiles,analyzedFiles,covers,queuePreviewUrls);
      }
      q('[data-photo-context]').hidden=!remaining;
      const button=q('[data-photo-analyze]');button.hidden=!remaining;button.textContent=analyzedFiles?`繼續辨識剩餘 ${remaining} 張`:`辨識照片${remaining>1?'（'+remaining+' 張）':''}`;
      q('[data-photo-drop-pending]').hidden=!remaining;
    }

    async function startScanner(){
      if(!navigator.mediaDevices?.getUserMedia){input.placeholder='輸入 8／12／13／14 位商品條碼';q('.ms-v43-secondary-tools').open=true;input.focus();return status('此瀏覽器無相機存取功能，請手動輸入條碼，或選擇拍攝條碼照片。');}
      closeScanner();const generation=scannerGeneration;let detector=null;
      if(globalThis.BarcodeDetector)try{const formats=await BarcodeDetector.getSupportedFormats(),usable=['ean_13','ean_8','upc_a'].filter(x=>formats.includes(x));if(usable.length)detector=new BarcodeDetector({formats:usable});}catch{}
      try{
        const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
        if(!live()||generation!==scannerGeneration){stream.getTracks().forEach(t=>t.stop());return;}
        cameraStream=stream;const panel=q('[data-scanner]'),video=q('[data-scan-video]'),canvas=document.createElement('canvas');panel.hidden=false;video.srcObject=stream;await video.play();
        status('將完整條碼橫向對準畫面中央，保持清晰。若無法辨識，請手動輸入。');
        let previous=null,attempts=0;
        const tick=async()=>{
          if(!cameraStream||!live()||generation!==scannerGeneration){if(generation===scannerGeneration)closeScanner();return;}
          let code=null;
          try{if(detector){const found=await detector.detect(video);code=found.find(x=>msjValidBarcode(x.rawValue))?.rawValue||null;}if(!code)code=msjDecodeFrame(canvas,video);}catch{}
          if(!live()||generation!==scannerGeneration)return;
          if(code&&code===previous){closeScanner();input.value=code;input.oninput();void searchCatalog();return;}
          previous=code;if(++attempts>=100){closeScanner();q('.ms-v43-secondary-tools').open=true;input.focus();status('暫時無法辨識條碼，請手動輸入或拍攝條碼照片。');return;}
          cameraTimer=setTimeout(tick,250);
        };void tick();
      }catch(e){if(generation===scannerGeneration){closeScanner();q('.ms-v43-secondary-tools').open=true;input.focus();status('無法啟動掃描，請手動輸入條碼，或選擇拍攝條碼照片。');}}
    }

    function portioned(strict=false) { return [...list.children].map(wrapper=>actual(wrapper,strict)); }
    function revealFood(row, focusField=false) {
      if(!row)return;
      if(focusField)row.querySelector('details').open=true;
      if(focusField){
        const name=row.querySelector('[data-n="food_name"]');
        (name.value.trim()?row.querySelector('[data-n="calories"]'):name).focus({preventScroll:true});
      }
      requestAnimationFrame(()=>{
        if(!live()||!row.isConnected)return;
        const top=dialog.querySelector('.diary-dialog-head').getBoundingClientRect().bottom;
        const anchor=row===list.firstElementChild&&!focusField&&!prep.snapshot().enabled?q('[data-prep]'):row;
        dialog.scrollTop+=anchor.getBoundingClientRect().top-top-6;
      });
    }
    // Personal history can arrive after a photo or a draft. Refresh only the
    // affected rows so typing elsewhere keeps the current comparison in place.
    function updateReferences(wrapper,current,split) {
      const panel=wrapper.querySelector('[data-food-compare]');
      if(!panel)return;
      if(split||personalLoading||current.nutrition_source!=='ai_estimate'){
        panel.hidden=true;panel.comparisonKey=null;return;
      }
      const row=wrapper.querySelector('.ms-item'),base=snapshot(row,entries[Number(row.dataset.originalIndex)]);
      const control=controls(wrapper),key=JSON.stringify([base,control]);
      if(panel.comparisonKey===key)return;
      panel.comparisonKey=key;
      const options=matchesForEstimate(base,personal,control);
      drawComparison(panel,current,options,item=>actual(wrapper,false,item),item=>{
        if(saving||busy||!live()||!list.contains(wrapper)||prep.snapshot().enabled||panel.comparisonKey!==key)return;
        undoCorrection=draftData();
        append(item,false,controls(wrapper));
        const replacement=list.lastElementChild;
        wrapper.replaceWith(replacement);
        const undo=q('[data-undo-correct]');
        undo.hidden=false;updateBasket();undo.scrollIntoView({block:'nearest'});
        status('已套用同份量的營養，其他食物維持原樣。');
      });
    }
    function requiredGaps(){
      const gaps=[];
      for(const row of list.querySelectorAll('.ms-item')){
        for(const field of ['food_name',...keys.slice(0,4)]){
          const el=row.querySelector('[data-n="'+field+'"]');
          const missing=!el.value.trim()||!el.validity.valid;
          if(missing)gaps.push(el);
          else el.removeAttribute('aria-invalid');
        }
      }
      return gaps;
    }
    function openGap(){
      const missing=requiredGaps();
      if(!missing.length)return false;
      const first=missing[0];
      for(const field of missing)field.setAttribute('aria-invalid','true');
      first.closest('details').open=true;
      first.focus({preventScroll:true});
      requestAnimationFrame(()=>{
        if(!live()||!first.isConnected)return;
        const top=dialog.querySelector('.diary-dialog-head').getBoundingClientRect().bottom;
        const bottom=q('.ms-smart-footer').getBoundingClientRect().top;
        dialog.scrollTop+=first.getBoundingClientRect().top-top-Math.max(30,(bottom-top)*.3);
      });
      return true;
    }
    function updateBasket() {
      drawMealState();showIdeas();
      const count = list.children.length;
      q('[data-smart-basket]').hidden = !count; q('[data-empty]').hidden = count>0;
      q('[data-count]').textContent = `本餐 ${count} 項`;
      const jump=q('[data-jump-basket]');jump.textContent=`本餐 ${count} 項 ↑`;jump.disabled=saving||!count;
      try {
        const portion=prep.render(portioned()),items=portion.current;
        const split=prep.snapshot().enabled;
        [...list.children].forEach((wrapper,i)=>{
          updateReferences(wrapper,items[i],split);
          const action=wrapper.querySelector('[data-requested-portion]');
          if(action)action.hidden=split||!requestedPortion(wrapper);
        });
        const repeats=repeatedEstimates(items),notice=q('[data-repeat-note]');
        const message=repeats.length?'同名食物 '+repeats.join('、')+'。若拍到同一份，請移除多出的項目。':'';
        notice.hidden=!message;if(notice.textContent!==message)notice.textContent=message;
        const saveLabel=portion.active?'將我的份量存成組合':'將本餐存成組合';
        if(q('[data-combo-save]').textContent!==saveLabel)q('[data-combo-save]').textContent=saveLabel;
        if(portion.active){
          q('[data-count]').textContent='我的這餐';
          if(portion.lunch.length)q('[data-save]').textContent='儲存兩餐';
        }
        const sum=key=>items.some(x=>x[key]==null||!Number.isFinite(Number(x[key])))?null:items.reduce((a,x)=>a+Number(x[key]),0);
        const checks=reviewBasket(items), panel=q('[data-basket-review]'), host=q('[data-basket-review-list]');
        panel.hidden=!checks.length; q('[data-basket-review-title]').textContent=`${checks.length} 項食物可再核對`;
        host.replaceChildren();for(const check of checks){const line=document.createElement('p');line.textContent=`${check.name}：${reviewText(check.issues)}`;host.append(line);}
        const kcal=sum('calories');
        q('[data-calories]').textContent=kcal==null?'熱量待補':`${number.format(kcal)} kcal`;
        q('[data-macros]').textContent=count?['protein_g','carbs_g','fat_g'].map((key,i)=>`${['蛋白質','碳水','脂肪'][i]} ${sum(key)==null?'—':number.format(sum(key))+'g'}`).join(' · '):'';
        const gaps=requiredGaps();
        if(gaps.length)q('[data-save]').textContent='補填 '+gaps.length+' 欄';
        q('[data-save]').disabled=saving||!count||!!memoryReview;
      } catch(error) {
        for(const button of list.querySelectorAll('[data-requested-portion]'))button.hidden=true;
        for(const panel of list.querySelectorAll('[data-food-compare]')){panel.hidden=true;panel.comparisonKey=null;}
        q('[data-repeat-note]').hidden=true;q('[data-basket-review]').hidden=true;q('[data-calories]').textContent='請確認份量';q('[data-macros]').textContent='';q('[data-save]').disabled=true;}
      persist();
    }
    function append(item, expanded=false, saved={}) {
      const base=clean(item), index=entries.push(base)-1;
      const parsed=basis(base);
      const c={mode:'original',factor:'1','base-count':String(parsed.count),'eat-count':String(parsed.count),unit:parsed.unit,'share-total':'2','share-own':'1','package-size':'',remaining:'25',...saved};
      const wrapper=document.createElement('div');wrapper.className='ms-smart-item';
      wrapper.innerHTML=`<div class="ms-smart-item-head"><div><b data-item-name>${esc(base.food_name || '自訂食物')}</b><small data-item-summary></small>${base.nutrition_source==='ai_estimate'?'<button type="button" data-fix-item>修正這一項</button>':''}</div><button type="button" data-remove-smart class="diary-link" aria-label="移除食物">移除</button></div>
        <details ${expanded?'open':''}><summary>修改名稱與基準營養</summary>${itemForm(base,index)}<button type="button" data-reestimate>依目前實際份量重新估算</button><p class="diary-note">填寫原份量的營養，實際吃多少可在上方調整。</p></details>
        <div class="ms-portion"><small data-base></small><div class="ms-portion-quick" aria-label="快速設定食用比例">${[['original','原份'],['half','½'],['third','⅓'],['quarter','¼'],['double','2倍']].map(([v,l])=>`<button type="button" data-quick="${v}">${l}</button>`).join('')}</div>
        <label>實際吃多少？<select data-mode><option value="original">原份量（已是我的份）</option><option value="count">顆數／份數／重量</option><option value="share">整盤分食／自煮分裝</option><option value="remaining">有剩食（輸入剩下比例）</option><option value="multiple">自訂倍率</option></select></label>
        <div data-panel="count" class="ms-grid" hidden><label>原始數量<input type="number" min="0.001" step="any" data-base-count value="${esc(c['base-count'])}"></label><label>我吃多少<input type="number" min="0.001" step="any" data-eat-count value="${esc(c['eat-count'])}"></label><label>單位<input data-unit maxlength="12" value="${esc(c.unit)}"></label><small>原始數量須與下方營養基準一致。</small><div data-pack-panel hidden><label>整包有幾份（選填）<input type="number" data-package-size min="0.001" step="any" value="${esc(c['package-size'])}"></label><div class="ms-pack-buttons"><button type="button" data-pack="half">半包</button><button type="button" data-pack="whole">整包</button></div></div></div>
        <div data-panel="share" class="ms-grid" hidden><label>整盤分幾份<input type="number" min="0.001" step="any" data-share-total value="${esc(c['share-total'])}"></label><label>我吃幾份<input type="number" min="0.001" step="any" data-share-own value="${esc(c['share-own'])}"></label></div>
        <div data-panel="remaining" hidden><label>原份量剩下多少（%）<input type="number" data-remaining min="0" max="99.9" step="any" value="${esc(c.remaining)}"></label><div class="ms-leftover-buttons">${[0,25,50,75].map(n=>`<button type="button" data-leftover="${n}">剩 ${n}%</button>`).join('')}</div><small>以原始營養基準為 100%，若原始份量已是本人吃下的量，請勿再扣除。</small></div><div data-panel="multiple" hidden><label>原份量 × <input data-factor type="number" min="0.001" step="any" value="${esc(c.factor)}"></label></div><p data-portion-error class="diary-note" role="status" hidden></p></div>`;
      wrapper.querySelector('[data-mode]').value=['original','count','share','remaining','multiple'].includes(c.mode)?c.mode:'original';
      wrapper.querySelector('.ms-remove')?.remove();
      prep.attach(wrapper,saved);
      if(typeof saved.portionReminder==='string')showPortionReminder(wrapper,saved.portionReminder,saved.requestedQuantity);
      if(base.nutrition_source==='ai_estimate'){
        const panel=document.createElement('details');
        panel.hidden=true;panel.dataset.foodCompare='';
        wrapper.querySelector('details').after(panel);
      }
      wrapper.drawAmount=attachPortion(wrapper,()=>{invalidateUndo();updateItem(wrapper);updateBasket();});
      if(expanded&&base.nutrition_source==='manual'&&keys.slice(0,4).some(k=>base[k]==null)){
        const fields=wrapper.querySelector('details'),quantity=fields.querySelector('[data-n="quantity"]');
        fields.querySelector('summary').textContent='手動填寫';
        fields.querySelector('[data-reestimate]').textContent='用 AI 估算這項食物';
        fields.querySelector('.diary-note').textContent='請填基準份量的營養，實際吃多少可在下方調整。';
        for(const field of fields.querySelectorAll('input[type=number]'))field.inputMode='decimal';
        wrapper.querySelector('.ms-smart-item-head').after(fields);
        const units=document.createElement('div');units.className='meal-basis-options';
        const syncUnits=()=>units.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===quantity.value)));
        const unitsFor=['份','顆','碗','杯','片'];
        const start=parseFoodPortion(quantity.value);
        if(start&&!unitsFor.includes(start.unit))unitsFor[4]=start.unit;
        const presets=unitsFor.map(u=>'1 '+u);
        if(start&&!presets.includes(quantity.value)){
          const i=unitsFor.indexOf(start.unit);
          presets[i]=quantity.value;
        }
        for(const text of presets){
          const b=document.createElement('button');b.type='button';b.textContent=text;
          b.onclick=()=>{quantity.value=text;quantity.dispatchEvent(new Event('input',{bubbles:true}));};
          units.append(b);
        }
        quantity.closest('label').after(units);quantity.addEventListener('input',syncUnits);syncUnits();
      }
      list.append(wrapper);updateItem(wrapper);
    }
    function inlineFoods(wrapper,word){
      const row=wrapper.querySelector('.ms-item');
      row.querySelector('.meal-inline')?.remove();
      if(!word.trim()||keys.some(k=>row.querySelector('[data-n="'+k+'"]').value!==''))return;
      const recent=rankPersonalFoods(personal,word,mealType,'all',4);
      const matches=pickerSuggestions(word,personal);
      const options=matches.length?matches:recent.length?recent:pantry(word);
      if(!options.length)return;
      const pane=document.createElement('div');pane.className='meal-inline';
      pane.innerHTML='<small>選擇紀錄帶入營養</small>'+options.map((e,i)=>resultRow(e,i,'inline')).join('');
      pane.querySelectorAll('button').forEach((button,index)=>{
        button.removeAttribute('data-result');
        button.onclick=()=>{
          if(saving||busy||memoryReview)return;
          const {item,brand}=options[index];
          const name=brand&&!normalize(item.food_name).startsWith(normalize(brand))?(brand+' '+item.food_name).slice(0,120):item.food_name;
          append({...item,food_name:name},keys.slice(0,4).some(k=>item[k]==null));
          const replacement=list.lastElementChild;
          wrapper.replaceWith(replacement);updateBasket();revealFood(replacement);
        };
      });
      row.querySelector('[data-n="quantity"]').closest('label').after(pane);
    }
    function updateItem(wrapper) {
      const row=wrapper.querySelector('.ms-item'), base=snapshot(row,entries[Number(row.dataset.originalIndex)] || {}), c=controls(wrapper);
      wrapper.drawAmount?.(base,c);
      wrapper.querySelector('[data-item-name]').textContent=base.food_name || '自訂食物';
      wrapper.querySelector('[data-base]').textContent=`原始基準：${base.quantity||'份量待填'} · ${base.calories==null?'熱量待補':number.format(base.calories)+' kcal'}`;
      wrapper.querySelectorAll('[data-panel]').forEach(el=>el.hidden=el.dataset.panel!==c.mode);
      wrapper.querySelector('[data-pack-panel]').hidden=c.mode!=='count'||c.unit.trim()!=='份';
      wrapper.querySelectorAll('[data-quick]').forEach(el=>{const f=el.dataset.quick;el.setAttribute('aria-pressed',String(f==='original'?c.mode==='original':f==='double'?c.mode==='multiple'&&Number(c.factor)===2:c.mode==='share'&&Number(c['share-own'])===1&&Number(c['share-total'])===({half:2,third:3,quarter:4}[f])));});
      const error=wrapper.querySelector('[data-portion-error]');
      try {const item=actual(wrapper);wrapper.querySelector('[data-item-summary]').textContent=`我吃：${item.quantity || '未填份量'} · ${item.calories==null?'熱量待補':number.format(item.calories)+' kcal'}`;error.hidden=true;}catch(e){wrapper.querySelector('[data-item-summary]').textContent='請確認實際食用份量';error.textContent=e.message;error.hidden=false;}
      updateNutritionStatus(row);
    }
    function invalidateUndo(){if(undoCorrection){undoCorrection=null;q('[data-undo-correct]').hidden=true;}}
    function requestedPortion(wrapper){
      const c=controls(wrapper),row=wrapper.querySelector('.ms-item');
      if(!row||c.mode!=='original'||row.dataset.source!=='ai_estimate'||prep.snapshot().enabled)return null;
      const from=parseFoodPortion(row.querySelector('[data-n="quantity"]').value),to=parseFoodPortion(c.requestedQuantity);
      if(!from||!to||from.unit!==to.unit||to.count/from.count>20||to.count/from.count<.001)return null;
      return {from,to};
    }
    function showPortionReminder(row,message,quantity){
      const note=document.createElement('div');
      note.className='meal-portion-check';note.setAttribute('role','status');
      note.textContent=note.dataset.message=message;
      if(quantity&&parseFoodPortion(quantity)){
        note.dataset.quantity=quantity;
        const apply=document.createElement('button');apply.type='button';apply.dataset.requestedPortion='';
        apply.textContent='依 '+quantity+' 換算營養';
        apply.onclick=event=>{
          event.stopPropagation();
          if(saving||busy||!live()||!list.contains(row))return;
          const ref=requestedPortion(row);
          if(!ref)return;
          undoCorrection=draftData();
          const values={mode:'count','base-count':ref.from.count,'eat-count':ref.to.count,unit:ref.to.unit};
          for(const [key,val] of Object.entries(values))row.querySelector('[data-'+key+']').value=String(val);
          note.remove();updateItem(row);updateBasket();
          q('[data-undo-correct]').hidden=false;
          status('已依輸入份量等比例換算，可還原上次修正。');
        };
        note.append(apply);
      }
      row.querySelector('.ms-smart-item-head').after(note);
    }
    function addEstimate(source,items){
      const reminders=portionChecks(source,items);
      const start=list.children.length;
      add(items.map(item=>({...item,nutrition_source:item.nutrition_source||'ai_estimate',confidence:item.confidence||'medium'})));
      items.forEach((item,i)=>{
        const check=reminders.get(item);
        if(check)showPortionReminder(list.children[start+i],check.message,check.quantity);
      });
      if(reminders.size)persist();
    }
    function add(items,fromPrevious=false) {invalidateUndo();items.forEach(item=>append(item,!item.food_name||keys.slice(0,4).some(k=>item[k]==null||item[k]===''),fromPrevious?{shared:false}:{}));updateBasket();if(items.length)revealFood(list.children[list.children.length-items.length]);status(`已加入 ${items.length} 項食物，可繼續新增。`);}
    function clearMemoryReview(){const had=!!memoryReview;memoryReview=null;root.classList.remove('msj-memory-active');const host=q('[data-memory-review]');host.hidden=true;host.replaceChildren();results.hidden=false;if(had)updateBasket();}
    function openFoodChoices(text,result){
      memoryReview={text,mealType,groups:result.groups,picks:result.groups.map(g=>g.candidates.length===1&&!g.incompatible&&!g.requireConfirmation&&!personalError?0:null)};drawMemoryReview();
      updateBasket();
      q('[data-memory-review]').scrollIntoView({block:'nearest'});
    }
    function drawMemoryReview(){
      const host=q('[data-memory-review]');if(!memoryReview){clearMemoryReview();return;}
      const groups=memoryReview.groups, plan=memorySelection(groups,memoryReview.picks);root.classList.add('msj-memory-active');host.hidden=false;results.hidden=true;
      host.innerHTML=`<h3>確認食物記憶</h3><p class="diary-note">請選擇這次實際吃的品牌與份量。只有食物名稱時，須確認歷史份量，不會直接套用。確認前不會加入清單或呼叫 AI。</p>${groups.map((g,i)=>`<fieldset><legend>${esc(g.text)}</legend>${g.candidates.slice(0,100).map((c,j)=>`<label class="ms-memory-choice"><input type="radio" name="ms-memory-${i}" data-memory-group="${i}" value="${j}" ${memoryReview.picks[i]===j?'checked':''}><span><b>${esc(c.item.food_name)}</b><small>${esc(c.label)} · ${esc(c.item.quantity)}${c.item.serving_weight_g!=null?' · '+number.format(c.item.serving_weight_g)+' g':''}</small><small>${number.format(c.item.calories)} kcal · 蛋白質 ${number.format(c.item.protein_g)} g · 碳水 ${number.format(c.item.carbs_g)} g · 脂肪 ${number.format(c.item.fat_g)} g</small></span></label>`).join('')}${!g.candidates.length?'<p class="diary-note">尚未找到可重用紀錄；這項不會自動加入。</p>':''}${g.incompatible?'<p class="diary-note">另有不同單位或資料不足的紀錄未列入，請核對候選。</p>':''}${g.candidates.length>100?'<p class="diary-note">候選過多，請補充品牌或份量以縮小範圍。</p>':''}</fieldset>`).join('')}${plan.partial?`<p class="msj-memory-remainder">其餘描述會留在輸入框：<b>${esc(plan.remaining)}</b>。請確認各項份量互相獨立；不會自動呼叫 AI。</p>`:groups.some(g=>!g.candidates.length)?'<p class="diary-note">描述可能有共餐或分攤關係，請改寫成各自食用份量，或辨識整餐。</p>':''}<div class="ms-memory-actions"><button type="button" data-memory-add ${plan.ready?'':'disabled'}>${plan.partial?'先加入已確認食物':'確認並加入'}</button><button type="button" data-memory-ai class="diary-link">改用 AI 估算整餐</button><button type="button" data-memory-cancel class="diary-link">取消</button></div>`;
    }
    function finishLocal(items,remaining=''){clearMemoryReview();add(items);input.value=remaining;input.style.height='';revision++;remote=[];catalogNote='';renderResults();persist();status(remaining?`已加入 ${items.length} 項，剩餘描述已保留。可再確認份量、搜尋或辨識剩餘項目。尚未呼叫 AI。`:'已使用相符歷史紀錄或常見份量參考，未呼叫 AI。請核對營養及食用量。');}
    async function recognizeText(text){status('AI 正在辨識…');const {data,error}=await invokeAI('parse-meal-text',{text,selectedDate:date});if(error)throw error;if(!data?.success||!data.items?.length)throw Error(data?.error||'未辨識到食物，請修改描述後重試。');if(data.date&&data.date!==date)throw Error(`描述日期為 ${data.date}，目前選擇 ${date}；請切換到正確日期或修正描述。`);if(data.meal_type&&Object.hasOwn(types,data.meal_type)&&data.meal_type!==mealType&&/早餐|午餐|晚餐|點心/.test(text))throw Error('描述餐別與目前選擇不一致，請先確認餐別。');clearMemoryReview();addEstimate(text,data.items);status('請核對本人份量，若已換算就保留原份。'+(data.note?' '+String(data.note).slice(0,500):''));input.value='';revision++;remote=[];catalogNote='';renderResults();persist();}
    function ranked() {
      return rankPersonalFoods(personal,input.value,mealType,personalFilter,normalize(input.value)?14:8);
    }
    function drawMenu(){
      const host=q('[data-menu-results]');host.hidden=!menuCandidates.length;
      if(!menuCandidates.length){host.replaceChildren();return;}
      host.innerHTML=`<h3>餐廳菜單 · 選擇實際吃的菜</h3><p class="diary-note">${esc(menuNote||'熱量為一般單份粗估，並非餐廳官方營養。請核對。')}</p>${menuCandidates.map((item,i)=>`<button class="ms-smart-result" type="button" data-menu-add="${i}" ${menuAdded.has(i)?'disabled':''}><span><b>${esc(item.food_name)}</b><small>${esc(item.quantity||'份量待確認')} · AI 粗估</small></span><span>${item.calories==null?'待補':number.format(item.calories)+' kcal'} <i aria-hidden="true">${menuAdded.has(i)?'✓':'＋'}</i></span></button>`).join('')}<button type="button" data-menu-clear class="diary-link">清除菜單候選（不影響本餐）</button>`;
    }
    let visiblePersonal=[], personalFilter='all';
    function renderResults() {
      if(!live())return;
      savedChoices();visiblePersonal=ranked();
      const query=normalize(input.value), matchingRemote=remote.filter(entry=>entry.query===query);
      root.classList.toggle('meal-searching',!!query&&!memoryReview);
      const scaled=query&&personalFilter==='all'?pickerSuggestions(query,personal):[];
      const basic=personalFilter==='all'&&!scaled.length&&!visiblePersonal.length?pantry(query):[];
      suggestions=scaled.length?scaled:basic;
      results.innerHTML=`${suggestions.length?`<h3>${scaled.length?'依份量帶入':'常用食材'}</h3>${suggestions.map((e,i)=>resultRow(e,i,'suggest')).join('')}`:''}${visiblePersonal.length?`<h3>${query?'我的紀錄':'常吃與最近紀錄'}</h3>`:''}${visiblePersonal.map((entry,index)=>resultRow(entry,index,'personal')).join('')}${matchingRemote.length?`<h3>食物資料庫</h3>${matchingRemote.map(entry=>resultRow(entry,remote.indexOf(entry),'remote')).join('')}<p class="diary-note">來源：<a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer">Open Food Facts</a>（ODbL）、USDA FoodData Central。請核對品牌、烹調方式及份量。</p>`:''}${personalError?`<p class="diary-note">${esc(personalError)}</p>`:''}${catalogNote?`<p class="diary-note">${esc(catalogNote)}</p>`:''}${!suggestions.length&&!visiblePersonal.length&&!matchingRemote.length?(personalLoading?'<p class="diary-note">正在讀取個人食物記憶…</p>':personalFilter!=='all'?'<p class="diary-note">此篩選沒有符合的個人紀錄。常記錄需在不同日期至少出現兩次；可切回全部或搜尋。</p>':'<p class="diary-note">查資料庫找食物，或用手動新增填入包裝標示。</p>'):''}`;
    }
    async function loadPersonal() {
      const response=await lookupFoods(date);
      if(!live())return;
      personalLoading=false;
      personal=response.personal;personalError=response.personalError;
      ideaHistory=response.recent;ideaType=null;
      renderResults();if(list.querySelector("[data-food-compare]"))updateBasket();
    }
    async function searchCatalog() {
      clearMemoryReview();
      const query=input.value.trim();if(!query)return status('請先輸入食物名稱或條碼。');
      if(query.length>100)return status('整餐描述請使用智慧辨識；資料庫搜尋請輸入單一食物名稱。');
      if(/^\d{8,14}$/.test(query)&&!msjValidBarcode(query))return status('條碼校驗碼有誤，請核對包裝數字。');
      const key=normalize(query), request=++revision, barcode=/^\d{8,14}$/.test(query);
      catalogNote='搜尋資料庫中…';remote=[];renderResults();
      const branded=async(signal)=>{const {data,error}=await db.functions.invoke('search-branded-foods',{body:{query},signal});if(error||data?.error)throw Error('商品資料庫暫時無法使用');return (data?.products||[]).filter(food=>!barcode||String(food.code||'')===query).slice(0,8).map(food=>({item:brandedPortion(food,food.servingAmount>0?food.servingAmount:100),label:'包裝食品',query:key}));};
      const ingredient=async(signal)=>{const params=new URLSearchParams({query:aliases[query]||query,dataType:'SR Legacy',pageSize:'8',api_key:'DEMO_KEY'});const response=await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?'+params,{referrerPolicy:'no-referrer',signal});if(!response.ok)throw Error('一般食材資料庫暫時無法使用');const data=await response.json();return (data.foods||[]).map(food=>({item:catalogPortion(food,100),label:'一般食材 · 每 100 g',query:key}));};
      const jobs=(barcode?[branded]:query.length<2?[ingredient]:[branded,ingredient]).map(task=>catalogDeadline(task));
      const found=await Promise.allSettled(jobs);
      if(!live()||request!==revision||normalize(input.value)!==key)return;
      remote=found.flatMap(result=>result.status==='fulfilled'?result.value:[]).filter(entry=>entry.item.food_name);
      const failed=found.filter(result=>result.status==='rejected').length;
      catalogNote=failed?`有 ${failed} 個資料來源暫時無法使用。可繼續使用個人紀錄或智慧辨識。`:remote.length?'':'資料庫沒有符合的結果，可使用智慧辨識。';renderResults();
    }
    async function runLocked(action) {
      if(saving||busy)return;
      saving=true;setBusy(true);root.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=true);
      try{await action();}catch(error){status(error.message||'操作失敗，已保留輸入及餐點草稿。');if(live())q('[data-smart-status]').scrollIntoView({block:'nearest'});}finally{saving=false;setBusy(false);if(live()){root.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=false);drawMenu();drawPhotoQueue();updateBasket();if(memoryReview&&q('[data-memory-add]'))q('[data-memory-add]').disabled=!memorySelection(memoryReview.groups,memoryReview.picks).ready;}}
    }
    input.oninput=()=>{input.style.height='auto';input.style.height=Math.min(112,Math.max(46,input.scrollHeight+2))+'px';clearMemoryReview();revision++;remote=[];catalogNote='';renderResults();persist();};
    input.onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();void searchCatalog();}};
    root.addEventListener('input',event=>{
      if(event.target.matches('[data-rename-input]'))return;
      if(event.target.closest('.ms-smart-item')&&undoCorrection){undoCorrection=null;q('[data-undo-correct]').hidden=true;}
      const wrapper=event.target.closest('.ms-smart-item'), row=event.target.closest('.ms-item');
      if(row&&event.target.dataset.n==='food_name'){
        wrapper.querySelector('.meal-portion-check')?.remove();
        inlineFoods(wrapper,event.target.value);
      }
      else if(row&&event.target.dataset.n)row.querySelector('.meal-inline')?.remove();
      if(row&&event.target.dataset.n==='quantity'){
        wrapper.querySelector('.meal-portion-check')?.remove();
        const ref=basis({quantity:event.target.value});
        wrapper.querySelector('[data-mode]').value='original';
        for(const [key,val] of Object.entries({'base-count':ref.count,'eat-count':ref.count,unit:ref.unit}))wrapper.querySelector('[data-'+key+']').value=val;
      }
      if(row&&['quantity','serving_weight_g',...keys].includes(event.target.dataset.n)){row.dataset.source='manual';row.dataset.adjusted='true';}
      if(wrapper)updateItem(wrapper);
      if(event.target!==input)updateBasket();
    });
    root.addEventListener('change',event=>{if(event.target.matches('[data-memory-group]')&&memoryReview){const i=Number(event.target.dataset.memoryGroup),j=Number(event.target.value);if(memoryReview.groups[i]?.candidates[j])memoryReview.picks[i]=j;q('[data-memory-add]').disabled=!memorySelection(memoryReview.groups,memoryReview.picks).ready;return;}const wrapper=event.target.closest('.ms-smart-item');if(wrapper){updateItem(wrapper);updateBasket();}else persist();});
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||saving||busy)return;
      if(button.dataset.eatenChoice){
        if(future(date)&&button.dataset.eatenChoice==='yes')return;
        isPlanned=button.dataset.eatenChoice==='no';updateBasket();return;
      }
      if(button.hasAttribute('data-undo-remove')){
        const prev=removed.pop();if(!prev)return;
        if(!list.children.length&&prev.wasSplit)prep.resume();
        invalidateUndo();list.insertBefore(prev.node,list.children[prev.index]||null);
        updateBasket();revealFood(prev.node);status('');return;
      }
      if(button.dataset.personalFilter){personalFilter=button.dataset.personalFilter;root.querySelectorAll('[data-personal-filter]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.personalFilter===personalFilter)));renderResults();return;}
      if(button.hasAttribute('data-more-food')){input.focus({preventScroll:true});dialog.scrollTop=0;return;}
      if(button.hasAttribute('data-jump-basket')){const title=q('[data-basket-title]');title.focus({preventScroll:true});title.scrollIntoView({block:'start',behavior:'auto'});return;}
      if(button.hasAttribute('data-memory-cancel')){clearMemoryReview();return status('已取消確認，原描述仍保留。');}
      if(button.hasAttribute('data-memory-add')){if(!memoryReview||memoryReview.text!==input.value.trim()||memoryReview.mealType!==mealType)return clearMemoryReview();const plan=memorySelection(memoryReview.groups,memoryReview.picks);if(!plan.ready)return status('請先確認各項食物，或改用 AI 辨識整餐。');finishLocal(plan.items,plan.remaining);return;}
      if(button.hasAttribute('data-memory-ai')){const text=input.value.trim();if(!memoryReview||memoryReview.text!==text)return clearMemoryReview();void runLocked(()=>recognizeText(text));return;}
      if(memoryReview&&button.matches('[data-result],[data-combo],[data-yesterday],[data-manual],[data-label],[data-menu-add],[data-photo-analyze],[data-import-legacy],[data-save]'))return status('請先確認食物記憶或取消，再加入其他食物。');
      if(button===dinnerButton){
        if(!dinnerButton.hidden)pickFrom(dinnerItems,'dinner',button);
        return;
      }
      if(button.dataset.meal){setMeal(button.dataset.meal);return;}
      if(button.hasAttribute('data-sync-retry')){void flushMealOutbox();return;}
      if(button.hasAttribute('data-search')){clearMemoryReview();void searchCatalog();q('.ms-v73-filter').scrollIntoView({block:'start'});return;}
      if(button.hasAttribute('data-import-legacy')){
        if(!validLegacy||localStorage.getItem(legacyKey)!==legacyRaw)return status('舊版草稿已變更，請重新開啟。');
        if(list.children.length||input.value.trim())return status('請先處理目前草稿，再恢復舊版內容。');
        if(!confirm('將舊版草稿移入新版清單？原照片需重新選擇，不會直接儲存餐點。'))return;
        const oldItems=Array.isArray(legacy.reviewItems)?legacy.reviewItems.filter(x=>x&&typeof x.food_name==='string').slice(0,30):[];
        input.value=oldItems.length?'':String(legacy.text||'').slice(0,2000);if(!type&&Object.hasOwn(types,legacy.mealType))setMeal(legacy.mealType);if(/^\d{2}:\d{2}$/.test(legacy.mealTime||'')){time.value=legacy.mealTime;customTime=true;applyClock();}
        if(legacy.hadPhoto)draft.hadPhoto=true;oldItems.forEach(item=>append(item,true));updateBasket();renderResults();
        try{localStorage.setItem(offlineKey,JSON.stringify(draftData()));localStorage.removeItem(legacyKey);q('[data-legacy-recovery]').hidden=true;status('已恢復舊版草稿；請確認日期、份量及營養。原照片不會恢復。');}catch{status('未能安全移除舊草稿，原資料保留；請勿重複匯入。');}return;
      }
      if(button.hasAttribute('data-undo-correct')&&undoCorrection){const snapshot=undoCorrection;undoCorrection=null;list.replaceChildren();snapshot.items.forEach((item,i)=>append(item,false,snapshot.portions[i]));q('[data-undo-correct]').hidden=true;updateBasket();return status('已還原修正前的項目及份量。');}
      if(button.hasAttribute('data-correct')){const correction=q('[data-correction]').value.trim();if(!correction)return status('請描述需要修正的食物。');if(!list.children.length)return status('請先加入食物。');void runLocked(async()=>{
        const originals=portioned(true),before=draftData();if(originals.length>30)throw Error('一次最多修正 30 項食物。');status('正在修正指定項目…');const {data,error}=await invokeAI('correct-meal-items',{items:originals,correction});if(error)throw error;const operations=data?.operations;if(data?.success===false||!Array.isArray(operations)||!operations.length||operations.length>15)throw Error('AI 修正結果不完整，原資料保留。');
        const next=before.items.map((item,i)=>({item,portion:before.portions[i]})),seen=new Set(),removed=new Set(),added=[];
        for(const op of operations){if(!['update','remove','add'].includes(op?.op))throw Error('AI 修正格式不正確，原資料保留。');const i=Number(op.index)-1;if(op.op!=='add'){if(!Number.isInteger(i)||i<0||i>=next.length||seen.has(i))throw Error('AI 指定的食物不明確，原資料保留。');seen.add(i);}
          if(op.op==='remove'){removed.add(i);continue;}if(!op.item||typeof op.item.food_name!=='string'||!op.item.food_name.trim())throw Error('AI 修正缺少名稱，原資料保留。');const item=clean({...op.item,food_name:op.item.food_name.trim().slice(0,120),nutrition_source:'ai_estimate',confidence:'low'});for(const key of ['serving_weight_g',...keys]){if(item[key]!=null&&(typeof item[key]!=='number'||!Number.isFinite(item[key])||item[key]<0))throw Error('AI 修正含無效數值，原資料保留。');}const prior=before.portions[i];const replacement={item,portion:{mode:'original',shared:op.op!=='add'&&prior?.mode!=='share'&&prior?.shared!==false}};if(op.op==='add')added.push(replacement);else next[i]=replacement;}
        const changed=next.filter((_,i)=>!removed.has(i)).concat(added);if(!changed.length||changed.length>30)throw Error('修正後項目數不符，原資料保留。');
        if(!live()||!await reviewChanges(dialog,changesFor(originals,operations),before.prep?.enabled)||!live())return status('保留原本的餐點。');
        undoCorrection=before;list.replaceChildren();changed.forEach(({item,portion})=>append(item,true,portion));q('[data-undo-correct]').hidden=false;q('[data-correction]').value='';updateBasket();q('[data-undo-correct]').scrollIntoView({block:'nearest'});status('已修正指定項目；未修正的份量維持原設定。請核對。'+String(data.note||'').slice(0,500));
      });return;}
      if(button.hasAttribute('data-reestimate')||button.hasAttribute('data-fix-item')){
        const wrapper=button.closest('.ms-smart-item');if(!wrapper)return;void runLocked(async()=>{const item=actual(wrapper,true);if(!item.food_name||!String(item.quantity||'').trim())throw Error('請先確認食物名稱及實際份量。');
        let instruction='';
        if(button.hasAttribute('data-fix-item')){
          instruction=await requestCorrection(dialog,item);
          if(!instruction||!live())return;
        }else if(!confirm('只重新估算這項食物目前實際吃下的份量？'))return;
        const before=draftData(),index=[...list.children].indexOf(wrapper);status('正在重新估算這項食物…');const {data}=await invokeAI('parse-meal-text',{text:`我實際吃了：${item.food_name}，份量 ${item.quantity}。${instruction?'請依下列說明更正原食物和份量：'+instruction+'。':''}只估算這一項食物，不再分攤。`,selectedDate:date});if(!Array.isArray(data?.items)||data.items.length!==1||(data.date&&data.date!==date))throw Error('未取得單項估算，原資料保留。');const result=data.items[0];if(!result?.food_name||!String(result.quantity||'').trim()||keys.slice(0,4).some(k=>typeof result[k]!=='number'||!Number.isFinite(result[k])||result[k]<0)||['serving_weight_g',...keys].some(k=>result[k]!=null&&(typeof result[k]!=='number'||!Number.isFinite(result[k])||result[k]<0)))throw Error('單項估算資料不完整，原資料保留。');
        if(!live()||!await reviewChanges(dialog,[{label:'修改',from:item,to:result}],before.prep?.enabled)||!live())return status('保留原本的餐點。');
        undoCorrection=before;list.replaceChildren();before.items.forEach((old,i)=>append(i===index?{...result,nutrition_source:'ai_estimate',confidence:'low'}:old,i===index,i===index?{mode:'original',shared:before.portions[i].mode!=='share'&&before.portions[i].shared!==false}:before.portions[i]));q('[data-undo-correct]').hidden=false;updateBasket();q('[data-undo-correct]').scrollIntoView({block:'nearest'});status('已重新估算單項本人份量，其他食物未更動。請核對名稱及份量；可在本餐清單上方還原。');});return;}
      if(button.hasAttribute('data-barcode-confirm')){if(!confirmedBarcode)return;input.value=confirmedBarcode;input.oninput();q('[data-barcode-photo-panel]').hidden=true;barcodePhoto=null;confirmedBarcode=null;void searchCatalog();return;}
      if(button.hasAttribute('data-barcode-ai')){if(!barcodePhoto)return;void runLocked(async()=>{const {data}=await invokeAI('scan-food-package',{...await imagePayload(barcodePhoto,true),mode:'barcode'});displayBarcode(String(data?.barcode||''));});return;}
      if(button.closest('.ms-smart-item')||button.matches('[data-manual],[data-label],[data-menu-add],[data-import-legacy]'))invalidateUndo();
      if(button.hasAttribute('data-menu-analyze')){if(!menuFile)return status('請先選擇菜單照片。');void runLocked(async()=>{status('正在辨識菜單，尚未新增任何食物…');const {data,error}=await invokeAI('read-nutrition-label',{...await imagePayload(menuFile,true),mode:'menu'});if(error)throw error;if(!data?.success||!Array.isArray(data.items)||!data.items.length)throw Error(data?.error||'沒有讀到清楚的菜名。');menuCandidates=data.items.filter(item=>item?.food_name).slice(0,15).map(item=>({...clean(item),nutrition_source:'ai_estimate',confidence:'low'}));menuNote=String(data.note||'').slice(0,500);menuAdded.clear();drawMenu();q('[data-menu-preview]').hidden=true;menuFile=null;status('菜單已辨識，請選擇實際吃的菜，再確認份量。');});return;}
      if(button.hasAttribute('data-menu-clear')){menuCandidates=[];menuNote='';menuAdded.clear();drawMenu();return;}
      if(button.hasAttribute('data-menu-add')){const i=Number(button.dataset.menuAdd);if(menuAdded.has(i)||!menuCandidates[i])return;append(menuCandidates[i],true);menuAdded.add(i);updateBasket();revealFood(list.lastElementChild);drawMenu();status('已加入候選菜色，請確認實際吃了多少。');return;}
      if(button.hasAttribute('data-leftover')){const w=button.closest('.ms-smart-item');w.querySelector('[data-mode]').value='remaining';w.querySelector('[data-remaining]').value=button.dataset.leftover;updateItem(w);updateBasket();return;}
      if(button.hasAttribute('data-barcode')){void startScanner();return;}
      if(button.hasAttribute('data-stop-scan')){closeScanner();return;}
      if(button.hasAttribute('data-offline')){try{
        const data=draftData();
        if(!data.items.length&&!data.query.trim()&&!data.correction.trim())return status('請先輸入食物或搜尋文字再存草稿。');
        localStorage.setItem(offlineKey,JSON.stringify(data));
        button.textContent='已存草稿';setTimeout(()=>{button.textContent='存草稿';},1800);
        status('已存在此裝置，可從「繼續草稿」找回。尚未計入攝取量。');}catch{status('裝置儲存空間不足，請勿關閉頁面。');}return;}
      if(manager.handle(button))return;
      if(button.hasAttribute('data-combo-sync')){if(!comboCloud){if(!confirm('將常吃餐點與營養資料同步至你的 Supabase 帳號？'))return;try{localStorage.setItem(comboCloudKey,JSON.stringify(true));commitComboState(comboState);comboCloud=true;}catch{return status('無法保存同步設定。');}}void syncCombos();return;}
      if(button.hasAttribute('data-keep')){
        if(memoryReview)return status('請先確認或取消食物辨識結果。');
        try{
          const items=prep.plan(portioned(true)).current,name=comboName.value.trim();
          if(!items.length)throw Error('請先加入食物');
          if(!name)throw Error('請輸入組合名稱');
          if(combos.some(c=>normalize(c.name)===normalize(name)))throw Error('已有同名組合，請換個名稱');
          if(combos.length>=50)throw Error('最多 50 組，請先刪除不用的組合');
          writeCombos([...combos,{name,items}]);
          keep.open=false;comboName.value='';keepMessage.textContent='已存到「我的組合」，下次可直接選用。';
        }catch(e){keepMessage.textContent=e.message;}
        return;
      }
      if(button.hasAttribute('data-combo')){const c=combos[Number(button.dataset.combo)];if(!c||memoryReview)return;
        if(list.children.length+c.items.length>100)return status('本餐項目過多，請先整理清單。');
        if(list.children.length&&!confirm('本餐已有食物，確定再加入這個組合？'))return;
        finishLocal(c.items.map(clean));status('已加入組合，確認份量後再儲存。');return;}
      if(button.hasAttribute('data-manual')){
        const text=normalize(input.value);

        if(text&&personalFilter==='all'){
          const match=localParse(input.value.trim());
          if(match.kind==='meal_mismatch')return status('請先切換到'+match.meal+'再新增。');
          if(match.kind==='matched'&&match.items.length>1&&!personalLoading&&!personalError){
            finishLocal(match.items);return;
          }
          if(match.groups.length>1){
            const batch=!personalLoading&&!personalError&&manualBatch(match.groups);
            if(batch){
              finishLocal(batch);
              status('已分開加入 '+batch.length+' 項，沒有紀錄的食物可手動填寫或用 AI 估算。');
              const gap=requiredGaps()[0];
              if(gap)revealFood(gap.closest('.ms-smart-item'),true);
              return;
            }
            if(!personalLoading&&match.groups.some(g=>g.candidates.length)){
              openFoodChoices(input.value.trim(),match);
              return status('請確認份量後再加入。');
            }
            status(personalLoading?'正在讀取紀錄，請稍後再試。':'請分開新增食物，或點 AI 文字確認整餐。');
            input.focus();return;
          }
          const exact=visiblePersonal.filter(e=>normalize(e.item.food_name)===text||normalize(e.brand||'')+normalize(e.item.food_name)===text);
          const choices=exact.length?exact:match.kind==='matched'?match.groups[0].candidates:
            suggestions.filter(e=>normalize(e.item.food_name)===text);
          if(choices.length>1&&!personalLoading){
            status('有不同品牌或份量，可點下方紀錄帶入，或直接填寫。');
          }
          if(choices.length===1&&!personalLoading&&!personalError){
            const entry=choices[0],item=entry.item;
            const branded=entry.brand&&!normalize(item.food_name).startsWith(normalize(entry.brand));
            finishLocal([{...item,food_name:branded?(entry.brand+' '+item.food_name).slice(0,120):item.food_name}]);
            status('');return;
          }
        }
        input.removeAttribute('inputmode');append({...manualFood(input.value),nutrition_source:'manual'},true);input.value='';input.oninput();updateBasket();revealFood(list.lastElementChild,true);return;}
      if(button.hasAttribute('data-manage')){closeScanner();persist();openFavorites(mealType);return;}
      if(button.dataset.result){
        const [kind,index]=button.dataset.result.split(':');
        const entry=(kind==='personal'?visiblePersonal:kind==='suggest'?suggestions:remote)[Number(index)],item=entry?.item;
        if(item){
          const brand=entry.brand;
          const name=brand&&!normalize(item.food_name).replace(/\s+/g,'').startsWith(normalize(brand).replace(/\s+/g,''))?`${brand} ${item.food_name}`.slice(0,120):item.food_name;
          input.blur();finishLocal([{...item,food_name:name}]);status('');
        }
        return;
      }
      if(button.hasAttribute('data-remove-smart')){
        const node=button.closest('.ms-smart-item');
        removed.push({node,index:[...list.children].indexOf(node),wasSplit:prep.snapshot().enabled});
        if(removed.length>100)removed.shift();
        invalidateUndo();node.remove();updateBasket();status('');return;
      }
      if(button.dataset.pack){const w=button.closest('.ms-smart-item');try{const count=positive(w.querySelector('[data-package-size]').value);w.querySelector('[data-mode]').value='count';w.querySelector('[data-eat-count]').value=String(button.dataset.pack==='half'?count/2:count);updateItem(w);updateBasket();}catch(e){status('請先輸入整包有幾份。');}return;}
      if(button.dataset.quick){const w=button.closest('.ms-smart-item'), value=button.dataset.quick;const set=(k,v)=>w.querySelector(`[data-${k}]`).value=v;if(value==='original')set('mode','original');else if(value==='double'){set('mode','multiple');set('factor',2);}else{set('mode','share');set('share-total',({half:2,third:3,quarter:4})[value]);set('share-own',1);}updateItem(w);updateBasket();return;}
      if(button.hasAttribute('data-label')){append({food_name:input.value.trim(),quantity:'1 份',nutrition_source:'brand_label'},true,{mode:'count','base-count':'1','eat-count':'1',unit:'份'});input.value='';input.oninput();updateBasket();revealFood(list.lastElementChild,true);status('請填包裝每份的營養標示，再選你吃了幾份；不要填整包熱量又乘份數。');return;}
      if(button.hasAttribute('data-yesterday')){
        const found=priorFoods(ideaHistory,date,mealType);
        if(found.length){pickFrom(found,mealType,button);return;}
        const previous=shiftDay(date,-1),kind=mealType;
        let foods=[];
        void runLocked(async()=>{
          const rows=await mealRows(db.from('meals').select('meal_type,source,eaten_at,meal_items(*)')
            .eq('user_id',uid).eq('meal_type',kind).neq('source','planned')
            .gte('eaten_at',midnight(previous)).lt('eaten_at',midnight(date)).order('eaten_at').order('id'));
          foods=priorFoods(rows,date,kind);
          if(!foods.length)status('前一天沒有已吃的'+types[kind]+'紀錄。');
        }).then(()=>{if(foods.length&&mealType===kind&&live())pickFrom(foods,kind,button);});
        return;
      }
      if(button.hasAttribute('data-ai')){const text=input.value.trim();if(!text)return status('請先輸入飲食內容。');void runLocked(async()=>{if(personalLoading){status('正在讀取個人食物記憶…');await personalReady;if(!live())return;}clearMemoryReview();const result=localParse(text);if(result.kind==='meal_mismatch')return status(`描述是${result.meal}，請先切換至相符餐別。`);if(result.kind==='matched'&&!personalError){finishLocal(result.items);return;}if(result.kind==='ambiguous'||result.kind==='matched'||result.groups.some(g=>g.candidates.length)){openFoodChoices(text,result);return status(personalError?'部分個人紀錄未載入，請核對現有候選。尚未呼叫 AI。':'請確認品牌與實際份量，尚未呼叫 AI。');}await recognizeText(text);});return;}
      if(button.hasAttribute('data-drop-file')){
        const i=Number(button.dataset.dropFile);
        if(!Number.isInteger(i)||i<analyzedFiles||i>=selectedFiles.length)return;
        selectedFiles.splice(i,1);persist();drawPhotoQueue();status('已移除這張待辨識的照片。');return;
      }
      if(button.hasAttribute('data-cover')){
        if(covers.choose(selectedFiles[Number(button.dataset.cover)])){
          photoFile=covers.attachment;drawPhotoQueue();status('已選擇這張照片，儲存餐點時才會附上。');
        }
        return;
      }
      if(button.hasAttribute('data-photo-drop-pending')){
        if(selectedFiles.length<=analyzedFiles)return;
        if(!confirm('取消尚未辨識的照片？已加入清單的食物與已辨識照片不會被刪除。'))return;
        selectedFiles.length=analyzedFiles;q('#msSmartPhoto').value='';drawPhotoQueue();persist();status('已取消剩餘照片；保留成功辨識的食物。可選擇其他照片。');return;
      }
      if(button.hasAttribute('data-photo-analyze')){if(!selectedFiles.length||analyzedFiles>=selectedFiles.length)return;void runLocked(async()=>{
        for(let i=analyzedFiles;i<selectedFiles.length;i++){
          status(`辨識第 ${i+1}/${selectedFiles.length} 張照片…`);const file=selectedFiles[i];
          const payload=await imagePayload(file);if(!live())return;
          const {data,error}=await invokeAI('analyze-food',{...payload,hint:(q('[data-photo-hint]').value+' '+aiTextRule).slice(0,1000)});if(error)throw error;if(!live())return;
          if(!data?.analysis?.items?.length)throw Error('照片未辨識成功，已完成的照片不會重複加入。');
          // Do not mark a picture complete until the corresponding items have been added.
          const blob=new Blob([Uint8Array.from(atob(payload.imageBase64),c=>c.charCodeAt(0))],{type:payload.mimeType});
          addEstimate(q('[data-photo-hint]').value,data.analysis.items);
          covers.complete(file,blob);photoFile=covers.attachment;photoAttached=true;analyzedFiles=i+1;persist();drawPhotoQueue();status(`已完成 ${analyzedFiles}/${selectedFiles.length} 張。`+(data.analysis.note?' '+String(data.analysis.note).slice(0,500):''));
        }
      });return;}
      if(button.hasAttribute('data-save')){
        if(openGap())return;
        void runLocked(async()=>{
        if(!time.value)time.value=timeFormatter.format(new Date());
        if(!time.value||!/^\d{2}:\d{2}$/.test(time.value))throw Error('請填寫用餐時間。');
        if(input.value.trim()&&!confirm('輸入框仍有尚未加入本餐的描述或搜尋文字。本次只會儲存清單中的食物，確定繼續？'))return;
        if(selectedFiles.length>analyzedFiles&&!confirm('仍有未辨識照片。本次只會儲存清單中的食物及選定的封面（如有），確定繼續？'))return;
        const {current:items,lunch,active,flags}=prep.plan(portioned(true));
        if(!items.length)throw Error('請先新增食物。');
        if(items.length>100)throw Error('每餐最多 100 項食物。');
        if(items.some(item=>keys.slice(0,4).some(key=>item[key]==null)))throw Error('請補齊熱量、蛋白質、碳水及脂肪；未知值不可當成 0。可先保留草稿。');
        let path=null;const online=navigator.onLine!==false;
        if(carried||active){
          const batch=[{meal_type:mealType,items}];
          const pending=waitingMeals(mealOutboxJobs(),date);
          if(online){
            if(!await confirmOverlap(date,batch,null,pending))return;
          }else if(!approveOverlap(date,[...meals,...pending],batch))return;
        }
        const packed=lunch.length?{meal_type:'lunch',source:'planned',eaten_at:new Date(shiftDay(date,1)+'T12:00:00+08:00').toISOString(),items:lunch}:null;
        if(active){
          const kcal=foods=>number.format(foods.reduce((s,x)=>s+x.calories,0));
          const shared=portioned(true).filter((x,i)=>flags[i]).map(x=>[x.food_name,x.quantity].filter(Boolean).join(' ')).join('、');
          if(!confirm('確認以下是整鍋份量，尚未分食？\n'+shared+'\n我的這餐 '+kcal(items)+' kcal'+(packed?'\n'+visibleDate(shiftDay(date,1))+' 午餐 '+kcal(lunch)+' kcal · 未吃\n'+lunch.map(x=>[x.food_name,x.quantity].filter(Boolean).join(' ')).join('、'):'')))return;
          if(packed){
            const dest=shiftDay(date,1),pending=waitingMeals(mealOutboxJobs(),dest);
            if(online){
              if(!await confirmOverlap(dest,[packed],null,pending))return;
            }else if(!approveOverlap(dest,pending,[packed]))return;
          }
        }
        const source=photoAttached?'ai_photo':items.some(item=>item.nutrition_source==='ai_estimate')?'ai_text':'manual';
        if(photoAttached&&photoFile){
          if(!online){if(!confirm('目前離線，將同步食物及營養紀錄，但不會保存原始照片。確定繼續？'))return;}
          else{path=`${uid}/${Date.now()}-${crypto.randomUUID()}.${photoFile.type.split('/')[1]}`;const {error}=await db.storage.from('meal-photos').upload(path,photoFile,{contentType:photoFile.type});if(error)throw error;}
        }
        const outgoing=[{meal_type:mealType,source:sourceFor(date,isPlanned?'planned':source),eaten_at:new Date(date+'T'+time.value+':00+08:00').toISOString(),photo_path:path,items}];
        if(packed)outgoing.push(packed);
        try{enqueueMeal(requestId,outgoing);}catch(error){if(path)await db.storage.from('meal-photos').remove([path]).catch(()=>{});throw error;}
        if(active)rememberRatio(uid,prep.snapshot().shares);
        // Clear drafts only after the immutable request is stored successfully.
        try{sessionStorage.removeItem(draftKey);localStorage.removeItem(offlineKey);}catch{}
        closeScanner();dialog.close();showMessage('');
        void flushMealOutbox();
      });}
    });
    q('#msBarcodePhoto').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type)||file.size>18*1024*1024)return status('請選擇 18 MB 以下條碼照片。');barcodePhoto=file;confirmedBarcode=null;q('[data-barcode-photo-panel]').hidden=false;q('[data-barcode-filename]').textContent=file.name;q('[data-barcode-confirm]').hidden=true;q('[data-barcode-ai]').hidden=true;q('[data-barcode-photo-note]').textContent='正在裝置上讀取條碼…';void runLocked(async()=>{let code=null;try{code=await decodeBarcodePhoto(file);}catch{}if(!live())return;if(code)displayBarcode(code);else{q('[data-barcode-photo-note]').textContent='未能在裝置讀取；可自行輸入數字，或主動使用 AI（會傳送照片）。';q('[data-barcode-ai]').hidden=false;}});};
    q('#msSmartPhoto').onchange=event=>{
      const files=[...event.target.files];event.target.value='';
      if(!files.length||saving||busy)return;
      void runLocked(async()=>{
        const all=[...selectedFiles,...files];
        if(all.length>4)throw Error('每餐最多 4 張，請先移除不需要的照片。');
        const checked=await checkPhotoSelection(all,{isCurrent:live});
        if(!live()||checked.status==='stale')return;
        const duplicates=new Set(checked.duplicates);
        const additions=files.filter((_,i)=>!duplicates.has(selectedFiles.length+i));
        selectedFiles.push(...additions);
        persist();
        status((duplicates.size?'已略過 '+duplicates.size+' 張重複照片。':'')+'共 '+selectedFiles.length+' 張，'+(selectedFiles.length-analyzedFiles)+' 張待辨識。');
      });
    };
    q('[data-photo-preview]').onchange=event=>{
      if(!event.target.matches('[data-no-cover]')||busy||saving)return;
      covers.keep(!event.target.checked);photoFile=covers.attachment;drawPhotoQueue();
    };
    q('#msMenuPhoto').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type)||file.size>18*1024*1024)return status('請選擇 18 MB 以下菜單照片；HEIC 需裝置支援轉檔。');menuFile=file;q('[data-menu-file]').textContent=file.name;q('[data-menu-preview]').hidden=false;status('照片已選取，按「辨識菜單」才會使用 AI。');};
    q('#msLabelPhoto').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;void runLocked(async()=>{status('讀取營養標示…');const {data,error}=await invokeAI('read-nutrition-label',await imagePayload(file,true));if(error||!data?.success||!data.item)throw Error(data?.error||'營養標示辨識尚未啟用或無法讀取，請改用手填。');invalidateUndo();const item={...data.item,nutrition_source:'brand_label',confidence:'low'};const basis=String(data.basis||'');const unit=basis==='per_100g'?'g':basis==='per_100ml'?'ml':'份';const count=unit==='份'?1:100;append(item,true,{mode:'count','base-count':String(count),'eat-count':String(count),unit,'package-size':unit==='份'&&Number(data.servings_per_package)>0?String(data.servings_per_package):''});updateBasket();status('請核對標示基準、營養及實際食用量。'+(data.servings_per_package?' 整包 '+data.servings_per_package+' 份。':'')+(data.note?' '+data.note:''));});};
    if(Array.isArray(draft.items))draft.items.forEach((item,i)=>{const legacy=Number(draft.total)>0&&Number(draft.eaten)>0&&(Number(draft.total)!==1||Number(draft.eaten)!==1)?{mode:'share','share-total':String(draft.total),'share-own':String(draft.eaten)}:{};append(item,!item.food_name||keys.slice(0,4).some(k=>item[k]==null),draft.portions?.[i]||legacy);});
    root.querySelectorAll('[data-meal]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.meal===mealType)));
    if(meaningfulDraft&&!draft.hadPhoto)status('已接續草稿，儲存後才會記入飲食。');
    if(draft.hadPhoto)status('已恢復辨識結果；原始照片不會隨草稿恢復。');
    if(initialItems.length){input.value="";add(initialItems);}
    updateBasket();renderResults();drawCombos();drawUsage();drawDiagnostics();drawMealSync();if(comboCloud)void syncCombos();if(offlineDraft)status("此裝置有離線草稿，確認餐點後手動儲存。");personalReady=loadPersonal().catch(()=>{personalLoading=false;personalError='個人食物記憶暫時無法讀取。';renderResults();});
  }

  function openManualSources(type) {
    openView("manual", `<div class="diary-methods">
      <button type="button" data-source="blank">直接填寫</button>
      <button type="button" data-source="catalog">搜尋食物資料庫</button>
      <button type="button" data-source="history">搜尋吃過的食物</button>
      <button type="button" data-source="favorites">常吃食物</button>
      <button type="button" data-source="back" class="diary-link">返回記錄方式</button>
    </div>`);
    const actions = {
      blank: () => openManual(type), catalog: () => openCatalog(type),
      history: () => openFoodHistory(type), favorites: () => openFavorites(type),
      back: () => openMenu(type)
    };
    body.querySelectorAll("[data-source]").forEach(button => {
      button.onclick = actions[button.dataset.source];
    });
  }

  function openCatalog(type) {
    openView("manual", `<form><label>搜尋範圍<select name="catalog">
        <option value="brand">市售包裝食品（Open Food Facts）</option>
        <option value="ingredient">一般食材（USDA）</option>
      </select></label><label>食物名稱或條碼<input name="query" type="search" placeholder="例如：牛奶、燕麥、商品條碼" required></label>
      <button type="submit">搜尋食物</button></form>
      <div data-results role="status"></div><section data-basket hidden></section>`);
    get("diaryDialogTitle").textContent = "搜尋食物資料庫";
    const form = body.querySelector("form");
    const results = body.querySelector("[data-results]");
    const basket = body.querySelector("[data-basket]");
    const portions = [];
    function drawBasket() {
      const total = basket.querySelector("[data-servings]")?.value ?? "1";
      const eaten = basket.querySelector("[data-eaten]")?.value ?? "1";
      const expanded = basket.querySelector("details")?.open;
      basket.hidden = portions.length === 0;
      basket.innerHTML = `<h3>這一餐的食物</h3>${portions.map((item, i) =>
        `<div class="diary-entry"><label>${esc(item.label)}（${esc(item.unit)}）<input data-grams="${i}" type="number" min="0.1" step="any" value="${esc(item.grams)}"></label>
        <button type="button" class="diary-link" aria-label="移除 ${esc(item.label)}" data-remove="${i}">移除</button></div>`
      ).join("")}<details ${expanded ? "open" : ""}><summary>自煮分裝（等份）</summary>
        <label>整鍋共幾份<input data-servings type="number" step="any" min="0.01" value="${esc(total)}"></label>
        <label>這餐吃幾份<input data-eaten type="number" step="any" min="0.01" value="${esc(eaten)}"></label>
      </details><p data-split-status role="status"></p><button type="button" data-review>確認 ${portions.length} 項食材與餐別</button>`;
      updatePreview();
    }
    function selectedPortions() {
      const items = portions.map(({food, grams, kind}) => {
        if (!Number.isFinite(Number(grams)) || Number(grams) < 0.1) throw Error("每項食物請填至少 0.1 g／mL。");
        return kind === "brand" ? brandedPortion(food, Number(grams)) : catalogPortion(food, Number(grams));
      });
      return splitRecipe(items, Number(basket.querySelector("[data-servings]").value), Number(basket.querySelector("[data-eaten]").value));
    }
    function updatePreview() {
      const status = basket.querySelector("[data-split-status]");
      const review = basket.querySelector("[data-review]");
      try {
        const items = selectedPortions();
        const total = (field, unit) => items.some(item => item[field] == null) ? "資料不完整" :
          number.format(items.reduce((sum, item) => sum + item[field], 0)) + " " + unit;
        status.textContent = `我的這一份 · 熱量 ${total("calories", "kcal")} · 蛋白質 ${total("protein_g", "g")}`;
        review.disabled = !items.length;
      } catch (error) {
        status.textContent = error.message;
        review.disabled = true;
      }
    }
    basket.oninput = event => {
      if (event.target.hasAttribute("data-grams")) portions[Number(event.target.dataset.grams)].grams = event.target.value;
      updatePreview();
    };
    basket.onclick = event => {
      const remove = event.target.closest("[data-remove]");
      if (remove) {
        portions.splice(Number(remove.dataset.remove), 1);
        drawBasket();
      } else if (event.target.closest("[data-review]") && portions.length) {
        try {
          openManual(type, selectedPortions());
        } catch (error) {
          basket.querySelector("details").open = true;
          basket.querySelector("[data-split-status]").textContent = error.message;
        }
      }
    };
    const aliases = { 雞蛋:"egg", 蛋:"egg", 雞腿:"chicken thigh", 雞胸:"chicken breast", 白飯:"white rice cooked", 地瓜:"sweet potato", 豆腐:"tofu", 牛奶:"milk", 香蕉:"banana", 花椰菜:"broccoli", 鮭魚:"salmon", 燕麥:"oats", 吐司:"bread", 杏仁:"almonds" };
    let revision = 0;
    form.elements.catalog.onchange = () => {
      revision++;
      results.textContent = "";
      form.elements.query.placeholder = form.elements.catalog.value === "brand"
        ? "例如：牛奶、燕麥、商品條碼" : "例如：雞蛋、豆腐，或輸入英文";
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const query = form.elements.query.value.trim();
      const kind = form.elements.catalog.value;
      if (!query) return;
      if (kind === "brand" && query.length < 2 && !/^\d{8,14}$/.test(query)) {
        results.textContent = "請輸入至少兩個字，或完整商品條碼。";
        return;
      }
      const request = ++revision;
      results.textContent = "搜尋中…";
      try {
        let foods;
        if (kind === "brand") {
          const { data, error } = await catalogDeadline(signal=>db.functions.invoke("search-branded-foods", { body: { query }, signal }));
          if (error) throw Error("商品搜尋暫時無法使用，請確認 search-branded-foods 已部署，或改查一般食材。");
          if (data?.error) throw Error(data.error);
          foods = data?.products || [];
        } else {
          const alias = Object.entries(aliases).find(([name]) => query.includes(name))?.[1];
          const params = new URLSearchParams({ query: alias || query, dataType:"SR Legacy", pageSize:"12", api_key:"DEMO_KEY" });
          ({ foods = [] } = await catalogDeadline(async signal=>{const response=await fetch("https://api.nal.usda.gov/fdc/v1/foods/search?"+params,{referrerPolicy:"no-referrer",signal});if(!response.ok)throw Error(response.status===429?"查詢已達上限，請稍後再試。":"資料庫目前無法連線。");return response.json();}));
        }
        if (!results.isConnected || request !== revision) return;
        if (!foods.length) { results.textContent = "查無結果，可改用其他名稱、條碼，或切換搜尋範圍。"; return; }
        const label = food => kind === "brand" ? [food.brand, food.name].filter(Boolean).join(" · ") : food.description;
        results.innerHTML = `<label>搜尋結果<select data-food>${foods.map((food, i) => `<option value="${i}">${esc(label(food))}</option>`).join("")}</select></label>
          <p data-food-detail class="diary-note"></p><a data-product-link class="diary-link" target="_blank" rel="noopener noreferrer" hidden>查看商品原始資料</a>
          <form><label>食用量（<span data-unit>g</span>，分裝時填整鍋用量）<input name="grams" type="number" value="100" min="0.1" step="any" required></label><button>加入這一餐</button></form>
          ${kind === "brand" ? '<p class="diary-note">商品資料由 <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer">Open Food Facts</a> 提供（ODbL）。數值可能由社群提供，加入前請對照包裝標示。</p>' : '<p class="diary-note">一般食材資料：USDA FoodData Central。請留意熟重、生重及品種差異。</p>'}`;
        const select = results.querySelector("[data-food]");
        const quantity = results.querySelector('[name="grams"]');
        const showDetail = () => {
          const food = foods[Number(select.value)];
          const unit = kind === "brand" ? food.unit : "g";
          results.querySelector("[data-unit]").textContent = unit;
          quantity.value = kind === "brand" && food.servingAmount > 0 ? food.servingAmount : 100;
          const sample = kind === "brand" ? brandedPortion(food, 100) : catalogPortion(food, 100);
          const serving = kind === "brand" && food.servingAmount > 0 ? brandedPortion(food, food.servingAmount) : null;
          results.querySelector("[data-food-detail]").textContent = `每 100 ${unit}：熱量 ${sample.calories ?? "未標示"} kcal · 蛋白質 ${sample.protein_g ?? "未標示"} g${serving ? ` · 每份 ${food.servingAmount} ${unit}：${serving.calories ?? "未標示"} kcal` : ""}${kind === "brand" ? ` · 條碼 ${food.code || "未提供"}` : ""}`;
          const productLink = results.querySelector("[data-product-link]");
          productLink.hidden = kind !== "brand" || !/^\d{8,14}$/.test(food.code || "");
          if (!productLink.hidden) productLink.href = `https://world.openfoodfacts.org/product/${food.code}`;
        };
        select.onchange = showDetail;
        showDetail();
        results.querySelector("form").onsubmit = e => {
          e.preventDefault();
          const food = foods[Number(select.value)];
          const grams = Number(e.currentTarget.elements.grams.value);
          if (!Number.isFinite(grams) || grams <= 0) return;
          portions.push({food, grams, kind, label:label(food), unit:kind === "brand" ? food.unit : "g"});
          drawBasket();
          results.textContent = "已加入，可繼續搜尋或確認餐點。";
          form.elements.query.select();
        };
      } catch (error) {
        if (request === revision && results.isConnected) results.textContent = error.message || "無法查詢，請稍後重試。";
      }
    };
  }

  async function recentMeals(cutoff, limit) {
    const { data, error } = await db.from("meals")
      .select("meal_type,source,eaten_at,notes,meal_items!inner(*)")
      .eq("user_id", uid).neq("source", "planned").lt("eaten_at", cutoff)
      .order("eaten_at", { ascending: false }).order("id", { ascending: false }).limit(limit);
    if (error) throw error;
    return data || [];
  }

  async function openFoodHistory(type) {
    openView("history", '<input type="search" aria-label="食物名稱" placeholder="輸入食物名稱"><div data-results role="status">載入食物紀錄中…</div>');
    const input = body.querySelector("input");
    const results = body.querySelector("[data-results]");
    try {
      const rows = await recentMeals(new Date().toISOString(), 100);
      if (!input.isConnected || !dialog.open) return;
      const items = rows.flatMap(meal => meal.meal_items).filter(item => item.food_name?.trim());
      const draw = () => {
        const query = input.value.trim().normalize("NFKC").toLowerCase();
        const seen = new Set();
        const matches = items.filter(item => {
          const name = item.food_name.normalize("NFKC").toLowerCase();
          const signature = JSON.stringify([name, item.quantity, item.serving_weight_g, ...keys.map(key => item[key])]);
          if (!name.includes(query) || seen.has(signature)) return false;
          seen.add(signature);
          return true;
        }).slice(0, 12);
        results.innerHTML = matches.length ? matches.map((item, index) => {
          const serving = [item.quantity, item.serving_weight_g == null ? "" : item.serving_weight_g + " g"].filter(Boolean).join(" · ");
          const protein = item.protein_g == null ? "" : "蛋白質 " + item.protein_g + " g";
          return `<button type="button" class="diary-entry" data-history="${index}">
            <span>${esc(item.food_name)} <small>${esc(serving || "未記錄份量")}</small></span>
            <span>${item.calories == null ? "未記錄熱量" : esc(item.calories) + " kcal"} <small>${esc(protein)}</small></span>
          </button>`;
        }).join("") : "最近 100 筆餐點中沒有符合的食物。";
        results.onclick = event => {
          const index = event.target.closest("[data-history]")?.dataset.history;
          if (index != null) openManual(type, [matches[Number(index)]]);
        };
      };
      input.oninput = draw;
      draw();
    } catch {
      if (results.isConnected) results.textContent = "無法載入食物紀錄，請關閉後重試。";
    }
  }

  function openManual(type, items = []) {
    openMenu(type,items);
  }

  function openAI(view, type) {
    const date = selected;
    const textMode = view === "text";
    const defaultTime = timeFormatter.format(new Date());
    const field = textMode
      ? '<label>吃了什麼？<textarea name="text" required maxlength="2000" rows="4" placeholder="例如：午餐一碗雞肉飯和一杯無糖茶"></textarea></label>'
      : '<label>餐點照片<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required><small class="diary-note">支援 JPG、PNG、WebP，檔案上限 10 MB。</small></label><div data-photo-preview class="diary-photo-preview" aria-live="polite" hidden></div>';
    openView(view, `<form><label>餐別<select name="meal_type">${options(type || suggestedMealType())}</select></label>
      <label>用餐時間<input name="meal_time" type="time" value="${defaultTime}" required></label>
      ${field}<button type="submit">${textMode ? "解析文字" : "辨識照片"}</button><p data-status role="status"></p></form>`);
    const form = bindForm(async data => {
      formStatus("AI 處理中…");
      if (textMode) {
        const text = String(data.get("text")).trim();
        if (!text) throw Error("請輸入飲食內容。");
        const { data: result, error } = await db.functions.invoke("parse-meal-text", { body: { text, selectedDate: date } });
        if (error) throw error;
        if (!result?.success || !result.items?.length) throw Error(result?.error || "未辨識到食物。");
        openReview(result.items, date, "ai_text", data.get("meal_type"), null, "AI 文字解析：" + text, data.get("meal_time"));
        return;
      }
      const file = data.get("photo");
      if (!file?.size || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw Error("請選擇 JPG、PNG 或 WebP 照片。");
      if (file.size > 10 * 1024 * 1024) throw Error("照片不可超過 10 MB。");
      const imageBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = () => reject(Error("照片讀取失敗。"));
        reader.readAsDataURL(file);
      });
      const { data: result, error } = await db.functions.invoke("analyze-food", { body: { imageBase64, mimeType: file.type } });
      if (error) throw error;
      if (!result?.analysis?.items?.length) throw Error(result?.error || "未辨識到食物。");
      openReview(result.analysis.items, date, "ai_photo", data.get("meal_type"), file, "AI 照片辨識", data.get("meal_time"));
    });
    if (!textMode) {
      const input = form.elements.photo;
      const preview = body.querySelector("[data-photo-preview]");
      input.onchange = () => {
        clearPhotoPreview();
        const file = input.files?.[0];
        preview.hidden = !file;
        if (!file) { preview.replaceChildren(); formStatus(""); return; }
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          preview.textContent = "檔案格式不支援，請選擇 JPG、PNG 或 WebP。";
          formStatus("請改選 JPG、PNG 或 WebP 照片。");
          return;
        }
        photoPreviewUrl = URL.createObjectURL(file);
        const image = document.createElement("img");
        image.src = photoPreviewUrl;
        image.alt = "所選餐點照片預覽";
        const caption = document.createElement("small");
        caption.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`;
        preview.replaceChildren(image, caption);
        if (file.size > 10 * 1024 * 1024) {
          formStatus("照片超過 10 MB，請選較小的照片。");
        } else formStatus("");
      };
    }
  }

  function openReview(items, date, source, type, file, notes, mealTime = timeFormatter.format(new Date())) {
    const originals = items.map(item => ({ ...item, nutrition_source: item.nutrition_source || "ai_estimate", confidence: item.confidence || "medium" }));
    openView("review", `<form><p class="diary-note">請核對食物、份量和營養估算。</p>
      <div data-review-items>${originals.map((item, index) => itemForm(item, index, !type)).join("")}</div>
      <p data-review-summary class="diary-note" aria-live="polite"></p>
      <button type="submit">確認並儲存</button><p data-status role="status"></p></form>`, date);
    const form = body.querySelector("form");
    bindNutritionStatus(form);
    const preview = form.querySelector("[data-review-summary]");
    const updateReviewSummary = () => {
      const rows = [...form.querySelector("[data-review-items]").children];
      const totals = Object.fromEntries(["calories", "protein_g"].map(key => {
        const values = rows.map(row => num(row.querySelector(`[data-n="${key}"]`)?.value));
        return [key, values.some(value => value == null) ? null : values.reduce((sum, value) => sum + value, 0)];
      }));
      const mealTypes = new Set(rows.map(row => type || row.querySelector('[data-n="meal_type"]').value));
      const mealLabel = mealTypes.size === 1 ? types[[...mealTypes][0]] : `共 ${mealTypes.size} 個餐別`;
      preview.textContent = `${date} ${mealTime} · ${mealLabel} · 熱量 ${totals.calories == null ? "資料不完整" : number.format(totals.calories) + " kcal"} · 蛋白質 ${totals.protein_g == null ? "資料不完整" : number.format(totals.protein_g) + " g"}`;
    };
    form.addEventListener("input", updateReviewSummary);
    form.addEventListener("change", updateReviewSummary);
    updateReviewSummary();
    bindForm(async () => {
      const grouped = new Map();
      for (const element of form.querySelector("[data-review-items]").children) {
        const mealType = type || element.querySelector('[data-n="meal_type"]').value;
        if (!grouped.has(mealType)) grouped.set(mealType, []);
        grouped.get(mealType).push(readItem(element, originals[Number(element.dataset.originalIndex)]));
      }
      let path = null;
      if (file) {
        const key = `${uid}/${Date.now()}-${crypto.randomUUID()}.${file.type.split("/")[1]}`;
        const { error } = await db.storage.from("meal-photos").upload(key, file, { contentType: file.type });
        if (error) throw error;
        path = key;
      }
      try {
        await save(db, [...grouped].map(([meal_type, foods]) => ({
          meal_type, source: sourceFor(date, source), eaten_at: new Date(date + "T" + mealTime + ":00+08:00").toISOString(), photo_path: path, notes, items: foods
        })));
      } catch (error) {
        if (path) await db.storage.from("meal-photos").remove([path]).catch(() => {});
        throw error;
      }
      dialog.close();
      refresh("已儲存飲食。");
    });
    const root = form.querySelector("[data-review-items]");
    root.onclick = event => {
      if (event.target.closest(".ms-remove") && root.children.length > 1) event.target.closest(".ms-item").remove();
      updateReviewSummary();
    };
  }

  async function openFavorites(type) {
    openView("favorites", '<p class="diary-note" role="status">載入常吃食物…</p>');
    const view = body.firstElementChild;
    try {
      const { data, error } = await db.from("user_favorite_foods").select("*").eq("user_id", uid).order("updated_at", { ascending: false }).limit(100);
      if (error) throw error;
      if (!dialog.open || body.firstElementChild !== view) return;
      const favorites = data || [];
      body.innerHTML = '<div class="diary-title"><input type="search" aria-label="搜尋常吃食物" placeholder="搜尋名稱或品牌"><button type="button" data-favorite-new>＋ 新增</button></div><div data-favorite-list></div>';
      const list = body.querySelector("[data-favorite-list]");
      function draw(query = "") {
        const filtered = favorites.filter(item => (item.food_name + " " + (item.brand || "")).toLocaleLowerCase().includes(query));
        list.innerHTML = filtered.length ? filtered.map(item => `<div class="diary-entry">
          <span>${esc(item.food_name)} <small>${esc(item.serving_label || "")}</small></span>
          <div><button type="button" class="diary-link" data-use="${esc(item.id)}">帶入</button>
          <button type="button" class="diary-link" data-edit="${esc(item.id)}">編輯</button></div></div>`).join("")
          : '<p class="diary-note">沒有符合的常吃食物。</p>';
      }
      draw();
      body.querySelector("input").oninput = event => draw(event.target.value.trim().toLocaleLowerCase());
      body.querySelector("[data-favorite-new]").onclick = () => openFavoriteEditor(type);
      list.onclick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        const item = favorites.find(entry => entry.id === (button.dataset.use || button.dataset.edit));
        if (!item) return;
        if (button.dataset.use) openManual(type, [{ ...item, quantity: item.serving_label, nutrition_source: "favorite", confidence: "high" }]);
        else openFavoriteEditor(type, item);
      };
    } catch {
      if (dialog.open && body.firstElementChild === view) view.textContent = "無法載入常吃食物，請重試。";
    }
  }

  function openFavoriteEditor(type, item = {}) {
    openView("favoriteEdit", `<form>${favoriteFields(item)}<button type="submit">儲存常吃食物</button>
      ${item.id ? '<button type="button" data-delete-favorite class="diary-link">刪除這項食物</button>' : ""}
      <p data-status role="status"></p></form>`);
    const form = bindForm(async data => {
      const payload = { user_id: uid, food_name: String(data.get("food_name")).trim(),
        brand: String(data.get("brand")).trim() || null, serving_label: String(data.get("serving_label")).trim() || null,
        serving_weight_g: num(data.get("serving_weight_g")), nutrition_source: "manual" };
      if (!payload.food_name) throw Error("請輸入食物名稱。");
      for (const key of keys) payload[key] = num(data.get(key));
      const query = item.id ? db.from("user_favorite_foods").update(payload).eq("id", item.id).eq("user_id", uid)
        : db.from("user_favorite_foods").insert(payload);
      const { error } = await query;
      if (error) throw error;
      await openFavorites(type);
    });
    const remove = form.querySelector("[data-delete-favorite]");
    if (remove) remove.onclick = async () => {
      if (busy || !confirm("刪除這項常吃食物？")) return;
      setBusy(true);
      try {
        const { error } = await db.from("user_favorite_foods").delete().eq("id", item.id).eq("user_id", uid);
        if (error) throw error;
        await openFavorites(type);
      } catch (error) { formStatus(error.message || "刪除失敗。"); }
      finally { setBusy(false); }
    };
  }

  function openEdit(meal) {
    const date = selected, originals = [...(meal.meal_items || [])];
    const time = timeFormatter.format(new Date(meal.eaten_at));
    openView("edit", `<form class="meal-edit">
      <div class="meal-state-bar">
        <div class="meal-switch" role="group" aria-label="餐點狀態">
          <button type="button" data-edit-eaten="yes">✓ 已吃</button><button type="button" data-edit-eaten="no">○ 未吃</button>
        </div>
        <details class="meal-when"><summary><span data-clock></span></summary>
          <div data-edit-dates role="group" aria-label="快速選擇日期"></div>
          <div class="edit-when-fields">
            <label>日期<input type="date" name="meal_date" value="${date}" min="1900-01-01" max="9999-12-31" required></label>
            <label>時間<input name="time" type="time" value="${time}" required></label>
          </div>
          <label>備註（選填）<input name="notes" value="${esc(meal.notes)}"></label>
        </details>
      </div>
      <div data-whole hidden>
        <div><b>整餐一起調</b><small>按每項原份量換算</small></div>
        <div role="group" aria-label="整餐份量">${[[.25,'¼ 份'],[.5,'半份'],[.75,'¾ 份'],[1,'原份']].map(([n,text])=>`<button type="button" data-whole-factor="${n}">${text}</button>`).join('')}</div>
      </div>
      ${addFields(originals,meal.meal_type,true)}
      <div data-edit-footer>
        <button type="button" data-back-portion hidden>↶ 還原整餐調整</button>
        <p data-status role="status"></p>
        <div class="edit-checkout"><div aria-live="polite"><small data-edit-count></small><b data-edit-kcal></b></div>
          <button type="submit">儲存修改</button>
        </div>
        <small data-edit-macros></small>
      </div>
    </form>`,date);
    let read,planned;
    const form = bindForm(async data => {
      const chosenTime = String(data.get("time")),target=String(data.get("meal_date"));
      const previousTime = timeFormatter.format(new Date(meal.eaten_at));
      const eaten_at = target===date && chosenTime === previousTime ? meal.eaten_at : new Date(target + "T" + chosenTime + ":00+08:00").toISOString();
      const items=read();
      const source=editSource(meal,planned(),future(target),eatenSources.get(meal.id),items);
      const payload = { id: meal.id, meal_type: data.get("meal_type"), source,
        eaten_at, photo_path:meal.photo_path||null, notes: data.get("notes")===(meal.notes??"")?meal.notes??null:String(data.get("notes")).trim()||null, items };
      form.inert=true;
      try {
      if((target!==date||payload.meal_type!==meal.meal_type)&&!await confirmOverlap(target,[payload],meal.id))return;
      const { error } = await db.rpc("update_meal_with_items", { p_meal: payload });
      if (error) throw error;
      if(source==='planned'&&meal.source!=='planned')eatenSources.set(meal.id,meal.source);
      showDestination(target,target===date?'已儲存餐點修改':'已移到 '+visibleDate(target)+(future(target)?' · 未吃':''));
      }finally{form.inert=false;}
    });
    read = editItemFields(form, originals, editFoodPicker);
    editPortions(form,originals,['serving_weight_g',...keys]);
    planned=mountMealAdjust(form,{meal,types,date,today:day,visibleDate,dialogDate:get('diaryDialogDate')});
  }

  function showDestination(date,message){
    dialog.close();
    // bindForm releases the save lock before navigation.
    setTimeout(()=>{
      if(!diary.isConnected)return;
      if(date!==selected){void selectDate(date,true);void loadMarkers();}
      else refresh('');
      bin.notice(message);
    },0);
  }

  async function confirmOverlap(date,proposed,exceptId,extra=[]){
    const existing=await mealRows(db.from('meals').select('id,meal_type,meal_items(food_name)')
      .eq('user_id',uid).gte('eaten_at',midnight(date)).lt('eaten_at',midnight(shiftDay(date,1)))
      .order('eaten_at').order('id'));
    if(!diary.isConnected||!dialog.open)return false;
    return approveOverlap(date,[...existing.filter(m=>!exceptId||m.id!==exceptId),...extra],proposed);
  }
  function approveOverlap(date,existing,proposed){
    const matches=repeatOverlap(existing,proposed);
    if(!matches.length)return true;
    const names=matches.slice(0,3).join('、')+(matches.length>3?'等':'');
    return confirm(visibleDate(date)+' 的同一餐別有重複食物（'+names+'）。仍要保留兩筆嗎？');
  }

  function reviewCopy(entries,date,dayContext=null) {
    const today=day();
    if(!dayContext){
      openView("copyReview",'<form class="meal-repeat"></form>',date);
      get('diaryDialogDate').textContent='勾選食物，點份量調整。原餐點會保留。';
    }
    const form=body.querySelector('form');
    const carry=dayContext?.carry?dayContext:null;
    const model=mountRepeat(form,entries,{esc,date,today,tomorrow:shiftDay(today,1),options,dayMode:!!dayContext,carry,
      clock:m=>timeFormatter.format(new Date(m.eaten_at)),
      sourceLabel:m=>dayContext?(m.source==='planned'?'未吃':'已吃'):
        visibleDate(dateFormatter.format(new Date(m.eaten_at))).replaceAll(' ','')+' · '+types[m.meal_type]});
    const ready=dayContext?guardDayCopy(form,entries,model,dayContext,async target=>{
      const rows=carry?.localRows?carry.localRows():await mealRows(
        db.from('meals').select('meal_type,meal_items(food_name)').eq('user_id',uid)
          .gte('eaten_at',midnight(target)).lt('eaten_at',midnight(shiftDay(target,1)))
          .order('eaten_at').order('id'));
      return carry?[...rows,...waitingMeals(mealOutboxJobs(),target)]:rows;
    }):()=>true;
    const panel=dayContext?.host||form;
    let lastPayload,requestId;
    bindForm(async()=>{
      if(!ready())throw Error('請等目的日期核對完成。');
      const dest=model.date(),batch=model.read();
      panel.inert=true;
      try{
        if(carry){
          if(dest!==date||batch.length!==1||batch[0].meal_type!==entries[0].meal_type)throw Error('請重新核對日期與餐別。');
          if(repeatedIndexes(batch[0].items).size&&!confirm('勾選了同名食物，確定是不同份嗎？'))return;
          if(carry.inline){carry.pick(batch[0].items);return;}
        }
        if(!await confirmOverlap(dest,batch,null,carry?waitingMeals(mealOutboxJobs(),dest):[])||!ready())return;
        if(batch.length===1&&batch[0].items.every(i=>keys.slice(0,4).every(k=>i[k]!=null))){
          const payload=JSON.stringify(batch);
          if(lastPayload!==payload){requestId=crypto.randomUUID();lastPayload=payload;}
          const {data,error}=await db.rpc('save_meal_once',{p_owner:uid,p_request_id:requestId,p_meals:batch});
          if(error||!data?.ok)throw Error('儲存未確認，請先查看目的日期的紀錄。');
        }else await save(db,batch);
        const pending=batch.filter(m=>m.source==='planned').length;
        if(carry){
          showDestination(dest,visibleDate(dest)+' 午餐便當已儲存 · '+(pending?'未吃':'已吃'));
          return;
        }
        showDestination(dest,dayContext?'已複製 '+batch.length+' 筆到 '+visibleDate(dest)+(pending?' · '+pending+' 筆未吃':''):
          '已複製到 '+visibleDate(dest)+(batch.length===1?' '+types[batch[0].meal_type]:'')+(pending?' · 未吃':''));
      }finally{panel.inert=false;}
    });
  }

  get("diaryCopyYesterday").onclick = () => {
    if(busy||dialog.open)return;
    openDayCopy({selected,today:day(),shiftDay,locked:()=>busy||!dialog.open,
      open:markup=>{
        openView('copyReview',markup,selected);
        get('diaryDialogTitle').textContent='複製整天';
        get('diaryDialogDate').textContent='選定日 '+visibleDate(selected)+' · 可調整餐點與份量';
        return body.querySelector('.day-copy');
      },
      load:date=>mealRows(db.from('meals').select('meal_type,source,eaten_at,notes,meal_items(*)')
        .eq('user_id',uid).gte('eaten_at',midnight(date)).lt('eaten_at',midnight(shiftDay(date,1)))
        .order('eaten_at').order('id')),
      review:reviewCopy
    });
  };

  get("diaryCopyRecent").onclick = async event => {
    if (busy) return;
    const button = event.currentTarget;
    const date = selected;
    const now = new Date().toISOString();
    const dayEnd = midnight(shiftDay(date, 1));
    busy = true;
    button.disabled = true;
    showMessage("");
    try {
      const [meal] = await recentMeals(dayEnd < now ? dayEnd : now, 1);
      if (!diary.isConnected) return;
      if (!meal) return showMessage("沒有可複製的餐點紀錄。");
      reviewCopy([meal], date);
    } catch (error) { showMessage(error.message || "複製失敗。"); }
    finally { busy = false; button.disabled = false; }
  };

  get("diaryMeals").onclick = async event => {
    const button = event.target.closest("button");
    if (!button || busy) return;
    if (button.hasAttribute("data-retry")) return loadDay();
    if (button.dataset.addType) return openMenu(button.dataset.addType);
    const meal = meals.find(entry => entry.id === button.dataset.id);
    if (!meal) return;
    const actions=button.closest('.diary-entry-menu');
    if(actions){
      actions.open=false;
      actions.querySelector('summary').focus({preventScroll:true});
    }
    if (button.dataset.mealAction === "edit") return openEdit(meal);
    if(button.dataset.mealAction==='toggle-eaten')return toggleMeal(meal,button);
    if (button.dataset.mealAction === "favorite") {
      const items = (meal.meal_items || []).filter(item => item.food_name?.trim());
      if (!items.length) return showMessage("這筆餐點沒有可收藏的食物。");
      busy = true;
      button.disabled = true;
      try {
        const { data: existing, error: lookupError } = await db.from("user_favorite_foods")
          .select("food_name").eq("user_id", uid);
        if (lookupError) throw lookupError;
        const names = new Set((existing || []).map(item => item.food_name.trim().toLocaleLowerCase()));
        const fresh = items.filter(item => !names.has(item.food_name.trim().toLocaleLowerCase()));
        if (!fresh.length) return showMessage("餐點中的食物都已收藏。");
        const payload = fresh.map(item => ({
          user_id: uid, food_name: item.food_name.trim(),
          serving_label: item.quantity || null, serving_weight_g: item.serving_weight_g ?? null,
          nutrition_source: item.nutrition_source || "manual",
          ...Object.fromEntries(keys.map(key => [key, item[key] ?? null]))
        }));
        const { error } = await db.from("user_favorite_foods").insert(payload);
        if (error) throw error;
        showMessage(`已將 ${fresh.length} 項食物加入常吃清單。`);
      } catch (error) {
        showMessage(error.message || "收藏失敗，請稍後重試。");
      } finally {
        busy = false;
        button.disabled = false;
      }
      return;
    }
    if(button.dataset.mealAction==='pack'){
      button.closest('details').open=false;
      const dest=lunchAfter(meal,day());
      const items=priorFoods([meal],dest,'dinner');
      if(!items.length)return showMessage('目前沒有可帶入的晚餐食物。');
      openView('copyReview','',dest);
      const context=carryPanel({dialog,body,source:selected,
        heading:'隔天便當',subtitle:visibleDate(dest)+' 午餐 12:00 · 保留原晚餐'});
      reviewCopy([carryEntry('lunch',dest,items)],dest,context);
      return;
    }
    if (button.dataset.mealAction === "copy") {
      button.closest('details').open=false;
      if(!meal.meal_items?.length)return showMessage('這筆餐點沒有可複製的食物。');
      reviewCopy([meal],selected<day()?day():shiftDay(selected,1));
      return;
    }
    if(button.dataset.mealAction==='delete')return bin.move('archive',meal.id,button);
  };
  get("diarySummary").onclick = event => {
    const button = event.target.closest("[data-fill-meal]");
    if (!button || busy) return;
    const meal = meals.find(entry => entry.id === button.dataset.fillMeal);
    if (meal) openEdit(meal);
  };
  get("diaryAdd").onclick = event => {
    const type=homeQuickMealType(event.currentTarget.dataset.quickMealType);
    delete event.currentTarget.dataset.quickMealType;
    if(!busy&&!dialog.open)openMenu(type);
  };
  get("diaryPrevious").onclick = () => calendarOpen?moveMonth(-1):stepDay(-1);
  get("diaryNext").onclick = () => calendarOpen?moveMonth(1):stepDay(1);
  get("diaryToday").onclick = () => {if(!busy){void selectDate(day(),true);calendarToggle.focus({preventScroll:true});}};
  calendarToggle.onclick = () => {
    calendarOpen=!calendarOpen;
    if(!calendarOpen&&month!==selected.slice(0,7)){
      month=selected.slice(0,7);markers=new Map();markerStatus='讀取月曆中…';void loadMarkers();
    }
    drawCalendar();
  };
  diary.querySelector('.diary-calendar').addEventListener('keydown',event=>{
    if(calendarOpen&&event.key==='Escape'){event.preventDefault();calendarToggle.click();calendarToggle.focus({preventScroll:true});}
  });
  grid.onclick = event => {
    const button = event.target.closest("[data-date]");
    if (!button) return;
    selectDate(button.dataset.date, false);
    if (calendarOpen) grid.querySelector('[data-date="' + selected + '"]')?.focus();
    else calendarToggle.focus();
  };
  grid.onkeydown = event => {
    const button = event.target.closest("[data-date]");
    if (!button || busy) return;
    const date = button.dataset.date;
    const weekday = (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -weekday, End: 6 - weekday };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    selectDate(shiftDay(date, offsets[event.key]));
    grid.querySelector('[data-date="' + selected + '"]')?.focus();
  };
  mountDrafts({uid,diary,dialog,openView,blocked:()=>busy||!diary.isConnected,resume:(date,type)=>{
    if(date!==selected)void selectDate(date,true);
    openMenu(type);
  }});
  get("diaryClose").onclick = () => {
    if(busy)return;
    const back=body.querySelector('[data-carry-back]');
    if(back)back.click();else dialog.close();
  };
  dialog.oncancel = event => {
    const back=body.querySelector('[data-carry-back]');
    if(busy||back)event.preventDefault();
    if(back&&!busy)back.click();
  };
  dialog.onclose = () => {
    if(dialog.open)return;
    clearPhotoPreview();body.replaceChildren();
    if(resumeWhenClosed){
      resumeWhenClosed=false;
      void updateCloud(true);
    }
  };
  const scrollGuard=createDiaryScrollGuard({overview:diary.querySelector('.diary-overview'),isCurrent:()=>diary.isConnected});
  function stepDay(offset){
    if(![-1,1].includes(offset)||busy||dialog.open||diary.querySelector('#diaryCopy:not([hidden])'))return;
    return scrollGuard.run(()=>selectDate(shiftDay(selected,offset)));
  }
  const disposeSwipe=installHomeSwipe({root:diary,isHome:()=>diary.isConnected&&!busy&&!dialog.open,changeDay:stepDay});
  const detachObserver=new MutationObserver(()=>{if(!diary.isConnected){scrollGuard.cancel();disposeSwipe();
    for(const [target,name] of events)target.removeEventListener(name,retryMealSyncOnReturn);
    detachObserver.disconnect();}});
  detachObserver.observe(document.getElementById('app')||document.body,{childList:true,subtree:true});
  drawCalendar();
  void loadDay();
  void loadMarkers();
}
