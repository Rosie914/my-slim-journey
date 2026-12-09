// Only the explicitly selected non-production build may display this test UI.
export function stagingBudgetEnabled(env={}){
 const ref=env.VITE_MSJ_STAGING_PROJECT_REF;
 return env.VITE_MSJ_BUDGET_TEST==='YES'&&typeof ref==='string'&&/^[a-z0-9]{20}$/.test(ref)&&ref!=='dbqpodxesnhuyfabhind'&&env.VITE_SUPABASE_URL===`https://${ref}.supabase.co`;
}
export function quotaSummary(d){
 if(d?.schema_version!==1||d.mode!=='staging'||d.quota_enforced!==true||d.billing_enabled!==false||!['free','premium'].includes(d.plan)||!Number.isSafeInteger(d.used)||d.used<0||!Number.isSafeInteger(d.limit)||d.limit<0||d.limit>5000||!/^\d{4}-\d{2}-\d{2}$/.test(d.day)||!Number.isFinite(Date.parse(d.reset_at)))throw Error('Invalid quota status');
 const reset=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(d.reset_at));
 return {plan:d.plan==='premium'?'Premium':'Free',used:d.used,limit:d.limit,remaining:Math.max(0,d.limit-d.used),percent:d.limit===0?100:Math.min(100,d.used/d.limit*100),reset};
}
export async function readBudgetPreview(db,uid,signal){
 const verify=async()=>{const r=await db.auth.getUser();if(r.error||r.data?.user?.id!==uid||signal?.aborted)throw Error('Session changed');};
 await verify();const {data,error}=await db.functions.invoke('ai-budget-status',{body:{},signal});await verify();if(error)throw Error('Budget unavailable');return quotaSummary(data);
}
export function drawBudgetPreview(root,s){
 root.replaceChildren();const doc=root.ownerDocument;const h=doc.createElement('h4');h.textContent='AI 測試額度';const p=doc.createElement('p');p.textContent=`${s.plan} · 今日 ${s.used}／${s.limit} 次，剩餘 ${s.remaining} 次`;const bar=doc.createElement('progress');bar.max=100;bar.value=s.percent;bar.setAttribute('aria-label','今日 AI 測試用量');bar.style.width='100%';const n=doc.createElement('p');n.className='msj-member-note';n.textContent=`台灣時間 ${s.reset} 重置。每次上游重試均計入；測試額度不是正式方案或 API 帳單。`;root.append(h,p,bar,n);
}
