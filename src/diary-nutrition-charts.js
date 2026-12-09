// Nutrition visualization for the existing diary, without changing its write or edit paths.
// Uses the same authenticated Supabase client as the main app (read-only query).
// A meal-type chart shows P/C/F *energy* shares, not the misleading ratio of grams.

const TYPES = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '點心', other: '其他' };
const MACROS = [
  { key: 'protein_g', name: '蛋白質', short: 'P', factor: 4, tone: 'protein' },
  { key: 'carbs_g', name: '碳水', short: 'C', factor: 4, tone: 'carbs' },
  { key: 'fat_g', name: '脂肪', short: 'F', factor: 9, tone: 'fat' },
];
const number = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 1 });
const valid = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
const val = value => valid(value) ? Number(value) : null;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const amount = value => value === null ? '—' : number.format(value);
const kcal = value => value === null ? '— kcal' : `${amount(value)} kcal`;
const grams = value => value === null ? '—' : `${amount(value)} g`;

export function nutritionTotals(items) {
  // A missing value is unknown, not 0. All grouped metrics are complete-only.
  const list = Array.isArray(items) ? items : [];
  const total = key => list.length && list.every(item => val(item[key]) !== null)
    ? list.reduce((sum, item) => sum + Number(item[key]), 0) : null;
  return {
    calories: total('calories'),
    protein_g: total('protein_g'),
    carbs_g: total('carbs_g'),
    fat_g: total('fat_g'),
    fiber_g: total('fiber_g'),
    sugar_g: total('sugar_g'),
    sodium_mg: total('sodium_mg'),
  };
}

export function macroEnergyShares(totals) {
  if (MACROS.some(macro => val(totals[macro.key]) === null)) return null;
  const energies = MACROS.map(macro => Number(totals[macro.key]) * macro.factor);
  const all = energies.reduce((sum, n) => sum + n, 0);
  if (!(all > 0)) return null;
  return energies.map(n => n / all * 100);
}

function macroChips(totals, compact = false) {
  return `<div class="msj-macro-chips ${compact ? 'is-compact' : ''}" aria-label="三大營養素">
    ${MACROS.map(macro => `<span class="msj-macro-chip ${macro.tone}"><i aria-hidden="true"></i><span>${compact ? macro.short : macro.name}</span><b>${esc(grams(val(totals[macro.key])))}</b></span>`).join('')}
  </div>`;
}

function stackBar(totals, small = false) {
  const shares = macroEnergyShares(totals);
  if (!shares) return `<p class="msj-macro-unavailable">${MACROS.some(macro => val(totals[macro.key]) === null) ? '營養資料未填完整，暫不顯示比例。' : '目前無可換算的三大營養素熱量。'}</p>`;
  const details = MACROS.map((macro, i) => `${macro.name}約 ${number.format(shares[i])}%`).join('、');
  return `<div class="msj-macro-stacked ${small ? 'is-small' : ''}" role="img" aria-label="三大營養素熱量比例：${esc(details)}">
    ${MACROS.map((macro, i) => `<span class="${macro.tone}" style="width:${shares[i].toFixed(3)}%" aria-hidden="true"></span>`).join('')}
  </div>`;
}

function groupSummary(items, plannedOnly) {
  const totals = nutritionTotals(items);
  return `<section class="msj-meal-nutrition" aria-label="本餐三大營養素">
    <div class="msj-meal-nutrition-label"><strong>${plannedOnly ? '預計餐點營養組成' : '本餐營養組成'}</strong><span>${esc(kcal(totals.calories))}</span></div>
    ${macroChips(totals)}
    ${stackBar(totals)}
    <small class="msj-macro-explainer">三大營養素的熱量比例 · 蛋白質與碳水每克 4 kcal、脂肪每克 9 kcal</small>
  </section>`;
}

