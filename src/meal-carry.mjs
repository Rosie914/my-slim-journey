import {normalizeFood} from './food-memory.mjs';
import {dayTW,shift} from './period-report.mjs';

const fields=['food_name','quantity','serving_weight_g','calories','protein_g','carbs_g','fat_g','sugar_g','fiber_g','sodium_mg','nutrition_source','confidence'];
const dated=at=>Number.isFinite(Date.parse(at))?dayTW(at):'';

// Previous calendar day in Taipei, including month and year boundaries.
// Never send a source photo, old notes, owner or identifiers into the new meal.
export function priorFoods(rows,target,type){
  const previous=shift(target,-1);
  const result=[];
  for(const m of rows){
    if(m.source==='planned'||m.meal_type!==type||dated(m.eaten_at)!==previous)continue;
    for(const food of m.meal_items||[]){
      if(!normalizeFood(food?.food_name))continue;
      result.push(Object.fromEntries(fields.map(key=>[key,food[key]??null])));
    }
  }
  return result;
}
export function lunchAfter(meal,today){
  const day=meal?.meal_type==='dinner'&&dated(meal.eaten_at);
  return shift(day||today,1);
}
export function waitingMeals(jobs,date){
  return jobs.flatMap(job=>Array.isArray(job.meals)?job.meals:[])
    .filter(m=>dated(m?.eaten_at)===date&&Array.isArray(m.items))
    .map(m=>({meal_type:m.meal_type,meal_items:m.items}));
}
export function repeatedIndexes(items){
  const names=new Set(),repeated=new Set();
  for(const [i,food] of items.entries()){
    const key=normalizeFood(food.food_name);
    if(names.has(key))repeated.add(i);
    if(key)names.add(key);
  }
  return repeated;
}
export function carryEntry(type,date,items){
  return {meal_type:type,eaten_at:new Date(date+'T12:00:00+08:00').toISOString(),
    source:'planned',meal_items:items,notes:null};
}

// Keep the editor mounted. A cancelled selection must not discard its meal,
// chosen time, pending photos or search text.
export function carryPanel({dialog,body,root,date,source,heading,subtitle,button,onPick,localRows}){
  const title=dialog.querySelector('#diaryDialogTitle'),caption=dialog.querySelector('#diaryDialogDate');
  const host=document.createElement('section');
  host.className='day-copy carry-choices';
  const old={title:title.textContent,caption:caption.textContent,top:dialog.scrollTop};
  host.innerHTML=(onPick?'<button type="button" data-carry-back>‹ 返回這餐</button>':'')+
    '<form class="meal-repeat"></form>';
  if(root)root.hidden=true;
  body.prepend(host);title.textContent=heading;caption.textContent=subtitle;dialog.scrollTop=0;
  const live=()=>host.isConnected&&dialog.open&&body.contains(host);
  function back(){
    if(!live()||!root)return;
    host.remove();root.hidden=false;
    title.textContent=old.title;caption.textContent=old.caption;
    dialog.scrollTop=old.top;
    if(button?.isConnected)button.focus({preventScroll:true});
  }
  if(onPick)host.querySelector('[data-carry-back]').onclick=back;
  return {host,source,live,carry:true,inline:!!onPick,localRows,
    pick:onPick?items=>{if(live()){back();onPick(items);}}:null};
}
