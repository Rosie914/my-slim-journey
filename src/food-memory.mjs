// Local-only food matching. A name is never fuzzy-matched for automatic nutrition.
const nutrients=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg'];
const metrics=['serving_weight_g',...nutrients];
const core=nutrients.slice(0,4);
export const normalizeFood=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/g,'');
const round=n=>Math.round(n*100)/100;
const portionText=({count,unit})=>`${Math.round(count*1000000)/1000000} ${unit}`;
const numeric=v=>typeof v==='number'||(typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim()))?Number(v):NaN;
const valid=v=>Number.isFinite(numeric(v))&&numeric(v)>=0;
const words={'半':.5,'一':1,'兩':2,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
const unitMap={克:'g',公克:'g',公斤:'g',kg:'g',毫升:'ml',公升:'ml',升:'ml',l:'ml',cc:'ml'};
const unitPattern='公斤|公克|毫升|公升|kg|ml|cc|g|l|克|升|根|顆|個|碗|條|片|份|杯|支|塊|包|盤|串|球|小口|口|匙|小匙|大匙|盒|瓶|罐|袋|尾|隻|捲|張|杓|粒';
const amountPattern='[二三四五六七八九]?十[一二三四五六七八九]?|半|[二三四五六七八九十]分之[一二三四五六七八九]|[一兩二三四五六七八九十]|\\d+(?:\\.\\d+)?|\\d+\\/\\d+';
function amountValue(value){
 if(Object.hasOwn(words,value))return words[value];
 const tens=value.match(/^([二三四五六七八九])?十([一二三四五六七八九])?$/);
 if(tens)return (words[tens[1]]||1)*10+(words[tens[2]]||0);
 const zh=value.match(/^([二三四五六七八九十])分之([一二三四五六七八九])$/);
 if(zh)return words[zh[2]]/words[zh[1]];
 const [a,b]=value.split('/');return b===undefined?Number(a):Number(a)/Number(b);
}
export function parseFoodPortion(value){
 const text=normalizeFood(value).replaceAll('⁄','/');
 const match=text.match(new RegExp(`^(${amountPattern})(${unitPattern})(半)?$`));
 if(!match)return null;
 let n=amountValue(match[1]);
 // 一杯半、1杯半：只接受完整整數作基準，避免「半杯半」等不清楚的描述。
 if(match[3]){if(!Number.isInteger(n)||n<1)return null;n+=.5;}
 const count=n*(['公斤','kg','公升','升','l'].includes(match[2])?1000:1);
 return Number.isFinite(count)&&count>=.001&&count<=10000?{count,unit:unitMap[match[2]]||match[2]}:null;
}
// Extract one explicit, independent serving. Preserve the original wording for
// recipes, ranges, mixed dishes, instructions and numbers embedded in a name.
const servingToken=new RegExp('(?:'+amountPattern+')\\s*(?:'+unitPattern+')(?:半)?','gi');
export function manualFood(input){
 const raw=String(input??'').trim();
 const fallback={food_name:raw,quantity:'1 份'};
 if(!raw||raw.length>120||/[，,、;；\n+＋~～–—×=：:]|分食|平分|共吃|剩下|剩餘|沒吃|各吃|一人|兩人|昨天|今天|明天/.test(raw))return fallback;
 const text=raw.normalize('NFKC').replaceAll('⁄','/');
 // Avoid treating the name 三杯雞 or 一口酥 as an amount.
 const dish=text.match(/^(三杯雞|三杯杏鮑菇|三杯豆腐|一口酥|一口小泡芙)/);
 if(dish){
   const amount=parseFoodPortion(text.slice(dish[0].length));
   return amount?{food_name:dish[0],quantity:portionText(amount)}:fallback;
 }
 if(/^一份子/.test(text))return fallback;
 const tokens=Array.from(text.matchAll(servingToken));
 if(tokens.length!==1)return fallback;
 const {index,0:token}=tokens[0],end=index+token.length;
 if(index!==0&&end!==text.length)return fallback;
 const name=(index===0?text.slice(end):text.slice(0,index)).trim();
 if(!name||!/[a-z\p{Script=Han}]/iu.test(name)||/[\d.\-到至~%/零一兩二三四五六七八九十百半又分之和與]$/.test(index?name:'')||
    !index&&(/^[\d./\-~]/.test(name)||/^[a-z]/i.test(name)&&/[a-z]$/i.test(token)&&!/^\s/.test(text[end])))return fallback;
 if(/早餐|午餐|晚餐|點心|吃了|喝了|吃掉|剩|分成|每人|[吃喝共約]$/.test(name))return fallback;
 const portion=parseFoodPortion(token);
 if(!portion||!['g','ml'].includes(portion.unit)&&portion.count>100)return fallback;
 return {food_name:name,quantity:portionText(portion)};
}

const basics={香蕉:[100,89,1.1,22.8,.3,['根']],水煮蛋:[50,145,12.6,1.1,9.5,['顆','個']],雞蛋:[50,143,12.6,.7,9.5,['顆','個']],蘋果:[160,52,.3,13.8,.2,['顆','個']],白飯:[150,130,2.7,28.2,.3,['碗']],地瓜:[150,86,1.6,20.1,.1,['條']]};
function splitPortion(segment,name){
 if(!name)return null;
 if(segment.startsWith(name)&&segment.length>name.length)return segment.slice(name.length);
 if(segment.endsWith(name)&&segment.length>name.length)return segment.slice(0,-name.length);
 return null;
}
function copyItem(item,portion,factor){
 const o={food_name:String(item.food_name),quantity:portion,nutrition_source:item.nutrition_source??'manual',confidence:item.confidence??null};
 for(const k of metrics)o[k]=valid(item[k])?round(numeric(item[k])*factor):null;
 return o;
}
function candidatesFor(segment,personal){
 let matchedName=false, incompatible=false, requireConfirmation=false, list=[];
 for(const entry of personal){
  const item=entry?.item;if(!item)continue;
  const name=normalizeFood(item.food_name),brand=normalizeFood(entry.brand);
  if(!name)continue;
  const full=brand&&!name.startsWith(brand)?brand+name:name;
  const exactFull=segment===full, exactName=segment===name;
  let suffix=exactFull||exactName?null:splitPortion(segment,full);const qualified=full!==name&&(suffix!==null||exactFull);
  if(suffix===null&&!exactFull&&!exactName)suffix=splitPortion(segment,name);
  if(suffix===null&&(exactFull||exactName)){
   // Name only: present the actual previous portion, never assume today's amount.
   matchedName=true;requireConfirmation=true;
   if(!normalizeFood(item.quantity)||core.some(k=>!valid(item[k]))||metrics.some(k=>item[k]!=null&&!valid(item[k]))){incompatible=true;continue;}
   suffix=normalizeFood(item.quantity);
  }
  if(suffix===null)continue;
  // Record even an unusable known name, so a generic reference cannot silently replace it.
  const old=normalizeFood(item.quantity),to=parseFoodPortion(suffix);
  if(!to&&(!old||old!==suffix))continue;
  matchedName=true;
  if(!old||core.some(k=>!valid(item[k]))||metrics.some(k=>item[k]!=null&&!valid(item[k]))){incompatible=true;continue;}
  const from=parseFoodPortion(old);
  let factor=1,quantity=item.quantity;
  if(from&&to&&from.unit===to.unit){factor=to.count/from.count;if(factor>20||factor<.001){incompatible=true;continue;}quantity=portionText(to);}
  else if(old!==suffix){incompatible=true;continue;}
  if(!Number.isFinite(factor)||factor<=0)continue;
  const candidate=copyItem(item,quantity,factor);
  if(brand&&!normalizeFood(candidate.food_name).startsWith(brand))candidate.food_name=`${String(entry.brand).trim()} ${candidate.food_name}`.slice(0,120);
  list.push({item:candidate,brand:entry.brand||'',label:entry.label||'歷史紀錄',favorite:!!entry.favorite,qualified,identity:full});
 }
 // A fully specified brand never falls back to a different generic record.
 if(list.some(x=>x.qualified))list=list.filter(x=>x.qualified);
 const unique=new Map();
 for(const c of list){
  const signature=JSON.stringify([c.identity,c.item.quantity,...metrics.map(k=>c.item[k])]);
  const prev=unique.get(signature);
  // For exactly equal nutrition, prefer the explicitly saved favorite. No averaging.
  if(!prev||(!prev.favorite&&c.favorite))unique.set(signature,c);
 }
 return {matchedName,candidates:[...unique.values()],incompatible,requireConfirmation};
}
function basicFor(segment){
 for(const [name,[weight,kcal,protein,carbs,fat,units]] of Object.entries(basics)){
  const amount=parseFoodPortion(splitPortion(segment,name));if(!amount)continue;
  if(amount.unit!=='g'&&(!units.includes(amount.unit)||amount.count>20))continue;
  const grams=amount.unit==='g'?amount.count:weight*amount.count;if(grams>3000)continue;
  return {item:{food_name:name,quantity:portionText(amount),serving_weight_g:round(grams),calories:round(kcal*grams/100),protein_g:round(protein*grams/100),carbs_g:round(carbs*grams/100),fat_g:round(fat*grams/100),fiber_g:null,sugar_g:null,sodium_mg:null,nutrition_source:'ai_estimate',confidence:'low'},brand:'',label:'一般食材參考（估算）',favorite:false};
 }
 return null;
}
export function resolveFoodMemory(text,personal=[],{date,today,mealType}={}){
 const value=String(text??'').normalize('NFKC');
 if(/昨天|昨日|昨晚|前天|明天|明日|後天|上週|上周|下週|下周|上個月|下個月|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}月\d{1,2}|\d{1,2}\/\d{1,2}(?:日|號)/.test(value))return {kind:'unresolved',groups:[]};
 if(/今天|今日/.test(value)&&date!==today)return {kind:'unresolved',groups:[]};
 // Date/meal checks precede all local matches; no silently storing breakfast as dinner.
 const mealNames={早餐:'breakfast',午餐:'lunch',晚餐:'dinner',點心:'snack'};
 const segments=value.split(/[，,、；;\n]+/).flatMap(part=>{
  const foods=part.split('+');
  return foods.length>1&&foods.every(t=>manualFood(t).food_name!==t.trim())?foods:[part];
 }).map(s=>s.trim()).filter(Boolean);
 if(!segments.length||segments.length>12)return {kind:'unresolved',groups:[]};
 const groups=[];
 for(const original of segments){
  let phrase=original.replace(/^(?:今天|今日)[：:\s]*/, '');
  const meal=phrase.match(/^(早餐|午餐|晚餐|點心)(?!店|餐廳|吧|券|組合|套餐)[：:\s]*/);
  if(meal){if(mealType&&mealNames[meal[1]]!==mealType)return {kind:'meal_mismatch',groups:[],meal:meal[1]};phrase=phrase.slice(meal[0].length);}
  phrase=normalizeFood(phrase.replace(/^(?:我吃了|吃了|我吃|吃)[：:\s]*/,''));
  const {matchedName,candidates,incompatible,requireConfirmation}=candidatesFor(phrase,personal);
  if(!candidates.length&&!matchedName){const basic=basicFor(phrase);if(basic)candidates.push(basic);}
  groups.push({text:original,candidates,incompatible,requireConfirmation});
 }
 if(groups.some(g=>g.candidates.length>1||(g.incompatible||g.requireConfirmation)&&g.candidates.length))return {kind:'ambiguous',groups};
 if(groups.some(g=>!g.candidates.length))return {kind:'unresolved',groups};
 return {kind:'matched',groups,items:groups.map(g=>g.candidates[0].item)};
}

