import {toneReason} from './diary-tools.mjs';
import {mountHomeMonth} from './home-month.mjs';
import {nutritionValueKnown,missingCore} from './nutrition-review.mjs';
import {missingMeals} from './meal-flow.mjs';
import {homeQuickMealType,canOpenHomeMeal} from "./home-quick-route.mjs";
import {accountEnvironment,memberSocialLoginAllowed,readMemberSocialSettings,pendingIdentityForUser} from "./account-environment.mjs";
import {mountIdentityLinks} from "./identity-links.mjs";
import {webOAuthDestination,webOAuthError} from "./web-oauth.mjs";
import "./identity-links.css";
import {summarizeDailyMap} from "./activity-dedupe.js";
import {dayStrip,healthPanel,refreshSyncStamp,activityStatus} from './journey-review.mjs';
import {mealDrafts} from './meal-drafts.mjs';
import { installHomeSwipe } from "./home-swipe.js";
import {mountDailyQuickActions,openMealGroupAfterRender} from "./daily-quick-actions.js";
import "./activity-compact.css";
import "./coach-deficit.css";
import { mountCoachDeficit } from "./coach-deficit.js";

import { renderWeightInsights, renderReportInsights } from "./insights.js";
import "./insights.css";
import "./journey-next.css";
import { renderCoachGuidance, loadNutritionTrend, summarizeCoachWeights } from "./journey-next.js";
import "./analytics.css";
import { createClient } from "@supabase/supabase-js";
import { calculateNutrition, renderNutritionBasis, selectGoalStage } from "./nutrition.js";
import "./meal-suite.css";
import "./diary-quick-actions.css";
import "./diary-nutrition-charts.css";
// MSJ V4.3 single entry — meal-suite owns all new meal records.
import "./smart-meal.css";
import "./style.css";
import "./ui-phase2.css";
import "./ui-phase3.css";
import "./ui-shortcut-sync.css";
import "./home-activity.css";
import "./home-overview-clean.css";
import { mountHomeDeficit } from "./deficit-insights.js";
import "./trend-charts.css";
import "./daily-quick-actions.css";
import "./design-system-v45.css";
import "./coach-goals-v71.css";
import "./ai-operations.css";
import "./membership.css";
import "./privacy.css";
import "./native-preview.css";
import { createConsentGuard, mountConsentControl } from "./ai-consent.mjs";
import { isNativeIOS } from "./runtime-platform.mjs";
import { setupInstallGuide, mountInstallGuide } from "./install-guide.mjs";
import "./install-guide.css";
import { renderSetupGuide, mountReleaseInfo } from "./release-guide.mjs";
import "./release-guide.css";
import "./journey-ui.css";
import {mountHomeLayout} from "./home-layout.mjs";
import "./home-layout.css";
import {dayCaption} from "./date-toolbar.mjs";
import { trendLineChart, goalProgress, mountWeightTrends, weekSummary } from "./trend-charts.js";

if (!isNativeIOS()) setupInstallGuide();

async function consentQuery(build) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try { return await build(controller.signal); } finally { clearTimeout(timer); }
}
const msjConsent = createConsentGuard({
  projectUrl: import.meta.env.VITE_SUPABASE_URL,
  getUid: () => currentUser?.id,
  getSessionId: () => authSessionId,
  recordConsent: async ({uid, sid}, accepted, version) => {
    const { data, error } = await consentQuery(signal => supabase.rpc('msj_ai_consent_record', {p_expected_uid: uid, p_expected_session: sid, p_disclosure_version: version, p_accepted: accepted}).abortSignal(signal));
    if (error) throw Error('Consent not confirmed');
    return data;
  },
  verifyConsent: async ({uid, sid}, version) => {
    const { data, error } = await consentQuery(signal => supabase.from('msj_ai_consents').select('accepted').eq('user_id',uid).eq('session_id',sid).eq('disclosure_version',version).abortSignal(signal).maybeSingle());
    if (error) throw Error('Consent not confirmed');
    return data?.accepted === true;
  }
});
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { global: { fetch: msjConsent.fetch } }
);

const app = document.querySelector("#app");
let shortcutRefreshPending = false;
function refreshAfterShortcutReturn() {
  if (!window.__msjAwaitingShortcutReturn || shortcutRefreshPending || document.visibilityState === "hidden") return;
  window.__msjAwaitingShortcutReturn = false;
  shortcutRefreshPending = true;
  // The shortcut uploads independently; allow the user to refresh again if it is still running.
  Promise.resolve().then(() => showApp()).catch(console.error).finally(() => { shortcutRefreshPending = false; });
}
document.addEventListener("visibilitychange", refreshAfterShortcutReturn);
window.addEventListener("focus", refreshAfterShortcutReturn);

function selectChartPoint(node) {
  const graph=node.closest('.msj-trend-graph');
  const label=graph?.querySelector('.msj-trend-selected');
  if(!label)return;
  graph.querySelectorAll('[data-chart-point]').forEach(p=>p.setAttribute('aria-pressed',String(p===node)));
  label.textContent=node.getAttribute('data-chart-point')||'';
  const points=graph.querySelectorAll('[data-chart-point]');
  for(const b of graph.querySelectorAll('[data-step]'))b.disabled=node===points[b.dataset.step==='1'?points.length-1:0];
}
// Mobile browsers can retarget a tap to an adjacent narrow SVG button.
// Resolve the original coordinates, but wait for a click to exclude scrolling.
let chartTap = null;
document.addEventListener('pointerdown', event => {
  chartTap = null;
  if (event.pointerType !== 'touch' || !event.target.closest?.('.msj-trend-graph')) return;
  chartTap = document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-chart-point]');
}, {passive:true});
document.addEventListener('pointercancel', () => { chartTap = null; });
document.addEventListener('click',event=>{
  const node=event.target.closest?.('[data-chart-point]');
  const tap=chartTap;
  chartTap=null;
  if(node)selectChartPoint(event.detail && tap && tap.ownerSVGElement===node.ownerSVGElement ? tap : node);
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Enter'&&event.key!==' ')return;
  const node=event.target.closest?.('[data-chart-point]');
  if(node){event.preventDefault();selectChartPoint(node);}
});

// Bound initial reads and render preparation without clearing credentials or drafts.
// Late responses cannot commit a stale snapshot after the guarded await rejects.
function startupDeadline(promise, ms, message) {
  let timer;
  return Promise.race([Promise.resolve(promise), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  })]).finally(() => clearTimeout(timer));
}
function readSavedTab() {
  try { return localStorage.getItem("msj-current-tab"); } catch { return null; }
}
function saveCurrentTab(tab) {
  try { localStorage.setItem("msj-current-tab", tab); } catch { /* storage unavailable; retain in-memory tab */ }
}

let currentUser = null;
let appRenderGeneration = 0;
let diaryWarmed = false;
function prepareDiary() {
  if (diaryWarmed || navigator.onLine === false || navigator.connection?.saveData) return;
  diaryWarmed = true;
  const warm = () => {
    if (!currentUser || navigator.onLine === false) {diaryWarmed = false; return;}
    // Only fetch app code, never meals or user data, while Home is idle.
    void loadPageModules("meals").catch(() => {diaryWarmed = false;});
  };
  if (window.requestIdleCallback) window.requestIdleCallback(warm, {timeout:2000});
  else setTimeout(warm, 600);
}
// Keep CSS order unchanged. Vite creates separate JS chunks for features that
// are not needed for the initial Home view. Concurrent visits share imports.
function loadPageModules(tab) {
  if (tab === "meals") return Promise.all([
    import("./meal-suite.js"), import("./diary-quick-actions.js"), import("./diary-nutrition-charts.js")
  ]).then(([meal, quick, charts]) => ({ ...meal, ...quick, ...charts }));
  if (["weight", "activity", "reports", "coach"].includes(tab)) return import("./analytics.js");
  if (tab === "settings") return Promise.all([
    import("./ai-operations.mjs"), import("./membership.mjs"), import("./privacy.mjs"), import("./native-status.mjs")
  ]).then(([ops, membership, privacy, native]) => ({ ...ops, ...membership, ...privacy, ...native }));
  return Promise.resolve({});
}
let settingsReturnTab = "home";
let passwordRecovery = false;
const appTabs = ["home", "meals", "activity", "weight", "reports", "coach", "settings"];
const savedTab = readSavedTab();
let currentTab = appTabs.includes(savedTab) ? savedTab : "home";
let diarySelection = null;
let mealDeepLink = null;
let activityDeepLink = null;
let weightDeepLink = null;
let coachDeepLinkDate = null;
let overviewDate = null;
let profile = null;
let stages = [];
let latestWeight = null;
let pendingFoodPhoto = null;
let pendingFoodMimeType = "image/jpeg";
let pendingFoodAnalysis = null;
let pendingHealthImport = null;

// One date-switch path for arrow buttons and the whole-screen swipe gesture.
// A re-render can replace almost the entire page; preserve the vertical reading
// position without restoring it over a user's subsequent manual scroll.
function changeHomeDay(offset, options={}) {
  const overview=app.querySelector("#overview-page");
  const selected=overviewDate ?? overview?.dataset.date;
  if(currentTab!=="home"||!overview||!Number.isInteger(offset)||!offset||!/^\d{4}-\d{2}-\d{2}$/.test(selected||""))return;
  selectHomeDay(shiftHomeDate(selected,offset),options);
}
function selectHomeDay(next,{preserveScroll=true,keepHealth=false,refreshHealth=false}={}) {
  const overview=app.querySelector("#overview-page");
  if(currentTab!=="home"||!overview||!/^\d{4}-\d{2}-\d{2}$/.test(next||""))return;
  overviewDate=next===homeDate.format(new Date())?null:next;
  const keepOpen=(keepHealth||overview.dataset.date===next)&&overview.querySelector('.journey-sync')?.open;
  const priorHealth=overview.querySelector('.journey-sync>div')?.textContent;
  const oldY=window.scrollY;
  const display=overview.querySelector(".overview-date time");
  if(display){display.dateTime=next;display.textContent=dayCaption(next,homeDate.format(new Date()));}
  overview.dataset.date=next;
  const dashboard=overview.querySelector(".home-dashboard");
  if(dashboard){dashboard.inert=true;dashboard.classList.add("msj-day-pending");}
  const status=overview.querySelector("#msjHomeDateStatus");
  if(status)status.textContent=`正在讀取 ${next.slice(5).replace("-","/")} 的紀錄…`;
  let userMoved=false;
  const cancel=()=>{userMoved=true;};
  document.addEventListener("touchstart",cancel,{capture:true,passive:true});
  document.addEventListener("wheel",cancel,{capture:true,passive:true});
  const expectedGeneration=appRenderGeneration+1;
  void (async()=>{
    try{
      await showApp();
      if(refreshHealth&&currentTab==='home'&&appRenderGeneration===expectedGeneration){
        const panel=app.querySelector('.journey-sync');
        if(panel&&panel.dataset.state!=='error'){
          const result=document.createElement('small');
          result.className='health-read-result';result.setAttribute('role','status');
          result.textContent=priorHealth===panel.querySelector(':scope > div')?.textContent?
            '已讀取雲端 · 當日數值未變':'已讀取雲端 · 當日數值有更新';
          panel.querySelector('summary').append(result);
        }
      }
      if(keepOpen&&currentTab==='home'&&appRenderGeneration===expectedGeneration){
        const panel=app.querySelector('.journey-sync');if(panel)panel.open=true;
      }
      if(!preserveScroll||oldY<=1||userMoved||currentTab!=="home"||appRenderGeneration!==expectedGeneration)return;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(!userMoved&&currentTab==="home"&&appRenderGeneration===expectedGeneration)window.scrollTo({left:window.scrollX,top:oldY,behavior:"instant"});
    }catch(error){console.error("首頁換日失敗",error);if(status?.isConnected&&appRenderGeneration===expectedGeneration)status.textContent="日期載入失敗，請重新選擇日期。";}
    finally{document.removeEventListener("touchstart",cancel,true);document.removeEventListener("wheel",cancel,true);}
  })();
}

// Bind once: an attached listener on #overview-page misses cards outside the
// picker and prevents swipes that begin on full-card navigation overlays.
installHomeSwipe({
  root: app,
  isHome: () => currentTab === "home" && Boolean(app.querySelector("#overview-page")),
  changeDay: offset => changeHomeDay(offset, {preserveScroll:true})
});

const today = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000)
    .toISOString().slice(0, 10);
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char])
  );
}

function showMessage(message) {
  alert(message);
}

function coachJumpBar() {
  const links = [
    ["deficit","熱量赤字","M3 20h18M6 16v-5m6 5V4m6 12V8"],
    ["review","近期回顧","M4 10a8.5 8.5 0 1 1 2 8M4 5v5h5m3-3v6l3 2"],
    ["ai","AI 建議","M12 3l2.1 6.9L21 12l-6.9 2.1L12 21l-2.1-6.9L3 12l6.9-2.1z"]
  ];
  return `<div role="navigation" class="coach-jumps" aria-label="跳至 Coach 分析" aria-busy="true">${links.map(([key,label,path]) =>
    `<button type="button" data-coach-jump="${key}" disabled><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>${label}</button>`
  ).join("")}</div>`;
}

function bindCoachJumps(openDeficit) {
  const bar = app.querySelector(".coach-jumps");
  if (!bar) return;
  const targets = {deficit:".coach-deficit", review:".msj-coach-additional", ai:".coach-ai"};
  bar.removeAttribute("aria-busy");
  for (const button of bar.querySelectorAll("[data-coach-jump]")) {
    const key = button.dataset.coachJump;
    const panel = app.querySelector("#anCoach " + targets[key]);
    if (!panel) {button.hidden = true; continue;}
    button.disabled = false;
    button.onclick = () => {
      if (key === "review") panel.open = true;
      const heading = panel.querySelector("summary,h3") || panel;
      if (heading.tagName !== "SUMMARY") heading.tabIndex = -1;
      heading.focus({preventScroll:true});
      panel.scrollIntoView({block:"start"});
    };
    // Respect any scrolling or edits made while the selected week was loading.
    if (openDeficit && key === "deficit" && window.scrollY < 2 && document.activeElement === document.body &&
        !app.querySelector("#coachStagePanel[open], #coachGoalEditor[open], #coachGoalPreview details[open]")) button.click();
  }
}

function renderCoachNutritionPreview(goal) {
  return `<section class="card settings-goal-preview" id="coachGoalPreview">
    <div class="settings-goal-heading"><h2>每日營養目標</h2>
      ${goal.ready ? `<span class="nutrition-goal-tag">${goal.manual ? "手動設定" : goal.intakeBasis === "bmr" ? "依 BMR 估算" : goal.intakeBasis === "gain" ? "增肌估算" : "依 TDEE 估算"}</span>` : ""}</div>
    ${goal.ready ? `<div class="settings-goal-stats">
      <div><span>每日熱量</span><b>${goal.calorieTarget.toLocaleString("zh-TW")} kcal</b></div>
      <div><span>蛋白質</span><b>${goal.protein} g</b></div>
      <div><span>碳水</span><b>${goal.carbs} g</b></div>
      <div><span>脂肪</span><b>${goal.fat} g</b></div>
    </div>
    <p class="muted">${goal.targetDate ? `${escapeHTML(goal.stageName || "目前階段")} · ${goal.targetWeight} kg · ${escapeHTML(goal.targetDate)}，剩 ${goal.daysRemaining} 天` : "目前沒有進行中的階段。"}</p>
    ${goal.manual ? '<p class="muted">清空「自訂熱量」並儲存，即可恢復自動估算。</p>' : ""}
    <details class="settings-goal-details"><summary>查看計算依據與提醒</summary>${renderNutritionBasis(goal)}${goal.warnings.map(warning => `<p class="muted" role="status">${escapeHTML(warning)}</p>`).join("")}</details>`
    : `<p class="muted">${escapeHTML(goal.reason || `補齊${goal.missing.map(escapeHTML).join("、")}後即可預覽目標。`)}</p>`}
  </section>`;
}

