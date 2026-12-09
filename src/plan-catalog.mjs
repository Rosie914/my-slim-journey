// Proposed commercial catalogue only. No purchase or enforcement.
export const PLAN_FEATURES=Object.freeze([
 Object.freeze({id:'records',label:'飲食、運動、體重與體脂紀錄',free:'基本完整紀錄',premium:'包含'}),
 Object.freeze({id:'history',label:'歷史紀錄與基本趨勢',free:'包含',premium:'包含'}),
 Object.freeze({id:'health',label:'Apple 健康同步',free:'包含（待正式驗收）',premium:'包含'}),
 Object.freeze({id:'food_memory',label:'常吃食物與餐點組合',free:'包含',premium:'包含'}),
 Object.freeze({id:'ai_meals',label:'AI 文字、照片及營養標示辨識',free:'基本額度（待定）',premium:'較高額度（待定）'}),
 Object.freeze({id:'coach',label:'AI Coach 與個人化建議',free:'基本體驗（待定）',premium:'進階建議（規劃中）'}),
 Object.freeze({id:'analytics',label:'進階趨勢與長期分析',free:'基本分析',premium:'進階分析（規劃中）'}),
 Object.freeze({id:'privacy',label:'個人資料備份與帳號管理',free:'包含',premium:'包含'})
]);
export function planComparison(){
 return {mode:'proposal',billingEnabled:false,enforcesFeatures:false,price:null,freeDailyAi:null,premiumDailyAi:null,features:PLAN_FEATURES};
}
export function proposedPlanHtml(){
 const p=planComparison();
 // All strings are fixed internal copy; never interpolate provider/SDK payload here.
 return '<section class="msj-plan-compare" aria-label="規劃中的會員功能比較"><div class="msj-plan-heading"><h4>未來方案比較</h4><small>規劃中 · 尚未收費</small></div><table><thead><tr><th scope="col">功能</th><th scope="col">Free</th><th scope="col">Premium</th></tr></thead><tbody>'+p.features.map(f=>'<tr><th scope="row">'+f.label+'</th><td>'+f.free+'</td><td>'+f.premium+'</td></tr>').join('')+'</tbody></table><p class="msj-member-note">價格與 AI 額度尚未定案。基本手動紀錄、備份及帳號管理不會因 AI 額度用完而受限。正式方案仍需驗收；本畫面不提供購買或升級。</p></section>';
}
// Preview state validation; display only, no capability decisions.
export function validateMembershipPreview(data,now=Date.now()){
 if(data?.schema_version!==1||data.access_mode!=='preview'||data.billing_enabled!==false||!['free','premium'].includes(data.plan)||!['active','expired','none'].includes(data.premium_state)||(data.plan==='premium')!==(data.premium_state==='active'))throw Error('會員狀態暫時無法確認');
 if(!Number.isFinite(now))throw Error('無法確認會員期限');
 if(data.premium_state!=='none'){
  const expiry=typeof data.valid_until==='string'?Date.parse(data.valid_until):NaN;
  if(!Number.isFinite(expiry))throw Error('會員期限暫時無法確認');
  // Do not invent a new tier based on device clock. A stale/inconsistent server result
  // is unknown, not a new Free/Premium grant. Refresh is the remedy.
  if((data.premium_state==='active'&&expiry<=now)||(data.premium_state==='expired'&&expiry>now))throw Error('會員狀態需重新整理');
 }
 return {plan:data.plan,state:data.premium_state,validUntil:data.valid_until??null,billingEnabled:false};
}