const sourceLabels = {ai_estimate:'AI 估算',manual:'手動輸入',favorite:'常吃食物',brand_label:'品牌營養標示',food_database:'食物資料庫'};
function itemDetails(item) {
  const totals = nutritionTotals([item]);
  const details = [
    {label:'份量',value:item.quantity ? String(item.quantity) : item.serving_weight_g != null ? `${amount(val(item.serving_weight_g))} g` : '未填寫'},
    {label:'纖維',value:grams(val(item.fiber_g))},
    {label:'糖',value:grams(val(item.sugar_g))},
    {label:'鈉',value:val(item.sodium_mg) === null ? '—' : `${amount(val(item.sodium_mg))} mg`},
  ];
  if (item.nutrition_source && sourceLabels[item.nutrition_source]) {
    details.push({label:'營養來源',value:sourceLabels[item.nutrition_source]});
  }
  return `<div class="msj-food-extra">
    ${stackBar(totals, true)}
    <dl>${details.map(detail => `<div><dt>${esc(detail.label)}</dt><dd>${esc(detail.value)}</dd></div>`).join('')}</dl>
    <small>未填的營養數值以「—」顯示，不代表 0。營養比例依 4／4／9 kcal 換算。</small>
  </div>`;
}

function mealItemsMarkup(items) {
  if (!items.length) return '';
  return `<div class="msj-meal-food-items" aria-label="食物營養明細">
    ${items.map((item, index) => {
      const single = items.length === 1;
      return `<details class="msj-food-nutrient">
        <summary>
          <div class="msj-food-summary-top"><span class="msj-food-summary-name">${single ? '營養素明細' : esc(item.food_name || `食物 ${index+1}`)}</span><b>${esc(kcal(val(item.calories)))}</b></div>
          ${macroChips(item, true)}
          <span class="msj-food-open-label">更多營養資訊 <span aria-hidden="true">⌄</span></span>
        </summary>
        ${itemDetails(item)}
      </details>`;
    }).join('')}
  </div>`;
}

function taipeiToday() {
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
function nextDay(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0,10);
}
function midnight(date) { return new Date(date + 'T00:00:00+08:00').toISOString(); }
function chosenDate(diary) {
  // The diary hides its calendar after selecting a day, retaining the old
  // aria-pressed state in the hidden grid. Read the actual state instead.
  return diary.dataset.msjSelectedDate ||
    diary.querySelector('.diary-day[aria-pressed="true"]')?.getAttribute('data-date') || null;
}

// Reuse the saved diary date to render progress bars for historical records.
// Historical targets are explicitly marked as today's reference: previous
// snapshots of targets are not available, so don't imply old targets are known.
function renderPastDayProgress(diary, rows, selected, goal) {
  if (selected >= taipeiToday() || !goal?.ready) return;
  const summary = diary.querySelector('#diarySummary');
  if (!summary?.querySelector('.diary-macro-list') || summary.querySelector('[data-target-reference]')) return;
  const items = rows.filter(row => row.source !== 'planned').flatMap(row => row.meal_items || []);
  const totals = nutritionTotals(items);
  const list = [...summary.querySelectorAll('.diary-macro-row')];
  const specs = [
    { key:'protein_g', target:goal.protein, name:'蛋白質', tone:'sage' },
    { key:'carbs_g', target:goal.carbs, name:'碳水', tone:'lavender' },
    { key:'fat_g', target:goal.fat, name:'脂肪', tone:'rose' },
  ];
  specs.forEach((spec,index) => {
    const row = list[index];
    const actual = totals[spec.key];
    const target = Number(spec.target);
    if (!row || actual === null || !(target > 0) || !Number.isFinite(target)) return;
    const heading = row.querySelector(':scope > div:first-child > span');
    if (heading) heading.textContent = `${amount(actual)} / ${amount(target)} g`;
    if (row.querySelector('.diary-macro-meter')) return;
    const percent = actual / target * 100;
    const scale = Math.max(125, Math.ceil(percent / 25) * 25);
    const fill = Math.min(percent, 100) * 100 / scale;
    const overflow = Math.max(0, percent - 100) * 100 / scale;
    const meter = document.createElement('div');
    meter.className = `diary-macro-meter ${spec.tone}`;
    meter.setAttribute('role', 'img');
    meter.setAttribute('aria-label', `${spec.name} ${amount(actual)} 公克，目前目標參考 ${amount(target)} 公克`);
    meter.innerHTML = `<span class="diary-macro-fill" style="width:${fill}%"></span>${overflow ? `<span class="diary-macro-overflow" style="width:${overflow}%"></span>` : ''}<i style="left:${10000/scale}%" aria-hidden="true"></i>`;
    row.append(meter);
  });
  const intake = totals.calories, energyTarget = Number(goal.calorieTarget);
  if (intake !== null && Number.isFinite(energyTarget) && energyTarget > 0 && !summary.querySelector('.diary-energy')) {
    const scale = Math.max(intake, energyTarget * 1.25);
    const meter = document.createElement('div');
    meter.className = 'diary-energy';
    meter.setAttribute('role','img');
    meter.setAttribute('aria-label', `歷史攝取 ${amount(intake)} kcal，目前每日熱量目標參考 ${amount(energyTarget)} kcal`);
    meter.innerHTML = `<span style="width:${100*Math.min(intake,energyTarget)/scale}%"></span><span class="diary-energy-extra" style="width:${100*Math.max(0,intake-energyTarget)/scale}%"></span><i style="left:${100*energyTarget/scale}%"></i>`;
    summary.append(meter);
  }
  if (!summary.querySelector('.msj-history-target-caption')) {
    const p=document.createElement('p');
    p.className='diary-note msj-history-target-caption';
    p.textContent='歷史日期的進度條以目前設定目標作參考，非當日保存的原始目標；未填營養素不計為 0。';
    summary.append(p);
  }
}

