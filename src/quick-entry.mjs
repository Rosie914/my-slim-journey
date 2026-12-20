// Pure quick-entry helpers; never infer energy or save automatically.
const presets=[['快走',30],['飛輪',30],['跑步機',30],['瑜珈',20],['重量訓練',30],['跑步',30],['伸展',15],['騎自行車',30]];
export function workoutChoices(records=[]){
 const seen=new Map();
 for(const r of records.slice(0,100)){
  const name=typeof r?.activity_type==='string'?r.activity_type.normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,80):'';
  if(!name||name==='Apple 健康每日摘要'||name==='Apple 健康')continue;
  const k=name.toLowerCase(),old=seen.get(k);if(old){old.count++;continue;}
  const d=Number(r.duration_minutes);seen.set(k,{name,minutes:Number.isInteger(d)&&d>=1&&d<=1440?d:30,count:1});
 }
 const recent=[...seen.values()].sort((a,b)=>b.count-a.count).slice(0,6).map(({name,minutes})=>({name,minutes}));
 const used=new Set(recent.map(r=>r.name.toLowerCase()));
 return {recent,presets:presets.filter(([n])=>!used.has(n.toLowerCase())).map(([name,minutes])=>({name,minutes}))};
}
// Ask for confirmation even if a synced workout has energy and a manual entry does not.
export function similarWorkout(entries,activity){
 const key=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').replace(/健走|步行|走路/g,'快走').replace(/慢跑/g,'跑步');
 return entries.some(r=>key(r.activity_type)===key(activity.activity_type)&&Number(r.duration_minutes)>0&&Math.abs(Number(r.duration_minutes)-activity.duration_minutes)<=2);
}
