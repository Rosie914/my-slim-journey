const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const metrics={
  calories:['熱量','kcal'],protein_g:['蛋白質','g'],carbs_g:['碳水','g'],fat_g:['脂肪','g'],
  fiber_g:['纖維','g'],sugar_g:['糖','g'],sodium_mg:['鈉','mg']
};
const mealLabels={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'點心',other:'其他'};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(+v)&&+v>=0?+v:null;

export function nutrientSources(rows,key,planned=false){
  if(!Object.hasOwn(metrics,key))throw Error('Unknown nutrient');
  const foods=[];
  for(const row of rows){
    if((row.source==='planned')!==planned)continue;
    const items=row.meal_items||[];
    for(const item of items.length?items:[{}]){
      foods.push({id:row.id,type:row.meal_type,name:item.food_name||'未填食物',quantity:item.quantity,
        value:number(item[key])});
    }
  }
  const known=foods.filter(x=>x.value!==null);
  const subtotal=known.reduce((sum,x)=>sum+x.value,0);
  const total=known.length&&known.length===foods.length?subtotal:null;
  foods.sort((a,b)=>(b.value??-1)-(a.value??-1));
  return {total,subtotal:known.length?subtotal:null,missing:foods.length-known.length,
    foods:foods.map(item=>({...item,share:total>0?100*item.value/total:null}))};
}

export function sourceList(rows,key,planned){
  const {foods,total,subtotal,missing}=nutrientSources(rows,key,planned);
  const [title,unit]=metrics[key];
  const amount=v=>fmt.format(v)+' '+unit;
  const caption=subtotal===null?'尚未填寫'+title:total===null?'已知小計 '+amount(subtotal):
    (planned?'預計':'已吃')+'合計 '+amount(total);
  return `<p role="status">${caption}${missing?' · '+missing+' 項待補':''}</p>
    ${foods.map(({id,name,type,quantity,value,share})=>`<button type="button" data-fill-meal="${esc(id)}">
      <span><b>${esc(name)}</b><small>${mealLabels[type]||'其他'}${quantity?' · '+esc(quantity):''}</small></span>
      <span>${value===null?'待補':amount(value)}${share===null?'':'<small>'+fmt.format(share)+'%</small>'}</span>
      ${share===null?'':`<i aria-hidden="true"><i style="width:${Math.min(100,share)}%"></i></i>`}
    </button>`).join('')}`;
}
export function sourcePanel(rows,planned,key='calories',expanded=false){
  if(!rows.some(r=>(r.source==='planned')===planned))return '';
  if(!Object.hasOwn(metrics,key))key='calories';
  return `<details class="food-sources" ${expanded?'open':''}>
    <summary>${planned?'預計餐點':'已吃食物'}的營養來源</summary>
    <label>查看來源<select data-source-metric aria-label="選擇營養項目">
      ${Object.keys(metrics).map(k=>`<option value="${k}" ${k===key?'selected':''}>${metrics[k][0]}</option>`).join('')}
    </select></label>
    <div data-food-sources>${sourceList(rows,key,planned)}</div>
    <small>點食物可編輯該餐。數值齊全且合計大於零時才顯示占比。</small>
  </details>`;
}

const tw=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const shift=(day,n)=>new Date(Date.parse(day+'T00:00Z')+n*86400000).toISOString().slice(0,10);

// Latest valid sample per metric, even when weight and body fat arrived separately.
export function dailyMeasurements(rows){
  const results=new Map();
  for(const r of rows){
    const at=Date.parse(r.logged_at);
    if(!Number.isFinite(at))continue;
    const date=tw.format(at);
    const d=results.get(date)||{};
    for(const [key,field] of [['weight','weight_kg'],['bodyFat','body_fat_pct']]){
      const value=number(r[field]),old=d[key],id=String(r.id??'');
      if(value>0&&(!old||at>old.at||at===old.at&&id.localeCompare(old.id)>0))d[key]={value,at,id};
    }
    if(d.weight||d.bodyFat)results.set(date,d);
  }
  return results;
}
export function meanOfDays(points){
  const valid=points.filter(p=>Number.isFinite(p.value));
  return {days:valid.length,mean:valid.length?valid.reduce((s,p)=>s+p.value,0)/valid.length:null};
}
export function measurementSeries(byDay,end,period,key){
  const all=Array.from({length:period*2},(_,i)=>{
    const date=shift(end,i-period*2+1);
    return {date,value:byDay.get(date)?.[key]?.value??null};
  });
  const prior=meanOfDays(all.slice(0,period));
  const current=meanOfDays(all.slice(period));
  const points=all.slice(period).map((p,i)=>{
    const tail=meanOfDays(all.slice(period+i-6,period+i+1));
    return {...p,rolling:tail.days>=3&&p.value!==null?tail.mean:null};
  });
  const difference=current.days>=3&&prior.days>=3?current.mean-prior.mean:null;
  return {current,prior,points,difference};
}
