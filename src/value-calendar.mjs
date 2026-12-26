import {summarizeDailyMap,taipeiDay} from './activity-dedupe.js';

export const metrics={
  workoutCalories:['運動消耗','kcal'], activeCalories:['全天活動','kcal'],steps:['步數','步'],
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
      if(!date.startsWith(month+'-')||times.get(date)>=time)continue;
      values.set(date,value);times.set(date,time);
    }
  }else{
    for(const [date,summary] of summarizeDailyMap(records)){
      if(date.startsWith(month+'-')&&Number.isFinite(summary[key]))values.set(date,summary[key]);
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
