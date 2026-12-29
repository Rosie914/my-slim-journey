import {intakeState} from './diary-actions.mjs';

const modes={calories:'kcal',protein_g:'g',carbs_g:'g'};
const measured=value=> (typeof value==='number'||typeof value==='string'&&value.trim()!=='')
  && Number.isFinite(Number(value)) && Number(value)>=0;

// Missing items must not turn into zero intake or reduce the monthly mean.
export function monthDays(rows,today,formatter){
  const dates=new Map();
  for(const row of rows){
    const stamp=new Date(row.eaten_at);
    if(!Number.isFinite(+stamp))continue;
    const date=formatter.format(stamp), planned=row.source==='planned';
    if(!planned&&date>today)continue;
    const d=dates.get(date)||{actual:0,planned:0,calories:0,protein_g:0,carbs_g:0};
    dates.set(date,d);
    if(planned){d.planned++;continue;}
    d.actual++;
    for(const key of Object.keys(modes)){
      const items=row.meal_items;
      if(!items?.length||!items.every(item=>measured(item?.[key])))d[key]=null;
      else if(d[key]!==null)d[key]+=items.reduce((t,item)=>t+Number(item[key]),0);
    }
  }
  return dates;
}
export function monthCaption(dates,mode){
  const days=[...dates.values()], eaten=days.filter(d=>d.actual);
  if(!days.length)return '這個月還沒有飲食紀錄';
  if(!modes[mode]){
    const planned=days.reduce((n,d)=>n+d.planned,0);
    return '● 已吃 '+eaten.length+' 天　○ 未吃 '+planned+' 筆';
  }
  const totals=eaten.map(d=>d[mode]).filter(Number.isFinite);
  const avg=totals.length?Math.round(totals.reduce((a,b)=>a+b,0)/totals.length):null;
  return (avg===null?'還沒有完整數值':totals.length+' 天平均 '+avg+' '+modes[mode])
    +(totals.length<eaten.length?' · — 資料不全':'')+(days.some(d=>d.planned)?' · ○ 未吃':'');
}
const calendarThresholdPercent=115;
export const calendarColorHint='熱量、碳水各達當日目標的 '+calendarThresholdPercent+'% 才標色';
const tones={energy:'熱量較高',carb:'高碳日',both:'兩者皆高'};
const colorMetrics=[
  {tone:'energy',label:'熱量',field:'calories',target:'calorieTarget',unit:'kcal'},
  {tone:'carb',label:'碳水',field:'carbs_g',target:'carbs',unit:'g'}
];
function highReadings(day,goal){
  if(!day?.actual||!goal?.ready)return [];
  const readings=[];
  for(const metric of colorMetrics){
    const value=day[metric.field],target=goal[metric.target];
    if(!measured(value)||!measured(target)||Number(target)<=0)continue;
    const threshold=Math.ceil(Number(target)*calendarThresholdPercent/100);
    if(Math.round(value)>=threshold)readings.push({...metric,threshold});
  }
  return readings;
}
function readingTone(readings){
  return readings.length===2?'both':readings[0]?.tone||'';
}
export function dayTone(day,goal){
  return readingTone(highReadings(day,goal));
}
export function toneReason(day,goal){
  const readings=highReadings(day,goal);
  if(!readings.length)return '';
  return tones[readingTone(readings)]+' · '+readings.map(r=>r.label+'門檻 '+r.threshold+' '+r.unit).join('、');
}
export function toneKey(){
  return Object.entries(tones).map(([key,label])=>`<span data-tone="${key}">${label}</span>`).join('');
}
export function toneDetail(d,goal){
  if(!d?.actual||!goal?.ready)return '';
  const parts=[];
  for(const [key,label,unit,target] of [['calories','熱量','kcal',goal.calorieTarget],['carbs_g','碳水','g',goal.carbs]]){
    if(!measured(target)||Number(target)<=0)continue;
    const value=measured(d[key])?Math.round(d[key]):'—';
    parts.push(label+' '+value+' / '+target+' '+unit);
  }
  if(!parts.length)return '';
  const label=toneReason(d,goal);
  return (label?label+' · ':'')+'攝取／目標\n'+parts.join('　');
}
export function dateMark(d,mode,goal){
  if(!d)return {text:'',html:''};
  const metric=modes[mode]&&d.actual;
  const amount=metric?(Number.isFinite(d[mode])?Math.round(d[mode]):'—'):null;
  const tone=metric&&amount!=='—'&&mode!=='protein_g'?dayTone(d,goal):'';
  const text=[tones[tone],d.actual?'已吃 '+d.actual+' 筆':'',d.planned?'未吃 '+d.planned+' 筆':'',
    metric?(amount==='—'?'資料不全':amount+' '+modes[mode]):''].filter(Boolean).join('，');
  const actual=!d.actual?'':metric?'':'<i class="diary-date-dot actual"></i>';
  const pending=d.planned?'<i class="diary-date-dot planned"></i>':'';
  const badge=metric?'<small'+(tone?' data-tone="'+tone+'"':'')+'>'+(amount>=10000?'9999+':amount)+'</small>':'';
  return {text,html:'<span class="diary-day-detail" aria-hidden="true">'+actual+pending+badge+'</span>'};
}

