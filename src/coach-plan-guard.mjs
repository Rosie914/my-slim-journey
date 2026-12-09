// Validate the response shape before saving. The App's own nutrition targets remain authoritative.
export function validateCoachPlan(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('AI 建議內容不完整，已保留原有建議。');
 const result={};
 const invalid=()=>{throw Error('AI 建議內容不完整，已保留原有建議。');};
 for(const key of ['summary','pace','plateauAdvice']){
  if(typeof value[key]!=='string'||!value[key].trim()||value[key].length>4000)invalid();
  result[key]=value[key].trim();
 }
 for(const key of ['foodActions','activityActions']){
  if(!Array.isArray(value[key])||!value[key].length||value[key].length>20||value[key].some(x=>typeof x!=='string'||!x.trim()||x.length>2000))invalid();
  result[key]=value[key].map(x=>x.trim());
 }
 return result;
}
export function assertCoachContext({uid,actualUid,week,actualWeek,current}){
 if(!current||!uid||uid!==actualUid)throw Error('登入狀態或頁面已變更，未套用建議。');
 if(!week||week!==actualWeek)throw Error('已進入新的一週，請重新開啟 Coach 再產生建議。');
}
export function coachSaveConfirmed(row,uid,week,generatedAt){
 return !!row&&row.user_id===uid&&row.week_start===week&&Number.isFinite(Date.parse(generatedAt))&&Date.parse(row.generated_at)===Date.parse(generatedAt);
}
