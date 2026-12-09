// Pure quick-entry helpers; never infer energy or save automatically.
const presets=[['快走',30],['飛輪',30],['跑步機',30],['瑜珈',20],['重量訓練',30],['跑步',30],['伸展',15],['騎自行車',30]];
export function workoutChoices(records=[]){
 const seen=new Map();
 for(const r of records.slice(0,100)){
  const name=typeof r?.activity_type==='string'?r.activity_type.normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,80):'';
  if(!name||name==='Apple 健康每日摘要'||name==='Apple 健康')continue;
  const k=name.toLowerCase(),old=seen.get(k);if(old){old.count++;continue;}
  const d=Number(r.duration_minutes);seen.set(k,{name,minutes:Number.isInteger(d)&&d>=1&&d<=1440?d:30,count:1});
 }
 const recent=[...seen.values()].sort((a,b)=>b.count-a.count).slice(0,6).map(({name,minutes})=>({name,minutes}));
 const used=new Set(recent.map(r=>r.name.toLowerCase()));
 return {recent,presets:presets.filter(([n])=>!used.has(n.toLowerCase())).map(([name,minutes])=>({name,minutes}))};
}
export function mealNextSource(meal,date,today){
 if(!meal||date>today)return null;
 if(meal.source!=='planned')return 'planned';
 return meal.photo_path?'ai_photo':meal.meal_items?.some(i=>i.nutrition_source==='ai_estimate')?'ai_text':'manual';
}
export function mealRestorePayload(meal){
 if(!meal?.id||!meal.meal_items?.length||!Number.isFinite(Date.parse(meal.eaten_at)))throw Error('無法建立還原資料');
 const fields=['food_name','quantity','serving_weight_g','nutrition_source','confidence','calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg'];
 return {meal_type:meal.meal_type,source:meal.source,eaten_at:meal.eaten_at,notes:meal.notes??null,photo_path:null,items:meal.meal_items.map(i=>Object.fromEntries(fields.map(k=>[k,i[k]??null])))};
}
export function createUndoStack(limit=10){
 const entries=[];return {push(v){entries.push(v);if(entries.length>limit)entries.shift();},peek:()=>entries.at(-1),pop:()=>entries.pop(),size:()=>entries.length};
}
