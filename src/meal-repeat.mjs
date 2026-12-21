import {lunchAfter} from './meal-carry.mjs';
import {copiedStatus} from './day-copy.mjs';
import {basis,amountPicker} from './meal-portion.mjs';
import {normalizeFood} from './food-memory.mjs';

const nutrients=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','serving_weight_g'];
const times={breakfast:'08:00',lunch:'12:00',dinner:'18:00',snack:'15:00',other:'12:00'};
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});

// Always scale from the source item. Never accumulate rounding errors or reuse IDs.
export function repeatItem(item,n){
  const ref=basis(item);
  if(!Number.isFinite(n)||n<.001||n>10000)throw Error('請確認食物份量');
  const ratio=n/ref.count;
  const out={food_name:item.food_name,quantity:n===ref.count?item.quantity:(Math.round(n*10000)/10000)+' '+ref.unit,
    nutrition_source:item.nutrition_source||'manual',confidence:item.confidence??null};
  for(const k of nutrients){
    const v=item[k];
    out[k]=v==null||v===''?null:ratio===1?Number(v):Math.round(Number(v)*ratio*100)/100;
    if(out[k]!=null&&(!Number.isFinite(out[k])||out[k]<0))throw Error('請確認食物營養');
  }
  return out;
}

// A partial match is enough to warn, but never merges foods or drops a record.
export function repeatOverlap(existing,proposed){
  const seen=new Set(),matches=new Set();
  const key=(type,item)=>type+'|'+normalizeFood(item.food_name);
  for(const m of existing)for(const item of m.meal_items||[])seen.add(key(m.meal_type,item));
  for(const m of proposed){
    for(const item of m.items)if(seen.has(key(m.meal_type,item)))matches.add(item.food_name);
    for(const item of m.items)seen.add(key(m.meal_type,item));
  }
  return [...matches];
}

