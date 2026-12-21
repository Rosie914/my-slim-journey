import {repeatedIndexes} from './meal-carry.mjs';
import {normalizeFood} from './food-memory.mjs';

// Compare within the chosen meal type so a food at lunch does not hide it at dinner.
export function existingFoods(rows){
  const seen=new Set();
  for(const row of rows)for(const item of row.meal_items||[]){
    const name=normalizeFood(item?.food_name);
    if(name)seen.add(row.meal_type+'|'+name);
  }
  return (type,name)=>seen.has(type+'|'+normalizeFood(name));
}
export function copiedStatus(original,choice,future){
  return future||choice==='planned'||(choice==='keep'&&original==='planned')?'planned':'manual';
}

export function openDayCopy({open,selected,today,shiftDay,load,review,locked}){
  const host=open(`<section class="day-copy">
    <div class="day-presets" role="group" aria-label="來源日期快捷">
      <button type="button" data-back="1">前一天</button>
      <button type="button" data-back="7">上週同日</button>
      <button type="button" data-back="0">從選定日複製</button>
    </div>
    <label class="day-source">從<input type="date" data-copy-from min="1900-01-01" max="9999-12-31" required></label>
    <p role="status" data-day-message></p>
    <button type="button" data-day-retry hidden>重新讀取</button>
    <div data-copy-content></div>
  </section>`);
  const q=s=>host.querySelector(s),from=q('[data-copy-from]'),content=q('[data-copy-content]');
  const message=q('[data-day-message]'),retry=q('[data-day-retry]');
  const shortcuts=[...host.querySelectorAll('[data-back]')];
  let generation=0;
  async function choose(source,destination){
    if(locked()||!host.isConnected)return;
    const id=++generation;
    const live=()=>host.isConnected&&id===generation;
    from.value=source;
    for(const b of shortcuts)b.setAttribute('aria-pressed',String(shiftDay(selected,-Number(b.dataset.back))===source));
    content.replaceChildren();retry.hidden=true;
    if(!source||!from.validity.valid){message.textContent='請選擇來源日期。';return;}
    message.textContent='讀取餐點中…';
    let rows;
    try{rows=await load(source);}
    catch{
      if(!live())return;
      message.textContent='來源餐點暫時無法讀取。';retry.hidden=false;
      retry.onclick=()=>void choose(source,destination);return;
    }
    if(!live())return;
    const entries=rows.filter(r=>r.meal_items?.length);
    if(!entries.length){message.textContent='這天沒有可複製的餐點，換一天看看。';return;}
    const unavailable=rows.length-entries.length;
    message.textContent=unavailable?unavailable+' 筆沒有食物明細，已略過。':'';
    content.innerHTML='<form class="meal-repeat"></form>';
    review(entries,destination,{source,live,host});
  }
  function sourcePicked(){
    const source=from.value;
    const dest=q('[data-destination]')?.value||selected;
    void choose(source,source===dest?source<today?today:shiftDay(source,1):dest);
  }
  from.onchange=sourcePicked;
  for(const b of shortcuts)b.onclick=()=>{
    const offset=Number(b.dataset.back);
    const target=offset?selected:selected<today?today:shiftDay(selected,1);
    void choose(shiftDay(selected,-offset),target);
  };
  void choose(shiftDay(selected,-1),selected);
}

// Compute automatic omissions separately from explicit checkmarks. Changing the
// destination restores only items the previous duplicate check had deselected.
export function guardDayCopy(form,entries,model,context,readDest){
  const q=s=>form.querySelector(s),dest=q('[data-destination]');
  const notice=q('[data-day-duplicates]'),retry=q('[data-dest-retry]'),all=q('[data-whole]');
  const list=[...form.querySelectorAll('.repeat-meal')].map((el,i)=>{
    const type=el.querySelector('select');
    const duplicate=context.carry?repeatedIndexes(entries[i].meal_items):new Set();
    const items=[...el.querySelectorAll('[data-pick]')].map((input,j)=>({
      input,repeated:duplicate.has(j),name:entries[i].meal_items[j].food_name,row:input.closest('.repeat-food'),auto:false
    }));
    el.querySelector('[data-group]').addEventListener('change',()=>items.forEach(it=>it.auto=false));
    for(const it of items)it.input.addEventListener('change',()=>it.auto=false);
    return {type,items};
  });
  const flat=list.flatMap(g=>g.items);
  let seq=0,seen=null,checkedDate='';
  function totals(){
    const checked=flat.filter(it=>it.input.checked).length;
    all.textContent=checked===flat.length?'取消全選':'全選';
    const count=flat.filter(it=>it.row.hasAttribute('data-overlap')&&!it.input.checked).length;
    const kept=flat.filter(it=>it.row.hasAttribute('data-overlap')&&it.input.checked).length;
    q('[data-day-count]').textContent='已選 '+checked+' / '+flat.length+' 項';
    if(seen)notice.textContent=[count?'已略過 '+count+' 項同餐同名食物，可勾回。':'',
      kept?'已勾選 '+kept+' 項可能重複的食物。':''].filter(Boolean).join(' ');
  }
  function update(){
    for(const group of list)for(const it of group.items){
      const match=it.repeated||seen(group.type.value,it.name);
      const was=it.row.hasAttribute('data-overlap');
      if(match&&!was&&it.input.checked){it.input.checked=false;it.auto=true;}
      if(!match&&it.auto){it.input.checked=true;it.auto=false;}
      it.row.toggleAttribute('data-overlap',match);
    }
    model.refresh();totals();
  }
  function active(value){
    for(const {type} of list)type.closest('.repeat-meal').inert=!value;
    all.disabled=!value;
    model.setReady(value);
  }
  async function check(){
    const date=dest.value,id=++seq;
    const live=()=>context.live()&&id===seq&&dest.value===date&&form.isConnected;
    active(false);seen=null;retry.hidden=true;
    if(!date||!dest.validity.valid){notice.textContent='請選擇複製目的日期。';return;}
    if(date===context.source){notice.textContent='請選擇與來源不同的日期。';return;}
    notice.textContent='核對目的日期的餐點中…';
    try{
      const rows=await readDest(date);
      if(!live())return;
      if(checkedDate!==date)for(const it of flat)it.row.removeAttribute('data-overlap');
      checkedDate=date;seen=existingFoods(rows);
      update();active(true);
    }catch{
      if(!live())return;
      notice.textContent='未能核對目的日期，請重試。';retry.hidden=false;
    }
  }
  for(const group of list)group.type.addEventListener('change',()=>{if(seen)update();});
  all.onclick=()=>{
    const select=flat.some(it=>!it.input.checked);
    for(const it of flat){it.input.checked=select;it.auto=false;}
    model.refresh();totals();
  };
  form.addEventListener('change',totals);
  dest.onchange=check;
  q('[data-today]').addEventListener('click',check);
  retry.onclick=check;
  totals();void check();
  return ()=>!!seen&&checkedDate===dest.value&&context.live();
}
