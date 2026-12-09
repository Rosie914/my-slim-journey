// Device-only drafts: an intentionally empty session is authoritative.
// Durable storage is opt-in per draft; never store photos or credentials.
export function isMealDraft(value){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&value.version===31&&typeof value.requestId==='string'&&value.requestId.length>0&&Array.isArray(value.items);
}
export function resolveMealDraft(session,offline){
 const current=isMealDraft(session)?session:null, saved=isMealDraft(offline)?offline:null;
 const draft=current||saved||{};
 return {draft,pinned:!!saved&&saved.requestId===draft.requestId,restoredOffline:!current&&!!saved};
}
export function readMealDraft(store,key){
 try{const value=JSON.parse(store?.getItem(key)||'null');return isMealDraft(value)?value:null;}catch{return null;}
}
export function saveMealDraft(store,key,draft,{requireSame=false}={}){
 try{
  if(!store||!isMealDraft(draft))return false;
  if(requireSame&&readMealDraft(store,key)?.requestId!==draft.requestId)return false;
  store.setItem(key,JSON.stringify(draft));return true;
 }catch{return false;}
}
export function clearMealDraft(store,key,id){
 try{
  if(!store)return false;
  const raw=store.getItem(key);
  if(raw===null)return true;
  const draft=JSON.parse(raw);
  if(!isMealDraft(draft)||draft.requestId!==id)return false;
  store.removeItem(key);return store.getItem(key)===null;
 }catch{return false;}
}