export function mountRepeat(form,entries,{esc,date,today,tomorrow,clock,options,sourceLabel,dayMode=false,carry=null}){
  const q=s=>form.querySelector(s);
  const solo=!dayMode&&entries.length===1;
  let ready=!dayMode;
  const lunchDate=solo?lunchAfter(entries[0],today):tomorrow;
  const lunchLabel=lunchDate===tomorrow?'明天午餐':lunchDate===today?'今天午餐':'隔天午餐';
  const ratios=solo||!!carry;
  let previous=null;
  form.innerHTML=`
    <div class="repeat-date" ${carry?"hidden":""}>${dayMode?'<span>到</span>':''}
      <input type="date" data-destination value="${date}" aria-label="複製到哪一天" min="1900-01-01" max="9999-12-31" required>
      <button type="button" data-today>今天</button>
      ${solo?'<button type="button" data-lunch>'+lunchLabel+'</button>':''}
    </div>
    ${dayMode?`<div class="whole-tools"><small data-day-count></small><button type="button" data-whole>全選</button></div>
      <div class="whole-info"><span role="status" data-day-duplicates></span><button type="button" data-dest-retry hidden>重試</button></div>`:''}
    ${ratios?`<div class="carry-amount" role="group" aria-label="將勾選的食物按原份量換算">
      <small>勾選的食物</small>
      <button type="button" data-copy-ratio="0.5">半份</button>
      <button type="button" data-copy-ratio="1">原份</button>
      <button type="button" data-copy-ratio="1.5">1.5 份</button>
      <button type="button" data-copy-reset hidden>↶ 還原份量</button>
    </div>`:''}
    ${entries.map(m=>`<section class="repeat-meal">
      <div class="repeat-head" ${carry?"hidden":""}>
        ${solo?'':'<input type="checkbox" checked data-group aria-label="選取整餐">'}
        <small>${esc(sourceLabel(m))}</small>
        <select aria-label="新餐別">${options(m.meal_type)}</select>
        <input type="time" aria-label="用餐時間" value="${clock(m)}">
      </div>
      ${m.meal_items.map(item=>`<div class="repeat-food">
        <label><input type="checkbox" checked data-pick><span><b>${esc(item.food_name)}</b><small></small></span></label>
        <button type="button" data-adjust aria-expanded="false" aria-label="調整${esc(item.food_name)}份量"></button>
        <div data-scale hidden></div>
      </div>`).join('')}
    </section>`).join('')}
    <div class="repeat-footer">
      <p role="status" data-status></p>
      <small data-totals></small>${carry?'<small data-carry-macros></small>':''}
      <div class="repeat-end">
        ${dayMode?`<select class="meal-switch" data-copy-status aria-label="複製後的用餐狀態">
          <option value="keep">沿用原狀態</option><option value="manual">全部已吃</option><option value="planned">全部未吃</option>
        </select>`:'<div class="meal-switch"><button type="button" data-eaten-choice="yes">✓ 已吃</button><button type="button" data-eaten-choice="no">○ 未吃</button></div>'}
        <span data-future>預計 · 未吃</span>
        <button type="submit">確認複製</button>
      </div>
    </div>`;
  const dest=q('[data-destination]'),submit=q('[type=submit]'),status=q('[data-status]');
  let planned=entries.every(m=>m.source==='planned');
  if(carry){
    const choice=q('[data-copy-status]');
    choice.innerHTML='<option value="planned">○ 未吃</option><option value="manual">✓ 已吃</option>';
    if(carry.inline)q('.repeat-end').classList.add('carry-add');
  }
  const groups=[...form.querySelectorAll('.repeat-meal')].map((section,i)=>{
    const original=entries[i],type=section.querySelector('select'),time=section.querySelector('[type=time]'),all=section.querySelector('[data-group]');
    const foods=[...section.querySelectorAll('.repeat-food')].map((el,j)=>{
      const item=original.meal_items[j],ref=basis(item),pick=el.querySelector('[data-pick]');
      const slot=el.querySelector('[data-scale]'),toggle=el.querySelector('[data-adjust]');
      let value=ref.count;
      const draw=amountPicker(slot,n=>{previous=null;value=Number(n);draw(ref,n);refresh();});
      pick.addEventListener('change',()=>{previous=null;});
      draw(ref,value);
      toggle.onclick=()=>{
        slot.hidden=!slot.hidden;
        toggle.setAttribute('aria-expanded',String(!slot.hidden));
        if(!slot.hidden)slot.scrollIntoView({block:'nearest'});
      };
      return {pick,get amount(){return value;},base:ref.count,set(n){value=n;draw(ref,n);},read(){
        toggle.disabled=!pick.checked;
        slot.querySelector('input').disabled=!pick.checked;
        if(!pick.checked){slot.hidden=true;toggle.setAttribute('aria-expanded','false');}
        let food;
        try{food=repeatItem(item,value);}catch{}
        el.querySelector('small').textContent=food?(food.calories==null?'熱量待補':fmt.format(food.calories)+' kcal'):'請確認份量';
        toggle.textContent=(food?(food.quantity||'原份'):'修改')+' ⌄';
        if(pick.checked&&!food)throw Error('請確認食物份量');
        return pick.checked?food:null;
      }};
    });
    if(all)all.onchange=()=>{for(const f of foods)f.pick.checked=all.checked;refresh();};
    type.onchange=()=>{time.value=type.value===original.meal_type?clock(original):times[type.value];refresh();};
    return {type,time,foods,read(){
      const count=foods.filter(f=>f.pick.checked).length;
      if(all){all.indeterminate=count>0&&count<foods.length;all.checked=count===foods.length;}
      const items=foods.map(f=>f.read()).filter(Boolean);
      if(!items.length)return null;
      if(!time.value||!dest.value||!dest.validity.valid)throw Error('請選擇日期和時間');
      const eaten_at=new Date(dest.value+'T'+time.value.slice(0,5)+':00+08:00').toISOString();
      const choice=dayMode?q('[data-copy-status]').value:planned?'planned':'manual';
      return {meal_type:type.value,eaten_at,source:copiedStatus(original.source,choice,dest.value>today),items,
        notes:items.length===foods.length?original.notes||null:null};
    }};
  });
  const chosen=()=>groups.flatMap(g=>g.foods).filter(f=>f.pick.checked);
  const ratioButtons=[...form.querySelectorAll('[data-copy-ratio]')];
  const same=(a,b)=>Math.abs(a-b)<1e-8;
  function drawRatios(){
    const foods=chosen();
    for(const b of ratioButtons){
      const factor=Number(b.dataset.copyRatio);
      const values=foods.map(f=>f.base*factor);
      b.disabled=!ready||!values.length||values.some(v=>!Number.isFinite(v)||v<.001||v>10000);
      b.setAttribute('aria-pressed',String(!!values.length&&foods.every((f,i)=>same(f.amount,values[i]))));
    }
    if(previous&&(previous.length!==foods.length||previous.some(([f],i)=>f!==foods[i])))previous=null;
    q('[data-copy-reset]').hidden=!previous;
  }
  for(const b of ratioButtons)b.onclick=()=>{
    if(!ready||b.disabled||b.getAttribute('aria-pressed')==='true')return;
    const foods=chosen();
    previous=foods.every(f=>Number.isFinite(f.amount)&&f.amount>=.001&&f.amount<=10000)?foods.map(f=>[f,f.amount]):null;
    for(const f of foods)f.set(f.base*Number(b.dataset.copyRatio));
    refresh();
  };
  if(ratios)q('[data-copy-reset]').onclick=()=>{
    if(!ready||!previous)return;
    for(const [food,value] of previous)food.set(value);
    previous=null;refresh();
  };
  function read(){
    const meals=groups.map(g=>g.read()).filter(Boolean);
    if(!meals.length)throw Error('請至少勾選一項食物');
    if(meals.length>12)throw Error('一次最多複製 12 筆餐點');
    return meals;
  }
  function refresh(){
    const future=dest.value>today;
    if(ratios)drawRatios();
    if(carry)q('[data-carry-macros]').textContent='';
    q('[data-future]').hidden=!future||!!carry?.inline;q('.meal-switch').hidden=future||!!carry?.inline;
    q('[data-today]').setAttribute('aria-pressed',String(dest.value===today));
    q('[data-lunch]')?.setAttribute('aria-pressed',String(dest.value===lunchDate&&groups[0].type.value==='lunch'&&groups[0].time.value==='12:00'));
    for(const b of form.querySelectorAll('[data-eaten-choice]'))b.setAttribute('aria-pressed',String((b.dataset.eatenChoice==='no')===planned));
    status.textContent='';
    try{
      const rows=read();
      const items=rows.flatMap(m=>m.items);
      if(carry)submit.textContent=carry.inline?'加入這餐':'儲存便當';
      else if(dayMode)submit.textContent='複製 '+rows.length+' 筆';
      const total=k=>items.some(x=>x[k]==null)?'—':fmt.format(items.reduce((s,x)=>s+x[k],0));
      q('[data-totals]').textContent=items.length+' 項 · '+total('calories')+' kcal · 蛋白質 '+total('protein_g')+' g';
      if(carry)q('[data-carry-macros]').textContent='碳水 '+total('carbs_g')+' g · 脂肪 '+total('fat_g')+' g';
      if(carry&&items.length>(carry.limit??100))throw Error('這餐還能加入 '+(carry.limit??100)+' 項食物');
      submit.disabled=!ready;
    }catch(e){submit.disabled=true;if(dayMode)submit.textContent=carry?(carry.inline?'加入這餐':'儲存便當'):'確認複製';q('[data-totals]').textContent=e.message;}
  }
  for(const b of form.querySelectorAll('[data-eaten-choice]'))b.onclick=()=>{planned=b.dataset.eatenChoice==='no';refresh();};
  q('[data-today]').onclick=()=>{dest.value=today;refresh();};
  if(solo)q('[data-lunch]').onclick=()=>{
    dest.value=lunchDate;groups[0].type.value='lunch';groups[0].time.value='12:00';
    if(entries[0].meal_type==='dinner')planned=true;
    refresh();
  };
  form.onchange=refresh;
  refresh();
  return {read,date:()=>dest.value,refresh,setReady:value=>{ready=value;refresh();}};
}
