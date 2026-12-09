// Account-scoped local preferences. Never create activity records or infer calories.
const PREFIX='msj:workout-favorites:v1:';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyName=name=>name.toLowerCase();
export function workoutFavoriteKey(uid){if(typeof uid!=='string'||!UUID.test(uid))throw Error('無法確認帳號');return PREFIX+uid;}
export function validateWorkoutFavorite(value){
 const name=typeof value?.name==='string'?value.name.normalize('NFKC').trim().replace(/\s+/g,' '):'';
 const minutes=value?.minutes;
 if(!name||name.length>80||/[\u0000-\u001f\u007f]/.test(name)||['Apple 健康','Apple 健康每日摘要'].includes(name)||!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('請填寫有效運動名稱及時間');
 return {name,minutes};
}
export function readWorkoutFavorites(store,uid){
 const raw=store.getItem(workoutFavoriteKey(uid));if(raw===null)return [];
 if(typeof raw!=='string'||raw.length>16000)throw Error('收藏資料無法讀取');
 const list=JSON.parse(raw);if(!Array.isArray(list)||list.length>12)throw Error('收藏資料格式異常');
 const rows=list.map(validateWorkoutFavorite);if(new Set(rows.map(r=>keyName(r.name))).size!==rows.length)throw Error('收藏資料重複');
 return rows;
}
export function saveWorkoutFavorite(store,uid,value){
 const row=validateWorkoutFavorite(value),rows=readWorkoutFavorites(store,uid),index=rows.findIndex(r=>keyName(r.name)===keyName(row.name));
 if(index>=0)rows[index]=row;else{if(rows.length>=12)throw Error('最多收藏 12 種運動，請先移除不用的項目');rows.push(row);}
 store.setItem(workoutFavoriteKey(uid),JSON.stringify(rows));return rows;
}
export function removeWorkoutFavorite(store,uid,name){
 const normalized=validateWorkoutFavorite({name,minutes:1}).name;
 const rows=readWorkoutFavorites(store,uid).filter(r=>keyName(r.name)!==keyName(normalized));
 if(rows.length)store.setItem(workoutFavoriteKey(uid),JSON.stringify(rows));else store.removeItem(workoutFavoriteKey(uid));
 return rows;
}
export function favoriteWorkoutChoices(favorites,recent,presets){
 const used=new Set(favorites.map(r=>keyName(r.name)));
 return {favorites,recent:recent.filter(r=>!used.has(keyName(r.name))),presets:presets.filter(r=>!used.has(keyName(r.name)))};
}

// Move a favorite without changing its name, duration, or existing activity logs.
export function pinWorkoutFavorite(store,uid,name){
 const normalized=validateWorkoutFavorite({name,minutes:1}).name,rows=readWorkoutFavorites(store,uid);
 const index=rows.findIndex(r=>keyName(r.name)===keyName(normalized));if(index<0)throw Error('此收藏已不存在，請重新整理');
 if(index>0){rows.unshift(rows.splice(index,1)[0]);store.setItem(workoutFavoriteKey(uid),JSON.stringify(rows));}
 return rows;
}
