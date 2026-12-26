import {summarizeDailyMap,taipeiDay} from './activity-dedupe.js';

export const metrics={
  workoutCalories:['運動消耗','kcal'], activeCalories:['全天活動','kcal'],steps:['步數','步'], minutes:['時間','分'],
  weight_kg:['體重','kg'],body_fat_pct:['體脂率','%']
};
export const mondayIndex=date=>(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
export function calendarValues(records,key,month){
  const values=new Map();
  const measure=key==='weight_kg'||key==='body_fat_pct';
  if(measure){
    // Pick each latest valid measurement independently, including fat-only rows.
    const times=new Map();
    for(const row of records){
      const time=Date.parse(row.logged_at),value=Number(row[key]);
      if(!Number.isFinite(time)||!Number.isFinite(value)||value<=0)continue;
      const date=taipeiDay(time);
      if((month&&!date.startsWith(month+'-'))||times.get(date)>=time)continue;
      values.set(date,value);times.set(date,time);
    }
  }else{
    for(const [date,summary] of summarizeDailyMap(records)){
      if(month&&!date.startsWith(month+'-'))continue;
      if(key==='minutes'&&(!summary.workouts.length||summary.workouts.some(w=>!(Number(w.duration_minutes)>0))))continue;
      if(Number.isFinite(summary[key]))values.set(date,summary[key]);
    }
  }
  const format=value=>measure?value.toFixed(1):String(Math.round(value));
  const avg=values.size?format([...values.values()].reduce((a,b)=>a+b,0)/values.size):null;
  return {values,format,avg};
}
export function calendarMarkup(month,selected,today,key,{values,format}){
  const [year,number]=month.split('-').map(Number);
  const size=new Date(Date.UTC(year,number,0)).getUTCDate();
  const headings=[...'一二三四五六日'].map(x=>`<span class="an-calendar-weekday">${x}</span>`).join('');
  const blanks='<span aria-hidden="true"></span>'.repeat(mondayIndex(month+'-01'));
  const [name,unit]=metrics[key];
  return headings+blanks+Array.from({length:size},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0');
    const text=values.has(date)?format(values.get(date)):'';
    return `<button type="button" class="an-calendar-day" data-date="${date}" aria-pressed="${date===selected}" ${date===today?'aria-current="date"':''}
      aria-label="${date}，${name}${text?text+' '+unit:'無數值'}">${i+1}${text?'<small>'+text+'</small>':''}</button>`;
  }).join('');
}

export function metricPreference(uid,section,keys,next,storage){
  const id='msj:calendar:'+uid+':'+section;
  try{
    const target=storage??localStorage;
    if(keys.includes(next))target.setItem(id,next);
    const saved=target.getItem(id);
    if(keys.includes(saved))return saved;
  }catch{}
  return keys[0];
}
const offset=(day,n)=>new Date(Date.parse(day+'T00:00Z')+n*86400000).toISOString().slice(0,10);
export function weekPair(values,selected,today){
  if(selected>today)return null;
  const end=selected===today?offset(today,-1):selected;
  let count=0,current=0,previous=0;
  for(let i=0;i<7;i++){
    const a=values.get(offset(end,-i)),b=values.get(offset(end,-i-7));
    if(!Number.isFinite(a)||!Number.isFinite(b))continue;
    count++;current+=a;previous+=b;
  }
  return {end,count,current:count?current/count:null,previous:count?previous/count:null};
}
export function weekMarkup(records,key,selected,today){
  const {values,format}=calendarValues(records,key,null);
  const pair=weekPair(values,selected,today);
  if(!pair)return '';
  const {count,end,current,previous}=pair;
  const md=n=>offset(end,n).slice(5).replace('-','/');
  const [name,unit]=metrics[key];
  const range=md(-6)+'–'+md(0)+' 與 '+md(-13)+'–'+md(-7);
  if(!count)return '<small>'+range+' · 尚無相同星期的紀錄可比較</small>';
  const delta=Number(format(current))-Number(format(previous));
  const direction=delta===0?'持平':(delta>0?'+':'−')+format(Math.abs(delta))+(unit==='%'?' 個百分點':' '+unit);
  return `<div><strong>${key==='minutes'?'運動時間':name} · 日均${format(current)} ${unit}</strong><b>較前週 ${direction}</b></div>
    <small>${range} · 同星期 ${count} 天</small>`;
}