// Explicit review of independent descriptions. Never send remainder to AI automatically.
// Do not split context-dependent clauses such as shared plates or leftovers.
export function memorySelection(groups,picks){
 if(!Array.isArray(groups)||!Array.isArray(picks)||!groups.length)return {ready:false,partial:false,items:[],remaining:''};
 const known=groups.filter(g=>g.candidates?.length>0);
 const missing=groups.filter(g=>!g.candidates?.length);
 const items=groups.flatMap((g,i)=>{const j=picks[i];return Number.isInteger(j)&&j>=0&&j<Math.min(100,g.candidates?.length||0)&&g.candidates[j]?.item?[g.candidates[j].item]:[];});
 const dependent=groups.some(g=>{const text=String(g.text||'');return /總共|總計|合計|全部|一起|其中|剩下|剩餘|沒吃完|沒喝完|分食|分一|分兩|分三|分四|分成|平分|各吃|各喝|各一|同上|一樣|那個|這些|以上|上述|只吃|只喝|吃了一半|喝了一半|每人|[一兩二三四五六七八九十\d]人/.test(text)||(!g.candidates?.length&&!!parseFoodPortion(text));});
 const partial=known.length>0&&missing.length>0&&!dependent;
 const ready=known.length>0&&items.length===known.length&&(missing.length===0||partial);
 return {ready,partial,items:ready?items:[],remaining:partial?missing.map(g=>g.text).join('、'):''};
}

