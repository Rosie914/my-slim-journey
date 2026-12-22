import {normalizeFood,parseFoodPortion} from './food-memory.mjs';
import {CORE,reviewNutrition} from './nutrition-review.mjs';

const fields=[...CORE,'serving_weight_g','fiber_g','sugar_g','sodium_mg'];
const sources=new Set(['manual','brand_label','favorite','food_database']);
const valid=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(+v)&&+v>=0;
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const show=v=>valid(v)?fmt.format(v):'—';
const compact=item=>`蛋白質 ${show(item.protein_g)} · 碳水 ${show(item.carbs_g)} · 脂肪 ${show(item.fat_g)} g`;

// Produce replacement BASE nutrition. The live portion controls apply their factor exactly once.
export function matchesForEstimate(base,personal,controls={}){
  if(base?.nutrition_source!=='ai_estimate')return [];
  const name=normalizeFood(base.food_name),portion=parseFoodPortion(base.quantity);
  if(!name||!portion)return [];
  if(controls.mode==='count'){
    const ref=parseFoodPortion(controls['base-count']+controls.unit);
    if(!ref||ref.unit!==portion.unit||Math.abs(ref.count-portion.count)>1e-6)return [];
  }
  const best=new Map();
  for(const entry of personal){
    const ref=entry.item;
    if(!ref||!sources.has(ref.nutrition_source))continue;
    const food=normalizeFood(ref.food_name),brand=normalizeFood(entry.brand);
    if(!food||(brand&&!food.startsWith(brand)?brand+food:food)!==name)continue;
    const from=parseFoodPortion(ref.quantity);
    if(!from||from.unit!==portion.unit||reviewNutrition(ref).length)continue;
    const factor=portion.count/from.count;
    if(factor<.001||factor>20)continue;
    const item={food_name:base.food_name,quantity:base.quantity,nutrition_source:ref.nutrition_source,confidence:ref.confidence||'medium'};
    for(const k of fields)item[k]=valid(ref[k])?Math.round(+ref[k]*factor*100)/100:null;
    if(reviewNutrition(item).length||CORE.every(k=>valid(base[k])&&item[k]===Number(base[k])))continue;
    const id=JSON.stringify(fields.map(k=>item[k]));
    const days=Number(entry.recordDays)||0;
    const favorite=!!entry.favorite||ref.nutrition_source==='favorite';
    const prior=best.get(id);
    if(!prior || Number(favorite)>Number(prior.favorite) || (favorite===prior.favorite&&days>prior.days)){
      best.set(id,{item,label:entry.label||'我的紀錄',basis:ref.quantity,days,favorite});
    }
  }
  // Rank before limiting. Keep original recency order when evidence ties.
  return [...best.values()].sort((a,b)=>Number(b.favorite)-Number(a.favorite)||b.days-a.days).slice(0,3);
}

export function repeatedEstimates(items){
  const groups=new Map();
  for(const item of items){
    const key=normalizeFood(item.food_name);
    if(!key)continue;
    const group=groups.get(key)||{name:item.food_name,count:0,ai:false};
    group.count++;
    if(item.nutrition_source==='ai_estimate')group.ai=true;
    groups.set(key,group);
  }
  return [...groups.values()].filter(g=>g.ai&&g.count>1).map(g=>g.name+' × '+g.count);
}

export function drawComparison(host,current,options,project,choose){
  host.hidden=!options.length;
  host.replaceChildren();
  if(!options.length)return;
  const element=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
  const projected=options.map(entry=>project(entry.item));
  const delta=value=>{
    if(!valid(current.calories)||!valid(value.calories))return '';
    const diff=Math.round((value.calories-current.calories)*10)/10;
    return diff===0?'熱量相同':'比 AI '+(diff>0?'多 ':'少 ')+show(Math.abs(diff))+' kcal';
  };
  const hint=options.length===1?delta(projected[0]):'';
  const header=element('summary','對照我的紀錄 · '+(hint||options.length+' 筆'));
  host.append(header,element('p','按這次的「'+current.quantity+'」比較，請先確認大小與做法。'));
  const line=(label,value)=>{
    const row=document.createElement('div');
    row.append(element('span',label),element('b',show(value.calories)+' kcal'),element('small',compact(value)));
    host.append(row);return row;
  };
  line('AI 估算',current);
  for(const [index,entry] of options.entries()){
    const value=projected[index];
    const row=line(entry.label+' · 原 '+entry.basis,value);
    const detail=[entry.days>1?'已記錄 '+entry.days+' 天':'',delta(value)].filter(Boolean).join(' · ');
    if(detail)row.append(element('small',detail));
    const button=element('button','套用這筆營養');
    button.type='button';
    button.dataset.useReference='';
    button.onclick=event=>{event.stopPropagation();choose(entry.item);};
    row.append(button);
  }
}
