// Read-only impact report. Exact own-row counts, never reads private payloads or sync token values.
const groups=[['飲食紀錄','meals','user_id'],['餐點明細','meal_items','user_id'],['運動及活動','activity_logs','user_id'],['體重與體脂','weight_logs','user_id'],['目標階段','goal_stages','user_id'],['歷史目標','profile_goal_history','user_id'],['常吃食物','user_favorite_foods','user_id'],['雲端餐點組合','meal_combos','user_id'],['AI Coach','coach_weekly_plans','user_id'],['健康同步金鑰','health_sync_tokens','user_id']];
export async function privacyInventory(db,uid,verify){
 await verify(db,uid);
 const results=await Promise.all(groups.map(async ([label,table,owner])=>{
  try{const r=await db.from(table).select('id',{count:'exact',head:true}).eq(owner,uid);return {label,count:!r.error&&Number.isSafeInteger(r.count)&&r.count>=0?r.count:null};}catch{return {label,count:null};}
 }));
 await verify(db,uid);return results;
}
export function deviceInventory(uid,stores,ownLocalKey){
 const result={drafts:0,combinations:0,diagnostics:0};
 for(const store of stores){for(let i=0;i<store.length;i++){const k=store.key(i);if(!ownLocalKey(k,uid))continue;if(/meal-draft|offline-meal|meal-outbox/.test(k))result.drafts++;else if(/combo/.test(k))result.combinations++;else result.diagnostics++;}}
 return result;
}
// Only diagnostic counters, never drafts, queued writes, consent, auth, or combos.
export async function clearOwnDiagnostics(db,uid,stores,verify,confirmed=false){
 if(confirmed!==true)throw Error('尚未確認清除');await verify(db,uid);
 let removed=0;
 for(const store of stores){const keys=Array.from({length:store.length},(_,i)=>store.key(i));for(const key of keys){if(key===`msj:ai-quality:v1:${uid}`||key===`msj:ai-diagnostics:v1:${uid}`||key===`msj-ai-issues-v1:${uid}`||key?.startsWith(`msj:ai-local:${uid}:`)){store.removeItem(key);removed++;}}}
 return removed;
}
