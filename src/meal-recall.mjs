import {parseFoodPortion} from './food-memory.mjs';
import {dayTW,shift} from './period-report.mjs';

const types={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'點心',other:'其他'};
const clock=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,'');
const md=d=>d.slice(5).replace('-','/');
const dated=r=>Number.isFinite(Date.parse(r.eaten_at))?dayTW(r.eaten_at):'';
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const known=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&typeof v!=='boolean'&&Number.isFinite(+v)&&+v>=0;
function total(rows,key){
  let sum=0;
  for(const r of rows){
    if(!r.meal_items?.length)return null;
    for(const item of r.meal_items){
      if(!known(item[key]))return null;
      sum+=Number(item[key]);
    }
  }
  return rows.length?sum:null;
}
const amount=(v,u)=>v===null?'—':fmt.format(v)+u;

// Count each calendar date once per meal type. Sum split records first and
// calculate each average only across dates with all values for that nutrient.
// Combine split entries for the same food and meal slot on a Taipei date.
// Unknown quantities and mixed units cannot establish a usual serving.
function usualServing(slots){
  const counts=new Map();
  for(const row of slots.values()){
    if(!row.valid)continue;
    const count=Number(row.count.toFixed(4));
    if(!count)continue;
    const label=types[row.type]+' · '+count+' '+row.unit;
    counts.set(label,(counts.get(label)||0)+1);
  }
  const ranked=[...counts].sort((a,b)=>b[1]-a[1]);
  if(!ranked.length||ranked[0][1]<2||ranked[0][1]===ranked[1]?.[1])return null;
  return {label:ranked[0][0],days:ranked[0][1]};
}
export function mealPatterns(rows,start,end){
  const groups=new Map(),foods=new Map(),byDay=new Map();
  for(const meal of rows){
    const date=dated(meal);
    if(!date||date<start||date>=end||meal.source==='planned')continue;
    const type=Object.hasOwn(types,meal.meal_type)?meal.meal_type:'other';
    if(!groups.has(type))groups.set(type,new Map());
    for(const map of [groups.get(type),byDay]){
      if(!map.has(date))map.set(date,[]);
      map.get(date).push(meal);
    }
    for(const food of meal.meal_items||[]){
      const name=String(food.food_name||'').trim(),key=JSON.stringify([norm(food.brand),norm(name)]);
      if(!name)continue;
      if(!foods.has(key))foods.set(key,{name,dates:new Set(),slots:new Map()});
      const record=foods.get(key),slot=date+':'+type;
      record.dates.add(date);
      const portion=parseFoodPortion(food.quantity);
      if(!record.slots.has(slot))record.slots.set(slot,{type,unit:portion?.unit,count:0,valid:true});
      const row=record.slots.get(slot);
      if(!portion||portion.unit!==row.unit)row.valid=false;
      else row.count+=portion.count;
    }
  }
  const gaps=[];
  for(let d=start;d<end&&gaps.length<31;d=shift(d,1)){
    const meals=byDay.get(d);
    if(!meals)gaps.push({date:d,reason:'未記錄'});
    else if(['calories','protein_g','carbs_g','fat_g'].some(k=>total(meals,k)===null))gaps.push({date:d,reason:'營養待補'});
  }
  const breakdown=Object.keys(types).filter(t=>groups.has(t)).map(type=>{
    const days=[...groups.get(type).values()];
    function metric(key){
      const totals=days.map(meals=>total(meals,key)).filter(v=>v!==null);
      return {days:totals.length,avg:totals.length?totals.reduce((a,b)=>a+b,0)/totals.length:null};
    }
    return {type,days:days.length,calories:metric('calories'),protein:metric('protein_g')};
  });
  const top=[...foods.values()].filter(f=>f.dates.size>1).sort((a,b)=>b.dates.size-a.dates.size).slice(0,3).map(f=>{
    const serving=usualServing(f.slots);
    return {name:f.name,days:f.dates.size,...(serving?{serving}:{})};
  });
  return {breakdown,top,gaps};
}
export function mealBreakdown(rows,start,end,coach=false){
  const {breakdown,top,gaps}=mealPatterns(rows,start,end);
  if(!breakdown.length&&!coach)return '';
  const metric=(m,unit,days)=>amount(m.avg,unit)+(m.days<days?'<small>'+m.days+' 天有數值</small>':'');
  const table=breakdown.length?`<div class="recall-metrics"><span>餐別</span><span>平均熱量</span><span>平均蛋白質</span>
    ${breakdown.map(r=>`<b>${types[r.type]}<small>${r.days} 天</small></b><span>${metric(r.calories,' kcal',r.days)}</span><span>${metric(r.protein,' g',r.days)}</span>`).join('')}</div>
    <p>同一天分開記的同餐會合計。各項平均只算已吃且數值齊全的日期。</p>`:'';
  return `<details class="meal-patterns"><summary>餐別分析${coach&&gaps.length?' · '+gaps.length+' 天可補登':''}</summary>
     <small>${md(start)} – ${md(shift(end,-1))}</small>${table}
     ${top.length?'<p>常吃食物</p><div class="recall-frequent">'+top.map(f=>'<span>'+escape(f.name)+' · '+f.days+' 天'+
       (f.serving?'<small>常見份量 · '+escape(f.serving.label)+'（'+f.serving.days+' 天）</small>':'')+'</span>').join('')+'</div>':''}
     ${coach&&gaps.length?'<p>點日期查看或補登</p><div class="recall-gaps">'+gaps.map(g=>'<button type="button" data-coach-day="'+g.date+'" '+(g.reason==='營養待補'?'data-review-missing':'')+' >'+md(g.date)+' '+g.reason+'</button>').join('')+'</div>':''}
   </details>`;
}
// Spread the ten examples across logged dates before taking second meals.
// Ties favor underrepresented meal types, then the newest record.
export function aiMealSample(meals){
  const rows=meals.filter(m=>m.source!=='planned'&&dated(m)&&m.meal_items?.some(i=>norm(i?.food_name)))
    .sort((a,b)=>Date.parse(b.eaten_at)-Date.parse(a.eaten_at))
    .map(m=>({date:dated(m),mealType:Object.hasOwn(types,m.meal_type)?m.meal_type:'other',meal:m}));
  const days=new Map(),slots=new Map(),selected=[];
  const score=row=>(days.get(row.date)||0)*11+(slots.get(row.mealType)||0);
  while(rows.length&&selected.length<10){
    let best=0;
    for(let i=1;i<rows.length;i++)if(score(rows[i])<score(rows[best]))best=i;
    const [row]=rows.splice(best,1);
    days.set(row.date,(days.get(row.date)||0)+1);
    slots.set(row.mealType,(slots.get(row.mealType)||0)+1);
    selected.push(row);
  }
  return selected.sort((a,b)=>Date.parse(b.meal.eaten_at)-Date.parse(a.meal.eaten_at))
    .map(({date,mealType,meal})=>({date,mealType,items:meal.meal_items.filter(i=>norm(i?.food_name)).slice(0,6).map(i=>({
      name:String(i.food_name||'').slice(0,48),quantity:String(i.quantity||'').slice(0,24),
      calories:known(i.calories)?Number(i.calories):null,proteinG:known(i.protein_g)?Number(i.protein_g):null
    }))}));
}
export function aiMealPreview(meals){
  if(!meals.length)return '<p class="muted">這次沒有可供參考的餐點明細。</p>';
  return `<details class="meal-patterns ai-food-preview"><summary>選擇餐點明細 <span data-sample-count>${meals.length} / ${meals.length}</span></summary>
    <p>優先選取不同日期與餐別。未勾選的餐點仍列入週統計，本次不傳明細。</p>
    <button type="button" data-sample-toggle>取消全選</button>
    ${meals.map((m,i)=>`<label class="coach-sample"><input type="checkbox" data-sample="${i}" checked>
     <span><b>${md(m.date)} · ${escape(types[m.mealType]||'其他')}</b>
     ${m.items.map(item=>`<span>${escape(item.name)} ${escape(item.quantity)}<small>${amount(item.calories,' kcal')} · 蛋白質 ${amount(item.proteinG,' g')}</small></span>`).join('')}</span></label>`).join('')}</details>`;
}
export function bindMealPreview(anchor,meals){
  const panel=anchor.querySelector('.ai-food-preview');
  const inputs=Array.from(panel?.querySelectorAll('[data-sample]')||[]);
  const toggle=panel?.querySelector('[data-sample-toggle]');
  const selected=()=>meals.filter((_,i)=>inputs[i]?.checked);
  if(toggle){
    function refresh(){
      const count=selected().length;
      panel.querySelector('[data-sample-count]').textContent=count+' / '+meals.length;
      toggle.textContent=count?'取消全選':'全選餐點';
    }
    panel.onchange=refresh;
    toggle.onclick=()=>{
      const all=!selected().length;
      for(const input of inputs)input.checked=all;
      refresh();
    };
  }
  return {selected,lock(value){for(const el of [...inputs,toggle])if(el)el.disabled=value;}};
}
export function filterHistory(rows,query,type='',state=''){
  const tokens=String(query).normalize('NFKC').trim().split(/[\s、,，+]+/).map(norm).filter(Boolean);
  return rows.filter(m=>{
    if(type&&m.meal_type!==type||state&&((state==='planned')!==(m.source==='planned')))return false;
    const fields=[m.notes,types[m.meal_type],...(m.meal_items||[]).flatMap(i=>[i.food_name,i.brand,i.quantity])].map(norm);
    return tokens.every(token=>fields.some(field=>field.includes(token)));
  });
}
export function historyBounds(today,month){
  if(!month)return {start:shift(today,-89),end:shift(today,1)};
  if(!/^\d{4}-(0[1-9]|1[012])$/.test(month)||month>today.slice(0,7)||month<'1900-01')throw Error('請選擇有效月份');
  return {start:month+'-01',end:month===today.slice(0,7)?shift(today,1):shift(month+'-01',31).slice(0,7)+'-01'};
}
export function mountMealSearch(host,{today,selected,read,visit,copy}){
  host.innerHTML=`<div class="recall-controls">
    <input type="search" aria-label="搜尋食物或備註" placeholder="食物、備註，或輸入「吐司 拿鐵」" maxlength="100">
    <div><select aria-label="搜尋期間" data-range><option value="recent">近 90 天</option><option value="month">指定月份</option></select>
    <select aria-label="篩選餐別" data-kind><option value="">全部餐別</option>${Object.entries(types).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
    <select aria-label="篩選狀態" data-state><option value="">全部狀態</option><option value="actual">已吃</option><option value="planned">未吃</option></select></div>
    <input type="month" aria-label="搜尋月份" value="${(selected<today?selected:today).slice(0,7)}" min="1900-01" max="${today.slice(0,7)}" hidden>
    </div><p role="status"></p><div class="recall-results"></div>`;
  const q=s=>host.querySelector(s),query=q('[type=search]'),month=q('[type=month]'),range=q('[data-range]'),results=q('.recall-results'),status=q('[role=status]');
  let request=0,rows=[],matches=[],limit=8,loaded=false;
  function draw(){
    if(!loaded)return;
    matches=filterHistory(rows,query.value,q('[data-kind]').value,q('[data-state]').value);
    status.textContent=matches.length?'找到 '+matches.length+' 筆餐點':'這段期間找不到符合的餐點，可換個月份或關鍵字。';
    results.innerHTML=matches.slice(0,limit).map((m,i)=>{
      const foods=m.meal_items.map(f=>[f.food_name,f.quantity].filter(Boolean).join(' ')).join('、');
      const when=dated(m).slice(2).replaceAll('-','/')+' · '+(types[m.meal_type]||'其他')+' '+clock.format(new Date(m.eaten_at));
      return `<article><button type="button" data-visit="${i}" aria-label="查看 ${escape(when)} 的紀錄"><small>${escape(when)}</small><b>${escape(foods||'餐點')}</b>
        <small>${m.source==='planned'?'未吃':'已吃'} · ${amount(total([m],'calories'),' kcal')} · 查看 ›</small></button>
        <button type="button" data-reuse="${i}">複製</button></article>`;
    }).join('')+(matches.length>limit?'<button type="button" data-next>再顯示 8 筆</button>':'');
  }
  async function load(){
    const ticket=++request;loaded=false;limit=8;results.replaceChildren();status.textContent='正在讀取餐點…';
    month.hidden=range.value!=='month';
    try{
      if(!month.hidden&&!month.value)throw Error('請選擇月份');
      const {start,end}=historyBounds(today,month.hidden?'':month.value);
      const data=await read(start,end);
      if(!host.isConnected||ticket!==request)return;
      rows=data.filter(m=>m.meal_items?.length&&dated(m)>=start&&dated(m)<end);
      loaded=true;draw();
    }catch{
      if(host.isConnected&&ticket===request){status.textContent='無法讀取，請確認月份與網路連線。';results.innerHTML='<button type="button" data-reload>重新讀取</button>';}
    }
  }
  query.oninput=q('[data-kind]').onchange=q('[data-state]').onchange=()=>{limit=8;draw();};
  range.onchange=month.onchange=load;
  results.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-reload'))return void load();
    if(!loaded)return;
    if(b.hasAttribute('data-next')){limit+=8;draw();return;}
    const meal=matches[Number(b.dataset.visit??b.dataset.reuse)];
    if(!meal)return;
    if(b.hasAttribute('data-visit'))visit(meal,dated(meal));else copy(meal);
  };
  void load();
}
