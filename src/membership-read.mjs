// Read-only membership status. Never accept cached client or StoreKit claims as membership.
export async function readOwnMembership(db,uid,{isCurrent=()=>true,timeoutMs=10000}={}){
 if(typeof uid!=='string'||!uid||!isCurrent())throw Error('帳號已變更');
 const controller=new AbortController();
 let timer;
 const live=()=>isCurrent()&&!controller.signal.aborted;
 const verify=async()=>{if(!live())throw Error('頁面已變更');const r=await db.auth.getUser();if(!live()||r.error||r.data?.user?.id!==uid)throw Error('帳號已變更');};
 const work=async()=>{await verify();let request=db.rpc('msj_membership_status');if(typeof request?.abortSignal==='function')request=request.abortSignal(controller.signal);const r=await request;await verify();if(r.error)throw Error('會員狀態暫時無法確認');return r.data;};
 try{return await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('會員查詢逾時'));},timeoutMs);})]);}
 finally{clearTimeout(timer);controller.abort();}
}