async function loadProfile(uid) {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", uid)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function loadStages(uid) {
  const { data, error } = await supabase
    .from("goal_stages")
    .select("*")
    .eq("user_id", uid)
    .order("sort_order", { ascending: true })
    .order("target_date", { ascending: true });

  if (error) throw error;
  return data || [];
}

function appleAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1] ?? "";
}

function parseAppleDate(value) {
  const normalized = String(value || "").replace(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/,
    "$1T$2$3:$4"
  );
  const parsed = new Date(normalized);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function appleWorkoutName(value) {
  const names = {
    Running: "跑步", Walking: "步行", Hiking: "健行", Cycling: "騎自行車",
    TraditionalStrengthTraining: "重量訓練", FunctionalStrengthTraining: "肌力訓練",
    Yoga: "瑜伽", Swimming: "游泳", Dance: "舞蹈", Elliptical: "橢圓機",
    Rowing: "划船機", Pilates: "皮拉提斯", Tennis: "網球",
    StairClimbing: "爬樓梯", CoreTraining: "核心訓練", MindAndBody: "身心運動"
  };
  const key = String(value || "").replace(/^HKWorkoutActivityType/, "");
  return names[key] || (key ? `Apple 健康運動（${key}）` : "Apple 健康運動");
}

async function parseAppleHealthXml(file, fromDate, toDate, onProgress = () => {}) {
  if (typeof file.stream !== "function") throw new Error("目前瀏覽器無法串流讀取 XML，請改用最新版 Safari。");
  const weights = new Map();
  const workouts = new Map();
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let loaded = 0;
  let chunks = 0;

  const keepRecord = startDate => {
    const localDay = String(startDate || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(localDay) && localDay >= fromDate && localDay <= toDate;
  };

  const handleTag = tag => {
    if (tag.startsWith("<Record")) {
      if (appleAttribute(tag, "type") !== "HKQuantityTypeIdentifierBodyMass") return;
      const startDate = appleAttribute(tag, "startDate");
      if (!keepRecord(startDate)) return;
      const date = parseAppleDate(startDate);
      const rawWeight = Number(appleAttribute(tag, "value"));
      const unit = appleAttribute(tag, "unit").toLowerCase();
      if (!date || !Number.isFinite(rawWeight) || rawWeight <= 0) return;
      const weightKg = unit === "lb" || unit === "lbs" ? rawWeight * 0.45359237
        : unit === "g" ? rawWeight / 1000 : rawWeight;
      if (weightKg < 25 || weightKg > 300) return;
      const record = { weight_kg: Math.round(weightKg * 100) / 100, logged_at: date.toISOString() };
      weights.set(`${record.logged_at}|${record.weight_kg.toFixed(2)}`, record);
      return;
    }

    if (!tag.startsWith("<Workout")) return;
    const startDate = appleAttribute(tag, "startDate");
    if (!keepRecord(startDate)) return;
    const date = parseAppleDate(startDate);
    const rawDuration = Number(appleAttribute(tag, "duration"));
    if (!date || !Number.isFinite(rawDuration) || rawDuration <= 0) return;
    const durationUnit = appleAttribute(tag, "durationUnit").toLowerCase();
    const durationMinutes = durationUnit.startsWith("sec") || durationUnit === "s" ? rawDuration / 60
      : durationUnit.startsWith("hour") || durationUnit === "h" ? rawDuration * 60
      : rawDuration;
    if (durationMinutes <= 0 || durationMinutes > 1440) return;
    const rawCalories = Number(appleAttribute(tag, "totalEnergyBurned"));
    const energyUnit = appleAttribute(tag, "totalEnergyBurnedUnit").toLowerCase();
    const calories = Number.isFinite(rawCalories) && rawCalories >= 0
      ? Math.round(energyUnit === "kj" ? rawCalories / 4.184 : rawCalories) : null;
    const record = {
      activity_type: appleWorkoutName(appleAttribute(tag, "workoutActivityType")),
      duration_minutes: Math.round(durationMinutes),
      calories_burned: calories,
      steps: null,
      logged_at: date.toISOString()
    };
    const key = `${record.logged_at}|${record.activity_type}|${record.duration_minutes}|${record.calories_burned ?? ""}`;
    workouts.set(key, record);
  };

  const processBuffer = () => {
    const pattern = /<(?:Record|Workout)\b[^>]*>/g;
    let match;
    let consumed = 0;
    while ((match = pattern.exec(buffer))) {
      handleTag(match[0]);
      consumed = pattern.lastIndex;
    }
    const remainder = buffer.slice(consumed);
    const lastTagStart = remainder.lastIndexOf("<");
    buffer = lastTagStart >= 0 ? remainder.slice(lastTagStart) : "";
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      loaded += value.byteLength;
      chunks += 1;
      buffer += decoder.decode(value, { stream: true });
      processBuffer();
      if (chunks % 24 === 0) {
        onProgress(file.size ? Math.min(99, Math.floor(loaded / file.size * 100)) : 0);
        await new Promise(resolve => window.setTimeout(resolve, 0));
      }
    }
    buffer += decoder.decode();
    processBuffer();
  } finally {
    reader.releaseLock();
  }
  onProgress(100);
  return { weights: [...weights.values()], workouts: [...workouts.values()] };
}

async function loadAppleImportedRows(table, columns) {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from(table).select(columns)
      .eq("user_id", currentUser.id).ilike("notes", "Apple Health 匯入%")
      .order("id").range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < pageSize) return rows;
  }
}

async function loadLatestWeight(uid) {
  const { data, error } = await supabase
    .from("weight_logs")
    .select("weight_kg, logged_at")
    .eq("user_id", uid)
    .gt("weight_kg", 0)
    .lt("logged_at", shiftHomeDate(homeDate.format(new Date()), 1) + "T00:00:00+08:00")
    .order("logged_at", { ascending: false })
    .limit(1);

  if (error) throw error;
  return data?.[0] || null;
}

async function getRows(table, dateColumn) {
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .eq("user_id", currentUser.id)
    .order(dateColumn, { ascending: false })
    .limit(30);

  if (error) throw error;
  return data || [];
}

