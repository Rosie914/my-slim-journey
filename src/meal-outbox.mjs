// Keep the v1 storage format and request IDs, including the paired lunch ID.
export const mealPrefix = owner => 'msj:meal-outbox:v1:' + owner + ':';

export function readOutbox(storage,owner) {
  const prefix=mealPrefix(owner), jobs=[];
  let unreadable=0;
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(prefix))continue;
    const raw=storage.getItem(key);
    if(raw===null)continue;
    try{
      const job=JSON.parse(raw);
      if(job?.owner!==owner || !job.id || key!==prefix+job.id ||
        !Array.isArray(job.meals) || job.meals.length!==(job.lunchId?2:1) ||
        job.meals.some(m=>!Number.isFinite(Date.parse(m?.eaten_at)) || !Array.isArray(m?.items) || !m.items.length)){
        unreadable++;
        continue;
      }
      jobs.push(job);
    }catch{unreadable++;}
  }
  jobs.sort((a,b)=>a.createdAt-b.createdAt);
  return {jobs,unreadable};
}

// Multiple diary mounts share one in-flight drain. Across browser tabs, use
// the same exclusive lock where available. The server still deduplicates IDs.
const running=new Map();
export function syncOutbox(db,storage,owner,locks=globalThis.navigator?.locks){
  if(running.has(owner))return running.get(owner);
  const run=()=>drain(db,storage,owner);
  const pending=Promise.resolve().then(()=>locks?.request?locks.request(mealPrefix(owner),run):run())
    .finally(()=>running.delete(owner));
  running.set(owner,pending);
  return pending;
}
async function drain(db,storage,owner){
  const saved=[];
  const failed='同步未確認，餐點已留在此裝置，請重試。';
  try{
    // Pick up meals saved while the preceding batch was in transit.
    for(;;){
      const {jobs}=readOutbox(storage,owner);
      if(!jobs.length)return {saved};
      if(globalThis.navigator?.onLine===false)return {saved,issue:failed};
      const auth=await db.auth.getUser();
      if(auth.error||auth.data?.user?.id!==owner)return {saved,issue:'請以原帳號重新登入，再同步餐點。'};
      for(const job of jobs){
        const key=mealPrefix(owner)+job.id;
        const raw=storage.getItem(key);
        if(raw===null)continue;
        if(JSON.stringify(JSON.parse(raw))!==JSON.stringify(job))return {saved,issue:failed};
        const payload={p_owner:owner,p_request_id:job.id,p_meals:job.meals};
        const {data,error}=job.lunchId
          ?await db.rpc('msj_save_packed_lunch',{...payload,p_lunch_id:job.lunchId})
          :await db.rpc('save_meal_once',payload);
        if(error || data?.ok!==true)return {saved,issue:failed};
        if(storage.getItem(key)!==raw)return {saved,issue:failed};
        storage.removeItem(key);
        saved.push(job);
      }
    }
  }catch{return {saved,issue:failed};}
}