// A compact day switcher, next to the existing calendar label. It uses the
// diary's own calendar actions (and thus its existing Supabase loading flow).
function shiftDate(date, offset) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const value = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(value.getTime())) return null;
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0,10);
}

function mountDiaryDayNavigation(diary) {
  const label = diary.querySelector('#diarySelected');
  const toolbar = diary.querySelector('.diary-calendar-footer');
  const calendar = diary.querySelector('#diaryCalendarGrid');
  const toggle = diary.querySelector('#diaryCalendarToggle');
  if (!label || !toolbar || !calendar || !toggle || diary.querySelector('.msj-day-nav')) return;
  const nav=document.createElement('div');
  nav.className='msj-day-nav';
  nav.setAttribute('role','group');
  nav.setAttribute('aria-label','切換飲食日期');
  nav.innerHTML='<button type="button" data-day-change="-1" aria-label="前一天" title="前一天">‹</button><button type="button" data-day-change="1" aria-label="後一天" title="後一天">›</button>';
  nav.insertBefore(label, nav.lastElementChild);
  toolbar.prepend(nav);

  const overview=diary.querySelector('.diary-overview');
  const mealsHost=diary.querySelector('#diaryMeals');
  let releasePendingScroll=null;

  function jump(offset) {
    // Do not change the day while editing or selecting meals for copying.
    if (diary.querySelector('dialog[open], #diaryCopy:not([hidden])')) return;
    const current=chosenDate(diary);
    const target=shiftDate(current,offset);
    if (!target || !/^\d{4}-\d{2}-\d{2}$/.test(target) || target===current || !overview || !mealsHost) return;
    if (typeof calendar.onclick !== 'function') return;

    // Keep the diary the same height while its native loader briefly replaces
    // the meal list with a small loading message. Without this, iOS Safari
    // clamps scrollY upward before the new meal entries arrive.
    if (releasePendingScroll) releasePendingScroll(false);
    const previousY=window.scrollY;
    const previousX=window.scrollX;
    const previousHeight=Math.ceil(overview.getBoundingClientRect().height);
    overview.style.minHeight=`${Math.max(previousHeight,parseFloat(overview.style.minHeight)||0)}px`;

    // Reuse the original calendar's date-selection handler *without opening*
    // the hidden calendar. Its handler owns all date state, marker queries,
    // stale-request protection, and the meal data loading flow. A detached
    // button is enough for the delegated handler, even across month boundaries.
    const dateButton=document.createElement('button');
    dateButton.dataset.date=target;
    // Native diary handler focuses the month toggle after selection. Doing so
    // during a swipe forcibly scrolls the iPhone to the top. Suppress only
    // that programmatic focus during this one delegated call.
    const originalFocus=toggle.focus;
    toggle.focus=function() {};
    try {
      calendar.onclick({target:dateButton});
    } finally {
      delete toggle.focus;
    }

    window.scrollTo(previousX,previousY);
    let released=false;
    let timer=null;
    const observer=new MutationObserver(() => {
      if (chosenDate(diary)!==target) return;
      if (mealsHost.textContent.includes('載入餐點中')) return;
      // Allow read-only nutrient chart decoration to finish this paint.
      requestAnimationFrame(() => requestAnimationFrame(() => finish(true)));
    });
    const finish=restore => {
      if (released) return;
      released=true;
      observer.disconnect();
      clearTimeout(timer);
      if (restore && diary.isConnected) {
        if (chosenDate(diary)===target) window.scrollTo(previousX,previousY);
        overview.style.minHeight='';
        // On a much shorter day Safari may clamp to the nearest scrollable
        // position; it should never jump to the calendar merely from focus.
      }
      if (releasePendingScroll===finish) releasePendingScroll=null;
    };
    releasePendingScroll=finish;
    observer.observe(mealsHost,{childList:true});
    timer=setTimeout(()=>finish(true),3000);
    if (!mealsHost.textContent.includes('載入餐點中')) {
      requestAnimationFrame(() => requestAnimationFrame(() => finish(true)));
    }
  }
  nav.addEventListener('click',event=>{
    const button=event.target.closest('[data-day-change]');
    if (button) jump(Number(button.dataset.dayChange));
  });

  // Horizontal swipe across the meal overview switches days. Vertical scroll
  // and native controls remain untouched; this is intentionally passive.
  if (!overview) return;
  let start=null;
  overview.addEventListener('touchstart',event=>{
    const interactive=event.target?.closest?.('button,a,input,textarea,select,summary,label,[contenteditable="true"]');
    start=event.touches.length===1 && !interactive
      ? {x:event.touches[0].clientX,y:event.touches[0].clientY,time:Date.now()} : null;
  },{passive:true});
  overview.addEventListener('touchcancel',()=>{start=null;},{passive:true});
  overview.addEventListener('touchend',event=>{
    if (!start || event.changedTouches.length!==1) {start=null;return;}
    const dx=event.changedTouches[0].clientX-start.x;
    const dy=event.changedTouches[0].clientY-start.y;
    const duration=Date.now()-start.time;
    start=null;
    if (duration<1100 && Math.abs(dx)>=55 && Math.abs(dx)>1.6*Math.abs(dy)) {
      jump(dx<0 ? 1 : -1);
    }
  },{passive:true});
}

