// Local deletion scope, based on reviewed native and web storage writers.
// A normal logout or an unconfirmed deletion request must never invoke purge.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exact=Object.freeze([
 ['msj:meal-combos:v1:','combinations'],['msj:combo-state:v1:','combinations'],['msj:combo-cloud:v1:','combinations'],
 ['msj-meal-draft-v2:','drafts'],['msj:ai-diagnostics:v1:','diagnostics'],['msj-ai-issues-v1:','diagnostics'],['msj:ai-quality:v1:','diagnostics'],['msj:workout-favorites:v1:','workoutFavorites']
]);
const prefixes=Object.freeze([
 ['msj:meal-draft:v1:','drafts'],['msj:offline-meal:v1:','drafts'],['msj:meal-outbox:v1:','pendingWrites'],['msj:ai-local:','diagnostics'],['msj:meal-trash:v1:','mealTrash'],
 ['msj:health-preview:v91:','healthPreferences'],['msj:health-cloud:v92:','healthPreferences'],['msj:health-cloud:v100:','healthPreferences'],['msj:health-later:','healthPreferences']
]);
export function localDeletionCategory(key,uid){
 if(typeof key!=='string'||typeof uid!=='string'||!UUID.test(uid))return null;
 for(const [prefix,category] of exact)if(key===prefix+uid)return category;
 for(const [prefix,category] of prefixes)if(key.startsWith(prefix+uid+':')&&key.length>prefix.length+uid.length+1)return category;
 return null;
}
function keys(store){
 if(!store||!Number.isSafeInteger(store.length)||store.length<0||store.length>100000||typeof store.key!=='function'||typeof store.removeItem!=='function')throw Error('Device storage unavailable');
 return Array.from({length:store.length},(_,i)=>store.key(i)).filter(k=>typeof k==='string');
}
export function localDeletionInventory(uid,stores){
 if(typeof uid!=='string'||!UUID.test(uid)||!Array.isArray(stores)||stores.length!==2||new Set(stores).size!==2)throw Error('Invalid local inventory');
 const counts={drafts:0,pendingWrites:0,combinations:0,diagnostics:0,healthPreferences:0,workoutFavorites:0,mealTrash:0};
 for(const store of stores)for(const key of keys(store)){const group=localDeletionCategory(key,uid);if(group)counts[group]++;}
 return counts;
}
// Only an offline demonstration. No production receipt verifier exists yet.
// Do not wire this to a user-facing button or to ordinary sign-out.
export function createLocalDeletionCandidate({mode,verifyCompletion,quiesce,confirmGuest,stores}={}){
 if(mode!=='offline_mock'||typeof verifyCompletion!=='function'||typeof quiesce!=='function'||typeof confirmGuest!=='function')throw Error('Local deletion unavailable');
 let busy=false;
 async function finish({uid,jobId,receipt}={}){
  if(busy||typeof uid!=='string'||!UUID.test(uid)||typeof jobId!=='string'||!UUID.test(jobId)||typeof receipt!=='string'||!receipt||receipt.length>4096)throw Error('Invalid completion request');
  busy=true;
  try{
   const verified=await verifyCompletion(receipt);
   if(verified?.uid!==uid||verified.jobId!==jobId||verified.status!=='verified'||verified.cloudDeleted!==true)throw Error('Deletion completion not confirmed');
   if(await quiesce(uid)!==true||await confirmGuest()!==true)throw Error('Local writers or active login not cleared');
   // Scan both stores before any modification; never use storage.clear().
   localDeletionInventory(uid,stores);
   for(const store of stores){
    for(const key of keys(store)){
     if(!localDeletionCategory(key,uid))continue;
     if(await confirmGuest()!==true)throw Error('Login changed');
     store.removeItem(key);
    }
   }
   if(await confirmGuest()!==true)throw Error('Login changed');
   if(Object.values(localDeletionInventory(uid,stores)).some(n=>n!==0))throw Error('Local data remains');
   return {cloudDeleted:true,localKnownKeysCleared:true};
  }finally{busy=false;}
 }
 return {finish};
}
export function deletionStatusText(state){
 switch(state){
  case 'pending':return '刪除處理中，尚未確認完成。';
  case 'cloud_verified':return '伺服器已確認刪除；此裝置資料仍待清理。';
  case 'local_failed':return '伺服器已確認刪除；本機清理尚未完成，請重試。';
  case 'known_local_cleared':return '伺服器已確認刪除，此裝置已知帳號專屬紀錄已清除。其他裝置、匯出檔及 Apple 健康原始資料需另行管理。';
  default:return '目前無法確認刪除結果。';
 }
}
