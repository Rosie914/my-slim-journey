import {parseFoodPortion,normalizeFood} from './food-memory.mjs';

const numbers=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','serving_weight_g'];
import {frequentMeals} from './meal-flow.mjs';
const tidy=n=>Math.round(n*10000)/10000;
const energy=foods=>foods.some(x=>x.calories==null||String(x.calories).trim()===''||!Number.isFinite(Number(x.calories))||Number(x.calories)<0)?'熱量待補':Math.round(foods.reduce((t,x)=>t+Number(x.calories),0))+' kcal';

// Rank meals of the selected type by distinct days. Keep one complete, recent example
// per combination rather than merging portions or items from different meals.
export function breakfastIdeas(history,selected,today){
  return mealIdeas(history,selected,today,'breakfast');
}
export function mealIdeas(history,selected,today,type){
  return frequentMeals(history,selected,today,type);
}

export function showBreakfast(host,ideas,onSelect,title="早餐常搭配"){
  host.replaceChildren();
  if(!ideas.length)return;
  const head=document.createElement('strong');head.textContent=title;host.append(head);
  for(const idea of ideas){
    const b=document.createElement('button');b.type='button';b.dataset.breakfast='';
    const label=document.createElement('span'),name=document.createElement('b'),meta=document.createElement('small');
    name.textContent=idea.items.map(x=>x.food_name).join(' ＋ ')+
      (idea.items.length===1&&idea.items[0].quantity?' · '+idea.items[0].quantity:'');
    const reason=idea.same>=2?'近 4 週有 '+idea.same+' 個週'+idea.weekday+'吃過':
      idea.days>1?'近 4 週吃過 '+idea.days+' 天':'最近吃過';
    meta.textContent=reason+' · '+energy(idea.items);
    const plus=document.createElement('i');plus.textContent='＋';plus.setAttribute('aria-hidden','true');
    label.append(name,meta);b.append(label,plus);b.onclick=()=>onSelect(idea.items);host.append(b);
  }
}

// Return original indexes so a search cannot redirect an action to a different combo.
export function findCombos(combos,query){
  const word=normalizeFood(query);
  return combos.map((combo,index)=>({combo,index})).filter(({combo})=>
    !word||[combo.name,...combo.items.map(i=>i?.food_name)].some(v=>normalizeFood(v).includes(word))
  ).sort((a,b)=>b.index-a.index);
}

function scaled(item,ratio){
  if(ratio===1)return {...item};
  const ref=parseFoodPortion(item.quantity);
  const copy={...item,quantity:ref?tidy(ref.count*ratio)+' '+ref.unit:
    item.quantity?'原份量的 '+tidy(ratio):tidy(ratio)+' 份'};
  for(const key of numbers){
    const v=item[key];
    copy[key]=v==null||v===''?null:Math.round(Number(v)*ratio*100)/100;
  }
  return copy;
}

// Only divided dishes take part in packing. A dish left out of the box
// is shared among diners at this meal without losing its remaining portion.
export function distribute(items,shared,shares,packed=shared){
  if(!Array.isArray(shares)||shares.length!==3||!shares.every(n=>Number.isFinite(n)&&n>=0&&n<=50)||shares[0]<=0||shared.length!==items.length||packed.length!==items.length)throw Error('請確認分裝份數');
  const [mine,others,box]=shares;
  const current=[],lunch=[],rest=[];
  items.forEach((food,i)=>{
    if(!shared[i]){current.push({...food});return;}
    const lunchShare=packed[i]?box:0;
    const total=mine+others+lunchShare;
    current.push(scaled(food,mine/total));
    if(others)rest.push(scaled(food,others/total));
    if(lunchShare)lunch.push(scaled(food,lunchShare/total));
  });
  return {current,lunch,rest};
}

const validShares=shares=>Array.isArray(shares)&&shares.length===3&&shares.every((v,i)=>
  Number.isFinite(v)&&v>=(i?0:.5)&&v<=50&&Number.isInteger(v*2));
