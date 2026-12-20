// Existing autosaves are session-scoped. Only explicitly saved drafts persist on device.
const types={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'點心',other:'其他',auto:'飲食'};
const meaningful=d=>d&&(Array.isArray(d.items)&&d.items.length||String(d.query??'').trim()||d.hadPhoto||String(d.correction??'').trim());
export function mealDrafts(uid,preferred,stores){
  const entries=new Map();
  if(!uid)return [];
  try{stores??=[sessionStorage,localStorage];}catch{return [];}
  const prefixes=['msj:meal-draft:v1:','msj:offline-meal:v1:'];
  for(const [i,store] of stores.entries()){
    const prefix=prefixes[i]+uid+':';
    try{
      for(let j=0;j<store.length;j++){
        const key=store.key(j);
        if(!key?.startsWith(prefix))continue;
        const slot=key.slice(prefix.length);
        if(!/^\d{4}-\d\d-\d\d:(auto|breakfast|lunch|dinner|snack|other)$/.test(slot))continue;
        const [date,type]=slot.split(':');
        try{
          if(new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)continue;
          const raw=store.getItem(key),data=JSON.parse(raw);
          if(!meaningful(data)||data.items!=null&&!Array.isArray(data.items))continue;
          if(data.requestId&&stores[1].getItem('msj:meal-outbox:v1:'+uid+':'+data.requestId))continue;
          const existing=entries.get(slot);
          const sources=existing?.sources||[];
          sources.push({store,key,raw});
          if(existing&&(existing.data.items?.length||existing.data.query))continue;
          const kind=Object.hasOwn(types,data.mealType)?data.mealType:type;
          entries.set(slot,{slot,date,type:type==='auto'?'':type,label:types[kind],data,sources});
        }catch{} // Leave malformed drafts untouched.
      }
    }catch{}
  }
  return [...entries.values()].sort((a,b)=>Number(b.date===preferred)-Number(a.date===preferred)||b.date.localeCompare(a.date)||a.slot.localeCompare(b.slot));
}
export function discardDraft(entry){
  if(entry.sources.some(s=>s.store.getItem(s.key)!==s.raw))return false;
  for(const s of entry.sources)s.store.removeItem(s.key);
  return true;
}
export function mountDrafts({uid,diary,dialog,openView,resume,blocked}){
  const button=diary.querySelector('#diaryDrafts');
  const rows=()=>mealDrafts(uid,diary.dataset.msjSelectedDate);
  function refresh(){
    const n=rows().length;
    button.hidden=!n;
    button.textContent='繼續草稿（'+n+'） ›';
  }
  function show(){
    if(blocked())return;
    const entries=rows();
    refresh();
    if(!entries.length){if(dialog.open)dialog.close();return;}
    openView('drafts','<section class="draft-list"></section>');
    diary.querySelector('#diaryDialogTitle').textContent='飲食草稿';
    diary.querySelector('#diaryDialogDate').textContent='尚未計入攝取量 · 原始照片不會保留';
    const host=dialog.querySelector('.draft-list');
    for(const entry of entries){
      const row=document.createElement('article');
      const edit=document.createElement('button'),remove=document.createElement('button');
      edit.type=remove.type='button';
      edit.dataset.resumeDraft=entry.slot;
      const title=document.createElement('small'),food=document.createElement('b');
      const data=entry.data;
      const stored=entry.sources.some(s=>s.key.startsWith('msj:offline-meal:'));
      title.textContent=entry.date+' · '+entry.label+' · '+(stored?'已存裝置':'暫存');
      food.textContent=(data.items||[]).map(f=>f?.food_name).filter(Boolean).join('、')||data.query||'未完成的餐點';
      edit.append(title,food);
      edit.onclick=()=>{
        if(blocked())return;
        const fresh=rows().find(x=>x.slot===entry.slot);
        if(!fresh||fresh.sources.length!==entry.sources.length||entry.sources.some((s,i)=>s.raw!==fresh.sources[i]?.raw))return show();
        resume(entry.date,entry.type);
      };
      remove.textContent='移除';remove.dataset.discardDraft='';
      remove.setAttribute('aria-label','移除 '+entry.date+entry.label+'草稿');
      remove.onclick=()=>{
        if(blocked()||!confirm('移除 '+entry.date+' '+entry.label+'的本機草稿？這會清除暫存和裝置備份，已儲存的餐點不受影響。'))return;
        try{if(discardDraft(entry))return show();}catch{}
        remove.textContent='請重開確認';
      };
      row.append(edit,remove);host.append(row);
    }
    const hint=document.createElement('p');hint.textContent='暫存會隨分頁關閉而消失。要下次再填，請在編輯時點「存草稿」。';host.append(hint);
  }
  button.onclick=show;
  dialog.addEventListener('close',refresh);
  refresh();
}
