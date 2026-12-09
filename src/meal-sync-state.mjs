// Account-scoped queue inspection, without deleting unreadable data.
export function inspectMealQueue(store,uid){
 const prefix='msj:meal-outbox:v1:'+uid+':',jobs=[];
 let unreadable=0;
 try{
  if(!store)throw Error('storage unavailable');
  for(let i=0;i<store.length;i++){
   const key=store.key(i);if(!key?.startsWith(prefix))continue;
   try{
    const job=JSON.parse(store.getItem(key));
    if(!job||job.owner!==uid||typeof job.id!=='string'||!job.id||key!==prefix+job.id||!Array.isArray(job.meals)||!job.meals.length||!Number.isFinite(job.createdAt)){unreadable++;continue;}
    jobs.push(job);
   }catch{unreadable++;}
  }
  return {jobs:jobs.sort((a,b)=>a.createdAt-b.createdAt),unreadable,available:true};
 }catch{return {jobs:[],unreadable,available:false};}
}
export function queueMessage(state,{running=false,online=true}={}){
 if(!state.available)return '無法讀取裝置同步佇列，請勿清除瀏覽器資料。';
 const extra=state.unreadable?' · '+state.unreadable+' 筆資料需檢查，已保留':'';
 if(!state.jobs.length)return state.unreadable?'同步佇列有無法讀取的資料'+extra:'沒有待同步餐點';
 return (running?'正在同步 ':online?'等待同步 ':'目前離線 · 待同步 ')+state.jobs.length+' 筆餐點'+extra;
}
export async function requireQueueOwner(db,uid,isCurrent){
 if(!isCurrent())throw Error('已離開飲食頁，待同步餐點仍保留。');
 const auth=await db.auth.getUser();
 if(!isCurrent()||auth.error||auth.data?.user?.id!==uid)throw Error('請以原帳號重新登入，再同步餐點。');
}