/**
 * Called once per diary mount. Re-reads only that selected date after the existing
 * diary has rendered; all writes, meal editing and deletion stay in meal-suite.js.
 */
export function mountDiaryNutritionCharts(db, uid, options = {}) {
  const diary = document.getElementById('mealDiary');
  const host = diary?.querySelector('#diaryMeals');
  if (!host || !db || !uid || host.dataset.msjNutritionMounted === 'true') return;
  host.dataset.msjNutritionMounted = 'true';
  mountDiaryDayNavigation(diary);
  let resolvedGoal = null;
  // The regular diary renders immediately; the nutrition target may load later.
  // Never block the meal list while waiting for the goal.
  if (options.goal) Promise.resolve(options.goal).then(goal => {
    resolvedGoal = goal;
    schedule();
  }).catch(() => {});
  let seq = 0;
  let memoDate = null;
  let memoRows = null;
  let scheduled = false;

  function decorate(rows, date) {
    if (!host.isConnected || chosenDate(diary) !== date) return;
    const today = taipeiToday();
    const byId = new Map(rows.map(meal => [String(meal.id), meal]));
    const groups = [...host.querySelectorAll('.diary-meal-group')];
    for (const group of groups) {
      const mealNodes = [...group.querySelectorAll(':scope > details > .diary-entry')];
      const linked = mealNodes.map(node => ({
        node, meal: byId.get(node.querySelector('[data-meal-action][data-id]')?.getAttribute('data-id'))
      })).filter(entry => entry.meal);
      if (!linked.length) continue;
      // Historical/today actuals are kept separate from scheduled future meals.
      const actuals = linked.filter(({meal}) => date > today ? meal.source === 'planned' : meal.source !== 'planned');
      const renderRows = actuals.length ? actuals : linked.filter(({meal}) => meal.source === 'planned');
      const items = renderRows.flatMap(({meal}) => meal.meal_items || []);
      if (items.length) {
        const heading = group.querySelector(':scope > .diary-meal-heading');
        if (heading && !group.querySelector(':scope > .msj-meal-nutrition')) {
          const wrapper = document.createElement('div');
          wrapper.innerHTML = groupSummary(items, renderRows.every(({meal}) => meal.source === 'planned'));
          heading.after(wrapper.firstElementChild);
        }
      }
      for (const {node, meal} of linked) {
        if (node.nextElementSibling?.classList.contains('msj-meal-food-items')) continue;
        const markup = mealItemsMarkup(meal.meal_items || []);
        if (!markup) continue;
        const holder = document.createElement('div');
        holder.innerHTML = markup;
        node.after(holder.firstElementChild);
      }
    }
  }

  async function refresh() {
    scheduled = false;
    const date = chosenDate(diary);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !host.querySelector('.diary-meal-group')) return;
    const version = ++seq;
    try {
      let rows = memoDate === date ? memoRows : null;
      if (!rows) {
        const {data,error} = await db.from('meals')
          .select('id,meal_type,source,eaten_at,meal_items(food_name,quantity,serving_weight_g,calories,protein_g,carbs_g,fat_g,fiber_g,sugar_g,sodium_mg,nutrition_source)')
          .eq('user_id', uid)
          .gte('eaten_at', midnight(date)).lt('eaten_at', midnight(nextDay(date)))
          .order('eaten_at').order('id');
        if (error) throw error;
        rows = data || [];
        memoDate = date;
        memoRows = rows;
      }
      if (version !== seq || !host.isConnected || chosenDate(diary) !== date) return;
      decorate(rows, date);
      renderPastDayProgress(diary, rows, date, resolvedGoal);
    } catch (err) {
      if (version !== seq || !host.isConnected) return;
      const heading = host.querySelector('.diary-meal-group > .diary-meal-heading');
      if (heading && !host.querySelector('.msj-meal-fetch-note')) {
        const note = document.createElement('p');
        note.className = 'msj-meal-fetch-note';
        note.setAttribute('role', 'status');
        note.textContent = '營養圖表暫時讀取失敗，原本的餐點檢視與編輯仍可使用。';
        heading.after(note);
      }
      console.warn('Diary nutrition read failed', err?.message || err);
    }
  }

  function schedule() {
    // A full diary rerender can reuse the same date, but meal records may have changed.
    memoDate = null;
    memoRows = null;
    seq++;
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(refresh);
    }
  }
  const observer = new MutationObserver(mutations => {
    if (mutations.some(mutation => mutation.type === 'childList')) schedule();
  });
  observer.observe(host, {childList:true, subtree:false});
  // The native diary load is async. It may already have populated the DOM.
  schedule();
  const disconnectIfGone = new MutationObserver(() => {
    if (!diary.isConnected) {observer.disconnect();disconnectIfGone.disconnect();}
  });
  // Watch the app root for tab replacement, not the diary's nested charts.
  const app = document.querySelector('#app');
  if (app) disconnectIfGone.observe(app, {childList:true});
}

export const __macroChartTest = {nutritionTotals,macroEnergyShares,groupSummary,mealItemsMarkup};
