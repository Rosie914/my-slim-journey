// Read-only onboarding derived from the current account snapshot, not local flags.
// Never force a weight goal, a HealthKit permission, AI consent or payment.
export const RELEASE='15.0 RC1';
const validNumber=(v,min,max)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max;
export function setupProgress({profile,stages=[],latestWeight,today}={}){
 const birth=String(profile?.birth_date??'');
 const birthValid=/^\d{4}-\d{2}-\d{2}$/.test(birth)&&Number.isFinite(Date.parse(birth))&&new Date(birth).toISOString().slice(0,10)===birth&&typeof today==='string'&&birth<today;
 const basic=!!profile&&birthValid&&['female','male'].includes(profile.sex)&&validNumber(profile.height_cm,100,220)&&validNumber(profile.start_weight_kg,25,250)&&['sedentary','light','moderate','active','very_active'].includes(profile.activity_level);
 const stage=Array.isArray(stages)&&typeof today==='string'&&stages.some(s=>typeof s?.target_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.target_date)&&Number.isFinite(Date.parse(s.target_date))&&new Date(s.target_date).toISOString().slice(0,10)===s.target_date&&s.target_date>=today&&validNumber(s.target_weight_kg,25,250));
 const weight=validNumber(latestWeight?.weight_kg,25,250);
 return {basic,stage,weight,complete:[basic,stage,weight].filter(Boolean).length};
}
const step=(done,name,description,tab,target)=>`<div class="msj-start-step"><span class="msj-start-mark${done?' is-done':''}" aria-hidden="true">${done?'✓':'○'}</span><div><strong>${name}</strong><small>${description}</small></div><button type="button" data-tab="${tab}" data-setup-target="${target}">${done?'查看':'設定'}</button></div>`;
export function renderSetupGuide(snapshot,{native=false,always=false}={}){
 const p=setupProgress(snapshot);
 if(!always&&p.basic)return '';
 const title=p.complete===3?'你的紀錄已準備好':'開始你的紀錄';
 return `<section id="msjStartGuide" class="card msj-start-guide"><header><img src="/diet-mascot.svg" width="54" height="40" alt=""><div><small>GETTING STARTED</small><h2>${title}</h2></div></header><p>按照自己的步調設定；體重目標、健康連結及 AI 都不是必要條件。</p><div class="msj-start-progress" role="progressbar" aria-label="基本設定進度" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${p.complete}"><span style="width:${p.complete/3*100}%"></span></div><p class="msj-start-count">${p.complete}/3 項已建立（含選填項目）</p>${step(p.basic,'基本資料','用於估算 BMR 與 TDEE','settings','profileForm')}${step(p.weight,'首次體重紀錄','選填 · 建立個人趨勢','weight','anWeightEditor')}${step(p.stage,'Diet Plan 目標','選填 · 可在 Coach 新增或調整','coach','coachStagePanel')}<p>${native?'健康資料可稍後在帳號頁授權；原生版目前為隔離測試。':'網頁版可直接使用；Apple 健康捷徑可稍後在帳號頁設定。'}</p></section>`;
}
export function mountReleaseInfo(root,{native=false}={}){
 if(!root||root.querySelector('#msjReleaseInfo'))return;
 const el=root.ownerDocument.createElement('details');el.id='msjReleaseInfo';el.className='msj-release-info';
 el.innerHTML=`<summary>關於 My Diet · ${RELEASE}</summary><div><p>${native?'iOS 原生隔離測試版 · 健康匯入及訂閱需另外驗證。':'網頁預覽版 · 目前不收取訂閱費，也未強制 AI 額度。'}</p><p>目前的資料匯出、AI 同意及健康同步可在此帳號頁管理。停止同步不會刪除先前紀錄。</p>${native?'':'<a href="/product.html">產品介紹與使用說明</a><p><a href="/data-notice.html">預覽版資料使用說明</a></p>'}<p>正式服務條款、隱私政策及付費方案尚待確認。</p></div>`;
 root.append(el);
}
