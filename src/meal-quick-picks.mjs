// Quick meal suggestions only: no writes, AI requests or changes to original records.
const TYPES=new Set(['breakfast','lunch','dinner','snack','other']);
const fields=['food_name','quantity','serving_weight_g','nutrition_source','confidence','calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg'];
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
export function quickMealItems(items){
 if(!Array.isArray(items)||!items.length||items.length>100||items.some(i=>typeof i?.food_name!=='string'||!i.food_name.trim()))return null;
 return items.map(i=>Object.fromEntries(fields.map(k=>[k,i[k]??null])));
}
export function previousSameMeal(records,type,date){
 if(!TYPES.has(type)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(records))return null;
 const eligible=records.filter(r=>r&&r.meal_type===type&&r.source!=='planned'&&Number.isFinite(Date.parse(r.eaten_at))&&dateFormat.format(new Date(r.eaten_at))<date&&quickMealItems(r.meal_items));
 eligible.sort((a,b)=>Date.parse(b.eaten_at)-Date.parse(a.eaten_at));
 const meal=eligible[0];return meal?{date:dateFormat.format(new Date(meal.eaten_at)),items:quickMealItems(meal.meal_items)}:null;
}
export function quickCombos(combos){
 if(!Array.isArray(combos))return [];
 return combos.map((c,index)=>({index,name:typeof c?.name==='string'?c.name.trim():'',items:quickMealItems(c?.items)})).filter(c=>c.name&&c.items).slice(0,4);
}
export function quickMealCalories(items){
 if(!Array.isArray(items)||!items.length||items.some(i=>typeof i.calories!=='number'||!Number.isFinite(i.calories)||i.calories<0))return null;
 return items.reduce((sum,i)=>sum+i.calories,0);
}

// Copy controls are applied to original bases, not already-scaled totals.
export function quickCopyPortion(value){
 const factor=String(value);
 return ['0.5','1.5','2'].includes(factor)?{mode:'multiple',factor}:{mode:'original'};
}