export function makeBatch(rows,status,type,canToggle,sources){
  const edits=[];
  for(const row of rows){
    const before={source:row.source,meal_type:row.meal_type};
    const after={...before};
    if(type)after.meal_type=type;
    if(status&&canToggle&&(status==='planned')!==(before.source==='planned')){
      after.source=status==='planned'?'planned':sources.get(row.id)||intakeState(row,true);
    }
    if(after.source!==before.source||after.meal_type!==before.meal_type)
      edits.push({id:row.id,at:row.eaten_at,before,after});
  }
  return edits;
}

export function reverseBatch(edits){
  return edits.map(e=>({...e,before:e.after,after:e.before}));
}

// The server checks the original owner, timestamp and both editable fields on every write.
// A changed or missing row never enters the list of confirmed writes.
export async function applyBatch(db,uid,edits,live=()=>true){
  const done=[],conflicts=[],retry=[];
  for(const [i,e] of edits.entries()){
    if(!live()){retry.push(...edits.slice(i));break;}
    const patch=Object.fromEntries(Object.entries(e.after).filter(([k,v])=>e.before[k]!==v));
    try{
      const {data,error}=await db.from('meals').update(patch)
        .eq('user_id',uid).eq('id',e.id).eq('eaten_at',e.at)
        .eq('source',e.before.source).eq('meal_type',e.before.meal_type)
        .select('id,source,meal_type').maybeSingle();
      if(error)throw error;
      if(data?.id===e.id&&data.source===e.after.source&&data.meal_type===e.after.meal_type)done.push(e);
      else conflicts.push(e);
    }catch{retry.push(e);}
  }
  return {done,conflicts,retry};
}

export function batchEditor({rows,canToggle,sources,types,options,esc,clock,open,save}){
  const status='<option value="">維持原狀</option><option value="actual">已吃</option><option value="planned">未吃</option>';
  const labels=x=>types[x.meal_type]+' · '+(x.source==='planned'?'未吃':'已吃');
  const body=open(`<section class="diary-batch">
    <div class="batch-head"><strong data-batch-count aria-live="polite"></strong><button type="button" data-select-all>全選</button></div>
    <div class="batch-options">
      ${canToggle?'<label>用餐狀態<select data-status-pick>'+status+'</select></label>':''}
      <label>餐別<select data-type-pick><option value="">維持原餐別</option>${options('')}</select></label>
    </div>
    <div class="batch-list">${rows.map((r,i)=>`<label>
      <input type="checkbox" value="${i}"><span><b>${esc(r.meal_items?.map(x=>x.food_name).join('、')||types[r.meal_type])}</b>
      <small>${esc(clock(new Date(r.eaten_at)))} · ${esc(labels(r))}</small><em></em></span>
    </label>`).join('')}</div>
    <div class="batch-apply"><button type="button" data-apply-batch disabled></button></div>
  </section>`);
  const q=s=>body.querySelector(s);
  const all=q('[data-select-all]'),apply=q('[data-apply-batch]'),checks=[...body.querySelectorAll('.batch-list input')];
  let edits=[];
  function update(){
    const selected=checks.filter(c=>c.checked).map(c=>rows[c.value]);
    all.textContent=selected.length===rows.length?'取消全選':'全選';
    q('[data-batch-count]').textContent='已選 '+selected.length+' / '+rows.length+' 筆';
    edits=makeBatch(selected,q('[data-status-pick]')?.value,q('[data-type-pick]').value,canToggle,sources);
    const byId=new Map(edits.map(e=>[e.id,e]));
    for(const c of checks){
      const change=byId.get(rows[c.value].id);
      c.closest('label').querySelector('em').textContent=change?'改為 '+labels(change.after):'';
    }
    apply.disabled=!edits.length;
    apply.textContent=edits.length?'套用 '+edits.length+' 筆變更':selected.length?'請選擇不同的狀態或餐別':'選擇要修改的餐點';
  }
  q('.diary-batch').onchange=update;
  all.onclick=()=>{const checked=!checks.every(c=>c.checked);for(const c of checks)c.checked=checked;update();};
  apply.onclick=async()=>{
    const controls=body.querySelectorAll('.diary-batch :is(button,input,select)');
    controls.forEach(el=>el.disabled=true);
    apply.textContent='儲存中…';
    try{await save(edits);}finally{controls.forEach(el=>el.disabled=false);if(apply.isConnected)update();}
  };
  update();
}
