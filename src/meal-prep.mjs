import {parseFoodPortion,normalizeFood} from './food-memory.mjs';

const numbers=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg','serving_weight_g'];
const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const tidy=n=>Math.round(n*10000)/10000;
const dayMs=86400000;
const energy=foods=>foods.some(x=>x.calories==null)?'熱量待補':Math.round(foods.reduce((t,x)=>t+Number(x.calories),0))+' kcal';

// Rank meals of the selected type by distinct days. Keep one complete, recent example
// per combination rather than merging portions or items from different meals.
export function breakfastIdeas(history,selected,today){
  return mealIdeas(history,selected,today,'breakfast');
}
export function mealIdeas(history,selected,today,type){
  const before=Date.parse(selected<today?selected:today);
  const groups=new Map();
  for(const meal of history){
    if(meal.meal_type!==type||meal.source==='planned')continue;
    const at=Date.parse(meal.eaten_at);
    if(!Number.isFinite(at))continue;
    const date=localDay.format(at),age=(before-Date.parse(date))/dayMs;
    if(!(age>=1&&age<=28))continue;
    const foods=meal.meal_items;
    if(!Array.isArray(foods)||!foods.length||foods.length>100||foods.some(x=>!normalizeFood(x?.food_name)))continue;
    const id=JSON.stringify(foods.map(x=>[normalizeFood(x.brand),normalizeFood(x.food_name)]).sort());
    const group=groups.get(id)||{at:-Infinity,days:new Set()};
    group.days.add(date);
    if(at>group.at){
      group.at=at;
      group.items=foods.map(x=>Object.fromEntries(['food_name','quantity','nutrition_source','confidence',...numbers].map(k=>[k,x[k]??null])));
    }
    groups.set(id,group);
  }
  return [...groups.values()].filter(g=>g.items.length>1||g.days.size>=2)
    .sort((a,b)=>b.days.size-a.days.size||b.at-a.at).slice(0,2)
    .map(g=>({items:g.items,days:g.days.size}));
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
    const reason=idea.same>=2?'近 4 個週'+idea.weekday+'吃過 '+idea.same+' 次':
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
  const copy={...item,quantity:ref?tidy(ref.count*ratio)+' '+ref.unit:tidy(ratio)+' 份'};
  for(const key of numbers){
    const v=item[key];
    copy[key]=v==null||v===''?null:Math.round(Number(v)*ratio*100)/100;
  }
  return copy;
}

export function distribute(items,shared,shares){
  if(!Array.isArray(shares)||shares.length!==3||!shares.every(n=>Number.isFinite(n)&&n>=0&&n<=50)||shares[0]<=0||shared.length!==items.length)throw Error('請確認分裝份數');
  const [mine,others,box]=shares,total=mine+others+box;
  const current=[],lunch=[],rest=[];
  items.forEach((food,i)=>{
    if(!shared[i]){current.push({...food});return;}
    current.push(scaled(food,mine/total));
    if(others)rest.push(scaled(food,others/total));
    if(box)lunch.push(scaled(food,box/total));
  });
  return {current,lunch,rest};
}

export function mountPrep({root,list,saved,nextLabel,update}){
  const host=root.querySelector('[data-prep]');
  let enabled=saved?.enabled===true;
  let shares=Array.isArray(saved?.shares)&&saved.shares.length===3&&saved.shares.every((x,i)=>Number.isFinite(x)&&x>=(i?0:.5)&&x<=50)?[...saved.shares]:[1,1,1];
  host.innerHTML='<button type="button" data-prep-toggle aria-expanded="false">自煮分裝</button>'+
    '<section hidden><p>勾選要分的整鍋食物。已是個人份量的食物請取消勾選。</p>'+
    '<div class="prep-presets"><button type="button">三等份</button><button type="button">對方多一份</button><button type="button">兩人分食</button></div>'+
    '<div class="prep-rows"></div><div class="prep-bar" aria-hidden="true"><i></i><i></i><i></i></div>'+
    '<small data-prep-info role="status"></small></section>';
  const toggle=host.querySelector('[data-prep-toggle]'),panel=host.querySelector('section');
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
    const control=document.createElement('label');control.className='prep-check';
    control.innerHTML='<input type="checkbox" data-share-pot> <span>一起分裝</span>';
    control.hidden=true;control.querySelector('input').checked=saved.shared!==false;
    wrapper.querySelector('.ms-smart-item-head').after(control);
  }
  function plan(items){
    const flags=[...list.children].map(el=>enabled&&el.querySelector('[data-mode]').value!=='share'&&el.querySelector('[data-share-pot]').checked);
    const split=distribute(items,flags,shares);
    return {...split,flags,active:flags.some(Boolean)};
  }
  function render(items){
    if(!items.length)enabled=false;
    const result=plan(items);
    const {current,lunch,rest,flags,active}=result;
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
      panel.querySelectorAll('.prep-bar i').forEach((bar,i)=>bar.style.flex=String(shares[i]));
      panel.querySelector('[data-prep-info]').textContent=!active?'未勾選食物，只儲存我的這餐':lunch.length?'另存 '+nextLabel+' 午餐 · 未吃':'只儲存我的這餐';
    }
    return result;
  }
  return {attach,plan,render,resume:()=>{enabled=true;},snapshot:()=>({enabled,shares:[...shares]})};
}
