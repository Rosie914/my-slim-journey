// Date strings are civil dates in Taipei. Do not derive weekdays from local midnight.
export function dayCaption(date,today) {
  const [year,month,day]=date.split('-');
  const weekday='日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()];
  if(year!==today.slice(0,4))return `${year}/${month}/${day}${weekday?' 週'+weekday:''}`;
  return `${Number(month)} 月 ${Number(day)} 日 · ${date===today?'今天':'週'+weekday}`;
}

export function dateToolbar(prefix) {
  const diary=prefix==='diary';
  return `<div class="date-toolbar" role="group" aria-label="日期選擇">
    <button type="button" id="${prefix}Previous" class="date-step" data-day-change="-1" aria-label="前一天"></button>
    <button type="button" id="${prefix}${diary?'CalendarToggle':'Month'}" class="date-trigger" aria-live="polite" aria-atomic="true" aria-expanded="false"
      aria-controls="${prefix}${diary?'CalendarGrid':'Calendar'}"></button>
    <button type="button" id="${prefix}Next" class="date-step" data-day-change="1" aria-label="後一天"></button>
    <button type="button" id="${prefix}Today" class="date-today" aria-label="回到今天" hidden>今天</button>
  </div>`;
}

export function paintDateToolbar(toggle,selected,today,open,month) {
  const bar=toggle.parentElement;
  const caption=open?`${month.slice(0,4)} 年 ${Number(month.slice(5))} 月`:dayCaption(selected,today);
  toggle.textContent=caption;
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',caption+(open?'，收合月曆':'，展開月曆'));
  bar.dataset.mode=open?'month':'day';
  const [prev,next]=bar.querySelectorAll('.date-step');
  prev.setAttribute('aria-label',open?'上一個月':'前一天');
  next.setAttribute('aria-label',open?'下一個月':'後一天');
  bar.querySelector('.date-today').hidden=selected===today&&(!open||month===today.slice(0,7));
}

// Temporary, per-view input only. No storage of unsubmitted measurements.
export function measurementDrafts(form) {
  const entries=new Map();
  const {weight_kg:weight,body_fat_pct:fat}=form.elements;
  return {
    remember(date) {
      if(form.dataset.editId)return;
      if(weight.value||fat.value)entries.set(date,[weight.value,fat.value]);
      else entries.delete(date);
    },
    restore(date) {
      [weight.value,fat.value]=entries.get(date)??['',''];
    },
    saved(date) {entries.delete(date);}
  };
}
