import {dayPortions} from './diary-actions.mjs';
import {parseFoodPortion,resolveFoodMemory} from './food-memory.mjs';

const round=n=>Math.round(n*10000)/10000;
const weightUnit=u=>u==='g'||u==='ml';
export function basis(item){
  const parsed=parseFoodPortion(item.quantity);
  if(parsed)return parsed;
  if(!item.quantity&&Number(item.serving_weight_g)>0)return {count:Number(item.serving_weight_g),unit:'g'};
  return {count:1,unit:'份'};
}
export function pickerSuggestions(text,personal){
  const query=text.normalize('NFKC').replace(/\s+/g,'');
  if(!query||query.length>80)return [];
  const match=resolveFoodMemory(query,personal);
  if(match.groups?.length===1 && !match.groups[0].requireConfirmation&&!match.groups[0].incompatible&&match.groups[0].candidates.length)
    return match.groups[0].candidates.map(c=>({...c,label:c.label||'依紀錄換算'})).slice(0,6);
  return [];
}
export function pantry(text){
  const query=text.normalize('NFKC').trim();
  return ['白飯1碗','水煮蛋1顆','地瓜1條','香蕉1根','雞蛋1顆','蘋果1顆'].map(s=>resolveFoodMemory(s).groups[0]?.candidates[0])
   .filter(c=>c&&c.item.food_name.includes(query)).map(c=>({...c,label:'一般估算'}));
}
export function amountPicker(host,change){
  const box=document.createElement('div');
  box.className='meal-amount';
  box.innerHTML='<div class="meal-step"><b>吃了多少</b><div><button type="button" data-minus aria-label="減少份量">−</button><input data-amount type="number" step="any" min="0.001" inputmode="decimal" aria-label="實際食用量"><span data-measure></span><button type="button" data-plus aria-label="增加份量">＋</button></div></div><div class="meal-presets"></div>';
  host.append(box);
  const input=box.querySelector('input'),label=box.querySelector('span'),chips=box.lastElementChild;
  // For foods recorded by weight, show ratios first. Exact amounts stay one tap away.
  const step=box.querySelector('.meal-step'),precise=document.createElement('button');
  precise.type='button';precise.hidden=true;precise.className='meal-precise';
  box.append(precise);
  function showStep(on){
    step.hidden=!on;
    precise.setAttribute('aria-expanded',String(on));
    precise.textContent=on?'收起數字輸入':unit==='ml'?'輸入毫升數':'輸入克數';
  }
  precise.onclick=()=>showStep(step.hidden);
  input.addEventListener('invalid',()=>showStep(true));
  let unit='',base=1;
  const changeBy=dir=>{
    const delta=weightUnit(unit)?10:['杯','份','碗','盤'].includes(unit) ? 0.5 : 1;
    const n=Number(input.value)||0;
    change(round(dir>0?n+delta:n>delta?n-delta:n/2));
  };
  box.querySelector('[data-minus]').onclick=()=>changeBy(-1);
  box.querySelector('[data-plus]').onclick=()=>changeBy(1);
  input.oninput=()=>change(input.value);
  input.onfocus=()=>input.select();
  return (ref,n)=>{
    const changed=unit!==ref.unit||base!==ref.count;
    const previous=unit;
    unit=ref.unit;base=ref.count;
    if(unit!==previous){
      precise.hidden=!weightUnit(unit);
      showStep(!weightUnit(unit)||!!previous);
    }
    if(n==null||n==='')showStep(true);
    if(document.activeElement!==input||Number(input.value)!==Number(n))input.value=n==null?'':String(round(n));
    label.textContent=unit;
    if(changed||!chips.childElementCount){
      chips.replaceChildren();
      const labels=dayPortions(unit,base);
      for(const ratio of [.5,1,1.5,2]){
        const chip=document.createElement('button');
        chip.type='button';chip.dataset.preset=String(ratio);
        chip.textContent=labels[chips.childElementCount];
        chip.onclick=()=>change(round(base*ratio));
        chips.append(chip);
      }
    }
    for(const c of chips.children)c.setAttribute('aria-pressed',String(Number(n)===round(base*Number(c.dataset.preset))));
  };
}
export function attachPortion(wrapper,refresh){
  const get=k=>wrapper.querySelector('[data-'+k+']');
  const port=wrapper.querySelector('.ms-portion'),more=document.createElement('details');
  more.className='meal-advanced';
  more.innerHTML='<summary>分食、剩食與其他換算</summary>';
  port.before(more);more.append(port);
  const slot=document.createElement('div');
  wrapper.querySelector('.ms-smart-item-head').after(slot);
  let ref,original,grams;
  const switcher=document.createElement('button');
  switcher.type='button';switcher.className='meal-unit';
  const choose=value=>{
    get('mode').value='count';
    get('base-count').value=String(ref.count);
    get('eat-count').value=String(value);
    get('unit').value=ref.unit;
    refresh();
  };
  const draw=amountPicker(slot,choose);
  more.append(switcher);
  switcher.onclick=()=>{
    const amount=Number(slot.querySelector('[data-amount]').value);
    if(!grams||!(amount>0))return;
    const ratio=amount/ref.count;
    ref=ref.unit==='g'?original:{count:grams,unit:'g'};
    choose(round(ratio*ref.count));
  };
  return (base,c)=>{
    original=basis(base);
    grams=Number(base.serving_weight_g);

    ref=c.mode==='count'&&Number(c['base-count'])>0&&c.unit.trim()?{count:Number(c['base-count']),unit:c.unit.trim()}:basis(base);
    const canSwitch=grams>0&&original.unit!=='g'&&[original.unit,'g'].includes(ref.unit);
    switcher.hidden=!canSwitch;
    switcher.textContent=ref.unit==='g'?'換成'+original.unit:'換成克數';
    const value={original:ref.count,count:c['eat-count'],multiple:ref.count*c.factor,
      remaining:ref.count*(1-c.remaining/100),share:ref.count*c['share-own']/c['share-total']}[c.mode];
    draw(ref,value!==''&&Number.isFinite(+value)&&+value>0?+value:null);
  };
}
const editControls=new WeakMap();
export const editPortionControl=row=>editControls.get(row)??null;
export function editPortions(form,originals,fields,addedRow){
  const rows=addedRow?[addedRow]:form.querySelectorAll('[data-items] > .ms-item');
  for(const row of rows){
    const item=originals[Number(row.dataset.originalIndex)];
    if(!item?.food_name)continue;
    const get=k=>row.querySelector('[data-n="'+k+'"]');
    const ref=basis(item);
    const slot=document.createElement('div');
    row.querySelector('.ms-row').after(slot);
    const title=row.querySelector('.ms-row b');
    title.textContent=item.food_name;
    const details=document.createElement('details');
    details.innerHTML='<summary>修改食物與營養</summary>';
    while(slot.nextSibling)details.append(slot.nextSibling);
    row.append(details);
    const recap=document.createElement('small');recap.className='meal-recap';slot.after(recap);
    const show=()=>{recap.textContent=['calories','protein_g','carbs_g','fat_g'].map((k,i)=>['','蛋白質 ','碳水 ','脂肪 '][i]+(get(k).value===''?'—':(+get(k).value)+(!i?' kcal':'g'))).join(' · ');};
    const change=n=>{
      if(!(Number(n)>0))return;
      const original=Number(n)===round(ref.count);
      const f=original?1:Number(n)/ref.count;
      for(const k of fields)if(item[k]!=null&&item[k]!=='')get(k).value=String(original?item[k]:Math.round(Number(item[k])*f*100)/100);
      get('quantity').value=original?(item.quantity??''):n+' '+ref.unit;
      draw(ref,n);show();
      // A pure serving conversion retains the food source and AI confidence.
      slot.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const draw=amountPicker(slot,change);
    editControls.set(row,{count:ref.count,get value(){return slot.querySelector('[data-amount]').value;},set:change});
    slot.querySelector('input').required=true;
    draw(ref,ref.count);show();
    details.addEventListener('input',e=>{
      if(!e.isTrusted)return;
      show();title.textContent=get('food_name').value||'食物';
      // Preserve explicit edits instead of rescaling the old nutritional basis.
      editControls.delete(row);
      slot.remove();
    });
  }
}
