import {aggregatePeriod,dayTW,shift} from './period-report.mjs';
import {normalizeFood} from './food-memory.mjs';

const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const md=d=>d.slice(5).replace('-','/');
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const metrics={protein:['蛋白質','protein_g','g'],calories:['熱量','calories','kcal']};

// Match the report's per-nutrient denominator. Never mix partial days into a ranking.
export function coachWeek(meals,end){
  const start=shift(end,-7),period=aggregatePeriod(start,end,{meals}),sources={};
  for(const [metric,[,field]] of Object.entries(metrics)){
    const valid=new Set(period.daily.filter(row=>row[metric]!=null).map(row=>row.day));
    const groups=new Map();
    for(const meal of meals){
      if(meal.source==='planned'||!Number.isFinite(Date.parse(meal.eaten_at)))continue;
      const day=dayTW(meal.eaten_at);
      if(!valid.has(day))continue;
      for(const item of meal.meal_items||[]){
        const key=normalizeFood(item.food_name),amount=Number(item[field]);
        if(!key||!(amount>0))continue;
        const r=groups.get(key)||{name:item.food_name,total:0,days:new Set(),latest:day};
        r.total+=amount;r.days.add(day);
        if(day>r.latest)r.latest=day;
        groups.set(key,r);
      }
    }
    sources[metric]=[...groups.values()].sort((a,b)=>b.total-a.total||b.days.size-a.days.size||b.latest.localeCompare(a.latest))
      .slice(0,3).map(r=>({...r,days:r.days.size}));
  }
  return {...period,sources,start,end};
}

export function sourceReview(week){
  if(!week.mealDays)return '';
  const choices=Object.keys(metrics),initial=week.sources.protein.length?'protein':'calories';
  if(!week.sources[initial].length)return '';
  const buttons=choices.map(k=>`<button type="button" data-coach-metric="${k}" aria-pressed="${initial===k}">${metrics[k][0]}</button>`).join('');
  const sections=choices.map(key=>{
    const [label,,unit]=metrics[key],rows=week.sources[key],days=week.summary[key].days;
    return `<div data-coach-rows="${key}" ${key===initial?'':'hidden'}>
      <small>${md(week.start)} – ${md(shift(week.end,-1))} · ${days} 天有完整${label}數值</small>
      ${rows.length?rows.map(r=>`<button type="button" data-source-day="${r.latest}">
        <b>${esc(r.name)}</b><span>${fmt.format(r.total)} ${unit}</span>
        <small>吃過 ${r.days} 天 · 最近 ${md(r.latest)} ›</small>
      </button>`).join(''):'<p>還沒有可列出的食物。</p>'}
    </div>`;
  }).join('');
  return `<details class="coach-sources"><summary>我的主要食物來源</summary>
    <div class="coach-switch">${buttons}</div>${sections}
    <small>依已記錄的合計量列出前三名。點食物可看最近一次列入計算的餐點。</small></details>`;
}

export function bindSources(anchor,openDay){
  const panel=anchor.querySelector('.coach-sources');
  if(!panel)return;
  panel.onclick=event=>{
    const btn=event.target.closest('button');
    if(!btn)return;
    if(btn.dataset.sourceDay){openDay?.(btn.dataset.sourceDay);return;}
    const key=btn.dataset.coachMetric;
    for(const b of panel.querySelectorAll('[data-coach-metric]'))b.setAttribute('aria-pressed',String(b===btn));
    for(const slot of panel.querySelectorAll('[data-coach-rows]'))slot.hidden=slot.dataset.coachRows!==key;
  };
}
