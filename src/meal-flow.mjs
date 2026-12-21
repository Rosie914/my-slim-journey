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

// Rank distinct Taipei days. Copy all fields from one real serving, never
// combine quantities and nutrition recorded at different meals.
function foodCopy(food){
  const item=Object.fromEntries(['food_name','quantity','nutrition_source','confidence',...nutrients].map(k=>[k,food[k]??null]));
  if(food.brand&&!normalize(food.food_name).includes(normalize(food.brand)))
    item.food_name=String(food.brand).trim()+' '+String(food.food_name).trim();
  return item;
}
const complete=food=>nutrients.slice(0,4).every(key=>{
  const v=food[key];
  return (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))&&Number(v)>=0;
});
export function frequentMeals(history,selected,today,type,singles=false){
  const before=Date.parse(selected<today?selected:today);
  const target=weekday(selected),groups=new Map(),present=new Set();
  for(const meal of history){
    if(meal.meal_type!==type||!Array.isArray(meal.meal_items))continue;
    const stamp=Date.parse(meal.eaten_at);
    if(!Number.isFinite(stamp))continue;
    const date=calendar.format(stamp),age=(before-Date.parse(date))/86400000;
    if(date!==selected&&(meal.source==='planned'||!(age>=1&&age<=28)))continue;
    const foods=meal.meal_items;
    if(!foods.length||foods.length>100)continue;
    for(const items of singles?foods.map(item=>[item]):[foods]){
      if(items.some(x=>!normalize(x?.food_name)))continue;
      const key=JSON.stringify(items.map(x=>[normalize(x.brand),normalize(x.food_name)]).sort());
      if(date===selected){present.add(key);continue;}
      const g=groups.get(key)||{days:new Set(),same:new Set(),recent:new Set(),at:-Infinity,complete:false};
      g.days.add(date);
      if(weekday(date)===target)g.same.add(date);
      if(age<=7)g.recent.add(date);
      const full=items.every(complete);
      if(full!==g.complete?full:stamp>g.at){
        g.at=stamp;g.complete=full;g.items=items.map(foodCopy);
      }
      groups.set(key,g);
    }
  }
  const score=g=>g.days.size+Math.min(2,g.same.size)+Math.min(2,g.recent.size)*.5;
  return [...groups].filter(([key,g])=>!present.has(key)&&(g.items.length>1||g.days.size>=2)).map(([,g])=>g)
    .sort((a,b)=>score(b)-score(a)||b.days.size-a.days.size||b.at-a.at).slice(0,singles?3:2)
    .map(g=>({days:g.days.size,items:g.items,same:g.same.size,weekday:"日一二三四五六"[target]}));
}
export function regularFoods(history,selected,today,type){
  return frequentMeals(history,selected,today,type,true);
}
