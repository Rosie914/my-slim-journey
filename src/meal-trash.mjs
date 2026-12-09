// Per-account local recovery records. No cloud trash and no automatic eviction.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid=v=>typeof v==='string'&&UUID.test(v);
export function trashPrefix(uid){if(!uuid(uid))throw Error('無法確認帳號');return 'msj:meal-trash:v1:'+uid+':';}
function key(uid,id){if(!uuid(id))throw Error('無效餐點識別');return trashPrefix(uid)+id;}
function validate(row,uid,id){
 if(row?.owner!==uid||row.originalId!==id||!uuid(row.restoreId)||!['pending','confirmed'].includes(row.state)||!Number.isSafeInteger(row.createdAt)||row.createdAt<0||typeof row.hadPhoto!=='boolean')throw Error('最近刪除資料格式異常');
 const p=row.payload;
 if(!p||!Number.isFinite(Date.parse(p.eaten_at))||typeof p.meal_type!=='string'||typeof p.source!=='string'||p.photo_path!==null||!Array.isArray(p.items)||!p.items.length||p.items.length>200||p.items.some(i=>!i||typeof i.food_name!=='string'))throw Error('還原餐點格式異常');
 return row;
}
export function readTrashEntry(store,uid,id){
 const raw=store.getItem(key(uid,id));if(raw===null)return null;
 if(typeof raw!=='string'||raw.length>300000)throw Error('最近刪除資料無法讀取');
 return validate(JSON.parse(raw),uid,id);
}
export function listMealTrash(store,uid){
 const prefix=trashPrefix(uid),rows=[];
 for(let i=0;i<store.length;i++){const k=store.key(i);if(k?.startsWith(prefix))rows.push(readTrashEntry(store,uid,k.slice(prefix.length)));}
 if(rows.some(r=>!r)||rows.length>20)throw Error('最近刪除資料需重新整理');
 return rows.sort((a,b)=>b.createdAt-a.createdAt||a.originalId.localeCompare(b.originalId));
}
export function prepareMealTrash(store,uid,{originalId,restoreId,payload,hadPhoto,createdAt=Date.now()}){
 if(readTrashEntry(store,uid,originalId))throw Error('已有此餐點的刪除備份，請先到最近刪除確認狀態。');
 if(listMealTrash(store,uid).length>=20)throw Error('最近刪除已滿，請先還原或移除不需要的備份。');
 const row=validate({owner:uid,originalId,restoreId,payload,hadPhoto,createdAt,state:'pending'},uid,originalId);
 const raw=JSON.stringify(row);if(raw.length>300000)throw Error('餐點太大，無法建立本機還原備份。');
 store.setItem(key(uid,originalId),raw);
 if(store.getItem(key(uid,originalId))!==raw)throw Error('無法確認還原備份已儲存');
 return row;
}
export function confirmMealTrash(store,uid,id,restoreId){
 const row=readTrashEntry(store,uid,id);if(!row||row.restoreId!==restoreId)throw Error('刪除備份已變更，請重新確認。');
 const next={...row,state:'confirmed'},raw=JSON.stringify(next);store.setItem(key(uid,id),raw);
 if(store.getItem(key(uid,id))!==raw)throw Error('無法確認刪除備份狀態');
 return next;
}
export function removeMealTrash(store,uid,id,restoreId){
 const row=readTrashEntry(store,uid,id);if(!row)return false;
 if(row.restoreId!==restoreId)throw Error('刪除備份已變更，請重新整理。');
 store.removeItem(key(uid,id));if(store.getItem(key(uid,id))!==null)throw Error('無法移除本機備份');return true;
}
// An immutable existing request ID is reused even after an interrupted queue/restore.
export function queueTrashRestore(store,uid,id,enqueue){
 const row=readTrashEntry(store,uid,id);if(!row||row.state!=='confirmed')throw Error('尚未確認原餐點已刪除');
 enqueue(row.restoreId,[row.payload]); // Throwing leaves recovery record intact.
 removeMealTrash(store,uid,id,row.restoreId);
 return row;
}
