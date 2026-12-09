// Bound the whole read (including JSON decoding); one provider failure does not block others.
export async function catalogDeadline(task, timeoutMs=12000){
 const controller=new AbortController();let timer;
 try{return await Promise.race([Promise.resolve().then(()=>task(controller.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('食物資料庫查詢逾時'));controller.abort();},timeoutMs);})]);}
 finally{clearTimeout(timer);}
}