export function readRatio(uid){
  try{
    const value=uid&&JSON.parse(localStorage.getItem('msj:prep-ratio:v1:'+uid));
    return validShares(value)?value:null;
  }catch{return null;}
}
export function rememberRatio(uid,shares){
  if(!uid||!validShares(shares))return;
  try{localStorage.setItem('msj:prep-ratio:v1:'+uid,JSON.stringify(shares));}catch{/* Optional convenience. */}
}

export function mountPrep({root,list,saved,nextLabel,update,uid}){
  const host=root.querySelector('[data-prep]');
  let enabled=saved?.enabled===true;
  const last=readRatio(uid);
  let shares=validShares(saved?.shares)?[...saved.shares]:[1,1,1];
  host.innerHTML='<button type="button" data-prep-toggle aria-expanded="false">自煮分裝</button>'+
    '<section hidden><p>輸入整鍋份量，單人餐點請取消「一起分裝」。</p>'+
    '<div class="prep-presets"><button type="button">三等份</button><button type="button">對方多一份</button><button type="button">兩人分食</button></div>'+
    '<button type="button" data-last-ratio hidden></button>'+
    '<div class="prep-rows"></div><div class="prep-bar" aria-hidden="true"><i></i><i></i><i></i></div>'+
    '<small data-prep-info role="status"></small>'+
    '<details class="prep-box" hidden><summary></summary><p>沒勾的菜只分給這餐的人。</p><div></div></details></section>';
  const toggle=host.querySelector('[data-prep-toggle]'),panel=host.querySelector('section');
  const reuse=panel.querySelector('[data-last-ratio]');
  const choices=panel.querySelector('.prep-box'),options=choices.querySelector('div');
  choices.ontoggle=()=>{
    if(choices.open&&!choices.hidden&&choices.isConnected)
      choices.scrollIntoView({block:'nearest'});
  };
  if(last){
    reuse.textContent='沿用上次比例 · '+last.join(' ∶ ');
    reuse.onclick=()=>{shares=[...last];update();};
  }
  const presets=[[1,1,1],[1,2,1],[1,1,0]];
  const buttons=[...panel.querySelectorAll('.prep-presets button')];
  buttons.forEach((b,i)=>b.onclick=()=>{shares=[...presets[i]];update();});
  const rows=['我的這餐','一起吃的人','隔天便當'].map((label,i)=>{
    const row=document.createElement('div');
    row.innerHTML='<span>'+label+'<small></small></span><button type="button" aria-label="減少'+label+'份數">−</button><b></b><button type="button" aria-label="增加'+label+'份數">＋</button>';
    panel.querySelector('.prep-rows').append(row);
    const min=i?0:.5;
    const [minus,plus]=row.querySelectorAll('button');
    minus.onclick=()=>{shares[i]=Math.max(min,shares[i]-.5);update();};
    plus.onclick=()=>{shares[i]=Math.min(50,shares[i]+.5);update();};
    return foods=>{
      row.querySelector('b').textContent=shares[i]+' 份';
      row.querySelector('small').textContent=foods.length?energy(foods):'—';
      minus.disabled=shares[i]<=min;plus.disabled=shares[i]>=50;
    };
  });
  toggle.onclick=()=>{
    enabled=!enabled;update();
    if(enabled)host.scrollIntoView({block:'start'});
  };
  function attach(wrapper,saved){
    wrapper.dataset.packLunch=String(saved?.packLunch!==false);
    const control=document.createElement('label');control.className='prep-check';
    control.innerHTML='<input type="checkbox" data-share-pot> <span>一起分裝</span>';
    control.hidden=true;control.querySelector('input').checked=saved.shared!==false;
    wrapper.querySelector('.ms-smart-item-head').after(control);
  }
  function plan(items){
    const flags=[...list.children].map(el=>enabled&&el.querySelector('[data-mode]').value!=='share'&&el.querySelector('[data-share-pot]').checked);
    const pack=[...list.children].map(el=>el.dataset.packLunch!=='false');
    const split=distribute(items,flags,shares,pack);
    return {...split,flags,active:flags.some(Boolean)};
  }
  const labels=new WeakMap();
  function drawBox(items,result){
    const {lunch,flags,active}=result;
    choices.hidden=!enabled||!active||!shares[2];
    if(choices.hidden){options.replaceChildren();return;}
    const protein=lunch.length&&lunch.every(f=>f.protein_g!=null&&Number.isFinite(+f.protein_g))?
      ' · 蛋白質 '+Math.round(lunch.reduce((sum,f)=>sum+Number(f.protein_g),0)*10)/10+' g':'';
    choices.querySelector('summary').textContent='選便當菜 · '+lunch.length+' 項'+protein;
    const rows=[];
    let packedIndex=0;
    [...list.children].forEach((el,i)=>{
      if(!flags[i])return;
      let label=labels.get(el);
      if(!label){
        label=document.createElement('label');
        label.innerHTML='<input type="checkbox" data-pack-food><span></span><small></small>';
        const box=label.querySelector('input');
        box.oninput=()=>{
          el.dataset.packLunch=String(box.checked);
        };
        labels.set(el,label);
      }
      const packed=el.dataset.packLunch!=='false';
      const part=packed?lunch[packedIndex++]:null;
      label.querySelector('input').checked=packed;
      label.querySelector('span').textContent=items[i].food_name||'未命名食物';
      label.querySelector('small').textContent=part?[part.quantity,energy([part])].filter(Boolean).join(' · '):'只分這餐';
      rows.push(label);
    });
    if(rows.length!==options.children.length||rows.some((row,i)=>row!==options.children[i]))options.replaceChildren(...rows);
  }
  function render(items){
    if(!items.length)enabled=false;
    const result=plan(items);
    const {current,lunch,rest,flags,active}=result;
    drawBox(items,result);
    reuse.hidden=!last||last.every((v,i)=>v===shares[i]);
    panel.hidden=!enabled;toggle.setAttribute('aria-expanded',String(enabled));
    toggle.textContent=enabled?'取消分裝':'自煮分裝';
    host.classList.toggle('is-splitting',enabled);
    [...list.children].forEach((el,i)=>{
      const control=el.querySelector('.prep-check'),box=control.querySelector('input');
      const already=el.querySelector('[data-mode]').value==='share';
      control.hidden=!enabled;box.hidden=already;
      control.querySelector('span').textContent=already?'已個別分食，不再分裝':flags[i]?'一起分裝 · 我吃 '+(current[i].quantity||'原份'):'只算我的這餐';
      const food=items[i];
      el.querySelector('[data-item-summary]').textContent=(flags[i]?'整鍋：':'我吃：')+(food.quantity||'未填份量')+' · '+(food.calories==null?'熱量待補':Number(food.calories.toFixed(1))+' kcal');
      el.querySelector('.meal-step b').textContent=flags[i]?'整鍋份量':'吃了多少';
    });
    if(enabled){
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(presets[i].every((v,j)=>v===shares[j]))));
      rows.forEach((draw,i)=>draw([current,rest,lunch][i]));
      // A single ratio bar is misleading when dishes have different recipients.
      panel.querySelector('.prep-bar').hidden=!active||!!shares[2]&&lunch.length!==flags.filter(Boolean).length;
      panel.querySelectorAll('.prep-bar i').forEach((bar,i)=>bar.style.flex=String(shares[i]));
      panel.querySelector('[data-prep-info]').textContent=!active?'未勾選食物，只儲存我的這餐':lunch.length?nextLabel+' 午餐 · 預存為未吃':shares[2]?'便當未選菜，只儲存這餐':'只儲存我的這餐';
    }
    return result;
  }
  return {attach,plan,render,resume:()=>{enabled=true;},snapshot:()=>({enabled,shares:[...shares]})};
}
