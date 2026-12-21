// Advisory checks only. Never derive replacement calories, block unusual meals,
// or treat an unknown quantity as zero. Values refer to the actual eaten portion.
export const CORE=Object.freeze(['calories','protein_g','carbs_g','fat_g']);
const known=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))&&Number(v)>=0;
export const nutritionValueKnown=known;
export function missingCore(meal){
 const items=meal?.meal_items;
 if(!Array.isArray(items)||!items.length)return [...CORE];
 return CORE.filter(key=>items.some(item=>!known(item?.[key])));
}
const label={calories:'熱量',protein_g:'蛋白質',carbs_g:'碳水',fat_g:'脂肪'};
export function reviewNutrition(item={}){
 const issues=[];
 const missing=CORE.filter(k=>!known(item[k]));
 if(missing.length)issues.push({code:'missing',label:`待補 ${missing.map(k=>label[k]).join('、')}`});
 if(!String(item.quantity??'').trim()&&(!known(item.serving_weight_g)||Number(item.serving_weight_g)===0))issues.push({code:'portion',label:'未填份量，請核對實際食用量'});
 if(item.confidence==='low')issues.push({code:'confidence',label:'低信心估算，請核對食物及份量'});
 if(!missing.length){
  const energy=Number(item.calories),macro=4*(Number(item.protein_g)+Number(item.carbs_g))+9*Number(item.fat_g);
  // Allow fiber, alcohol, sugar alcohols, label rounding and recipe differences.
  // This is a rough consistency check, not a food accuracy score.
  if(Math.abs(energy-macro)>Math.max(60,.35*Math.max(energy,macro)))issues.push({code:'energy',label:'熱量與三大營養素估算差距較大，請核對份量及標示基準'});
  const weight=known(item.serving_weight_g)?Number(item.serving_weight_g):null;
  if(weight>0&&(energy>9.5*weight+30||Number(item.protein_g)+Number(item.carbs_g)+Number(item.fat_g)>weight*1.15+5))issues.push({code:'weight',label:'營養數值與填寫重量可能不是同一份，請核對單位'});
 }
 return issues;
}
export function reviewBasket(items){
 if(!Array.isArray(items))return [];
 return items.flatMap((item,index)=>{const issues=reviewNutrition(item);return issues.length?[{index,name:String(item.food_name||'未命名食物').slice(0,120),issues}]:[];});
}
export function reviewText(issues){return issues.map(i=>i.label).join(' · ');}