function showLogin() {
  app.innerHTML = `
    <div class="login-page">
      <div class="login-brand msj-mascot-brand" aria-hidden="true"><img src="/diet-mascot.svg" alt="" width="108" height="80"></div>
      <h1>My Diet</h1>

      <div class="social-login" aria-label="快速登入">
        <button type="button" class="social-button" data-provider="google">
          <span class="google-mark" aria-hidden="true">G</span><span>使用 Google 繼續</span>
        </button>
        <button type="button" class="social-button apple-button" data-provider="apple">
          <span class="apple-mark" aria-hidden="true">●</span><span>使用 Apple 繼續</span>
        </button>
      </div>

      <div class="login-divider"><span>或使用 Email</span></div>

      <form id="loginForm">
        <label>Email
        <input name="email" type="email"
          placeholder="name@example.com" autocomplete="email" required></label>
        <label>密碼
        <input name="password" type="password"
          placeholder="至少 6 個字元" autocomplete="current-password" required minlength="6"></label>
        <button type="submit" id="emailLogin">登入</button>
        <button type="button" id="signup">建立 Email 帳號</button>
        <button type="button" id="forgotPassword" class="text-button">忘記密碼？</button>
      </form>
      <p id="message" class="login-message" role="status" aria-live="polite"></p>
      ${isNativeIOS()?"":'<a class="msj-product-link" href="/product.html">了解 My Diet 與使用方式</a>'}
      <p class="login-terms">登入用於管理個人紀錄；AI 資料傳輸另行確認。正式服務條款與隱私政策尚待公告。</p>
    </div>
  `;

  mountInstallGuide(app.querySelector(".login-page"), {native:isNativeIOS()});
  const providerButtons = [...document.querySelectorAll("[data-provider]")];
  const loginPage = app.querySelector(".login-page");
  let authBusy = false;
  function beginLoginAction(button) {
    if (authBusy || !loginPage.isConnected || button.disabled) return null;
    authBusy = true;
    const enabled = [...loginPage.querySelectorAll("#loginForm button, [data-provider]")].filter(el=>!el.disabled);
    enabled.forEach(el=>el.disabled=true);
    return () => { authBusy=false; if(loginPage.isConnected) enabled.forEach(el=>el.disabled=false); };
  }
  if (isNativeIOS()) {
    // Native preview has no registered OAuth / password-recovery deep link yet.
    providerButtons.forEach(button => { button.disabled = true; });
    for (const selector of ["#signup", "#forgotPassword"]) document.querySelector(selector).disabled = true;
    document.querySelector("#message").textContent = "iOS 測試版目前僅支援既有 Email 帳號登入。註冊、重設密碼與社群登入請先使用網頁版。";
  }
  providerButtons.forEach(button => {
    button.onclick = async () => {
      const finish=beginLoginAction(button); if(!finish)return;
      const message = document.querySelector("#message");
      providerButtons.forEach(item => { item.disabled = true; });
      message.textContent = "正在開啟登入頁面…";
      try {
        if(accountEnvironment(import.meta.env.VITE_SUPABASE_URL)==="production"){
          const settings=await readMemberSocialSettings(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY);
          if(!loginPage.isConnected||!memberSocialLoginAllowed({projectUrl:import.meta.env.VITE_SUPABASE_URL,origin:location.origin,native:isNativeIOS(),provider:button.dataset.provider,releaseEnabled:import.meta.env.VITE_MSJ_MEMBER_SOCIAL_LOGIN==="YES",settings})){if(loginPage.isConnected)message.textContent="請先使用原本 Email 登入，再連動社群帳號。";finish();return;}
        }
        const redirectTo=location.origin+location.pathname;
        const { data,error } = await supabase.auth.signInWithOAuth({provider:button.dataset.provider,options:{redirectTo,skipBrowserRedirect:true}});
        if(error)throw error;
        if(!loginPage.isConnected){finish();return;}
        const url=webOAuthDestination(data?.url,import.meta.env.VITE_SUPABASE_URL,button.dataset.provider,redirectTo);
        const onReturn=event=>{if(!event.persisted)return;window.removeEventListener("pageshow",onReturn);finish();if(loginPage.isConnected)message.textContent="已返回登入頁面，可再次登入。";};
        window.addEventListener("pageshow",onReturn);
        location.assign(url);
      } catch (error) {
        if(loginPage.isConnected)message.textContent="社群登入未完成，請改用 Email 或稍後重試。";
        finish();
      }
    };
  });

  if(!isNativeIOS()&&accountEnvironment(import.meta.env.VITE_SUPABASE_URL)==="production"){
    providerButtons.forEach(button=>button.disabled=true);
    loginPage.querySelector("#message").textContent="請先使用原本 Email 登入，再至設定連動 Google 或 Apple。";
    if(import.meta.env.VITE_MSJ_MEMBER_SOCIAL_LOGIN==="YES")void readMemberSocialSettings(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY).then(settings=>{if(!loginPage.isConnected||authBusy)return;for(const button of providerButtons)button.disabled=!memberSocialLoginAllowed({projectUrl:import.meta.env.VITE_SUPABASE_URL,origin:location.origin,provider:button.dataset.provider,releaseEnabled:true,settings});if(providerButtons.some(b=>!b.disabled))loginPage.querySelector("#message").textContent="已連動會員可使用社群登入。";});
  }
  if(!isNativeIOS()){const failed=webOAuthError(location.href);if(failed){loginPage.querySelector("#message").textContent=failed.message;try{history.replaceState(history.state,"",failed.cleanUrl);}catch{}}}
  document.querySelector("#loginForm").onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.target);
    const submit = document.querySelector("#emailLogin");
    const finish=beginLoginAction(submit); if(!finish)return;
    submit.textContent = "登入中…";

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(form.get("email")??"").trim(),
        password: form.get("password")
      });
      if (error) throw error;
      await refresh();
    } catch (error) {
      const message = document.querySelector("#message");
      if (message && submit.isConnected) message.textContent = error.message || "登入失敗，請檢查網路後重試。";
      submit.textContent = "登入";
    } finally { finish(); }
  };

  document.querySelector("#signup").onclick = async () => {
    const loginForm = document.querySelector("#loginForm");
    if (!loginForm.reportValidity()) return;
    const form = new FormData(loginForm);
    const button = document.querySelector("#signup");
    const message = document.querySelector("#message");
    const finish=beginLoginAction(button); if(!finish)return;
    message.textContent = "正在建立帳號…";
    try {
      const { error } = await supabase.auth.signUp({
        email: form.get("email"),
        password: form.get("password")
      });
      if (error) throw error;
      message.textContent = "請到 Email 收取驗證信。";
    } catch (error) {
      message.textContent = error.message || "建立帳號失敗，請稍後重試。";
    } finally {
      finish();
    }
  };

  document.querySelector("#forgotPassword").onclick = async () => {
    const emailInput = document.querySelector('#loginForm [name="email"]');
    const email = emailInput.value.trim();
    const message = document.querySelector("#message");
    if (!email) return message.textContent = "請先輸入 Email，再點選忘記密碼。";
    if (!emailInput.reportValidity()) return;
    const button = document.querySelector("#forgotPassword");
    const finish=beginLoginAction(button); if(!finish)return;
    message.textContent = "正在寄送重設信…";
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}${window.location.pathname}`
      });
      if (error) throw error;
      message.textContent = "若該 Email 可重設密碼，將收到重設信，請查看信箱及垃圾郵件。";
    } catch (error) {
      message.textContent = `無法寄送：${error.message || "請稍後重試。"}`;
    } finally {
      finish();
    }
  };
}

const homeStyles = `<style>
  .home-dashboard { color:#493d3a; font-variant-numeric:tabular-nums; }
  .home-dashboard .card { padding:16px 18px; margin:0 0 12px; border-radius:22px; }
  .home-dashboard h2 { color:#493d3a; font-size:18px; letter-spacing:.015em; margin:0; }
  .home-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
  .home-row-actions { display:flex; align-items:center; gap:7px; }
  .home-refresh { min-height:36px; padding:7px 10px; border:1px solid #e5dbe1; border-radius:11px; color:#654b60; background:#fff; font:inherit; font-size:12px; font-weight:700; }
  .home-refresh:disabled { opacity:.6; }
  .home-note { color:#766762; font-size:13px; line-height:1.45; }
  .home-energy { align-items:flex-end; margin:13px 0 9px; }
  .home-energy-side { text-align:right; }
  .home-energy-side b { display:block; margin-top:4px; font-size:15px; }
  .home-number { color:#755751; font-size:38px; font-weight:750; letter-spacing:-.045em; line-height:1.12; }
  .home-number small { font-size:14px; letter-spacing:0; color:#766762; font-weight:600; }
  .home-meter { height:8px; background:#f1ebe8; border-radius:20px; overflow:hidden; }
  .home-meter span { display:block; height:100%; background:#b88691; border-radius:inherit; }
  .calorie-meter { position:relative; }
  .calorie-meter .home-meter { display:flex; height:10px; }
  .calorie-meter .home-meter span { flex:none; border-radius:0; }
  .calorie-meter .home-meter .calorie-overflow {
    background:repeating-linear-gradient(135deg, #815461 0 4px, #a06c7b 4px 8px);
  }
  .calorie-meter-tick {
    position:absolute; top:-2px; height:14px; width:2px; left:var(--calorie-goal-stop);
    transform:translateX(-50%); background:#51403f; border-radius:2px;
  }
  .calorie-meter-labels { display:flex; justify-content:space-between; gap:8px; margin-top:5px; }

  .home-meter.sage span { background:#7e9e89; }
  .home-meter.lavender span { background:#a399bb; }
  .home-macros { display:grid; gap:10px; margin-top:15px; }
  .home-macro .home-row { margin-bottom:5px; font-size:13px; }
  .home-macro .home-meter { height:6px; }
  .home-details { border-top:1px solid #eee6e2; margin-top:15px; color:#766762; font-size:13px; }
  .home-details summary { cursor:pointer; padding-top:10px; }
  .home-dashboard dl { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:12px 0 0; }
  .home-dashboard dt { font-size:12px; color:#766762; }
  .home-dashboard dd { font-weight:700; margin:4px 0 0; }
  .home-exercise-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin:12px 0; }
  .home-exercise-grid > div { display:grid; gap:4px; padding:12px; border-radius:13px; background:#faf5f4; }
  .home-exercise-grid span { color:#766762; font-size:12px; }
  .home-exercise-grid b { color:#514744; font-size:17px; }
  .home-stage { border-top:1px solid #eee6e2; padding-top:11px; }
  .home-dashboard .home-link { min-height:40px; padding:7px 9px; color:#765651; background:#f7efed; font-size:12px; white-space:nowrap; }
  .home-trend { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; text-align:center; }
  .home-day b, .home-day small { display:block; font-size:11px; }
  .home-day small { color:#766762; }
  .home-column { display:flex; align-items:flex-end; justify-content:center; height:46px; margin:4px 0; border-bottom:1px solid #eee6e2; }
  .home-column span { width:65%; max-width:24px; background:#a399bb; border-radius:5px 5px 0 0; }
  .home-meals { margin:8px 0 0; padding:0; list-style:none; }
  .home-meals li { border-top:1px solid #eee6e2; padding:10px 0; font-size:14px; }
  .home-meals li > b { white-space:nowrap; }
  .home-meals p { color:#766762; font-size:12px; margin:3px 0 0; overflow-wrap:anywhere; }
  .home-meals .home-missing { display:block; margin-top:4px; color:#9a6b67; font-size:11px; }
  .home-meals p:empty { display:none; }
  .home-dashboard .home-coach { background:#f2edf5; }
  .home-coach p { margin:6px 0 0; }
</style>`;

const homeDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit"
});
const homeNumber = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 1 });
const mealLabels = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "點心", other: "其他" };

function shiftHomeDate(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

function stagePace(fromWeight, fromDate, targetWeight, targetDate) {
  const start = Number(fromWeight), target = Number(targetWeight);
  const from = Date.parse(String(fromDate || "") + "T00:00:00Z");
  const to = Date.parse(String(targetDate || "") + "T00:00:00Z");
  if (!(start > 0) || !(target > 0) || !Number.isFinite(from) || !Number.isFinite(to)) return "填入體重與日期後顯示速率參考";
  const days = Math.round((to - from) / 86400000);
  if (days <= 0) return "目標日期需晚於前一個階段日期";
  const weekly = (start - target) * 7 / days;
  return `${weekly >= 0 ? "每週下降" : "每週增加"}約 ${Math.abs(weekly).toFixed(2)} kg`;
}

async function loadHomeMeals(userId, date) {
  const start = new Date(date + "T00:00:00+08:00");
  const end = new Date(shiftHomeDate(date, 1) + "T00:00:00+08:00");
  const meals = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("meals")
      .select("meal_type,source,meal_items(food_name,calories,protein_g,carbs_g,fat_g)")
      .eq("user_id", userId).gte("eaten_at", start.toISOString()).lt("eaten_at", end.toISOString())
      .order("id").range(offset, offset + pageSize - 1);
    if (error) throw error;
    meals.push(...data);
    if (data.length < pageSize) return meals;
  }
}

async function loadHomeWeights(userId, date) {
  const start = new Date(shiftHomeDate(date, -6) + "T00:00:00+08:00");
  const end = new Date(shiftHomeDate(date, 1) + "T00:00:00+08:00");
  const { data, error } = await supabase.from("weight_logs").select("weight_kg,logged_at")
    .eq("user_id", userId).gte("logged_at", start.toISOString()).lt("logged_at", end.toISOString())
    .order("logged_at",{ascending:false}).order("id",{ascending:false});
  if (error) throw error;
  const weights = new Map();
  for (const log of data) {
    const day = homeDate.format(new Date(log.logged_at));
    if (!weights.has(day) && Number(log.weight_kg) > 0) weights.set(day, Number(log.weight_kg));
    if (weights.size === 7) break;
  }
  return weights;
}

// Historical overview must never display a measurement recorded after the selected date.
async function monthlyNutritionGoals(analyticsUser,days,diaryPlan){
  const start=shiftHomeDate(days[0],-14);
  const boundary=d=>new Date(d+'T00:00:00+08:00').toISOString();
  const [[p,stages],initial,logs]=await startupDeadline(Promise.all([
    diaryPlan(),loadWeightAsOfDate(analyticsUser,shiftHomeDate(start,-1)),
    (async()=>{
      const rows=[];
      for(let i=0;i<6000;i+=500){
        const {data,error}=await supabase.from('weight_logs').select('weight_kg,logged_at')
          .eq('user_id',analyticsUser).gte('logged_at',boundary(start)).lt('logged_at',boundary(shiftHomeDate(days.at(-1),1)))
          .order('logged_at').order('id').range(i,i+499);
        if(error)throw error;
        rows.push(...data);
        if(data.length<500)return rows;
      }
      throw Error('體重紀錄過多');
    })()
  ]),10000,'月曆目標讀取逾時');
  const goals=new Map();
  let index=0,weight=initial;
  for(const day of days){
    const end=Date.parse(boundary(shiftHomeDate(day,1)));
    while(index<logs.length&&Date.parse(logs[index].logged_at)<end){
      const value=Number(logs[index++].weight_kg);
      if(value>0)weight=value;
    }
    const trend=summarizeCoachWeights(logs,shiftHomeDate(day,-14),shiftHomeDate(day,-7),day);
    goals.set(day,calculateNutrition({...p,_stages:stages,_weightTrend:trend},weight,day));
  }
  return goals;
}
async function loadWeightAsOfDate(userId, date) {
  const end = new Date(shiftHomeDate(date, 1) + "T00:00:00+08:00").toISOString();
  const { data, error } = await supabase.from("weight_logs")
    .select("weight_kg,logged_at").eq("user_id", userId)
    .lt("logged_at", end).gt("weight_kg", 0)
    .order("logged_at",{ascending:false}).order("id",{ascending:false}).limit(1);
  if (error) throw error;
  const value = Number(data?.[0]?.weight_kg);
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function loadHomeBodyFat(userId,date){
  const from=new Date(shiftHomeDate(date,-6)+'T00:00:00+08:00').toISOString();
  const to=new Date(shiftHomeDate(date,1)+'T00:00:00+08:00').toISOString();
  const {data,error}=await supabase.from('weight_logs').select('body_fat_pct,logged_at').eq('user_id',userId).gte('logged_at',from).lt('logged_at',to).not('body_fat_pct','is',null).order('logged_at',{ascending:false}).order('id',{ascending:false});
  if(error)throw error;const map=new Map();for(const row of data||[]){const day=homeDate.format(new Date(row.logged_at));if(!map.has(day)&&Number(row.body_fat_pct)>0)map.set(day,Number(row.body_fat_pct));}return map;
}

async function loadHomeFatBaseline(userId, date) {
  const before = new Date(shiftHomeDate(date, 1) + "T00:00:00+08:00").toISOString();
  const {data,error} = await supabase.from("weight_logs")
    .select("body_fat_pct,logged_at").eq("user_id",userId)
    .lt("logged_at",before).not("body_fat_pct","is",null)
    .order("logged_at",{ascending:true}).limit(1);
  if(error) throw error;
  const value=Number(data?.[0]?.body_fat_pct);
  return value>0?value:null;
}

async function loadHomeActivityCalories(userId, date) {
  const from = new Date(shiftHomeDate(date, -6) + "T00:00:00+08:00").toISOString();
  const to = new Date(shiftHomeDate(date, 1) + "T00:00:00+08:00").toISOString();
  const entries = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    if(offset>=20000) throw Error("活動紀錄超過讀取上限");
    const { data, error } = await supabase.from("activity_logs")
      .select("id,activity_type,calories_burned,steps,duration_minutes,logged_at,notes,created_at,total_calories,resting_calories")
      .eq("user_id", userId).gte("logged_at", from).lt("logged_at", to)
      .order("logged_at").order("id").range(offset, offset + pageSize - 1);
    if (error) throw error;
    entries.push(...(data || []));
    if ((data || []).length < pageSize) break;
  }
  // Summary Move calories already include exercise. When no summary exists,
  // use de-duplicated workouts only. Never add both together.
  const days = summarizeDailyMap(entries);
  return { ...(days.get(date) || { calories:null,steps:null,source:null }), days };
}

function homeActivityTarget(goal) {
  if (!goal?.ready) return null;
  // Estimated whole-day Move target, separate from planned extra exercise.
  const baseline = ({ sedentary: 150, light: 200, moderate: 250, active: 300, very_active: 350 })[profile?.activity_level] ?? 150;
  const extra = Math.max(0, Number(goal.plannedExtraActivity) || 0);
  return Math.round((baseline + extra) / 10) * 10;
}

function renderHomeEnergyPlan(goal, recordedActivity, date,weights,fats) {
  const isToday = date === homeDate.format(new Date());
  const dayLabel = isToday ? "今天" : date.slice(5).replace("-", "/");
  const valid = value => value == null || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0 ? null : Number(value);
  const total = valid(recordedActivity?.totalCalories);
  const restingFromHealth = valid(recordedActivity?.totalResting);
  // Only a daily Move sample may be used to split Apple TOTAL. Recorded workouts are a subset, not another segment.
  const staticEnergy = restingFromHealth;
  const activeEnergy = valid(recordedActivity?.totalActive);
  const workout = valid(recordedActivity?.workoutCalories);
  const steps = valid(recordedActivity?.steps);
  const workoutTarget = homeActivityTarget(goal) ?? 150;
  const energyConflict=activityStatus(recordedActivity,date).kind==='check';
  const validSplit = !energyConflict && total !== null && total > 0 && staticEnergy !== null && activeEnergy !== null;
  const fmtKcal = x => x === null ? '—' : homeNumber.format(Math.round(x));
  const stack = validSplit ? `<div class="msj-energy-breakdown" role="img" aria-label="Apple 全天總消耗 ${fmtKcal(total)} kcal，靜態 ${fmtKcal(staticEnergy)} kcal，活動 ${fmtKcal(activeEnergy)} kcal；已記錄運動不再相加">
      <div class="msj-energy-breakdown-head"><strong>全天熱量組成</strong><small>靜態＋活動＝TOTAL</small></div>
      <div class="msj-energy-breakdown-bar" aria-hidden="true"><span class="msj-energy-resting" style="width:${Math.max(0,Math.min(100,staticEnergy/total*100))}%"></span><span class="msj-energy-active" style="width:${Math.max(0,Math.min(100,activeEnergy/total*100))}%"></span></div>
      <div class="msj-energy-breakdown-legend"><span><i class="msj-resting-dot"></i>靜態 ${fmtKcal(staticEnergy)} kcal</span><span><i class="msj-active-dot"></i>活動 ${fmtKcal(activeEnergy)} kcal</span></div>
    </div>` : total !== null
      ? (energyConflict||total===0?'':'<p class="msj-energy-data-note">尚無完整的靜態與活動熱量分項。</p>')
      : '';
  const workoutNote = workout === null ? '尚無單次運動消耗紀錄' :
    activeEnergy !== null && workout <= activeEnergy + 5
      ? `其中已記錄運動 ${fmtKcal(workout)} kcal，包含於活動消耗，不額外相加。`
      : `已記錄運動 ${fmtKcal(workout)} kcal，僅供參考，不直接加到 Apple TOTAL。`;
  return `<section class="card msj-activity-card msj-activity-compact msj-tap-card">
    <div class="msj-activity-heading"><div><h2>每日活動 <span class="msj-card-hint">查看明細 ›</span></h2><p>${dayLabel} · Apple Fitness 與運動紀錄</p></div>
      <div class="msj-activity-actions"><button type="button" id="homeHealthRefresh" class="home-refresh" aria-label="重新讀取已同步資料">更新</button></div>
    </div>
    <div class="msj-activity-three-stats" aria-label="當日活動摘要">
      <div class="msj-activity-stat msj-activity-stat-total"><small>${isToday?'目前總消耗':'全天總消耗'}</small><strong>${fmtKcal(total)}</strong><span>${total === null ? '待同步' : 'kcal · Apple'}</span></div>
      <div class="msj-activity-stat msj-activity-stat-steps"><small>當日步數</small><strong>${steps === null ? '—' : homeNumber.format(Math.round(steps))}</strong><span>${steps === null ? '待同步' : recordedActivity?.dailySteps != null ? '步 · Apple' : '步 · 運動紀錄'}</span></div>
      <div class="msj-activity-stat msj-activity-stat-workout"><small>運動消耗</small><strong>${fmtKcal(workout)}</strong><span>${workout === null ? '未記錄' : 'kcal · 紀錄'}</span></div>
    </div>
    <div id="msjHomeDailyBalance" class="msj-home-balance" data-date="${date}" aria-live="polite"><p class="msj-home-balance-loading">正在讀取當日熱量收支…</p></div>
    ${validSplit ? `<details class="msj-home-energy-details"><summary>查看 Apple 靜態／活動熱量組成</summary>${stack}</details>` : stack}
    <p class="msj-activity-workout-note">${workoutNote}</p>
    ${workout !== null ? `<p class="msj-activity-goal-note">運動參考 ${homeNumber.format(workoutTarget)} kcal · 約 ${Math.round(workout/workoutTarget*100)}%，不是每日必須達標的目標。</p>` : ''}
    ${healthPanel(recordedActivity,date,weights,fats)}
    <button type="button" data-tab="activity" class="msj-stretch-link" aria-label="查看所選日期的運動紀錄"></button>
  </section>`;
}

function homeMeter(label, percent, tone, valueText) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return `<div class="home-meter ${tone}" role="progressbar" aria-label="${label}"
    aria-valuenow="${value}" aria-valuetext="${valueText}"><span style="width:${value}%"></span></div>`;
}

function macroMeter(label, actual, target, tone) {
  const percent = target > 0 ? Math.max(0, actual / target * 100) : 0;
  const scale = Math.max(125, Math.ceil(percent / 25) * 25);
  const targetStop = 10000 / scale;
  const regularWidth = Math.min(percent, 100) * 100 / scale;
  const extraWidth = Math.max(0, percent - 100) * 100 / scale;
  const shownPercent = homeNumber.format(percent);
  const labelText = `${label} ${homeNumber.format(actual)} g / 目標 ${homeNumber.format(target)} g，${shownPercent}%`;
  return `<div class="macro-meter ${tone}" role="img" aria-label="${escapeHTML(labelText)}">
    <span class="macro-meter-fill" style="width:${regularWidth}%"></span>
    ${extraWidth > 0 ? `<span class="macro-meter-overflow" style="width:${extraWidth}%"></span>` : ""}
    <i class="macro-meter-target" style="left:${targetStop}%" aria-hidden="true"></i>
  </div>`;
}

function renderCalorieMeter(actual, target) {
  const percent = Math.max(0, actual / target * 100);
  const scale = Math.max(125, Math.ceil(percent / 25) * 25);
  const targetStop = 10000 / scale;
  const normalWidth = Math.min(percent, 100) * 100 / scale;
  const extraWidth = Math.max(0, percent - 100) * 100 / scale;
  const displayPercent = homeNumber.format(percent) + "%";
  const arialabel = `已攝取 ${homeNumber.format(actual)} kcal，目標 ${homeNumber.format(target)} kcal，為目標的 ${displayPercent}`;
  return `<div class="calorie-meter" style="--calorie-goal-stop:${targetStop}%">
    <div class="home-meter" role="img" aria-label="${arialabel}">
      <span style="width:${normalWidth}%"></span>
      ${extraWidth > 0 ? `<span class="calorie-overflow" style="width:${extraWidth}%"></span>` : ""}
    </div>
    <span class="calorie-meter-tick" aria-hidden="true"></span>
    <div class="calorie-meter-labels home-note"><span>已攝取 ${displayPercent}</span><span>刻度為目標 100%</span></div>
  </div>`;
}

function renderHomeNutrition(goal, totals, date,counts) {
  if (!totals) return '<section class="card home-nutrition msj-tap-card"><h2>當日營養攝取</h2><p>飲食紀錄暫時無法載入。</p><button type="button" data-tab="meals" class="msj-stretch-link" aria-label="查看飲食明細"></button></section>';
  const drafts=counts.drafts?`<button type="button" class="home-draft-link" data-tab="meals" data-open-drafts>續填草稿（${counts.drafts}） ›</button>`:'';
  const line=`<div class="home-food-count" data-meal-slots="${counts.slots?.join(',')||''}"><span>已吃 ${counts.eaten} 筆${counts.planned?' · 未吃 '+counts.planned+' 筆':''}</span>${drafts}</div>`;
  if(!counts.eaten)return `<section class="card home-nutrition msj-tap-card"><div class="home-row"><h2>當日營養攝取</h2><span class="msj-card-hint">飲食明細 ›</span></div>
    <p class="home-no-intake">${counts.planned?'餐點已安排，標記已吃後會計入攝取量。':'這天還沒有飲食紀錄。'}</p>
    ${goal.ready?'<p class="home-note">每日目標 '+homeNumber.format(goal.calorieTarget)+' kcal</p>':''}${line}
    <button type="button" data-tab="meals" class="msj-stretch-link" aria-label="開啟當天飲食"></button></section>`;
  const complete = totals._complete || { calories: true, protein: true, carbs: true, fat: true };
  const colorReason=toneReason({actual:counts.eaten,calories:complete.calories?totals.calories:null,carbs_g:complete.carbs?totals.carbs:null},goal);
  const remaining = goal.ready && complete.calories ? Math.round(goal.calorieTarget - totals.calories) : null;
  const actualCalories = complete.calories ? homeNumber.format(Math.round(totals.calories)) : "資料不完整";
  const targetCalories = goal.ready ? homeNumber.format(goal.calorieTarget) : null;
  const incompleteLabels = Object.entries({ calories: "熱量", protein: "蛋白質", carbs: "碳水", fat: "脂肪" })
    .filter(([key]) => !complete[key]).map(([, label]) => label);
  const macros = [
    ["蛋白質", "protein", "sage"],
    ["碳水", "carbs", "lavender"],
    ["脂肪", "fat", "rose"]
  ];
  return `<section class="card home-nutrition msj-tap-card">
    <div class="home-row"><h2>當日營養攝取</h2><span class="msj-card-hint">飲食明細 ›</span></div>
    <div class="home-row home-energy">
      <div><span class="home-note">${goal.ready ? (remaining === null ? "熱量統計" : remaining < 0 ? "超出目標" : "剩餘熱量") : "已攝取"}</span>
      <div class="home-number">${remaining === null ? actualCalories : homeNumber.format(Math.abs(remaining))}${actualCalories === "資料不完整" && remaining === null ? "" : " <small>kcal</small>"}</div></div>
      ${goal.ready ? `<div class="home-energy-side"><span class="home-note">${complete.calories?"已攝取 / 目標":"每日目標"}</span><b>${complete.calories?actualCalories+" / ":""}${targetCalories}</b></div>` : ""}
    </div>
    ${goal.ready && complete.calories ? renderCalorieMeter(totals.calories, goal.calorieTarget)
      : goal.ready ? ''
      : `<p class="home-note">${escapeHTML(goal.reason || "補齊個人設定後即可顯示每日目標。")}</p>`}
    <div class="home-macros">
      ${macros.map(([label, key, tone]) => {
        const actual = complete[key] ? homeNumber.format(totals[key]) : "資料不完整";
        const target = goal.ready ? goal[key] : null;
        const values = complete[key] ? `${actual}${target === null ? "" : " / " + target} g` : "待補填";
        return `<div class="home-macro"><div class="home-row"><strong>${label}</strong><span>${values}</span></div>
          ${target > 0 && complete[key] ? macroMeter(label, totals[key], target, tone) : ""}</div>`;
      }).join("")}
    </div>
    ${colorReason?`<p class="home-note" data-calendar-reason>${colorReason}</p>`:''}
    ${line}
    ${incompleteLabels.length ? `<button class="home-repair" type="button" data-tab="meals" data-review-missing><span>${counts.incomplete} 筆待補 · ${incompleteLabels.join("、")}</span><b>補填 ›</b></button>` : ""}
    <button type="button" data-tab="meals" class="msj-stretch-link" aria-label="查看所選日期的飲食明細"></button>
  </section>`;
}

function renderHomeWeight(stage, current, start, weights, date) {
  const days = Array.from({length:7},(_,i)=>shiftHomeDate(date,i-6));
  const points = days.map(day=>({date:day,value:weights?.get(day)??null}));
  const target = stage ? Number(stage.target_weight_kg) : null;
  const distance = target === null || current === null ? null : Math.max(0, current - target);
  const progress = target !== null && current !== null && start > target ? (start - current) / (start - target) * 100 : null;
  const showProgress = target !== null && current !== null && progress !== null;
  return `<section class="card home-weight msj-tap-card">
    <div class="home-row"><h2>體重進度</h2><span class="msj-card-hint">查看趨勢 ›</span></div>
    <div class="home-row home-energy"><div>
      <span class="home-note">${weights?.size ? [...weights.keys()][0].slice(5).replace('-','/')+' 體重' :current!=null&&weights?'較早的體重':'截至所選日體重'}</span>
      <div class="home-number">${current === null ? "—" : current.toFixed(1)} <small>kg</small></div>
    </div>${target !== null ? `<div class="home-energy-side"><span class="home-note">階段目標</span><b>${target} kg</b></div>` : ""}</div>
    ${showProgress ? homeMeter("體重目標進度", progress, "lavender", `${current.toFixed(1)} kg，目標 ${target} kg`) : ""}
    ${target === null ? '<p class="home-note">目前無進行中的階段</p>' : `<dl class="home-stage">
      <div><dt>距離目標</dt><dd>${distance === null ? "—" : distance === 0 ? "已達目標" : distance.toFixed(1) + " kg"}</dd></div>
      <div><dt>目標日期</dt><dd>${escapeHTML(stage.target_date.replaceAll("-", "/"))}</dd></div>
    </dl>`}
    <details class="home-details week-details"><summary>${weights===null?'體重暫時無法讀取':weekSummary(points,' kg')}</summary>
    ${weights === null ? '<p class="home-note">體重紀錄暫時無法載入。</p>' : trendLineChart(points,{unit:'kg',label:'最近七天體重',color:'#a795c6',target})}
    </details><button type="button" data-tab="weight" class="msj-stretch-link" aria-label="查看體重與體脂趨勢"></button>
  </section>`;
}

function renderHomeTrend(weights, date) {
  const days = Array.from({ length: 7 }, (_, i) => shiftHomeDate(date, i - 6));
  const points = days.map(day => ({date:day,value:weights?.get(day) ?? null}));
  return `<section class="card"><h2>最近 7 天體重</h2>${weights === null ? '<p class="home-note">體重紀錄暫時無法載入。</p>' : trendLineChart(points,{unit:'kg',label:'最近七天體重',color:'#a795c6'})}</section>`;
}

function renderHomeBodyFat(fats, date, fatBaseline) {
  const days = Array.from({ length: 7 }, (_, i) => shiftHomeDate(date, i - 6));
  const points = days.map(day => ({date:day,value:fats?.get(day) ?? null}));
  const current = [...(fats?.values() || [])][0] ?? null;
  const target = profile?.target_body_fat_pct == null ? null : Number(profile.target_body_fat_pct);
  const earliest = fatBaseline;
  return `<section class="card msj-home-fat msj-tap-card"><div class="msj-home-fat-head"><h2>體脂進度</h2><span class="msj-card-hint">查看趨勢 ›</span></div>
    <div class="msj-home-fat-stats"><div><span>${current==null?'近 7 天體脂':([...fats.keys()][0].slice(5).replace('-','/')+' 體脂')}</span><strong>${current == null ? '—' : current.toFixed(1)+'%'}</strong></div><div><span>目標體脂</span><strong>${target == null ? '未設定' : target.toFixed(1)+'%'}</strong></div></div>
    ${fatBaseline === undefined ? '<p class="home-note">體脂起點暫時無法讀取。</p>' : goalProgress(earliest,current,target,'個百分點')}
    <details class="home-details week-details"><summary>${fats===null?'體脂暫時無法讀取':weekSummary(points,'%')}</summary>${fats === null ? '<p class="home-note">體脂紀錄暫時無法載入。</p>' : trendLineChart(points,{unit:'%',label:'最近七天體脂',color:'#d5a2b8',target})}
    <p class="msj-trend-foot">體脂計讀數容易受水分影響，建議觀察長期趨勢。</p>
    </details><button type="button" data-tab="weight" class="msj-stretch-link" aria-label="查看體脂與體重趨勢"></button></section>`;
}

function renderHome(meals, weights, date, weightTrend, recordedActivity, fats, fatBaseline, weightAsOfDate) {
  const current = weightAsOfDate == null ? null : Number(weightAsOfDate);
  const goal = calculateNutrition({ ...profile, _stages: stages, _weightTrend: weightTrend }, current, date);
  const stage = selectGoalStage({ ...profile, _stages: stages }, current, date);
  const nutritionFields = { calories: "calories", protein: "protein_g", carbs: "carbs_g", fat: "fat_g" };
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0,
    _complete: Object.fromEntries(Object.keys(nutritionFields).map(key => [key, true])) };
  const eaten=meals?.filter(m=>m.source!=='planned')||[];
  const counts={incomplete:eaten.filter(meal=>missingCore(meal).length).length,slots:missingMeals(meals,date),eaten:eaten.length,planned:(meals?.length||0)-eaten.length,drafts:mealDrafts(currentUser.id,date).filter(d=>d.date===date).length};
  for (const meal of eaten) {
    if(!meal.meal_items?.length)for(const key of Object.keys(nutritionFields))totals._complete[key]=false;
    for (const item of meal.meal_items ?? []) {
      for (const [key, field] of Object.entries(nutritionFields)) {
        const value = item[field];
        if (!nutritionValueKnown(value)) totals._complete[key] = false;
        else totals[key] += Number(value);
      }
    }
  }
  return `${homeStyles}<main class="home-dashboard">
    ${renderSetupGuide({profile,stages,latestWeight,today:homeDate.format(new Date())},{native:isNativeIOS()})}
    ${dayStrip(date,meals?counts:null,recordedActivity,weights)}
    ${renderHomeNutrition(goal, meals ? totals : null, date,counts)}
    ${renderHomeEnergyPlan(goal, recordedActivity, date,weights,fats)}
    <section class="card home-coach msj-tap-card"><div class="home-row"><h2>${date === homeDate.format(new Date()) ? "本週赤字概況" : "所選週赤字概況"}</h2><span class="msj-card-hint">Coach 詳細分析 ›</span></div>
      <div id="msjHomeDeficit" class="msj-home-deficit" aria-live="polite">讀取本週資料…</div>
      <button type="button" data-tab="coach" class="msj-stretch-link" aria-label="開啟 Coach 查看每日及每週熱量赤字"></button></section>
    ${renderHomeWeight(stage, current, Number(profile?.start_weight_kg), weights, date)}
    ${renderHomeBodyFat(fats, date, fatBaseline)}
  </main>`;
}

const sectionTitles = { home: "每日總覽", meals: "飲食日曆", activity: "運動", weight: "趨勢", reports: "趨勢", coach: "Coach", settings: "帳號與設定" };
const tabIcons = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-7h6v7"/>',
  meals: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m3 0h2m3 0h1"/>',
  activity: '<path d="M3 12h5l3-7 4 14 3-7h3"/>',
  weight: '<path d="M4 4v16h16M7 15l4-4 3 2 5-6"/>',
  coach: '<path d="M12 3l2.1 6.9L21 12l-6.9 2.1L12 21l-2.1-6.9L3 12l6.9-2.1z"/>'
};

function renderOverviewPage(content, date) {
  return `<div id="overview-page" data-date="${date}" style="touch-action:pan-y pinch-zoom">
    <section class="overview-picker" aria-label="切換總覽日期">
      <div class="date-toolbar overview-picker-row">
        <button type="button" class="date-step" data-offset="-1" aria-label="前一天"></button>
        <button type="button" aria-haspopup="dialog" class="overview-date date-trigger"><time datetime="${date}">${dayCaption(date,homeDate.format(new Date()))}</time></button>
        <button type="button" class="date-step" data-offset="1" aria-label="後一天"></button>
        ${date!==homeDate.format(new Date())?'<button type="button" class="date-today" id="msjHomeToday" aria-label="回到今天">今天</button>':''}
      </div>
      <small id="msjHomeDateStatus" role="status" aria-live="polite"></small>
    </section>
    ${content}
  </div>`;
}

function renderAppShell(content) {
  const trend = currentTab === "weight" || currentTab === "reports";
  const name = String(profile?.display_name || currentUser.email || "").trim();
  const initial = [...name][0]?.toUpperCase() || "帳";
  const avatarUrl = currentUser.user_metadata?.avatar_url || currentUser.user_metadata?.picture;
  const tab = (id, label, selected) => `<button type="button" data-tab="${id}" ${selected ? 'class="active" aria-current="page"' : ""}>
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${tabIcons[id]}</svg>
    <span>${label}</span></button>`;
  const headerAction = currentTab === "settings"
    ? `<button type="button" data-tab="${settingsReturnTab}" class="app-back" aria-label="返回上一頁">‹</button>`
    : `<button type="button" data-tab="settings" class="app-avatar" aria-label="帳號與設定">${avatarUrl ? `<img src="${escapeHTML(avatarUrl)}" alt="">` : escapeHTML(initial)}</button>`;
  return `<header class="app-header"><h1>${sectionTitles[currentTab] || "今日"}</h1>${headerAction}</header>
    ${trend ? `<div class="app-trend-tabs" role="group" aria-label="趨勢分類">
      <button type="button" data-tab="weight" aria-pressed="${currentTab === "weight"}">體重</button>
      <button type="button" data-tab="reports" aria-pressed="${currentTab === "reports"}">週月報</button>
    </div>` : ""}
    ${currentTab === "settings" ? `<section class="card account-identity"><div class="account-summary">
      <div class="account-avatar">${avatarUrl ? `<img src="${escapeHTML(avatarUrl)}" alt="">` : escapeHTML(initial)}</div>
      <div><strong>${escapeHTML(profile?.display_name || currentUser.user_metadata?.full_name || "我的帳號")}</strong><p>${escapeHTML(currentUser.email || "")}</p></div>
      </div><p class="account-provider">登入方式：${escapeHTML(currentUser.app_metadata?.provider === "google" ? "Google" : currentUser.app_metadata?.provider === "apple" ? "Apple" : "Email")}</p></section>
      ${content}
      <section class="card app-account" aria-label="帳號、同步與隱私設定">
      <details class="account-security"${passwordRecovery ? " open" : ""}><summary>帳號安全</summary>
        <form id="passwordForm"><label>設定新密碼<input name="password" type="password" autocomplete="new-password" minlength="6" placeholder="至少 6 個字元" required></label><button type="submit">更新密碼</button></form>
      </details>

      <details class="account-data health-sync" id="healthSyncPanel"><summary>Apple 健康自動同步</summary>
        <p>已設定 Conduit 的裝置可直接從手機傳送資料，回首頁點「更新」檢查。下列步驟供使用 Apple Fitness 捷徑的人設定。</p>
        <p>網站不能直接讀取 iPhone「健康」資料。完成捷徑設定後，可同步每日步數與 Apple Fitness 全天總消耗（TOTAL）；若捷徑另有提供 Move 活動熱量及運動項目，也可以分別同步。資料會寫入你的運動紀錄。</p>
        <p class="health-sync-notice"><strong>同步說明：</strong>支援步數與 Apple TOTAL；是否已有當日數值，請以首頁「每日活動」卡及下方最近同步狀態為準。Move 活動熱量與個別運動項目需捷徑另行上傳；沿用「Apple Fitness」即可，不必重建。</p>
        <ol><li>先按下方按鈕建立同步金鑰並複製保存。金鑰只顯示一次；不要貼到聊天或分享給別人。</li><li>依照下方步驟修改現有的 <code>Apple Fitness</code>：保留步數查詢，移除 7 天加總，改為逐日清單並加入上傳。</li><li>手動執行後，只有看到 <code>ok: true</code> 且本頁出現「最近成功同步」，才算完成；之後再設定每日自動化。</li></ol>
        <section class="health-sync-automation" aria-label="自動同步與一鍵同步設定">
          <h3>一鍵同步與定時自動化</h3>
          <p>先確認現有 <code>Apple Fitness</code> 捷徑能成功上傳，再設定自動化。以下操作不會自動建立 iPhone 自動化。</p>
          <button type="button" id="settingsHealthShortcut" class="health-shortcut-launch">開啟 Apple Fitness 捷徑</button>
          <p id="settingsShortcutStatus" role="status" aria-live="polite"></p>
          <ol>
            <li>開啟 iPhone「捷徑」App →「自動化」→「＋」→「特定時間」。</li>
            <li>設定每天 <strong>08:00</strong>、<strong>12:30</strong>、<strong>20:30</strong> 各一個自動化（時間可自行調整）。</li>
            <li>選擇「立即執行」（若系統提供），加入「執行捷徑」動作，指定既有的 <code>Apple Fitness</code>。</li>
            <li>第一次執行請允許「健康」讀取與網路存取權限。回到 App 按「更新」檢查同步時間和步數。</li>
          </ol>
          <p>iOS 版本、裝置鎖定及健康權限可能影響是否能無提示執行；若自動化失敗，請先手動執行捷徑排除問題。每日定時同步不是即時同步。</p>
        </section>
        <button id="createHealthSyncToken" type="button">建立捷徑同步金鑰</button>
        <p id="healthSyncStatus" role="status" aria-live="polite"></p>
        <div id="healthSyncTokenList" aria-live="polite"><p>正在讀取同步狀態…</p></div>
        <details class="health-sync-guide"><summary>先同步步數：iPhone 捷徑步驟</summary>
          <ol>
            <li>在本頁按「建立捷徑同步金鑰」，點「複製金鑰」。這串金鑰等下放進捷徑，不要貼到聊天。</li>
            <li>在 Shortcuts 打開既有的 <code>Apple Fitness</code>。沿用這個名稱和捷徑，不要刪除或另建副本。保留 <code>Find Health Samples</code>：<code>Type is Steps</code>、<code>Start Date is in the last 7 days</code>、<code>Group by Day</code>；刪除 <code>Calculate the Sum</code>，因為它會把 7 天合成一個總數。</li>
            <li>在 <code>Find Health Samples</code> 上方加入空的 <code>List</code>，再加入 <code>Set Variable</code>，命名為 <code>Days</code>，將空清單存入它。把這兩個動作移到查詢步數之前。</li>
            <li>在查詢步數後加入 <code>Repeat with Each</code>，輸入選 <code>Health Samples</code>。在 Repeat 內依序加入：<code>Get Details of Health Sample</code>（選 <code>Start Date</code>，來源 <code>Repeat Item</code>）；<code>Format Date</code>（日期格式 <code>Custom</code>，格式填 <code>yyyy-MM-dd</code>）；再加入 <code>Get Details of Health Sample</code>（選 <code>Value</code>，來源仍是 <code>Repeat Item</code>）。</li>
            <li>仍在 Repeat 內加入 <code>Dictionary</code>，建立 <code>date</code>＝格式化日期、<code>steps</code>＝步數 Value；再加入 <code>Add to Variable</code>，選 <code>Days</code>。Repeat 結束後，<code>Quick Look</code> 檢查 Days，應是一日一筆的字典清單。</li>
            <li>Repeat 後加入 <code>Dictionary</code>：<code>days</code>＝變數 Days；<code>workouts</code>＝空的 <code>List</code>。再加入 <code>Get Contents of URL</code>，URL 與設定見下一段。</li>
            <li>在 <code>Get Contents of URL</code> 設 <code>Method: POST</code>、<code>Request Body: JSON</code>。Headers 加入 <code>Authorization</code>＝<code>Bearer </code>加上剛複製的金鑰，以及 <code>Content-Type</code>＝<code>application/json</code>。執行一次並允許 Health 權限；成功回應會包含 <code>ok: true</code>。</li>
          </ol>
          <p>捷徑中的 <code>Group by Day</code> 需讓每個 Repeat Item 對應一天。若 <code>Get Details of Health Sample</code> 沒有 <code>Start Date</code> 或 <code>Value</code>，先不要上傳，因為輸出格式未符合每日摘要。</p>
          <p>URL：<code>${escapeHTML(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/apple-health-sync`)}</code></p>
          <p>每個日期一筆資料；<code>steps</code> 是當日總步數，<code>activeCalories</code> 是 Apple 健康「活動能量／Move」的當日總 kcal。要讓首頁顯示活動熱量，該欄位必須由捷徑送出；未同步時會標示「尚未同步」。<code>workouts</code> 可暫時為空陣列，但這代表捷徑運動項目尚未同步。</p>
          <pre>{"days":[{"date":"2026-11-20","steps":3444,"activeCalories":163}],"workouts":[]}</pre>
          <p>健康活動熱量包含日常活動與運動，和「計畫額外運動」是不同指標，不要把它當成額外運動完成量。確認本頁顯示最近成功同步後，再於現有 Automation 設定每日執行。</p>
          <p><a href="https://support.apple.com/guide/shortcuts/intro-to-find-and-filter-actions-apd3c845e881/ios" target="_blank" rel="noreferrer">Apple：尋找健康樣本</a> · <a href="https://support.apple.com/guide/shortcuts/apd58d46713f/ios" target="_blank" rel="noreferrer">Apple：用捷徑傳送 API 請求</a> · <a href="https://support.apple.com/guide/shortcuts/apdfbdbd7123/ios" target="_blank" rel="noreferrer">Apple：建立個人自動化</a></p>
        </details>
      </details>
      <details class="account-data health-import"><summary>Apple 健康資料匯入</summary>
        <p>在 iPhone「健康」App 選擇「匯出所有健康資料」，解壓縮後選取 export.xml。只匯入所選日期內的體重與運動紀錄；XML 會在此裝置解析，其他健康資料不會匯入。</p>
        <label>選擇 export.xml<input id="healthXmlFile" type="file" accept=".xml,text/xml,application/xml"></label>
        <div class="health-import-dates">
          <label>開始日期<input id="healthImportFrom" type="date" value="${shiftHomeDate(homeDate.format(new Date()), -89)}"></label>
          <label>結束日期<input id="healthImportTo" type="date" value="${homeDate.format(new Date())}"></label>
        </div>
        <button id="previewHealthImport" type="button">預覽匯入資料</button>
        <p id="healthImportStatus" role="status" aria-live="polite"></p>
        <p id="healthImportPreview" class="health-import-preview"></p>
        <button id="applyHealthImport" type="button" disabled>匯入預覽資料</button>
      </details>
      <button id="logout" type="button" class="account-logout">登出</button></section>` : ""}
    ${currentTab === "home" ? renderOverviewPage(content, overviewDate ?? homeDate.format(new Date())) : currentTab === "settings" ? "" : content}
    <nav class="app-tabs" aria-label="主要導覽">
      ${tab("home", "今日", currentTab === "home")}
      ${tab("meals", "飲食", currentTab === "meals")}
      ${tab("activity", "運動", currentTab === "activity")}
      ${tab("weight", "趨勢", trend)}
      ${tab("coach", "Coach", currentTab === "coach")}
    </nav>`;
}

async function showApp() {
  const generation = ++appRenderGeneration;
  if (!currentUser) return showLogin();
  const renderUserId = currentUser.id;
  const renderTab = currentTab;
  const renderIsCurrent = () => generation === appRenderGeneration && currentUser?.id === renderUserId && currentTab === renderTab;
  let pageModules = {};
  let pageReady = false;
  let content = "";
  let coachWeightTrend = null;
  let homeDeficitGoal = null;
  let homeDeficitDate = null;

  try {
    // Render the diary immediately. The target is optional and uses the
    // selected day's weight, so no latest-weight round trip is needed here.
    if (renderTab === "meals") {
      pageModules = await startupDeadline(loadPageModules(renderTab), 10000, "飲食頁載入逾時");
      if (!renderIsCurrent()) return;
    } else {
      const [nextProfile, nextStages, nextWeight, modules] = await startupDeadline(Promise.all([
        loadProfile(renderUserId), loadStages(renderUserId), loadLatestWeight(renderUserId), loadPageModules(renderTab)
      ]), 10000, "基本資料載入逾時");
      if (!renderIsCurrent()) return;
      profile = nextProfile;
      stages = nextStages;
      latestWeight = nextWeight;
      pageModules = modules;
    }

    if (currentTab === "coach") {
      coachWeightTrend = await startupDeadline(loadNutritionTrend(supabase, currentUser.id, homeDate.format(new Date())), 10000, "趨勢載入逾時").catch(() => null);
      if (!renderIsCurrent()) return;
    }

    if (currentTab === "home") {
      const date = overviewDate ?? homeDate.format(new Date());
      const [meals, weights, trend, activity, fats, fatBaseline, asOfWeight] = await startupDeadline(Promise.allSettled([
        loadHomeMeals(currentUser.id, date),
        loadHomeWeights(currentUser.id, date),
        loadNutritionTrend(supabase, currentUser.id, date),
        loadHomeActivityCalories(currentUser.id, date),
        loadHomeBodyFat(currentUser.id, date),
        loadHomeFatBaseline(currentUser.id, date),
        loadWeightAsOfDate(currentUser.id, date)
      ]), 10000, "每日紀錄載入逾時");
      if (!renderIsCurrent()) return;
      homeDeficitGoal = calculateNutrition({ ...profile, _stages: stages, _weightTrend: trend.status === "fulfilled" ? trend.value : null }, asOfWeight.status === "fulfilled" ? asOfWeight.value : null, date);
      homeDeficitDate = date;
      content = renderHome(meals.value ?? null, weights.value ?? null, date, trend.value, activity.value, fats.status === 'fulfilled' ? fats.value : null, fatBaseline.status === 'fulfilled' ? fatBaseline.value : undefined, asOfWeight.status === 'fulfilled' ? asOfWeight.value : null);
    }

    if (currentTab === "meals") {
      content = pageModules.renderMealSuite();
    }

    if (["weight", "activity", "reports", "coach"].includes(currentTab)) {
      content = pageModules.renderAnalytics(currentTab);
    }

    if (currentTab === "settings") {
      content = `
        <details class="msj-setup-settings"><summary>使用引導與設定進度</summary>${renderSetupGuide({profile,stages,latestWeight,today:homeDate.format(new Date())},{native:isNativeIOS(),always:true})}</details>
        <details class="card settings-panel"${profile ? "" : " open"}>
          <summary><span>個人資料</span><small>基本資料與活動量</small></summary>
          <div class="settings-panel-body">
          <form id="profileForm">
            <label>顯示名稱<input name="display_name" value="${escapeHTML(profile?.display_name || "")}"></label>
            <label>出生日期<input name="birth_date" type="date" value="${profile?.birth_date ?? ""}" required></label>
            <label>生理性別<select name="sex" required><option value="">請選擇</option><option value="female" ${profile?.sex === "female" ? "selected" : ""}>女性</option><option value="male" ${profile?.sex === "male" ? "selected" : ""}>男性</option></select></label>
            <label>身高（cm）<input name="height_cm" type="number" min="100" max="220" step="0.1" value="${profile?.height_cm ?? ""}" required></label>
            <label>起始體重（kg）<input name="start_weight_kg" type="number" min="25" max="250" step="0.1" value="${profile?.start_weight_kg ?? ""}" required></label>
            <label>活動程度<select name="activity_level" required><option value="sedentary" ${profile?.activity_level === "sedentary" ? "selected" : ""}>久坐，幾乎沒有運動</option><option value="light" ${profile?.activity_level === "light" ? "selected" : ""}>輕量活動，每週約 1–3 天</option><option value="moderate" ${profile?.activity_level === "moderate" ? "selected" : ""}>中度活動，每週約 3–5 天</option><option value="active" ${profile?.activity_level === "active" ? "selected" : ""}>高度活動，每週約 6–7 天</option><option value="very_active" ${profile?.activity_level === "very_active" ? "selected" : ""}>非常高活動量</option></select></label>
            <button type="submit">儲存基本資料</button>
          </form>
          <p class="muted">目前體重會自動讀取最新一筆體重紀錄。</p></div>
        </details>
      `;
    }

    if (currentTab === "coach") {
      const orderedStages = [...stages].sort((a, b) => a.target_date.localeCompare(b.target_date));
      const firstWeight = Number(latestWeight?.weight_kg) || Number(profile?.start_weight_kg);
      const firstDate = homeDate.format(new Date());
      const nutritionPreview = calculateNutrition({ ...profile, _stages: stages, _weightTrend: coachWeightTrend }, firstWeight);
      const activeStage = selectGoalStage({ ...profile, _stages: orderedStages }, firstWeight, firstDate);
      const stageRows = orderedStages.map((stage, index) => {
        const isCurrent = stage === activeStage;
        const previous = isCurrent ? null : orderedStages[index - 1];
        const fromWeight = previous ? Number(previous.target_weight_kg) : firstWeight;
        const fromDate = previous ? previous.target_date : firstDate;
        const pace = stage.target_date < firstDate ? "期限已過"
          : (profile?.goal_mode || "lose") === "lose" && firstWeight <= Number(stage.target_weight_kg) ? "已達目標"
          : stage.target_date === firstDate ? "今天到期"
          : stagePace(fromWeight, fromDate, stage.target_weight_kg, stage.target_date);
        return `<div class="stage-row">
          <h3>${escapeHTML(stage.stage_name || "未命名階段")}${isCurrent ? '<span class="stage-active-tag">目前套用</span>' : ''}</h3>
          <p>目標：${Number(stage.target_weight_kg).toFixed(1)} kg · ${escapeHTML(stage.target_date.replaceAll("-", "/"))}</p>
          <p class="stage-pace">${escapeHTML(pace)}</p>
          <button type="button" class="edit-stage" data-id="${escapeHTML(stage.id)}">修改</button>
          <button type="button" class="delete-stage" data-id="${escapeHTML(stage.id)}">刪除</button>
        </div>`;
      }).join("");
      content = `
        ${coachJumpBar()}
        ${renderCoachNutritionPreview(nutritionPreview)}
        <details class="card settings-panel coach-stage-panel" id="coachStagePanel">
          <summary><span>減重目標階段</span><small>${activeStage ? `${escapeHTML(activeStage.stage_name || "目前階段")} · ${Number(activeStage.target_weight_kg).toFixed(1)} kg` : stages.length ? `${stages.length} 個階段` : "尚未設定"}</small></summary>
          <div class="settings-panel-body">
          <p class="muted">階段會依目標日期排序；每週變化是依目前體重或上一階段目標換算的速率參考。</p>

          <form id="stageForm">
            <input type="hidden" name="stage_id">
            <label>階段名稱
              <input name="stage_name" required placeholder="例如：第一階段">
            </label>
            <label>目標體重（kg）
              <input name="target_weight_kg" type="number"
                min="25" max="250" step="0.1" required>
            </label>
            <label>目標日期
              <input name="target_date" type="date" required>
            </label>
            <p id="stagePacePreview" class="stage-pace" aria-live="polite">填入體重與日期後顯示速率參考。</p>
            <button type="submit" id="stageSubmit">新增階段</button>
            <button type="button" id="cancelStage"
              style="display:none">
              取消修改
            </button>
          </form>
          <h3>已設定的階段</h3>
          ${stageRows || "<p class='muted'>尚未新增階段目標。</p>"}
          </div>
        </details>

        <details class="card settings-panel coach-goal-editor" id="coachGoalEditor">
          <summary><span>調整飲食計畫</span><small>${escapeHTML(profile?.goal_mode === "maintain" ? "維持體重" : profile?.goal_mode === "gain" ? "增肌" : "減脂")}</small></summary>
          <div class="settings-panel-body">
            ${profile ? `<form id="coachGoalForm">
            <label>管理目標<select name="goal_mode" required><option value="lose" ${(!profile?.goal_mode || profile?.goal_mode === "lose") ? "selected" : ""}>減脂</option><option value="maintain" ${profile?.goal_mode === "maintain" ? "selected" : ""}>維持體重</option><option value="gain" ${profile?.goal_mode === "gain" ? "selected" : ""}>增肌</option></select></label>
            <label>目標體脂率（%）<input name="target_body_fat_pct" type="number" min="5" max="60" step="0.1" value="${profile?.target_body_fat_pct ?? ""}"></label>
            <details class="coach-custom-nutrition"><summary>自訂營養目標（選填）</summary><p class="muted">留空即自動計算。若以前填過數值，清空後儲存即可恢復自動。</p>
            <label>自訂熱量（kcal）<input name="calorie_target_override" type="number" min="1200" max="5000" step="1" value="${profile?.calorie_target_override ?? ""}"></label>
            <label>蛋白質（g）<input name="protein_target_g" type="number" min="0" max="400" step="1" value="${profile?.protein_target_g ?? ""}"></label>
            <label>碳水（g）<input name="carbs_target_g" type="number" min="0" max="600" step="1" value="${profile?.carbs_target_g ?? ""}"></label>
            <label>脂肪（g）<input name="fat_target_g" type="number" min="0" max="250" step="1" value="${profile?.fat_target_g ?? ""}"></label></details>
            <p class="muted">修改時上方會顯示預覽；儲存後才套用至首頁、飲食與 Coach。</p>
            <button type="submit">儲存目標設定</button>
            <p id="coachGoalStatus" role="status" class="muted"></p>
            </form>` : `<p class="muted">請先建立基本資料，再調整飲食計畫。</p><button type="button" data-tab="settings">前往帳號設定</button>`}
          </div>
        </details>
        ${content}
      `;
    }

    pageReady = true;
  } catch (error) {
    if (!renderIsCurrent()) return;
    content = `<section class="card" role="status">
        <h2>暫時無法載入</h2><p class="muted">請確認網路連線後重新整理。${escapeHTML(error?.message || "")}</p>
        <button type="button" id="msjRetryPage">重新整理頁面</button>
      </section>`;
  }

  if (!renderIsCurrent()) return;
  app.innerHTML = renderAppShell(content);
  app.querySelector("#msjRetryPage")?.addEventListener("click", event => { event.currentTarget.disabled = true; void showApp(); });
  if (pageReady && currentTab === "settings") pageModules.mountAiOperations(supabase, renderUserId);
  if (pageReady && currentTab === "settings") pageModules.mountMembership(supabase, renderUserId);
  if (pageReady && currentTab === "settings") pageModules.mountPrivacy(supabase, renderUserId);
  if (currentTab === "settings") mountConsentControl(document.querySelector(".app-account"), msjConsent);
  if (pageReady && currentTab === "settings") pageModules.mountNativeStatus(supabase, renderUserId);
  if (currentTab === "settings") {
    const account = app.querySelector(".app-account");
    if (account) {
      if(pageReady)mountIdentityLinks(account,{db:supabase,uid:renderUserId,native:isNativeIOS(),projectUrl:import.meta.env.VITE_SUPABASE_URL,publicKey:import.meta.env.VITE_SUPABASE_ANON_KEY,productionEnabled:import.meta.env.VITE_MSJ_PRODUCTION_IDENTITY_LINKING==="YES",isCurrent:renderIsCurrent});
      const groups = [
        ["帳號與會員", [".account-security", "#msjIdentityLinks", "#msjMembership"]],
        ["健康同步與裝置", ["#healthSyncPanel", ".health-import", "#msjNativeStatus"]],
        ["隱私與資料", ["#msjPrivacy", "#msjAiConsent"]],
        ["使用量與診斷", ["#msjAiOps"]]
      ];
      for (const [label, selectors] of groups) {
        const panels = selectors.map(selector => account.querySelector(selector)).filter(Boolean);
        if (!panels.length) continue;
        const heading = document.createElement("h3");
        heading.className = "account-group-title";
        heading.textContent = label;
        account.append(heading, ...panels);
      }
      mountInstallGuide(account, {native:isNativeIOS()});
      mountReleaseInfo(account, {native:isNativeIOS()});
      const logout = account.querySelector("#logout");
      if (logout) account.append(logout);
    }
  }

  if (pageReady && currentTab === "home") prepareDiary();
  if (pageReady && currentTab === "home" && homeDeficitDate) void mountHomeDeficit(supabase, currentUser.id, homeDeficitGoal, homeDeficitDate);
  if (pageReady && currentTab === "home") mountDailyQuickActions({
    db: supabase, uid: currentUser.id, selectedDate: overviewDate ?? homeDate.format(new Date()),
    onSaved: () => showApp(),
    goMeal: async (type="",date=overviewDate || homeDate.format(new Date())) => {
      if(!renderIsCurrent())return;
      const owner=renderUserId;
      diarySelection=date;
      mealDeepLink=null;
      currentTab="meals";
      saveCurrentTab("meals");
      window.scrollTo(0,0);
      await showApp();
      const diary=app.querySelector("#mealDiary"),add=diary?.querySelector("#diaryAdd");
      if(add&&canOpenHomeMeal({owner,currentOwner:currentUser?.id,tab:currentTab,date,diaryDate:diary.dataset.msjSelectedDate})){
        add.dataset.quickMealType=homeQuickMealType(type);add.click();
      }
    },
    goActivity: async date => {
      if(!renderIsCurrent())return;
      const owner=currentUser?.id;
      activityDeepLink=date;
      currentTab="activity";saveCurrentTab("activity");window.scrollTo(0,0);
      await showApp();
      if(owner===currentUser?.id&&currentTab==="activity")app.querySelector(".an-quick-workouts")?.scrollIntoView({block:"nearest"});
    },
    goWeight: async () => {
      const owner=currentUser?.id;
      weightDeepLink=overviewDate||homeDate.format(new Date());
      if(weightDeepLink>homeDate.format(new Date())){weightDeepLink=null;return showMessage("請先選擇今天或過去的日期。");}
      currentTab = "weight";
      saveCurrentTab("weight");
      window.scrollTo(0, 0);
      await showApp();
      if(currentUser?.id!==owner||currentTab!=="weight")return;
      const details = app.querySelector("#anWeightEditor");
      if (details) { details.open = true; details.querySelector('[name="weight_kg"]')?.focus(); }
    }
  });
  if (pageReady && currentTab === "home") mountHomeLayout(app,renderUserId);
  const overview = app.querySelector("#overview-page");
  if (overview) {
    overview.querySelectorAll("[data-offset]").forEach(button => {
      button.onclick = () => changeHomeDay(Number(button.dataset.offset), {preserveScroll:true});
    });
    overview.querySelector("#msjHomeToday")?.addEventListener("click",()=>selectHomeDay(homeDate.format(new Date())));
    mountHomeMonth({trigger:overview.querySelector('.overview-date'),db:supabase,uid:renderUserId,
      selected:overview.dataset.date,today:homeDate.format(new Date()),pick:selectHomeDay,
      goals:days=>monthlyNutritionGoals(renderUserId,days,()=>Promise.resolve([profile,stages]))});
  }

  // iOS PWA cannot access HealthKit directly. Open the user's existing Shortcut.
  // A return to the foreground only re-fetches data already uploaded by that Shortcut.
  const shortcutLaunch = app.querySelectorAll("#homeHealthShortcut, #settingsHealthShortcut");
  shortcutLaunch.forEach(button => {
    button.onclick = () => {
      const status = app.querySelector("#settingsShortcutStatus") || app.querySelector("#homeHealthStatus");
      if (status) status.textContent = "正在開啟 Apple Fitness。捷徑執行完成後，返回此 App 會重新讀取資料；若沒有自動更新，請按「更新」。";
      window.__msjAwaitingShortcutReturn = true;
      window.location.href = "shortcuts://run-shortcut?name=Apple%20Fitness";
    };
  });
  if(currentTab==='home'&&pageReady)void refreshSyncStamp(supabase,currentUser.id,app.querySelector('#homeHealthStatus'));
  app.querySelector('[data-open-health]')?.addEventListener('click',()=>{
    const panel=app.querySelector('.journey-sync');
    if(!panel)return;
    panel.open=true;
    panel.querySelector('summary').focus({preventScroll:true});
    panel.scrollIntoView({block:'center'});
  });
  for(const button of app.querySelectorAll('.journey-sync [data-health-day]')){
    button.onclick=()=>{
      if(!renderIsCurrent()||button.getAttribute('aria-pressed')==='true')return;
      selectHomeDay(button.dataset.healthDay,{preserveScroll:true,keepHealth:true});
    };
  }
  const homeHealthRefresh = app.querySelector("#homeHealthRefresh");
  if (homeHealthRefresh) homeHealthRefresh.onclick = async () => {
    const status = app.querySelector("#homeHealthStatus");
    homeHealthRefresh.disabled = true;
    homeHealthRefresh.textContent = "更新中";
    if (status) status.textContent = "正在讀取已上傳的健康資料…";
    selectHomeDay(overviewDate||homeDate.format(new Date()),{preserveScroll:true,refreshHealth:true});
  };

  const analyticsTab = currentTab;
  const analyticsUser = currentUser.id;
  const renderProfile = profile;
  const nutritionProfile = { ...renderProfile, _stages: stages };
  async function openDiaryDay(date,reviewMissing=false){
    if(!renderIsCurrent()||currentUser?.id!==analyticsUser||!['coach','reports'].includes(currentTab))return;
    diarySelection=date;mealDeepLink=reviewMissing===true?'review-missing':'nutrition-summary';currentTab='meals';
    saveCurrentTab('meals');window.scrollTo(0,0);await showApp();
  }
  const analyticsTasks = {
    activity: async () => {
      const focusDate=activityDeepLink; activityDeepLink=null;
      await pageModules.initAnalytics(supabase, analyticsUser, analyticsTab, {}, {selectedDate:focusDate});
    },
    weight: async () => {
      const focusDate=weightDeepLink; weightDeepLink=null;
      await pageModules.initAnalytics(supabase, analyticsUser, analyticsTab, renderProfile, {selectedDate:focusDate});
      if (!renderIsCurrent()) return;
      await mountWeightTrends(supabase,analyticsUser,renderProfile,windowData=>{
        if(renderIsCurrent())return renderWeightInsights(supabase,analyticsUser,nutritionProfile,windowData);
      });
    },
    reports: () => renderReportInsights(supabase, analyticsUser, nutritionProfile, latestWeight, openDiaryDay),
    coach: async () => {
      const asOfDate = coachDeepLinkDate;
      coachDeepLinkDate = null;
      try {
        await renderCoachGuidance(supabase, analyticsUser, nutritionProfile, latestWeight,openDiaryDay);
        if (!renderIsCurrent()) return;
        await mountCoachDeficit(supabase, analyticsUser, nutritionProfile, latestWeight, asOfDate);
      } finally {
        if (renderIsCurrent()) bindCoachJumps(Boolean(asOfDate));
      }
    }
  };
  if (pageReady && Object.hasOwn(analyticsTasks, analyticsTab)) {
    Promise.resolve().then(() => { if (renderIsCurrent()) return analyticsTasks[analyticsTab](); }).catch(error => {
      if (renderIsCurrent()) alert(`載入失敗：${error.message}`);
    });
  }

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.onclick = async () => {
      const next = button.dataset.tab;
      const target=button.dataset.setupTarget;
      const owner=currentUser?.id;
      const openTarget=()=>{if(!target||currentUser?.id!==owner||currentTab!==next)return;const node=app.querySelector(`#${target}`);const details=node?.closest('details');if(details)details.open=true;node?.scrollIntoView({block:'start'});};
      if (button.matches('.app-tabs [aria-current="page"]')) {
        window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
        return;
      }
      if (currentTab === next) {openTarget();return;}
      if (next === "settings") settingsReturnTab = currentTab;
      if (button.closest(".home-dashboard") && next === "coach") coachDeepLinkDate = overviewDate || homeDate.format(new Date());
      if (button.closest(".home-dashboard") && next === "weight") weightDeepLink=overviewDate||homeDate.format(new Date());
      if (button.closest(".home-dashboard") && next === "activity") {
        activityDeepLink = overviewDate || homeDate.format(new Date());
      }
      if (button.closest(".home-dashboard") && next === "meals") {
        diarySelection = overviewDate;
        // The nutrition card opens directly at the daily nutrition details;
        // meal-specific links still expand and jump to the selected meal.
        mealDeepLink = button.hasAttribute('data-review-missing')?'review-missing':button.hasAttribute('data-open-drafts') ? 'open-drafts' : button.dataset.mealType ||
          (button.closest('.home-nutrition') ? 'nutrition-summary' : null);
      }
      currentTab = next;
      saveCurrentTab(next);
      window.scrollTo(0, 0);
      await showApp();
      openTarget();
    };
  });

  const logout = document.querySelector("#logout");
  if (logout) logout.onclick = async () => {
    const { error } = await supabase.auth.signOut({scope:"local"});
    if (error) return showMessage(error.message);
    diarySelection = null;
    settingsReturnTab = "home";
    currentTab = "home";
    saveCurrentTab("home");
    pendingHealthImport = null;
    applySessionUser(null);
    showLogin();
  };

  const passwordForm = document.querySelector("#passwordForm");
  if (passwordForm) passwordForm.onsubmit = async event => {
    event.preventDefault();
    const button = passwordForm.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "更新中…";
    const password = new FormData(passwordForm).get("password");
    const { error } = await supabase.auth.updateUser({ password });
    button.disabled = false;
    button.textContent = "更新密碼";
    if (error) return showMessage(`更新失敗：${error.message}`);
    passwordRecovery = false;
    passwordForm.reset();
    showMessage("密碼已更新。");
  };

  const healthSyncList = document.querySelector("#healthSyncTokenList");
  const healthSyncStatus = document.querySelector("#healthSyncStatus");
  const createHealthSyncButton = document.querySelector("#createHealthSyncToken");
  if (healthSyncList && healthSyncStatus && createHealthSyncButton) {
    const loadHealthSyncTokens = async () => {
      const { data, error } = await supabase.from("health_sync_tokens")
        .select("id,label,created_at,last_used_at,last_sync_at,last_sync_error,revoked_at")
        .eq("user_id", currentUser.id).order("created_at", { ascending: false });
      if (error) throw error;
      healthSyncList.innerHTML = data?.length ? data.map(token => `
        <div class="health-sync-token"><p><strong>${token.revoked_at ? "已撤銷" : "可使用"}</strong> · 建立於 ${escapeHTML(new Date(token.created_at).toLocaleString("zh-TW"))}<br><span>${token.last_used_at ? `最近連線：${escapeHTML(new Date(token.last_used_at).toLocaleString("zh-TW"))}` : "捷徑尚未連線"}<br>${token.last_sync_at ? `最近成功同步：${escapeHTML(new Date(token.last_sync_at).toLocaleString("zh-TW"))}` : "尚無成功同步紀錄"}</span>${token.last_sync_error ? `<br><span class="health-sync-error">同步失敗：${escapeHTML(token.last_sync_error)}</span>` : ""}</p>
        ${token.revoked_at ? "" : `<button type="button" class="revoke-health-token" data-token-id="${escapeHTML(token.id)}">撤銷金鑰</button>`}</div>`).join("") : "<p>尚未建立同步金鑰。</p>";
      healthSyncList.querySelectorAll(".revoke-health-token").forEach(button => {
        button.onclick = async () => {
          button.disabled = true;
          const { error: revokeError } = await supabase.from("health_sync_tokens")
            .update({ revoked_at: new Date().toISOString() })
            .eq("id", button.dataset.tokenId).eq("user_id", currentUser.id).is("revoked_at", null);
          if (revokeError) {
            button.disabled = false;
            healthSyncStatus.textContent = `撤銷失敗：${revokeError.message}`;
            return;
          }
          healthSyncStatus.textContent = "金鑰已撤銷，使用它的捷徑將無法再同步。";
          await loadHealthSyncTokens();
        };
      });
    };
    loadHealthSyncTokens().catch(error => { healthSyncList.innerHTML = `<p>讀取同步狀態失敗：${escapeHTML(error.message)}</p>`; });
    createHealthSyncButton.onclick = async () => {
      createHealthSyncButton.disabled = true;
      healthSyncStatus.textContent = "正在建立安全金鑰…";
      try {
        const bytes = crypto.getRandomValues(new Uint8Array(32));
        const token = `msj_${Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("")}`;
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
        const tokenHash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
        const { error } = await supabase.from("health_sync_tokens").insert({
          user_id: currentUser.id, token_hash: tokenHash, label: "Apple 捷徑"
        });
        if (error) throw error;
        healthSyncStatus.innerHTML = `金鑰只會顯示這一次，請立即複製到捷徑：<br><code class="health-sync-secret">${escapeHTML(token)}</code> <button id="copyHealthSyncToken" type="button">複製金鑰</button>`;
        document.querySelector("#copyHealthSyncToken").onclick = async () => {
          await navigator.clipboard.writeText(token);
          healthSyncStatus.textContent = "已複製。請貼到捷徑的 Authorization 標頭：Bearer 金鑰。";
        };
        await loadHealthSyncTokens();
      } catch (error) {
        healthSyncStatus.textContent = `建立失敗：${error.message || "請稍後重試。"}`;
      } finally {
        createHealthSyncButton.disabled = false;
      }
    };
  }

  const healthFileInput = document.querySelector("#healthXmlFile");
  const healthPreviewButton = document.querySelector("#previewHealthImport");
  const healthApplyButton = document.querySelector("#applyHealthImport");
  const healthStatus = document.querySelector("#healthImportStatus");
  const healthPreview = document.querySelector("#healthImportPreview");
  const healthDateInputs = [document.querySelector("#healthImportFrom"), document.querySelector("#healthImportTo")].filter(Boolean);

  if (healthFileInput && healthPreviewButton && healthApplyButton && healthStatus && healthPreview) {
    const resetHealthPreview = () => {
      pendingHealthImport = null;
      healthApplyButton.disabled = true;
      healthPreview.textContent = "";
      healthStatus.textContent = "";
    };
    healthFileInput.onchange = resetHealthPreview;
    healthDateInputs.forEach(input => { input.onchange = resetHealthPreview; });

    healthPreviewButton.onclick = async () => {
      const file = healthFileInput.files?.[0];
      const fromDate = document.querySelector("#healthImportFrom").value;
      const toDate = document.querySelector("#healthImportTo").value;
      if (!file) return healthStatus.textContent = "請先選擇解壓縮後的 export.xml。";
      if (!file.name.toLowerCase().endsWith(".xml")) return healthStatus.textContent = "請選擇 Apple 健康匯出的 export.xml 檔案。";
      if (fromDate && toDate && fromDate > toDate) return healthStatus.textContent = "開始日期需早於或等於結束日期。";
      if (!fromDate || !toDate) return healthStatus.textContent = "請先選擇匯入日期範圍。";

      healthPreviewButton.disabled = true;
      healthApplyButton.disabled = true;
      pendingHealthImport = null;
      healthPreview.textContent = "";
      healthStatus.textContent = "正在本機解析 XML…";
      try {
        const parsed = await parseAppleHealthXml(file, fromDate, toDate, percent => {
          healthStatus.textContent = `正在本機解析 XML… ${percent}%`;
        });
        pendingHealthImport = { ...parsed, fromDate, toDate };
        const count = parsed.weights.length + parsed.workouts.length;
        healthPreview.textContent = count
          ? `預覽範圍 ${fromDate} 至 ${toDate}：${parsed.weights.length} 筆體重、${parsed.workouts.length} 筆運動。按下匯入後會略過已匯入過的相同紀錄。`
          : `預覽範圍 ${fromDate} 至 ${toDate} 沒有找到體重或運動紀錄。`;
        healthStatus.textContent = "XML 解析完成。";
        healthApplyButton.disabled = count === 0;
      } catch (error) {
        healthStatus.textContent = `解析失敗：${error.message || "請確認檔案是 Apple 健康匯出的 XML。"}`;
      } finally {
        healthPreviewButton.disabled = false;
      }
    };

    healthApplyButton.onclick = async () => {
      if (!pendingHealthImport) return;
      healthApplyButton.disabled = true;
      healthPreviewButton.disabled = true;
      healthStatus.textContent = "正在檢查重複紀錄…";
      let insertedWeights = 0;
      let insertedWorkouts = 0;
      try {
        const [existingWeights, existingWorkouts] = await Promise.all([
          loadAppleImportedRows("weight_logs", "weight_kg,logged_at,notes"),
          loadAppleImportedRows("activity_logs", "activity_type,duration_minutes,calories_burned,logged_at,notes")
        ]);
        const weightKeys = new Set(existingWeights.map(row => `${new Date(row.logged_at).toISOString()}|${Number(row.weight_kg).toFixed(2)}`));
        const workoutKeys = new Set(existingWorkouts.map(row =>
          `${new Date(row.logged_at).toISOString()}|${row.activity_type}|${Number(row.duration_minutes)}|${row.calories_burned == null ? "" : Number(row.calories_burned)}`
        ));
        const weights = pendingHealthImport.weights
          .filter(row => !weightKeys.has(`${row.logged_at}|${Number(row.weight_kg).toFixed(2)}`))
          .map(row => ({ ...row, user_id: currentUser.id, notes: "Apple Health 匯入｜體重" }));
        const workouts = pendingHealthImport.workouts
          .filter(row => !workoutKeys.has(`${row.logged_at}|${row.activity_type}|${Number(row.duration_minutes)}|${row.calories_burned == null ? "" : Number(row.calories_burned)}`))
          .map(row => ({ ...row, user_id: currentUser.id, notes: "Apple Health 匯入｜運動" }));

        const insertBatches = async (table, rows, setCount) => {
          for (let offset = 0; offset < rows.length; offset += 200) {
            const batch = rows.slice(offset, offset + 200);
            const { error } = await supabase.from(table).insert(batch);
            if (error) throw error;
            setCount(batch.length);
          }
        };
        await insertBatches("weight_logs", weights, count => { insertedWeights += count; });
        await insertBatches("activity_logs", workouts, count => { insertedWorkouts += count; });
        const skipped = pendingHealthImport.weights.length + pendingHealthImport.workouts.length - weights.length - workouts.length;
        healthStatus.textContent = `匯入完成：體重 ${insertedWeights} 筆、運動 ${insertedWorkouts} 筆；略過重複 ${skipped} 筆。`;
        healthPreview.textContent = "匯入的運動紀錄會顯示在運動頁，體重紀錄會更新趨勢圖。";
        pendingHealthImport = null;
      } catch (error) {
        healthStatus.textContent = `匯入中斷：已新增體重 ${insertedWeights} 筆、運動 ${insertedWorkouts} 筆。${error.message || "請稍後重試；已成功匯入的紀錄會在下次略過。"}`;
      } finally {
        healthApplyButton.disabled = !pendingHealthImport;
        healthPreviewButton.disabled = false;
      }
    };
  }

  const profileForm = app.querySelector("#profileForm");
  if (profileForm) {
    profileForm.onsubmit = async event => {
      event.preventDefault();
      if (!renderIsCurrent() || !profileForm.isConnected) return;
      const f = new FormData(profileForm);
      const submit = profileForm.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      const basicPayload = {
        display_name: f.get("display_name"), birth_date: f.get("birth_date") || null,
        sex: f.get("sex"), height_cm: Number(f.get("height_cm")),
        start_weight_kg: Number(f.get("start_weight_kg")), activity_level: f.get("activity_level"),
        updated_at: new Date().toISOString()
      };
      try {
        const write = profile
          ? supabase.from("profiles").update(basicPayload).eq("id", renderUserId).select("id").maybeSingle()
          : supabase.from("profiles").insert({ ...basicPayload, id: renderUserId,
              target_weight_kg: Number(stages.length ? [...stages].sort((a,b)=>a.target_date.localeCompare(b.target_date)).at(-1).target_weight_kg : f.get("start_weight_kg")),
              goal_mode: "lose", target_date: null, weekly_change_kg: null,
              target_body_fat_pct: null, calorie_target_override: null, protein_target_g: null,
              carbs_target_g: null, fat_target_g: null }).select("id").single();
        const {data:saved,error} = await write;
        if (!renderIsCurrent()) return;
        if (error || !saved) throw Error(error?.message || "找不到可更新的個人資料");
        const {data:verified,error:verifyError} = await supabase.from("profiles").select("birth_date,sex,height_cm,start_weight_kg,display_name,activity_level").eq("id",renderUserId).single();
        if (!renderIsCurrent()) return;
        if (verifyError || !verified || Object.entries(basicPayload).filter(([key])=>key!=="updated_at").some(([key,value])=>typeof value==="number"?Number(verified[key])!==value:String(verified[key]??"")!==String(value??""))) throw Error("儲存後驗證失敗，請重新整理確認。");
        showMessage("基本資料已儲存！");
        await showApp();
      } catch(error) { if (renderIsCurrent()) showMessage("儲存失敗："+error.message); }
      finally { if (submit.isConnected) submit.disabled=false; }
    };
  }

  const coachGoalForm = app.querySelector("#coachGoalForm");
  if (coachGoalForm) {
    const readGoalFields = () => {
      const f = new FormData(coachGoalForm);
      const optionalNumber = key => f.get(key)==="" || f.get(key)===null ? null : Number(f.get(key));
      return { goal_mode: f.get("goal_mode"), target_body_fat_pct: optionalNumber("target_body_fat_pct"),
        calorie_target_override: optionalNumber("calorie_target_override"), protein_target_g: optionalNumber("protein_target_g"),
        carbs_target_g: optionalNumber("carbs_target_g"), fat_target_g: optionalNumber("fat_target_g") };
    };
    const status = coachGoalForm.querySelector("#coachGoalStatus");
    const refreshNutritionPreview = () => {
      if (!renderIsCurrent()) return;
      const preview = app.querySelector("#coachGoalPreview");
      if (!preview) return;
      const wasOpen = preview.querySelector(".settings-goal-details")?.open;
      const draft = {...profile,...readGoalFields(),_stages:stages,_weightTrend:coachWeightTrend};
      preview.outerHTML = renderCoachNutritionPreview(calculateNutrition(draft, Number(latestWeight?.weight_kg)||draft.start_weight_kg));
      const updated = app.querySelector("#coachGoalPreview");
      if (wasOpen && updated.querySelector(".settings-goal-details")) updated.querySelector(".settings-goal-details").open = true;
      updated.insertAdjacentHTML("afterbegin", '<p class="coach-draft-label" role="status">未儲存的目標預覽</p>');
      status.textContent = "尚未儲存";
    };
    coachGoalForm.addEventListener("invalid", event => { const details=event.target.closest(".coach-custom-nutrition"); if(details)details.open=true; }, true);
    coachGoalForm.addEventListener("input", refreshNutritionPreview);
    coachGoalForm.addEventListener("change", refreshNutritionPreview);
    coachGoalForm.onsubmit = async event => {
      event.preventDefault();
      if (!renderIsCurrent() || !coachGoalForm.isConnected) return;
      const submit = coachGoalForm.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      const payload = readGoalFields();
      status.textContent = "正在儲存…";
      try {
        const {data:saved,error} = await supabase.from("profiles").update({...payload,updated_at:new Date().toISOString()}).eq("id",renderUserId).select(Object.keys(payload).join(",")).maybeSingle();
        if (!renderIsCurrent()) return;
        if (error || !saved) throw Error(error?.message || "找不到個人資料");
        if (Object.entries(payload).some(([key,value])=>value===null?saved[key]!==null:typeof value==="number"?saved[key]===null||Number(saved[key])!==value:saved[key]!==value)) throw Error("儲存後驗證失敗，請重新整理確認。");
        showMessage("目標設定已儲存！");
        await showApp();
      } catch(error) { if (renderIsCurrent()) status.textContent = "儲存失敗："+error.message; }
      finally { if (submit.isConnected) submit.disabled=false; }
    };
  }

  const stageForm = document.querySelector("#stageForm");

  if (stageForm) {
    const pacePreview = document.querySelector("#stagePacePreview");
    const updateStagePace = () => {
      const stageId = stageForm.elements.stage_id.value;
      const weight = Number(stageForm.elements.target_weight_kg.value);
      const targetDate = stageForm.elements.target_date.value;
      if (!(weight > 0) || !targetDate) {
        pacePreview.textContent = "填入體重與日期後顯示速率參考。";
        return;
      }
      if (stages.some(stage => stage.id !== stageId && stage.target_date === targetDate)) {
        pacePreview.textContent = "這個日期已經有目標階段，請選擇不同日期。";
        return;
      }
      const previous = [...stages]
        .filter(stage => stage.id !== stageId && stage.target_date < targetDate)
        .sort((a, b) => a.target_date.localeCompare(b.target_date)).at(-1);
      pacePreview.textContent = stagePace(
        previous ? Number(previous.target_weight_kg) : Number(latestWeight?.weight_kg) || Number(profile?.start_weight_kg),
        previous?.target_date || homeDate.format(new Date()), weight, targetDate
      );
    };
    stageForm.addEventListener("input", updateStagePace);
    stageForm.addEventListener("change", updateStagePace);
    updateStagePace();
    stageForm.onsubmit = async event => {
      event.preventDefault();
      if (!renderIsCurrent() || !stageForm.isConnected) return;
      const f = new FormData(stageForm);
      const stageId = f.get("stage_id");
      const targetDate = String(f.get("target_date"));
      const stageName = String(f.get("stage_name")).trim();
      if (!stageName) return showMessage("請輸入階段名稱。");
      if (stages.some(stage => stage.id !== stageId && stage.target_date === targetDate)) {
        return showMessage("每個目標階段請設定不同日期。");
      }

      const payload = {
        user_id: renderUserId,
        stage_name: stageName,
        target_weight_kg: Number(f.get("target_weight_kg")),
        target_date: targetDate,
        sort_order: stageId
          ? stages.find(s => s.id === stageId)?.sort_order || stages.length + 1
          : stages.length + 1,
        updated_at: new Date().toISOString()
      };

      const query = stageId
        ? supabase.from("goal_stages").update(payload).eq("id", stageId).eq("user_id",renderUserId)
        : supabase.from("goal_stages").insert(payload);

      const submit = stageForm.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      let saved, error;
      try { ({data:saved,error} = await query.select("id").maybeSingle()); }
      catch(err) { error=err; }
      finally { if (submit.isConnected) submit.disabled=false; }
      if (!renderIsCurrent()) return;
      if (error || !saved) return showMessage(error?.message || "找不到可儲存的階段");

      showMessage(stageId ? "階段已更新！" : "階段已新增！");
      await showApp();
      if (currentUser?.id === renderUserId && currentTab === "coach") { const panel = app.querySelector("#coachStagePanel"); if (panel) panel.open = true; }
    };

    document.querySelector("#cancelStage").onclick = () => {
      stageForm.reset();
      stageForm.elements.stage_id.value = "";
      document.querySelector("#stageSubmit").textContent = "新增階段";
      document.querySelector("#cancelStage").style.display = "none";
      updateStagePace();
    };

    document.querySelectorAll(".edit-stage").forEach(button => {
      button.onclick = () => {
        const stage = stages.find(s => s.id === button.dataset.id);
        if (!stage) return;

        stageForm.elements.stage_id.value = stage.id;
        stageForm.elements.stage_name.value = stage.stage_name;
        stageForm.elements.target_weight_kg.value = stage.target_weight_kg;
        stageForm.elements.target_date.value = stage.target_date;
      updateStagePace();

        document.querySelector("#stageSubmit").textContent = "儲存修改";
        document.querySelector("#cancelStage").style.display = "block";

        stageForm.scrollIntoView({ behavior: "smooth" });
      };
    });

    document.querySelectorAll(".delete-stage").forEach(button => {
      button.onclick = async () => {
        if (!renderIsCurrent() || button.disabled || !confirm("確定要刪除這個階段嗎？")) return;
        button.disabled = true;

        let saved,error;
        try { ({data:saved,error} = await supabase.from("goal_stages").delete().eq("id",button.dataset.id).eq("user_id",renderUserId).select("id").maybeSingle()); }
        catch(err) { error=err; }
        finally { if (button.isConnected) button.disabled=false; }
        if (!renderIsCurrent()) return;
        if (error || !saved) return showMessage(error?.message || "找不到可刪除的階段");

        showMessage("階段已刪除。");
        await showApp();
        if (currentUser?.id === renderUserId && currentTab === "coach") { const panel = app.querySelector("#coachStagePanel"); if (panel) panel.open = true; }
      };
    });
  }

  if (pageReady && currentTab === "meals") {
    let planRequest = null;
    const diaryPlan = () => {
      return planRequest ??= startupDeadline(Promise.all([loadProfile(analyticsUser), loadStages(analyticsUser)]), 10000, "飲食設定讀取逾時")
        .catch(error => {planRequest = null; throw error;});
    };
    const goal = async selected => {
      if (navigator.onLine === false) return {unavailable:true};
      // Share the profile snapshot only within this diary and retry failed reads.
      const today = homeDate.format(new Date());
      const reference = selected > today ? today : selected;
      const [[diaryProfile, diaryStages], weightTrend, weight] = await startupDeadline(Promise.all([
        diaryPlan(),
        loadNutritionTrend(supabase, analyticsUser, reference).catch(() => null),
        loadWeightAsOfDate(analyticsUser, reference)
      ]), 10000, "目標讀取逾時");
      return calculateNutrition({ ...diaryProfile, _stages: diaryStages, _weightTrend: weightTrend }, weight, reference);
    };
    const diaryRoot = app.querySelector("#mealDiary");
    if (diaryRoot) diaryRoot.dataset.msjSelectedDate = diarySelection || homeDate.format(new Date());
    pageModules.initMealSuite(supabase, analyticsUser, {
      monthGoals:days=>monthlyNutritionGoals(analyticsUser,days,diaryPlan),
      selectedDate: diarySelection,
      onDateChange: date => {
        diarySelection = date;
        if (diaryRoot) diaryRoot.dataset.msjSelectedDate = date;
      },
      goal
    });
    pageModules.mountDiaryQuickActions();
    pageModules.mountDiaryNutritionCharts(supabase, analyticsUser);
    if (mealDeepLink) {
      if(mealDeepLink==='open-drafts')diaryRoot?.querySelector('#diaryDrafts')?.click();
      else if (mealDeepLink === 'nutrition-summary'||mealDeepLink==='review-missing') openDiaryNutritionAfterRender(mealDeepLink==='review-missing');
      else openMealGroupAfterRender(mealDeepLink);
      mealDeepLink = null;
    }
  }

}

// Home nutrition deep link: wait for the selected day's actual intake to
// render, then skip the diary calendar and quick actions. This also works
// when the selected Home date is in the past.
function openDiaryNutritionAfterRender(reviewMissing=false) {
  const root = document.getElementById('mealDiary');
  const summary = root?.querySelector('#diarySummary');
  if (!root || !summary) return;

  // Visually match the natural padding below the iPhone status/header area.
  const topOffset = 82;
  let finished = false;
  let userInteracted = false;
  let alignmentStarted = false;
  const pending = new Set();

  const clearPending = () => {
    for (const id of pending) clearTimeout(id);
    pending.clear();
  };
  const clear = () => {
    if (finished) return;
    finished = true;
    observer.disconnect();
    clearPending();
    document.removeEventListener('touchstart', cancelOnInteraction, true);
    document.removeEventListener('pointerdown', cancelOnInteraction, true);
    document.removeEventListener('wheel', cancelOnInteraction, true);
    document.removeEventListener('keydown', cancelOnInteraction, true);
  };
  function cancelOnInteraction() { userInteracted = true; clear(); }
  // Once the target is visible, never pull the page back while the person is
  // trying to scroll or tap a meal.
  document.addEventListener('touchstart', cancelOnInteraction, {capture:true, passive:true});
  document.addEventListener('pointerdown', cancelOnInteraction, {capture:true, passive:true});
  document.addEventListener('wheel', cancelOnInteraction, {capture:true, passive:true});
  document.addEventListener('keydown', cancelOnInteraction, true);

  function align() {
    if (finished || userInteracted || !root.isConnected) { clear(); return; }
    const missing=reviewMissing&&summary.querySelector('.diary-missing-meals');
    const card=missing||summary.querySelector('.diary-calorie-summary');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const distance = rect.top - topOffset;
    // Calculate against the actual calorie card: scrolling to the heading
    // leaves an unwanted title and blank space above the content.
    if (Math.abs(distance) > 3) {
      const desired = Math.max(0, window.scrollY + distance);
      window.scrollTo({left:window.scrollX, top:desired, behavior:'instant'});
    }
  }
  function scheduleAlignment() {
    if (finished || userInteracted) return;
    requestAnimationFrame(() => requestAnimationFrame(align));
    // Safari can restore the old scroll position after the first frame;
    // deferred nutrition targets can also change the document height.
    for (const delay of [120, 350, 700]) {
      const timer = setTimeout(() => {
        pending.delete(timer);
        align();
        if (delay === 700) clear();
      }, delay);
      pending.add(timer);
    }
  }
  function observeSummary() {
    if (finished || alignmentStarted || !root.isConnected) return;
    if (!summary.querySelector('.diary-calorie-summary')) return;
    if(reviewMissing){
      const details=summary.querySelector('.diary-missing-meals');
      if(details)details.open=true;
    }
    alignmentStarted = true;
    // Let the daily meal list and mini charts paint before the first scroll.
    scheduleAlignment();
  }
  const observer = new MutationObserver(observeSummary);
  observer.observe(summary, {childList:true});
  observeSummary();
  const deadline = setTimeout(() => { clear(); }, 6500);
  pending.add(deadline);
}

let authRevision = 0;
let authSessionId = null;
function sessionId(session) {
  // Used only to invalidate UI consent, never for authentication or access control.
  try { const part = session?.access_token?.split(".")[1]; return part ? JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))).session_id || null : null; } catch { return null; }
}
function applySessionUser(nextUser, nextSessionId = null) {
  const oldId = currentUser?.id;
  const nextId = nextUser?.id;
  if (oldId !== nextId || (authSessionId && nextSessionId && authSessionId !== nextSessionId)) msjConsent.clear();
  if (oldId !== nextId) {
    appRenderGeneration++;
    profile = null; stages = []; latestWeight = null;
    pendingHealthImport = null; pendingFoodPhoto = null; pendingFoodAnalysis = null;
    if (oldId) {
      diarySelection = null; mealDeepLink = null; activityDeepLink = null; weightDeepLink = null; coachDeepLinkDate = null; overviewDate = null;
      currentTab = "home"; settingsReturnTab = "home"; passwordRecovery = false;
      saveCurrentTab("home");
      // Remove previous account's view immediately, before any new data loads.
      app.replaceChildren();
    }
  }
  currentUser = nextUser;
  authSessionId = nextSessionId;
  if(nextId&&!isNativeIOS()){try{const pending=JSON.parse(sessionStorage.getItem("msj-identity-pending-v1")||"null");if(pendingIdentityForUser(pending,nextId)){currentTab="settings";saveCurrentTab("settings");}}catch{}}
}
async function refresh() {
  const revision = authRevision;
  let result;
  try { result = await startupDeadline(supabase.auth.getSession(), 10000, "登入驗證逾時"); } catch (error) { result = { error }; }
  if (revision !== authRevision) return;
  if (result?.error || !result?.data) {
    // Read failure is not a confirmed logout. Keep persisted credentials and drafts untouched.
    appRenderGeneration++;
    app.innerHTML = `<div class="login-page"><div class="login-brand msj-mascot-brand" aria-hidden="true"><img src="/diet-mascot.svg" width="108" height="80" alt=""></div><h1>暫時無法確認登入</h1><p role="status">請檢查網路後重試。這不代表帳號已登出，紀錄與草稿不會被清除。</p><button type="button" id="msjRetrySession">重新連線</button></div>`;
    app.querySelector('#msjRetrySession').onclick = event => {event.currentTarget.disabled=true;void refresh();};
    return;
  }
  applySessionUser(result.data.session?.user || null, sessionId(result.data.session));
  await showApp();
}

supabase.auth.onAuthStateChange((event, session) => {
  const nextUser = session?.user || null;
  const nextSessionId = sessionId(session);
  const sameUser = currentUser?.id && currentUser.id === nextUser?.id;
  const sameSession = !authSessionId || !nextSessionId || authSessionId === nextSessionId;
  applySessionUser(nextUser, nextSessionId);
  if (event === "SIGNED_OUT" || event === "USER_UPDATED" || event === "PASSWORD_RECOVERY") msjConsent.clear();
  if (event === "PASSWORD_RECOVERY") {
    passwordRecovery = true;
    currentTab = "settings";
    saveCurrentTab("settings");
  }
  // Supabase can emit SIGNED_IN again when focusing the same session. Do not
  // reset consent or re-render a form in progress for that notification.
  if (sameUser && sameSession && (event === "TOKEN_REFRESHED" || event === "SIGNED_IN")) return;
  const revision = ++authRevision;
  // Leave the auth callback before starting other Supabase operations.
  setTimeout(() => { if (revision === authRevision) void showApp(); }, 0);
});

void refresh();
