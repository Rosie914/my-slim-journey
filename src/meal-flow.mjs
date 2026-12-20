// All date arguments are local diary dates in Asia/Taipei.
const mainTypes=['breakfast','lunch','dinner'];
const starts={breakfast:5,lunch:11,dinner:16};
const times={breakfast:'08:00',lunch:'12:00',dinner:'18:00',snack:'15:00',other:'12:00'};
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const calendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
export function missingMeals(rows,date,today=calendar.format(new Date()),now=clock.format(new Date())){
  if(!Array.isArray(rows))return [];
  const present=new Set(rows.map(r=>r.meal_type));
  // A planned meal already has an entry. Leave it in the list to be toggled.
  return mainTypes.filter(t=>!present.has(t)&&(date!==today||Number(now.slice(0,2))>=starts[t]));
}
export function slotButtons(slots,date,today,types,home=false){
  const valid=mainTypes.filter(t=>slots.includes(t));
  if(!valid.length)return '';
  const label=date>today?'安排餐點':date===today?'尚未記錄':'快速補記';
  return `<div class="diary-slots" role="group" aria-label="${label}"><small>${label}</small>${valid.map(t=>
    `<button type="button" ${home?'data-quick="meal" data-quick-meal-type':'data-add-type'}="${t}">＋${types[t]}</button>`
  ).join('')}</div>`;
}
export function entryTime(type,date,today,currentType,now){
  if(date===today&&(type===currentType||type==='other'))return now;
  return Object.hasOwn(times,type)?times[type]:now;
}

const nutrients=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','serving_weight_g'];
const normalize=x=>String(x??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
function weekday(date){return new Date(date+'T00:00:00Z').getUTCDay();}

// Count distinct days, never rows. A repeated side or drink can be useful even
// when the rest of the meal changes. Use one exact sample, never average portions.
export function regularFoods(history,selected,today,type){
  const before=Date.parse(selected<today?selected:today);
  const weekdayTarget=weekday(selected),groups=new Map(),present=new Set();
  for(const meal of history){
    if(meal.meal_type!==type)continue;
    const stamp=Date.parse(meal.eaten_at);
    if(!Number.isFinite(stamp))continue;
    const d=calendar.format(stamp),age=(before-Date.parse(d))/86400000;
    for(const food of meal.meal_items||[]){
      const label=normalize(food?.food_name);
      if(!label)continue;
      const key=JSON.stringify([normalize(food.brand),label]);
      if(d===selected)present.add(key);
      if(meal.source==='planned'||!(age>=1&&age<=28))continue;
      const g=groups.get(key)||{days:new Set(),same:new Set(),recent:new Set(),at:-Infinity};
      g.days.add(d);
      if(weekday(d)===weekdayTarget)g.same.add(d);
      if(age<=7)g.recent.add(d);
      if(stamp>g.at){
        g.at=stamp;
        g.item=Object.fromEntries(['food_name','quantity','nutrition_source','confidence',...nutrients].map(k=>[k,food[k]??null]));
        if(food.brand&&!normalize(food.food_name).includes(normalize(food.brand)))
          g.item.food_name=String(food.brand).trim()+' '+String(food.food_name).trim();
      }
      groups.set(key,g);
    }
  }
  const score=g=>g.days.size+Math.min(2,g.same.size)+Math.min(2,g.recent.size)*.5;
  return [...groups].filter(([k,g])=>g.days.size>=2&&!present.has(k)).map(([,g])=>g)
    .sort((a,b)=>score(b)-score(a)||b.at-a.at).slice(0,3)
    .map(g=>({days:g.days.size,items:[g.item],same:g.same.size,weekday:"日一二三四五六"[weekdayTarget]}));
}