// Ranking affects visible suggestions only, never automatic nutrition selection.
export function rankPersonalFoods(entries,query='',mealType='',filter='all',limit=8){
 const q=normalizeFood(query),seen=new Set();
 const names=e=>{const name=normalizeFood(e.item.food_name),brand=normalizeFood(e.brand);return [name,brand+name,name+brand];};
 return entries.filter(e=>e?.item?.food_name&&(filter==='all'||(filter==='favorite'?e.favorite:filter==='frequent'?e.recordDays>=2:e.type===mealType))&&(!q||names(e).some(n=>n.includes(q))))
 .sort((a,b)=>Number(names(b).includes(q))-Number(names(a).includes(q))||(filter==='frequent'?(b.recordDays||0)-(a.recordDays||0):0)||Number(!!b.favorite)-Number(!!a.favorite)||(q?0:Number(b.type===mealType)-Number(a.type===mealType))||(b.recordDays||0)-(a.recordDays||0)||(b.frequency||0)-(a.frequency||0)||(b.order||0)-(a.order||0))
 .filter(e=>{const k=JSON.stringify([normalizeFood(e.item.food_name),normalizeFood(e.brand),normalizeFood(e.item.quantity),...metrics.map(k=>e.item[k]??null)]);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,limit);
}

// Only compare a clearly identified item. Do not convert bites to bowls,
// infer the weight of a dumpling, or silently rescale the model's output.
export function portionChecks(text,items){
 const result=new Map();
 const parts=String(text||'').split(/[，,、；;\n+＋]+/).filter(p=>p.trim());
 const refs=parts.map(part=>manualFood(part));
 const independent=!/分食|共吃|平分|分成|每人|剩下|剩餘|合計|總共|全部|一起|各吃|[一兩二三四五六七八九十0-9]人/.test(text);
 for(const [index,ref] of refs.entries()){
  if(ref.food_name===parts[index].trim())continue;
  const name=normalizeFood(ref.food_name);
  if(refs.filter(r=>normalizeFood(r.food_name)===name).length!==1)continue;
  const same=items.filter(item=>normalizeFood(item.food_name)===name);
  if(same.length!==1)continue;
  const item=same[0],expected=parseFoodPortion(ref.quantity),got=parseFoodPortion(item.quantity);
  if(!expected||got&&expected.unit===got.unit&&Math.abs(got.count-expected.count)<.00001)continue;
  const message='你填的是 '+ref.quantity+'，AI '+(item.quantity?'估為 '+item.quantity:'未標示份量')+'。';
  const canScale=independent&&got&&expected.unit===got.unit&&expected.count/got.count<=20&&expected.count/got.count>=.001;
  result.set(item,{message:message+(canScale?'':'請核對後再儲存。'),quantity:canScale?ref.quantity:null});
 }
 return result;
}
export function portionReminder(text,items){
 return new Map([...portionChecks(text,items)].map(([item,check])=>[item,check.message]));
}

// For a mixed manual entry, every fragment must name its own explicit portion.
// Missing references stay unfilled instead of borrowing nutrients from another unit.
export function manualBatch(groups){
 if(!Array.isArray(groups)||groups.length<2||groups.length>12)return null;
 const items=[];
 for(const group of groups){
   const parsed=manualFood(group.text);
   if(parsed.food_name===group.text.trim()||group.candidates.length>1||group.requireConfirmation)return null;
   const candidate=group.candidates[0]?.item;
   if(group.incompatible&&candidate)return null;
   items.push(candidate||{...parsed,nutrition_source:'manual'});
 }
 return items;
}
