import { summarizeDay } from './activity-dedupe.js';
const tz=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
export const dayTW=v=>tz.format(new Date(v));
export const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const distance=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&shift(d,0)===d;
const monday=d=>shift(d,-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7));
const monthShift=(d,n)=>{const x=new Date(d.slice(0,7)+'-01T00:00:00Z');x.setUTCMonth(x.getUTCMonth()+n);return x.toISOString().slice(0,10)};
export function reportRange(mode,date,today){
 if(!valid(today))throw Error('Invalid today');if(!valid(date)||date>today)date=today;
 if(mode==='recent'){
   // The date picker is the last included date. Queries always use an exclusive end.
   const end=date>=today?today:shift(date,1),start=shift(end,-7),prior=shift(start,-7);
   const forward=shift(end,6);
   return {start,end,prior,priorEnd:start,next:shift(end,7),days:7,priorDays:7,current:end===today,
     previous:shift(start,-1),forward:forward>=today?shift(today,-1):forward};
 }
 const start=mode==='month'?date.slice(0,7)+'-01':monday(date);
 const move=(d,n)=>mode==='month'?monthShift(d,n):shift(d,7*n);
 const next=move(start,1),prior=move(start,-1),current=next>today;
 // Only completed calendar days. Match elapsed days for the current period.
 const end=current?today:next,days=distance(start,end),priorEnd=current?shift(prior,Math.min(days,distance(prior,start))):start;
 return {start,end,next,prior,priorEnd,days,priorDays:distance(prior,priorEnd),current,previous:prior,forward:next};
}
const num=v=>v==null||String(v).trim()===''||typeof v==='boolean'||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);
const sumKnown=values=>values.length&&values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0):null;
const avg=values=>{const known=values.filter(v=>v!==null);return known.length?known.reduce((a,b)=>a+b,0)/known.length:null};
const latest=(rows,key)=>{const found=rows.filter(r=>num(r[key])>0).sort((a,b)=>Date.parse(b.logged_at)-Date.parse(a.logged_at)||String(b.id??'').localeCompare(String(a.id??'')))[0];return found?num(found[key]):null};
export function aggregatePeriod(start,end,{meals=[],weights=[],activities=[]}={}){
 const n=distance(start,end);if(!Number.isInteger(n)||n<0||n>31)throw Error('Invalid period');
 const groups=(rows,key)=>{const m=new Map();for(const r of rows){if(!Number.isFinite(Date.parse(r[key])))continue;const d=dayTW(r[key]);if(d<start||d>=end)continue;if(!m.has(d))m.set(d,[]);m.get(d).push(r)}return m};
 const m=groups(meals.filter(r=>r.source!=='planned'),'eaten_at'),w=groups(weights,'logged_at'),a=groups(activities,'logged_at');
 const daily=Array.from({length:n},(_,i)=>{const day=shift(start,i),food=m.get(day)||[],logs=w.get(day)||[],act=a.get(day)||[],s=summarizeDay(act);const items=food.flatMap(r=>r.meal_items||[]);const complete=food.length&&food.every(r=>Array.isArray(r.meal_items)&&r.meal_items.length);
 const nutrient=key=>complete?sumKnown(items.map(x=>num(x[key]))):null;
 const calories=nutrient('calories');const workoutCalories=s.workouts.length?sumKnown(s.workouts.map(x=>num(x.calories_burned))):null;
 return {day,meals:food.length,calories,calorieState:food.length?(calories===null?'incomplete':'logged'):'empty',protein:nutrient('protein_g'),carbs:nutrient('carbs_g'),fat:nutrient('fat_g'),weight:latest(logs,'weight_kg'),bodyFat:latest(logs,'body_fat_pct'),steps:s.steps,total:s.totalCalories,active:s.activeCalories,workoutCalories,minutes:s.workouts.length?sumKnown(s.workouts.map(x=>num(x.duration_minutes))):null,workouts:s.workouts.length};});
 const metrics=['calories','protein','carbs','fat','weight','bodyFat','steps','total','active','workoutCalories','minutes'];const summary=Object.fromEntries(metrics.map(k=>[k,{average:avg(daily.map(d=>d[k])),days:daily.filter(d=>d[k]!==null).length,sum:sumKnown(daily.filter(d=>d[k]!==null).map(d=>d[k]))}]));
 return {daily,summary,days:n,mealDays:daily.filter(d=>d.meals>0).length,mealCount:daily.reduce((s,d)=>s+d.meals,0),workouts:daily.reduce((s,d)=>s+d.workouts,0),incompleteDays:daily.filter(d=>d.calorieState==='incomplete').length};
}
